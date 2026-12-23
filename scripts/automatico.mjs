// Trabajo automático de cada cuenta que lo tenga activado (panel → Ajustes). Pensado para cron.
//   node scripts/automatico.mjs definir     → etapa 1 de los huecos de mañana (no gasta nada)
//   node scripts/automatico.mjs producir    → crea los videos de los retos ya revisados (gasta voz de ElevenLabs de esa cuenta)
// Cada cuenta va en su propio proceso, una detrás de otra.
import path from 'path';
import { spawn } from 'child_process';
import { ROOT, log } from './lib/util.mjs';
import { conCandado, conUsuario, leer } from './lib/bd.mjs';
import { comando } from './lib/cli.mjs';
import { usuariosActivos } from './lib/usuarios.mjs';
import { config } from './lib/cola.mjs';

const TRABAJOS = { definir: ['generar.mjs', '--etapa', '1'], producir: ['rehacer.mjs', '--revisados'] };
const que = process.argv[2];

await comando(async () => {
  if (!Object.hasOwn(TRABAJOS, que)) throw new Error('Uso: automatico.mjs definir | producir');
  await conCandado(`automatico-${que}`, async () => {
    for (const u of await usuariosActivos()) {
      if (!(await conUsuario(u.id, () => leer(config))).automatico?.[que]) continue;
      log(`${que}: ${u.correo}`);
      const [script, ...args] = TRABAJOS[que];
      await new Promise((ok) => {
        const p = spawn(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { cwd: ROOT, env: { ...process.env, CANAL_USUARIO: u.id }, stdio: 'inherit', windowsHide: true });
        p.on('error', (e) => { log(e.message); ok(); });
        p.on('close', ok);
      });
    }
  }, { global: true });
});
