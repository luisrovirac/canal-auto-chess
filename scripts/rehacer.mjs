// Etapa 2: crea los videos de los retos ya revisados, o rehace uno tras editarlo. Siempre con --usuario correo (o CANAL_USUARIO).
//   pnpm producir                → todos los que estén en "etapa 1 · revisado"
//   pnpm producir 12 13          → solo esos (tienen que estar revisados)
//   pnpm rehacer 12              → igual: aplica los cambios hechos a un video que ya existía
import { normalizarId, log } from './lib/util.mjs';
import { conCandado, leer } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { leerCola, revision } from './lib/cola.mjs';
import { producir } from './lib/producir.mjs';

await comandoDeUsuario(async () => {
  const args = process.argv.slice(2);
  let ids = args.filter((a) => !a.startsWith('--')).map(normalizarId);
  const revisados = args.includes('--revisados') && !ids.length;
  if (!ids.length && !revisados) throw new Error('Uso: pnpm rehacer <id>  ·  pnpm producir [id…]');
  await conCandado('generar', async () => {
    if (revisados) ids = await leer(() => leerCola().filter((i) => revision(i) === 'e1-revisado').map((i) => i.id));
    if (!ids.length) return log('No hay retos revisados en la etapa 1: nada que crear.');
    log(`Creando ${ids.length} video(s): ${ids.join(', ')}`);
    if ((await producir(ids)).length) process.exitCode = 1;
  }, revisados ? {} : { esperar: 4 * 3600 });
});
