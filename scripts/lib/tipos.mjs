// Tipos de reto (mate, jugada brillante, final, ventaja…). Se gestionan en el panel (Tipos) y viven en config/tipos.json.
// Un tipo dice qué puzzles de Lichess le valen y con qué frecuencia sale. Sus frases son las opciones marcadas con él
// (campo `tipos` de cada opción en config/opciones.json; sin ese campo, la opción vale para todos).
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ROOT, leerJSON, escribirJSON } from './util.mjs';
import { GRUPOS, leerOpciones, guardarOpciones, vale } from './opciones.mjs';

const ARCHIVO = path.join(ROOT, 'config', 'tipos.json');

// Etiquetas de Lichess que se pueden pedir o excluir.
export const TEMAS = {
  mate: 'Mate', sacrifice: 'Sacrificio', endgame: 'Final', middlegame: 'Medio juego', opening: 'Apertura',
  advantage: 'Ventaja clara', crushing: 'Ventaja decisiva', equality: 'Igualar o hacer tablas', master: 'Partida de maestros',
  fork: 'Ataque doble', pin: 'Clavada', skewer: 'Enfilada', discoveredAttack: 'Ataque a la descubierta', discoveredCheck: 'Jaque a la descubierta', doubleCheck: 'Jaque doble',
  deflection: 'Desviación', attraction: 'Atracción', interference: 'Interferencia', clearance: 'Despeje', capturingDefender: 'Eliminar al defensor',
  trappedPiece: 'Pieza atrapada', hangingPiece: 'Pieza sin defensa', xRayAttack: 'Rayos X', intermezzo: 'Jugada intermedia', quietMove: 'Jugada tranquila', defensiveMove: 'Jugada defensiva',
  zugzwang: 'Zugzwang', promotion: 'Coronación', underPromotion: 'Coronación menor', advancedPawn: 'Peón avanzado', enPassant: 'Al paso',
  kingsideAttack: 'Ataque en el flanco de rey', queensideAttack: 'Ataque en el flanco de dama', exposedKing: 'Rey expuesto', attackingF2F7: 'Ataque a f2 o f7',
  pawnEndgame: 'Final de peones', rookEndgame: 'Final de torres', queenEndgame: 'Final de damas', queenRookEndgame: 'Final de dama y torre', bishopEndgame: 'Final de alfiles', knightEndgame: 'Final de caballos',
};

export function leerTipos() {
  const t = leerJSON(ARCHIVO);
  if (!t?.length) throw new Error('Falta config/tipos.json');
  return t;
}
// Los retos anteriores a los tipos no llevan el campo: son mates.
export const idTipo = (puzzle) => puzzle?.tipo ?? 'mate';
export const buscarTipo = (id) => leerTipos().find((t) => t.id === id);

function alAzar(pares) {
  let r = Math.random() * pares.reduce((s, [, p]) => s + p, 0);
  for (const [v, p] of pares) if ((r -= p) < 0) return v;
  return pares.at(-1)?.[0];
}
export function elegirTipo() {
  const activos = leerTipos().filter((t) => t.activo && t.peso > 0);
  if (!activos.length) throw new Error('No hay ningún tipo de reto activo con frecuencia mayor que cero (panel → Tipos)');
  return alAzar(activos.map((t) => [t, t.peso]));
}
// Números de jugadas del tipo, en el orden en que probarlos (al azar según el reparto).
export function jugadasAlAzar(tipo) {
  const quedan = new Map(Object.entries(tipo.mezcla).filter(([, p]) => p > 0).map(([n, p]) => [+n, p]));
  const orden = [];
  while (quedan.size) { const n = alAzar([...quedan]); orden.push(n); quedan.delete(n); }
  return orden;
}
export const encaja = (tipo, b) => (!tipo.temas.length || tipo.temas.some((t) => b.temas.includes(t))) && !tipo.excluye.some((t) => b.temas.includes(t));

// ───────────────────────── alta, edición y borrado ─────────────────────────
class ErrorTipo extends Error { codigo = 400; }
const exigir = (c, m) => { if (!c) throw new ErrorTipo(m); };

