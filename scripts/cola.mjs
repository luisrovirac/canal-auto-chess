// Ver y gestionar la cola de publicación.
//   pnpm cola                          → lista lo pendiente y lo reciente
//   pnpm cola revisar 12            → da por revisada la etapa en la que está
//   pnpm cola aprobar 12            → aprueba el video (etapa 2) para publicarlo
//   pnpm cola vetar 12              → no se publicará (su hueco queda vacío)
//   pnpm cola reactivar 12
//   pnpm cola mover 12 2026-12-23 09:00
//   Siempre con --usuario correo (o CANAL_USUARIO)
//   pnpm cola todo                  → lista todo el historial
import { momento, normalizarId } from './lib/util.mjs';
import { escribir } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { config, leerCola, leerItem, guardarItem, revision, recalcularEstado, etapa, NOMBRE_REVISION } from './lib/cola.mjs';

await comandoDeUsuario(() => escribir(() => {
const [accion, idArg, fecha, hora] = process.argv.slice(2).filter((a) => a !== '--');
const id = normalizarId(idArg);
const nombre = (i) => NOMBRE_REVISION[revision(i)];

if (['revisar', 'aprobar', 'vetar', 'reactivar', 'mover'].includes(accion)) {
  const item = leerItem(id);
  if (!item) throw new Error(`No hay ${id} en la cola`);
  if (accion === 'vetar') Object.assign(item, { estado: 'vetado', revisado: false, aprobado: false });
  if (accion === 'aprobar' && etapa(item) === 1) throw new Error(`${id} está en la etapa 1: usa "pnpm cola revisar ${id}" y luego "pnpm producir ${id}"`);
  if (['revisar', 'aprobar', 'reactivar'].includes(accion) && item.estado === 'vetado') recalcularEstado(item, config());
  if (['revisar', 'aprobar'].includes(accion)) item.revisado = true;
  if (accion === 'aprobar') item.aprobado = true;
  if (accion === 'mover') Object.assign(item, { fecha, hora, publicarEn: momento(fecha, hora).toISOString() });
  guardarItem(item);
  console.log(`${id}: ${nombre(item)}, ${item.fecha} ${item.hora}`);
} else {
  const items = leerCola();
  const hace2d = Date.now() - 2 * 86_400_000;
  const ver = accion === 'todo' ? items : items.filter((i) => !['publicado'].includes(i.estado) || new Date(i.publicarEn) > hace2d);
  const ico = { ok: '✓', pendiente: '·', fallido: '✗' };
  for (const i of ver) {
    const plats = Object.entries(i.plataformas).map(([p, e]) => `${p}${ico[e.estado] ?? '?'}`).join(' ');
    console.log(`${i.id}  ${i.fecha} ${i.hora}  ${nombre(i).padEnd(22)} ${etapa(i) === 1 ? '(sin video)' : `${i.segundos}s  ${i.video}`}  ${plats}`);
    for (const [p, e] of Object.entries(i.plataformas)) if (e.error && e.estado !== 'ok') console.log(`       ${p}: ${e.error}`);
  }
  if (!ver.length) console.log('Cola vacía.');
}
}));
