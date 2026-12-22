// Valida un puzzle: node scripts/validar.mjs "<FEN>" <N>
// Comprueba que hay mate forzado en N, que no hay uno más corto y que la primera jugada es única.
import { Chess } from 'chess.js';

const [fen, nArg] = process.argv.slice(2);
const N = +nArg || 3;

// ¿El bando que mueve da mate forzado en <= n jugadas propias? Devuelve jugadas ganadoras.
function mates(c, n) {
  const wins = [];
  // en la última jugada solo cuentan las que dan mate (mismo resultado, mucho más rápido)
  for (const m of n === 1 ? c.moves().filter((s) => s.endsWith('#')) : c.moves()) {
    c.move(m);
    let ok;
    if (c.isCheckmate()) ok = true;
    else if (n === 1 || c.isGameOver()) ok = false;
    else {
      const replies = c.moves();
      ok = replies.length > 0 && replies.every((r) => {
        c.move(r);
        const w = mates(c, n - 1).length > 0;
        c.undo();
        return w;
      });
    }
    c.undo();
    if (ok) wins.push(m);
  }
  return wins;
}

const c = new Chess(fen);
for (let n = 1; n <= N; n++) {
  const w = mates(c, n);
  console.log(`mate en ${n}:`, w.length ? w.join(', ') : '—');
  if (w.length && n < N) { console.log('✗ hay mate más corto'); process.exit(1); }
  if (n === N) {
    if (w.length !== 1) { console.log(w.length ? '✗ primera jugada no única' : '✗ no hay mate'); process.exit(1); }
    console.log('✓ válido, clave única:', w[0]);
  }
}
