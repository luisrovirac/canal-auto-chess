import React from 'react';
import { AbsoluteFill, Audio, Easing, Sequence, interpolate, random, spring, staticFile, useCurrentFrame } from 'remotion';
import { loadFont } from '@remotion/google-fonts/Inter';
import { Board } from './Board';
import { Subtitulos, type Clip } from './Subtitulos';
import { FPS, construir, sanLocal, type Puzzle, type Voz } from './timeline';

const { fontFamily } = loadFont('normal', { weights: ['500', '700', '900'], subsets: ['latin'] });

const ROJO = '#ff2a40';
const GRIS = '#8a8a8a';
const PANEL = '#1a1a1a';
const TAM = 1000; // tablero
const BX = 40;
const BY = 440;

const TXT = {
  es: { reto: 'RETO', solucion: 'SOLUCIÓN', mate: 'JAQUE MATE' },
  en: { reto: 'PUZZLE', solucion: 'SOLUTION', mate: 'CHECKMATE' },
};

// tamaño de letra para que `texto` quepa en 1000 px (Inter 900 ≈ `em` por letra)
const cabe = (texto: string, max: number, em: number) => Math.min(max, 1000 / (Math.max(1, texto.length) * em));

// Título por fases: cada letra sube desde una máscara, escalonada; la fase anterior sale hacia arriba.
const Titulo: React.FC<{ fases: { from: number; texto: string; corte?: boolean }[]; frame: number }> = ({ fases, frame }) => {
  const i = Math.max(0, fases.findLastIndex((f) => frame >= f.from));
  const ALTO = 172;
  const linea = (texto: string, t: number, sale: boolean, key: string) => (
    <div key={key} style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', whiteSpace: 'pre', fontSize: cabe(texto, 148, 0.64) }}>
      {[...texto].map((ch, k) => {
        const a = spring({ frame: t - k * 1.2, fps: FPS, config: { damping: 16, mass: 0.6 } });
        return <span key={k} style={{ display: 'inline-block', transform: `translateY(${sale ? -a * 115 : (1 - a) * 115}%)` }}>{ch}</span>;
      })}
    </div>
  );
  const t = frame - fases[i].from;
  // corte seco (gancho): la palabra cambia de golpe con un rebote, sin deslizar
  if (fases[i].corte) {
    const a = spring({ frame: t, fps: FPS, config: { damping: 9, mass: 0.4 } });
    return (
      <div style={{ height: ALTO, fontSize: cabe(fases[i].texto, 148, 0.64), fontWeight: 900, letterSpacing: -6, lineHeight: `${ALTO}px`, transform: `scale(${0.72 + 0.28 * a})` }}>{fases[i].texto}</div>
    );
  }
  return (
    <div style={{ position: 'relative', height: ALTO, overflow: 'hidden', fontSize: 148, fontWeight: 900, letterSpacing: -6, lineHeight: `${ALTO}px` }}>
      {i > 0 && !fases[i - 1].corte && t < 30 && linea(fases[i - 1].texto, t, true, 'sale' + i)}
      {linea(fases[i].texto, t - (i > 0 && !fases[i - 1].corte ? 5 : 0), false, 'entra' + i)}
    </div>
  );
};

