// Cuentas, sesiones e invitaciones.
import crypto from 'crypto';
import path from 'path';
import { promisify } from 'util';
import { ROOT, leerJSON } from './util.mjs';
import { bd, transaccion, fijarUsuario } from './bd.mjs';

const scrypt = promisify(crypto.scrypt);
const COSTE = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DIAS_SESION = 30;
const DIAS_INVITACION = 7;
class ErrorCuenta extends Error { constructor(m, codigo = 400) { super(m); this.codigo = codigo; } }
const exigir = (c, m, codigo) => { if (!c) throw new ErrorCuenta(m, codigo); };
const huella = (s) => crypto.createHash('sha256').update(s).digest('hex');
const aleatorio = (n = 32) => crypto.randomBytes(n).toString('base64url');

async function cifrarClave(clave) {
  const sal = crypto.randomBytes(16);
  return `${sal.toString('base64')}$${(await scrypt(clave, sal, 32, COSTE)).toString('base64')}`;
}
async function claveCorrecta(clave, guardada) {
  const [sal, h] = guardada.split('$').map((x) => Buffer.from(x, 'base64'));
  return crypto.timingSafeEqual(await scrypt(clave, sal, 32, COSTE), h);
}
const FALSA = cifrarClave(aleatorio()); // para tardar lo mismo aunque el correo no exista

export const limpiarCorreo = (v) => {
  const c = String(v ?? '').trim().toLowerCase();
  exigir(c.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), 'El correo no es válido');
  return c;
};
const limpiarNombre = (v) => {
  const n = String(v ?? '').trim();
  exigir(n && n.length <= 60, 'Escribe tu nombre (máximo 60 caracteres)');
  return n;
};
const limpiarClave = (v) => {
  exigir(typeof v === 'string' && v.length >= 10 && v.length <= 200, 'La contraseña debe tener al menos 10 caracteres');
  return v;
};

// Con qué empieza una cuenta: las frases y tipos de config/, y todo lo que publica o gasta, apagado.
export function ajustesIniciales() {
  const base = (n) => leerJSON(path.join(ROOT, 'config', `${n}.json`));
  const a = base('automatizacion');
  a.publicacion = { ...a.publicacion, activa: false, requiereAprobacion: true };
  a.automatico = { definir: false, producir: false };
  for (const p of Object.values(a.plataformas)) p.activa = false;
  return { automatizacion: a, opciones: base('opciones'), tipos: base('tipos') };
}
async function insertar(cl, { correo, nombre, clave, admin = false }) {
  const { rows: [u] } = await cl.query('insert into usuarios (correo, nombre, clave, admin) values ($1, $2, $3, $4) on conflict (correo) do nothing returning id, correo, nombre, admin', [correo, nombre, clave, admin]);
  exigir(u, 'No se pudo crear la cuenta con ese correo', 409);
  await fijarUsuario(cl, u.id);
  for (const [n, d] of Object.entries(ajustesIniciales())) await cl.query('insert into ajustes (usuario_id, nombre, datos) values ($1, $2, $3)', [u.id, n, JSON.stringify(d)]);
  return u;
}
export async function crearUsuario({ correo, nombre, clave, admin }) {
  const datos = { correo: limpiarCorreo(correo), nombre: limpiarNombre(nombre), clave: await cifrarClave(limpiarClave(clave)), admin };
  return transaccion((cl) => insertar(cl, datos));
}
// Registro con invitación: la invitación se gasta solo si la cuenta se llega a crear.
export async function registrar({ codigo, correo, nombre, clave }) {
  exigir(typeof codigo === 'string' && codigo.trim(), 'Hace falta un código de invitación');
  const datos = { correo: limpiarCorreo(correo), nombre: limpiarNombre(nombre), clave: limpiarClave(clave) };
  const h = huella(codigo.trim());
  const valida = 'codigo_hash = $1 and usada is null and caduca > now()';
  // comprobar antes de cifrar: así un código falso no hace trabajar al servidor
  exigir((await bd().query(`select 1 from invitaciones where ${valida}`, [h])).rowCount, 'El código de invitación no vale o ya se usó', 403);
  datos.clave = await cifrarClave(datos.clave);
  return transaccion(async (cl) => {
    const { rows: [inv] } = await cl.query(`update invitaciones set usada = now() where ${valida} returning id`, [h]);
    exigir(inv, 'El código de invitación no vale o ya se usó', 403);
    const u = await insertar(cl, datos);
    await cl.query('update invitaciones set usada_por = $2 where id = $1', [inv.id, u.id]);
    return u;
  });
}
export async function comprobarEntrada(correo, clave) {
  const c = String(correo ?? '').trim().toLowerCase().slice(0, 200);
  const { rows: [u] } = await bd().query('select id, correo, nombre, admin, activo, clave from usuarios where correo = $1', [c]);
  const bien = await claveCorrecta(String(clave ?? '').slice(0, 200), u?.clave ?? await FALSA);
  exigir(u && bien, 'Correo o contraseña incorrectos', 401);
  exigir(u.activo, 'Esta cuenta está desactivada', 403);
  return u;
}

