// Render con la API de Remotion: un solo bundle para toda la tanda.
// Ojo: el bundle copia la carpeta de voces, así que hay que crearlo DESPUÉS de generarlas.
import fs from 'fs';
import path from 'path';
import { bundle } from '@remotion/bundler';
import { selectComposition, renderMedia, renderStill, openBrowser } from '@remotion/renderer';
import { ROOT, log } from './util.mjs';
import { archivo } from './bd.mjs';

// angle en Windows; en un servidor Linux sin GPU, swangle (SwiftShader). Se puede forzar con REMOTION_GL.
const GL = process.env.REMOTION_GL || (process.platform === 'win32' ? 'angle' : 'swangle');

// `publico`: solo la carpeta de voces de este usuario; las de los demás no entran en el paquete.
export async function empaquetar(publico = archivo('publico')) {
  log('Empaquetando proyecto Remotion…');
  fs.mkdirSync(publico, { recursive: true });
  return bundle({ entryPoint: path.join(ROOT, 'src', 'index.ts'), publicDir: publico });
}
export const borrarPaquete = (dir) => fs.rmSync(dir, { recursive: true, force: true });

export async function renderVideo(serveUrl, puzzle, voz) {
  const inputProps = { puzzle, voz };
  const composition = await selectComposition({ serveUrl, id: 'puzzle', inputProps });
  const outputLocation = archivo('out', `puzzle-${puzzle.id}.mp4`);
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
  await renderStill({ composition, serveUrl, inputProps, output: opciones.output ?? archivo('out', `portada-${puzzle.id}.png`), chromiumOptions: { gl: GL }, ...opciones });
}
