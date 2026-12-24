// Panel del canal, para varios usuarios: cada uno define sus retos (etapa 1), crea sus videos (etapa 2), los revisa y aprueba,
// gestiona sus opciones y conecta sus redes. Nadie ve los datos de otro: ver scripts/lib/bd.mjs y bd/esquema.sql.
//   pnpm panel   → http://localhost:4600. Hacia fuera, detrás de un túnel o proxy con HTTPS y URL_PUBLICA en .env.
// No publica nada: solo cambia la cola y la configuración. Quien publica es scripts/publicar.mjs.
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import readline from 'readline';
import { spawn } from 'child_process';
import { Chess } from 'chess.js';
import { ROOT, cargarEnv, leerJSON, escribirJSON, momento } from '../scripts/lib/util.mjs';
import { alConfirmar, alDeshacer, archivo, clavesPuestas, comprobarBd, conUsuario, dato, escribir, leer, publicandoAhora, usuario } from '../scripts/lib/bd.mjs';
import { comprobarMaestra, guardarCredenciales } from '../scripts/lib/credenciales.mjs';
import * as cuentas from '../scripts/lib/usuarios.mjs';
import { conectarMeta, terminarYouTube, urlYouTube } from '../scripts/pub/conectar.mjs';
import { config, guardarConfig as escribirConfig, leerCola, leerItem, guardarItem, borrarItem, leerPuzzle, guardarPuzzle, borrarPuzzle, reglas, revision, etapa, atrasado, impedimento, impedimentoProducir, quitarVistoBueno, cobertura, siguienteHueco, planReprogramar, recalcularEstado, publicadoEnAlguna } from '../scripts/lib/cola.mjs';
import { BANCO, abrirBanco, comprobar, definir, redefinir } from '../scripts/lib/definir.mjs';
import { analizarPuzzle, avisosPuzzle, matesDe } from '../scripts/lib/narrar.mjs';
import { abrirPlantillas, sugerencias } from '../scripts/lib/plantillas.mjs';
import { opcionesParaPanel, crearOpcion, editarOpcion, borrarOpcion, opcionesPortada, resolverEleccion } from '../scripts/lib/opciones.mjs';
import { leerTipos, buscarTipo, idTipo, encaja, revisarTipo, crearTipo, editarTipo, borrarTipo, usosPorTipo, tiposParaPanel } from '../scripts/lib/tipos.mjs';

cargarEnv();
const PUERTO = +(process.env.PANEL_PUERTO || 4600);
const HOST = process.env.PANEL_HOST || '127.0.0.1';
const URL_PUBLICA = (process.env.URL_PUBLICA || `http://localhost:${PUERTO}`).replace(/\/+$/, '');
const SEGURO = URL_PUBLICA.startsWith('https://');
comprobarMaestra();
await comprobarBd();

const WEB = path.join(import.meta.dirname, 'web');
const PLATAFORMAS = ['youtube', 'facebook', 'instagram'];
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

class ErrorHttp extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}
const exigir = (cond, mensaje, codigo = 400) => { if (!cond) throw new ErrorHttp(codigo, mensaje); };

// ───────────────────────── tareas ─────────────────────────
// Cada usuario tiene varios carriles, cada uno de uno en uno: definir retos (rápido) no espera a que acabe un render.
// Entre todos, como mucho PROCESOS a la vez; el render, además, va de uno en uno (candado `render`).
const PROCESOS = 4;
const tareas = [];
let numTarea = 0;
const viva = (t) => ['espera', 'marcha'].includes(t.estado);
const misTareas = () => tareas.filter((t) => t.uid === usuario());
const trabajando = (id) => misTareas().some((t) => viva(t) && t.ids.includes(id));
function encolar(nombre, script, args, ids = [], carril = 'video') {
  const ocupado = ids.find(trabajando);
  exigir(!ocupado, `${ocupado} ya se está procesando`, 409);
  const mias = misTareas();
  exigir(mias.filter(viva).length < 10, 'Tienes demasiadas tareas en espera: deja que termine alguna', 429);
  const t = { n: ++numTarea, uid: usuario(), nombre, script, args, ids, carril, estado: 'espera', lista: false, log: [] };
  tareas.push(t);
  const quitar = (x) => tareas.splice(tareas.indexOf(x), 1);
  for (const x of mias.filter((y) => !viva(y)).slice(0, Math.max(0, mias.length - 19))) quitar(x);
  // no empieza hasta que los datos estén guardados: lee la base de datos desde otro proceso
  alConfirmar(() => { t.lista = true; avanzar(); });
  alDeshacer(() => quitar(t));
  return t;
}
function avanzar() {
  const enMarcha = tareas.filter((t) => t.estado === 'marcha');
  if (enMarcha.length >= PROCESOS) return;
  // primero, quien menos tareas tiene en marcha: nadie acapara el servidor
  const suyas = (t) => enMarcha.filter((x) => x.uid === t.uid);
  const t = tareas.filter((x) => x.estado === 'espera' && x.lista && !suyas(x).some((y) => y.carril === x.carril)).sort((a, b) => suyas(a).length - suyas(b).length || a.n - b.n)[0];
  if (!t) return;
  t.estado = 'marcha';
  t.desde = Date.now();
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', t.script), ...t.args], { cwd: ROOT, env: { ...process.env, CANAL_USUARIO: t.uid }, windowsHide: true });
  const anotar = (d) => { t.log.push(...String(d).split(/\r?\n/).filter((l) => l.trim())); t.log = t.log.slice(-200); };
  p.stdout.on('data', anotar);
  p.stderr.on('data', anotar);
  let cerrada = false;
  const fin = (ok) => {
    if (cerrada) return;
    cerrada = true;
    t.estado = ok ? 'lista' : 'error';
    t.hasta = Date.now();
    avanzar();
  };
  p.on('error', (e) => { anotar(e.message); fin(false); });
  p.on('close', (c) => fin(c === 0));
  avanzar(); // quizá quepa otra
}

// ───────────────────────── validación ─────────────────────────
const esId = (s) => /^\d{3,6}$/.test(s);
const esHora = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function esFecha(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().startsWith(s);
}
function texto(v, nombre, max, { vacio = false } = {}) {
  exigir(typeof v === 'string', `${nombre}: falta el texto`);
  const s = v.replace(/\r\n/g, '\n').trim();
  exigir(vacio || s, `${nombre}: no puede quedar vacío`);
  exigir(s.length <= max, `${nombre}: máximo ${max} caracteres (tiene ${s.length})`);
  return s;
}

