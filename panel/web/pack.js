// Pack: varios retos de una vez, turnando los tipos en el orden elegido. Los tipos y las horas salen de la configuración.
import { E, h, avisar, campo, dia, filtros, hacer, huecosLibres, selectorHueco } from './app.js';

const MAX = 28; // el mismo límite que el servidor

function asa() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 14 18');
  s.setAttribute('aria-hidden', 'true');
  for (const x of [4, 10]) for (const y of [3, 9, 15]) {
    const c = document.createElementNS(s.namespaceURI, 'circle');
    for (const [k, v] of [['cx', x], ['cy', y], ['r', 1.6]]) c.setAttribute(k, v);
    s.append(c);
  }
  return s;
}

// Lista de tipos con casilla, que se ordena arrastrando, con las flechas de cada fila o con el teclado.
function listaOrdenable(tipos, alCambiar) {
  const lista = h('ol.orden');
  const marcada = (fila) => fila.querySelector('input').checked;
  const ver = () => {
    let n = 0;
    for (const fila of lista.children) {
      const si = marcada(fila);
      fila.classList.toggle('apagada', !si);
      fila.querySelector('.puesto').textContent = si ? ++n : '–';
      fila.querySelector('.sube').disabled = fila === lista.firstChild;
      fila.querySelector('.baja').disabled = fila === lista.lastChild;
    }
    alCambiar();
  };
  // Se mueve la fila vecina, no la propia: así no se pierden ni el foco ni el arrastre.
  const mover = (fila, sentido) => {
    const vecina = sentido < 0 ? fila.previousElementSibling : fila.nextElementSibling;
    if (!vecina) return;
    if (sentido < 0) fila.after(vecina); else fila.before(vecina);
    ver();
  };
  const centro = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  function arrastrar(e, fila) {
    if (e.button) return;
    const boton = e.currentTarget;
    const agarre = e.clientY - centro(fila);
    boton.setPointerCapture(e.pointerId);
    fila.classList.add('moviendo');
    const seguir = (ev) => {
      const y = ev.clientY - agarre;
      fila.style.transform = '';
      while (fila.previousElementSibling && y < centro(fila.previousElementSibling)) mover(fila, -1);
      while (fila.nextElementSibling && y > centro(fila.nextElementSibling)) mover(fila, 1);
      fila.style.transform = `translateY(${y - centro(fila)}px)`;
    };
    boton.addEventListener('pointermove', seguir);
    boton.addEventListener('lostpointercapture', () => {
      boton.removeEventListener('pointermove', seguir);
      fila.classList.remove('moviendo');
      fila.style.transform = '';
    }, { once: true });
  }
  for (const t of tipos) {
    const fila = h('li', { 'data-id': t.id },
      h('button.asa', {
        type: 'button', title: 'Arrastra para cambiar el orden', 'aria-label': `Mover ${t.nombre}: arrastra o usa las flechas del teclado`,
        onpointerdown: (e) => arrastrar(e, fila),
        onkeydown(e) { const s = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (s) { e.preventDefault(); mover(fila, s); } },
      }, asa()),
      h('span.puesto'),
      h('label.check', null, h('input', { type: 'checkbox', checked: true, onchange: ver }), h('span', null, t.nombre)),
      h('button.sube', { type: 'button', title: 'Subir', 'aria-label': `Subir ${t.nombre}`, onclick: () => mover(fila, -1) }, '↑'),
      h('button.baja', { type: 'button', title: 'Bajar', 'aria-label': `Bajar ${t.nombre}`, onclick: () => mover(fila, 1) }, '↓'));
    lista.append(fila);
  }
  return { nodo: lista, ver, valor: () => [...lista.children].filter(marcada).map((f) => f.dataset.id) };
}

