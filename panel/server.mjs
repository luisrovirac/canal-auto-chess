// Panel del canal: definir retos (etapa 1), crear sus videos (etapa 2), revisarlos, editarlos y aprobarlos,
// gestionar las opciones (ganchos, mensajes, portadas…) y ver días cubiertos y métricas.
//   pnpm panel                → http://localhost:4600 (solo este equipo)
//   PANEL_HOST=0.0.0.0 PANEL_CLAVE=... pnpm panel   → accesible en la red local, con contraseña
// No publica nada: solo cambia la cola y la configuración. Quien publica es scripts/publicar.mjs.
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import readline from 'readline';
import { spawn } from 'child_process';
import { Chess } from 'chess.js';
import { ROOT, DATA, OUT, cargarEnv, config, leerJSON, escribirJSON, momento, conCandado } from '../scripts/lib/util.mjs';
import { leerCola, leerItem, guardarItem, archivoItem, reglas, revision, etapa, atrasado, impedimento, impedimentoProducir, quitarVistoBueno, cobertura, siguienteHueco, planReprogramar, recalcularEstado, publicadoEnAlguna } from '../scripts/lib/cola.mjs';
import { abrirBanco, archivoPuzzle, comprobar, definir, redefinir } from '../scripts/lib/definir.mjs';
import { analizarPuzzle, avisosPuzzle, matesDe } from '../scripts/lib/narrar.mjs';
import { abrirPlantillas, sugerencias } from '../scripts/lib/plantillas.mjs';
import { opcionesParaPanel, crearOpcion, editarOpcion, borrarOpcion, opcionesPortada, resolverEleccion } from '../scripts/lib/opciones.mjs';

import { leerTipos, buscarTipo, idTipo, encaja, revisarTipo, crearTipo, editarTipo, borrarTipo, usosPorTipo, tiposParaPanel } from '../scripts/lib/tipos.mjs';

const ENTORNO = { ...process.env }; // las tareas leen .env por su cuenta: así usan siempre los tokens más recientes
cargarEnv();
const PUERTO = +(process.env.PANEL_PUERTO || 4600);
const HOST = process.env.PANEL_HOST || '127.0.0.1';
const CLAVE = process.env.PANEL_CLAVE;
const LOCAL = ['127.0.0.1', 'localhost'].includes(HOST);
if (!LOCAL && !CLAVE) throw new Error('Para abrir el panel a la red define también PANEL_CLAVE en .env');

const WEB = path.join(import.meta.dirname, 'web');
const PLATAFORMAS = ['youtube', 'facebook', 'instagram'];
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

class ErrorHttp extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}
const exigir = (cond, mensaje, codigo = 400) => { if (!cond) throw new ErrorHttp(codigo, mensaje); };

// ───────────────────────── tareas ─────────────────────────
// Varios carriles, cada uno de uno en uno: definir retos (rápido) no espera a que acabe un render.
const tareas = [];
let numTarea = 0;
const viva = (t) => ['espera', 'marcha'].includes(t.estado);
const trabajando = (id) => tareas.some((t) => viva(t) && t.ids.includes(id));
function encolar(nombre, script, args, ids = [], carril = 'video') {
  const ocupado = ids.find(trabajando);
  exigir(!ocupado, `${ocupado} ya se está procesando`, 409);
  const t = { n: ++numTarea, nombre, script, args, ids, carril, estado: 'espera', log: [] };
  tareas.push(t);
  while (tareas.length > 20 && !viva(tareas[0])) tareas.shift();
  avanzar(carril);
  return t;
}
function avanzar(carril) {
  if (tareas.some((t) => t.carril === carril && t.estado === 'marcha')) return;
  const t = tareas.find((x) => x.carril === carril && x.estado === 'espera');
  if (!t) return;
  t.estado = 'marcha';
  t.desde = Date.now();
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', t.script), ...t.args], { cwd: ROOT, env: ENTORNO, windowsHide: true });
  const anotar = (d) => { t.log.push(...String(d).split(/\r?\n/).filter((l) => l.trim())); t.log = t.log.slice(-200); };
  p.stdout.on('data', anotar);
  p.stderr.on('data', anotar);
  let cerrada = false;
  const fin = (ok) => {
    if (cerrada) return;
    cerrada = true;
    t.estado = ok ? 'lista' : 'error';
    t.hasta = Date.now();
    avanzar(carril);
  };
  p.on('error', (e) => { anotar(e.message); fin(false); });
  p.on('close', (c) => fin(c === 0));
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

const candadoActivo = (nombre) => {
  const { pid } = leerJSON(path.join(DATA, `${nombre}.lock`), {});
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
};
function itemEditable(id) {
  exigir(esId(id), 'Id no válido');
  const item = leerItem(id);
  exigir(item, `No existe el video ${id}`, 404);
  exigir(!candadoActivo('publicar'), 'Se está publicando un video ahora mismo. Prueba en unos minutos.', 409);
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
  const env = { ...ENTORNO };
  const f = path.join(ROOT, '.env');
  for (const l of fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split(/\r?\n/) : []) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] ??= m[2].trim();
  }
  return {
    youtube: !!(env.YT_CLIENT_ID && env.YT_CLIENT_SECRET && env.YT_REFRESH_TOKEN),
    facebook: !!(env.META_PAGE_ID && env.META_PAGE_TOKEN),
    instagram: !!(env.META_PAGE_TOKEN && env.IG_USER_ID),
    voz: !!(env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOICE_ID),
  };
};
const version = (rel) => { try { return Math.round(fs.statSync(path.join(ROOT, rel)).mtimeMs); } catch { return 0; } };