export async function abrirSesion(uid) {
  const token = aleatorio();
  await bd().query('delete from sesiones where caduca < now()');
  await bd().query('insert into sesiones (token_hash, usuario_id, caduca) values ($1, $2, now() + make_interval(days => $3))', [huella(token), uid, DIAS_SESION]);
  return { token, segundos: DIAS_SESION * 86_400 };
}
export async function usuarioDeSesion(token) {
  if (!token) return null;
  const { rows: [u] } = await bd().query('select u.id, u.correo, u.nombre, u.admin from sesiones s join usuarios u on u.id = s.usuario_id where s.token_hash = $1 and s.caduca > now() and u.activo', [huella(token)]);
  return u ?? null;
}
export const cerrarSesion = (token) => bd().query('delete from sesiones where token_hash = $1', [huella(token)]);

// Cambiar la contraseña cierra las demás sesiones.
export async function cambiarClave(uid, nueva, tokenActual) {
  const clave = await cifrarClave(limpiarClave(nueva));
  await transaccion(async (cl) => {
    await cl.query('update usuarios set clave = $2 where id = $1', [uid, clave]);
    await cl.query('delete from sesiones where usuario_id = $1 and token_hash <> $2', [uid, tokenActual ? huella(tokenActual) : '']);
  });
}

// ───────────────────────── administración ─────────────────────────
export async function invitar(nota = '') {
  const codigo = aleatorio(16);
  const { rows: [i] } = await bd().query('insert into invitaciones (codigo_hash, nota, caduca) values ($1, $2, now() + make_interval(days => $3)) returning id, caduca', [huella(codigo), String(nota).trim().slice(0, 100), DIAS_INVITACION]);
  return { ...i, codigo }; // el código solo se ve ahora: se guarda su huella
}
export const listarInvitaciones = async () => (await bd().query('select id, nota, creada, caduca from invitaciones where usada is null and caduca > now() order by creada desc')).rows;
export const borrarInvitacion = (id) => bd().query('delete from invitaciones where id = $1 and usada is null', [id]);
export const listarUsuarios = async () => (await bd().query('select id, correo, nombre, admin, activo, creado from usuarios order by creado')).rows;
export const usuariosActivos = async () => (await bd().query('select id, correo from usuarios where activo order by creado')).rows;
export async function activarUsuario(id, activo) {
  await transaccion(async (cl) => {
    const { rowCount } = await cl.query('update usuarios set activo = $2 where id = $1', [id, activo]);
    exigir(rowCount, 'Esa cuenta no existe', 404);
    if (!activo) await cl.query('delete from sesiones where usuario_id = $1', [id]);
  });
}
export async function buscarUsuario(correo) {
  const { rows: [u] } = await bd().query('select id, correo, activo from usuarios where correo = $1', [limpiarCorreo(correo)]);
  if (!u) throw new Error(`No existe la cuenta ${correo}`);
  return u;
}
export const claveAlAzar = () => aleatorio(12);
