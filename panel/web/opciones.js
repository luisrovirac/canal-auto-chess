// Opciones generales: ganchos, mensajes, portadas, frases… Alta, edición, activar/desactivar y borrado.
import { galeria } from './portadas.js';
import { selectorTipos } from './tipos.js';
import { h, avisar, campo, dialogo, pedir, pintar, marcarSucio } from './app.js';

let datos = null;
const cargar = async () => { datos = await pedir('GET', 'opciones'); };
async function hacer(metodo, ruta, cuerpo, mensaje) {
  try {
    const r = await pedir(metodo, `opciones/${ruta}`, cuerpo);
    avisar(mensaje);
    return r;
  } catch (e) { avisar(e.message, '--error'); }
}

const control = (g, valor, extra) => h(g.max > 130 ? 'textarea' : 'input', { value: valor, maxLength: g.max, rows: g.max > 1000 ? 6 : 2, ...extra });

function filaOpcion(g, o) {
  const cambio = () => { guardar.hidden = descartar.hidden = texto.value === o.texto; };
  const texto = control(g, o.texto, { 'aria-label': 'Texto de la opción', disabled: !g.editar, oninput: cambio });
  const activa = h('input', {
    type: 'checkbox', checked: o.activa,
    async onchange() {
      if (await hacer('PATCH', `${g.clave}/${o.id}`, { activa: activa.checked }, activa.checked ? 'Opción activada' : 'Opción desactivada')) { o.activa = activa.checked; fila.classList.toggle('apagada', !o.activa); }
      else activa.checked = o.activa;
    },
  });
  const guardar = h('button.b.pri', { type: 'submit', hidden: true }, 'Guardar');
  const descartar = h('button.b', { type: 'button', hidden: true, onclick() { texto.value = o.texto; cambio(); } }, 'Descartar');
  const ejemplo = h('div.mini', { hidden: o.ejemplo === o.texto }, `Ejemplo: ${o.ejemplo}`);
  const tipos = g.agregar && selectorTipos(datos.tipos, o.tipos, async (v) => {
    const ok = await hacer('PATCH', `${g.clave}/${o.id}`, { tipos: v }, 'Tipos guardados');
    if (ok) o.tipos = ok.tipos;
    return !!ok;
  });
  const fila = h(`form.opcion${o.activa ? '' : '.apagada'}`, {
    async onsubmit(e) {
      e.preventDefault();
      if (!(await hacer('PATCH', `${g.clave}/${o.id}`, { texto: texto.value }, 'Opción guardada'))) return;
      await cargar();
      Object.assign(o, datos.grupos.find((x) => x.clave === g.clave).opciones.find((x) => x.id === o.id));
      texto.value = o.texto;
      ejemplo.textContent = `Ejemplo: ${o.ejemplo}`;
      ejemplo.hidden = o.ejemplo === o.texto;
      cambio();
    },
  },
  h('div', { style: 'display:grid;gap:6px;min-width:0' }, texto, ejemplo, tipos),
  h('div.fila', null, guardar, descartar, h('label.check.mini', null, activa, 'Activa'),
    g.agregar && h('button.b.mal', {
      type: 'button',
      onclick: () => dialogo('Borrar opción', [h('p', null, `«${o.texto}»`), h('p.sec', null, 'No saldrá en los retos nuevos. Los que ya la usan no cambian. Si dudas, desactívala.')], 'Borrar',
        async () => { marcarSucio(false); return (await hacer('DELETE', `${g.clave}/${o.id}`, undefined, 'Opción borrada')) ?? false; }, true),
    }, 'Borrar')));
  return fila;
}

