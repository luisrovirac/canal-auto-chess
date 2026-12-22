import { Chess } from 'chess.js';

export type Puzzle = {
  id: string;
  tipo?: string; // config/tipos.json; sin él, es un mate
  idioma: string;
  fen: string;
  titulo: string;
  bando: string;
  segundos: number;
  gancho?: string;
  intro: string;
  pistas?: string[];
  pasos: { jugada: string; texto: string; retraso?: number; insignia?: string }[];
  remate?: string; // rótulo de la última jugada; sin él, JAQUE MATE (o nada si no es mate)
  cierre?: string;
  portada?: { texto?: string; variante?: string; semilla?: string; pieza?: string; color?: string }; // semilla: cambia la colocación de las piezas; pieza y color: la protagonista
};
export type Voz = Record<string, { dur: number; palabras?: (string | number)[][] }>;

export type Paso = {
  from: number; // frame en que empieza la frase
  dur: number;
  moveFrom: number; // frame en que empieza a moverse la pieza
  moveDur: number;
  desde: string;
  hasta: string;
  san: string;
  blancas: boolean;
  fenAntes: string;
  fenDespues: string;
  jaque: string | null; // casilla del rey en jaque tras la jugada
  mate: boolean;
  captura: boolean;
  insignia?: string;
};

export const FPS = 30;
const f = (s: number) => Math.round(s * FPS);

const reyEnJaque = (c: Chess) => {
  if (!c.inCheck()) return null;
  for (const fila of c.board()) for (const p of fila) if (p && p.type === 'k' && p.color === c.turn()) return p.square;
  return null;
};

export function construir(puzzle: Puzzle, voz: Voz) {
  const d = (k: string) => voz[k]?.dur ?? 0;
  const c = new Chess(puzzle.fen);
  const blancasAbajo = c.turn() === 'w';

  const gancho = { from: 2, dur: f(d('gancho')) };
  const t0 = -100; // todo montado desde el fotograma 0, sin animación de entrada
  const intro = { from: gancho.from + gancho.dur + f(0.1), dur: f(d('intro')) };
  const cuenta = { from: intro.from + intro.dur + f(0.1), dur: f(puzzle.segundos) };

  let t = cuenta.from + cuenta.dur + f(0.35);
  const pasos: Paso[] = puzzle.pasos.map((p, i) => {
    const fenAntes = c.fen();
    const m = c.move(p.jugada);
    const moveDur = f(0.45);
    const retraso = f(p.retraso ?? 0.9);
    const dur = Math.max(f(d(`p${i + 1}`)), retraso + moveDur) + f(0.12);
    const paso: Paso = {
      from: t, dur, moveFrom: t + retraso, moveDur,
      desde: m.from, hasta: m.to, san: m.san, blancas: m.color === 'w',
      fenAntes, fenDespues: c.fen(), jaque: reyEnJaque(c), mate: c.isCheckmate(), captura: !!m.captured, insignia: p.insignia,
    };
    t += dur;
    return paso;
  });

  const cierre = { from: t + f(0.1), dur: f(d('cierre')) };
  const total = cierre.from + cierre.dur + f(1.2);
  return { gancho, t0, intro, cuenta, pasos, cierre, total, blancasAbajo };
}

// Notación en español: K Q R B N → R D T A C
const ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
export const sanLocal = (san: string, idioma: string) =>
  idioma === 'es' ? san.replace(/[KQRBN]/g, (l) => ES[l]) : san;
