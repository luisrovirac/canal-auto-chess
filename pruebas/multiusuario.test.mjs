// Pruebas de la app multiusuario contra un PostgreSQL de verdad:  pnpm probar
// Necesita DATABASE_URL_PRUEBAS (en .env o en el entorno), con una base cuyo nombre contenga "prueba": SE VACÍA.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { ROOT, DATA, cargarEnv, fechaLocal, fechaMasDias } from '../scripts/lib/util.mjs';

cargarEnv();
const url = process.env.DATABASE_URL_PRUEBAS;
if (!url || !/prueba/.test(new URL(url).pathname)) throw new Error('Define DATABASE_URL_PRUEBAS con una base de datos cuyo nombre contenga "prueba" (se vacía)');
const PUERTO = 4711;
const BASE = `http://127.0.0.1:${PUERTO}`;
const LOG = path.join(os.tmpdir(), `red-falsa-${process.pid}.log`);
Object.assign(process.env, { DATABASE_URL: url, CLAVE_MAESTRA: crypto.randomBytes(32).toString('hex'), PANEL_PUERTO: String(PUERTO), PANEL_HOST: '127.0.0.1', URL_PUBLICA: BASE, RED_FALSA_LOG: LOG });
delete process.env.CANAL_USUARIO;
const { bd, cerrarBd, conUsuario, consulta, escribir, leer } = await import('../scripts/lib/bd.mjs');
const { cargarCredenciales, guardarCredenciales, requerir } = await import('../scripts/lib/credenciales.mjs');
const { config, guardarConfig, guardarItem, guardarPuzzle, leerCola, leerItem } = await import('../scripts/lib/cola.mjs');
const { crearUsuario, invitar } = await import('../scripts/lib/usuarios.mjs');

const CLAVE = 'una-clave-larga';
let servidor;
const ana = {};
const beto = {};
const correr = (args, env = {}) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env } });
  let salida = '';
  p.stdout.on('data', (d) => { salida += d; });
  p.stderr.on('data', (d) => { salida += d; });
  p.on('close', (codigo) => ok({ codigo, salida }));
});
const publicar = (args = [], env) => correr(['--import', './pruebas/red-falsa.mjs', 'scripts/publicar.mjs', ...args], env);
async function pedir(quien, metodo, ruta, cuerpo, cabeceras = {}) {
  const r = await fetch(`${BASE}/${ruta}`, {
    method: metodo, redirect: 'manual',
    headers: { ...(quien?.galleta ? { Cookie: quien.galleta } : {}), ...(metodo === 'GET' ? {} : { 'X-Panel': '1' }), ...cabeceras },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  return { codigo: r.status, d: await r.json().catch(() => null), galleta: r.headers.get('set-cookie')?.split(';')[0], cab: r.headers };
}
async function sembrar(u, texto) {
  const puzzle = JSON.parse(fs.readFileSync(path.join(ROOT, 'puzzles', '00001.json'), 'utf8'));
  await conUsuario(u.id, async () => {
    await escribir(() => {
      guardarPuzzle('00001', { ...puzzle, gancho: texto });
      guardarItem({ id: '00001', fecha: '2020-01-01', hora: '09:00', publicarEn: new Date(Date.now() - 60_000).toISOString(), etapa: 2, revisado: true, aprobado: true, estado: 'pendiente', video: 'out/puzzle-00001.mp4', portada: 'out/portada-00001.png', segundos: 10, textos: { titulo: texto, descripcion: texto, caption: texto, tags: [] }, plataformas: {} });
      const c = config();
      c.publicacion.activa = true;
      c.plataformas.youtube.activa = true;
      guardarConfig(c);
    });
    await guardarCredenciales({ YT_CLIENT_ID: 'app', YT_CLIENT_SECRET: 's', YT_REFRESH_TOKEN: `token-de-${texto}` });
  });
  const out = path.join(DATA, 'usuarios', u.id, 'out');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'puzzle-00001.mp4'), `video de ${texto}`);
}

before(async () => {
  await bd().query('drop table if exists credenciales, usados, cola, retos, ajustes, invitaciones, sesiones, usuarios cascade');
  assert.equal((await correr(['scripts/bd-preparar.mjs'])).codigo, 0);
  Object.assign(ana, await crearUsuario({ correo: 'ana@prueba.test', nombre: 'Ana', clave: CLAVE, admin: true }));
  servidor = spawn(process.execPath, ['--import', './pruebas/red-falsa.mjs', 'panel/server.mjs'], { cwd: ROOT, env: process.env });
  let error = '';
  servidor.stderr.on('data', (d) => { error += d; });
  await new Promise((ok, ko) => { servidor.stdout.once('data', ok); servidor.once('close', () => ko(new Error(error))); });
});
after(async () => {
  servidor?.kill();
  for (const u of [ana, beto]) if (u.id) fs.rmSync(path.join(DATA, 'usuarios', u.id), { recursive: true, force: true });
  fs.rmSync(LOG, { force: true });
  await cerrarBd();
});

