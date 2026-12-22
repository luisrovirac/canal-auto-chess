// Monta los textos de un reto (voz, pantalla y publicación) a partir de config/opciones.json.
// Se elige al azar entre las opciones activas, evitando las usadas en los últimos videos (data/historial-plantillas.json).
import path from 'path';
import { DATA, leerJSON, escribirJSON } from './util.mjs';
import { leerOpciones, rellenar, vale } from './opciones.mjs';

const HIST = path.join(DATA, 'historial-plantillas.json');

// Sesión de plantillas para un tipo de reto: se abre, se usa y se guarda (con el candado `definir` puesto).
// `fijas` = opciones elegidas a mano ({ clave: opción }): esas no se sortean.
export function abrirPlantillas(tipo = 'mate', fijas = {}) {
  const opciones = leerOpciones();
  const hist = leerJSON(HIST, {});
  const activas = (clave) => (opciones[clave] ?? []).filter((o) => o.activa && vale(o, tipo));
  return {
    tipo,
    activas,
    hay: (clave) => activas(clave).length > 0,
    elegir(clave) {
      if (fijas[clave]) return fijas[clave];
      const lista = activas(clave);
      if (!lista.length) throw new Error(`No hay opciones activas en "${clave}" para este tipo de reto: añade alguna en el panel (Opciones)`);
      const recientes = (hist[clave] ?? []).filter((id) => lista.some((o) => o.id === id));
      const evitar = lista.length > 1 ? new Set(recientes.slice(-Math.max(1, Math.floor(lista.length / 2)))) : new Set();
      const libres = lista.filter((o) => !evitar.has(o.id));
      const o = (libres.length ? libres : lista)[Math.floor(Math.random() * (libres.length || lista.length))];
      hist[clave] = [...(hist[clave] ?? []), o.id].slice(-10);
      return o;
    },
    guardar: () => escribirJSON(HIST, hist),
  };
}

// ───────────────────────── piezas y jugadas ─────────────────────────
const PIEZAS = {
  p: { nombre: 'peón', art: 'el', o: 'o' },
  n: { nombre: 'caballo', art: 'el', o: 'o' },
  b: { nombre: 'alfil', art: 'el', o: 'o' },
  r: { nombre: 'torre', art: 'la', o: 'a' },
  q: { nombre: 'dama', art: 'la', o: 'a' },
  k: { nombre: 'rey', art: 'el', o: 'o' },
};
const laPieza = (t) => `${PIEZAS[t].art} ${PIEZAS[t].nombre}`;

// Cómo se dice una jugada en voz: "caballo h6", "alfil por f7", "enroque corto", "peón e8, corona dama"
export function decir(m) {
  if (m.flags.includes('k')) return 'enroque corto';
  if (m.flags.includes('q')) return 'enroque largo';
  const p = PIEZAS[m.piece].nombre;
  let s = m.captured ? `${p} por ${m.to}` : `${p} ${m.to}`;
  if (m.promotion) s += `, corona ${PIEZAS[m.promotion].nombre}`;
  return s;
}

const NUM = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve treinta'.split(' ');
export const enLetras = (n) => NUM[n] ?? String(n);
// "dos", "2" → 2 (undefined si no es un número)
export function deLetras(p) {
  const s = String(p).toLowerCase().replace(/[^\p{L}\d]/gu, '');
  if (/^\d+$/.test(s)) return +s;
  const i = NUM.indexOf(s);
  return i >= 0 ? i : undefined;
}

// ───────────────────────── montaje ─────────────────────────
// `a` es el análisis de narrar.mjs (tipo de cada jugada, etc.).
const ctxReto = (a, segundos) => ({ n: a.n, n_letras: enLetras(a.n), bando: a.bando, rival: a.rival, segundos, segundos_letras: enLetras(segundos) });
const ctxJugada = (c, j) => ({ ...c, jugada: j.dicha, casilla: j.to, la_pieza: laPieza(j.pieza), o: PIEZAS[j.pieza].o });
const claveJugada = (j, i, total) => (j.mate ? 'mate' : !j.atacante ? `def.${j.tipo}`
  : i === total - 1 ? `fin.${j.jaque ? 'jaque' : j.captura ? 'captura' : 'tranquila'}` : `${i ? 'int' : 'pri'}.${j.tipo}`);
// nombre de la táctica (solo si no acaba en mate)
const nombreTactica = (a, pl) => (a.jugadas.at(-1).mate ? undefined : pl.activas('tactica').find((o) => a.temas.includes(o.id))?.texto);
function clavesPistas(a, pl) {
  const p = a.jugadas[0];
  return ['pista1', `pista2.${p.jaque ? 'jaque' : p.captura ? 'captura' : 'tranquila'}`, a.haySacrificio ? 'pista3sac' : nombreTactica(a, pl) && pl.hay('pista3tactica') ? 'pista3tactica' : 'pista3', 'pista4'];
}

