// Tipos de reto: alta, edición, activar/desactivar y borrado. También el selector «vale para…» de cada opción.
import { h, avisar, campo, dialogo, opciones, pedir, pintar } from './app.js';

// Para qué tipos vale una opción. `valor` = lista de ids o undefined (todos). `alCambiar(ids | null)` devuelve si se aceptó.
export function selectorTipos(tipos, valor, alCambiar) {
  let actual = valor;
  const vale = (t) => !actual || actual.includes(t.id);
  const titulo = h('summary');
  const caja = h('div');
  const ver = () => {
    titulo.textContent = `Vale para: ${actual ? tipos.filter(vale).map((t) => t.nombre).join(', ') : 'todos los tipos'}`;
    caja.replaceChildren(...tipos.map((t) => h('label.check.mini', null, h('input', {
      type: 'checkbox', checked: vale(t),
      async onchange(e) {
        const ids = tipos.filter((x) => (x === t ? e.target.checked : vale(x))).map((x) => x.id);
        if (!ids.length) avisar('Elige al menos un tipo de reto', '--aviso');
        else if (await alCambiar(ids.length === tipos.length ? null : ids)) actual = ids.length === tipos.length ? undefined : ids;
        ver();
      },
    }), t.nombre)));
  };
  ver();
  return h('details.para', null, titulo, caja);
}

let datos = null;
let abierto = null; // id del tipo que se está editando ('nuevo' al crear)

async function hacer(metodo, ruta, cuerpo, mensaje) {
  try {
    const r = await pedir(metodo, ruta, cuerpo);
    if (mensaje) avisar(mensaje);
    return r;
  } catch (e) { avisar(e.message, '--error'); }
}

function formulario(t) {
  const nombre = h('input', { value: t.nombre ?? '', maxLength: 40, required: true, placeholder: 'Por ejemplo: Defensa salvadora' });
  const peso = h('input', { type: 'number', min: 0, max: 100, step: 1, value: t.peso ?? 10, required: true });
  const activo = h('input', { type: 'checkbox', checked: t.activo ?? true });
  const sacrificio = h('input', { type: 'checkbox', checked: t.sacrificio ?? false });
  const base = h('select', null, opciones(datos.tipos.map((x) => [x.id, x.nombre]), datos.tipos.at(-1).id));
  const reparto = [1, 2, 3, 4, 5].map((n) => h('input', { type: 'number', min: 0, max: 100, step: 1, value: t.mezcla?.[n] ?? (t.id ? 0 : n === 2 || n === 3 ? 50 : 0), 'aria-label': `${n} jugadas` }));
  const marcas = (lista) => Object.entries(datos.temas).map(([id, texto]) => [id, h('input', { type: 'checkbox', checked: lista?.includes(id) ?? false }), texto]);
  const pide = marcas(t.temas);
  const excluye = marcas(t.excluye);
  const elegidas = (l) => l.filter(([, c]) => c.checked).map(([id]) => id);
  const grupo = (titulo, lista, nota) => {
    const cuenta = h('span');
    const ver = () => { cuenta.textContent = lista.filter(([, c]) => c.checked).map(([, , x]) => x).join(', ') || 'ninguna'; };
    ver();
    return h('details.para', { onchange: ver }, h('summary', null, `${titulo}: `, cuenta), h('p.mini', null, nota), h('div', null, h('div.marcas', null, lista.map(([, c, x]) => h('label.check.mini', null, c, x)))));
  };
  const valor = () => ({
    nombre: nombre.value, peso: +peso.value, activo: activo.checked, sacrificio: sacrificio.checked, temas: elegidas(pide), excluye: elegidas(excluye),
    mezcla: Object.fromEntries(reparto.map((c, k) => [k + 1, +c.value]).filter(([, p]) => p > 0)),
  });
  const resultado = h('p.mini', { role: 'status' });
  const contar = async () => {
    resultado.textContent = 'Contando…';
    const r = await hacer('POST', 'tipos/contar', valor());
    resultado.textContent = r ? `${r.total.toLocaleString('es')} puzzles encajan (${Object.entries(r.porJugadas).filter(([, n]) => n).map(([k, n]) => `${k} ${+k === 1 ? 'jugada' : 'jugadas'}: ${n.toLocaleString('es')}`).join(' · ') || 'ninguno'}).${sacrificio.checked ? ' De esos se usan los que empiezan con un sacrificio.' : ''}` : '';
  };
  return h('form.form', {
    async onsubmit(e) {
      e.preventDefault();
      const r = t.id ? await hacer('PATCH', `tipos/${t.id}`, valor(), 'Tipo guardado') : await hacer('POST', 'tipos', { ...valor(), base: base.value }, 'Tipo creado');
      if (r) { abierto = null; pintar(); }
    },
  },
  h('div.dos', null, campo('Nombre', nombre), campo('Frecuencia (0 a 100)', peso)),
  h('p.mini', null, 'La frecuencia decide cuánto sale cada tipo cuando no eliges uno: con 40 sale el doble que con 20.'),
  !t.id && campo('Empezar con las frases de', base),
  !t.id && h('p.mini', null, 'El tipo nuevo comparte esas frases. Después, en Opciones, añade las suyas y quítale las que no le vayan.'),
  grupo('Puzzles de Lichess con alguna de estas etiquetas', pide, 'Sin ninguna marcada, vale cualquiera.'),
  grupo('Sin ninguna de estas', excluye, 'Los puzzles que lleven alguna se descartan.'),
  h('div', null, h('span', { style: 'font-weight:500;font-size:13px' }, 'Reparto por número de jugadas de la solución (0 = no usar)'),
    h('div.cinco', { style: 'margin-top:6px' }, reparto.map((c, k) => h('label.campo', null, h('span', null, `${k + 1}`), c)))),
  h('label.check', null, sacrificio, 'La primera jugada tiene que ser un sacrificio'),
  h('label.check', null, activo, 'Activo'),
  h('div.fila', null, h('button.b', { type: 'button', onclick: contar }, 'Ver cuántos puzzles hay'), resultado),
  h('div.fila', null, h('button.b.pri', { type: 'submit' }, t.id ? 'Guardar' : 'Crear tipo'), h('button.b', { type: 'button', onclick() { abierto = null; pintar(); } }, 'Cancelar')));
}

