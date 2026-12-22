// Etapa 2: crea los videos de los retos ya revisados, o rehace uno tras editarlo.
//   pnpm producir                → todos los que estén en "etapa 1 · revisado"
//   pnpm producir 12 13          → solo esos (tienen que estar revisados)
//   pnpm rehacer 12              → igual: aplica los cambios hechos a un video que ya existía
import { cargarEnv, normalizarId, log, conCandado } from './lib/util.mjs';
import { leerCola, revision } from './lib/cola.mjs';
import { producir } from './lib/producir.mjs';

cargarEnv();
const args = process.argv.slice(2);
let ids = args.filter((a) => !a.startsWith('--')).map(normalizarId);
const revisados = args.includes('--revisados') && !ids.length;
if (!ids.length && !revisados) throw new Error('Uso: pnpm rehacer <id>  ·  pnpm producir [id…]');

let hecho = false;
await conCandado('generar', 240, async () => {
  hecho = true;
  if (revisados) ids = leerCola().filter((i) => revision(i) === 'e1-revisado').map((i) => i.id);
  if (!ids.length) return log('No hay retos revisados en la etapa 1: nada que crear.');
  log(`Creando ${ids.length} video(s): ${ids.join(', ')}`);
  const fallos = await producir(ids);
  if (fallos.length) process.exitCode = 1;
});
if (!hecho) {
  log('No se creó nada: hay otra generación en marcha.');
  if (!revisados) process.exitCode = 1;
}
