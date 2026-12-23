// Conexión a PostgreSQL y datos de cada usuario.
//   conUsuario(id, fn)  → todo lo que pase dentro de fn trabaja con ese usuario
//   leer(fn)            → foto coherente de sus datos; dentro, leerCola(), leerOpciones()… son inmediatas
//   escribir(fn)        → igual, pero de uno en uno por usuario; lo cambiado se guarda junto al terminar (o nada, si falla)
// Dentro de escribir() no se espera a nada lento (red, render, comprobar un mate): bloquearía los demás cambios de ese usuario.
import { AsyncLocalStorage } from 'async_hooks';
import path from 'path';
import pg from 'pg';
import { DATA, cargarEnv, dormir, log } from './util.mjs';

const contexto = new AsyncLocalStorage();
let pool;
export function bd() {
  if (!pool) {
    cargarEnv();
    if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en .env');
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: +(process.env.BD_CONEXIONES || 20) });
    pool.on('error', (e) => log(`Base de datos: ${e.message}`));
  }
  return pool;
}
export const cerrarBd = async () => { await pool?.end(); pool = undefined; };

// RLS no se aplica a superusuarios: con uno, el aislamiento no existiría.
export async function comprobarBd() {
  const { rows: [r] } = await bd().query('select rolsuper or rolbypassrls as salta from pg_roles where rolname = current_user');
  if (r.salta) throw new Error('El usuario de DATABASE_URL es superusuario o tiene BYPASSRLS: se saltaría el aislamiento entre cuentas. Usa uno normal (docs/despliegueServer.md).');
  const { rows: [t] } = await bd().query("select to_regclass('credenciales') as hay");
  if (!t.hay) throw new Error('La base de datos está vacía: ejecuta pnpm bd:preparar');
}

// ───────────────────────── usuario actual ─────────────────────────
export const conUsuario = (uid, fn) => contexto.run({ uid, credenciales: null, sesion: null }, fn);
export function actual() {
  const c = contexto.getStore();
  if (!c) throw new Error('Falta indicar el usuario');
  return c;
}
export const usuario = () => actual().uid;
// Carpeta privada: out/ (videos y portadas) y publico/voz/. Las rutas de la cola ("out/puzzle-00012.mp4") son relativas a ella.
export function archivo(...rel) {
  const uid = usuario();
  if (!/^[0-9a-f-]{36}$/.test(uid)) throw new Error('Usuario no válido');
  return path.join(DATA, 'usuarios', uid, ...rel);
}

async function conCliente(fn) {
  const cl = await bd().connect();
  const alFallar = () => {}; // si se corta la conexión, el error llega por la consulta en curso
  cl.on('error', alFallar);
  let roto;
  try { return await fn(cl, (e) => { roto = e; }); } finally { cl.off('error', alFallar); cl.release(roto); }
}
export async function transaccion(fn, inicio = 'begin') {
  return conCliente(async (cl, romper) => {
    try {
      await cl.query(inicio);
      const r = await fn(cl);
      await cl.query('commit');
      return r;
    } catch (e) {
      await cl.query('rollback').catch(romper);
      throw e;
    }
  });
}
export const fijarUsuario = (cl, uid) => cl.query("select set_config('app.usuario', $1, true)", [uid]);

// Consulta suelta sobre los datos del usuario actual.
export async function consulta(sql, valores = []) {
  const { uid } = actual();
  return transaccion(async (cl) => { await fijarUsuario(cl, uid); return cl.query(sql, valores); });
}

// ───────────────────────── datos ─────────────────────────
const CANDADO = 4600; // espacio de números propio para los candados
const ESCRITURA = 4601;
const TABLAS = { ajustes: ['nombre', 'datos'], retos: ['id', 'puzzle'], cola: ['id', 'item'] };

