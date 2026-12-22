// Genera la voz de un puzzle con ElevenLabs:  pnpm voz 1
// Escribe public/voz/<id>/<clip>.mp3 y puzzles/<id>.voz.json (duración de cada clip).
// Solo vuelve a pagar los clips cuyo texto cambió.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { normalizarId } from './lib/util.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].trim();
}
const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID;
const MODELS = [process.env.ELEVENLABS_MODEL || 'eleven_v4', 'eleven_multilingual_v2'];
if (!KEY || !VOICE) throw new Error('Falta ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID en .env');

const id = normalizarId(process.argv[2]);
if (!id) throw new Error('Uso: pnpm voz <id>');
const puzzle = JSON.parse(fs.readFileSync(path.join(ROOT, 'puzzles', `${id}.json`), 'utf8'));
const dir = path.join(ROOT, 'public', 'voz', id);
fs.mkdirSync(dir, { recursive: true });
const vozFile = path.join(ROOT, 'puzzles', `${id}.voz.json`);
const prev = fs.existsSync(vozFile) ? JSON.parse(fs.readFileSync(vozFile, 'utf8')) : {};

const clips = [
  ['gancho', puzzle.gancho],
  ['intro', puzzle.intro],
  ...puzzle.pasos.map((p, i) => [`p${i + 1}`, p.texto]),
  ['cierre', puzzle.cierre],
].filter(([, t]) => t);

// tiempos por carácter → [inicio, fin, palabra] (segundos dentro del clip)
function palabrasDe(al) {
  const out = [];
  let cur = null;
  al.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { cur = null; return; }
    if (!cur) out.push((cur = [al.character_start_times_seconds[i], 0, '']));
    cur[2] += ch;
    cur[1] = al.character_end_times_seconds[i];
  });
  return out.map(([a, b, w]) => [+a.toFixed(3), +b.toFixed(3), w]);
}

async function tts(text, before, after) {
  for (const model_id of MODELS) {
    const variantes = [
      { text, model_id, language_code: puzzle.idioma, previous_text: before, next_text: after },
      { text, model_id, previous_text: before, next_text: after },
      { text, model_id },
    ];
    for (const body of variantes) {
      const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST',
        headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (r.ok) {
        const d = await r.json();
        return { audio: Buffer.from(d.audio_base64, 'base64'), palabras: palabrasDe(d.alignment || d.normalized_alignment), model_id };
      }
      const err = (await r.text()).slice(0, 300);
      if (r.status !== 400 && r.status !== 422) throw new Error(`ElevenLabs ${r.status}: ${err}`);
      console.log(`  (${model_id} rechazó variante: ${err.slice(0, 120)})`);
    }
  }
  throw new Error('ElevenLabs rechazó todas las variantes');
}

const out = {};
for (let i = 0; i < clips.length; i++) {
  const [name, text] = clips[i];
  const file = path.join(dir, `${name}.mp3`);
  const hash = crypto.createHash('sha1').update('v2|' + VOICE + '|' + text).digest('hex').slice(0, 12);
  if (prev[name]?.hash === hash && fs.existsSync(file)) {
    out[name] = prev[name];
    console.log(`= ${name} (sin cambios)`);
    continue;
  }
  const { audio, palabras, model_id } = await tts(text, clips[i - 1]?.[1], clips[i + 1]?.[1]);
  fs.writeFileSync(file, audio);
  const dur = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
  out[name] = { hash, dur: +dur.toFixed(3), modelo: model_id, palabras };
  fs.writeFileSync(vozFile, JSON.stringify({ ...prev, ...out }, null, 2) + '\n'); // si falla la siguiente, esta ya no se vuelve a pagar
  console.log(`+ ${name} ${dur.toFixed(2)}s [${model_id}] «${text}»`);
}
fs.writeFileSync(vozFile, JSON.stringify(out, null, 2) + '\n');
