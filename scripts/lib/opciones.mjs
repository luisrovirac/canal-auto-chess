// Opciones de los videos: ganchos, mensajes, portadas, frases de la solución, textos de publicación…
// Los textos viven en config/opciones.json y se gestionan desde el panel (Opciones). Aquí solo está qué grupos hay
// y qué variables admite cada uno.
// `tipos` en una opción: solo vale para esos tipos de reto. `elegir` en un grupo: se puede escoger al definir un reto.
// Con {Variable} (inicial mayúscula) el valor sale con mayúscula.
import path from 'path';
import crypto from 'crypto';
import { ROOT, leerJSON, escribirJSON } from './util.mjs';
import { leerTipos } from './tipos.mjs';

const ARCHIVO = path.join(ROOT, 'config', 'opciones.json');

// Qué significa cada variable y el valor de muestra con el que se enseña en el panel.
export const VARIABLES = {
  n: ['jugadas de la solución', '2'],
  n_letras: ['jugadas de la solución, en letras', 'dos'],
  bando: ['quién juega', 'blancas'],
  rival: ['quién defiende', 'negras'],
  segundos: ['cuenta atrás', '10'],
  segundos_letras: ['cuenta atrás, en letras', 'diez'],
  jugada: ['la jugada, como se dice', 'dama por f7'],
  casilla: ['casilla de destino', 'f7'],
  la_pieza: ['la pieza, con artículo', 'la dama'],
  o: ['terminación según la pieza: obligad{o}', 'a'],
  patron: ['nombre del mate', 'mate del pasillo'],
  tactica: ['nombre de la táctica', 'ataque doble'],
  gancho: ['gancho del video', 'Casi nadie encuentra este mate.'],
  intro: ['intro del video', 'Mate en dos, juegan blancas. ¡Tienes diez segundos!'],
  pregunta: ['una de las preguntas', '¿Lo viste antes de la solución? 👇'],
  hashtags: ['uno de los grupos de hashtags', '#ajedrez #chess #puzzle'],
};

const RETO = ['n', 'n_letras', 'bando', 'rival', 'segundos', 'segundos_letras'];
const JUGADA = [...RETO, 'jugada', 'casilla', 'la_pieza', 'o'];
const def = { vars: RETO, max: 300, min: 1, agregar: true, editar: true, elegir: false };
const grupo = (seccion, clave, nombre, extra) => ({ ...def, seccion, clave, nombre, ...extra });
const jug = (clave, nombre, extra) => grupo('Solución (voz)', clave, nombre, { vars: JUGADA, ...extra });

