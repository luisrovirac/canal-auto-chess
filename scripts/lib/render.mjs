// Render con la API de Remotion: un solo bundle para toda la tanda.
// Ojo: el bundle copia public/, así que hay que crearlo DESPUÉS de generar las voces.
import path from 'path';
import { bundle } from '@remotion/bundler';
import { selectComposition, renderMedia, renderStill, openBrowser } from '@remotion/renderer';
import { ROOT, OUT, log } from './util.mjs';

// angle en Windows; en un servidor Linux sin GPU, swangle (SwiftShader). Se puede forzar con REMOTION_GL.
const GL = process.env.REMOTION_GL || (process.platform === 'win32' ? 'angle' : 'swangle');

export async function empaquetar() {
  log('Empaquetando proyecto Remotion…');
  return bundle({ entryPoint: path.join(ROOT, 'src', 'index.ts') });
}

export async function renderVideo(serveUrl, puzzle, voz) {
  const inputProps = { puzzle, voz };
  const composition = await selectComposition({ serveUrl, id: 'puzzle', inputProps });
  const outputLocation = path.join(OUT, `puzzle-${puzzle.id}.mp4`);
  let ultimo = -1;
  await renderMedia({
    composition, serveUrl, inputProps, outputLocation, codec: 'h264', crf: 18,
    chromiumOptions: { gl: GL },
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 4);
      if (p > ultimo) { ultimo = p; log(`  video ${puzzle.id}: ${p * 25}%`); }
    },
  });
  return { archivo: outputLocation, segundos: +(composition.durationInFrames / composition.fps).toFixed(1) };
}

export const abrirNavegador = () => openBrowser('chrome', { chromiumOptions: { gl: GL } }); // para muchas portadas seguidas: pasarlo como `puppeteerInstance`

export async function renderPortada(serveUrl, puzzle, opciones = {}) {
  const inputProps = { puzzle };
  const composition = await selectComposition({ serveUrl, id: 'portada', inputProps, chromiumOptions: { gl: GL }, puppeteerInstance: opciones.puppeteerInstance });
  await renderStill({ composition, serveUrl, inputProps, output: path.join(OUT, `portada-${puzzle.id}.png`), chromiumOptions: { gl: GL }, ...opciones });
}