function itemEditable(id) {
  exigir(esId(id), 'Id no válido');
  const item = leerItem(id);
  exigir(item, `No existe el video ${id}`, 404);
  exigir(!publicandoAhora(), 'Se está publicando un video ahora mismo. Prueba en unos minutos.', 409);
  return item;
}
function exigirHuecoLibre(fecha, hora, menos) {
  exigir(esFecha(fecha) && esHora(hora), 'Fecha u hora no válidas');
  exigir(momento(fecha, hora) > new Date(), 'Esa fecha y hora ya pasaron');
  const otro = leerCola().find((i) => i.id !== menos && i.estado !== 'vetado' && i.fecha === fecha && i.hora === hora);
  exigir(!otro, `Ese hueco ya lo ocupa el video ${otro?.id}`, 409);
}

// ───────────────────────── datos ─────────────────────────
const conexiones = () => {
  const c = clavesPuestas();
  const todas = (...k) => k.every((x) => c.has(x));
  return {
    youtube: todas('YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN'),
    facebook: todas('META_PAGE_ID', 'META_PAGE_TOKEN'),
    instagram: todas('META_PAGE_TOKEN', 'IG_USER_ID'),
    voz: todas('ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'),
  };
};
const version = (rel) => { try { return Math.round(fs.statSync(archivo(rel)).mtimeMs); } catch { return 0; } };

function resumenItem(i, cfg, tipos = leerTipos()) {
  const p = leerPuzzle(i.id) ?? {};
  const n = p.pasos ? matesDe(p) : null;
  const tipo = idTipo(p);
  const tipoNombre = tipos.find((t) => t.id === tipo)?.nombre ?? tipo;
  return {
    ...i,
    revision: revision(i),
    atrasado: atrasado(i, cfg),
    impedimento: impedimento(i, cfg),
    versionVideo: version(i.video),
    versionPortada: version(i.portada),
    versionPrueba: version(`out/prueba-${i.id}.png`),
    etapa: etapa(i),
    gancho: p.gancho ?? '',
    titulo: p.titulo ?? '',
    fen: p.fen ?? null,
    tipo,
    tipoNombre,
    reto: tipo === 'mate' ? `Mate en ${n}` : `${tipoNombre}, ${n} ${n === 1 ? 'jugada' : 'jugadas'}`,
    rating: p.origen?.rating ?? null,
    bando: p.bando ?? '',
  };
}

function estado() {
  const cfg = config();
  const cola = leerCola();
  const tipos = leerTipos();
  return {
    ahora: new Date().toISOString(),
    items: cola.map((i) => resumenItem(i, cfg, tipos)),
    tipos: tipos.map(({ id, nombre, activo, mezcla }) => ({ id, nombre, activo, jugadas: Object.keys(mezcla).map(Number) })),
    cobertura: cobertura(cola, cfg),
    siguienteHueco: siguienteHueco(cola, cfg),
    reprogramar: planReprogramar(cola, cfg),
    config: { automatico: { definir: false, producir: false, ...cfg.automatico }, publicacion: reglas(cfg), horas: cfg.horas, banco: cfg.banco, plataformas: Object.fromEntries(PLATAFORMAS.map((p) => [p, !!cfg.plataformas[p]?.activa])) },
    conexiones: conexiones(),
    metricas: dato('ajustes', 'metricas') ?? null,
    tareas: misTareas().map(({ n, nombre, ids, estado, desde, hasta, log }) => ({ n, nombre, ids, estado, desde, hasta, log: log.slice(-40) })),
  };
}

// Las posiciones de la solución, hasta la primera jugada que no se pueda hacer (`error.k` = su índice).
function recorrer(fen, jugadas) {
  const c = new Chess(fen);
  const posiciones = [{ fen }];
  for (const [k, j] of jugadas.entries()) {
    try {
      const m = c.move(j);
      posiciones.push({ fen: c.fen(), san: m.san, desde: m.from, hasta: m.to });
    } catch {
      return { posiciones, error: { k, mensaje: j ? `Jugada ${k + 1}: "${j}" no es legal en esa posición.` : `Falta escribir la jugada ${k + 1}.` } };
    }
  }
  return { posiciones, error: null };
}
// Tablero de lo que hay en el formulario, sin guardar nada.
function verPosiciones(b) {
  exigir(Array.isArray(b.jugadas) && b.jugadas.length <= 9 && b.jugadas.every((j) => typeof j === 'string' && j.length <= 10), 'Jugadas no válidas');
  return recorrer(leerFen(b.fen), b.jugadas.map((j) => j.trim()));
}

function detalle(id) {
  exigir(esId(id), 'Id no válido');
  const item = leerItem(id);
  exigir(item, `No existe el video ${id}`, 404);
  const puzzle = leerPuzzle(id) ?? null;
  const r = { item: resumenItem(item, config()), puzzle, avisos: [], posiciones: [], sugerencias: null, portadas: opcionesPortada() };
  if (!puzzle) return r;
  try {
    r.posiciones = recorrer(puzzle.fen, puzzle.pasos.map((p) => p.jugada)).posiciones;
    r.avisos = avisosPuzzle(puzzle, item.textos);
    r.sugerencias = sugerencias(puzzle, analizarPuzzle(puzzle), abrirPlantillas(idTipo(puzzle)));
  } catch (e) {
    r.avisos = [`La posición o la solución no son válidas: ${e.message}`];
  }
  if (item.comprobacion && !item.comprobacion.ok) r.avisos.unshift(item.comprobacion.mensaje);
  return r;
}

const INSIGNIAS = ['', '!!', '!', '!?', '?!', '?', '??'];
const numero = (v, nombre, min, max) => {
  const n = typeof v === 'number' ? v : NaN;
  exigir(Number.isFinite(n) && n >= min && n <= max, `${nombre}: debe estar entre ${min} y ${max}`);
  return n;
};
function leerFen(v) {
  const fen = texto(v, 'Posición (FEN)', 100);
  try { return new Chess(fen).fen() && fen; } catch (e) { throw new ErrorHttp(400, `La posición (FEN) no es válida: ${e.message.replace(/^Invalid FEN: /, '')}`); }
}
// Comprueba que la solución se pueda jugar y la devuelve en notación limpia.
function leerSolucion(fen, jugadas) {
  exigir(Array.isArray(jugadas) && jugadas.length >= 1 && jugadas.length <= 9, 'La solución debe tener entre 1 y 9 jugadas');
  const c = new Chess(fen);
  return jugadas.map((j, k) => {
    const s = texto(j, `Jugada ${k + 1}`, 10);
    try { return c.move(s).san; } catch { throw new ErrorHttp(400, `Jugada ${k + 1}: "${s}" no es legal en esa posición. Usa la notación inglesa (K rey, Q dama, R torre, B alfil, N caballo).`); }
  });
}
const acabaEnMate = (fen, sol) => { const c = new Chess(fen); for (const s of sol) c.move(s); return c.isCheckmate(); };
// Mate forzado y único. Sin mate no hay cómo comprobarlo aquí (haría falta un motor). Con más de 3 jugadas el cálculo no acaba en un tiempo razonable.
async function comprobarSolucion(fen, sol, tipo) {
  const n = Math.ceil(sol.length / 2);
  if (!acabaEnMate(fen, sol)) return tipo === 'mate' ? undefined /* ya lo dicen los avisos */ : { ok: false, mensaje: 'Posición propia sin mate: aquí no hay motor para comprobar que la solución sea la mejor. Revísala tú.' };
  if (n > 3) return { ok: false, mensaje: `Mate en ${n}: es demasiado largo para comprobarlo aquí. Revísalo tú.` };
  return comprobar(fen, n);
}