function tarjeta(t, total) {
  if (abierto === t.id) return h('section.tarjeta', null, h('h2', null, t.nombre), formulario(t));
  const sale = t.activo && t.peso ? `Sale en ${Math.round((t.peso / total) * 100)} de cada 100` : 'No sale solo';
  return h('section.tarjeta.form', null,
    h('div.fila', null, h('h2', null, t.nombre), !t.activo && h('span.tag', null, 'Desactivado'), h('span.sec.sep', null, sale)),
    h('p.sec', null, `Lichess: ${t.temas.map((x) => datos.temas[x]).join(' o ') || 'cualquiera'}${t.sacrificio ? ', empezando con un sacrificio' : ''}. Soluciones de ${Object.keys(t.mezcla).join(', ')} jugadas. ${t.usos === 1 ? '1 reto' : `${t.usos} retos`}.`),
    t.faltan.length > 0 && h('p', { style: 'color:var(--aviso)' }, 'Le faltan frases en: ', t.faltan.map((g, k) => [k > 0 && ', ', h('a', { href: `#/opciones/${g.clave}` }, g.nombre)])),
    h('div.fila', null,
      h('button.b', { type: 'button', onclick() { abierto = t.id; pintar(); } }, 'Editar'),
      h('button.b', { type: 'button', async onclick() { if (await hacer('PATCH', `tipos/${t.id}`, { activo: !t.activo }, t.activo ? 'Tipo desactivado' : 'Tipo activado')) pintar(); } }, t.activo ? 'Desactivar' : 'Activar'),
      h('button.b.mal', {
        type: 'button', disabled: t.usos > 0, title: t.usos ? 'Hay retos de este tipo: desactívalo' : null,
        onclick: () => dialogo(`Borrar el tipo ${t.nombre}`, h('p.sec', null, t.exclusivas ? `Se borran también las ${t.exclusivas} frases que solo usa este tipo. No se puede deshacer.` : 'No se puede deshacer.'), 'Borrar', async () => (await hacer('DELETE', `tipos/${t.id}`, undefined, 'Tipo borrado')) ?? false, true),
      }, 'Borrar')));
}

export async function vistaTipos() {
  datos = await pedir('GET', 'tipos');
  const total = datos.tipos.filter((t) => t.activo).reduce((s, t) => s + t.peso, 0);
  return [
    h('div.cab', null, h('h1', null, 'Tipos de reto'), abierto !== 'nuevo' && h('button.b.pri', { onclick() { abierto = 'nuevo'; pintar(); } }, 'Nuevo tipo')),
    h('p.sec', null, 'Cada tipo dice qué puzzles usa y cada cuánto sale. Sus frases se eligen en Opciones, con «Vale para». Las portadas sirven para todos.'),
    abierto === 'nuevo' && h('section.tarjeta', null, h('h2', null, 'Nuevo tipo'), formulario({})),
    ...datos.tipos.map((t) => tarjeta(t, total)),
  ];
}