export const GRUPOS = [
  grupo('Reto', 'gancho', 'Ganchos', { elegir: true, max: 120, ayuda: 'Primera frase. Sale palabra a palabra en grande.' }),
  grupo('Reto', 'mensaje', 'Mensajes', { elegir: true, max: 40, ayuda: 'Título del video y de la portada: MATE EN 2, MATE EN 3…' }),
  grupo('Reto', 'bando', 'Quién juega', { elegir: true, max: 40, ayuda: 'Texto pequeño bajo el mensaje.' }),
  grupo('Reto', 'intro', 'Intros', { elegir: true, ayuda: 'La voz explica el reto antes de la cuenta atrás.' }),
  grupo('Reto', 'cierre', 'Cierres', { elegir: true, ayuda: 'Despedida e invitación a seguir el canal.' }),
  grupo('Reto', 'remate', 'Rótulos finales', { max: 24, elegir: true, ayuda: 'Sale en grande con la última jugada: JAQUE MATE, ¡BRILLANTE!…' }),
  grupo('Portada', 'portada', 'Textos de portada', { elegir: true, max: 40, ayuda: 'Frase bajo el mensaje.' }),
  grupo('Portada', 'portada.estilo', 'Estilos de portada', { elegir: true, vars: [], agregar: false, editar: false, ayuda: 'En los retos nuevos se elige al azar entre los activos. Zoom, Tablero y Mitad enseñan la posición; los demás, una pieza protagonista.' }),
  grupo('Portada', 'portada.pieza', 'Piezas de portada', { elegir: true, vars: [], agregar: false, editar: false, ayuda: 'La protagonista de los estilos Caos, Ruta, Lluvia y Pieza grande. Se elige al azar entre las activas.' }),
  grupo('Portada', 'portada.color', 'Colores de portada', { elegir: true, vars: [], agregar: false, editar: false, ayuda: 'El color de la pieza protagonista. Las del fondo van del color contrario. Se elige al azar entre los activos.' }),
  grupo('Pistas', 'pista1', 'Primera pista', { elegir: true, max: 60 }),
  grupo('Pistas', 'pista2.jaque', 'Segunda pista: empieza con jaque', { max: 60 }),
  grupo('Pistas', 'pista2.captura', 'Segunda pista: empieza capturando', { max: 60 }),
  grupo('Pistas', 'pista2.tranquila', 'Segunda pista: empieza sin jaque', { max: 60 }),
  grupo('Pistas', 'pista3', 'Tercera pista', { max: 60, vars: [...RETO, 'la_pieza'] }),
  grupo('Pistas', 'pista3sac', 'Tercera pista: hay sacrificio', { max: 60 }),
  grupo('Pistas', 'pista3tactica', 'Tercera pista: táctica con nombre', { max: 60, min: 0, vars: [...RETO, 'tactica'], ayuda: 'En los retos que no son mate, cuando Lichess marca la táctica.' }),
  grupo('Pistas', 'pista4', 'Última pista', { elegir: true, max: 60 }),
  jug('arranque', 'Arranque', { vars: RETO, min: 0, ayuda: 'Frase corta antes de la primera jugada. Sale en 6 de cada 10 videos.' }),
  jug('pri.jaque', 'Primera jugada: jaque'),
  jug('pri.jaqueDoble', 'Primera jugada: jaque doble'),
  jug('pri.sacrificio', 'Primera jugada: sacrificio'),
  jug('pri.sacrificioDama', 'Primera jugada: sacrificio de dama'),
  jug('pri.captura', 'Primera jugada: captura'),
  jug('pri.tranquila', 'Primera jugada: sin jaque'),
  jug('def.reyHuye', 'Defensa: el rey huye'),
  jug('def.capturaForzada', 'Defensa: captura obligada'),
  jug('def.captura', 'Defensa: captura'),
  jug('def.tapa', 'Defensa: tapa el jaque'),
  jug('def.otra', 'Defensa: otra jugada'),
  jug('int.jaque', 'Jugada intermedia: jaque'),
  jug('int.jaqueDoble', 'Jugada intermedia: jaque doble'),
  jug('int.sacrificio', 'Jugada intermedia: sacrificio'),
  jug('int.sacrificioDama', 'Jugada intermedia: sacrificio de dama'),
  jug('int.captura', 'Jugada intermedia: captura'),
  jug('int.tranquila', 'Jugada intermedia: sin jaque'),
  jug('fin.jaque', 'Última jugada sin mate: jaque'),
  jug('fin.captura', 'Última jugada sin mate: captura'),
  jug('fin.tranquila', 'Última jugada sin mate: sin jaque ni captura'),
  jug('finTactica', 'Última jugada con táctica con nombre', { vars: [...JUGADA, 'tactica'], min: 0, ayuda: 'Cuando no es mate y Lichess marca la táctica.' }),
  jug('tactica', 'Nombres de las tácticas', { vars: [], min: 0, agregar: false, max: 60, ayuda: 'Lichess marca estas tácticas. Si apagas una, no se nombra.' }),
  jug('mate', 'Jaque mate'),
  jug('mateNombre', 'Jaque mate con nombre', { vars: [...JUGADA, 'patron'], min: 0, ayuda: 'Cuando el mate tiene nombre conocido.' }),
  jug('patron', 'Nombres de los mates', { vars: [], min: 0, agregar: false, max: 60, ayuda: 'Lichess marca estos mates. Si apagas uno, no se nombra.' }),
  grupo('Publicación', 'pub.titulo', 'Títulos de YouTube', { elegir: true, max: 100, vars: [...RETO, 'gancho'] }),
  grupo('Publicación', 'pub.descripcion', 'Descripciones de YouTube', { max: 4000, vars: [...RETO, 'gancho', 'intro', 'pregunta', 'hashtags'] }),
  grupo('Publicación', 'pub.caption', 'Textos de Instagram y Facebook', { max: 2000, vars: [...RETO, 'gancho', 'intro', 'pregunta', 'hashtags'] }),
  grupo('Publicación', 'pub.pregunta', 'Preguntas al público', { elegir: true, max: 300 }),
  grupo('Publicación', 'pub.hashtags', 'Hashtags', { elegir: true, max: 300, vars: ['n'] }),
  grupo('Publicación', 'pub.etiquetas', 'Etiquetas de YouTube', { max: 400, ayuda: 'Separadas por comas.' }),
];
// ¿Sirve esta opción para este tipo de reto?
export const vale = (o, tipo) => !o.tipos || o.tipos.includes(tipo);
export const grupoDe = (clave) => GRUPOS.find((g) => g.clave === clave);

