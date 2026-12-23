// Etapa 1: definir retos. Elige (o recibe) la posición, la valida, escribe todos los textos y la deja en la cola.
// No genera voz ni video: no gasta nada. Llamar siempre con el candado `definir` puesto.
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { ROOT, DATA, leerJSON, escribirJSON, momento, normalizarId, log } from './util.mjs';
import { guardarItem } from './cola.mjs';
import { analizar, crearPuzzle } from './narrar.mjs';
import { elegirTipo, encaja, idTipo, jugadasAlAzar } from './tipos.mjs';
import { resolverEleccion } from './opciones.mjs';
import { abrirPlantillas } from './plantillas.mjs';

const USADOS = path.join(DATA, 'usados.json');
const BANCO = path.join(DATA, 'banco.jsonl');
export const archivoPuzzle = (id) => path.join(ROOT, 'puzzles', `${id}.json`);

export function siguienteId() {
  const ids = fs.readdirSync(path.join(ROOT, 'puzzles')).map((f) => f.match(/^(\d+)\.json$/)?.[1]).filter(Boolean).map(Number);
  return normalizarId(Math.max(0, ...ids) + 1);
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

// Busca en el banco (ya barajado) desde un punto al azar el primer puzzle que cumpla.
function buscar(banco, tipo, n, { ratingMin, ratingMax }, usados) {
  const inicio = Math.floor(Math.random() * banco.length);
  for (let k = 0; k < banco.length; k++) {
    const linea = banco[(inicio + k) % banco.length];
    if (!linea.includes(`"n":${n},`)) continue; // evita leer el JSON de los que no valen
    const b = JSON.parse(linea);
    if (b.rating < ratingMin || b.rating > ratingMax || usados.has(b.id) || !encaja(tipo, b)) continue;
    if (tipo.sacrificio && !analizar(b).jugadas[0].sacrificio) continue;
    return b;
  }
}
// Devuelve una función que da puzzles del banco, nuevos y ya comprobados (null = no hay con esos filtros).
// Sin `tipo`, cada uno sale de un tipo al azar según su frecuencia. También se puede pedir uno concreto en cada llamada.
export function abrirBanco({ tipo, jugadas, ratingMin = 0, ratingMax = 9999 } = {}) {
  if (!fs.existsSync(BANCO)) throw new Error('Falta data/banco.jsonl: ejecuta primero  pnpm importar');
  const banco = fs.readFileSync(BANCO, 'utf8').split('\n').filter(Boolean);
  const usados = new Set(leerJSON(USADOS, []));
  return async function siguiente(pedido) {
    const t = pedido ?? tipo ?? elegirTipo();
    for (const n of jugadas ? [jugadas] : jugadasAlAzar(t)) {
      for (let intento = 0; intento < 20; intento++) {
        const b = buscar(banco, t, n, { ratingMin, ratingMax }, usados);
        if (!b) break;
        usados.add(b.id);
        escribirJSON(USADOS, [...usados]);
        const c = b.temas.includes('mate') ? await comprobar(b.fen, b.n) : DE_LICHESS;
        if (c.ok) return { ...b, tipo: t.id, comprobacion: c };
        log(`  ✗ ${b.id} no pasa validar, siguiente`);
      }
    }
    return null;
  };
}

// Crea el reto nuevo y su elemento de la cola en etapa 1. `directo`: el video se crea sin esperar la revisión.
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
  escribirJSON(archivoPuzzle(id), puzzle);
  guardarItem(item);
  pl.guardar();
  return item;
}

// Reescribe los textos de un reto con opciones nuevas; con `b`, cambia además la posición. No guarda.
export function redefinir(puzzle, b) {
  const pl = abrirPlantillas(b?.tipo ?? idTipo(puzzle));
  const base = b ?? { fen: puzzle.fen, solucion: puzzle.pasos.map((p) => p.jugada), n: Math.ceil(puzzle.pasos.length / 2), temas: puzzle.origen?.temas ?? [], rating: puzzle.origen?.rating };
  const r = crearPuzzle(puzzle.id, base, pl, puzzle.segundos);
  pl.guardar();
  return { textos: r.textos, puzzle: { ...r.puzzle, idioma: puzzle.idioma, origen: b ? r.puzzle.origen : puzzle.origen } };
}