let verTipo = '';
export async function vistaOpciones(clave) {
  await cargar();
  const g = datos.grupos.find((x) => x.clave === clave) ?? datos.grupos[0];
  const secciones = [...new Set(datos.grupos.map((x) => x.seccion))];
  const esPortada = /^portada\.(estilo|pieza|color)$/.test(g.clave);
  const nueva = control(g, '', { required: true, placeholder: 'Escribe una opción nueva' });
  let paraTipos = verTipo ? [verTipo] : null;
  const tiposNueva = selectorTipos(datos.tipos, paraTipos ?? undefined, (v) => { paraTipos = v; return true; });
  const deTipo = g.opciones.filter((o) => !verTipo || !o.tipos || o.tipos.includes(verTipo));
  let ultimo = nueva; // dónde insertar la variable
  const lista = h('section.tarjeta.form', { onfocusin(e) { if (e.target.matches('.opcion input:not([type=checkbox]), .opcion textarea')) ultimo = e.target; }, oninput(e) { if (e.target.type !== 'checkbox' && !e.target.matches('select')) marcarSucio([...lista.querySelectorAll('.opcion [type=submit]')].some((b) => !b.hidden) || !!nueva.value); } },
    h('div', null, h('h2', null, g.nombre), g.ayuda && h('p.sec', { style: 'margin-top:4px' }, g.ayuda)),
    g.vars.length > 0 && h('div', null, h('p.mini', { style: 'margin-bottom:6px' }, 'Variables: pulsa una para insertarla. Con inicial mayúscula, el valor sale en mayúscula.'),
      h('div.fila', null, g.vars.map((v) => h('button.var', {
        type: 'button', title: `${datos.variables[v].descripcion} (ej.: ${datos.variables[v].muestra})`,
        onclick() {
          ultimo.setRangeText(`{${v}}`, ultimo.selectionStart, ultimo.selectionEnd, 'end');
          ultimo.dispatchEvent(new Event('input', { bubbles: true }));
          ultimo.focus();
        },
      }, `{${v}}`)))),
    g.agregar && h('form.opcion', {
      async onsubmit(e) {
        e.preventDefault();
        if (await hacer('POST', g.clave, { texto: nueva.value, tipos: paraTipos }, 'Opción añadida')) { marcarSucio(false); pintar(); }
      },
    }, h('div', { style: 'display:grid;gap:6px;min-width:0' }, campo('Nueva opción', nueva), tiposNueva), h('div.fila', null, h('button.b.pri', { type: 'submit' }, 'Añadir'))),
    esPortada ? galeria(datos.portadas, g, (o, activa) => hacer('PATCH', `${g.clave}/${o.id}`, { activa }, activa ? 'Opción activada' : 'Opción desactivada'))
      : h('div', null, g.agregar && campo('Ver las que valen para', h('select', { onchange(e) { verTipo = e.target.value; marcarSucio(false); pintar(); } }, [{ id: '', nombre: 'Todos los tipos' }, ...datos.tipos].map((t) => h('option', { value: t.id, selected: t.id === verTipo }, t.nombre)))),
        deTipo.map((o) => filaOpcion(g, o)), !deTipo.length && h('p.sec', null, 'Todavía no hay opciones.')));
  return [
    h('div.cab', null, h('h1', null, 'Opciones')),
    h('p.sec', null, 'De aquí salen los textos de los retos nuevos: se elige al azar entre las opciones activas, sin repetir las recientes. También aparecen junto a cada campo al editar un reto.'),
    h('div.opciones', null,
      h('nav.grupos', { 'aria-label': 'Grupos de opciones' }, secciones.map((s) => h('div', null, h('b', null, s), datos.grupos.filter((x) => x.seccion === s).map((x) =>
        h('a', { href: `#/opciones/${x.clave}`, 'aria-current': x === g ? 'page' : null }, h('span', null, x.nombre), h('span.mini', null, x.opciones.filter((o) => o.activa).length)))))),
      h('label.campo.grupos-movil', null, h('span', null, 'Grupo'), h('select', { onchange(e) { location.hash = `#/opciones/${e.target.value}`; } },
        secciones.map((s) => h('optgroup', { label: s }, datos.grupos.filter((x) => x.seccion === s).map((x) => h('option', { value: x.clave, selected: x === g }, x.nombre)))))),
      lista),
  ];
}
