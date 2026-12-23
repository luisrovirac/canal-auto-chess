// Publica lo que toca de la cola de cada usuario. Pensado para correr cada 10 min desde cron.
//   pnpm publicar                                  → publica el siguiente video vencido de cada cuenta activa (uno por cuenta y ejecución)
//   pnpm publicar --id 2 [--solo youtube] [--privado] [--ya]
//   Con --usuario correo, solo esa cuenta. Con --id es obligatorio.
//   Sin --id respeta la pausa (config → publicacion.activa). Con --id X --ya se publica aunque esté en pausa.
//       --ya: no espera a su hora · --solo: una plataforma · --privado: YouTube en privado (pruebas)
//       --video-url <https://...mp4>: Instagram descarga el video de ese enlace público (solo con --id)
//       --simular: dice qué publicaría ahora, sin publicar ni cambiar nada
// Cada plataforma se reintenta por separado hasta `reintentosMax`; nunca se publica dos veces en la misma:
// antes de subir se anota `enCurso`. Si el proceso muere a mitad, no se sabe si salió: se marca como fallido y no se reintenta solo.
import fs from 'fs';
import { log, normalizarId } from './lib/util.mjs';
import { archivo, conCandado, conUsuario, escribir, insistir, leer } from './lib/bd.mjs';
import { comando, usuarioPedido } from './lib/cli.mjs';
import { cargarCredenciales } from './lib/credenciales.mjs';
import { usuariosActivos } from './lib/usuarios.mjs';
import { config, leerCola, leerItem, guardarItem, reglas, impedimento, atrasado, recalcularEstado } from './lib/cola.mjs';
import { publicarYouTube } from './pub/youtube.mjs';
import { publicarInstagram, publicarFacebook } from './pub/meta.mjs';

const A_LA_VEZ = 3; // cuentas publicando al mismo tiempo
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const bandera = (k) => process.argv.includes(k);
const PUB = { youtube: publicarYouTube, facebook: publicarFacebook, instagram: publicarInstagram };

// Cambia el estado de una plataforma sobre los datos actuales (no sobre la copia de antes de subir).
const anotar = (id, p, cambio) => insistir(() => escribir(() => {
  const cfg = config();
  const item = leerItem(id);
  const est = (item.plataformas[p] ??= { estado: 'pendiente', intentos: 0 });
  delete est.enCurso;
  cambio(est, cfg);
  recalcularEstado(item, cfg);
  guardarItem(item);
  return est;
}));

async function publicarItem(item, cfg) {
  const activas = Object.entries(cfg.plataformas).filter(([p, c]) => c.activa && (!arg('--solo') || arg('--solo') === p)).map(([p]) => p);
  log(`Publicando ${item.id} (${item.fecha} ${item.hora}) en ${activas.join(', ')}`);
  for (const p of activas) {
    const antes = item.plataformas[p] ?? { estado: 'pendiente', intentos: 0 };
    if (antes.estado === 'ok' || antes.intentos >= cfg.reintentosMax) continue;
    await anotar(item.id, p, (est) => { est.intentos++; est.enCurso = new Date().toISOString(); });
    let r;
    try { r = await PUB[p](item, cfg, { privado: bandera('--privado'), videoUrl: arg('--video-url') }); } catch (e) {
      const est = await anotar(item.id, p, (x) => Object.assign(x, { error: e.message, estado: x.intentos >= cfg.reintentosMax ? 'fallido' : 'pendiente' }));
      log(`  ✗ ${p} (intento ${est.intentos}/${cfg.reintentosMax}): ${e.message}`);
      continue;
    }
    await anotar(item.id, p, (x) => Object.assign(x, { estado: 'ok', ...r, publicado: new Date().toISOString(), error: undefined }));
    log(`  ✓ ${p}: ${r.url ?? r.id}`);
    if (r.aviso) log(`  ⚠ ${r.aviso}`);
  }
}