export function leerOpciones() {
  const o = leerJSON(ARCHIVO);
  if (!o) throw new Error('Falta config/opciones.json');
  return o;
}
export const guardarOpciones = (o) => escribirJSON(ARCHIVO, o);
// Estilos con pieza protagonista a elegir (los demás enseñan la posición). Tiene que coincidir con src/Portada.tsx.
const CON_PIEZA = ['caos', 'ruta', 'lluvia', 'rey'];
export function opcionesPortada() {
  const o = leerOpciones();
  const lista = (clave) => o[clave].map(({ id, texto }) => ({ id, texto }));
  return { estilos: lista('portada.estilo'), piezas: lista('portada.pieza'), colores: lista('portada.color'), conPieza: CON_PIEZA };
}

export const mayuscula = (s) => String(s).replace(/\p{L}/u, (l) => l.toUpperCase());
export const rellenar = (texto, ctx) =>
  texto.replace(/\{(\p{L}\w*)\}/gu, (todo, v) => {
    const valor = ctx[v.toLowerCase()];
    return valor === undefined ? todo : v[0] === v[0].toUpperCase() ? mayuscula(valor) : String(valor);
  });
const MUESTRA = Object.fromEntries(Object.entries(VARIABLES).map(([k, [, v]]) => [k, v]));
export const ejemplo = (texto) => rellenar(texto, MUESTRA);

export function opcionesParaPanel() {
  const o = leerOpciones();
  return {
    tipos: leerTipos().map(({ id, nombre, activo }) => ({ id, nombre, activo })),
    portadas: opcionesPortada(),
    variables: Object.fromEntries(Object.entries(VARIABLES).map(([k, [d, v]]) => [k, { descripcion: d, muestra: v }])),
    grupos: GRUPOS.map((g) => ({ ...g, opciones: (o[g.clave] ?? []).map((x) => ({ ...x, ejemplo: ejemplo(x.texto) })) })),
  };
}

class ErrorOpcion extends Error { codigo = 400; }
const exigir = (c, m) => { if (!c) throw new ErrorOpcion(m); };

