// pnpm render 1  →  out/puzzle-00001.mp4  (los registrados en src/puzzles.ts; los del panel: pnpm rehacer)
import { execFileSync } from 'child_process';
import { normalizarId } from './lib/util.mjs';
const id = normalizarId(process.argv[2]);
if (!id) throw new Error('Uso: pnpm render <id>');
execFileSync(process.execPath, ['node_modules/@remotion/cli/remotion-cli.js', 'render', 'src/index.ts', `puzzle-${id}`, `out/puzzle-${id}.mp4`], { stdio: 'inherit' });