function resumenItem(i, cfg, tipos = leerTipos()) {
  const p = leerJSON(archivoPuzzle(i.id), {});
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
    config: { publicacion: reglas(cfg), horas: cfg.horas, banco: cfg.banco, plataformas: Object.fromEntries(PLATAFORMAS.map((p) => [p, !!cfg.plataformas[p]?.activa])) },
    conexiones: conexiones(),
    metricas: leerJSON(path.join(DATA, 'metricas.json'), null),
    tareas: tareas.map(({ n, nombre, ids, estado, desde, hasta, log }) => ({ n, nombre, ids, estado, desde, hasta, log: log.slice(-40) })),
  };
}

function detalle(id) {
  exigir(esId(id), 'Id no válido');
  const item = leerItem(id);
  exigir(item, `No existe el video ${id}`, 404);
  const puzzle = leerJSON(archivoPuzzle(id), null);
  const r = { item: resumenItem(item, config()), puzzle, avisos: [], posiciones: [], sugerencias: null, portadas: opcionesPortada() };
  if (!puzzle) return r;
  try {
    const c = new Chess(puzzle.fen);
    r.posiciones = [{ fen: puzzle.fen }, ...puzzle.pasos.map((p) => { const m = c.move(p.jugada); return { fen: c.fen(), san: m.san, desde: m.from, hasta: m.to }; })];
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
const archivosPrueba = (id) => ['json', 'png'].map((x) => path.join(OUT, `prueba-${id}.${x}`));
function borrarPrueba(id) { for (const f of archivosPrueba(id)) fs.rmSync(f, { force: true }); }
// Portada de prueba con lo que hay en el formulario, aunque no esté guardado.
function probarPortada(id, b) {
  const item = itemEditable(id);
  const antes = leerJSON(archivoPuzzle(id));
  exigir(antes, `Falta puzzles/${id}.json`, 404);
  const puzzle = b.puzzle ? aplicarFormulario(antes, b.puzzle) : antes;
  const nombre = `Probar la portada de ${item.id}`;
  exigir(!tareas.some((t) => viva(t) && t.nombre === nombre), 'Ya se está creando una prueba de esta portada', 409);
  escribirJSON(archivosPrueba(id)[0], puzzle);
  return { tarea: encolar(nombre, 'muestras.mjs', ['--prueba', id], [], 'portada').n }; // sin ids: no bloquea la edición
}
// Guarda un reto cambiado: en la etapa 1 vuelve a "sin revisar"; en la 2, además, hay que regenerar el video.
function guardarReto(item, puzzle) {
  escribirJSON(archivoPuzzle(item.id), puzzle);
  if (!igual(leerJSON(archivosPrueba(item.id)[0], null), puzzle)) borrarPrueba(item.id);
  if (etapa(item) === 1) fs.rmSync(path.join(ROOT, item.portada), { force: true }); // la muestra ya no vale
  else item.necesitaRender = true;
}
function marcarEditado(item) {
  if (!['publicado', 'parcial', 'con-errores'].includes(item.estado)) quitarVistoBueno(item);
  delete item.directo; // editado a mano: ya no se produce solo
  item.editado = new Date().toISOString();
}

// Guarda el formulario: reto y/o textos de publicación.
async function editar(id, b) {
  let item = itemEditable(id);
  let puzzle = null;
  let comprobacion;
  let cambiaPosicion = false;
  if (b.puzzle) {
    const antes = leerJSON(archivoPuzzle(id));
    exigir(antes, `Falta puzzles/${id}.json`, 404);
    puzzle = aplicarFormulario(antes, b.puzzle);
    if (igual(puzzle, antes)) puzzle = null;
    else {
      exigirRetoEditable(item);
      const sol = puzzle.pasos.map((p) => p.jugada);
      cambiaPosicion = puzzle.fen !== antes.fen || !igual(sol, antes.pasos.map((p) => p.jugada));
      if (cambiaPosicion) comprobacion = await comprobarSolucion(puzzle.fen, sol, idTipo(puzzle));
      item = itemEditable(id); // la comprobación tarda: volver a mirar
      exigirRetoEditable(item);
    }
  }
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
}

// Lo que se elige a mano al definir; el resto sale al azar.
function leerEleccion(b, tipo) {
  if (tipo) resolverEleccion(tipo, b.eleccion ?? {}); // solo comprueba
  else exigir(!Object.keys(b.eleccion ?? {}).length, 'Para elegir los elementos, elige antes el tipo de reto');
  return { eleccion: b.eleccion ?? {}, segundos: b.segundos ? numero(b.segundos, 'Cuenta atrás', 3, 30) : undefined };
}
// Etapa 1 para un hueco: con un puzzle del banco o, si viene `fen`, con una posición propia.
async function crear(b) {
  exigirHuecoLibre(b.fecha, b.hora);
  const filtros = leerFiltros(b);
  const elegido = leerEleccion(b, filtros.tipo?.id);
  let propio;
  if (b.fen !== undefined) {
    exigir(filtros.tipo, 'Elige el tipo de reto');
    const fen = leerFen(b.fen);
    const solucion = leerSolucion(fen, b.solucion);
    exigir(solucion.length % 2, 'La última jugada tiene que ser del bando que empieza');
    exigir(filtros.tipo.id !== 'mate' || acabaEnMate(fen, solucion), 'La solución tiene que terminar en jaque mate');
    const rating = b.rating ? numero(b.rating, 'Dificultad', 0, 4000) : undefined;
    propio = { fen, solucion, n: Math.ceil(solucion.length / 2), temas: [], rating, tipo: filtros.tipo.id, comprobacion: await comprobarSolucion(fen, solucion, filtros.tipo.id) };
  }
  return conCandado('definir', 15, async () => {
    const p = propio ?? await abrirBanco(filtros)();
    exigir(p, 'No se encontró ningún puzzle con esos filtros. Prueba con otra dificultad u otro número de jugadas.', 409);
    exigirHuecoLibre(b.fecha, b.hora);
    return { id: definir(p, { fecha: b.fecha, hora: b.hora, ...elegido }).id };
  }, { esperar: 60 });
}

// Textos nuevos para el mismo reto o, con `otroPuzzle`, otra posición del banco (vuelve a la etapa 1).
async function reescribir(id, b) {
  exigirRetoEditable(itemEditable(id));
  const filtros = b.otroPuzzle ? leerFiltros(b) : null;
  return conCandado('definir', 15, async () => {
    let nuevo;
    if (filtros) {
      nuevo = await abrirBanco(filtros)();
      exigir(nuevo, 'No se encontró ningún puzzle con esos filtros', 409);
    }
    const item = itemEditable(id);
    exigirRetoEditable(item);
    const r = redefinir(leerJSON(archivoPuzzle(id)), nuevo);
    item.textos = r.textos;
    if (nuevo) Object.assign(item, { etapa: 1, necesitaRender: false, comprobacion: nuevo.comprobacion });
    guardarReto(item, r.puzzle);
    marcarEditado(item);
    guardarItem(item);
    return { ok: true };
  }, { esperar: 60 });
}

const exigirVoz = () => exigir(conexiones().voz, 'Faltan las claves de ElevenLabs en .env', 409);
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
  fs.rmSync(path.join(ROOT, 'public', 'voz', id), { recursive: true, force: true });
  borrarPrueba(id);
  for (const f of [path.join(OUT, `puzzle-${id}.mp4`), path.join(OUT, `portada-${id}.png`), path.join(ROOT, 'puzzles', `${id}.voz.json`), archivoPuzzle(id), archivoItem(id)]) {
    fs.rmSync(f, { force: true });
  }
  return { borrado: id };
}

function guardarConfig(b) {
  const f = path.join(ROOT, 'config', 'automatizacion.json');
  const cfg = leerJSON(f);
  cfg.publicacion = reglas(cfg);
  if (b.horas !== undefined) {
    exigir(Array.isArray(b.horas) && b.horas.length >= 1 && b.horas.length <= 12 && b.horas.every(esHora), 'Horas no válidas: usa el formato 09:00, entre 1 y 12 al día');
    cfg.horas = [...new Set(b.horas)].sort();
  }
  for (const p of PLATAFORMAS) if (typeof b.plataformas?.[p] === 'boolean') cfg.plataformas[p].activa = b.plataformas[p];
  if (typeof b.requiereAprobacion === 'boolean') cfg.publicacion.requiereAprobacion = b.requiereAprobacion;
  if (typeof b.activa === 'boolean') cfg.publicacion.activa = b.activa;
  if (cfg.publicacion.activa) {
    const activas = PLATAFORMAS.filter((p) => cfg.plataformas[p].activa);
    const con = conexiones();
    exigir(activas.length, 'Para publicar hace falta al menos una plataforma activa', 409);
    const sin = activas.filter((p) => !con[p]);
    exigir(!sin.length, `Sin conectar: ${sin.join(', ')}. Conéctala o desactívala antes de activar la publicación.`, 409);
  }
  escribirJSON(f, cfg);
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
  const enCurso = tareas.filter((t) => viva(t) && t.args.includes('--huecos')).flatMap((t) => t.args[t.args.indexOf('--huecos') + 1].split(','));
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
  exigir(fs.existsSync(path.join(DATA, 'banco.jsonl')), 'Falta el banco de puzzles: ejecuta pnpm importar', 409);
  const cuando = lista.length === 1 ? lista[0].replace('_', ' ') : `${tipos ? 'un pack de ' : ''}${lista.length} retos`;
  if (b.soloDefinir) return { tarea: encolar(`Definir ${cuando}`, 'generar.mjs', [...args, '--etapa', '1'], [], 'definir').n };
  exigirVoz();
  return { tarea: encolar(`Generar ${cuando}`, 'generar.mjs', args).n };
}

// Mueve todos los atrasados a los siguientes huecos libres. Solo aplica el plan que se confirmó en pantalla.
function reprogramar(b) {
  exigir(!candadoActivo('publicar'), 'Se está publicando un video ahora mismo. Prueba en unos minutos.', 409);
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
  exigir(fs.existsSync(path.join(ROOT, item.video)), 'Falta el archivo de video: regenéralo', 409);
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
    for (const p of fallidas) Object.assign(p, { estado: 'pendiente', intentos: 0 });
    recalcularEstado(item, config());
  },
};

