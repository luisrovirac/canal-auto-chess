// Publica lo que toca de la cola (data/cola). Pensado para correr cada 10 min desde cron.
//   pnpm publicar                                  → publica el siguiente video vencido (uno por ejecución)
//   pnpm publicar --id 2 [--solo youtube] [--privado] [--ya]
//   Sin --id respeta la pausa (config → publicacion.activa). Con --id X --ya se publica aunque esté en pausa.
//       --ya: no espera a su hora · --solo: una plataforma · --privado: YouTube en privado (pruebas)
//       --video-url <https://...mp4>: Instagram descarga el video de ese enlace público (solo con --id)
//       --simular: dice qué publicaría ahora, sin publicar ni cambiar nada
// Cada plataforma se reintenta por separado hasta `reintentosMax`; nunca se publica dos veces en la misma.
import fs from 'fs';
import path from 'path';
import { ROOT, cargarEnv, config, log, conCandado, normalizarId } from './lib/util.mjs';
import { leerCola, guardarItem as guardar, reglas, impedimento, atrasado, recalcularEstado } from './lib/cola.mjs';
import { publicarYouTube } from './pub/youtube.mjs';
import { publicarInstagram, publicarFacebook } from './pub/meta.mjs';

cargarEnv();
if (process.argv.includes('--video-url') && !process.argv.includes('--id')) throw new Error('--video-url necesita --id');
const cfg = config();
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const bandera = (k) => process.argv.includes(k);
const PUB = { youtube: publicarYouTube, facebook: publicarFacebook, instagram: publicarInstagram };

async function publicarItem(item) {
  const activas = Object.entries(cfg.plataformas).filter(([p, c]) => c.activa && (!arg('--solo') || arg('--solo') === p)).map(([p]) => p);
  log(`Publicando ${item.id} (${item.fecha} ${item.hora}) en ${activas.join(', ')}`);
  for (const p of activas) {
    const est = (item.plataformas[p] ??= { estado: 'pendiente', intentos: 0 });
    if (est.estado === 'ok') continue;
    if (est.intentos >= cfg.reintentosMax) continue;
    est.intentos++;
    try {
      const r = await PUB[p](item, cfg, { privado: bandera('--privado'), videoUrl: arg('--video-url') });
      Object.assign(est, { estado: 'ok', ...r, publicado: new Date().toISOString(), error: undefined });
      log(`  ✓ ${p}: ${r.url ?? r.id}`);
      if (r.aviso) log(`  ⚠ ${r.aviso}`);
    } catch (e) {
      est.error = e.message;
      est.estado = est.intentos >= cfg.reintentosMax ? 'fallido' : 'pendiente';
      log(`  ✗ ${p} (intento ${est.intentos}/${cfg.reintentosMax}): ${e.message}`);
    }
    guardar(item);
  }
  recalcularEstado(item, cfg);
  guardar(item);
}

// Borra video, portada y voz de lo publicado hace más de `conservarDias` (el JSON del puzzle y el registro se quedan).
function limpiar(cola) {
  const limite = Date.now() - cfg.conservarDias * 86_400_000;
  for (const item of cola) {
    if (item.estado !== 'publicado' || item.limpio || new Date(item.publicarEn) > limite) continue;
    for (const f of [item.video, item.portada]) fs.rmSync(path.join(ROOT, f), { force: true });
    fs.rmSync(path.join(ROOT, 'public', 'voz', item.id), { recursive: true, force: true });
    item.limpio = true;
    guardar(item);
    log(`Limpieza: archivos de ${item.id} borrados`);
  }
}

await conCandado('publicar', 60, async () => {
  const cola = leerCola();
  let item;
  if (arg('--id')) {
    item = cola.find((c) => c.id === normalizarId(arg('--id')));
    if (!item) throw new Error(`No hay ${arg('--id')} en la cola`);
    const no = impedimento(item, cfg);
    if (no) throw new Error(`${item.id} no se publica: ${no}`);
    if (!bandera('--ya') && !reglas(cfg).activa) return log('Publicación en pausa (config → publicacion.activa). Usa --ya para forzar este video.');
    if (!bandera('--ya') && new Date(item.publicarEn) > new Date()) return log(`${item.id} es para ${item.fecha} ${item.hora}; usa --ya para publicarlo ahora.`);
  } else if (!reglas(cfg).activa) {
    log('Publicación en pausa: no se publica nada.');
  } else {
    // los que llevan demasiado retraso no salen solos: hay que darles otra fecha (evita una ráfaga al quitar la pausa)
    item = cola.find((c) => ['pendiente', 'parcial'].includes(c.estado) && new Date(c.publicarEn) <= new Date() && !atrasado(c, cfg) && !impedimento(c, cfg));
  }
  if (bandera('--simular')) {
    const activas = Object.entries(cfg.plataformas).filter(([p, c]) => c.activa && (!arg('--solo') || arg('--solo') === p) && item?.plataformas[p]?.estado !== 'ok').map(([p]) => p);
    return log(item ? `[simulación] Publicaría ${item.id} (${item.fecha} ${item.hora}) en ${activas.join(', ')}` : '[simulación] No toca publicar nada ahora.');
  }
  if (item) await publicarItem(item);
  limpiar(cola);
});
