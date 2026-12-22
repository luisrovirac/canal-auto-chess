// Etapa 2: crear (o rehacer) el video de un reto ya definido: voz (solo se pagan las frases nuevas), sincronía, video y portada.
// Llamar con el candado `generar` puesto. Un video que falla no detiene a los demás; devuelve los que fallaron.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ROOT, OUT, leerJSON, escribirJSON, log } from './util.mjs';
import { leerItem, guardarItem, impedimentoProducir, quitarVistoBueno, etapa } from './cola.mjs';
import { archivoPuzzle } from './definir.mjs';
import { sincronizar } from './narrar.mjs';
import { empaquetar, renderVideo, renderPortada } from './render.mjs';

export async function producir(ids) {
  const fallos = [];
  const fallo = (id, e) => { fallos.push(id); log(`Error: ${id}: ${e.message}`); };
  const listos = [];

  // 1) voces, antes de empaquetar (el paquete copia public/)
  for (const id of ids) {
    try {
      const item = leerItem(id);
      if (!item) throw new Error('no está en la cola');
      const no = impedimentoProducir(item);
      if (no) throw new Error(no);
      const puzzle = leerJSON(archivoPuzzle(id));
      if (!puzzle) throw new Error(`falta puzzles/${id}.json`);
      const original = JSON.stringify(puzzle);
      execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'voz.mjs'), id], { stdio: 'inherit' });
      const voz = leerJSON(path.join(ROOT, 'puzzles', `${id}.voz.json`));
      sincronizar(puzzle, voz);
      // si lo editaron mientras se generaba la voz, no pisar esos cambios
      if (JSON.stringify(leerJSON(archivoPuzzle(id))) !== original) throw new Error('cambió mientras se creaba la voz: vuelve a intentarlo');
      escribirJSON(archivoPuzzle(id), puzzle);
      listos.push({ id, puzzle, voz });
    } catch (e) { fallo(id, e); }
  }
  if (!listos.length) return fallos;

  // 2) video y portada
  const serveUrl = await empaquetar();
  for (const { id, puzzle, voz } of listos) {
    try {
      const { segundos } = await renderVideo(serveUrl, puzzle, voz);
      await renderPortada(serveUrl, puzzle);
      for (const x of ['json', 'png']) fs.rmSync(path.join(OUT, `prueba-${id}.${x}`), { force: true }); // la prueba del panel ya no hace falta
      // releer: mientras se renderizaba se pudieron cambiar los textos, la fecha o el propio reto
      const item = leerItem(id);
      if (!item) throw new Error('se borró mientras se creaba');
      const cambio = JSON.stringify(leerJSON(archivoPuzzle(id))) !== JSON.stringify(puzzle);
      const nuevo = etapa(item) === 1;
      delete item.directo;
      Object.assign(quitarVistoBueno(item), { etapa: 2, segundos, necesitaRender: cambio, renderizado: new Date().toISOString() });
      guardarItem(item);
      log(`✓ ${id} ${nuevo ? 'creado' : 'regenerado'} (${segundos}s). Falta revisarlo y aprobarlo.`);
    } catch (e) { fallo(id, e); }
  }
  return fallos;
}
