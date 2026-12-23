// Reglas de la cola de publicación. Las comparten publicar, cola y el panel, para que todos digan lo mismo.
import fs from 'fs';
import { configBase, fechaLocal, fechaMasDias, momento } from './util.mjs';
import { archivo, claves, dato, guardarDato, borrarDato } from './bd.mjs';

// Todo esto se usa dentro de leer() o escribir() (bd.mjs): son los datos del usuario actual.
export const leerItem = (id) => dato('cola', id);
export const guardarItem = (item) => guardarDato('cola', item.id, item);
export const borrarItem = (id) => borrarDato('cola', id);
export const leerPuzzle = (id) => dato('retos', id);
export const guardarPuzzle = (id, puzzle) => guardarDato('retos', id, puzzle);
export const borrarPuzzle = (id) => borrarDato('retos', id);
export const idsPuzzles = () => claves('retos');
export function config() {
  const { metaApiVersion, banco } = configBase(); // comunes a todos: se cambian en config/automatizacion.json
  return { ...dato('ajustes', 'automatizacion'), metaApiVersion, banco };
}
export const guardarConfig = (cfg) => guardarDato('ajustes', 'automatizacion', cfg);
export const leerCola = () =>
  claves('cola').map(leerItem)
    .sort((a, b) => a.publicarEn.localeCompare(b.publicarEn));

// Sin configuración explícita, lo seguro: en pausa y con aprobación.
export const reglas = (cfg) => ({ activa: false, requiereAprobacion: true, retrasoMaxHoras: 6, ...cfg.publicacion });
export const publicadoEnAlguna = (item) => Object.values(item.plataformas).some((p) => p.estado === 'ok');

// Etapa 1: el reto está definido, pero no hay voz ni video. Etapa 2: el video está creado.
// (Los elementos anteriores a las etapas no llevan el campo: ya tenían video.)
export const etapa = (item) => item.etapa ?? 2;

// Estado que ve el usuario:
//   e1-sin-revisar → e1-revisado → (se crea el video) → e2-sin-revisar → e2-revisado → e2-aprobado → publicado
export function revision(item) {
  if (item.estado === 'vetado') return 'desaprobado';
  if (['publicado', 'con-errores', 'parcial'].includes(item.estado)) return item.estado;
  if (etapa(item) === 1) return item.revisado ? 'e1-revisado' : 'e1-sin-revisar';
  return item.aprobado ? 'e2-aprobado' : item.revisado ? 'e2-revisado' : 'e2-sin-revisar';
}
export const NOMBRE_REVISION = {
  'e1-sin-revisar': 'Etapa 1 · sin revisar', 'e1-revisado': 'Etapa 1 · revisado',
  'e2-sin-revisar': 'Etapa 2 · sin revisar', 'e2-revisado': 'Etapa 2 · revisado', 'e2-aprobado': 'Etapa 2 · aprobado',
  desaprobado: 'Desaprobado', publicado: 'Publicado', parcial: 'Publicado en parte', 'con-errores': 'Con errores',
};
// Cualquier cambio de contenido anula el visto bueno: lo revisado es exactamente lo que se vio.
export const quitarVistoBueno = (item) => Object.assign(item, { revisado: false, aprobado: false });

// Por qué no se puede crear (o rehacer) el video (null = se puede).
export function impedimentoProducir(item) {
  if (publicadoEnAlguna(item)) return 'ya está publicado: no se puede cambiar el video';
  if (item.estado === 'vetado' && etapa(item) === 1) return 'está desaprobado';
  if (etapa(item) === 1 && !item.revisado && !item.directo) return 'sigue en la etapa 1 sin revisar';
  return null;
}

export const atrasado = (item, cfg, ahora = new Date()) =>
  item.estado === 'pendiente' && ahora - new Date(item.publicarEn) > reglas(cfg).retrasoMaxHoras * 3_600_000;

// Por qué no se puede publicar este video (null = se puede). No mira ni la hora ni la pausa.
export function impedimento(item, cfg) {
  if (item.estado === 'vetado') return 'está desaprobado';
  if (etapa(item) === 1) return 'está en la etapa 1: falta crear el video';
  if (item.necesitaRender) return 'tiene cambios sin aplicar: hay que regenerar el video';
  if (reglas(cfg).requiereAprobacion && !item.aprobado) return 'falta aprobarlo';
  if (!fs.existsSync(archivo(item.video))) return `falta el archivo ${item.video}`;
  return null;
}