test('sin sesión no se ve ni se cambia nada', async () => {
  for (const r of ['api/estado', 'api/cuenta', 'api/admin', 'api/yo', 'media/00001.mp4', 'oauth/youtube/iniciar']) assert.equal((await pedir(null, 'GET', r)).codigo, 401, r);
  assert.equal((await pedir(null, 'POST', 'api/videos', {})).codigo, 401);
  assert.equal((await pedir({ galleta: 'sesion=inventada' }, 'GET', 'api/estado')).codigo, 401);
});

test('entrar y registrarse con invitación de un solo uso', async () => {
  assert.equal((await pedir(null, 'POST', 'api/entrar', { correo: 'ana@prueba.test', clave: 'mala' })).codigo, 401);
  const e = await pedir(null, 'POST', 'api/entrar', { correo: 'ANA@prueba.test', clave: CLAVE });
  assert.equal(e.codigo, 200);
  assert.match(e.cab.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  ana.galleta = e.galleta;

  const datos = { correo: 'beto@prueba.test', nombre: 'Beto', clave: CLAVE };
  assert.equal((await pedir(null, 'POST', 'api/registrar', { ...datos, codigo: 'falso' })).codigo, 403);
  const { d: inv } = await pedir(ana, 'POST', 'api/admin/invitaciones', { nota: 'Beto' });
  assert.equal((await pedir(null, 'POST', 'api/registrar', { ...datos, clave: 'corta', codigo: inv.codigo })).codigo, 400);
  // dos registros a la vez con el mismo código: solo entra uno
  const dos = await Promise.all([pedir(null, 'POST', 'api/registrar', { ...datos, codigo: inv.codigo }), pedir(null, 'POST', 'api/registrar', { ...datos, correo: 'otro@prueba.test', codigo: inv.codigo })]);
  assert.deepEqual(dos.map((x) => x.codigo).sort(), [200, 403]);
  const { rows: [u] } = await bd().query("select id, correo from usuarios where correo <> 'ana@prueba.test'");
  Object.assign(beto, u, { galleta: dos.find((x) => x.codigo === 200).galleta });
});

test('una cuenta nueva empieza vacía y sin publicar', async () => {
  const { d } = await pedir(beto, 'GET', 'api/estado');
  assert.deepEqual([d.items.length, d.config.publicacion.activa, d.config.automatico], [0, false, { definir: false, producir: false }]);
  assert.ok(Object.values(d.conexiones).every((x) => !x));
});

test('cada uno ve solo lo suyo, aunque los números de reto coincidan', async () => {
  await sembrar(ana, 'ana');
  await sembrar(beto, 'beto');
  for (const [u, t] of [[ana, 'ana'], [beto, 'beto']]) {
    const { d } = await pedir(u, 'GET', 'api/estado');
    assert.deepEqual(d.items.map((i) => i.gancho), [t]);
    assert.equal((await pedir(u, 'GET', 'api/videos/00001')).d.item.textos.titulo, t);
    const v = await fetch(`${BASE}/media/00001.mp4`, { headers: { Cookie: u.galleta } });
    assert.equal(await v.text(), `video de ${t}`);
  }
  const textos = { titulo: 'cambiado', descripcion: 'x', caption: 'x', tags: [] };
  assert.equal((await pedir(beto, 'PATCH', 'api/videos/00001', { textos })).codigo, 200);
  assert.equal((await pedir(ana, 'GET', 'api/videos/00001')).d.item.textos.titulo, 'ana');
  await sembrar(beto, 'beto');
});

test('opciones, tipos y ajustes son independientes', async () => {
  assert.equal((await pedir(beto, 'POST', 'api/opciones/gancho', { texto: 'Gancho solo de Beto' })).codigo, 200);
  assert.ok(!JSON.stringify((await pedir(ana, 'GET', 'api/opciones')).d).includes('Gancho solo de Beto'));
  assert.equal((await pedir(beto, 'PUT', 'api/config', { horas: ['07:15'] })).codigo, 200);
  assert.notDeepEqual((await pedir(ana, 'GET', 'api/estado')).d.config.horas, ['07:15']);
});

test('PostgreSQL impide cruzar cuentas aunque el código se equivoque', async () => {
  assert.equal((await bd().query('select * from retos')).rowCount, 0); // sin usuario fijado, nada
  await conUsuario(beto.id, async () => {
    assert.equal((await consulta('select * from retos where usuario_id = $1', [ana.id])).rowCount, 0);
    assert.equal((await consulta('update cola set estado = $1 where usuario_id = $2', ['x', ana.id])).rowCount, 0);
    await assert.rejects(consulta("insert into usados (usuario_id, puzzle_id) values ($1, 'x')", [ana.id]), /row-level security/);
  });
});

test('las claves se guardan cifradas, ligadas a su dueño, y no vuelven al navegador', async () => {
  const { rows: [r] } = await conUsuario(ana.id, () => consulta("select valor from credenciales where clave = 'YT_REFRESH_TOKEN'"));
  assert.ok(!r.valor.includes('token-de-ana') && !Buffer.from(r.valor, 'base64').toString('latin1').includes('token-de-ana'));
  assert.ok(!JSON.stringify((await pedir(ana, 'GET', 'api/cuenta')).d).includes('token-de'));
  await conUsuario(beto.id, async () => {
    await consulta("insert into credenciales (usuario_id, clave, valor) values ($1, 'META_APP_SECRET', $2)", [beto.id, r.valor]);
    await assert.rejects(cargarCredenciales(), /No se puede descifrar/);
    await guardarCredenciales({ META_APP_SECRET: null });
    await cargarCredenciales();
    assert.throws(() => requerir('ELEVENLABS_API_KEY'), /Falta conectar ElevenLabs/);
  });
  assert.equal((await pedir(beto, 'PUT', 'api/cuenta/alojamiento', { ALOJAMIENTO_GITHUB_REPO: '../../otro' })).codigo, 400);
});

test('protecciones del servidor', async () => {
  assert.equal((await pedir(ana, 'POST', 'api/videos/00001/sin-revisar', {}, { 'X-Panel': '' })).codigo, 403); // otra web no puede disparar acciones
  assert.equal((await pedir(beto, 'GET', 'api/admin')).codigo, 403);
  assert.equal((await pedir(beto, 'POST', 'api/admin/invitaciones', {})).codigo, 403);
  for (const r of ['..%2f..%2f.env', '%2e%2e/server.mjs', `media/..%2f..%2f${ana.id}%2fout%2fpuzzle-00001.mp4`]) assert.ok([400, 404].includes((await pedir(beto, 'GET', r)).codigo), r);
  assert.match((await pedir(beto, 'GET', 'oauth/youtube?state=inventado&code=x')).cab.get('location'), /caduc/);
});

test('la autorización de Google solo sirve a quien la empezó', async () => {
  const { cab } = await pedir(ana, 'GET', 'oauth/youtube/iniciar');
  const state = new URL(cab.get('location')).searchParams.get('state');
  assert.ok(state);
  assert.match((await pedir(beto, 'GET', `oauth/youtube?state=${state}&code=x`)).cab.get('location'), /caduc/);
});

test('cambios simultáneos: ninguno se pierde', async () => {
  const n = 12;
  const r = await Promise.all(Array.from({ length: n }, (_, i) => pedir(beto, 'POST', 'api/opciones/cierre', { texto: `Cierre simultáneo ${i}` })));
  assert.ok(r.every((x) => x.codigo === 200), JSON.stringify(r.find((x) => x.codigo !== 200)?.d));
  const { d } = await pedir(beto, 'GET', 'api/opciones');
  assert.equal(d.grupos.find((g) => g.clave === 'cierre').opciones.filter((o) => o.texto.startsWith('Cierre simultáneo')).length, n);
});

test('publicar usa las claves de cada cuenta, y dos ejecuciones a la vez no repiten', async () => {
  fs.writeFileSync(LOG, '');
  const dos = await Promise.all([publicar(), publicar()]);
  assert.ok(dos.every((x) => x.codigo === 0), dos.map((x) => x.salida).join('\n'));
  await publicar();
  const llamadas = fs.readFileSync(LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(llamadas.filter((l) => l.url.includes('uploadType')).map((l) => l.auth).sort(), ['Bearer acceso-token-de-ana', 'Bearer acceso-token-de-beto']);
  for (const u of [ana, beto]) assert.equal((await conUsuario(u.id, () => leer(() => leerItem('00001')))).estado, 'publicado');
});

test('el tablero se puede ver con otro FEN y otras jugadas sin guardar', async () => {
  const fen = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1';
  const ver = (b) => pedir(ana, 'POST', 'api/posiciones', b);
  const bien = (await ver({ fen, jugadas: ['Ra8#'] })).d;
  assert.deepEqual([bien.error, bien.posiciones.length, bien.posiciones[1].hasta], [null, 2, 'a8']);
  const mal = (await ver({ fen, jugadas: ['Ra7', 'Qh1', 'Ra8#'] })).d;
  assert.deepEqual([mal.error.k, mal.posiciones.length], [1, 2]);
  assert.equal((await ver({ fen: 'nada', jugadas: [] })).codigo, 400);
  assert.equal((await pedir(null, 'POST', 'api/posiciones', { fen, jugadas: [] })).codigo, 401);
});

test('métricas de YouTube: sin Analytics, salen las básicas con el aviso', async () => {
  const r = await correr(['--import', './pruebas/red-falsa.mjs', 'scripts/metricas.mjs']);
  assert.equal(r.codigo, 0, r.salida);
  const { metricas: m } = (await pedir(ana, 'GET', 'api/estado')).d;
  assert.deepEqual(m.videos['00001'].youtube, { vistas: 123, likes: 4, comentarios: 0 });
  assert.match(m.errores.youtube, /Analytics API.*https:\/\/console\.cloud\.google\.com/);
});

test('si el proceso muere mientras sube, no se vuelve a publicar solo', async () => {
  await sembrar(ana, 'ana');
  assert.equal((await publicar([], { RED_FALSA_MORIR: 'subida.falsa' })).codigo, 9);
  fs.writeFileSync(LOG, '');
  await publicar();
  assert.equal(fs.readFileSync(LOG, 'utf8'), '');
  const item = await conUsuario(ana.id, () => leer(() => leerItem('00001')));
  assert.equal(item.plataformas.youtube.estado, 'fallido');
  assert.match(item.plataformas.youtube.error, /Se cortó/);
  assert.equal((await pedir(ana, 'POST', 'api/videos/00001/reintentar', {})).codigo, 200);
});

test('definir retos desde el panel: a la vez, en cuentas distintas', { skip: !fs.existsSync(path.join(DATA, 'banco.jsonl')) && 'falta data/banco.jsonl' }, async () => {
  const fecha = fechaMasDias(fechaLocal(), 3);
  const huecos = ['10:00', '11:00', '12:00'].map((hora) => ({ fecha, hora }));
  const lanzar = await Promise.all([ana, beto].map((u) => pedir(u, 'POST', 'api/generar', { huecos, soloDefinir: true })));
  assert.deepEqual(lanzar.map((x) => x.codigo), [200, 200]);
  assert.equal((await pedir(ana, 'POST', 'api/videos', { fecha, hora: '13:00', tipo: 'mate' })).codigo, 200);
  for (let i = 0; ; i++) {
    const e = await Promise.all([ana, beto].map(async (u) => (await pedir(u, 'GET', 'api/estado')).d));
    assert.ok(e.every((x) => x.tareas.length === 1), 'cada uno ve solo sus tareas');
    if (e.every((x) => x.tareas.every((t) => t.estado === 'lista'))) { assert.deepEqual(e.map((x) => x.items.length), [5, 4]); break; }
    assert.ok(i < 60 && !e.some((x) => x.tareas.some((t) => t.estado === 'error')), JSON.stringify(e.map((x) => x.tareas)));
    await new Promise((ok) => setTimeout(ok, 500));
  }
  const [a] = await Promise.all([pedir(ana, 'POST', 'api/videos', { fecha, hora: '13:00', tipo: 'mate' })]);
  assert.equal(a.codigo, 409); // hueco ocupado
});

test('cambiar la contraseña cierra las demás sesiones; desactivar la cuenta, todas', async () => {
  const otra = await pedir(null, 'POST', 'api/entrar', { correo: beto.correo, clave: CLAVE });
  assert.equal((await pedir(beto, 'POST', 'api/cuenta/clave', { actual: 'mala', nueva: 'otra-clave-larga' })).codigo, 401);
  assert.equal((await pedir(beto, 'POST', 'api/cuenta/clave', { actual: CLAVE, nueva: 'otra-clave-larga' })).codigo, 200);
  assert.equal((await pedir({ galleta: otra.galleta }, 'GET', 'api/yo')).codigo, 401);
  assert.equal((await pedir(beto, 'GET', 'api/yo')).codigo, 200);
  assert.equal((await pedir(ana, 'PATCH', `api/admin/usuarios/${beto.id}`, { activo: false })).codigo, 200);
  assert.equal((await pedir(beto, 'GET', 'api/yo')).codigo, 401);
  assert.ok(!(await publicar(['--simular'])).salida.includes(beto.correo));
});

test('se frenan los intentos repetidos de adivinar una contraseña', async () => {
  let r;
  for (let i = 0; i < 9; i++) r = await pedir(null, 'POST', 'api/entrar', { correo: 'ana@prueba.test', clave: `mala${i}` });
  assert.equal(r.codigo, 429);
});

test('la cola sigue ordenada por fecha', async () => {
  const c = await conUsuario(ana.id, () => leer(leerCola));
  assert.deepEqual(c.map((x) => x.publicarEn), c.map((x) => x.publicarEn).sort());
  assert.ok(await invitar('x'));
});