// Aplica el formulario sobre el JSON del reto. Todo es editable menos el id.
function aplicarFormulario(antes, n) {
  const p = structuredClone(antes);
  p.idioma = n.idioma;
  exigir(['es', 'en'].includes(p.idioma), 'Idioma no válido');
  exigir(buscarTipo(n.tipo), 'Tipo de reto no válido');
  if (n.tipo !== idTipo(antes)) p.tipo = n.tipo;
  p.fen = leerFen(n.fen);
  p.titulo = texto(n.titulo, 'Mensaje', 40);
  p.bando = texto(n.bando, 'Quién juega', 40);
  p.segundos = numero(n.segundos, 'Cuenta atrás', 3, 30);
  p.gancho = texto(n.gancho, 'Gancho', 120);
  p.intro = texto(n.intro, 'Intro', 300);
  p.cierre = texto(n.cierre, 'Cierre', 300);
  const remate = texto(n.remate ?? '', 'Rótulo final', 24, { vacio: true });
  if (remate) p.remate = remate; else delete p.remate;
  exigir(Array.isArray(n.pistas) && n.pistas.length <= 6, 'Como máximo 6 pistas');
  p.pistas = n.pistas.map((x, k) => texto(x, `Pista ${k + 1}`, 60));

  exigir(Array.isArray(n.pasos) && n.pasos.every((x) => x && typeof x === 'object'), 'Falta la solución');
  const sol = leerSolucion(p.fen, n.pasos.map((x) => x.jugada));
  p.pasos = n.pasos.map((x, k) => {
    const viejo = antes.pasos[k] ?? {};
    const paso = { ...viejo, jugada: sol[k], texto: texto(x.texto, `Frase de la jugada ${k + 1}`, 300) };
    const r = x.retraso === null || x.retraso === undefined ? undefined : numero(x.retraso, `Jugada ${k + 1}, momento`, 0, 15);
    // cambió la frase y no el momento: se recalcula con la voz nueva
    if (r === undefined || (r === viejo.retraso && (paso.texto !== viejo.texto || paso.jugada !== viejo.jugada))) delete paso.retraso;
    else paso.retraso = r;
    const ins = x.insignia ?? '';
    exigir(INSIGNIAS.includes(ins), `Jugada ${k + 1}: signo no válido`);
    if (ins) paso.insignia = ins; else delete paso.insignia;
    return paso;
  });

  const po = n.portada ?? {};
  const { estilos, piezas, colores } = opcionesPortada();
  p.portada = { ...antes.portada, texto: texto(po.texto, 'Texto de la portada', 40) };
  // lo que falta en el JSON vale lo mismo que el primer valor: solo se escribe si cambia
  for (const [campo, lista, normal] of [['variante', estilos, 'caos'], ['pieza', piezas, 'rey'], ['color', colores, 'blancas']]) {
    exigir(lista.some((e) => e.id === po[campo]), `Portada: ese ${{ variante: 'estilo', pieza: 'tipo de pieza', color: 'color' }[campo]} no existe`);
    if (po[campo] !== (antes.portada?.[campo] ?? normal)) p.portada[campo] = po[campo];
  }
  const semilla = texto(po.semilla ?? '', 'Disposición de la portada', 20, { vacio: true });
  if (semilla) p.portada.semilla = semilla; else delete p.portada.semilla;

  const o = n.origen ?? {};
  const otraPosicion = p.fen !== antes.fen;
  const origen = { ...antes.origen, ...(otraPosicion ? { fuente: 'propio', id: undefined } : {}) };
  origen.rating = o.rating === null || o.rating === undefined ? undefined : numero(o.rating, 'Dificultad', 0, 4000);
  exigir(Array.isArray(o.temas) && o.temas.length <= 30, 'Temas no válidos');
  origen.temas = o.temas.map((t) => texto(t, 'Tema', 40));
  if (antes.origen || origen.rating !== undefined || origen.temas.length || otraPosicion) p.origen = { fuente: 'propio', ...origen };
  return p;
}

function leerTextos(t, antes) {
  const tags = Array.isArray(t.tags) ? t.tags.map((x) => texto(x, 'Etiqueta', 60)) : antes.tags;
  exigir(tags.join(',').length <= 450, 'Las etiquetas suman demasiados caracteres (máximo 450)');
  const nuevos = {
    titulo: texto(t.titulo, 'Título', 100),
    descripcion: texto(t.descripcion, 'Descripción', 4900),
    caption: texto(t.caption, 'Texto de Instagram y Facebook', 2200),
    tags,
  };
  exigir(!/[<>]/.test(nuevos.titulo + nuevos.descripcion), 'YouTube no admite los signos < y > en título ni descripción');
  return nuevos;
}

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function exigirRetoEditable(item) {
  exigir(!publicadoEnAlguna(item), 'Ya está publicado: solo se pueden cambiar los textos de las plataformas pendientes', 409);
  exigir(!trabajando(item.id), 'Se está creando el video: espera a que termine', 409);
}
const archivosPrueba = (id) => ['json', 'png'].map((x) => archivo('out', `prueba-${id}.${x}`));
function borrarPrueba(id) { for (const f of archivosPrueba(id)) fs.rmSync(f, { force: true }); }
// Portada de prueba con lo que hay en el formulario, aunque no esté guardado.
function probarPortada(id, b) {
  const item = itemEditable(id);
  const antes = leerPuzzle(id);
  exigir(antes, `Faltan los datos del reto ${id}`, 404);
  const puzzle = b.puzzle ? aplicarFormulario(antes, b.puzzle) : antes;
  const nombre = `Probar la portada de ${item.id}`;
  exigir(!misTareas().some((t) => viva(t) && t.nombre === nombre), 'Ya se está creando una prueba de esta portada', 409);
  escribirJSON(archivosPrueba(id)[0], puzzle);
  return { tarea: encolar(nombre, 'muestras.mjs', ['--prueba', id], [], 'portada').n }; // sin ids: no bloquea la edición
}
// Guarda un reto cambiado: en la etapa 1 vuelve a "sin revisar"; en la 2, además, hay que regenerar el video.
function guardarReto(item, puzzle) {
  guardarPuzzle(item.id, puzzle);
  if (!igual(leerJSON(archivosPrueba(item.id)[0], null), puzzle)) borrarPrueba(item.id);
  if (etapa(item) === 1) fs.rmSync(archivo(item.portada), { force: true }); // la muestra ya no vale
  else item.necesitaRender = true;
}
function marcarEditado(item) {
  if (!['publicado', 'parcial', 'con-errores'].includes(item.estado)) quitarVistoBueno(item);
  delete item.directo; // editado a mano: ya no se produce solo
  item.editado = new Date().toISOString();
}

