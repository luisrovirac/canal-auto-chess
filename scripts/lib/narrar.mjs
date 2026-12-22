// Convierte un puzzle del banco (Lichess) en un puzzle del canal (formato puzzles/001.json)
// y, una vez generada la voz, ajusta los `retraso` para que la pieza se mueva al nombrarla.
import { Chess } from 'chess.js';
import { idTipo } from './tipos.mjs';
import { decir, deLetras, textosPuzzle, textosPublicacion } from './plantillas.mjs';

const VALOR = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function reyDe(c, color) {
  for (const fila of c.board()) for (const p of fila) if (p && p.type === 'k' && p.color === color) return p.square;
}

export function analizar(b) {
  const c = new Chess(b.fen);
  const yo = c.turn();
  const movs = b.solucion.map((san) => {
    const m = c.move(san);
    const jaque = c.inCheck();
    return {
      m, san: m.san, to: m.to, pieza: m.piece, atacante: m.color === yo, jaque,
      mate: c.isCheckmate(), captura: !!m.captured,
      jaqueDoble: jaque && c.attackers(reyDe(c, c.turn()), m.color).length >= 2,
    };
  });

  // sacrificio: el atacante pone una pieza (no peón) donde el rival la captura justo después, perdiendo material
  movs.forEach((j, i) => {
    const r = movs[i + 1];
    j.sacrificio = j.atacante && !j.mate && r && r.captura && r.to === j.to && j.pieza !== 'p' && VALOR[j.pieza] > VALOR[j.m.captured ?? 'p'];
    if (j.sacrificio) r.capturaForzada = true;
  });
  const sacs = movs.filter((j) => j.sacrificio);
  const brillante = sacs.sort((x, y) => VALOR[y.pieza] - VALOR[x.pieza])[0];
  if (brillante) brillante.insignia = '!!';

  movs.forEach((j, i) => {
    j.dicha = decir(j.m);
    if (j.atacante) j.tipo = j.sacrificio ? (j.pieza === 'q' ? 'sacrificioDama' : 'sacrificio') :j.jaqueDoble ? 'jaqueDoble' : j.jaque ? 'jaque' : j.captura ? 'captura' : 'tranquila';
    else if (j.capturaForzada) j.tipo = 'capturaForzada';
    else if (j.pieza === 'k' && !j.captura) j.tipo = 'reyHuye';
    else if (j.captura) j.tipo = 'captura';
    else if (movs[i - 1]?.jaque) j.tipo = 'tapa';
    else j.tipo = 'otra';
  });

  const blancas = yo === 'w';
  return {
    n: b.n,
    bando: blancas ? 'blancas' : 'negras',
    rival: blancas ? 'negras' : 'blancas',
    jugadas: movs,
    haySacrificio: sacs.length > 0,
    temas: b.temas ?? [],
  };
}

// Jugadas propias que tiene la solución (el N de "mate en N").
export const matesDe = (puzzle) => Math.ceil(puzzle.pasos.length / 2);
export const analizarPuzzle = (p) => analizar({ fen: p.fen, solucion: p.pasos.map((x) => x.jugada), n: matesDe(p), temas: p.origen?.temas });

// Escribe un reto completo con sus textos: { puzzle, textos } (textos = los de la publicación).
// b = { fen, solucion, n, temas, rating, id? }. `pl` es la sesión de plantillas (abrirPlantillas).
export function crearPuzzle(id, b, pl, segundos = 10) {
  const a = analizar(b);
  const t = textosPuzzle(a, pl, segundos);
  const puzzle = {
    id,
    tipo: pl.tipo,
    idioma: 'es',
    fen: b.fen,
    titulo: t.titulo,
    bando: t.bando,
    segundos,
    gancho: t.gancho,
    intro: t.intro,
    pistas: t.pistas,
    pasos: t.pasos,
    remate: t.remate,
    cierre: t.cierre,
    portada: t.portada,
    origen: { fuente: b.id ? 'lichess' : 'propio', id: b.id, rating: b.rating, temas: b.temas },
  };
  return { puzzle, textos: textosPublicacion(puzzle, a, pl) };
}

