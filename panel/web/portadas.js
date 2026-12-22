// Muestras de portada: una imagen por estilo, pieza y color (las crea `pnpm muestras`).
import { h, campo } from './app.js';

const conPieza = (d, estilo) => !estilo || d.conPieza.includes(estilo); // '' = al azar
export const muestra = (d, t) => `/portadas/${conPieza(d, t.variante) ? `${t.variante || 'caos'}-${t.pieza || 'rey'}-${t.color || 'blancas'}` : t.variante}.jpg`;

// Selector con imágenes para el formulario de un reto. Cambia `tipo` ({variante, pieza, color}) y avisa.
// Con `azar`, cada fila ofrece además dejarlo al azar ('').
export function elegirPortada(d, tipo, alCambiar, azar) {
  const caja = h('div.form');
  const fila = (titulo, clave, lista) => h('div', { role: 'group', 'aria-label': titulo }, h('p.mini', { style: 'margin-bottom:6px' }, titulo),
    h('div.tipos', null, [...(azar ? [{ id: '', texto: 'Al azar' }] : []), ...lista].map((o) => h('button', {
      type: 'button', 'aria-pressed': String(tipo[clave] === o.id),
      onclick() { if (tipo[clave] === o.id) return; tipo[clave] = o.id; ver(); alCambiar(); },
    }, o.id ? h('img', { src: muestra(d, { ...tipo, [clave]: o.id }), alt: '' }) : h('span.azar', { 'aria-hidden': 'true' }, '?'), o.texto))));
  const ver = () => caja.replaceChildren(
    fila('Estilo', 'variante', d.estilos),
    ...(conPieza(d, tipo.variante) ? [fila('Pieza', 'pieza', d.piezas), fila('Color', 'color', d.colores)] : [h('p.mini', null, 'Este estilo enseña la posición del reto, así que no lleva pieza ni color a elegir.')]));
  ver();
  return caja;
}

// Galería de Opciones: todas las de un grupo (estilos, piezas o colores), combinables con los otros dos.
const visto = { variante: 'caos', pieza: 'rey', color: 'blancas' };
export function galeria(d, g, activar) {
  const clave = { 'portada.estilo': 'variante', 'portada.pieza': 'pieza', 'portada.color': 'color' }[g.clave];
  const fotos = h('div.galeria', null, g.opciones.map((o) => {
    const activa = h('input', { type: 'checkbox', checked: o.activa, async onchange() {
      if (await activar(o, activa.checked)) { o.activa = activa.checked; fig.classList.toggle('apagada', !o.activa); } else activa.checked = o.activa;
    } });
    const fig = h(`figure${o.activa ? '' : '.apagada'}`, null, h('img', { alt: `Portada ${o.texto}` }), h('figcaption', null, o.texto, h('label.check.mini', null, activa, 'Activa')));
    return fig;
  }));
  const ver = () => [...fotos.querySelectorAll('img')].forEach((x, k) => { x.src = muestra(d, { ...visto, [clave]: g.opciones[k].id }); });
  const elegir = (titulo, c, lista) => c !== clave && campo(titulo, h('select', { onchange(e) { visto[c] = e.target.value; ver(); } }, lista.map((o) => h('option', { value: o.id, selected: o.id === visto[c] }, o.texto))));
  if (clave !== 'variante' && !conPieza(d, visto.variante)) visto.variante = 'caos';
  ver();
  return h('div.form', null, h('div.dos', null, elegir('Ver con el estilo', 'variante', d.estilos.filter((e) => conPieza(d, e.id))), elegir('Ver con la pieza', 'pieza', d.piezas), elegir('Ver con el color', 'color', d.colores)), fotos);
}