// Estado global a partir de TODAS las plataformas activas (aunque se haya publicado solo en una con --solo).
export function recalcularEstado(item, cfg) {
  const activas = Object.entries(cfg.plataformas).filter(([, c]) => c.activa).map(([p]) => p);
  const e = activas.map((p) => item.plataformas[p]?.estado);
  if (e.length && e.every((x) => x === 'ok')) item.estado = 'publicado';
  else if (e.length && e.every((x) => x === 'ok' || x === 'fallido')) item.estado = 'con-errores';
  else item.estado = Object.keys(item.plataformas).length ? 'parcial' : 'pendiente';
}

// Primer hueco libre a partir de ahora.
export function siguienteHueco(cola, cfg, ahora = new Date()) {
  const ocupados = new Set(cola.filter((i) => i.estado !== 'vetado').map((i) => `${i.fecha} ${i.hora}`));
  for (let d = 0; d < 400 && cfg.horas.length; d++) {
    const fecha = fechaMasDias(fechaLocal(ahora), d);
    for (const hora of [...cfg.horas].sort()) if (momento(fecha, hora) > ahora && !ocupados.has(`${fecha} ${hora}`)) return { fecha, hora };
  }
  return null;
}

// Nuevo hueco para cada video cuya hora ya pasó, en orden: del más antiguo al más reciente, en los primeros huecos libres.
// No toca los que todavía van a salir solos (publicación activa, aprobados y dentro del retraso permitido).
export function planReprogramar(cola, cfg, ahora = new Date()) {
  const saldraSolo = (i) => reglas(cfg).activa && !atrasado(i, cfg, ahora) && !impedimento(i, cfg);
  const ocupacion = [...cola];
  const plan = [];
  for (const i of cola) {
    if (i.estado !== 'pendiente' || new Date(i.publicarEn) > ahora || saldraSolo(i)) continue;
    const hueco = siguienteHueco(ocupacion, cfg, ahora);
    if (!hueco) break;
    ocupacion.push({ ...i, ...hueco });
    plan.push({ id: i.id, ...hueco });
  }
  return plan;
}

// Cuántos días de publicación hay cubiertos y hasta qué fecha.
//   listos: lo que saldría tal como está · conPendientes: si además se aprobara todo lo que falta por revisar.
// Un día cuenta si tiene todos sus huecos; el recuento se corta en el primer día incompleto.
export function cobertura(cola, cfg, ahora = new Date()) {
  const futuros = cola.filter((i) => i.estado === 'pendiente' && new Date(i.publicarEn) > ahora);
  const listo = (i) => !impedimento(i, cfg);
  const hoy = fechaLocal(ahora);
  const ultima = futuros.at(-1)?.fecha ?? hoy;
  const dias = [];
  for (let d = 0; ; d++) {
    const fecha = fechaMasDias(hoy, d);
    if (d >= 14 && fecha > ultima) break;
    const huecos = cfg.horas.filter((h) => momento(fecha, h) > ahora).length;
    const delDia = futuros.filter((i) => i.fecha === fecha);
    dias.push({ fecha, huecos, listos: delDia.filter(listo).length, pendientes: delDia.filter((i) => !listo(i)).length });
  }
  const contar = (n) => {
    let total = 0;
    let hasta = null;
    for (const d of dias) {
      if (!d.huecos) continue; // hoy ya no le quedan horas
      if (n(d) < d.huecos) break;
      total++;
      hasta = d.fecha;
    }
    return { dias: total, hasta };
  };
  const listos = futuros.filter(listo);
  const ref = (i) => (i ? { id: i.id, fecha: i.fecha, hora: i.hora } : null);
  return {
    listos: { ...contar((d) => d.listos), videos: listos.length, proximo: ref(listos[0]), ultimo: ref(listos.at(-1)) },
    conPendientes: { ...contar((d) => d.listos + d.pendientes), videos: futuros.length, ultimo: ref(futuros.at(-1)) },
    dias,
  };
}
