import React, { useMemo } from 'react';
import { Chess } from 'chess.js';
import { defaultPieces } from 'react-chessboard';
import { Easing, interpolate, spring } from 'remotion';
import { FPS } from './timeline';

const CLARA = '#d4d4d4';
const OSCURA = '#8c8c8c';
const ACENTO = '#ffffff';

type Props = {
  size: number;
  fen: string;
  blancasAbajo: boolean;
  anim?: { desde: string; hasta: string; p: number }; // jugada en curso sobre `fen`
  ultima?: { desde: string; hasta: string; t: number; insignia?: string }; // última jugada terminada, t = frames desde que aterrizó
  jaque?: string | null;
  colorJaque?: string;
  mate?: boolean;
  frame: number;
};

export const Board: React.FC<Props> = ({ size, fen, blancasAbajo, anim, ultima, jaque, colorJaque = '#ff2a40', mate, frame }) => {
  const sq = size / 8;
  const piezas = useMemo(() => new Chess(fen).board().flat().filter((p) => p !== null), [fen]);
  const xy = (casilla: string) => {
    const col = casilla.charCodeAt(0) - 97;
    const fila = 8 - +casilla[1];
    return blancasAbajo ? { x: col * sq, y: fila * sq } : { x: (7 - col) * sq, y: (7 - fila) * sq };
  };
  const e = anim ? Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, anim.p))) : 0;
  const marcas = anim ? [anim.desde] : ultima ? [ultima.desde, ultima.hasta] : [];

  const casillas = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const col = blancasAbajo ? c : 7 - c;
      const fila = blancasAbajo ? 8 - r : r + 1;
      const nombre = String.fromCharCode(97 + col) + fila;
      const oscura = (col + fila) % 2 === 1;
      const tinta = oscura ? CLARA : OSCURA;
      // las casillas aparecen en diagonal
      const a = spring({ frame: frame - (r + c) * 0.9, fps: FPS, config: { damping: 200 }, durationInFrames: 14 });
      casillas.push(
        <div key={nombre} style={{ position: 'absolute', left: c * sq, top: r * sq, width: sq, height: sq, opacity: a, background: oscura ? OSCURA : CLARA }}>
          {marcas.includes(nombre) && <div style={{ position: 'absolute', inset: 0, background: ACENTO }} />}
          {jaque === nombre && <div style={{ position: 'absolute', inset: 0, background: colorJaque }} />}
          {c === 0 && <span style={{ position: 'absolute', left: 9, top: 5, fontSize: sq * 0.17, fontWeight: 700, color: tinta }}>{fila}</span>}
          {r === 7 && <span style={{ position: 'absolute', right: 9, bottom: 3, fontSize: sq * 0.17, fontWeight: 700, color: tinta }}>{String.fromCharCode(97 + col)}</span>}
        </div>,
      );
    }

  // flecha de la última jugada
  let flecha = null;
  if (ultima) {
    const a = xy(ultima.desde), b = xy(ultima.hasta);
    const x1 = a.x + sq / 2, y1 = a.y + sq / 2, x2 = b.x + sq / 2, y2 = b.y + sq / 2;
    const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const g = interpolate(ultima.t, [0, 7], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
    // va por encima de las piezas y se detiene antes de la pieza que se movió, sin taparla
    const w = sq * 0.1, h = sq * 0.3, hw = sq * 0.2;
    const ini = sq * 0.3, fin = ini + Math.max(0, L - sq * 0.42 - h - ini) * g;
    const px = x1 + ux * fin, py = y1 + uy * fin; // base de la punta
    const punta = `${px + ux * h},${py + uy * h} ${px - uy * hw},${py + ux * hw} ${px + uy * hw},${py - ux * hw}`;
    flecha = (
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, zIndex: 7, opacity: g }}>
        {/* borde blanco para que se lea sobre piezas negras */}
        <line x1={x1 + ux * ini} y1={y1 + uy * ini} x2={px} y2={py} stroke="#fff" strokeWidth={w + 12} strokeLinecap="round" />
        <polygon fill="#fff" stroke="#fff" strokeWidth={12} strokeLinejoin="round" points={punta} />
        <line x1={x1 + ux * ini} y1={y1 + uy * ini} x2={px} y2={py} stroke="#000" strokeWidth={w} strokeLinecap="round" />
        <polygon fill="#000" points={punta} />
      </svg>
    );
  }

  // onda de impacto al aterrizar
  let onda = null;
  if (ultima && ultima.t >= 0 && ultima.t < 16) {
    const b = xy(ultima.hasta);
    const k = ultima.t / 16;
    const d = sq * (0.9 + 1.9 * Easing.out(Easing.cubic)(k));
    onda = <div style={{ position: 'absolute', left: b.x + sq / 2 - d / 2, top: b.y + sq / 2 - d / 2, width: d, height: d, borderRadius: '50%', border: `${10 * (1 - k)}px solid ${mate ? '#ff2a40' : ACENTO}`, opacity: 1 - k, zIndex: 4 }} />;
  }

  return (
    <div style={{ position: 'relative', width: size, height: size, borderRadius: 28, overflow: 'hidden', isolation: 'isolate' }}>
      {casillas}
      {flecha}
      {piezas.map((p, i) => {
        let { x, y } = xy(p.square);
        let opacity = 1, z = 3, escala = 1, giro = 0;
        if (anim && p.square === anim.desde) {
          const b = xy(anim.hasta);
          x = interpolate(e, [0, 1], [x, b.x]);
          y = interpolate(e, [0, 1], [y, b.y]) - sq * 0.22 * Math.sin(Math.PI * e);
          z = 6;
          escala = 1 + 0.28 * Math.sin(Math.PI * e);
          giro = 7 * Math.sin(Math.PI * e) * (b.x >= x ? 1 : -1);
        } else if (anim && p.square === anim.hasta) {
          opacity = interpolate(e, [0.6, 1], [1, 0], { extrapolateLeft: 'clamp' });
          escala = interpolate(e, [0.6, 1], [1, 0.5], { extrapolateLeft: 'clamp' });
        } else if (ultima && p.square === ultima.hasta && ultima.t >= 0) {
          escala = 1 + 0.16 * Math.exp(-ultima.t / 3) * Math.cos(ultima.t / 1.6); // rebote al aterrizar
          z = 5;
        }
        // caída inicial de las piezas, escalonada
        const caida = spring({ frame: frame - 8 - i * 0.7, fps: FPS, config: { damping: 11, mass: 0.6 } });
        const Pieza = defaultPieces[(p.color + p.type.toUpperCase()) as keyof typeof defaultPieces];
        return (
          <div key={p.square} style={{ position: 'absolute', left: x, top: y - (1 - caida) * 60, width: sq, height: sq, opacity: opacity * Math.min(1, caida * 1.5), zIndex: z, transform: `scale(${escala * (0.4 + 0.6 * caida)}) rotate(${giro}deg)` }}>
            {Pieza({ svgStyle: { width: '100%', height: '100%' } })}
          </div>
        );
      })}
      {onda}
      {ultima?.insignia && ultima.t >= 0 && (() => {
        const q = xy(ultima.hasta);
        const a = spring({ frame: ultima.t - 2, fps: FPS, config: { damping: 8, mass: 0.6 } });
        const d = sq * 0.52;
        return <div style={{ position: 'absolute', left: q.x + sq - d * 0.85, top: q.y - d * 0.15 + (q.y < 1 ? d * 0.2 : 0), width: d, height: d, borderRadius: '50%', background: '#000', color: '#fff', border: '5px solid #fff', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: d * 0.56, fontWeight: 900, letterSpacing: -2, zIndex: 9, transform: `scale(${a}) rotate(${(1 - a) * -40}deg)` }}>{ultima.insignia}</div>;
      })()}
    </div>
  );
};
