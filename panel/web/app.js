// Interfaz del panel. Sin dependencias: `h` crea nodos (el texto nunca se interpreta como HTML).
import { vistaMetricas } from './metricas.js';
import { vistaOpciones } from './opciones.js';
import { vistaTipos } from './tipos.js';
import { vistaDefinir } from './definir.js';
import { vistaPack } from './pack.js';
import { tablero, visorTablero } from './tablero.js';
import { elegirPortada, muestra } from './portadas.js';
import { pintarEntrada, vistaCuenta, vistaUsuarios } from './cuenta.js';

export const $ = (s) => document.querySelector(s);
export function h(tag, attrs, ...hijos) {
  const [nombre, ...clases] = tag.split('.');
  const el = document.createElement(nombre);
  if (clases.length) el.className = clases.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  return el;
}

const TRAZOS = {
  inicio: 'M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  videos: 'M4 5h16v14H4zM10 9l5 3-5 3z',
  definir: 'M12 5v14M5 12h14',
  tipos: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  opciones: 'M4 6h16M4 12h10M4 18h7M18 15v6M15 18h6',
  metricas: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  ajustes: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  cuenta: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  usuarios: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20a7 7 0 0114 0M16 4.5a3.5 3.5 0 010 6.5M18 14a7 7 0 014 6',
  tema: 'M12 3a9 9 0 109 9 7 7 0 01-9-9z',
};
function icono(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path');
  p.setAttribute('d', TRAZOS[n]);
  s.append(p);
  return s;
}

export const NOMBRE = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' };
const REV = {
  'e1-sin-revisar': ['Etapa 1 · sin revisar', '--aviso', '●'],
  'e1-revisado': ['Etapa 1 · revisado', '--info', '✓'],
  'e2-sin-revisar': ['Etapa 2 · sin revisar', '--aviso', '●'],
  'e2-revisado': ['Etapa 2 · revisado', '--info', '✓'],
  'e2-aprobado': ['Etapa 2 · aprobado', '--ok', '✓'],
  desaprobado: ['Desaprobado', '--error', '✕'],
  publicado: ['Publicado', '--info', '✓'],
  parcial: ['Publicado en parte', '--aviso', '●'],
  'con-errores': ['Con errores', '--error', '!'],
};
const color = (v) => `--t: var(${v})`;
const etiqueta = (t, c, ico) => h('span.tag', { style: color(c) }, ico && h('span', { 'aria-hidden': 'true' }, ico), t);
const etiquetaRev = (i) => etiqueta(...REV[i.revision]);
const sinRevisar = (i) => i.revision.endsWith('sin-revisar');

