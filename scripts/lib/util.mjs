// Utilidades compartidas por los scripts de automatización.
import fs from 'fs';
import path from 'path';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const DATA = path.join(ROOT, 'data');
export const COLA = path.join(DATA, 'cola');
export const OUT = path.join(ROOT, 'out');
const ENV = path.join(ROOT, '.env');

// Carga .env en process.env (sin pisar variables ya definidas en el entorno).
export function cargarEnv() {
  if (!fs.existsSync(ENV)) return;
  for (const l of fs.readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2].trim();
  }
}

// Escribe o actualiza claves en .env conservando el resto. Nunca imprime valores.
export function guardarEnv(valores) {
  const lineas = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8').split(/\r?\n/) : [];
  for (const [k, v] of Object.entries(valores)) {
    const i = lineas.findIndex((l) => l.startsWith(k + '='));
    if (i >= 0) lineas[i] = `${k}=${v}`;
    else lineas.splice(lineas.at(-1) === '' ? lineas.length - 1 : lineas.length, 0, `${k}=${v}`);
    process.env[k] = v;
  }
  fs.writeFileSync(ENV, lineas.join('\n').replace(/\n*$/, '\n'));
}

export function requerirEnv(...claves) {
  const faltan = claves.filter((k) => !process.env[k]);
  if (faltan.length) throw new Error(`Falta en .env: ${faltan.join(', ')}`);
  return claves.map((k) => process.env[k]);
}

export const leerJSON = (f, def) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def);
export function escribirJSON(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2) + '\n');
  fs.renameSync(tmp, f);
}

export const config = () => leerJSON(path.join(ROOT, 'config', 'automatizacion.json'));

export const log = (...a) => {
  const d = new Date();
  console.log(`${fechaLocal(d)} ${d.toTimeString().slice(0, 8)}`, ...a);
};
// Los videos se numeran con cinco cifras (00001). En los comandos vale también "12".
export const normalizarId = (s) => (/^\d+$/.test(s ?? '') ? String(+s).padStart(5, '0') : s);
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Fecha local AAAA-MM-DD (hora de la máquina; en el servidor, la de su TZ).
export const fechaLocal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function fechaMasDias(fecha, n) {
  const [y, m, d] = fecha.split('-').map(Number);
  return fechaLocal(new Date(y, m - 1, d + n));
}
// "2026-12-22" + "13:00" → Date local
export function momento(fecha, hora) {
  const [y, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
}

// Candado por archivo para que dos ejecuciones del cron no se pisen.
// Si el proceso que lo tenía murió (o lleva más de `maxMin` minutos), se libera.
// Si está ocupado: sale sin hacer nada o, con `esperar` (segundos), aguarda su turno y falla si no llega.
export async function conCandado(nombre, maxMin, fn, { esperar = 0 } = {}) {
  const f = path.join(DATA, `${nombre}.lock`);
  fs.mkdirSync(DATA, { recursive: true });
  const limite = Date.now() + esperar * 1000;
  for (;;) {
    let c = {};
    try { c = leerJSON(f, {}); } catch {} // a medio escribir
    let vivo = false;
    try { process.kill(c.pid, 0); vivo = true; } catch {}
    if (!vivo || Date.now() - c.desde >= maxMin * 60_000) break;
    if (!esperar) return log(`(${nombre} ya está en marcha, pid ${c.pid}; salgo)`);
    if (Date.now() > limite) throw new Error(`Hay otra operación en marcha (${nombre}). Prueba en un momento.`);
    await dormir(300);
  }
  fs.writeFileSync(f, JSON.stringify({ pid: process.pid, desde: Date.now() }));
  try { return await fn(); } finally { fs.rmSync(f, { force: true }); }
}