// Guarda el formulario: reto y/o textos de publicación.
async function editar(id, b) {
  const revisar = () => {
    const item = itemEditable(id);
    if (!b.puzzle) return { item };
    const antes = leerPuzzle(id);
    exigir(antes, `Faltan los datos del reto ${id}`, 404);
    const puzzle = aplicarFormulario(antes, b.puzzle);
    if (igual(puzzle, antes)) return { item };
    exigirRetoEditable(item);
    const sol = puzzle.pasos.map((p) => p.jugada);
    return { item, puzzle, sol, cambiaPosicion: puzzle.fen !== antes.fen || !igual(sol, antes.pasos.map((p) => p.jugada)) };
  };
  // la comprobación tarda: se hace sin bloquear y luego se vuelve a mirar todo
  const previo = await leer(revisar);
  const comprobacion = previo.cambiaPosicion ? await comprobarSolucion(previo.puzzle.fen, previo.sol, idTipo(previo.puzzle)) : undefined;
  return escribir(() => {
    const { item, puzzle, sol, cambiaPosicion } = revisar();
    exigir(!cambiaPosicion || (puzzle.fen === previo.puzzle?.fen && igual(sol, previo.sol)), 'El reto cambió mientras se comprobaba: vuelve a guardarlo', 409);
    const textos = b.textos ? leerTextos(b.textos, item.textos) : item.textos;
    const cambiaTextos = !igual(textos, item.textos);
    if (puzzle || cambiaTextos) {
      item.textos = textos;
      if (puzzle) guardarReto(item, puzzle);
      if (cambiaPosicion) item.comprobacion = comprobacion;
      marcarEditado(item);
      guardarItem(item);
    }
    const cambiaVideo = !!puzzle && etapa(item) === 2;
    if (cambiaVideo && b.regenerar) {
      exigirVoz();
      encolar(`Regenerar ${id}`, 'rehacer.mjs', [id], [id]);
    }
    return { cambia: !!puzzle || cambiaTextos, cambiaVideo };
  });
}

// Lo que se elige a mano al definir; el resto sale al azar.
function leerEleccion(b, tipo) {
  if (tipo) resolverEleccion(tipo, b.eleccion ?? {}); // solo comprueba
  else exigir(!Object.keys(b.eleccion ?? {}).length, 'Para elegir los elementos, elige antes el tipo de reto');
  return { eleccion: b.eleccion ?? {}, segundos: b.segundos ? numero(b.segundos, 'Cuenta atrás', 3, 30) : undefined };
}
// Etapa 1 para un hueco: con un puzzle del banco o, si viene `fen`, con una posición propia.
async function crear(b) {
  const { filtros, elegido, propio } = await leer(() => {
    exigirHuecoLibre(b.fecha, b.hora);
    const filtros = leerFiltros(b);
    const elegido = leerEleccion(b, filtros.tipo?.id);
    if (b.fen === undefined) return { filtros, elegido };
    exigir(filtros.tipo, 'Elige el tipo de reto');
    const fen = leerFen(b.fen);
    const solucion = leerSolucion(fen, b.solucion);
    exigir(solucion.length % 2, 'La última jugada tiene que ser del bando que empieza');
    exigir(filtros.tipo.id !== 'mate' || acabaEnMate(fen, solucion), 'La solución tiene que terminar en jaque mate');
    const rating = b.rating ? numero(b.rating, 'Dificultad', 0, 4000) : undefined;
    return { filtros, elegido, propio: { fen, solucion, n: Math.ceil(solucion.length / 2), temas: [], rating, tipo: filtros.tipo.id } };
  });
  if (propio) propio.comprobacion = await comprobarSolucion(propio.fen, propio.solucion, propio.tipo);
  const p = propio ?? await abrirBanco(filtros)();
  exigir(p, 'No se encontró ningún puzzle con esos filtros. Prueba con otra dificultad u otro número de jugadas.', 409);
  return escribir(() => {
    exigirHuecoLibre(b.fecha, b.hora);
    return { id: definir(p, { fecha: b.fecha, hora: b.hora, ...elegido }).id };
  });
}

// Textos nuevos para el mismo reto o, con `otroPuzzle`, otra posición del banco (vuelve a la etapa 1).
async function reescribir(id, b) {
  const filtros = await leer(() => { exigirRetoEditable(itemEditable(id)); return b.otroPuzzle ? leerFiltros(b) : null; });
  const nuevo = filtros ? await abrirBanco(filtros)() : undefined;
  exigir(!filtros || nuevo, 'No se encontró ningún puzzle con esos filtros', 409);
  return escribir(() => {
    const item = itemEditable(id);
    exigirRetoEditable(item);
    const r = redefinir(leerPuzzle(id), nuevo);
    item.textos = r.textos;
    if (nuevo) Object.assign(item, { etapa: 1, necesitaRender: false, comprobacion: nuevo.comprobacion });
    guardarReto(item, r.puzzle);
    marcarEditado(item);
    guardarItem(item);
    return { ok: true };
  });
}

const exigirVoz = () => exigir(conexiones().voz, 'Falta conectar la voz: pon tus claves de ElevenLabs en Mi cuenta', 409);
function producirUno(id) {
  const item = itemEditable(id);
  const no = impedimentoProducir(item);
  exigir(!no, `${id} ${no}`, 409);
  exigirVoz();
  const nuevo = etapa(item) === 1;
  const t = encolar(`${nuevo ? 'Crear' : 'Regenerar'} ${id}`, 'rehacer.mjs', [id], [id]);
  if (!nuevo) {
    item.necesitaRender = true;
    guardarItem(quitarVistoBueno(item));
  }
  return { tarea: t.n };
}
function producirVarios() {
  const ids = leerCola().filter((i) => revision(i) === 'e1-revisado' && !trabajando(i.id)).map((i) => i.id);
  exigir(ids.length, 'No hay retos revisados en la etapa 1', 409);
  exigirVoz();
  return { tarea: encolar(ids.length === 1 ? `Crear ${ids[0]}` : `Crear ${ids.length} videos`, 'rehacer.mjs', ids, ids).n, ids };
}