// Incoherencias entre lo que se dice y lo que pasa en el tablero. Avisan; no impiden nada.
export function avisosPuzzle(p, textos = {}) {
  const avisos = [];
  const n = matesDe(p);
  const c = new Chess(p.fen);
  const turno = c.turn() === 'w' ? 'blancas' : 'negras';
  const rival = turno === 'blancas' ? 'negras' : 'blancas';
  for (const x of p.pasos) c.move(x.jugada);
  const mate = c.isCheckmate();
  if (idTipo(p) === 'mate' && !mate) avisos.push('La solución no termina en jaque mate.');
  if (!p.pasos.length || p.pasos.length % 2 === 0) avisos.push('La última jugada de la solución es del rival.');
  if (!mate && p.pasos.some((x) => /\bmate\b/i.test(x.texto))) avisos.push('Una frase de la solución habla de mate, pero no lo hay.');
  const donde = { 'El rótulo final': p.remate, 'El cierre': p.cierre, 'El mensaje': p.titulo, 'El gancho': p.gancho, 'La intro': p.intro, 'El texto de la portada': p.portada?.texto, 'El título de YouTube': textos.titulo, 'La descripción': textos.descripcion, 'El texto de Instagram y Facebook': textos.caption };
  for (const [que, t] of Object.entries(donde)) {
    if (!mate && /\bmate\b/i.test(t ?? '')) avisos.push(`${que} habla de mate, pero la solución no termina en mate.`);
    for (const [, x] of (t ?? '').matchAll(/mate en ([\p{L}\d]+)/giu)) {
      const v = deLetras(x);
      if (v !== undefined && v !== n) avisos.push(`${que} dice "mate en ${x}", pero la solución es mate en ${n}.`);
    }
    for (const [, x] of (t ?? '').matchAll(/([\p{L}\d]+) segundos/giu)) {
      const v = deLetras(x);
      if (v !== undefined && v !== p.segundos) avisos.push(`${que} dice "${x} segundos", pero la cuenta atrás es de ${p.segundos}.`);
    }
  }
  for (const [que, t] of [['"Quién juega"', p.bando], ['La intro', p.intro]]) {
    if (new RegExp(rival, 'i').test(t) && !new RegExp(turno, 'i').test(t)) avisos.push(`${que} nombra a las ${rival}, pero mueven las ${turno}.`);
  }
  return [...new Set(avisos)];
}

// Palabra donde se nombra la jugada en un texto escrito a mano: la jugada entera, la casilla o la pieza (-1 si no aparece).
export function buscarMarca(texto, m) {
  const palabras = texto.split(/\s+/).map(norm);
  const dicha = decir(m).split(/\s+/).map(norm);
  const seguida = palabras.findIndex((_, i) => dicha.every((d, k) => palabras[i + k] === d));
  if (seguida >= 0) return seguida;
  const casilla = palabras.indexOf(m.to);
  return casilla >= 0 ? casilla : palabras.indexOf(dicha[0]);
}

const norm = (w) => String(w).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

// Con los tiempos de palabra de ElevenLabs, pone `retraso` = inicio de la jugada en la voz − 0,1 s.
// Los pasos que ya lo traen (puesto a mano o de una voz que no ha cambiado) se respetan.
export function sincronizar(puzzle, voz) {
  const c = new Chess(puzzle.fen);
  const marcas = puzzle.pasos.map((p) => buscarMarca(p.texto, c.move(p.jugada)));
  puzzle.pasos.forEach((p, i) => {
    if (p.retraso !== undefined) return;
    const palabras = voz[`p${i + 1}`]?.palabras ?? [];
    const esperadas = p.texto.split(/\s+/);
    let k = marcas[i];
    // si ElevenLabs partió distinto las palabras, buscar la palabra esperada
    if (k < 0 || !palabras[k] || norm(palabras[k][2]) !== norm(esperadas[k])) {
      const objetivo = norm(esperadas[marcas[i]] ?? '');
      k = palabras.findIndex((w) => objetivo && norm(w[2]) === objetivo);
    }
    p.retraso = k >= 0 ? Math.max(0, +(palabras[k][0] - 0.1).toFixed(2)) : i % 2 ? 0.3 : 0.9;
  });
  return puzzle;
}
