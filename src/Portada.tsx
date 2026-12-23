// Portadas: mismas reglas (negro, blanco, gris, un acento lima, Inter 900, plano) y 4 composiciones distintas.
// La variante sale del id del puzzle (feed variado pero coherente) o de puzzle.portada.variante.
// Todo lo importante cae dentro de la franja central 1080×1350 (recorte de feed 4:5).
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { Chess } from 'chess.js';
import { defaultPieces } from 'react-chessboard';
import { loadFont } from '@remotion/google-fonts/Inter';
import { Board } from './Board';
import { ESCENAS, Escena3D, PIEZAS, type Color, type Escena } from './Portada3D';
import type { Puzzle } from './timeline';

const { fontFamily } = loadFont('normal', { weights: ['700', '900'], subsets: ['latin'] });

// planas (enseñan la posición) y 3D (no la enseñan: la posición solo sale en el video)
export const PLANAS = ['zoom', 'rey', 'tablero', 'mitad'] as const;
export const VARIANTES = [...ESCENAS, ...PLANAS] as const;
export type Variante = (typeof VARIANTES)[number];

const LIMA = '#c8f031'; // acento de las portadas planas; encima, siempre texto negro (el rojo es solo del video)
const W = 1080;

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
// por defecto, el número con tres cifras: así las portadas de antes de numerar con cinco no cambian
const semillaDe = (p: Puzzle) => p.portada?.semilla ?? (/^\d+$/.test(p.id) ? String(+p.id).padStart(3, '0') : p.id);
export const varianteDe = (p: Puzzle): Variante => (p.portada?.variante as Variante) ?? 'caos'; // estilo fijo del canal; el resto solo si se pide en puzzle.portada.variante

// pieza protagonista y su color: en los estilos 3D y en 'rey' (una pieza grande); los demás enseñan la posición
const piezaDe = (p: Puzzle) => PIEZAS.find((x) => x === p.portada?.pieza) ?? 'rey';
const colorDe = (p: Puzzle): Color => (p.portada?.color === 'negras' ? 'negras' : 'blancas');
const LETRA = { rey: 'K', dama: 'Q', torre: 'R', alfil: 'B', caballo: 'N' } as const;

// tamaño de letra para que `texto` quepa en `ancho` (Inter 900 en mayúsculas ≈ 0,66 em por letra)
const cabe = (texto: string, ancho: number, max: number) => Math.min(max, ancho / (texto.length * 0.66));

function datos(p: Puzzle) {
  const c = new Chess(p.fen);
  const blancasAbajo = c.turn() === 'w';
  const rival = blancasAbajo ? 'b' : 'w';
  let rey = 'e8';
  for (const fila of c.board()) for (const q of fila) if (q && q.type === 'k' && q.color === rival) rey = q.square;
  const col = rey.charCodeAt(0) - 97, fila = 8 - +rey[1];
  const rx = ((blancasAbajo ? col : 7 - col) + 0.5) / 8, ry = ((blancasAbajo ? fila : 7 - fila) + 0.5) / 8; // 0..1 en el tablero
  const num = p.titulo.match(/\d+$/)?.[0] ?? '';
  const base = p.titulo.replace(/\s*\d+$/, '');
  const gancho = (p.portada?.texto ?? (p.idioma === 'es' ? '¿Lo ves?' : 'Can you see it?')).toUpperCase();
  const reto = `${p.idioma === 'es' ? 'RETO' : 'PUZZLE'} ${p.id}`;
  const esMate = (p.tipo ?? 'mate') === 'mate';
  const signo = hash(semillaDe(p) + 'giro') % 2 ? 1 : -1;
  return { blancasAbajo, rival, rey, rx, ry, num, base, gancho, reto, signo, esMate };
}

const Etiqueta: React.FC<{ children: React.ReactNode; color?: string; fondo?: string; size?: number; style?: React.CSSProperties }> = ({ children, color = '#000', fondo = '#fff', size = 90, style }) => (
  <div style={{ display: 'inline-block', background: fondo, color, fontSize: size, fontWeight: 900, letterSpacing: -size * 0.035, lineHeight: 1, padding: `${size * 0.2}px ${size * 0.34}px ${size * 0.24}px`, borderRadius: size * 0.22, whiteSpace: 'nowrap', ...style }}>{children}</div>
);

const Reto: React.FC<{ texto: string; color?: string; style?: React.CSSProperties }> = ({ texto, color = '#fff', style }) => (
  <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 14, color, ...style }}>{texto}</div>
);

