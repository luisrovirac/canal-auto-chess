// Imágenes para ver las portadas en el panel. No tocan la cola ni la portada de ningún video.
//   pnpm muestras                       → una por estilo, pieza y color, en panel/web/portadas/ (rehacer si cambia el diseño)
//   node scripts/muestras.mjs --prueba 00012   → prueba-00012.png a partir de prueba-00012.json, en la carpeta del usuario (lo usa el panel, con CANAL_USUARIO)
import fs from 'fs';
import path from 'path';
import { ROOT, leerJSON, normalizarId, log } from './lib/util.mjs';
import { archivo } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { abrirNavegador, empaquetar, borrarPaquete, renderPortada } from './lib/render.mjs';
import { opcionesPortada } from './lib/opciones.mjs';

const [modo, idArg] = process.argv.slice(2);
if (modo === '--prueba') {
  const id = normalizarId(idArg);
  await comandoDeUsuario(async () => {
    const puzzle = id && leerJSON(archivo('out', `prueba-${id}.json`));
    if (!puzzle) throw new Error('Uso: node scripts/muestras.mjs --prueba <id>');
    const paquete = await empaquetar();
    try { await renderPortada(paquete, puzzle, { output: archivo('out', `prueba-${id}.png`) }); } finally { borrarPaquete(paquete); }
    log(`✓ prueba de portada de ${id} lista`);
  });
} else {
  const { estilos, piezas, colores, conPieza } = opcionesPortada(leerJSON(path.join(ROOT, 'config', 'opciones.json')));
  const dir = path.join(ROOT, 'panel', 'web', 'portadas');
  fs.mkdirSync(dir, { recursive: true });
  const base = { id: '00001', idioma: 'es', fen: 'r1b1k2r/pp3ppp/2n2q2/2b5/2B5/2N2N2/PPP2PPP/R2QR1K1 w kq - 0 1', titulo: 'MATE EN 2', bando: 'Juegan blancas', segundos: 10, pasos: [] };
  const lista = estilos.flatMap(({ id: variante }) => conPieza.includes(variante)
    ? piezas.flatMap(({ id: pieza }) => colores.map(({ id: color }) => [`${variante}-${pieza}-${color}`, { variante, pieza, color }]))
    : [[variante, { variante }]]);
  const [serveUrl, puppeteerInstance] = await Promise.all([empaquetar(path.join(ROOT, 'public')), abrirNavegador()]);
  const pendientes = [...lista];
  const carril = async () => { for (let x; (x = pendientes.shift());) await crear(...x); };
  const crear = (nombre, portada) => renderPortada(serveUrl, { ...base, portada: { texto: '¿Lo ves?', ...portada } }, { output: path.join(dir, `${nombre}.jpg`), imageFormat: 'jpeg', jpegQuality: 82, scale: 1 / 3, puppeteerInstance });
  await Promise.all([carril(), carril(), carril()]);
  await puppeteerInstance.close({ silent: true });
  log(`✓ ${lista.length} muestras en panel/web/portadas`);
}
