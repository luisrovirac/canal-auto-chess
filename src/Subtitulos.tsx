import React from 'react';
import { spring } from 'remotion';
import { FPS } from './timeline';

export type Clip = { from: number; palabras: (string | number)[][] }; // from en frames; palabras [ini, fin, texto] en s

type Trozo = { ini: number; fin: number; palabras: { t: number; w: string }[] };

// agrupa en trozos cortos: corta en la puntuación o cada 4 palabras
function trocear(clips: Clip[]): Trozo[] {
  const out: Trozo[] = [];
  for (const c of clips) {
    let cur: Trozo | null = null;
    c.palabras.forEach(([a, b, w], i) => {
      const t = c.from + (a as number) * FPS;
      if (!cur) out.push((cur = { ini: t, fin: 0, palabras: [] }));
      cur.palabras.push({ t, w: w as string });
      cur.fin = c.from + (b as number) * FPS + 8;
      const quedan = c.palabras.length - 1 - i;
      if (/[.,!?:;]$/.test(w as string) || (cur.palabras.length >= 4 && quedan > 2)) cur = null;
    });
  }
  out.forEach((t, i) => { if (out[i + 1] && out[i + 1].ini < t.fin) t.fin = out[i + 1].ini; });
  return out;
}

// Karaoke: la palabra que suena va en caja blanca; las dichas en blanco, las que faltan en gris.
export const Subtitulos: React.FC<{ clips: Clip[]; frame: number }> = ({ clips, frame }) => {
  const trozos = React.useMemo(() => trocear(clips), [clips]);
  const tr = trozos.find((t) => frame >= t.ini - 1 && frame < t.fin);
  if (!tr) return null;
  const activa = tr.palabras.findLastIndex((p) => frame >= p.t - 1);
  const entra = spring({ frame: frame - tr.ini + 1, fps: FPS, config: { damping: 13, mass: 0.5 } });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '10px 6px', maxWidth: 1000, fontSize: 74, fontWeight: 900, letterSpacing: -2, lineHeight: 1, textTransform: 'uppercase', transform: `scale(${0.8 + 0.2 * entra})` }}>
      {tr.palabras.map((p, i) => {
        const es = i === activa;
        const a = spring({ frame: frame - p.t + 1, fps: FPS, config: { damping: 10, mass: 0.45 } });
        return (
          <span key={i} style={{ display: 'inline-block', padding: '10px 16px 12px', borderRadius: 16, background: es ? '#fff' : 'transparent', color: es ? '#000' : i < activa ? '#fff' : '#4a4a4a', transform: es ? `scale(${0.85 + 0.27 * a}) rotate(${(i % 2 ? 1 : -1) * 2 * a}deg)` : 'none', zIndex: es ? 2 : 1, position: 'relative' }}>
            {p.w}
          </span>
        );
      })}
    </div>
  );
};