export function textosPuzzle(a, pl, segundos) {
  const c = ctxReto(a, segundos);
  const poner = (clave, ctx = c) => rellenar(pl.elegir(clave).texto, ctx);
  const patron = pl.activas('patron').find((o) => a.temas.includes(o.id))?.texto;
  const tactica = nombreTactica(a, pl);
  const total = a.jugadas.length;
  const pasos = a.jugadas.map((j, i) => {
    const ctx = ctxJugada(c, j);
    let texto;
    if (j.mate && patron && pl.hay('mateNombre') && Math.random() < 0.7) texto = poner('mateNombre', { ...ctx, patron });
    else if (tactica && i === total - 1 && pl.hay('finTactica') && Math.random() < 0.7) texto = poner('finTactica', { ...ctx, tactica });
    else texto = poner(claveJugada(j, i, total), ctx);
    if (i === 0 && !j.mate && pl.hay('arranque') && Math.random() < 0.6) texto = `${poner('arranque')} ${texto}`;
    return { jugada: j.san, texto, ...(j.insignia ? { insignia: j.insignia } : {}) };
  });
  const c0 = { ...ctxJugada(c, a.jugadas[0]), tactica };
  return {
    remate: poner('remate').toUpperCase(),
    titulo: poner('mensaje').toUpperCase(),
    bando: poner('bando'),
    gancho: poner('gancho'),
    intro: poner('intro'),
    pistas: clavesPistas(a, pl).map((k) => poner(k, c0).toUpperCase()),
    pasos,
    cierre: poner('cierre'),
    portada: { texto: poner('portada'), variante: pl.elegir('portada.estilo').id, pieza: pl.elegir('portada.pieza').id, color: pl.elegir('portada.color').id },
  };
}

const TITULO_MAX = 100;
export function textosPublicacion(puzzle, a, pl) {
  const c = { ...ctxReto(a, puzzle.segundos), gancho: puzzle.gancho, intro: puzzle.intro };
  c.pregunta = rellenar(pl.elegir('pub.pregunta').texto, c);
  c.hashtags = rellenar(pl.elegir('pub.hashtags').texto, c);
  return {
    titulo: tituloYT(pl.elegir('pub.titulo').texto, c),
    // #reels no pinta nada en YouTube
    descripcion: rellenar(pl.elegir('pub.descripcion').texto, { ...c, hashtags: c.hashtags.replace(/\s*#reels\b/, '') }),
    caption: rellenar(pl.elegir('pub.caption').texto, c),
    tags: rellenar(pl.elegir('pub.etiquetas').texto, c).split(',').map((t) => t.trim()).filter(Boolean),
  };
}
const tituloYT = (t, c) => rellenar(t, { ...c, gancho: c.gancho.replace(/\.$/, '') }).slice(0, TITULO_MAX);

// Todas las opciones activas ya rellenas para este reto: es lo que ofrece el panel junto a cada campo.
export function sugerencias(puzzle, a, pl) {
  const c = { ...ctxReto(a, puzzle.segundos), gancho: puzzle.gancho ?? '', intro: puzzle.intro };
  const lista = (clave, ctx = c) => pl.activas(clave).map((o) => rellenar(o.texto, ctx));
  const tactica = nombreTactica(a, pl);
  const total = a.jugadas.length;
  const c0 = { ...ctxJugada(c, a.jugadas[0]), tactica };
  const patron = pl.activas('patron').find((o) => a.temas.includes(o.id))?.texto;
  return {
    remate: lista('remate').map((t) => t.toUpperCase()),
    titulo: lista('mensaje').map((t) => t.toUpperCase()),
    bando: lista('bando'),
    gancho: lista('gancho'),
    intro: lista('intro'),
    cierre: lista('cierre'),
    portada: lista('portada'),
    pistas: clavesPistas(a, pl).map((k) => lista(k, c0).map((t) => t.toUpperCase())),
    pasos: a.jugadas.map((j, i) => [...lista(claveJugada(j, i, total), ctxJugada(c, j)), ...(tactica && i === total - 1 ? lista('finTactica', { ...ctxJugada(c, j), tactica }) : []), ...(j.mate && patron ? lista('mateNombre', { ...ctxJugada(c, j), patron }) : [])]),
    tituloYT: pl.activas('pub.titulo').map((o) => tituloYT(o.texto, c)),
  };
}