// Cuántos puzzles del banco encajan en un tipo, por número de jugadas. El índice se lee una vez y se guarda en memoria.
let indice = null;
async function leerIndice() {
  const f = path.join(DATA, 'banco.jsonl');
  exigir(fs.existsSync(f), 'Falta el banco de puzzles: ejecuta pnpm importar', 409);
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

async function api(metodo, partes, cuerpo) {
  const [recurso, id, accion] = partes;
  if (metodo === 'GET' && recurso === 'estado') return estado();
  if (recurso === 'videos' && id) {
    if (metodo === 'GET' && !accion) return detalle(id);
    if (metodo === 'PATCH' && !accion) return editar(id, cuerpo);
    if (metodo === 'DELETE' && !accion) return borrar(id);
    if (metodo === 'POST' && accion === 'producir') return producirUno(id);
    if (metodo === 'POST' && accion === 'probar-portada') return probarPortada(id, cuerpo);
    if (metodo === 'POST' && accion === 'reescribir') return reescribir(id, cuerpo);
    if (metodo === 'POST' && Object.hasOwn(ACCIONES, accion)) {
      const item = itemEditable(id);
      ACCIONES[accion](item, cuerpo);
      guardarItem(item);
      return { revision: revision(item) };
    }
  }
  if (metodo === 'POST' && recurso === 'videos' && !id) return crear(cuerpo);
  if (metodo === 'POST' && recurso === 'producir') return producirVarios();
  if (metodo === 'POST' && recurso === 'generar') return generar(cuerpo);
  if (metodo === 'POST' && recurso === 'pack') return crearPack(cuerpo);
  if (metodo === 'POST' && recurso === 'reprogramar') return reprogramar(cuerpo);
  if (recurso === 'tipos') {
    if (metodo === 'GET') return tiposParaPanel();
    if (metodo === 'POST' && id === 'contar') return contar(cuerpo);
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
    exigir(!tareas.some((t) => viva(t) && t.script === 'metricas.mjs'), 'Las métricas ya se están actualizando', 409);
    return { tarea: encolar('Actualizar métricas', 'metricas.mjs', [], [], 'datos').n };
  }
  if (metodo === 'PUT' && recurso === 'config') return guardarConfig(cuerpo);
  throw new ErrorHttp(404, 'No existe');
}

// ───────────────────────── http ─────────────────────────
function enviarArchivo(req, res, archivo) {
  let st;
  try { st = fs.statSync(archivo); } catch { throw new ErrorHttp(404, 'No existe'); }
  exigir(st.isFile(), 'No existe', 404);
  const cab = { 'Content-Type': TIPOS[path.extname(archivo)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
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
  const s = fs.createReadStream(archivo, { start: inicio, end: fin });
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

const sha = (s) => crypto.createHash('sha256').update(s).digest();
function autorizado(req) {
  if (!CLAVE) return true;
  const [tipo, dato] = (req.headers.authorization ?? '').split(' ');
  if (tipo !== 'Basic' || !dato) return false;
  const s = Buffer.from(dato, 'base64').toString('utf8');
  return crypto.timingSafeEqual(sha(s.slice(s.indexOf(':') + 1)), sha(CLAVE));
}

const servidor = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:");
  const json = (codigo, v) => { res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
  try {
    // solo este equipo: rechaza dominios ajenos que apunten a 127.0.0.1
    if (LOCAL) exigir([`localhost:${PUERTO}`, `127.0.0.1:${PUERTO}`].includes(req.headers.host), 'Host no permitido', 403);
    if (!autorizado(req)) { res.setHeader('WWW-Authenticate', 'Basic realm="Panel"'); throw new ErrorHttp(401, 'Contraseña necesaria'); }
    const partes = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/').filter(Boolean);

    if (partes[0] === 'api') {
      // la cabecera propia impide que otra web abierta en el navegador dispare acciones
      if (req.method !== 'GET') exigir(req.headers['x-panel'] === '1', 'Petición no permitida', 403);
      return json(200, await api(req.method, partes.slice(1), req.method === 'GET' ? {} : await leerCuerpo(req)));
    }
    exigir(['GET', 'HEAD'].includes(req.method), 'Método no permitido', 405);
    if (partes[0] === 'media') {
      const m = partes[1]?.match(/^(prueba-)?(\d{3,6})\.(mp4|png)$/);
      exigir(m && partes.length === 2, 'No existe', 404);
      return enviarArchivo(req, res, path.join(OUT, m[3] === 'mp4' ? `puzzle-${m[2]}.mp4` : `${m[1] ?? 'portada-'}${m[2]}.png`));
    }
    const archivo = path.resolve(WEB, ...(partes.length ? partes : ['index.html']));
    exigir(archivo.startsWith(WEB + path.sep), 'No existe', 404);
    enviarArchivo(req, res, archivo);
  } catch (e) {
    if (!Number.isInteger(e.codigo) && !(e instanceof URIError)) console.error(e);
    if (res.headersSent) return res.destroy();
    json(Number.isInteger(e.codigo) ? e.codigo : e instanceof URIError ? 400 : 500, { error: e.message });
  }
});
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${PUERTO} está ocupado: ¿ya tienes el panel abierto? (o usa PANEL_PUERTO=4601)` : e.message);
  process.exit(1);
});
servidor.listen(PUERTO, HOST, () => console.log(`Panel del canal: http://${LOCAL ? 'localhost' : HOST}:${PUERTO}`));
