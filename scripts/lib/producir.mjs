// Etapa 2: crear (o rehacer) el video de un reto ya definido: voz (solo se pagan las frases nuevas), sincronía, video y portada.
// Llamar con el candado `generar` puesto. Un video que falla no detiene a los demás; devuelve los que fallaron.
import fs from 'fs';
import { log } from './util.mjs';
import { archivo, conCandado, escribir, guardarVoz, leer, leerVoz } from './bd.mjs';
import { requerir } from './credenciales.mjs';
import { leerItem, guardarItem, leerPuzzle, guardarPuzzle, impedimentoProducir, quitarVistoBueno, etapa } from './cola.mjs';
import { sincronizar } from './narrar.mjs';
import { empaquetar, borrarPaquete, renderVideo, renderPortada } from './render.mjs';
import { crearVoz } from './voz.mjs';

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function producir(ids) {
  const fallos = [];
  const fallo = (id, e) => { fallos.push(id); log(`Error: ${id}: ${e.message}`); };
  const listos = [];

  // 1) voces, antes de empaquetar (el paquete copia las voces)
  for (const id of ids) {
    try {
      const puzzle = await leer(() => {
        const item = leerItem(id);
        if (!item) throw new Error('no está en la cola');
        const no = impedimentoProducir(item);
        if (no) throw new Error(no);
        return leerPuzzle(id);
      });
      if (!puzzle) throw new Error('faltan los datos del reto');
      const original = structuredClone(puzzle);
      const [KEY, VOICE] = requerir('ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID');
      const voz = await crearVoz(puzzle, await leerVoz(id) ?? {}, { KEY, VOICE, dir: archivo('publico', 'voz', id), alAvanzar: (v) => guardarVoz(id, v) });
      sincronizar(puzzle, voz);
      await escribir(() => {
        // si lo editaron mientras se generaba la voz, no pisar esos cambios
        if (!igual(leerPuzzle(id), original)) throw new Error('cambió mientras se creaba la voz: vuelve a intentarlo');
        guardarPuzzle(id, puzzle);
      });
      listos.push({ id, puzzle, voz });
    } catch (e) { fallo(id, e); }
  }
  if (!listos.length) return fallos;

  // 2) video y portada. Se renderiza de uno en uno en todo el servidor; entre video y video pueden pasar los de otros usuarios.
  fs.mkdirSync(archivo('out'), { recursive: true });
  const serveUrl = await empaquetar();
  try {
    for (const { id, puzzle, voz } of listos) {
      try {
        let segundos;
        await conCandado('render', async () => {
          ({ segundos } = await renderVideo(serveUrl, puzzle, voz));
          await renderPortada(serveUrl, puzzle);
        }, { global: true, esperar: 12 * 3600 });
        await escribir(() => {
          for (const x of ['json', 'png']) fs.rmSync(archivo('out', `prueba-${id}.${x}`), { force: true }); // la prueba del panel ya no hace falta
          // releer: mientras se renderizaba se pudieron cambiar los textos, la fecha o el propio reto
          const item = leerItem(id);
          if (!item) throw new Error('se borró mientras se creaba');
          const cambio = !igual(leerPuzzle(id), puzzle);
          const nuevo = etapa(item) === 1;
          delete item.directo;
          Object.assign(quitarVistoBueno(item), { etapa: 2, segundos, necesitaRender: cambio, renderizado: new Date().toISOString() });
          guardarItem(item);
          log(`✓ ${id} ${nuevo ? 'creado' : 'regenerado'} (${segundos}s). Falta revisarlo y aprobarlo.`);
        });
      } catch (e) { fallo(id, e); }
    }
  } finally { borrarPaquete(serveUrl); }
  return fallos;
}