export function revisarTipo(b, antes = {}, tipos = leerTipos()) {
  const t = { ...antes };
  const nombre = String(b.nombre ?? antes.nombre ?? '').trim();
  exigir(nombre && nombre.length <= 40, 'El nombre es obligatorio (máximo 40 caracteres)');
  exigir(!tipos.some((x) => x.id !== antes.id && x.nombre.toLowerCase() === nombre.toLowerCase()), 'Ya hay un tipo con ese nombre');
  t.nombre = nombre;
  t.activo = b.activo ?? antes.activo ?? true;
  exigir(typeof t.activo === 'boolean', 'Activo no válido');
  t.peso = b.peso ?? antes.peso ?? 1;
  exigir(Number.isInteger(t.peso) && t.peso >= 0 && t.peso <= 100, 'La frecuencia va de 0 a 100');
  for (const k of ['temas', 'excluye']) {
    t[k] = [...new Set(b[k] ?? antes[k] ?? [])];
    exigir(t[k].every((x) => Object.hasOwn(TEMAS, x)), 'Hay una etiqueta de Lichess que no existe');
  }
  const doble = t.temas.find((x) => t.excluye.includes(x));
  exigir(!doble, `«${TEMAS[doble]}» no puede estar a la vez entre las pedidas y las excluidas`);
  t.sacrificio = b.sacrificio ?? antes.sacrificio ?? false;
  exigir(typeof t.sacrificio === 'boolean', 'Sacrificio no válido');
  const mezcla = b.mezcla ?? antes.mezcla ?? { 2: 1, 3: 1 };
  exigir(Object.entries(mezcla).every(([n, p]) => /^[1-5]$/.test(n) && Number.isFinite(p) && p >= 0 && p <= 100), 'El reparto por número de jugadas no es válido');
  t.mezcla = Object.fromEntries(Object.entries(mezcla).filter(([, p]) => p > 0));
  exigir(Object.keys(t.mezcla).length, 'Indica al menos un número de jugadas');
  return t;
}
const exigirActivo = (tipos) => exigir(tipos.some((t) => t.activo && t.peso > 0), 'Tiene que quedar al menos un tipo activo con frecuencia mayor que cero');

// Tipo nuevo: recibe las mismas frases que `base` (luego se cambian en Opciones).
export function crearTipo(b) {
  const tipos = leerTipos();
  const base = tipos.find((t) => t.id === b.base);
  exigir(base, 'Elige de qué tipo copiar las frases');
  const tipo = { id: crypto.randomBytes(4).toString('hex'), ...revisarTipo(b, {}, tipos) };
  const o = leerOpciones();
  for (const lista of Object.values(o)) for (const x of lista) if (x.tipos?.includes(base.id)) x.tipos.push(tipo.id);
  guardarOpciones(o);
  escribirJSON(ARCHIVO, [...tipos, tipo]);
  return tipo;
}
export function editarTipo(id, b) {
  const tipos = leerTipos();
  const i = tipos.findIndex((t) => t.id === id);
  exigir(i >= 0, 'Ese tipo ya no existe');
  tipos[i] = revisarTipo(b, tipos[i], tipos);
  exigirActivo(tipos);
  escribirJSON(ARCHIVO, tipos);
  return tipos[i];
}
// Frases que solo usa este tipo: se van con él.
const exclusivas = (o, id) => Object.values(o).flat().filter((x) => x.tipos?.length === 1 && x.tipos[0] === id).length;
export function borrarTipo(id, usos) {
  const tipos = leerTipos();
  exigir(tipos.some((t) => t.id === id), 'Ese tipo ya no existe');
  exigir(!usos, `Hay ${usos} ${usos === 1 ? 'reto' : 'retos'} de este tipo: desactívalo en vez de borrarlo`);
  const quedan = tipos.filter((t) => t.id !== id);
  exigirActivo(quedan);
  const o = leerOpciones();
  for (const [k, lista] of Object.entries(o)) {
    o[k] = lista.filter((x) => !(x.tipos?.length === 1 && x.tipos[0] === id));
    for (const x of o[k]) if (x.tipos) x.tipos = x.tipos.filter((t) => t !== id);
  }
  guardarOpciones(o);
  escribirJSON(ARCHIVO, quedan);
  return { borrado: id };
}

// Cuántos retos hay de cada tipo (en cualquier estado).
export function usosPorTipo() {
  const n = {};
  const dir = path.join(ROOT, 'puzzles');
  for (const f of fs.readdirSync(dir)) if (/^\d+\.json$/.test(f)) { const t = idTipo(leerJSON(path.join(dir, f))); n[t] = (n[t] ?? 0) + 1; }
  return n;
}
export function tiposParaPanel() {
  const o = leerOpciones();
  const usos = usosPorTipo();
  return {
    temas: TEMAS,
    tipos: leerTipos().map((t) => ({
      ...t, usos: usos[t.id] ?? 0, exclusivas: exclusivas(o, t.id),
      faltan: GRUPOS.filter((g) => (o[g.clave] ?? []).filter((x) => x.activa && vale(x, t.id)).length < g.min).map((g) => ({ clave: g.clave, nombre: g.nombre })),
    })),
  };
}