function borrar(id) {
  const item = itemEditable(id);
  exigir(!publicadoEnAlguna(item), 'Ya está publicado: bórralo en la plataforma. Aquí se conserva para las métricas.', 409);
  exigir(!trabajando(id), 'Se está creando el video: espera a que termine', 409);
  fs.rmSync(archivo('publico', 'voz', id), { recursive: true, force: true });
  borrarPrueba(id);
  for (const f of [`puzzle-${id}.mp4`, `portada-${id}.png`]) fs.rmSync(archivo('out', f), { force: true });
  borrarPuzzle(id);
  borrarItem(id);
  return { borrado: id };
}

function guardarConfig(b) {
  const cfg = config();
  cfg.publicacion = reglas(cfg);
  if (b.horas !== undefined) {
    exigir(Array.isArray(b.horas) && b.horas.length >= 1 && b.horas.length <= 12 && b.horas.every(esHora), 'Horas no válidas: usa el formato 09:00, entre 1 y 12 al día');
    cfg.horas = [...new Set(b.horas)].sort();
  }
  for (const p of PLATAFORMAS) if (typeof b.plataformas?.[p] === 'boolean') cfg.plataformas[p].activa = b.plataformas[p];
  for (const k of ['definir', 'producir']) if (typeof b.automatico?.[k] === 'boolean') cfg.automatico = { ...cfg.automatico, [k]: b.automatico[k] };
  if (typeof b.requiereAprobacion === 'boolean') cfg.publicacion.requiereAprobacion = b.requiereAprobacion;
  if (typeof b.activa === 'boolean') cfg.publicacion.activa = b.activa;
  if (cfg.publicacion.activa) {
    const activas = PLATAFORMAS.filter((p) => cfg.plataformas[p].activa);
    const con = conexiones();
    exigir(activas.length, 'Para publicar hace falta al menos una plataforma activa', 409);
    const sin = activas.filter((p) => !con[p]);
    exigir(!sin.length, `Sin conectar: ${sin.join(', ')}. Conéctala o desactívala antes de activar la publicación.`, 409);
  }
  escribirConfig(cfg);
  return { ok: true };
}

function leerFiltros(b) {
  const tipo = b.tipo ? buscarTipo(b.tipo) : undefined;
  exigir(!b.tipo || tipo, 'Ese tipo de reto no existe');
  exigir(!b.jugadas || (Number.isInteger(b.jugadas) && b.jugadas >= 1 && b.jugadas <= 5), 'El número de jugadas va de 1 a 5');
  const [ratingMin, ratingMax] = [Number(b.ratingMin) || 0, Number(b.ratingMax) || 9999];
  exigir(Number.isInteger(ratingMin) && Number.isInteger(ratingMax) && ratingMin >= 0 && ratingMin < ratingMax, 'Rango de dificultad no válido');
  return { tipo, jugadas: b.jugadas || undefined, ratingMin, ratingMax };
}

// Pack: varios retos de tipos distintos. `huecos` = [{ fecha, hora, tipo }], tal como se vieron en pantalla (también el reparto al azar).
function crearPack(b) {
  exigir(Array.isArray(b.huecos) && b.huecos.length, 'Indica qué retos crear');
  const tipos = b.huecos.map((x) => x?.tipo);
  const activos = leerTipos().filter((t) => t.activo).map((t) => t.id);
  exigir(tipos.every((id) => activos.includes(id)), 'Alguno de esos tipos ya no existe o está desactivado. Recarga la página.', 409);
  exigir([1, 2].includes(b.etapa), 'Etapa no válida');
  return generar({ huecos: b.huecos, soloDefinir: b.etapa === 1 }, tipos);
}

function generar(b, tipos) { // `tipos`: solo en los packs, uno por hueco
  const { huecos } = b;
  exigir(Array.isArray(huecos) && huecos.length >= 1 && huecos.length <= 28, 'Se pueden definir de 1 a 28 retos de una vez');
  const enCurso = misTareas().filter((t) => viva(t) && t.args.includes('--huecos')).flatMap((t) => t.args[t.args.indexOf('--huecos') + 1].split(','));
  for (const h of huecos) {
    exigirHuecoLibre(h?.fecha, h?.hora);
    exigir(!enCurso.includes(`${h.fecha}_${h.hora}`), 'Ya se están definiendo retos para esos huecos: espera a que terminen', 409);
  }
  const lista = huecos.map((h) => `${h.fecha}_${h.hora}`);
  exigir(new Set(lista).size === lista.length, 'Hay huecos repetidos');
  const args = ['--huecos', lista.join(',')];
  const f = leerFiltros(b);
  const { eleccion, segundos } = leerEleccion(b, f.tipo?.id);
  if (f.tipo) args.push('--tipo', f.tipo.id);
  if (tipos) args.push('--tipos', tipos.join(','));
  if (f.jugadas) args.push('--jugadas', String(f.jugadas));
  if (segundos) args.push('--segundos', String(segundos));
  args.push('--eleccion', JSON.stringify(eleccion));
  args.push('--rating', `${f.ratingMin}-${f.ratingMax}`);
  exigir(fs.existsSync(BANCO), 'Falta el banco de puzzles: hay que ejecutar pnpm importar en el servidor', 409);
  const cuando = lista.length === 1 ? lista[0].replace('_', ' ') : `${tipos ? 'un pack de ' : ''}${lista.length} retos`;
  if (b.soloDefinir) return { tarea: encolar(`Definir ${cuando}`, 'generar.mjs', [...args, '--etapa', '1'], [], 'definir').n };
  exigirVoz();
  return { tarea: encolar(`Generar ${cuando}`, 'generar.mjs', args).n };
}

// Mueve todos los atrasados a los siguientes huecos libres. Solo aplica el plan que se confirmó en pantalla.
function reprogramar(b) {
  exigir(!publicandoAhora(), 'Se está publicando un video ahora mismo. Prueba en unos minutos.', 409);
  const plan = planReprogramar(leerCola(), config());
  exigir(plan.length, 'No hay videos atrasados', 409);
  exigir(igual(plan, b.plan), 'La cola cambió mientras tanto. Vuelve a abrir la ventana para ver las fechas nuevas.', 409);
  for (const { id, fecha, hora } of plan) guardarItem(Object.assign(leerItem(id), { fecha, hora, publicarEn: momento(fecha, hora).toISOString() }));
  return { movidos: plan.length };
}

