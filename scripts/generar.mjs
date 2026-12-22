// Genera los retos de un día: elige puzzles del banco, los valida, escribe sus textos y los deja en la cola con su hora.
//   pnpm generar                       → todo de una vez (reto + video) para el día de dentro de `diasDeColchon` (mañana)
//   pnpm generar --etapa 1             → solo define los retos; el video se crea cuando los apruebes (panel o pnpm producir)
//   pnpm generar --fecha 2026-12-24
//   pnpm generar --fecha hoy --n 1  → solo 1 video (para probar)
//   --hora 13:00 → solo ese hueco (aunque lo ocupe un video desaprobado) · --tipo mate|brillante|final|ventaja · --jugadas 2 · --rating 1100-1600
//   --eleccion '{"gancho":{"texto":"…"}}' · --segundos 10 → lo que no se indique sale al azar (lo usa el panel)
// Es idempotente: solo rellena las horas de ese día que aún no tienen video, y termina los que se quedaron a medias.
import { cargarEnv, config, requerirEnv, log, fechaLocal, fechaMasDias, momento, conCandado } from './lib/util.mjs';
import { leerCola, etapa } from './lib/cola.mjs';
import { abrirBanco, definir } from './lib/definir.mjs';
import { producir } from './lib/producir.mjs';
import { buscarTipo, leerTipos } from './lib/tipos.mjs';

cargarEnv();
const cfg = config();
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
if (arg('--etapa') && arg('--etapa') !== '1') throw new Error('Solo existe --etapa 1. Para la etapa 2: pnpm producir');
const soloDefinir = arg('--etapa') === '1';
const fArg = arg('--fecha');
const fecha = !fArg ? fechaMasDias(fechaLocal(), cfg.diasDeColchon) : fArg === 'hoy' ? fechaLocal() : fArg;
const [ratingMin, ratingMax] = (arg('--rating') ?? '0-9999').split('-').map(Number);
const tipo = arg('--tipo') ? buscarTipo(arg('--tipo')) : undefined;
if (arg('--tipo') && !tipo) throw new Error(`No existe ese tipo. Hay: ${leerTipos().map((t) => t.id).join(', ')}`);
const eleccion = JSON.parse(arg('--eleccion') ?? '{}');
const segundos = +arg('--segundos') || undefined;
if (!soloDefinir) requerirEnv('ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID');

async function definirDia() {
  const delDia = leerCola().filter((c) => c.fecha === fecha);
  const ocupadas = new Set(delDia.filter((c) => !(arg('--hora') && c.estado === 'vetado')).map((c) => c.hora));
  let libres = (arg('--hora') ? [arg('--hora')] : cfg.horas).filter((h) => !ocupadas.has(h));
  if (arg('--n')) libres = libres.slice(0, +arg('--n'));
  libres = libres.filter((h) => momento(fecha, h) > new Date()); // no generar huecos cuya hora ya pasó
  if (!libres.length) return log(`${fecha}: nada que definir (${ocupadas.size} en cola).`);
  log(`${fecha}: definiendo ${libres.length} reto(s) para ${libres.join(', ')}`);
  const siguiente = abrirBanco({ tipo, jugadas: +arg('--jugadas') || undefined, ratingMin, ratingMax });
  let n = 0;
  for (const hora of libres) {
    const b = await siguiente();
    if (!b) break;
    const { id } = definir(b, { fecha, hora, directo: !soloDefinir, eleccion, segundos });
    log(`  ✓ ${id} ← lichess ${b.id} (${buscarTipo(b.tipo).nombre}, ${b.n} jugadas, ${b.rating}) para las ${hora}`);
    n++;
  }
  if (!n) throw new Error('No se encontró ningún puzzle válido con esos filtros.');
}

if (soloDefinir) await conCandado('definir', 15, definirDia, { esperar: 120 });
else {
  await conCandado('generar', 240, async () => {
    await conCandado('definir', 15, definirDia, { esperar: 120 });
    // los de ahora y los que un fallo anterior (voz, render) dejó a medias
    const ids = leerCola().filter((c) => c.fecha === fecha && c.directo && etapa(c) === 1 && c.estado === 'pendiente').map((c) => c.id);
    if (ids.length && (await producir(ids)).length) process.exitCode = 1;
  });
}