function revisarTexto(g, lista, texto, menos) {
  exigir(typeof texto === 'string' && texto.trim(), 'El texto no puede quedar vacío');
  const t = texto.replace(/\r\n/g, '\n').trim();
  exigir(t.length <= g.max, `Máximo ${g.max} caracteres (tiene ${t.length})`);
  const vars = [...t.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
  const mala = vars.find((v) => !g.vars.includes(v.toLowerCase()));
  exigir(mala === undefined, `{${mala}} no se puede usar aquí. ${g.vars.length ? `Disponibles: ${g.vars.map((v) => `{${v}}`).join(' ')}` : 'Este grupo no admite variables.'}`);
  exigir(!/[{}]/.test(t.replace(/\{[^{}]*\}/g, '')), 'Hay una llave { o } sin cerrar');
  if (g.clave.startsWith('pub.')) exigir(!/[<>]/.test(t), 'YouTube no admite los signos < y >');
  exigir(!lista.some((x) => x.id !== menos && x.texto === t), 'Esa opción ya existe');
  return t;
}

function abrir(clave) {
  const g = grupoDe(clave);
  exigir(g, 'No existe ese grupo de opciones');
  const todas = leerOpciones();
  return { g, todas, lista: (todas[clave] ??= []) };
}
const buscar = (lista, id) => {
  const x = lista.find((o) => o.id === id);
  exigir(x, 'Esa opción ya no existe');
  return x;
};
// Cada tipo de reto necesita al menos una opción activa en cada grupo obligatorio. Solo se queja de lo que rompe este cambio.
const sinOpciones = (g, lista) => leerTipos().filter((t) => lista.filter((x) => x.activa && vale(x, t.id)).length < g.min);
function exigirMinimo(g, lista, antes) {
  const yaFaltaban = sinOpciones(g, antes).map((t) => t.id);
  const t = sinOpciones(g, lista).find((x) => !yaFaltaban.includes(x.id));
  exigir(!t, `Tiene que quedar al menos una opción activa para el tipo «${t?.nombre}» en este grupo`);
}
// null = para todos los tipos
function revisarTipos(tipos) {
  if (tipos === null) return undefined;
  const ids = leerTipos().map((t) => t.id);
  exigir(Array.isArray(tipos) && tipos.length && tipos.every((t) => ids.includes(t)), 'Elige al menos un tipo de reto');
  return ids.every((t) => tipos.includes(t)) ? undefined : [...new Set(tipos)];
}
const ponerTipos = (x, tipos) => { const t = revisarTipos(tipos); if (t) x.tipos = t; else delete x.tipos; };

export function crearOpcion(clave, { texto, tipos = null }) {
  const { g, todas, lista } = abrir(clave);
  exigir(g.agregar, 'En este grupo no se pueden añadir opciones');
  const nueva = { id: crypto.randomBytes(4).toString('hex'), texto: revisarTexto(g, lista, texto), activa: true };
  ponerTipos(nueva, tipos);
  lista.push(nueva);
  guardarOpciones(todas);
  return nueva;
}
export function editarOpcion(clave, id, { texto, activa, tipos }) {
  const { g, todas, lista } = abrir(clave);
  const x = buscar(lista, id);
  const antes = structuredClone(lista);
  if (texto !== undefined && texto !== x.texto) {
    exigir(g.editar, 'El texto de esta opción es fijo');
    x.texto = revisarTexto(g, lista, texto, id);
  }
  if (typeof activa === 'boolean') x.activa = activa;
  if (tipos !== undefined) ponerTipos(x, tipos);
  exigirMinimo(g, lista, antes);
  guardarOpciones(todas);
  return x;
}
export function borrarOpcion(clave, id) {
  const { g, todas, lista } = abrir(clave);
  exigir(g.agregar, 'En este grupo no se puede borrar: desactívala');
  buscar(lista, id);
  todas[clave] = lista.filter((x) => x.id !== id);
  exigirMinimo(g, todas[clave], lista);
  guardarOpciones(todas);
  return { borrada: id };
}

// Lo elegido a mano al definir un reto: { clave: { id } | { texto } } → { clave: opción }. Lo que no venga sale al azar.
export function resolverEleccion(tipo, eleccion = {}) {
  exigir(eleccion && typeof eleccion === 'object', 'Elección no válida');
  const todas = leerOpciones();
  return Object.fromEntries(Object.entries(eleccion).map(([clave, e]) => {
    const g = grupoDe(clave);
    exigir(g?.elegir, `${g?.nombre ?? clave}: no se puede elegir al definir`);
    if (e?.id !== undefined) {
      const o = (todas[clave] ?? []).find((x) => x.id === e.id);
      exigir(o && vale(o, tipo), `${g.nombre}: esa opción ya no está disponible para este tipo`);
      return [clave, o];
    }
    exigir(g.agregar, `${g.nombre}: elige una de la lista`);
    try { return [clave, { texto: revisarTexto(g, [], e?.texto) }]; } catch (x) { throw new ErrorOpcion(`${g.nombre}: ${x.message}`); }
  }));
}
