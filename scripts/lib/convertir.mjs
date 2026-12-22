// Hilo de `pnpm importar`: pasa las filas de Lichess al formato del banco.
import { parentPort, workerData } from 'worker_threads';
import { Chess } from 'chess.js';

// Juega la solución y la pasa a notación (null = posición rara o mate que no lo es).
function convertir([id, fen, moves, rating, popularidad, temas]) {
  try {
    const c = new Chess(fen);
    const uci = moves.split(' ');
    c.move({ from: uci[0].slice(0, 2), to: uci[0].slice(2, 4), promotion: uci[0][4] });
    const inicio = c.fen();
    const solucion = uci.slice(1).map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    const t = temas.split(' ');
    if (t.includes('mate') && !c.isCheckmate()) return null;
    return JSON.stringify({ id, fen: inicio, solucion, n: Math.ceil(solucion.length / 2), rating: +rating, popularidad: +popularidad, temas: t });
  } catch { return null; }
}

parentPort.postMessage(workerData.map(convertir).filter(Boolean));
