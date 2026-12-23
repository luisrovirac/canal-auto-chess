// Etapa 1: definir retos. Elige (o recibe) la posición, la valida, escribe todos los textos y la deja en la cola.
// No genera voz ni video: no gasta nada.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { ROOT, DATA, momento, normalizarId, log } from './util.mjs';
import { usuario, consulta, leer } from './bd.mjs';
import { guardarItem, guardarPuzzle, idsPuzzles } from './cola.mjs';
import { analizar, crearPuzzle } from './narrar.mjs';
import { elegirTipo, encaja, idTipo, jugadasAlAzar } from './tipos.mjs';
import { resolverEleccion } from './opciones.mjs';
import { abrirPlantillas } from './plantillas.mjs';

export const BANCO = path.join(DATA, 'banco.jsonl'); // común a todos los usuarios

export function siguienteId() {
  return normalizarId(Math.max(0, ...idsPuzzles().map(Number)) + 1);
}

// Mate forzado en n, sin mate más corto y con primera jugada única → { ok, mensaje }
export const comprobar = (fen, n) =>
  new Promise((listo) => {
    execFile(process.execPath, [path.join(ROOT, 'scripts', 'validar.mjs'), fen, String(n)], { timeout: 60_000, windowsHide: true }, (e, salida = '') => {
      const falla = salida.match(/✗ (.+)/)?.[1];
      listo({ ok: !e, mensaje: !e ? `Mate en ${n} comprobado, con una sola primera jugada.` : falla ? `Comprobación del mate en ${n}: ${falla}.` : 'No se pudo comprobar el mate (demasiado largo).' });
    });
  });

// Los puzzles sin mate vienen de Lichess con su solución ya analizada (una sola buena en cada jugada).
const DE_LICHESS = { ok: true, mensaje: 'Solución analizada y única según Lichess.' };

// Líneas completas del banco entre dos posiciones del archivo, sin cargarlo entero en memoria (ocupa más de 100 MB).
async function* lineas(desde, hasta) {
  let resto = '';
  let primera = desde > 0; // se empieza a mitad de una línea: no vale
  for await (const t of fs.createReadStream(BANCO, { start: desde, end: hasta, encoding: 'latin1', highWaterMark: 1 << 20 })) { // solo hay ASCII
    const partes = (resto + t).split('\n');
    resto = partes.pop();
    if (primera && partes.length) { partes.shift(); primera = false; }
    yield partes;
  }
}
// Busca en el banco (ya barajado) desde un punto al azar el primer puzzle que cumpla.
async function buscar(tipo, n, { ratingMin, ratingMax }, usados) {
  const { size } = await fs.promises.stat(BANCO);
  const inicio = Math.floor(Math.random() * size);
  for (const [desde, hasta] of [[inicio, size], [0, inicio + 10_000]]) {
    for await (const grupo of lineas(desde, hasta)) {
      for (const linea of grupo) {
        if (!linea.includes(`"n":${n},`)) continue; // evita leer el JSON de los que no valen
        const b = JSON.parse(linea);
        if (b.rating < ratingMin || b.rating > ratingMax || usados.has(b.id) || !encaja(tipo, b)) continue;
        if (tipo.sacrificio && !analizar(b).jugadas[0].sacrificio) continue;
        return b;
      }
    }
  }
}
// Devuelve una función que da puzzles del banco, nuevos para este usuario y ya comprobados (null = no hay con esos filtros).
// Sin `tipo`, cada uno sale de un tipo al azar según su frecuencia. También se puede pedir uno concreto en cada llamada.
// Tarda: usarla FUERA de escribir().
export function abrirBanco({ tipo, jugadas, ratingMin = 0, ratingMax = 9999 } = {}) {
  if (!fs.existsSync(BANCO)) throw Object.assign(new Error('Falta el banco de puzzles: hay que ejecutar pnpm importar en el servidor'), { codigo: 409 });
  let usados;
  return async function siguiente(pedido) {
    usados ??= new Set((await consulta('select puzzle_id from usados')).rows.map((r) => r.puzzle_id));
    const t = pedido ?? tipo ?? await leer(elegirTipo);
    for (const n of jugadas ? [jugadas] : jugadasAlAzar(t)) {
      for (let intento = 0; intento < 20; intento++) {
        const b = await buscar(t, n, { ratingMin, ratingMax }, usados);
        if (!b) break;
        usados.add(b.id);
        const { rowCount } = await consulta('insert into usados (usuario_id, puzzle_id) values ($1, $2) on conflict do nothing', [usuario(), b.id]);
        if (!rowCount) continue; // lo acaba de coger otra tarea de este usuario
        const c = b.temas.includes('mate') ? await comprobar(b.fen, b.n) : DE_LICHESS;
        if (c.ok) return { ...b, tipo: t.id, comprobacion: c };
        log(`  ✗ ${b.id} no pasa validar, siguiente`);
      }
    }
    return null;
  };
}

// Dentro de escribir(). Crea el reto nuevo y su elemento de la cola en etapa 1. `directo`: el video se crea sin esperar la revisión.
// `eleccion` = lo elegido a mano (ver resolverEleccion); el resto sale al azar entre las opciones de su tipo.
export function definir(b, { fecha, hora, directo, eleccion, segundos }) {
  const tipo = b.tipo ?? 'mate';
  const pl = abrirPlantillas(tipo, resolverEleccion(tipo, eleccion));
  const id = siguienteId();
  const { puzzle, textos } = crearPuzzle(id, b, pl, segundos);
  const item = {
    id,
    fecha,
    hora,
    publicarEn: momento(fecha, hora).toISOString(),
    etapa: 1,
    revisado: false,
    aprobado: false,
    ...(directo ? { directo: true } : {}),
    estado: 'pendiente',
    video: `out/puzzle-${id}.mp4`,
    portada: `out/portada-${id}.png`,
    comprobacion: b.comprobacion,
    textos,
    plataformas: {},
    creado: new Date().toISOString(),
  };
  guardarPuzzle(id, puzzle);
  guardarItem(item);
  pl.guardar();
  return item;
}

// Dentro de escribir(). Reescribe los textos de un reto con opciones nuevas; con `b`, cambia además la posición. No guarda.
export function redefinir(puzzle, b) {
  const pl = abrirPlantillas(b?.tipo ?? idTipo(puzzle));
  const base = b ?? { fen: puzzle.fen, solucion: puzzle.pasos.map((p) => p.jugada), n: Math.ceil(puzzle.pasos.length / 2), temas: puzzle.origen?.temas ?? [], rating: puzzle.origen?.rating };
  const r = crearPuzzle(puzzle.id, base, pl, puzzle.segundos);
  pl.guardar();
  return { textos: r.textos, puzzle: { ...r.puzzle, idioma: puzzle.idioma, origen: b ? r.puzzle.origen : puzzle.origen } };
}
