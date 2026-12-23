// Voz de un reto de la carpeta puzzles/ (los hechos a mano para Remotion Studio, no los del panel):  pnpm voz 1
// Escribe public/voz/<id>/<clip>.mp3 y puzzles/<id>.voz.json. Usa ELEVENLABS_API_KEY y ELEVENLABS_VOICE_ID del .env.
import path from 'path';
import { ROOT, cargarEnv, leerJSON, escribirJSON, normalizarId } from './lib/util.mjs';
import { crearVoz } from './lib/voz.mjs';

cargarEnv();
const { ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: VOICE } = process.env;
if (!KEY || !VOICE) throw new Error('Falta ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID en .env');
const id = normalizarId(process.argv[2]);
if (!id) throw new Error('Uso: pnpm voz <id>');
const f = path.join(ROOT, 'puzzles', `${id}.voz.json`);
await crearVoz(leerJSON(path.join(ROOT, 'puzzles', `${id}.json`)), leerJSON(f, {}), {
  KEY, VOICE, dir: path.join(ROOT, 'public', 'voz', id), alAvanzar: (v) => escribirJSON(f, v),
});