export const PuzzleVideo: React.FC<{ puzzle: Puzzle; voz: Voz }> = ({ puzzle, voz }) => {
  const frame = useCurrentFrame();
  const tl = React.useMemo(() => construir(puzzle, voz), [puzzle, voz]);
  const { gancho, t0, intro, cuenta, pasos, cierre } = tl;
  const L = TXT[puzzle.idioma as 'es' | 'en'] ?? TXT.es;

  // estado del tablero en este frame
  const actual = [...pasos].reverse().find((p) => frame >= p.moveFrom);
  const p = actual ? (frame - actual.moveFrom) / actual.moveDur : 0;
  const moviendo = !!actual && p < 1;
  const previa = actual ? pasos[pasos.indexOf(actual) - 1] : undefined;
  const terminada = moviendo ? previa : actual; // última jugada ya aterrizada
  const fen = !actual ? puzzle.fen : moviendo ? actual.fenAntes : actual.fenDespues;
  const tAterriza = terminada ? frame - (terminada.moveFrom + terminada.moveDur) : -1;

  // cuenta atrás
  const finCuenta = cuenta.from + cuenta.dur;
  const enCuenta = frame >= cuenta.from && frame < finCuenta;
  const restante = Math.max(0, puzzle.segundos - (frame - cuenta.from) / FPS);
  const numero = Math.max(1, Math.ceil(restante));
  const tSeg = enCuenta ? (frame - cuenta.from) % FPS : 99;
  const urgente = enCuenta && restante <= 3;
  const tLatido = urgente ? tSeg % (FPS / 2) : tSeg; // últimos 3 s: doble latido
  const pulso = 1 + (urgente ? 0.22 : 0.1) * Math.exp(-tLatido / 4);
  const latido = enCuenta ? (urgente ? 0.022 : 0.012) * Math.exp(-tLatido / 3.5) : 0;
  const color = urgente ? ROJO : '#fff';
  const anillo = spring({ frame: frame - cuenta.from, fps: FPS, config: { damping: 13 } }) * interpolate(frame, [finCuenta - 4, finCuenta], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const fe = frame - t0; // frames desde que entra el tablero
  const entrada = spring({ frame: fe, fps: FPS, config: { damping: 14, mass: 0.7 } });
  const jugadas = pasos.filter((s) => frame >= s.moveFrom);
  const mate = !!terminada?.mate;
  const tMate = mate ? tAterriza : -1;
  // última jugada: aterriza con su rótulo; el rojo y la sacudida son solo del mate
  const ultimo = pasos.at(-1);
  const rotulo = puzzle.remate || (ultimo?.mate ? L.mate : '');
  const logro = !mate && !!rotulo && !!ultimo && terminada === ultimo && !moviendo;

  // cámara: zoom lento en la cuenta, golpe en cada jugada, sacudida en el mate
  const zoomCuenta = interpolate(frame, [cuenta.from, finCuenta, finCuenta + 12], [1, 1.04, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) });
  const golpe = tAterriza >= 0 ? (mate ? 0.06 : terminada?.captura ? 0.04 : 0.028) * Math.exp(-tAterriza / 4) : 0;
  const amp = mate ? 22 * Math.exp(-tMate / 7) : tAterriza >= 0 ? (terminada?.captura ? 9 : 4) * Math.exp(-tAterriza / 3) : 0;
  const sx = amp * Math.sin(tAterriza * 2.3), sy = amp * Math.cos(tAterriza * 1.9);

  // el tablero se acerca a la casilla de destino durante cada jugada
  const foco = actual ?? pasos[0];
  const acerca = actual ? interpolate(frame, [actual.moveFrom - 4, actual.moveFrom + actual.moveDur, actual.moveFrom + actual.moveDur + 22], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.quad) }) : 0;
  const fc = foco.hasta.charCodeAt(0) - 97, ff = 8 - +foco.hasta[1];
  const ox = ((tl.blancasAbajo ? fc : 7 - fc) + 0.5) * 12.5, oy = ((tl.blancasAbajo ? ff : 7 - ff) + 0.5) * 12.5;

  // de dónde salen las chispas: el rey en el mate; si no lo hay, la casilla de la última jugada
  const reyXY = (() => {
    const casilla = mate ? terminada?.jaque : logro ? terminada?.hasta : null;
    if (!casilla) return null;
    const col = casilla.charCodeAt(0) - 97, fila = 8 - +casilla[1];
    const c = tl.blancasAbajo ? col : 7 - col, r = tl.blancasAbajo ? fila : 7 - fila;
    return { x: BX + (c + 0.5) * (TAM / 8), y: BY + (r + 0.5) * (TAM / 8) };
  })();

  // palabras del gancho con su fotograma
  const pg = (voz.gancho?.palabras ?? []).map(([a, , w]) => ({ t: gancho.from + (a as number) * FPS, w: String(w).replace(/[.,!?¡¿:;]/g, '') }));

  const fases = [
    // gancho: cada palabra ocupa el título mientras suena; la primera ya está puesta en el fotograma 0
    ...pg.map((w, i) => ({ from: i === 0 ? -60 : Math.round(w.t) - 1, texto: w.w.toUpperCase(), corte: true })),
    { from: pg.length ? intro.from - 2 : -60, texto: puzzle.titulo },
    { from: finCuenta, texto: L.solucion },
    ...(ultimo && rotulo ? [{ from: ultimo.moveFrom + ultimo.moveDur, texto: rotulo }] : []),
  ];

  const clips: Clip[] = [
    { from: intro.from, palabras: voz.intro?.palabras ?? [] },
    ...pasos.map((s, i) => ({ from: s.from, palabras: voz[`p${i + 1}`]?.palabras ?? [] })),
    { from: cierre.from, palabras: voz.cierre?.palabras ?? [] },
  ];

  const R = 96, C = 2 * Math.PI * R;
  const linea = spring({ frame: fe - 8, fps: FPS, config: { damping: 200 } });


  // pistas durante la cuenta atrás
  const pistas = puzzle.pistas ?? [];
  const ip = enCuenta && pistas.length ? Math.min(pistas.length - 1, Math.floor(((frame - cuenta.from) / cuenta.dur) * pistas.length)) : -1;
  const tPista = ip >= 0 ? frame - cuenta.from - Math.round((ip * cuenta.dur) / pistas.length) : 0;

  return (
    <AbsoluteFill style={{ fontFamily, color: 'white', background: '#000' }}>
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${zoomCuenta + golpe + latido})`, transformOrigin: '50% 50%' }}>
        {/* cabecera */}
        <div style={{ position: 'absolute', top: 118, width: '100%', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22, fontSize: 30, fontWeight: 700, letterSpacing: 12, color: GRIS, opacity: linea }}>
            <span style={{ width: 90 * linea, height: 3, background: '#333' }} />
            {L.reto} {puzzle.id}
            <span style={{ width: 90 * linea, height: 3, background: '#333' }} />
          </div>
          <div style={{ marginTop: 6 }}><Titulo fases={fases} frame={frame} /></div>
          <div style={{ marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 16, fontSize: 34, fontWeight: 700, letterSpacing: 8, textTransform: 'uppercase', opacity: spring({ frame: fe - 14, fps: FPS, config: { damping: 200 } }) }}>
            <span style={{ width: 22, height: 22, borderRadius: 999, background: tl.blancasAbajo ? '#fff' : '#000', border: '3px solid #fff' }} />
            {puzzle.bando}
          </div>
        </div>

        {/* tablero */}
        <div style={{ position: 'absolute', top: BY, left: BX, transformOrigin: `${ox}% ${oy}%`, transform: `scale(${(0.8 + 0.2 * entrada) * (1 + 0.05 * acerca)})` }}>
          <Board
            size={TAM}
            fen={fen}
            blancasAbajo={tl.blancasAbajo}
            anim={moviendo && actual ? { desde: actual.desde, hasta: actual.hasta, p } : undefined}
            ultima={!moviendo && terminada ? { desde: terminada.desde, hasta: terminada.hasta, t: tAterriza, insignia: terminada.insignia } : undefined}
            jaque={!moviendo && terminada ? terminada.jaque : null}
            mate={mate}
            frame={fe}
          />
        </div>

        {/* chispas de la última jugada */}
        {reyXY && tAterriza < 45 && Array.from({ length: 30 }, (_, i) => {
          const ang = random(`a${i}`) * Math.PI * 2;
          const vel = 260 + random(`v${i}`) * 520;
          const k = Easing.out(Easing.cubic)(Math.min(1, tAterriza / (22 + random(`d${i}`) * 20)));
          const tam = 10 + random(`t${i}`) * 16;
          return <div key={i} style={{ position: 'absolute', left: reyXY.x + Math.cos(ang) * vel * k - tam / 2, top: reyXY.y + Math.sin(ang) * vel * k + 160 * k * k - tam / 2, width: tam, height: tam, borderRadius: i % 3 ? '50%' : 3, background: i % 2 && mate ? ROJO : '#fff', boxShadow: mate ? undefined : '0 0 0 3px #000', opacity: 1 - k, transform: `rotate(${tAterriza * 12 + i * 40}deg)` }} />;
        })}

        {/* jugadas de la solución */}
        <div style={{ position: 'absolute', top: BY + TAM + 28, width: '100%', display: 'flex', justifyContent: 'center', gap: 12 }}>
          {jugadas.map((s, i) => {
            const a = spring({ frame: frame - s.moveFrom, fps: FPS, config: { damping: 12 } });
            const ultima = i === jugadas.length - 1;
            return (
              <div key={i} style={{ transform: `scale(${a})`, padding: '8px 20px', borderRadius: 14, fontSize: 40, fontWeight: 900, letterSpacing: -1, background: ultima ? '#fff' : PANEL, color: ultima ? '#000' : GRIS }}>
                {s.blancas ? `${Math.floor(i / 2) + 1}. ` : ''}
                {sanLocal(s.san, puzzle.idioma)}
              </div>
            );
          })}
        </div>

        {/* pistas */}
        {ip >= 0 && (
          <div style={{ position: 'absolute', top: BY + TAM + 26, width: '100%', textAlign: 'center', whiteSpace: 'nowrap', fontSize: cabe(pistas[ip], 46, 0.8), fontWeight: 900, letterSpacing: 4, color: urgente ? ROJO : '#fff', transform: `scale(${spring({ frame: tPista, fps: FPS, config: { damping: 9, mass: 0.5 } })})` }}>
            {pistas[ip]}
          </div>
        )}

        {/* cuenta atrás */}
        {anillo > 0.01 && (
          <div style={{ position: 'absolute', top: 1545, left: 540 - 110, width: 220, height: 220, transform: `scale(${anillo * pulso})` }}>
            <svg width={220} height={220} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
              <circle cx={110} cy={110} r={R} fill="none" stroke={PANEL} strokeWidth={12} />
              <circle cx={110} cy={110} r={R} fill="none" stroke={color} strokeWidth={12} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - restante / puzzle.segundos)} />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 112, fontWeight: 900, letterSpacing: -4, color, fontVariantNumeric: 'tabular-nums' }}>{numero}</div>
          </div>
        )}

        {/* subtítulos */}
        <div style={{ position: 'absolute', top: 1560, width: '100%', height: 190, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Subtitulos clips={clips} frame={frame} />
        </div>
      </AbsoluteFill>

      {/* destello al revelar y al dar mate */}
      <AbsoluteFill style={{ background: 'white', opacity: interpolate(frame - finCuenta, [0, 2, 10], [0, 0.4, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }} />
      {mate && <AbsoluteFill style={{ background: ROJO, opacity: 0.4 * Math.exp(-tMate / 5) }} />}

      {/* audio */}
      {gancho.dur > 0 && <Sequence from={gancho.from} durationInFrames={gancho.dur + 15}><Audio src={staticFile(`voz/${puzzle.id}/gancho.mp3`)} /></Sequence>}
      <Sequence from={intro.from} durationInFrames={intro.dur + 15}><Audio src={staticFile(`voz/${puzzle.id}/intro.mp3`)} /></Sequence>
      {pasos.map((s, i) => (
        <React.Fragment key={i}>
          <Sequence from={s.from} durationInFrames={s.dur + 15}><Audio src={staticFile(`voz/${puzzle.id}/p${i + 1}.mp3`)} /></Sequence>
        </React.Fragment>
      ))}
      {cierre.dur > 0 && <Sequence from={cierre.from} durationInFrames={cierre.dur + 15}><Audio src={staticFile(`voz/${puzzle.id}/cierre.mp3`)} /></Sequence>}
    </AbsoluteFill>
  );
};
