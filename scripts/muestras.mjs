// Imágenes para ver las portadas en el panel. No tocan la cola ni la portada de ningún video.
//   pnpm muestras                       → una por estilo, pieza y color, en panel/web/portadas/ (rehacer si cambia el diseño)
//   node scripts/muestras.mjs --prueba 00012   → out/prueba-00012.png a partir de out/prueba-00012.json (lo usa el panel)
import fs from 'fs';
import path from 'path';
import { ROOT, OUT, leerJSON, normalizarId, log } from './lib/util.mjs';
import { abrirNavegador, empaquetar, renderPortada } from './lib/render.mjs';
import { opcionesPortada } from './lib/opciones.mjs';

const [modo, idArg] = process.argv.slice(2);
if (modo === '--prueba') {
  const id = normalizarId(idArg);
  const puzzle = id && leerJSON(path.join(OUT, `prueba-${id}.json`));
  if (!puzzle) throw new Error('Uso: node scripts/muestras.mjs --prueba <id>');
  await renderPortada(await empaquetar(), puzzle, { output: path.join(OUT, `prueba-${id}.png`) });
  log(`✓ prueba de portada de ${id} lista`);
} else {
  const { estilos, piezas, colores, conPieza } = opcionesPortada();
  const dir = path.join(ROOT, 'panel', 'web', 'portadas');
  fs.mkdirSync(dir, { recursive: true });
  const base = { id: '00001', idioma: 'es', fen: 'r1b1k2r/pp3ppp/2n2q2/2b5/2B5/2N2N2/PPP2PPP/R2QR1K1 w kq - 0 1', titulo: 'MATE EN 2', bando: 'Juegan blancas', segundos: 10, pasos: [] };
  const lista = estilos.flatMap(({ id: variante }) => conPieza.includes(variante)
    ? piezas.flatMap(({ id: pieza }) => colores.map(({ id: color }) => [`${variante}-${pieza}-${color}`, { variante, pieza, color }]))
    : [[variante, { variante }]]);
  const [serveUrl, puppeteerInstance] = await Promise.all([empaquetar(), abrirNavegador()]);
  const pendientes = [...lista];
  const carril = async () => { for (let x; (x = pendientes.shift());) await crear(...x); };
  const crear = (nombre, portada) => renderPortada(serveUrl, { ...base, portada: { texto: '¿Lo ves?', ...portada } }, { output: path.join(dir, `${nombre}.jpg`), imageFormat: 'jpeg', jpegQuality: 82, scale: 1 / 3, puppeteerInstance });
  await Promise.all([carril(), carril(), carril()]);
  await puppeteerInstance.close({ silent: true });
  log(`✓ ${lista.length} muestras en panel/web/portadas`);
}