// tablero ampliado y recortado, centrado en el rey rival (marcado con el acento)
const Recorte: React.FC<{ p: Puzzle; ancho: number; alto: number; lado: number; foco?: [number, number]; giro?: number }> = ({ p, ancho, alto, lado, foco = [0.5, 0.5], giro = 0 }) => {
  const d = datos(p);
  const cx = d.rx * lado, cy = d.ry * lado;
  let left = ancho * foco[0] - cx, top = alto * foco[1] - cy;
  if (!giro) { left = Math.min(0, Math.max(ancho - lado, left)); top = Math.min(0, Math.max(alto - lado, top)); }
  return (
    <div style={{ width: ancho, height: alto, overflow: 'hidden', position: 'relative' }}>
      <div style={{ position: 'absolute', left, top, transformOrigin: `${cx}px ${cy}px`, transform: `rotate(${giro}deg)` }}>
        <Board size={lado} fen={p.fen} blancasAbajo={d.blancasAbajo} jaque={d.esMate ? d.rey : null} mate colorJaque={LIMA} frame={1000} />
      </div>
    </div>
  );
};

export const Portada: React.FC<{ puzzle: Puzzle; variante?: Variante }> = ({ puzzle: p, variante }) => {
  const v = variante ?? varianteDe(p);
  const d = datos(p);
  const titulo = p.titulo.toUpperCase();
  // un mensaje largo (JUGADA BRILLANTE) va en dos líneas para no quedarse pequeño
  const corte = titulo.length > 12 ? titulo.lastIndexOf(' ', Math.ceil(titulo.length / 2) + 2) : -1;
  const lineas = corte > 0 ? [titulo.slice(0, corte), titulo.slice(corte + 1)] : [titulo];
  const enLineas = lineas.map((l) => <div key={l}>{l}</div>);
  const cabeTitulo = (ancho: number, max: number) => Math.min(...lineas.map((l) => cabe(l, ancho, lineas.length > 1 ? max * 0.68 : max)));
  const seg = `${p.segundos}s`;
  const base: React.CSSProperties = { fontFamily, color: '#fff', background: '#000', textTransform: 'uppercase' };

  if ((ESCENAS as readonly string[]).includes(v)) {
    const pie = `${p.segundos} ${p.idioma === 'es' ? 'segundos' : 'seconds'} · ${p.bando}`;
    return (
      <AbsoluteFill style={base}>
        <AbsoluteFill style={{ top: lineas.length > 1 ? 50 : 0 }}><Escena3D escena={v as Escena} giro={d.signo} semilla={semillaDe(p)} pieza={piezaDe(p)} color={colorDe(p)} /></AbsoluteFill>
        {/* grano fino: quita el aspecto de render limpio */}
        <AbsoluteFill style={{ opacity: 0.16, mixBlendMode: 'overlay' }}>
          <svg width="1080" height="1920"><filter id="grano"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={hash(semillaDe(p)) % 97} /><feColorMatrix type="saturate" values="0" /></filter><rect width="1080" height="1920" filter="url(#grano)" /></svg>
        </AbsoluteFill>
        {/* con la protagonista negra el fondo lleva piezas claras: se oscurece detrás de los textos */}
        {colorDe(p) === 'negras' && <AbsoluteFill style={{ background: `linear-gradient(#000c 0, #000c ${v === 'lluvia' ? '620px, #0000 860px' : '0, #0000 1px'}, #0000 1430px, #000b 1540px, #000b 1640px, #0004 1920px)` }} />}
        <div style={{ position: 'absolute', top: lineas.length > 1 ? 290 : 318, left: 70, right: 70 }}>
          <Reto texto={d.reto} color="#8f8f8f" style={{ fontSize: 30, letterSpacing: 12, marginBottom: 22 }} />
          <div style={{ fontSize: cabeTitulo(940, 190), fontWeight: 900, letterSpacing: lineas.length > 1 ? -5 : -7, lineHeight: 0.95 }}>{enLineas}</div>
          <div style={{ fontSize: cabe(d.gancho, 940, lineas.length > 1 ? 78 : 108), fontWeight: 900, letterSpacing: -3.5, lineHeight: 1.05, color: '#c9c9c9', marginTop: 6 }}>{d.gancho}</div>
        </div>
        <div style={{ position: 'absolute', top: 1575, width: '100%', textAlign: 'center', fontSize: 28, fontWeight: 700, letterSpacing: 11, color: '#b5b5b5' }}>{pie}</div>
      </AbsoluteFill>
    );
  }

  if (v === 'zoom')
    return (
      <AbsoluteFill style={base}>
        <AbsoluteFill><Recorte p={p} ancho={W} alto={1920} lado={2100} foco={[0.66, 0.4]} giro={d.signo * 9} /></AbsoluteFill>
        <Etiqueta fondo="#000" color="#fff" size={40} style={{ position: 'absolute', top: 330, left: 60, letterSpacing: 10 }}>{d.reto}</Etiqueta>
        <div style={{ position: 'absolute', top: 1090, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, transform: `rotate(${d.signo * -5}deg)` }}>
          <Etiqueta size={cabe(titulo, 800, 210)}>{titulo}</Etiqueta>
          <Etiqueta fondo={LIMA} size={cabe(d.gancho, 740, 110)}>{d.gancho}</Etiqueta>
        </div>
      </AbsoluteFill>
    );

  if (v === 'rey') {
    const Dibujo = defaultPieces[((colorDe(p) === 'negras' ? 'b' : 'w') + LETRA[piezaDe(p)]) as keyof typeof defaultPieces];
    return (
      <AbsoluteFill style={base}>
        <Reto texto={d.reto} color="#8a8a8a" style={{ position: 'absolute', top: 330, width: '100%', textAlign: 'center' }} />
        <div style={{ position: 'absolute', top: 385, width: '100%', textAlign: 'center', fontSize: cabeTitulo(980, lineas.length > 1 ? 155 : 230), fontWeight: 900, letterSpacing: lineas.length > 1 ? -5 : -9, lineHeight: 1 }}>{enLineas}</div>
        <div style={{ position: 'absolute', left: 170, top: 640, width: 740, height: 740, borderRadius: 70, background: LIMA, transform: `rotate(${d.signo * 7}deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 660, height: 660, transform: `rotate(${d.signo * -19}deg)` }}>{Dibujo({ svgStyle: { width: '100%', height: '100%' } })}</div>
        </div>
        <div style={{ position: 'absolute', top: 1390, width: '100%', textAlign: 'center', transform: `rotate(${d.signo * -3}deg)` }}>
          <Etiqueta size={cabe(d.gancho, 760, 120)}>{d.gancho}</Etiqueta>
        </div>
      </AbsoluteFill>
    );
  }

  if (v === 'tablero')
    return (
      <AbsoluteFill style={base}>
        <Reto texto={d.reto} color="#8a8a8a" style={{ position: 'absolute', top: 310, left: 64 }} />
        <div style={{ position: 'absolute', top: 360, left: 56, fontSize: cabeTitulo(760, lineas.length > 1 ? 160 : 200), fontWeight: 900, letterSpacing: lineas.length > 1 ? -4 : -8, lineHeight: 1 }}>{enLineas}</div>
        <div style={{ position: 'absolute', top: 590, left: 60 }}><Board size={960} fen={p.fen} blancasAbajo={d.blancasAbajo} jaque={d.esMate ? d.rey : null} mate colorJaque={LIMA} frame={1000} /></div>
        <div style={{ position: 'absolute', top: 300, left: 830, width: 220, height: 220, borderRadius: '50%', background: LIMA, color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 104, fontWeight: 900, letterSpacing: -5, textTransform: 'none', transform: `rotate(${d.signo * 10}deg)` }}>{seg}</div>
        <div style={{ position: 'absolute', top: 1470, width: '100%', textAlign: 'center', transform: `rotate(${d.signo * -4}deg)` }}>
          <Etiqueta size={cabe(d.gancho, 800, 120)}>{d.gancho}</Etiqueta>
        </div>
      </AbsoluteFill>
    );

  // mitad: arriba blanco con número gigante, abajo tablero ampliado
  return (
    <AbsoluteFill style={base}>
      <div style={{ position: 'absolute', top: 880, left: 0 }}><Recorte p={p} ancho={W} alto={1040} lado={1560} foco={[0.5, 0.42]} /></div>
      <div style={{ position: 'absolute', top: 0, left: 0, width: W, height: 880, background: '#fff', color: '#000' }}>
        <Reto texto={d.reto} color="#000" style={{ position: 'absolute', top: 330, left: 70 }} />
        <div style={{ position: 'absolute', top: 400, left: 62, fontSize: d.num ? 178 : Math.min(178, ...d.base.split(' ').map((w) => cabe(w, 940, 178))), fontWeight: 900, letterSpacing: -8, lineHeight: 0.92 }}>{d.base.split(' ').map((w, i) => <div key={i}>{w}</div>)}</div>
        <div style={{ position: 'absolute', top: 205, right: 50, fontSize: 700, fontWeight: 900, letterSpacing: -30, lineHeight: 1 }}>{d.num}</div>
      </div>
      <div style={{ position: 'absolute', top: 800, left: -40, width: W + 80, background: LIMA, color: '#000', padding: '26px 0 30px', textAlign: 'center', fontSize: cabe(d.gancho, 940, 112), fontWeight: 900, letterSpacing: -4, lineHeight: 1, transform: `rotate(${d.signo * -3}deg)` }}>{d.gancho}</div>
    </AbsoluteFill>
  );
};
