// pnpm portada 1            → out/portada-00001.png (variante automática o la de puzzle.portada.variante)
// pnpm portada 1 todas      → los 3 estilos 3D, para elegir (planas → los otros 4)
// pnpm portada 1 rey        → una variante concreta
import { execFileSync } from 'child_process';
import { normalizarId } from './lib/util.mjs';
const [idArg, cual] = process.argv.slice(2);
const id = normalizarId(idArg);
if (!id) throw new Error('Uso: pnpm portada <id> [todas|caos|ruta|lluvia|planas|zoom|rey|tablero|mitad]');
const lista = cual === 'todas' ? ['caos', 'ruta', 'lluvia'] : cual === 'planas' ? ['zoom', 'rey', 'tablero', 'mitad'] : [cual];
for (const v of lista) {
  const nombre = `portada-${id}${v ? '-' + v : ''}`;
  execFileSync(process.execPath, ['node_modules/@remotion/cli/remotion-cli.js', 'still', 'src/index.ts', nombre, `out/${nombre}.png`, '--gl=angle'], { stdio: 'inherit' });
}
