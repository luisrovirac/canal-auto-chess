// Genera los retos de un día: elige puzzles del banco, los valida, escribe sus textos y los deja en la cola con su hora.
//   pnpm generar                       → todo de una vez (reto + video) para el día de dentro de `diasDeColchon` (mañana)
//   pnpm generar --etapa 1             → solo define los retos; el video se crea cuando los apruebes (panel o pnpm producir)
//   pnpm generar --fecha 2026-12-24
//   pnpm generar --fecha hoy --n 1  → solo 1 video (para probar)
//   --hora 13:00 → solo ese hueco (aunque lo ocupe un video desaprobado) · --tipo mate|brillante|final|ventaja · --jugadas 2 · --rating 1100-1600
//   --huecos 2026-12-24_09:00,2026-12-24_13:00 → esos huecos exactos, aunque sean de varios días (lo usa el panel)
//   --tipos mate,final → con --huecos: el tipo de cada hueco, en el mismo orden (los packs del panel)
//   --eleccion '{"gancho":{"texto":"…"}}' · --segundos 10 → lo que no se indique sale al azar (lo usa el panel)
//   Siempre con --usuario correo (o CANAL_USUARIO)
// Es idempotente: solo rellena las horas de ese día que aún no tienen video, y termina los que se quedaron a medias.
import { log, fechaLocal, fechaMasDias, momento } from './lib/util.mjs';
import { conCandado, escribir, leer } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { requerir } from './lib/credenciales.mjs';
import { config, leerCola, etapa } from './lib/cola.mjs';
import { abrirBanco, definir } from './lib/definir.mjs';
import { producir } from './lib/producir.mjs';
import { buscarTipo, leerTipos } from './lib/tipos.mjs';

await comandoDeUsuario(async () => {
const { cfg, tipos } = await leer(() => ({ cfg: config(), tipos: leerTipos() }));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
if (arg('--etapa') && arg('--etapa') !== '1') throw new Error('Solo existe --etapa 1. Para la etapa 2: pnpm producir');
const soloDefinir = arg('--etapa') === '1';
const fArg = arg('--fecha');
const fecha = !fArg ? fechaMasDias(fechaLocal(), cfg.diasDeColchon) : fArg === 'hoy' ? fechaLocal() : fArg;
const pack = arg('--tipos')?.split(',').map((id) => {
  const t = tipos.find((x) => x.id === id);
  if (!t) throw new Error(`No existe el tipo "${id}". Hay: ${tipos.map((x) => x.id).join(', ')}`);
  return t;
});
const huecos = arg('--huecos')?.split(',').map((x, k) => { const [f, hora] = x.split('_'); return { fecha: f, hora, tipo: pack?.[k] }; });
if (pack && pack.length !== huecos?.length) throw new Error('--tipos necesita --huecos, con un tipo por hueco');
const fechas = new Set(huecos ? huecos.map((h) => h.fecha) : [fecha]);
const [ratingMin, ratingMax] = (arg('--rating') ?? '0-9999').split('-').map(Number);
const tipo = arg('--tipo') ? tipos.find((x) => x.id === arg('--tipo')) : undefined;
if (arg('--tipo') && !tipo) throw new Error(`No existe ese tipo. Hay: ${tipos.map((t) => t.id).join(', ')}`);
const eleccion = JSON.parse(arg('--eleccion') ?? '{}');
const segundos = +arg('--segundos') || undefined;
if (!soloDefinir) requerir('ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID');

// Los huecos que hay que llenar.
function pendientes() {
  if (huecos) {
    const ocupados = new Set(leerCola().filter((c) => c.estado !== 'vetado').map((c) => `${c.fecha} ${c.hora}`));
    return huecos.filter((h) => !ocupados.has(`${h.fecha} ${h.hora}`) && momento(h.fecha, h.hora) > new Date());
  }
  const delDia = leerCola().filter((c) => c.fecha === fecha);
  const ocupadas = new Set(delDia.filter((c) => !(arg('--hora') && c.estado === 'vetado')).map((c) => c.hora));
  let libres = (arg('--hora') ? [arg('--hora')] : cfg.horas).filter((h) => !ocupadas.has(h));
  if (arg('--n')) libres = libres.slice(0, +arg('--n'));
  libres = libres.filter((h) => momento(fecha, h) > new Date()); // no generar huecos cuya hora ya pasó
  return libres.map((hora) => ({ fecha, hora }));
}

async function definirRetos() {
  const libres = await leer(pendientes);
  const dias = [...fechas].join(', ');
  if (!libres.length) return log(`${dias}: nada que definir, los huecos ya están ocupados.`);
  log(`${dias}: definiendo ${libres.length} reto(s)`);
  const siguiente = abrirBanco({ tipo, jugadas: +arg('--jugadas') || undefined, ratingMin, ratingMax });
  let n = 0;
  for (const { fecha, hora, tipo: suyo } of libres) {
    const b = await siguiente(suyo);
    if (!b && suyo) { log(`  ✗ ${fecha} ${hora}: no hay puzzles nuevos de ${suyo.nombre}`); continue; } // en un pack, los demás tipos siguen
    if (!b) break;
    const hecho = await escribir(() => {
      // mientras se buscaba el puzzle, el hueco pudo ocuparse desde el panel
      if (leerCola().some((c) => c.estado !== 'vetado' && c.fecha === fecha && c.hora === hora)) return null;
      return { id: definir(b, { fecha, hora, directo: !soloDefinir, eleccion, segundos }).id, nombre: buscarTipo(b.tipo).nombre };
    });
    if (!hecho) { log(`  ✗ ${fecha} ${hora}: el hueco se ocupó mientras tanto`); continue; }
    log(`  ✓ ${hecho.id} ← lichess ${b.id} (${hecho.nombre}, ${b.n} jugadas, ${b.rating}) para el ${fecha} a las ${hora}`);
    n++;
  }
  if (!n) throw new Error('No se encontró ningún puzzle válido con esos filtros.');
  const pedidos = huecos?.length ?? libres.length;
  if (n < pedidos) {
    log(`Error: se definieron ${n} de ${pedidos}: ${n < libres.length ? 'no hay más puzzles con esos filtros' : 'algún hueco se ocupó mientras tanto'}.`);
    process.exitCode = 1;
  }
}

if (soloDefinir) await definirRetos();
else {
  await conCandado('generar', async () => {
    await definirRetos();
    // los de ahora y los que un fallo anterior (voz, render) dejó a medias
    const ids = await leer(() => leerCola().filter((c) => fechas.has(c.fecha) && c.directo && etapa(c) === 1 && c.estado === 'pendiente').map((c) => c.id));
    if (ids.length && (await producir(ids)).length) process.exitCode = 1;
  }, { esperar: 4 * 3600 });
}
});
