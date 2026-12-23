// Utilidades compartidas por los scripts de automatización.
import fs from 'fs';
import path from 'path';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const DATA = path.join(ROOT, 'data');
const ENV = path.join(ROOT, '.env');

// Carga .env en process.env (sin pisar variables ya definidas en el entorno).
export function cargarEnv() {
  if (!fs.existsSync(ENV)) return;
  for (const l of fs.readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2].trim();
  }
}

export const leerJSON = (f, def) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def);
export function escribirJSON(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2) + '\n');
  fs.renameSync(tmp, f);
}

// La de partida, común a todos. La de cada usuario: config() en cola.mjs.
export const configBase = () => leerJSON(path.join(ROOT, 'config', 'automatizacion.json'));

export const log = (...a) => {
  const d = new Date();
  console.log(`${fechaLocal(d)} ${d.toTimeString().slice(0, 8)}`, ...a);
};
// Los videos se numeran con cinco cifras (00001). En los comandos vale también "12".
export const normalizarId = (s) => (/^\d+$/.test(s ?? '') ? String(+s).padStart(5, '0') : s);
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Fecha local AAAA-MM-DD (hora de la máquina: la misma para todos los usuarios).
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
