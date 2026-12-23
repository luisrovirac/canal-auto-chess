// Claves de cada usuario (ElevenLabs, YouTube, Meta, GitHub), cifradas con CLAVE_MAESTRA (AES-256-GCM).
// Nunca se toman del .env: así nadie publica ni gasta con la cuenta de otro.
import crypto from 'crypto';
import { cargarEnv } from './util.mjs';
import { actual, consulta, transaccion, fijarUsuario } from './bd.mjs';

const ID = /^[\w-]{1,100}$/;
const SECRETO = /^[\x21-\x7e]{1,2000}$/;
const NUMERO = /^\d{1,40}$/;
// Qué se puede guardar y con qué forma (varios acaban dentro de una dirección web).
export const FORMATO = {
  ELEVENLABS_API_KEY: SECRETO, ELEVENLABS_VOICE_ID: ID,
  YT_CLIENT_ID: /^[\w.-]{1,200}$/, YT_CLIENT_SECRET: SECRETO, YT_REFRESH_TOKEN: SECRETO,
  META_APP_ID: NUMERO, META_APP_SECRET: SECRETO, META_PAGE_ID: NUMERO, META_PAGE_TOKEN: SECRETO, IG_USER_ID: NUMERO,
  ALOJAMIENTO_GITHUB_REPO: /^(?!\.)[\w.-]{1,100}\/(?!\.)[\w.-]{1,100}$/, ALOJAMIENTO_GITHUB_TOKEN: SECRETO,
};

function maestra() {
  cargarEnv();
  const k = process.env.CLAVE_MAESTRA ?? '';
  if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('CLAVE_MAESTRA en .env debe tener 64 cifras hexadecimales: créala con  openssl rand -hex 32');
  return Buffer.from(k, 'hex');
}
export const comprobarMaestra = () => { maestra(); };
// El usuario y el nombre van autenticados: un valor copiado a otra cuenta no se puede descifrar.
const ligado = (uid, clave) => Buffer.from(`${uid}:${clave}`);
export function cifrar(uid, clave, valor) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', maestra(), iv).setAAD(ligado(uid, clave));
  const datos = Buffer.concat([c.update(valor, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), datos]).toString('base64');
}
export function descifrar(uid, clave, guardado) {
  const b = Buffer.from(guardado, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', maestra(), b.subarray(0, 12), { authTagLength: 16 }).setAAD(ligado(uid, clave)).setAuthTag(b.subarray(12, 28));
  try { return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch {
    throw new Error(`No se puede descifrar ${clave}: ¿ha cambiado CLAVE_MAESTRA?`);
  }
}

// { CLAVE: valor } → guarda; con valor null, borra. Todo o nada.
export async function guardarCredenciales(valores) {
  const c = actual();
  for (const [k, v] of Object.entries(valores)) {
    if (!Object.hasOwn(FORMATO, k)) throw Object.assign(new Error(`${k}: clave desconocida`), { codigo: 400 });
    if (v !== null && !(typeof v === 'string' && FORMATO[k].test(v))) throw Object.assign(new Error(`${k}: el valor no tiene el formato esperado`), { codigo: 400 });
  }
  await transaccion(async (cl) => {
    await fijarUsuario(cl, c.uid);
    for (const [k, v] of Object.entries(valores)) {
      if (v === null) await cl.query('delete from credenciales where clave = $1', [k]);
      else await cl.query('insert into credenciales (usuario_id, clave, valor) values ($1, $2, $3) on conflict (usuario_id, clave) do update set valor = excluded.valor', [c.uid, k, cifrar(c.uid, k, v)]);
    }
  });
  c.credenciales = null;
}
// Hay que llamarla antes de usar requerir().
export async function cargarCredenciales() {
  const c = actual();
  const { rows } = await consulta('select clave, valor from credenciales');
  c.credenciales = Object.fromEntries(rows.map((r) => [r.clave, descifrar(c.uid, r.clave, r.valor)]));
}
const SITIO = { ELEVENLABS: 'ElevenLabs', YT: 'YouTube', META: 'Meta', IG: 'Instagram', ALOJAMIENTO: 'el enlace temporal de GitHub' };
export function requerir(...claves) {
  const { credenciales } = actual();
  if (!credenciales) throw new Error('Credenciales sin cargar');
  const falta = claves.find((k) => !credenciales[k]);
  if (falta) throw new Error(`Falta conectar ${SITIO[falta.split('_')[0]]} (panel → Mi cuenta): ${falta}`);
  return claves.map((k) => credenciales[k]);
}