// Un video desaprobado recupera su sitio si nadie lo ocupó mientras tanto.
function recuperar(item) {
  if (item.estado !== 'vetado') return;
  const otro = leerCola().find((i) => i.id !== item.id && i.estado !== 'vetado' && i.fecha === item.fecha && i.hora === item.hora);
  exigir(!otro, `Su hueco ya lo ocupa el video ${otro?.id}. Cámbiale la fecha primero.`, 409);
  recalcularEstado(item, config());
  delete item.nota;
}
function exigirVideoListo(item) {
  exigir(!item.necesitaRender, 'Tiene cambios sin aplicar: regenera el video antes', 409);
  exigir(fs.existsSync(archivo(item.video)), 'Falta el archivo de video: regenéralo', 409);
}
const ACCIONES = {
  // da por revisada la etapa en la que está
  revisar(item) {
    exigir(!trabajando(item.id), 'Se está creando el video: espera a que termine', 409);
    if (etapa(item) === 2) exigirVideoListo(item);
    recuperar(item);
    exigir(item.estado === 'pendiente', 'Este video ya se publicó', 409);
    Object.assign(item, { revisado: true, aprobado: false });
  },
  'sin-revisar'(item) {
    exigir(item.estado === 'pendiente', 'Este video ya no está pendiente', 409);
    exigir(!trabajando(item.id), 'Se está creando el video: espera a que termine', 409);
    quitarVistoBueno(item);
  },
  aprobar(item) {
    exigir(etapa(item) === 2, 'Está en la etapa 1: primero hay que crear el video', 409);
    exigir(!trabajando(item.id), 'Se está creando el video: espera a que termine', 409);
    exigirVideoListo(item);
    recuperar(item);
    exigir(item.estado === 'pendiente', 'Este video ya se publicó', 409);
    Object.assign(item, { revisado: true, aprobado: true });
  },
  // de vuelta a la mesa de trabajo: el video actual deja de contar
  'etapa-1'(item) {
    exigirRetoEditable(item);
    exigir(etapa(item) === 2, 'Ya está en la etapa 1', 409);
    recuperar(item);
    Object.assign(quitarVistoBueno(item), { etapa: 1, necesitaRender: false });
  },
  desaprobar(item, b) {
    exigir(!publicadoEnAlguna(item), 'Ya está publicado en alguna plataforma', 409);
    exigir(!trabajando(item.id), 'Se está creando el video: espera a que termine', 409);
    Object.assign(quitarVistoBueno(item), { estado: 'vetado', nota: texto(b.nota ?? '', 'Nota', 500, { vacio: true }) });
  },
  mover(item, b) {
    exigir(!publicadoEnAlguna(item), 'Ya está publicado', 409);
    exigirHuecoLibre(b.fecha, b.hora, item.id);
    Object.assign(item, { fecha: b.fecha, hora: b.hora, publicarEn: momento(b.fecha, b.hora).toISOString() });
  },
  reintentar(item) {
    const fallidas = Object.values(item.plataformas).filter((p) => p.estado !== 'ok');
    exigir(fallidas.length, 'No hay nada que reintentar', 409);
    for (const p of fallidas) { delete p.enCurso; Object.assign(p, { estado: 'pendiente', intentos: 0 }); }
    recalcularEstado(item, config());
  },
};

// Cuántos puzzles del banco encajan en un tipo, por número de jugadas. El índice se lee una vez y se guarda en memoria.
let indice = null;
async function leerIndice() {
  const f = BANCO;
  exigir(fs.existsSync(f), 'Falta el banco de puzzles: hay que ejecutar pnpm importar en el servidor', 409);
  const v = fs.statSync(f).mtimeMs;
  if (indice?.v !== v) {
    const filas = [];
    for await (const l of readline.createInterface({ input: fs.createReadStream(f) })) if (l) { const { n, temas } = JSON.parse(l); filas.push({ n, temas }); }
    indice = { v, filas };
  }
  return indice.filas;
}
async function contar(b) {
  const t = revisarTipo({ ...b, nombre: 'recuento', activo: true, peso: 1 }, {}, []);
  const n = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const x of await leerIndice()) if (x.n in n && encaja(t, x)) n[x.n]++;
  return { porJugadas: n, total: Object.keys(t.mezcla).reduce((s, k) => s + n[k], 0) };
}

// ───────────────────────── cuenta y administración ─────────────────────────
const GRUPOS_CUENTA = {
  voz: ['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'],
  youtube: ['YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN'],
  meta: ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ID', 'META_PAGE_TOKEN', 'IG_USER_ID'],
  alojamiento: ['ALOJAMIENTO_GITHUB_REPO', 'ALOJAMIENTO_GITHUB_TOKEN'],
};
const OBTENIDAS = ['YT_REFRESH_TOKEN', 'META_PAGE_ID', 'META_PAGE_TOKEN', 'IG_USER_ID']; // las consigue el panel, no se escriben
// Sin conexión, esa red deja de estar activa: si no, cada intento de publicar fallaría.
const apagarSinConexion = () => escribir(() => {
  const cfg = config();
  const con = conexiones();
  for (const p of PLATAFORMAS) if (!con[p]) cfg.plataformas[p].activa = false;
  if (!PLATAFORMAS.some((p) => cfg.plataformas[p].activa)) cfg.publicacion = { ...reglas(cfg), activa: false };
  escribirConfig(cfg);
});
async function apiCuenta(metodo, partes, b, yo, token) {
  const [que] = partes;
  // solo dice qué claves hay: los valores no vuelven a salir del servidor
  if (metodo === 'GET' && !que) return leer(() => ({ claves: [...clavesPuestas()], conexiones: conexiones(), redirect: `${URL_PUBLICA}/oauth/youtube` }));
  if (metodo === 'POST' && que === 'clave') {
    await cuentas.comprobarEntrada(yo.correo, b.actual);
    await cuentas.cambiarClave(yo.id, b.nueva, token);
    return { ok: true };
  }
  if (metodo === 'POST' && que === 'meta') {
    const r = await conectarMeta(b);
    await apagarSinConexion();
    return r;
  }
  if (Object.hasOwn(GRUPOS_CUENTA, que ?? '')) {
    if (metodo === 'PUT') {
      const v = {};
      for (const k of GRUPOS_CUENTA[que]) if (!OBTENIDAS.includes(k) && typeof b[k] === 'string' && b[k].trim()) v[k] = b[k].trim();
      exigir(Object.keys(v).length, 'No has escrito ninguna clave');
      // otra app de Google: el permiso anterior ya no vale
      if (v.YT_CLIENT_ID || v.YT_CLIENT_SECRET) v.YT_REFRESH_TOKEN = null;
      await guardarCredenciales(v);
      await apagarSinConexion();
      return { ok: true };
    }
    if (metodo === 'DELETE') {
      await guardarCredenciales(Object.fromEntries(GRUPOS_CUENTA[que].map((k) => [k, null])));
      await apagarSinConexion();
      return { ok: true };
    }
  }
  throw new ErrorHttp(404, 'No existe');
}
const esUuid = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s ?? '');
async function apiAdmin(metodo, [que, id], b, yo) {
  exigir(yo.admin, 'Solo para administradores', 403);
  if (id) exigir(esUuid(id), 'No existe', 404);
  if (metodo === 'GET' && !que) return { usuarios: await cuentas.listarUsuarios(), invitaciones: await cuentas.listarInvitaciones() };
  if (que === 'invitaciones') {
    if (metodo === 'POST' && !id) return cuentas.invitar(texto(b.nota ?? '', 'Nota', 100, { vacio: true }));
    if (metodo === 'DELETE' && id) { await cuentas.borrarInvitacion(id); return { ok: true }; }
  }
  if (que === 'usuarios' && metodo === 'PATCH' && id) {
    exigir(typeof b.activo === 'boolean', 'Activo no válido');
    exigir(id !== yo.id, 'No puedes desactivar tu propia cuenta');
    await cuentas.activarUsuario(id, b.activo);
    if (!b.activo) for (const t of tareas) if (t.uid === id && t.estado === 'espera') Object.assign(t, { estado: 'error', hasta: Date.now(), log: ['Cuenta desactivada'] });
    return { ok: true };
  }
  throw new ErrorHttp(404, 'No existe');
}

