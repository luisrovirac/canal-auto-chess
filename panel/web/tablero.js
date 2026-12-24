// Tablero dibujado a partir de un FEN. Las piezas (piezas/*.svg) son las mismas que las del video: las de react-chessboard.
import { h } from './app.js';

const NOMBRES = { k: 'rey', q: 'dama', r: 'torre', b: 'alfil', n: 'caballo', p: 'peón' };

// `abajo`: 'w' o 'b' (por defecto, quien mueve). `marcadas`: casillas de la última jugada.
export function tablero(fen, { abajo, marcadas = [] } = {}) {
  const [pos, turno] = fen.split(' ');
  const filas = pos.split('/').map((f) => [...f].flatMap((c) => (/\d/.test(c) ? Array(+c).fill('') : [c])));
  const casillas = filas.flatMap((fila, y) => fila.map((c, x) => ({ c, x, casilla: 'abcdefgh'[x] + (8 - y), oscura: (x + y) % 2 === 1 })));
  if ((abajo ?? turno) === 'b') casillas.reverse();
  const texto = casillas.filter((k) => k.c).map((k) => `${NOMBRES[k.c.toLowerCase()]} ${k.c === k.c.toLowerCase() ? 'negro' : 'blanco'} en ${k.casilla}`).join(', ');
  return h('div.tablero', { role: 'img', 'aria-label': `Tablero: ${texto}` }, casillas.map((k, i) =>
    h(`span${k.oscura ? '.osc' : ''}${marcadas.includes(k.casilla) ? '.marca-j' : ''}`, null,
      k.c && h('i', { style: `background-image:url(/piezas/${k.c === k.c.toLowerCase() ? 'b' : 'w'}${k.c.toUpperCase()}.svg)` }),
      i % 8 === 0 && h('small.num', null, k.casilla[1]),
      i >= 56 && h('small.let', null, k.casilla[0]))));
}

// Tablero con botones para recorrer la solución. `posiciones` = [{ fen, san?, desde?, hasta? }, …]
// `inicio`: por cuál empezar. `alIr(k)`: avisa de la que se está viendo.
export function visorTablero(posiciones, inicio = 0, alIr) {
  const abajo = posiciones[0].fen.split(' ')[1];
  const caja = h('div');
  let k = 0;
  const ir = (n) => {
    k = Math.max(0, Math.min(posiciones.length - 1, n));
    alIr?.(k);
    const p = posiciones[k];
    caja.replaceChildren(
      tablero(p.fen, { abajo, marcadas: [p.desde, p.hasta] }),
      h('div.fila', { style: 'justify-content:space-between;margin-top:10px' },
        h('button.b', { type: 'button', disabled: k === 0, 'aria-label': 'Jugada anterior', onclick: () => ir(k - 1) }, '‹'),
        h('span', { 'aria-live': 'polite' }, k ? `${k}. ${p.san}` : 'Posición del reto'),
        h('button.b', { type: 'button', disabled: k === posiciones.length - 1, 'aria-label': 'Jugada siguiente', onclick: () => ir(k + 1) }, '›')));
  };
  ir(inicio);
  return caja;
}