const aFecha = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(y, m - 1, d); };
export const dia = (f, largo) => aFecha(f).toLocaleDateString('es', largo ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// ───────────────────────── estado y api ─────────────────────────
export let E = null;
let yo = null; // quién ha entrado
let firma = '';
let sucio = false; // hay cambios sin guardar en el formulario
export const marcarSucio = (v) => { sucio = v; };
let sinConexion = false;
export const filtros = { videos: null, dias: '30', plataforma: 'todas', orden: 'vistas', asc: false };

export async function pedir(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`/api/${ruta}`, { method: metodo, headers: metodo === 'GET' ? {} : { 'X-Panel': '1', 'Content-Type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  } catch {
    throw new Error('El servidor no responde. Comprueba tu conexión.');
  }
  const d = await r.json().catch(() => ({ error: `El servidor no responde bien (error ${r.status}).` })); // p. ej. una página del túnel
  if (r.status === 401 && d.error === 'Tienes que entrar' && yo) location.reload(); // la sesión caducó o se cerró
  if (!r.ok) throw new Error(d.error);
  return d;
}
export function avisar(texto, c = '--ok') {
  const n = h('div', { style: color(c) }, texto);
  $('#avisos').append(n);
  setTimeout(() => n.remove(), c === '--error' ? 9000 : 4500);
}
// Ejecuta una acción, avisa del resultado y refresca. Devuelve undefined si falló.
export async function hacer(metodo, ruta, cuerpo, mensaje) {
  try {
    const d = await pedir(metodo, ruta, cuerpo);
    if (mensaje) avisar(mensaje);
    await refrescar(false);
    programar(); // si se lanzó una tarea, seguirla ya de cerca
    return d;
  } catch (e) {
    avisar(e.message, '--error');
  }
}

async function refrescar(pintarVista = true) {
  try {
    const d = await pedir('GET', 'estado');
    if (sinConexion) avisar('Conexión recuperada');
    sinConexion = false;
    const { ahora, tareas, ...resto } = d;
    const nueva = JSON.stringify(resto);
    const cambio = nueva !== firma;
    E = d;
    firma = nueva;
    pintarMenu();
    pintarLista();
    pintarTarea();
    const ocupado = sucio || $('#dialogo').open || $('#vista').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || [...document.querySelectorAll('video')].some((v) => !v.paused);
    const vacia = !$('#vista').firstChild; // primera carga
    if (pintarVista && cambio && !ocupado && (vacia || !['definir', 'pack', 'tipos', 'cuenta'].includes(ruta()[0]))) pintar(); // en esas se perdería lo que se está escribiendo
  } catch (e) {
    if (!sinConexion) avisar(e.message, '--error');
    sinConexion = true;
    if (!E) $('#vista').replaceChildren(h('div.vacio-msg', null, e.message));
  }
}
const enMarcha = () => E?.tareas.some((t) => ['espera', 'marcha'].includes(t.estado));
let reloj;
function programar() {
  clearTimeout(reloj);
  reloj = setTimeout(bucle, enMarcha() ? 2500 : 20_000);
}
async function bucle() {
  await refrescar();
  programar();
}

// ───────────────────────── menú, tareas y diálogos ─────────────────────────
const SECCIONES = [['', 'inicio', 'Resumen'], ['definir', 'definir', 'Definir reto'], ['videos', 'videos', 'Videos'], ['tipos', 'tipos', 'Tipos de reto'], ['opciones', 'opciones', 'Opciones'], ['metricas', 'metricas', 'Métricas'], ['ajustes', 'ajustes', 'Ajustes'], ['cuenta', 'cuenta', 'Mi cuenta'], ['usuarios', 'usuarios', 'Usuarios']];
const ruta = () => location.hash.replace(/^#\/?/, '').split('/');
function pintarMenu() {
  const [act] = ruta();
  const n = E.items.filter(sinRevisar).length;
  $('#menu').replaceChildren(
    h('div.marca', null, h('img', { src: '/icono.svg', alt: '' }), h('div', null, 'Panel del canal', h('small', null, 'Retos de ajedrez'))),
    ...SECCIONES.filter(([r]) => r !== 'usuarios' || yo.admin).map(([r, ico, t]) =>
      h('a', { href: `#/${r}`, title: t, 'aria-label': t, 'aria-current': r === (act === 'pack' ? 'videos' : act) ? 'page' : null }, icono(ico), h('span', null, t), r === 'videos' && n > 0 && h('span.tag.n', { style: color('--aviso'), title: `${n} sin revisar` }, n))),
    h('button.pie', {
      title: 'Cambiar tema', 'aria-label': 'Cambiar tema',
      onclick() {
        const t = document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
        document.documentElement.dataset.tema = t;
        localStorage.setItem('tema', t);
      },
    }, icono('tema'), h('span', null, 'Cambiar tema')),
  );
}

let tareaCerrada = 0;
let verLog = false;
function pintarTarea() {
  const caja = $('#tarea');
  const t = E.tareas.find((x) => x.estado === 'marcha') ?? E.tareas.at(-1);
  const vieja = t && t.hasta && new Date(E.ahora) - t.hasta > 60_000 && t.estado === 'lista';
  caja.hidden = !t || t.n <= tareaCerrada || vieja;
  if (caja.hidden) return;
  const cola = E.tareas.filter((x) => x.estado === 'espera').length;
  const viva = ['marcha', 'espera'].includes(t.estado);
  const min = t.desde ? Math.floor(((t.hasta ?? new Date(E.ahora)) - t.desde) / 60_000) : 0;
  const pre = verLog && h('pre', null, t.log.join('\n') || 'Empezando…');
  caja.replaceChildren(...[
    h('div.fila', null,
      viva ? h('span.giro') : etiqueta(t.estado === 'lista' ? 'Listo' : 'Error', t.estado === 'lista' ? '--ok' : '--error'),
      h('b', { style: 'font-weight:500' }, t.nombre),
      h('span.mini', null, [min ? `${min} min` : '', cola ? `${cola} en espera` : ''].filter(Boolean).join(' · ')),
      h('button.b.sep', { style: 'min-height:30px;padding:0 10px', onclick() { verLog = !verLog; pintarTarea(); } }, verLog ? 'Ocultar' : 'Detalle'),
      !viva && h('button.b', { style: 'min-height:30px;padding:0 10px', 'aria-label': 'Cerrar', onclick() { tareaCerrada = t.n; pintarTarea(); } }, '✕')),
    !verLog && t.log.length > 0 && h('div.mini', { style: 'margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, t.estado === 'error' ? t.log.find((l) => /^\w*Error: /.test(l)) ?? t.log.at(-1) : t.log.at(-1)),
    pre,
  ].filter(Boolean));
  if (pre) pre.scrollTop = pre.scrollHeight;
}

// Diálogo con formulario. `aceptar` devuelve false para dejarlo abierto.
export function dialogo(titulo, contenido, boton, aceptar, peligro) {
  const d = $('#dialogo');
  const ok = h(`button.b${peligro ? '.mal' : '.pri'}`, { type: 'submit' }, boton);
  d.replaceChildren(h('form.form', {
    async onsubmit(e) {
      e.preventDefault();
      ok.disabled = true;
      const r = await aceptar();
      ok.disabled = false;
      if (r !== false && r !== undefined) { d.close(); pintar(); }
    },
  }, h('h2', null, titulo), contenido, h('div.fila', null, h('button.b', { type: 'button', onclick: () => d.close() }, 'Cancelar'), ok)));
  d.showModal();
}
export const campo = (t, control, extra) => h('label.campo', null, h('span', null, t, extra), control);
export const opciones = (lista, valor) => lista.map(([v, t]) => h('option', { value: v, selected: v === valor }, t));

export function selectorHueco(fecha, hora, conTodos) {
  const f = h('input', { type: 'date', value: fecha, required: true });
  const horas = [...new Set([...E.config.horas, ...(hora ? [hora] : [])])].sort().map((x) => [x, x]);
  const s = h('select', null, opciones(conTodos ? [['', 'Desde el primer hueco libre del día'], ...horas] : horas, hora ?? ''));
  return { nodo: h('div.dos', null, campo('Fecha', f), campo('Hora', s)), valor: () => ({ fecha: f.value, hora: s.value }) };
}

// Los `n` primeros huecos libres desde una fecha y una hora ('' = desde el principio del día), con las horas configuradas.
export function huecosLibres({ fecha, hora = '' }, n) {
  const ocupados = new Set(E.items.filter((i) => i.revision !== 'desaprobado').map((i) => `${i.fecha} ${i.hora}`));
  const [y, m, d] = fecha.split('-').map(Number);
  const r = [];
  for (let k = 0; k < 400 && r.length < n; k++) {
    const t = new Date(y, m - 1, d + k);
    const f = [t.getFullYear(), String(t.getMonth() + 1).padStart(2, '0'), String(t.getDate()).padStart(2, '0')].join('-');
    for (const x of [...new Set([...E.config.horas, ...(k === 0 && hora ? [hora] : [])])].sort()) {
      const [H, M] = x.split(':');
      if (r.length < n && !(k === 0 && x < hora) && !ocupados.has(`${f} ${x}`) && new Date(t.getFullYear(), t.getMonth(), t.getDate(), +H, +M) > new Date()) r.push({ fecha: f, hora: x });
    }
  }
  return r;
}

// Tipo de reto y número de jugadas, que depende del tipo. '' = al azar.
export function selectorTipo(valor, { azar, alCambiar } = {}) {
  const tipo = h('select', { onchange() { ver(); alCambiar?.(tipo.value); } }, opciones([...(azar ? [['', 'Al azar, según la frecuencia de cada tipo']] : []), ...E.tipos.map((t) => [t.id, t.activo ? t.nombre : `${t.nombre} (desactivado)`])], valor));
  const jugadas = h('select');
  const ver = () => {
    const t = E.tipos.find((x) => x.id === tipo.value);
    jugadas.replaceChildren(...opciones([['', 'Según el reparto del tipo'], ...(t?.jugadas ?? []).map((n) => [String(n), t.id === 'mate' ? `Mate en ${n}` : `${n} ${n === 1 ? 'jugada' : 'jugadas'}`])], ''));
    jugadas.disabled = !t;
  };
  ver();
  return { tipo, jugadas, valor: () => ({ tipo: tipo.value || undefined, jugadas: +jugadas.value || undefined }) };
}
export function rangoDificultad() {
  const { ratingMin, ratingMax } = E.config.banco;
  const min = h('input', { type: 'number', min: ratingMin, max: ratingMax, step: 50, placeholder: ratingMin });
  const max = h('input', { type: 'number', min: ratingMin, max: ratingMax, step: 50, placeholder: ratingMax });
  return { nodo: h('div.dos', null, campo('Dificultad mínima', min), campo('Dificultad máxima', max)), valor: () => ({ ratingMin: +min.value || undefined, ratingMax: +max.value || undefined }) };
}
export const separarJugadas = (s) => s.replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,]+/).filter(Boolean);

function dialogoOtroPuzzle(i) {
  const t = selectorTipo(i.tipo);
  const rango = rangoDificultad();
  dialogo(`Cambiar el puzzle del ${i.id}`, [
    h('div.dos', null, campo('Tipo de reto', t.tipo), campo('Jugadas', t.jugadas)), rango.nodo,
    h('p.mini', null, `Pone otra posición de Lichess y escribe todos los textos de nuevo. Conserva la fecha y el número.${i.etapa === 2 ? ' El video actual deja de valer: vuelve a la etapa 1.' : ''}`),
  ], 'Cambiar', () => hacer('POST', `videos/${i.id}/reescribir`, { otroPuzzle: true, ...t.valor(), ...rango.valor() }, 'Puzzle cambiado'));
}

function dialogoMover(i) {
  const s = E.siguienteHueco ?? i;
  const usar = i.atrasado || new Date(i.publicarEn) < new Date() ? s : i;
  const hueco = selectorHueco(usar.fecha, usar.hora);
  dialogo(`Cambiar fecha del ${i.id}`, [hueco.nodo, h('p.mini', null, `Primer hueco libre: ${dia(s.fecha)} a las ${s.hora}.`)], 'Mover', () => hacer('POST', `videos/${i.id}/mover`, hueco.valor(), 'Fecha cambiada'));
}

function dialogoReprogramar() {
  const plan = E.reprogramar;
  dialogo('Reprogramar los atrasados', [
    h('p.sec', null, 'Pasan a los primeros huecos libres, del más antiguo al más reciente. Los demás videos no se mueven.'),
    h('div', { style: 'max-height:50vh;overflow:auto' }, plan.map((x) => {
      const i = E.items.find((y) => y.id === x.id);
      return h('div.fila', { style: 'padding:6px 0;justify-content:flex-start' }, h('b', { style: 'font-weight:500' }, x.id), h('span.sec', null, `${dia(i.fecha)}, ${i.hora} →`), h('span', null, `${dia(x.fecha)}, ${x.hora}`));
    })),
  ], 'Reprogramar', () => hacer('POST', 'reprogramar', { plan }, plural(plan.length, 'video reprogramado', 'videos reprogramados')));
}
// Los que pasaron su hora y no van a salir solos.
const avisoAtrasados = () => E.reprogramar?.length > 0 && h('div.aviso', { style: color('--aviso') },
  h('div', null, h('b', null, `${plural(E.reprogramar.length, 'video pasó', 'videos pasaron')} su hora sin publicarse: `), E.reprogramar.map((x) => x.id).join(', '), '.'),
  h('button.b', { onclick: dialogoReprogramar }, 'Reprogramar los atrasados'));

function dialogoBorrar(i) {
  dialogo(`Borrar el video ${i.id}`, h('p.sec', null, 'Se borran el video, la portada, la voz y sus textos. No se puede deshacer. Si solo quieres que no se publique, desapruébalo.'), 'Borrar', async () => {
    const r = await hacer('DELETE', `videos/${i.id}`, undefined, `Video ${i.id} borrado`);
    if (r) { sucio = false; location.hash = '#/videos'; }
    return r;
  }, true);
}

function dialogoDesaprobar(i) {
  const nota = h('textarea', { maxLength: 500, placeholder: 'Opcional: qué está mal' });
  dialogo(`Desaprobar el video ${i.id}`, [h('p.sec', null, 'No se publicará. Puedes corregirlo y darlo por revisado después, o crear otro en su hueco.'), campo('Nota', nota)], 'Desaprobar', async () => {
    const r = await hacer('POST', `videos/${i.id}/desaprobar`, { nota: nota.value }, `${i.id} desaprobado`);
    if (r) siguientePorRevisar(i);
    return r;
  }, true);
}

// ───────────────────────── resumen ─────────────────────────
function avisoPublicacion() {
  const { publicacion: p, plataformas } = E.config;
  const activas = Object.keys(plataformas).filter((x) => plataformas[x]);
  if (!p.activa) {
    return h('div.aviso', { style: color('--aviso') },
      h('div', null, h('b', null, 'Publicación en pausa. '), 'No sale nada, aunque llegue la hora de un video.'),
      h('button.b', {
        onclick: () => dialogo('Activar la publicación', [
          h('p.sec', null, `Los videos aprobados saldrán en público a su hora en: ${activas.map((x) => NOMBRE[x]).join(', ') || 'ninguna plataforma'}.`),
          !p.requiereAprobacion && h('p', { style: 'color:var(--aviso)' }, 'La aprobación está desactivada: también saldrán los que no hayas revisado.'),
        ], 'Activar', () => hacer('PUT', 'config', { activa: true }, 'Publicación activada')),
      }, 'Activar'));
  }
  return h('div.aviso', { style: color('--ok') },
    h('div', null, h('b', null, 'Publicación activa. '), activas.map((x) => NOMBRE[x]).join(', '), '. Los videos aprobados salen a su hora.'),
    h('button.b', { async onclick() { if (await hacer('PUT', 'config', { activa: false }, 'Publicación en pausa')) pintar(); } }, 'Pausar'));
}

function calendario() {
  const porHueco = new Map();
  for (const i of E.items) if (i.revision !== 'desaprobado') porHueco.set(`${i.fecha} ${i.hora}`, i);
  const ahora = new Date(E.ahora);
  return h('div.dias', null, E.cobertura.dias.slice(0, 14).map((d) => {
    const extra = E.items.filter((i) => i.fecha === d.fecha && i.revision !== 'desaprobado').map((i) => i.hora);
    const horas = [...new Set([...E.config.horas, ...extra])].sort();
    return h('div.dia', null, h('b', null, dia(d.fecha)), horas.map((hora) => {
      const i = porHueco.get(`${d.fecha} ${hora}`);
      if (i) return h('a.hueco.lleno', { href: `#/videos/${i.id}`, style: color(REV[i.revision][1]), title: `${i.id} · ${i.atrasado ? 'Fuera de hora' : REV[i.revision][0]}` }, h('i'), `${hora} · ${i.id}`);
      const [H, M] = hora.split(':');
      const t = aFecha(d.fecha);
      t.setHours(+H, +M);
      if (t <= ahora) return h('span.hueco.paso', null, hora);
      return h('button.hueco.vacio', { title: 'Crear un video para este hueco', onclick() { location.hash = `#/definir/${d.fecha}_${hora}`; } }, `${hora} · libre`);
    }));
  }));
}

const PASOS = ['e1-sin-revisar', 'e1-revisado', 'e2-sin-revisar', 'e2-revisado', 'e2-aprobado'];
// El pack y las dos etapas, siempre a la vista: qué hace cada uno y su botón.
function etapas() {
  const n = (rev) => E.items.filter((i) => i.revision === rev && !enTarea(i.id)).length;
  const listos = n('e1-revisado');
  const porRevisar = n('e1-sin-revisar');
  const ver = (k, t) => h('a.b', { href: '#/videos', onclick() { filtros.videos = k; if (ruta()[0] === 'videos') pintar(); } }, t);
  return h('div.etapas.tres', null,
    h('section.tarjeta', null, h('h2', null, 'Pack de videos'),
      h('p.sec', null, 'Crea varios de una vez, turnando los tipos de reto en el orden que quieras, y les asigna fecha y hora.'),
      h('div.fila', null, h('a.b.pri', { href: '#/pack' }, 'Crear un pack'))),
    h('section.tarjeta', null, h('h2', null, 'Etapa 1 · Definir el reto'),
      h('p.sec', null, 'Elige el tipo de reto, la posición, los textos y la portada. No crea el video ni gasta ElevenLabs.'),
      h('div.fila', null, h('a.b.pri', { href: '#/definir' }, 'Definir un reto'),
        porRevisar > 0 && ver('e1-sin-revisar', porRevisar === 1 ? 'Revisar el pendiente' : `Revisar los ${porRevisar} pendientes`))),
    h('section.tarjeta', null, h('h2', null, 'Etapa 2 · Crear el video'),
      h('p.sec', null, listos ? `${plural(listos, 'reto revisado espera', 'retos revisados esperan')} su video. Tarda unos minutos y gasta unos 600 caracteres de ElevenLabs por cada uno.`
        : 'Crea la voz, el video y la portada de los retos que ya diste por revisados en la etapa 1. Ahora no hay ninguno.'),
      h('div.fila', null, h('button.b.pri', { disabled: !listos, async onclick() { if (await hacer('POST', 'producir', {}, 'Creación en marcha')) pintar(); } }, listos > 1 ? `Crear los ${listos} videos` : 'Crear el video'),
        listos > 0 && ver('e1-revisado', 'Ver cuáles'),
        h('a.b', { href: '#/definir' }, 'Las dos etapas de una vez'))));
}
const proceso = () => h('div.proceso', null, PASOS.map((k) => h('a', { href: '#/videos', style: color(REV[k][1]), onclick() { filtros.videos = k; } },
  h('b', null, E.items.filter((i) => i.revision === k).length), h('span', null, REV[k][0]))));

function vistaResumen() {
  const { listos, conPendientes, dias } = E.cobertura;
  const porRevisar = E.items.filter(sinRevisar);
  const conError = E.items.filter((i) => i.revision === 'con-errores');
  const semana = dias.slice(0, 7);
  const vacios = semana.reduce((s, d) => s + Math.max(0, d.huecos - d.listos - d.pendientes), 0);
  const parcial = !listos.dias && listos.videos > 0;
  const cifra = (t, v, nota) => h('div.tarjeta.cifra', null, h('span.sec', null, t), h('b', null, v), h('span.mini', null, nota));
  return [
    h('div.cab', null, h('h1', null, 'Resumen')),
    avisoPublicacion(),
    etapas(),
    avisoAtrasados(),
    conError.length > 0 && h('div.aviso', { style: color('--error') }, h('div', null, h('b', null, `${plural(conError.length, 'video falló', 'videos fallaron')} al publicarse.`)), h('a.b', { href: `#/videos/${conError[0].id}` }, 'Ver el error')),
    h('div.resumen', null,
      h('div.tarjeta.heroe', null,
        h('span.sec', null, 'Días de publicación listos'),
        h('b', null, listos.dias),
        h('p.hasta', null, listos.hasta ? `hasta el ${dia(listos.hasta, true)}` : parcial ? 'ningún día completo todavía' : 'no hay videos listos'),
        h('p.mini', { style: 'margin-top:8px' }, `Días seguidos con sus ${E.config.horas.length} huecos cubiertos. `,
          conPendientes.dias > listos.dias ? `Si apruebas todo lo pendiente: ${plural(conPendientes.dias, 'día', 'días')}, hasta el ${dia(conPendientes.hasta, true)}.` : '')),
      h('div.cifras', null,
        cifra('Listos para salir', listos.videos, listos.proximo ? `próximo: ${dia(listos.proximo.fecha)}, ${listos.proximo.hora}` : 'ninguno programado'),
        cifra('Sin revisar', porRevisar.length, porRevisar.length ? 'esperan tu decisión' : 'todo al día'),
        cifra('Último programado', conPendientes.ultimo ? dia(conPendientes.ultimo.fecha).replace(/^\S+\s/, '') : '—', conPendientes.ultimo ? `a las ${conPendientes.ultimo.hora}` : 'sin videos futuros'),
        cifra('Huecos vacíos', vacios, 'en los próximos 7 días'))),
    h('section.tarjeta', null, h('h2', null, 'Proceso'), proceso()),
    h('section.tarjeta', null, h('h2', null, 'Próximos 14 días'), calendario()),
    porRevisar.length > 0 && h('section', { style: 'display:grid;gap:12px' }, h('h2', null, 'Sin revisar'), h('div.rejilla', null, porRevisar.slice(0, 5).map(ficha))),
  ];
}

// ───────────────────────── videos ─────────────────────────
const media = (i, ext) => `/media/${i.id}.${ext}?v=${ext === 'mp4' ? i.versionVideo : i.versionPortada}`;
const ficha = (i) => h('a.ficha', { href: `#/videos/${i.id}` },
  i.versionPortada ? h('img.port', { src: media(i, 'png'), alt: '', loading: 'lazy' }) : h('span.port.mini-t', null, i.fen && tablero(i.fen)),
  h('div', null,
    h('span.fila', null, etiquetaRev(i), i.necesitaRender && etiqueta('Sin regenerar', '--aviso'), i.atrasado && etiqueta('Fuera de hora', '--aviso')),
    h('span.t', null, i.etapa === 1 ? i.gancho : i.textos.titulo),
    h('span.mini', null, `${i.id} · ${dia(i.fecha)}, ${i.hora}`),
    h('span.mini', null, [i.reto, i.rating && `dificultad ${i.rating}`].filter(Boolean).join(' · '))));

const GRUPOS = [
  ...PASOS.map((k) => [k, REV[k][0], (i) => i.revision === k]),
  ['publicado', 'Publicados', (i) => ['publicado', 'parcial', 'con-errores'].includes(i.revision)],
  ['desaprobado', 'Desaprobados', (i) => i.revision === 'desaprobado'],
  ['todos', 'Todos', () => true],
];
// Los videos del grupo elegido, en el orden en que se muestran.
function listaDe(clave) {
  const lista = E.items.filter(GRUPOS.find(([k]) => k === clave)[2]);
  return ['publicado', 'todos', 'desaprobado'].includes(clave) ? lista.reverse() : lista;
}

// Columna junto a la ficha de un video: el mismo grupo elegido en Videos, para saltar de uno a otro sin volver atrás.
let firmaLista = '';
let idLista = null;
function pintarLista(forzar) {
  const caja = $('#lista');
  const [r, id] = ruta();
  caja.hidden = r !== 'videos' || !id;
  if (caja.hidden) { idLista = null; return; }
  filtros.videos ??= GRUPOS.find(([, , f]) => E.items.some((i) => i.id === id && f(i)))?.[0] ?? 'todos';
  const clave = filtros.videos;
  const lista = listaDe(clave);
  const cuentas = GRUPOS.map(([k, t, f]) => [k, `${t} (${E.items.filter(f).length})`]);
  const nueva = JSON.stringify([id, clave, cuentas, lista, lista.map((i) => enTarea(i.id))]);
  // sin cambios no se toca, para no perder el foco ni cerrar el desplegable
  if (!forzar && (nueva === firmaLista || caja.contains(document.activeElement) && document.activeElement.tagName === 'SELECT')) return;
  firmaLista = nueva;
  const foco = caja.contains(document.activeElement) ? document.activeElement.getAttribute('href') ?? 'select' : null;
  const previa = caja.querySelector('nav');
  const [x, y] = [previa?.scrollLeft ?? 0, previa?.scrollTop ?? 0];
  const nav = h('nav', { 'aria-label': 'Videos del grupo' }, lista.length ? lista.map((i) => h('a', { href: `#/videos/${i.id}`, 'aria-current': i.id === id ? 'page' : null },
    i.versionPortada ? h('img', { src: media(i, 'png'), alt: '', loading: 'lazy' }) : h('span.mini-t', null, i.fen && tablero(i.fen)),
    h('span.d', null,
      h('span.fila', null, h('b', null, i.id), enTarea(i.id) && h('span.giro', { title: 'En proceso' })),
      h('span.t', null, i.etapa === 1 ? i.gancho : i.textos.titulo),
      h('span.mini', null, `${dia(i.fecha)}, ${i.hora}`),
      ['todos', 'publicado'].includes(clave) && etiquetaRev(i), i.necesitaRender && etiqueta('Sin regenerar', '--aviso'), i.atrasado && etiqueta('Fuera de hora', '--aviso')))) : h('p.mini', null, 'No hay nada en esta lista.'));
  // cambiar de grupo solo repinta la columna: lo que se esté editando no se pierde
  const grupo = h('select', { 'aria-label': 'Qué videos mostrar', onchange() { filtros.videos = grupo.value; pintarLista(true); } }, opciones(cuentas, clave));
  caja.replaceChildren(grupo, nav);
  nav.scrollTo(x, y);
  if (foco) (foco === 'select' ? grupo : [...nav.children].find((a) => a.getAttribute('href') === foco))?.focus({ preventScroll: true });
  if (idLista !== id) nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  idLista = id;
}

function vistaVideos() {
  filtros.videos ??= E.items.find(sinRevisar)?.revision ?? 'todos';
  const clave = filtros.videos;
  const lista = listaDe(clave);
  return [
    h('div.cab', null, h('h1', null, 'Videos')),
    avisoAtrasados(),
    etapas(),
    h('div.pest', null, GRUPOS.map(([k, t, f]) => h('button', { 'aria-pressed': String(k === clave), onclick() { filtros.videos = k; pintar(); } }, `${t} ${E.items.filter(f).length}`))),
    lista.length ? h('div.rejilla', null, lista.map(ficha)) : h('div.tarjeta.vacio-msg', null, 'No hay nada en esta lista.'),
  ];
}
const enTarea = (id) => E.tareas.some((t) => t.ids.includes(id) && ['espera', 'marcha'].includes(t.estado));

// El siguiente que espera la misma decisión que el que se acaba de decidir.
function siguientePorRevisar(i) {
  sucio = false;
  const s = E.items.find((x) => x.revision === i.revision && x.id !== i.id && !x.necesitaRender);
  location.hash = s ? `#/videos/${s.id}` : '#/videos';
}

const SIGNOS = [['', 'Sin signo'], ['!!', '!! brillante'], ['!', '! buena'], ['!?', '!? interesante'], ['?!', '?! dudosa'], ['?', '? mala'], ['??', '?? error']];

async function vistaDetalle(id) {
  const { item: i, puzzle: p, avisos, posiciones, sugerencias: sug, portadas } = await pedir('GET', `videos/${id}`);
  const e1 = i.etapa === 1;
  const fijo = Object.values(i.plataformas).some((x) => x.estado === 'ok');
  const trabajando = enTarea(id);
  const decidible = ['pendiente', 'vetado'].includes(i.estado);
  const barra = h('div.guardar', { hidden: true });
  const alEditar = () => { sucio = true; barra.hidden = false; };

  // controles
  const area = (v, max, filas) => h('textarea', { value: v ?? '', maxLength: max, rows: filas ?? 2 });
  const linea = (v, max) => h('input', { value: v ?? '', maxLength: max });
  const num = (v, min, max, extra) => h('input', { type: 'number', min, max, step: 'any', value: v ?? '', ...extra });
  const contado = (t, control, max, lista) => {
    const n = h('span.cuenta', null, `${control.value.length}/${max}`);
    control.addEventListener('input', () => { n.textContent = `${control.value.length}/${max}`; });
    return campo(t, conOpciones(control, lista), n);
  };
  // un control con las opciones generales al lado, ya rellenas para este reto
  const conOpciones = (control, lista) => !lista?.length ? control : h('div.con-op', null, control,
    h('select', {
      'aria-label': 'Elegir de las opciones', title: 'Elegir de las opciones',
      oninput: (e) => e.stopPropagation(),
      onchange(e) {
        control.value = lista[+e.target.value];
        e.target.value = '';
        control.dispatchEvent(new Event('input', { bubbles: true }));
      },
    }, h('option', { value: '', selected: true }, 'Opciones'), lista.map((t, k) => h('option', { value: String(k) }, t))));

  const T = { titulo: linea(i.textos.titulo, 100), descripcion: area(i.textos.descripcion, 4900, 5), caption: area(i.textos.caption, 2200, 5), tags: linea(i.textos.tags.join(', '), 500) };
  const P = p && {
    clase: h('select', null, opciones(E.tipos.map((t) => [t.id, t.nombre]), i.tipo)), remate: linea(p.remate, 24),
    gancho: linea(p.gancho, 120), intro: area(p.intro, 300), cierre: area(p.cierre, 300), titulo: linea(p.titulo, 40), bando: linea(p.bando, 40),
    segundos: num(p.segundos, 3, 30, { step: 1 }),
    idioma: h('select', null, opciones([['es', 'Español'], ['en', 'Inglés']], p.idioma)),
    fen: linea(p.fen, 100),
    rating: num(p.origen?.rating, 0, 4000, { step: 1 }), temas: linea((p.origen?.temas ?? []).join(', '), 600),
    portada: linea(p.portada?.texto, 40),
    tipo: { variante: p.portada?.variante ?? 'caos', pieza: p.portada?.pieza ?? 'rey', color: p.portada?.color ?? 'blancas' },
    semilla: linea(p.portada?.semilla, 20),
    pistas: (p.pistas ?? []).map((x) => linea(x, 60)),
    pasos: [],
  };

  // listas que crecen: pistas y jugadas
  const cajaPistas = h('div.form');
  const pintarPistas = () => cajaPistas.replaceChildren(...P.pistas.map((x, k) => h('div.quitable', null, campo(`Pista ${k + 1}`, conOpciones(x, sug?.pistas[k])),
    h('button.b', { type: 'button', 'aria-label': `Quitar la pista ${k + 1}`, onclick() { P.pistas.splice(k, 1); pintarPistas(); alEditar(); } }, '✕'))),
  h('div', null, h('button.b', { type: 'button', disabled: P.pistas.length >= 6, onclick() { P.pistas.push(linea('', 60)); pintarPistas(); alEditar(); } }, 'Añadir pista')));
  const nuevoPaso = (x = {}, k = -1) => ({
    frases: sug?.pasos[k], // van con la jugada, aunque cambie de sitio
    jugada: h('input', { value: x.jugada ?? '', maxLength: 10, oninput: () => pronto(), 'aria-label': 'Jugada, en notación inglesa', placeholder: 'Qxf7#' }),
    texto: area(x.texto, 300),
    retraso: num(x.retraso, 0, 15, { placeholder: 'Auto', 'aria-label': 'Segundo en que se mueve la pieza' }),
    insignia: h('select', { 'aria-label': 'Signo de la jugada' }, opciones(SIGNOS, x.insignia ?? '')),
  });
  const cajaPasos = h('div');
  const quitadas = []; // [{ k, pasos }], para deshacer
  const cambiarPasos = () => { pintarPasos(); alEditar(); actualizarTablero(); };
  const quitar = (k, n) => { quitadas.push({ k, pasos: P.pasos.splice(k, n) }); cambiarPasos(); };
  const pintarPasos = () => cajaPasos.replaceChildren(...P.pasos.map((x, k) => h('div.paso-j', null, x.jugada, h('div', { style: 'display:grid;gap:8px' }, conOpciones(x.texto, x.frases), h('div.dos', null, campo('Signo', x.insignia), campo('Segundo', x.retraso)),
    P.pasos.length > 1 && h('div.fila', null,
      h('button.b', { type: 'button', 'aria-label': `Quitar la jugada ${k + 1}`, onclick: () => quitar(k, 1) }, '✕ Quitar'),
      k > 0 && k < P.pasos.length - 1 && h('button.b', { type: 'button', 'aria-label': `Quitar la jugada ${k + 1} y las siguientes`, onclick: () => quitar(k, P.pasos.length) }, 'Quitar esta y las siguientes'))))),
    h('div.fila', { style: 'padding-top:10px' },
      h('button.b', { type: 'button', disabled: P.pasos.length >= 9, onclick() { P.pasos.push(nuevoPaso()); cambiarPasos(); P.pasos.at(-1).jugada.focus(); } }, 'Añadir jugada'),
      h('button.b', { type: 'button', disabled: P.pasos.length <= 1, onclick: () => quitar(P.pasos.length - 1, 1) }, 'Quitar la última'),
      quitadas.length > 0 && h('button.b', { type: 'button', disabled: P.pasos.length + quitadas.at(-1).pasos.length > 9, onclick() { const q = quitadas.pop(); P.pasos.splice(q.k, 0, ...q.pasos); cambiarPasos(); } }, 'Deshacer quitar')));

  // el tablero sigue lo que hay en el formulario, sin guardar
  let pos = posiciones;
  let viendo = 0;
  let vez = 0;
  let espera;
  const estadoPos = h('p.mini', { 'aria-live': 'polite' });
  const pronto = () => { clearTimeout(espera); espera = setTimeout(actualizarTablero, 350); };
  async function actualizarTablero(mostrar) {
    clearTimeout(espera);
    const n = ++vez;
    let r;
    let fallo;
    try { r = await pedir('POST', 'posiciones', { fen: P.fen.value, jugadas: P.pasos.map((x) => x.jugada.value) }); } catch (e) { fallo = e.message; }
    if (n !== vez) return; // ya hay otra petición más nueva
    P.pasos.forEach((x, k) => x.jugada.setAttribute('aria-invalid', String(r?.error?.k === k)));
    P.fen.setAttribute('aria-invalid', String(!r));
    estadoPos.style.color = r && !r.error ? '' : 'var(--error)';
    if (!r) estadoPos.textContent = `${fallo} El tablero sigue mostrando la última posición válida.`;
    else {
      pos = r.posiciones;
      estadoPos.textContent = r.error ? `${r.error.mensaje} El tablero llega hasta la anterior.`
        : `Tablero actualizado: ${plural(pos.length - 1, 'jugada', 'jugadas')}${pos.at(-1).san?.endsWith('#') ? ', termina en mate' : ''}.${pos.length % 2 ? ' La última es del rival: quita o añade una.' : ''}`;
    }
    if (mostrar) viendo = 0;
    if (mostrar || viendoPestana === 'tablero') pestana('tablero');
    if (mostrar) caja.scrollIntoView({ block: 'nearest' });
  }
  if (P) {
    P.pasos = p.pasos.map(nuevoPaso);
    P.fen.addEventListener('input', pronto);
    pintarPistas();
    pintarPasos();
  }

  const lista = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const nulo = (c) => (c.value === '' ? null : +c.value);
  const recoger = () => ({
    textos: { titulo: T.titulo.value, descripcion: T.descripcion.value, caption: T.caption.value, tags: lista(T.tags.value) },
    puzzle: P && !fijo ? {
      tipo: P.clase.value, remate: P.remate.value, idioma: P.idioma.value, fen: P.fen.value, titulo: P.titulo.value, bando: P.bando.value, segundos: nulo(P.segundos),
      gancho: P.gancho.value, intro: P.intro.value, cierre: P.cierre.value, pistas: P.pistas.map((x) => x.value),
      pasos: P.pasos.map((x) => ({ jugada: x.jugada.value, texto: x.texto.value, retraso: nulo(x.retraso), insignia: x.insignia.value })),
      portada: { texto: P.portada.value, ...P.tipo, semilla: P.semilla.value },
      origen: { rating: nulo(P.rating), temas: lista(P.temas.value) },
    } : undefined,
  });
  async function guardar({ regenerar, revisar } = {}) {
    const r = await hacer('PATCH', `videos/${id}`, { ...recoger(), regenerar });
    if (!r) return;
    sucio = false;
    if (revisar) {
      if (await hacer('POST', `videos/${id}/revisar`, {}, `${id} guardado y revisado`)) return siguientePorRevisar(i);
    } else avisar(!r.cambia ? 'No había cambios' : r.cambiaVideo && regenerar ? 'Guardado. Regenerando el video…' : r.cambiaVideo ? 'Guardado. Falta regenerar el video' : 'Guardado');
    pintar();
  }
  barra.append(
    h('span', null, 'Hay cambios sin guardar'),
    h('button.b.sep', { onclick() { sucio = false; pintar(); } }, 'Descartar'),
    ...(e1 ? [h('button.b', { onclick: () => guardar() }, 'Guardar'), h('button.b.pri', { onclick: () => guardar({ revisar: true }) }, 'Guardar y dar por revisado')]
      : fijo ? [h('button.b.pri', { onclick: () => guardar() }, 'Guardar')]
        : [h('button.b', { onclick: () => guardar() }, 'Solo guardar'), h('button.b.pri', { onclick: () => guardar({ regenerar: true }) }, 'Guardar y regenerar')]));

  const limpio = () => !sucio || avisar('Guarda o descarta los cambios antes', '--aviso');
  const actuar = async (accion, mensaje, { seguir, cuerpo = {} } = {}) => {
    if (!limpio()) return;
    if (!(await hacer('POST', `videos/${id}/${accion}`, cuerpo, mensaje))) return;
    if (seguir) siguientePorRevisar(i);
    else pintar();
  };
  const revisarYCrear = async () => {
    if (!limpio()) return;
    if (i.revision !== 'e1-revisado' && !(await hacer('POST', `videos/${id}/revisar`, {}))) return;
    await actuar('producir', 'Creación en marcha');
  };

  // portada: la del video, la última prueba o, si no hay ninguna, la muestra de su tipo
  let prueba = i.versionPrueba;
  let probando = false;
  function vistaPortada() {
    const hay = !e1 && i.versionPortada;
    const [src, pie] = prueba ? [`/media/prueba-${id}.png?v=${prueba}`, e1 ? 'Prueba con los datos de este reto.' : 'Prueba: todavía no está en el video. Para aplicarla, guarda y regenera.']
      : hay ? [media(i, 'png'), ''] : P ? [muestra(portadas, P.tipo), 'Muestra de este tipo de portada, con otros textos.'] : [];
    return h('div.form', null, src ? h('img', { src, alt: 'Portada' }) : h('div.vacio-msg', null, 'No hay portada'), pie && h('p.mini', null, pie),
      P && !fijo && h('div.fila', null, h('button.b', { type: 'button', disabled: probando, onclick: probar }, probando && h('span.giro'), probando ? 'Creando la prueba…' : 'Probar la portada'),
        prueba > 0 && hay && h('button.b', { type: 'button', onclick() { prueba = 0; pestana('portada'); } }, 'Ver la actual')));
  }
  async function probar() {
    probando = true;
    pestana('portada');
    const r = await hacer('POST', `videos/${id}/probar-portada`, { puzzle: recoger().puzzle });
    let t;
    // el bucle general refresca las tareas; aquí solo se espera a que acabe
    while (r && caja.isConnected && (!(t = E.tareas.find((x) => x.n === r.tarea)) || ['espera', 'marcha'].includes(t.estado))) { await new Promise((ok) => setTimeout(ok, 700)); await refrescar(false); }
    probando = false;
    if (t?.estado === 'lista') prueba = Date.now();
    else if (t) avisar('No se pudo crear la prueba. Mira el detalle de la tarea.', '--error');
    if (caja.isConnected) pestana('portada');
  }

  const dialogoReescribir = () => dialogo('Reescribir los textos', h('p.sec', null, 'Escribe de nuevo todos los textos y elige otra portada con las opciones activas, para esta misma posición. Se pierden los que hayas cambiado a mano.'), 'Reescribir', () => hacer('POST', `videos/${id}/reescribir`, {}, 'Textos reescritos'));

  // visor
  const caja = h('div');
  const vistas = [
    !e1 && ['video', 'Video', () => i.versionVideo ? h('video', { src: media(i, 'mp4'), controls: true, playsInline: true, preload: 'metadata' }) : h('div.vacio-msg', null, 'El archivo del video ya no está en el disco.')],
    P && ['tablero', 'Tablero', () => pos.length ? visorTablero(pos, viendo, (k) => { viendo = k; }) : h('div.vacio-msg', null, 'La posición (FEN) no es válida.')],
    ['portada', 'Portada', vistaPortada],
  ].filter(Boolean);
  let viendoPestana;
  const pestana = (cual) => {
    viendoPestana = cual;
    caja.replaceChildren(vistas.find(([k]) => k === cual)[2]());
    for (const b of pest.children) b.setAttribute('aria-pressed', String(b.dataset.c === cual));
  };
  const pest = h('div.pest', null, vistas.map(([k, t]) => h('button', { type: 'button', 'data-c': k, onclick: () => pestana(k) }, t)));
  pestana(vistas[0][0]);

  const desaprobar = h('button.b.mal', { disabled: i.revision === 'desaprobado' || trabajando, onclick: () => limpio() && dialogoDesaprobar(i) }, 'Desaprobar');
  const deshacer = (i.revisado || i.aprobado) && i.estado === 'pendiente' && h('button.b', { disabled: trabajando, onclick: () => actuar('sin-revisar', 'Marcado como sin revisar') }, 'Volver a sin revisar');
  const noListo = trabajando || i.necesitaRender || !i.versionVideo;
  const decidir = decidible && (e1
    ? h('div.decidir', null, desaprobar,
      h('button.b', { disabled: trabajando || i.revision === 'e1-revisado', onclick: () => actuar('revisar', `${id} revisado`, { seguir: true }) }, i.revision === 'e1-revisado' ? 'Revisado ✓' : 'Dar por revisado'),
      deshacer)
    : h('div.decidir', null, desaprobar,
      h('button.b', { disabled: noListo || ['e2-revisado', 'e2-aprobado'].includes(i.revision), onclick: () => actuar('revisar', `${id} revisado`, { seguir: true }) }, i.revisado ? 'Revisado ✓' : 'Dar por revisado'),
      h('button.b.pri.todo', { disabled: noListo || i.revision === 'e2-aprobado', onclick: () => actuar('aprobar', `${id} aprobado`, { seguir: true }) }, i.revision === 'e2-aprobado' ? 'Aprobado ✓' : 'Aprobar para publicar'),
      deshacer));

  const pasoEtapa = (n, t, texto, ...botones) => h(`section.tarjeta${(e1 ? 1 : 2) === n ? '.actual' : ''}`, null, h('h2', null, `Etapa ${n} · ${t}`), h('p.sec', null, texto), !fijo && h('div.fila', null, botones));
  const lanzar = h('div.etapas', null,
    e1 ? pasoEtapa(1, 'Definir el reto', 'Está aquí. Cambia lo que quieras en el formulario o lánzala de nuevo:',
      h('button.b', { type: 'button', disabled: trabajando, onclick: () => limpio() && dialogoOtroPuzzle(i) }, 'Con otro puzzle'),
      h('button.b', { type: 'button', disabled: trabajando, onclick: () => limpio() && dialogoReescribir() }, 'Con otros textos'))
      : pasoEtapa(1, 'Definir el reto', fijo ? 'Hecha.' : 'Hecha. Si la lanzas de nuevo, el video actual deja de valer hasta que crees otro.',
        h('button.b', { type: 'button', disabled: trabajando, onclick: () => actuar('etapa-1', `${id} vuelve a la etapa 1`) }, 'Volver a la etapa 1')),
    e1 ? pasoEtapa(2, 'Crear el video', i.revision === 'e1-revisado' ? 'El reto está revisado: ya puedes crear su video.' : 'Al lanzarla, el reto queda como revisado. Tarda unos minutos y gasta unos 600 caracteres de ElevenLabs.',
      h('button.b.pri', { type: 'button', disabled: trabajando || !decidible, onclick: revisarYCrear }, i.revision === 'e1-revisado' ? 'Crear el video' : 'Dar por revisado y crear el video'))
      : pasoEtapa(2, 'Crear el video', fijo ? 'Hecha: el video ya está publicado.' : 'El video está creado. En ElevenLabs solo se pagan las frases nuevas.',
        h('button.b', { type: 'button', disabled: trabajando, onclick: () => actuar('producir', 'Regenerando…') }, 'Crear el video de nuevo')));

  const notas = [
    i.nota && h('div.aviso', { style: color('--error') }, h('div', null, h('b', null, 'Nota: '), i.nota)),
    trabajando && h('div.aviso', { style: color('--info') }, h('span.giro'), h('div', null, e1 ? 'Trabajando en este reto. No se puede editar hasta que termine.' : 'Regenerando. Lo que ves es la versión anterior.')),
    avisos.length > 0 && h('div.aviso', { style: color('--aviso') }, h('div', null, h('b', null, 'Revisa esto:'), h('ul', { style: 'margin:4px 0 0;padding-left:20px' }, avisos.map((a) => h('li', null, a))))),
    i.necesitaRender && !trabajando && h('div.aviso', { style: color('--aviso') }, h('div', null, h('b', null, 'El video no incluye los últimos cambios. '), 'Regenéralo para poder aprobarlo.'), h('button.b', { onclick: () => actuar('producir', 'Regenerando…') }, 'Regenerar')),
  ].filter(Boolean);

  const plats = Object.entries(i.plataformas);
  const seccion = (t, nota, ...hijos) => h('section.tarjeta', null, h('fieldset.form', { disabled: fijo || trabajando }, h('h2', null, t), nota && h('p.mini', null, nota), hijos));
  return [
    h('div.cab', null, h('a.b', { href: '#/videos' }, '← Videos'), h('h1', null, `${e1 ? 'Reto' : 'Video'} ${i.id}`),
      !fijo && h('button.b', { onclick: () => dialogoMover(i) }, `${dia(i.fecha)}, ${i.hora}`),
      !fijo && h('button.b.mal', { onclick: () => dialogoBorrar(i) }, 'Borrar')),
    h('div.fila', null, etiquetaRev(i), i.atrasado && etiqueta('Fuera de hora: cámbiale la fecha', '--aviso'),
      h('span.sec', null, [i.reto, i.bando, i.rating && `dificultad ${i.rating}`, i.segundos && `${i.segundos} s`].filter(Boolean).join(' · ')),
      p?.origen?.id && h('a', { href: `https://lichess.org/training/${encodeURIComponent(p.origen.id)}`, target: '_blank', rel: 'noreferrer' }, 'Comprobar en Lichess')),
    h('div.revisar', null,
      // los avisos y las etapas van al lado, no encima: así el video y sus botones caben en la pantalla
      notas.length > 0 && h('div.notas', null, notas),
      h('div.visor', null, pest, caja, decidir),
      h('div.form', { style: 'gap:20px', oninput: alEditar },
        decidible && lanzar,
        plats.length > 0 && h('section.tarjeta', null, h('h2', null, 'Publicación'), plats.map(([k, e]) => h('div.fila', { style: 'padding:6px 0' },
          h('b', { style: 'font-weight:500;min-width:80px' }, NOMBRE[k]), etiqueta(...(e.estado === 'ok' ? ['Publicado', '--ok', '✓'] : e.estado === 'fallido' ? ['Falló', '--error', '!'] : ['Pendiente', '--aviso', '●'])),
          e.url && /^https:/.test(e.url) && h('a', { href: e.url, target: '_blank', rel: 'noreferrer' }, 'Abrir'),
          e.error && e.estado !== 'ok' && h('span.mini', { style: 'flex-basis:100%;overflow-wrap:anywhere' }, e.error))),
        ['con-errores', 'parcial'].includes(i.estado) && h('button.b', { onclick: () => actuar('reintentar', 'Se reintentará en la próxima pasada') }, 'Reintentar lo que falló')),
        P && [
          !e1 && !fijo && h('div.fila', null,
            h('button.b', { type: 'button', disabled: trabajando, onclick: () => limpio() && dialogoOtroPuzzle(i) }, 'Cambiar el puzzle'),
            h('button.b', { type: 'button', disabled: trabajando, onclick: () => limpio() && dialogoReescribir() }, 'Reescribir los textos')),
          seccion('El reto', fijo ? 'Ya está publicado: solo se pueden cambiar los textos de la publicación.' : e1 ? 'Nada de esto cuesta dinero: la voz y el video se crean en la etapa 2.' : 'Si cambias algo del video hay que regenerarlo (varios minutos). En ElevenLabs solo se pagan las frases nuevas.',
            h('div.dos', null, campo('Mensaje', conOpciones(P.titulo, sug?.titulo)), campo('Quién juega', conOpciones(P.bando, sug?.bando))),
            h('div.dos', null, campo('Tipo de reto', P.clase), campo('Rótulo final', conOpciones(P.remate, sug?.remate))),
            h('div.dos', null, campo('Dificultad', P.rating), campo('Cuenta atrás (segundos)', P.segundos)),
            campo('Gancho', conOpciones(P.gancho, sug?.gancho)), campo('Intro', conOpciones(P.intro, sug?.intro)), campo('Cierre', conOpciones(P.cierre, sug?.cierre))),
          seccion('Portada', null,
            campo('Texto', conOpciones(P.portada, sug?.portada)),
            elegirPortada(portadas, P.tipo, () => { prueba = 0; alEditar(); pestana('portada'); }),
            campo('Disposición de las piezas del fondo', h('div.con-op', null, P.semilla, h('button.b', { type: 'button', onclick() { P.semilla.value = Math.random().toString(36).slice(2, 8); alEditar(); } }, 'Otra'))),
            h('p.mini', null, 'Vacía = la de siempre para este número. Con «Probar la portada» la ves con los textos de este reto, sin guardar nada.'),
            h('div', null, h('button.b', { type: 'button', onclick: probar }, 'Probar la portada'))),
          seccion('Pistas', 'Salen en pantalla durante la cuenta atrás.', cajaPistas),
          seccion('Posición y solución', 'Jugadas en notación inglesa: K rey, Q dama, R torre, B alfil, N caballo. "Segundo" es cuándo se mueve la pieza dentro de la frase; vacío, se calcula con la voz.',
            campo('Posición (FEN)', P.fen),
            h('div.fila', null, h('button.b', { type: 'button', onclick: () => actualizarTablero(true) }, 'Actualizar tablero')), estadoPos, cajaPasos,
            h('div.dos', null, campo('Temas, separados por comas', P.temas), campo('Idioma de la voz y los rótulos', P.idioma))),
        ],
        h('section.tarjeta.form', null, h('h2', null, 'Textos de la publicación'),
          h('p.mini', null, 'No salen en el video: al cambiarlos no hay que regenerarlo.'),
          contado('Título (YouTube)', T.titulo, 100, sug?.tituloYT),
          contado('Descripción (YouTube)', T.descripcion, 4900),
          contado('Texto de Instagram y Facebook', T.caption, 2200), campo('Etiquetas de YouTube, separadas por comas', T.tags)),
        barra)),
  ];
}

// ───────────────────────── ajustes ─────────────────────────
function vistaAjustes() {
  const c = E.config;
  const horas = h('input', { value: c.horas.join(', ') });
  const aprob = h('input', { type: 'checkbox', checked: c.publicacion.requiereAprobacion });
  const plats = Object.fromEntries(Object.keys(NOMBRE).map((p) => [p, h('input', { type: 'checkbox', checked: c.plataformas[p] })]));
  const auto = { definir: h('input', { type: 'checkbox', checked: c.automatico.definir }), producir: h('input', { type: 'checkbox', checked: c.automatico.producir }) };
  const m = E.metricas;
  return [
    h('div.cab', null, h('h1', null, 'Ajustes')),
    avisoPublicacion(),
    h('form.tarjeta.form', {
      oninput() { sucio = true; },
      async onsubmit(e) {
        e.preventDefault();
        const r = await hacer('PUT', 'config', {
          horas: horas.value.split(/[,\s]+/).filter(Boolean), requiereAprobacion: aprob.checked, automatico: { definir: auto.definir.checked, producir: auto.producir.checked },
          plataformas: Object.fromEntries(Object.entries(plats).map(([k, v]) => [k, v.checked])),
        }, 'Ajustes guardados');
        if (r) { sucio = false; pintar(); }
      },
    },
    h('h2', null, 'Publicación'),
    campo('Horas de publicación (una por video al día)', horas),
    h('label.check', null, aprob, 'Publicar solo lo que yo apruebe'),
    h('div', null, h('b', { style: 'font-weight:500' }, 'Plataformas'), Object.entries(plats).map(([p, x]) => h('label.check', null, x, h('span', { style: 'min-width:80px' }, NOMBRE[p]),
      E.conexiones[p] ? etiqueta('Conectada', '--ok', '✓') : etiqueta('Sin conectar', '--aviso', '●'),
      !E.conexiones[p] && h('a.mini', { href: '#/cuenta' }, 'Conectar')))),
    h('div', null, h('b', { style: 'font-weight:500' }, 'Automático'),
      h('label.check', null, auto.definir, 'Definir cada día los retos de mañana (etapa 1, sin gastar nada)'),
      h('label.check', null, auto.producir, 'Crear los videos de los retos que yo haya revisado (gasta voz de tu cuenta de ElevenLabs)')),
    h('div', null, h('button.b.pri', { type: 'submit' }, 'Guardar ajustes'))),
    h('section.tarjeta', null, h('h2', null, 'Otros servicios'),
      h('div.fila', { style: 'padding:4px 0' }, h('span', { style: 'min-width:140px' }, 'Voz (ElevenLabs)'), E.conexiones.voz ? etiqueta('Conectada', '--ok', '✓') : [etiqueta('Sin conectar', '--error', '!'), h('a.mini', { href: '#/cuenta' }, 'Conectar')]),
      h('div.fila', { style: 'padding:4px 0' }, h('span', { style: 'min-width:140px' }, 'Métricas'), h('span.sec', null, m?.actualizado ? `actualizadas el ${new Date(m.actualizado).toLocaleString('es')}` : 'todavía sin datos'))),
  ];
}

// ───────────────────────── rutas ─────────────────────────
let turno = 0;
export async function pintar() {
  const yo = ++turno;
  const [r, id] = ruta();
  let nodos;
  try {
    nodos = r === 'videos' ? (id ? await vistaDetalle(id) : vistaVideos()) : r === 'metricas' ? vistaMetricas() : r === 'ajustes' ? vistaAjustes() : r === 'opciones' ? await vistaOpciones(id) : r === 'tipos' ? await vistaTipos() : r === 'definir' ? await vistaDefinir(id) : r === 'pack' ? vistaPack() : r === 'cuenta' ? await vistaCuenta(id) : r === 'usuarios' ? await vistaUsuarios() : vistaResumen();
  } catch (e) {
    nodos = [h('div.tarjeta.vacio-msg', null, e.message, h('a.b', { href: '#/videos' }, 'Volver a Videos'))];
  }
  if (yo !== turno) return; // se navegó a otra parte mientras cargaba
  $('#tooltip').hidden = true;
  $('#vista').replaceChildren(h('div.ancho', null, nodos));
}

let anterior = location.hash;
addEventListener('hashchange', () => {
  if (!yo) return pintarEntrada();
  if (location.hash === anterior) return;
  if (sucio && !confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) {
    history.replaceState(null, '', anterior || '#/');
    return;
  }
  sucio = false;
  anterior = location.hash;
  pintarMenu();
  pintarLista(true);
  pintar();
  scrollTo(0, 0);
});
addEventListener('beforeunload', (e) => { if (sucio) e.preventDefault(); });
try {
  yo = await pedir('GET', 'yo');
  if (ruta()[0] === 'registro') location.hash = '#/';
  bucle();
} catch (e) {
  if (e.message === 'Tienes que entrar') pintarEntrada();
  else $('#vista').replaceChildren(h('div.vacio-msg', null, e.message));
}