// Frena a quien prueba contraseñas o códigos: por origen y, además, por correo.
const intentos = new Map();
function frenar(clave, max) {
  const ahora = Date.now();
  if (intentos.size > 10_000) for (const [k, x] of intentos) if (x.hasta < ahora) intentos.delete(k);
  const x = intentos.get(clave);
  const v = x && x.hasta > ahora ? x : { n: 0, hasta: ahora + 15 * 60_000 };
  exigir(v.n < max, 'Demasiados intentos. Espera 15 minutos.', 429);
  v.n++;
  intentos.set(clave, v);
}
// Detrás del túnel, la dirección real la pone Cloudflare. Solo se cree si la petición viene de este mismo equipo.
const origen = (req) => {
  const ip = req.socket.remoteAddress ?? '';
  return (/^(::1|(::ffff:)?127\.)/.test(ip) && req.headers['cf-connecting-ip']) || ip;
};
const GALLETA = SEGURO ? '__Host-sesion' : 'sesion';
const tokenDe = (req) => (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${GALLETA}=`))?.slice(GALLETA.length + 1);
const ponerGalleta = (res, valor, segundos) => res.setHeader('Set-Cookie', `${GALLETA}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${segundos}${SEGURO ? '; Secure' : ''}`);
async function entrar(res, u) {
  const s = await cuentas.abrirSesion(u.id);
  ponerGalleta(res, s.token, s.segundos);
  return { nombre: u.nombre };
}
// Lo único que se puede pedir sin haber entrado.
async function apiPublica(req, res, ruta, b) {
  if (req.method !== 'POST') return undefined;
  if (ruta === 'entrar') {
    frenar(`ip ${origen(req)}`, 30);
    const k = `correo ${origen(req)} ${String(b.correo).trim().toLowerCase().slice(0, 200)}`;
    frenar(k, 8);
    const u = await cuentas.comprobarEntrada(b.correo, b.clave);
    intentos.delete(k);
    return entrar(res, u);
  }
  if (ruta === 'registrar') {
    frenar(`ip ${origen(req)}`, 30);
    return entrar(res, await cuentas.registrar(b));
  }
  if (ruta === 'salir') {
    const t = tokenDe(req);
    if (t) await cuentas.cerrarSesion(t);
    ponerGalleta(res, '', 0);
    return { ok: true };
  }
  return undefined;
}

// Vuelta de Google. `state` liga la autorización con el usuario que la empezó.
const permisos = new Map();
async function oauthYouTube(req, res, yo, iniciar) {
  const ir = (a) => { res.writeHead(302, { Location: a, 'Cache-Control': 'no-store' }); res.end(); };
  const volver = (r) => ir(`/#/cuenta/${encodeURIComponent(r)}`);
  const redirect = `${URL_PUBLICA}/oauth/youtube`;
  try {
    if (iniciar) {
      for (const [k, v] of permisos) if (v.hasta < Date.now()) permisos.delete(k);
      const state = crypto.randomBytes(24).toString('base64url');
      const url = await urlYouTube(redirect, state);
      permisos.set(state, { uid: yo.id, hasta: Date.now() + 10 * 60_000 });
      return ir(url);
    }
    const q = new URL(req.url, URL_PUBLICA).searchParams;
    const p = permisos.get(q.get('state'));
    permisos.delete(q.get('state'));
    exigir(p?.uid === yo.id && p.hasta > Date.now(), 'La autorización caducó: vuelve a empezar');
    exigir(q.get('code'), 'No diste permiso en Google');
    await terminarYouTube(q.get('code'), redirect);
    volver('youtube-conectado');
  } catch (e) { volver(`Error: ${e.message}`); }
}