export function vistaPack() {
  const tipos = E.tipos.filter((t) => t.activo);
  const nombre = Object.fromEntries(tipos.map((t) => [t.id, t.nombre]));
  // por defecto, dos vueltas completas
  const cuantos = h('input', { type: 'number', min: 1, max: MAX, step: 1, value: String(Math.min(MAX, tipos.length * 2)), required: true, oninput: () => ver() });
  const orden = listaOrdenable(tipos, () => ver());

  const primero = E.siguienteHueco;
  const auto = h('input', { type: 'checkbox', checked: true, onchange: () => ver() });
  const desde = selectorHueco(primero?.fecha, primero?.hora);
  const aMano = h('div.form', { oninput: () => ver() }, desde.nodo, h('p.mini', null, 'Se llenan los huecos libres a partir de ese momento. Los que ya están ocupados no se mueven.'));

  const radio = (name, valor, marcado, titulo, nota) => h('label.radio', null, h('input', { type: 'radio', name, value: valor, checked: marcado, onchange: () => ver() }), h('span', null, h('b', null, titulo), h('span.mini', null, nota)));
  const etapas = h('div.form', { role: 'radiogroup', 'aria-label': 'Hasta qué etapa' },
    radio('etapa', '1', true, 'Etapa 1 · Definir los retos', 'Los deja para que los revises. No crea videos ni gasta ElevenLabs.'),
    radio('etapa', '2', false, 'Etapa 2 · Crear también los videos', 'Hace las dos etapas seguidas. Tarda unos minutos y gasta unos 600 caracteres de ElevenLabs por video.'));
  const etapa = () => +etapas.querySelector('input:checked').value;

  const otraMezcla = h('button.b', { type: 'button', onclick() { suerte.clear(); ver(); } }, 'Volver a sortear');
  const reparto = h('div.form', { role: 'radiogroup', 'aria-label': 'Reparto en los horarios' },
    radio('reparto', 'normal', true, 'Normal', 'Los horarios siguen el orden de la lista, tal cual.'),
    radio('reparto', 'azar', false, 'Al azar cada día', 'A cada día le tocan los mismos retos que en el normal, pero sus horarios se sortean, día por día.'),
    h('div', null, otraMezcla));
  const alAzar = () => reparto.querySelector('input:checked').value === 'azar';
  // Un número por hueco, que se conserva: el sorteo no cambia solo mientras se tocan otras cosas.
  const suerte = new Map();
  const numero = (x) => {
    const k = `${x.fecha} ${x.hora}`;
    if (!suerte.has(k)) suerte.set(k, Math.random());
    return suerte.get(k);
  };
  const sortear = (lista) => [...Map.groupBy(lista, (x) => x.fecha).values()].flatMap((delDia) => {
    const mezcla = [...delDia].sort((a, b) => numero(a) - numero(b));
    return delDia.map((x, k) => ({ ...x, tipo: mezcla[k].tipo }));
  });

  const calcular = () => {
    const ids = orden.valor();
    const n = Math.min(MAX, Math.max(0, Math.floor(+cuantos.value) || 0));
    const inicio = auto.checked ? E.siguienteHueco && { fecha: E.siguienteHueco.fecha } : desde.valor();
    if (!ids.length || !n || !inicio?.fecha) return [];
    const lista = huecosLibres(inicio, n).map((x, k) => ({ ...x, tipo: ids[k % ids.length] }));
    return alAzar() ? sortear(lista) : lista;
  };
  const plan = h('div.plan');
  const crear = h('button.b.pri', { type: 'submit' });
  let visto = ''; // el reparto que hay en pantalla
  function ver() {
    aMano.hidden = auto.checked;
    otraMezcla.parentNode.hidden = !alAzar();
    const lista = calcular();
    visto = JSON.stringify(lista);
    const porDia = Map.groupBy(lista, (x) => x.fecha);
    plan.replaceChildren(...(lista.length
      ? [...porDia].map(([f, xs]) => h('div', null, h('b', null, dia(f)), xs.map((x) => h('p', null, h('span', null, x.hora), h('span', null, nombre[x.tipo])))))
      : [h('span.sec', null, !orden.valor().length ? 'Marca al menos un tipo de reto.' : 'Indica cuántos retos y desde cuándo.')]));
    const n = lista.length;
    crear.textContent = etapa() === 1 ? (n === 1 ? 'Definir 1 reto' : `Definir los ${n} retos`) : n === 1 ? 'Crear 1 video' : `Crear los ${n} videos`;
    crear.disabled = !n;
  }
  const form = h('form.definir', {
    async onsubmit(e) {
      e.preventDefault();
      // mientras tanto se pudo ocupar un hueco, cambiar las horas o pasar una de ellas
      if (JSON.stringify(calcular()) !== visto) { ver(); return avisar('Los huecos libres cambiaron. Mira las fechas nuevas y vuelve a pulsar.', '--aviso'); }
      const [lista, et] = [calcular(), etapa()];
      crear.disabled = true;
      const r = await hacer('POST', 'pack', { etapa: et, huecos: lista }, et === 1 ? `Definiendo ${lista.length === 1 ? '1 reto' : `${lista.length} retos`}…` : 'Creación en marcha');
      if (!r) return ver();
      filtros.videos = et === 1 ? 'e1-sin-revisar' : 'todos';
      location.hash = '#/videos';
    },
  },
  h('div.form', { style: 'gap:20px' },
    h('section.tarjeta', null, h('h2', null, 'Cuántos'), campo(`Número de retos (de 1 a ${MAX})`, cuantos)),
    h('section.tarjeta', null, h('h2', null, 'Tipos y orden'), h('p.sec', null, 'Se turnan de arriba abajo y vuelven a empezar. Arrastra para cambiar el orden y desmarca los que no quieras.'), orden.nodo),
    h('section.tarjeta', null, h('h2', null, 'Reparto en los horarios'), reparto),
    h('section.tarjeta', null, h('h2', null, 'Cuándo se publican'),
      h('label.check', null, auto, 'Asignarlos a los próximos huecos libres'), aMano,
      h('p.mini', null, `Horas configuradas: ${E.config.horas.join(', ')}. `, h('a', { href: '#/ajustes' }, 'Cambiarlas en Ajustes'))),
    h('section.tarjeta', null, h('h2', null, 'Hasta qué etapa'), etapas)),
  h('div.vista', null, h('section.tarjeta', { 'aria-live': 'polite' }, h('h2', null, 'Así quedará'), plan), crear));
  orden.ver();
  return [h('div.cab', null, h('h1', null, 'Pack de videos'), h('a.b', { href: '#/videos' }, 'Volver a Videos')), form];
}
