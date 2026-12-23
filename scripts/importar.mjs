// Crea el banco de puzzles a partir de la base de Lichess (dominio público, CC0).
//   pnpm importar            → descarga (si falta) y filtra → data/banco.jsonl
// Solo hace falta correrlo una vez (o cada pocos meses para refrescar).
//
// Formato Lichess: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
// FEN es la posición ANTES de la jugada del rival; Moves[0] es esa jugada y el resto la solución (UCI).
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import readline from 'readline';
import { Readable, Transform } from 'stream';
import { Worker } from 'worker_threads';
import { DATA, configBase, log } from './lib/util.mjs';

const URL_DB = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const ZST = path.join(DATA, 'lichess', 'lichess_db_puzzle.csv.zst');
const BANCO = path.join(DATA, 'banco.jsonl');
const f = configBase().banco;

if (!fs.existsSync(ZST) || process.argv.includes('--descargar')) {
  log('Descargando base de Lichess (~300 MB)…');
  fs.mkdirSync(path.dirname(ZST), { recursive: true });
  const r = await fetch(URL_DB);
  if (!r.ok) throw new Error(`Lichess ${r.status}`);
  await new Promise((ok, ko) => Readable.fromWeb(r.body).pipe(fs.createWriteStream(ZST + '.part')).on('finish', ok).on('error', ko));
  fs.renameSync(ZST + '.part', ZST);
}

// El archivo de Lichess está en formato pzstd: cada bloque va precedido de un "skippable frame"
// (magic 0x184D2A5?) que el descompresor de Node rechaza. Este filtro los quita.
function sinSkippable() {
  let pend = Buffer.alloc(0);
  let restante = 0; // bytes de frame real que aún hay que pasar tal cual
  let saltar = 0; // bytes de skippable frame que aún hay que descartar
  return new Transform({
    transform(chunk, _, cb) {
      pend = Buffer.concat([pend, chunk]);
      const salida = [];
      while (pend.length) {
        if (restante) {
          const n = Math.min(restante, pend.length);
          salida.push(pend.subarray(0, n));
          pend = pend.subarray(n);
          restante -= n;
        } else if (saltar) {
          const n = Math.min(saltar, pend.length);
          pend = pend.subarray(n);
          saltar -= n;
        } else {
          if (pend.length < 8) break;
          const magic = pend.readUInt32LE(0);
          if ((magic & 0xfffffff0) !== 0x184d2a50) { salida.push(pend); pend = Buffer.alloc(0); restante = Infinity; break; }
          const tam = pend.readUInt32LE(4);
          if (tam === 4) {
            if (pend.length < 12) break;
            restante = pend.readUInt32LE(8); // pzstd: el skippable guarda el tamaño del frame siguiente
            pend = pend.subarray(12);
          } else {
            saltar = tam;
            pend = pend.subarray(8);
          }
        }
      }
      cb(null, salida.length ? Buffer.concat(salida) : undefined);
    },
  });
}

const temasMate = new Set(f.mates.map((n) => `mateIn${n}`));
const rl = readline.createInterface({ input: fs.createReadStream(ZST).pipe(sinSkippable()).pipe(zlib.createZstdDecompress()), crlfDelay: Infinity });
const mates = [];
const otros = []; // muestra al azar de `otros.max` puzzles sin mate (son millones)
let leidas = 0;
let vistos = 0;
for await (const linea of rl) {
  if (leidas++ === 0 && linea.startsWith('PuzzleId')) continue;
  const [id, fen, moves, rating, , popularidad, jugadas, temas] = linea.split(',');
  if (leidas % 1_000_000 === 0) log(`${leidas} líneas, ${mates.length} mates, ${vistos} de otros tipos`);
  if (+rating < f.ratingMin || +rating > f.ratingMax || +popularidad < f.popularidadMin || +jugadas < f.jugadasMin) continue;
  const p = [id, fen, moves, rating, popularidad, temas];
  const t = temas.split(' ');
  if (t.includes('mate')) {
    if (t.some((x) => temasMate.has(x))) mates.push(p);
  } else if (+popularidad >= f.otros.popularidadMin && moves.split(' ').length / 2 <= f.otros.jugadasSolucionMax) {
    const k = vistos++ < f.otros.max ? otros.length : Math.floor(Math.random() * vistos);
    if (k < f.otros.max) otros[k] = p;
  }
}

// barajar: así el orden no depende del id de Lichess y buscar desde un punto cualquiera ya es elegir al azar
const todos = [...mates, ...otros];
for (let i = todos.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [todos[i], todos[j]] = [todos[j], todos[i]];
}
log(`Comprobando ${todos.length} soluciones…`);
const HILOS = Math.max(1, Math.min(8, os.availableParallelism() - 2));
const trozo = Math.ceil(todos.length / HILOS);
const partes = await Promise.all(Array.from({ length: HILOS }, (_, i) => new Promise((ok, ko) =>
  new Worker(new URL('./lib/convertir.mjs', import.meta.url), { workerData: todos.slice(i * trozo, (i + 1) * trozo) }).on('message', ok).on('error', ko))));
// a un archivo aparte y renombrar: si se corta a medias, el banco anterior sigue valiendo
fs.writeFileSync(BANCO + '.tmp', partes.map((l) => l.join('\n') + '\n').join(''));
fs.renameSync(BANCO + '.tmp', BANCO);
log(`Banco listo: ${partes.reduce((s, l) => s + l.length, 0)} puzzles (${mates.length} mates) → ${path.relative(process.cwd(), BANCO)}`);