// Las que hacen algo lento a medias abren ellas mismas sus lecturas y escrituras.
const LENTAS = {
  crear: (m, [r, id]) => m === 'POST' && r === 'videos' && !id,
  reescribir: (m, [r, id, a]) => m === 'POST' && r === 'videos' && a === 'reescribir',
  editar: (m, [r, id, a]) => m === 'PATCH' && r === 'videos' && id && !a,
  contar: (m, [r, id]) => m === 'POST' && r === 'tipos' && id === 'contar',
};
function api(metodo, partes, cuerpo) {
  if (partes[0] === 'videos' && partes[1]) exigir(esId(partes[1]), 'Id no válido');
  if (metodo === 'POST' && partes[0] === 'posiciones') return verPosiciones(cuerpo);
  if (LENTAS.crear(metodo, partes)) return crear(cuerpo);
  if (LENTAS.reescribir(metodo, partes)) return reescribir(partes[1], cuerpo);
  if (LENTAS.editar(metodo, partes)) return editar(partes[1], cuerpo);
  if (LENTAS.contar(metodo, partes)) return contar(cuerpo);
  return (metodo === 'GET' ? leer : escribir)(() => apiDatos(metodo, partes, cuerpo));
}
function apiDatos(metodo, partes, cuerpo) {
  const [recurso, id, accion] = partes;
  if (metodo === 'GET' && recurso === 'estado') return estado();
  if (recurso === 'videos' && id) {
    if (metodo === 'GET' && !accion) return detalle(id);
    if (metodo === 'DELETE' && !accion) return borrar(id);
    if (metodo === 'POST' && accion === 'producir') return producirUno(id);
    if (metodo === 'POST' && accion === 'probar-portada') return probarPortada(id, cuerpo);
    if (metodo === 'POST' && Object.hasOwn(ACCIONES, accion)) {
      const item = itemEditable(id);
      ACCIONES[accion](item, cuerpo);
      guardarItem(item);
      return { revision: revision(item) };
    }
  }
  if (metodo === 'POST' && recurso === 'producir') return producirVarios();
  if (metodo === 'POST' && recurso === 'generar') return generar(cuerpo);
  if (metodo === 'POST' && recurso === 'pack') return crearPack(cuerpo);
  if (metodo === 'POST' && recurso === 'reprogramar') return reprogramar(cuerpo);
  if (recurso === 'tipos') {
    if (metodo === 'GET') return tiposParaPanel();
    if (metodo === 'POST' && !id) return crearTipo(cuerpo);
    if (metodo === 'PATCH' && id) return editarTipo(id, cuerpo);
    if (metodo === 'DELETE' && id) return borrarTipo(id, usosPorTipo()[id]);
  }
  if (recurso === 'opciones') {
    if (metodo === 'GET') return opcionesParaPanel();
    if (metodo === 'POST' && id && !accion) return crearOpcion(id, cuerpo);
    if (metodo === 'PATCH' && accion) return editarOpcion(id, accion, cuerpo);
    if (metodo === 'DELETE' && accion) return borrarOpcion(id, accion);
  }
  if (metodo === 'POST' && recurso === 'metricas') {
    exigir(!misTareas().some((t) => viva(t) && t.script === 'metricas.mjs'), 'Las métricas ya se están actualizando', 409);
    return { tarea: encolar('Actualizar métricas', 'metricas.mjs', [], [], 'datos').n };
  }
  if (metodo === 'PUT' && recurso === 'config') return guardarConfig(cuerpo);
  throw new ErrorHttp(404, 'No existe');
}

// ───────────────────────── http ─────────────────────────
function enviarArchivo(req, res, ruta) {
  let st;
  try { st = fs.statSync(ruta); } catch { throw new ErrorHttp(404, 'No existe'); }
  exigir(st.isFile(), 'No existe', 404);
  const cab = { 'Content-Type': TIPOS[path.extname(ruta)] ?? 'application/octet-stream', 'Cache-Control': 'private, no-cache', 'Accept-Ranges': 'bytes' };
  let inicio = 0;
  let fin = st.size - 1;
  let codigo = 200;
  const m = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    if (m[1]) { inicio = +m[1]; if (m[2]) fin = Math.min(+m[2], fin); } else inicio = Math.max(0, st.size - +m[2]);
    if (inicio > fin) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    codigo = 206;
    cab['Content-Range'] = `bytes ${inicio}-${fin}/${st.size}`;
  }
  cab['Content-Length'] = st.size ? fin - inicio + 1 : 0;
  res.writeHead(codigo, cab);
  if (req.method === 'HEAD' || !st.size) return res.end();
  const s = fs.createReadStream(ruta, { start: inicio, end: fin });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  s.pipe(res);
}

async function leerCuerpo(req) {
  const trozos = [];
  let n = 0;
  for await (const t of req) {
    n += t.length;
    exigir(n <= 200_000, 'Demasiados datos', 413);
    trozos.push(t);
  }
  if (!n) return {};
  try {
    const v = JSON.parse(Buffer.concat(trozos).toString('utf8'));
    if (v && typeof v === 'object') return v;
  } catch {}
  throw new ErrorHttp(400, 'JSON no válido');
}

const servidor = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:");
  const json = (codigo, v) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
  try {
    const partes = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/').filter(Boolean);
    const token = tokenDe(req);
    const identificar = async () => {
      const yo = await cuentas.usuarioDeSesion(token);
      if (!yo) throw new ErrorHttp(401, 'Tienes que entrar');
      return yo;
    };

    if (partes[0] === 'api') {
      const r = partes.slice(1);
      // la cabecera propia impide que otra web abierta en el navegador dispare acciones
      if (req.method !== 'GET') exigir(req.headers['x-panel'] === '1', 'Petición no permitida', 403);
      const cuerpo = req.method === 'GET' ? {} : await leerCuerpo(req);
      const publica = await apiPublica(req, res, r.join('/'), cuerpo);
      if (publica) return json(200, publica);
      const yo = await identificar();
      if (r[0] === 'yo') return json(200, { correo: yo.correo, nombre: yo.nombre, admin: yo.admin });
      if (r[0] === 'admin') return json(200, await apiAdmin(req.method, r.slice(1), cuerpo, yo));
      return json(200, await conUsuario(yo.id, () => (r[0] === 'cuenta' ? apiCuenta(req.method, r.slice(1), cuerpo, yo, token) : api(req.method, r, cuerpo))));
    }
    exigir(['GET', 'HEAD'].includes(req.method), 'Método no permitido', 405);
    if (partes[0] === 'oauth' && partes[1] === 'youtube') {
      const yo = await identificar();
      return await conUsuario(yo.id, () => oauthYouTube(req, res, yo, partes[2] === 'iniciar'));
    }
    if (partes[0] === 'media') {
      const yo = await identificar();
      const m = partes[1]?.match(/^(prueba-)?(\d{3,6})\.(mp4|png)$/);
      exigir(m && partes.length === 2, 'No existe', 404);
      return conUsuario(yo.id, () => enviarArchivo(req, res, archivo('out', m[3] === 'mp4' ? `puzzle-${m[2]}.mp4` : `${m[1] ?? 'portada-'}${m[2]}.png`)));
    }
    const pedido = path.resolve(WEB, ...(partes.length ? partes : ['index.html']));
    exigir(pedido.startsWith(WEB + path.sep), 'No existe', 404);
    enviarArchivo(req, res, pedido);
  } catch (e) {
    const codigo = Number.isInteger(e.codigo) ? e.codigo : e instanceof URIError ? 400 : 500;
    if (codigo === 500) console.error(e);
    if (res.headersSent) return res.destroy();
    json(codigo, { error: codigo === 500 && (e.code || e.severity) ? 'Error interno del servidor. Prueba otra vez.' : e.message }); // sin detalles de la base de datos
  }
});
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${PUERTO} está ocupado: ¿ya tienes el panel abierto? (o usa PANEL_PUERTO=4601)` : e.message);
  process.exit(1);
});
servidor.listen(PUERTO, HOST, () => console.log(`Panel del canal en ${HOST}:${PUERTO} → ${URL_PUBLICA}`));