async function sesion(escritura, fn) {
  const c = actual();
  if (c.sesion) throw new Error('leer/escribir no se pueden anidar');
  const s = { escritura, datos: {}, sucios: new Map(), alConfirmar: [], alDeshacer: [] };
  let r;
  try {
    r = await transaccion(async (cl) => {
      await fijarUsuario(cl, c.uid);
      if (escritura) {
        await cl.query("set local lock_timeout = '30s'");
        await cl.query('select pg_advisory_xact_lock($1, hashtext($2))', [ESCRITURA, c.uid]);
      }
      for (const [t, [k, v]] of Object.entries(TABLAS)) {
        const { rows } = await cl.query(`select ${k} as k, ${v} as v from ${t}`);
        s.datos[t] = new Map(rows.map((x) => [x.k, x.v]));
      }
      s.claves = new Set((await cl.query('select clave from credenciales')).rows.map((x) => x.clave));
      s.publicando = (await cl.query("select 1 from pg_locks where locktype = 'advisory' and granted and classid = $1 and objid = hashtext($2)::oid and database = (select oid from pg_database where datname = current_database())", [CANDADO, `${c.uid}:publicar`])).rowCount > 0;
      const valor = await contexto.run({ ...c, sesion: s }, fn);
      for (const { t, k, v } of s.sucios.values()) await volcar(cl, c.uid, t, k, v);
      return valor;
    }, escritura ? 'begin' : 'begin isolation level repeatable read read only');
  } catch (e) {
    for (const f of s.alDeshacer) f();
    throw e;
  }
  for (const f of s.alConfirmar) f();
  return r;
}
async function volcar(cl, uid, t, k, v) {
  const [ck, cv] = TABLAS[t];
  if (v === undefined) return cl.query(`delete from ${t} where ${ck} = $1`, [k]);
  if (t === 'cola') {
    return cl.query(`insert into cola (usuario_id, id, publicar_en, estado, item) values ($1, $2, $3, $4, $5)
      on conflict (usuario_id, id) do update set publicar_en = excluded.publicar_en, estado = excluded.estado, item = excluded.item`,
    [uid, k, v.publicarEn, v.estado, JSON.stringify(v)]);
  }
  return cl.query(`insert into ${t} (usuario_id, ${ck}, ${cv}) values ($1, $2, $3) on conflict (usuario_id, ${ck}) do update set ${cv} = excluded.${cv}`, [uid, k, JSON.stringify(v)]);
}
export const leer = (fn) => sesion(false, fn);
export const escribir = (fn) => sesion(true, fn);

function abierta() {
  const { sesion: s } = actual();
  if (!s) throw new Error('Los datos del usuario se leen dentro de leer() o escribir()');
  return s;
}
// Copias, para que cambiar lo leído no altere nada hasta guardarlo.
export function dato(tabla, k) {
  const v = abierta().datos[tabla].get(k);
  return v === undefined ? undefined : structuredClone(v);
}
export const claves = (tabla) => [...abierta().datos[tabla].keys()];
export function guardarDato(tabla, k, v) {
  const s = abierta();
  if (!s.escritura) throw new Error('Solo se puede guardar dentro de escribir()');
  const copia = v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  if (copia === undefined) s.datos[tabla].delete(k); else s.datos[tabla].set(k, copia);
  s.sucios.set(`${tabla}/${k}`, { t: tabla, k, v: copia });
}
export const borrarDato = (tabla, k) => guardarDato(tabla, k, undefined);
export const clavesPuestas = () => abierta().claves;
export const publicandoAhora = () => abierta().publicando;
// Efectos que solo valen si los datos se guardaron de verdad (o si no).
export const alConfirmar = (f) => abierta().alConfirmar.push(f);
export const alDeshacer = (f) => abierta().alDeshacer.push(f);

export const leerVoz = async (id) => (await consulta('select voz from retos where id = $1', [id])).rows[0]?.voz ?? null;
export const guardarVoz = (id, voz) => consulta('update retos set voz = $2 where id = $1', [id, JSON.stringify(voz)]);

// ───────────────────────── candados ─────────────────────────
// Para que dos procesos no hagan lo mismo a la vez. Se sueltan solos si el proceso muere.
// Del usuario actual o, con `global`, de todos. Ocupado: devuelve false sin hacer nada; con `esperar` (segundos), aguarda su turno.
export async function conCandado(nombre, fn, { esperar = 0, global = false } = {}) {
  const k = `${global ? 'todos' : usuario()}:${nombre}`;
  return conCliente(async (cl, romper) => {
    if (esperar) {
      await cl.query(`set lock_timeout = ${Math.round(esperar * 1000)}`);
      try { await cl.query('select pg_advisory_lock($1, hashtext($2))', [CANDADO, k]); } catch (e) {
        throw e.code === '55P03' ? new Error(`Hay otra operación en marcha (${nombre}). Prueba más tarde.`) : e;
      } finally { await cl.query('reset lock_timeout').catch(romper); }
    } else if (!(await cl.query('select pg_try_advisory_lock($1, hashtext($2)) as mio', [CANDADO, k])).rows[0].mio) {
      log(`(${nombre} ya está en marcha; salgo)`);
      return false;
    }
    try { await fn(); return true; } finally { await cl.query('select pg_advisory_unlock($1, hashtext($2))', [CANDADO, k]).catch(romper); }
  });
}

// Guardar algo que no se puede perder (que un video YA se publicó): insiste si la base de datos no responde.
export async function insistir(fn, veces = 10) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= veces) throw e;
      log(`  (base de datos: ${e.message}; reintento ${i})`);
      await dormir(Math.min(30_000, 1000 * 2 ** i));
    }
  }
}