// Con el candado `publicar` puesto nadie más publica: un `enCurso` que siga ahí es de un proceso que murió.
function cerrarCortados(cfg) {
  for (const item of leerCola()) {
    const cortadas = Object.entries(item.plataformas).filter(([, e]) => e.enCurso);
    if (!cortadas.length) continue;
    for (const [p, e] of cortadas) {
      delete e.enCurso;
      Object.assign(e, { estado: 'fallido', intentos: cfg.reintentosMax, error: 'Se cortó mientras se publicaba. Mira en la plataforma si salió antes de reintentar.' });
      log(`  ✗ ${item.id} ${p}: la publicación anterior se cortó; no se reintenta sola`);
    }
    recalcularEstado(item, cfg);
    guardarItem(item);
  }
}

// Borra video, portada y voz de lo publicado hace más de `conservarDias` (los datos del reto y el registro se quedan).
function limpiar(cfg) {
  const limite = Date.now() - cfg.conservarDias * 86_400_000;
  for (const item of leerCola()) {
    if (item.estado !== 'publicado' || item.limpio || new Date(item.publicarEn) > limite) continue;
    for (const f of [item.video, item.portada]) fs.rmSync(archivo(f), { force: true });
    fs.rmSync(archivo('publico', 'voz', item.id), { recursive: true, force: true });
    item.limpio = true;
    guardarItem(item);
    log(`Limpieza: archivos de ${item.id} borrados`);
  }
}

// Qué toca publicar ahora (undefined = nada).
function elegir(cfg) {
  if (arg('--id')) {
    const item = leerItem(normalizarId(arg('--id')));
    if (!item) throw new Error(`No hay ${arg('--id')} en la cola`);
    const no = impedimento(item, cfg);
    if (no) throw new Error(`${item.id} no se publica: ${no}`);
    if (!bandera('--ya') && !reglas(cfg).activa) return log('Publicación en pausa. Usa --ya para forzar este video.');
    if (!bandera('--ya') && new Date(item.publicarEn) > new Date()) return log(`${item.id} es para ${item.fecha} ${item.hora}; usa --ya para publicarlo ahora.`);
    return item;
  }
  if (!reglas(cfg).activa) return undefined;
  // los que llevan demasiado retraso no salen solos: hay que darles otra fecha (evita una ráfaga al quitar la pausa)
  return leerCola().find((c) => ['pendiente', 'parcial'].includes(c.estado) && new Date(c.publicarEn) <= new Date() && !atrasado(c, cfg) && !impedimento(c, cfg));
}

async function publicarCuenta(correo) {
  if (bandera('--simular')) {
    const [item, cfg] = await leer(() => { const c = config(); return [elegir(c), c]; });
    const activas = Object.entries(cfg.plataformas).filter(([p, c]) => c.activa && (!arg('--solo') || arg('--solo') === p) && item?.plataformas[p]?.estado !== 'ok').map(([p]) => p);
    return log(`[simulación] ${correo}: ${item ? `publicaría ${item.id} (${item.fecha} ${item.hora}) en ${activas.join(', ')}` : 'no toca publicar nada ahora'}`);
  }
  await conCandado('publicar', async () => {
    const [item, cfg] = await escribir(() => { const c = config(); cerrarCortados(c); return [elegir(c), c]; });
    if (item) {
      await cargarCredenciales();
      await publicarItem(item, cfg);
    }
    await escribir(() => limpiar(cfg));
  });
}

await comando(async () => {
  const uid = await usuarioPedido();
  if (bandera('--video-url') && !bandera('--id')) throw new Error('--video-url necesita --id');
  if (bandera('--id') && !uid) throw new Error('--id necesita --usuario correo');
  const cuentas = (await usuariosActivos()).filter((u) => !uid || u.id === uid);
  if (uid && !cuentas.length) throw new Error('Esa cuenta no existe o está desactivada');
  const quedan = [...cuentas];
  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
    for (let u; (u = quedan.shift());) {
      try { await conUsuario(u.id, () => publicarCuenta(u.correo)); } catch (e) { // el fallo de una cuenta no frena a las demás
        log(`Error (${u.correo}): ${e.message}`);
        process.exitCode = 1;
      }
    }
  }));
});
