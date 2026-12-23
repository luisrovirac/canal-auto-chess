// Etapa 1: definir un reto eligiendo a mano lo que se quiera (tipo, posición, textos, portada…). Lo demás sale al azar.
import { E, h, avisar, campo, dia, filtros, hacer, huecosLibres, opciones, pedir, rangoDificultad, selectorHueco, selectorTipo, separarJugadas } from './app.js';
import { elegirPortada, muestra } from './portadas.js';

const OTRO = '*'; // «Escribir otro»

export async function vistaDefinir(hueco) {
  const datos = await pedir('GET', 'opciones');
  const [fecha, hora] = hueco?.split('_') ?? [E.siguienteHueco?.fecha, E.siguienteHueco?.hora];
  const cuando = selectorHueco(fecha, hora, true);
  const cuantos = h('input', { type: 'number', min: 1, max: 28, step: 1, value: '1', required: true, oninput: () => verPlan() });
  const cuantosSon = () => (origen.value === 'propia' ? 1 : Math.min(28, Math.max(1, Math.floor(+cuantos.value) || 1)));
  // Los huecos que se van a llenar: los libres desde la fecha y la hora elegidas. Con un solo reto, la hora elegida es exacta.
  const huecos = () => {
    const v = cuando.valor();
    const n = cuantosSon();
    if (!v.fecha) return [];
    if (n === 1 && v.hora) return [v];
    return huecosLibres(v, n);
  };
  const plan = h('div.mini');
  const verPlan = () => {
    const n = cuantosSon();
    const porDia = new Map();
    for (const x of huecos()) porDia.set(x.fecha, [...(porDia.get(x.fecha) ?? []), x.hora]);
    plan.replaceChildren(...(n > 1 ? [h('p', null, 'Llena los huecos libres desde esa fecha y hora, sin mover los que ya están ocupados:')] : []),
      ...[...porDia].map(([f, horas]) => h('p', null, h('b', { style: 'font-weight:500' }, dia(f)), `: ${horas.join(', ')}`)),
      ...(n > 1 ? [h('p', { style: 'margin-top:6px' }, `Cada reto lleva un puzzle distinto. Lo que elijas a mano (gancho, portada…) se repite en los ${n}; lo que dejes al azar varía.`)] : []));
    definir.textContent = n > 1 ? `Definir los ${n} retos` : 'Definir el reto';
    deUnaVez.textContent = n > 1 ? `Definir y crear los ${n} videos` : 'Definir y crear el video';
    notaDefinir.textContent = `${n > 1 ? 'Los deja' : 'Lo deja'} en la etapa 1 para que ${n > 1 ? 'los' : 'lo'} revises. No gasta ElevenLabs.`;
    notaVideo.textContent = `Hace las dos etapas seguidas: tarda unos minutos y gasta unos 600 caracteres de ElevenLabs${n > 1 ? ' por cada uno' : ''}.`;
  };
  const primero = E.tipos.find((t) => t.activo) ?? E.tipos[0];
  const reto = selectorTipo(primero.id, { azar: true, alCambiar: () => verElementos() });
  const rango = rangoDificultad();

  // posición: del banco o propia
  const origen = h('select', { onchange: () => verOrigen() }, opciones([['banco', 'Un puzzle nuevo de Lichess'], ['propia', 'Una posición mía']], 'banco'));
  const fen = h('input', { placeholder: 'r1b1k2r/pp4pp/… w kq - 0 1', maxLength: 100 });
  const sol = h('input', { placeholder: 'Bb5+ Bd7 Qf7+ Kd8 Qxd7#' });
  const rating = h('input', { type: 'number', min: 0, max: 4000, placeholder: 'Opcional' });
  const deBanco = h('div.form', null, campo('Número de jugadas', reto.jugadas), rango.nodo);
  const mia = h('div.form', null, campo('Posición (FEN)', fen), campo('Solución, en notación inglesa', sol), campo('Dificultad', rating));
  const verOrigen = () => {
    const propia = origen.value === 'propia';
    deBanco.hidden = propia;
    mia.hidden = !propia;
    fen.required = sol.required = propia;
    deUnaVez.disabled = propia;
    cuantos.disabled = propia; // una posición propia es un solo reto
    verPlan();
  };

  // elementos: un desplegable por grupo con «Al azar», las opciones de ese tipo y «Escribir otro»
  const segundos = h('input', { type: 'number', min: 3, max: 30, step: 1, placeholder: '10' });
  const portada = { variante: '', pieza: '', color: '' };
  const img = h('img', { alt: 'Muestra de la portada' });
  const nota = h('p.mini');
  const verMuestra = () => {
    img.src = muestra(datos.portadas, portada);
    nota.textContent = Object.values(portada).some((x) => !x) ? 'Muestra con textos de ejemplo. Lo que dejes al azar puede salir distinto.' : 'Muestra de la portada elegida, con textos de ejemplo.';
  };
  let elegidos = {}; // clave → control del grupo
  const control = (g) => {
    const lista = g.opciones.filter((o) => o.activa && (!o.tipos || o.tipos.includes(reto.tipo.value)));
    const libre = h(g.max > 130 ? 'textarea' : 'input', { maxLength: g.max, hidden: true, 'aria-label': `${g.nombre}: texto propio`, placeholder: 'Escribe el texto' });
    const sel = h('select', { onchange() { libre.hidden = sel.value !== OTRO; libre.required = !libre.hidden; if (!libre.hidden) libre.focus(); } },
      opciones([['', `Al azar (${lista.length})`], ...lista.map((o) => [o.id, o.ejemplo.replace(/\s+/g, ' ').slice(0, 140)]), ...(g.agregar ? [[OTRO, 'Escribir otro…']] : [])], ''));
    elegidos[g.clave] = () => (sel.value === OTRO ? { texto: libre.value } : sel.value ? { id: sel.value } : null);
    return h('div', { style: 'display:grid;gap:6px' }, campo(g.nombre, sel), libre);
  };
  const UNO = { gancho: 'Gancho', mensaje: 'Mensaje', bando: 'Quién juega', intro: 'Intro', cierre: 'Cierre', remate: 'Rótulo final', portada: 'Texto de la portada', 'pub.titulo': 'Título de YouTube', 'pub.pregunta': 'Pregunta al público' };
  const grupos = datos.grupos.filter((g) => g.elegir && !g.clave.startsWith('portada.')).map((g) => ({ ...g, nombre: UNO[g.clave] ?? g.nombre }));
  const cajas = h('div.form', { style: 'gap:20px' });
  const verElementos = () => {
    elegidos = {};
    if (!reto.tipo.value) return cajas.replaceChildren(h('section.tarjeta', null, h('h2', null, 'Textos y portada'), h('p.sec', null, 'Con el tipo al azar, todo lo demás también sale al azar. Elige un tipo para escoger el gancho, la portada y los demás elementos.')));
    const de = (s) => grupos.filter((g) => g.seccion === s).map(control);
    cajas.replaceChildren(
      h('section.tarjeta', null, h('h2', null, 'Textos del reto'), h('p.mini', null, 'Los ejemplos llevan datos de muestra (blancas, 2 jugadas); el reto usará los suyos.'), h('div.dos', null, de('Reto')), campo('Cuenta atrás (segundos)', segundos)),
      h('section.tarjeta', null, h('h2', null, 'Portada'), de('Portada'), elegirPortada(datos.portadas, portada, verMuestra, true)),
      h('section.tarjeta', null, h('h2', null, 'Pistas y publicación'), h('div.dos', null, de('Pistas'), de('Publicación'))));
  };

  const eleccion = () => {
    const r = Object.fromEntries(Object.entries(elegidos).map(([k, f]) => [k, f()]).filter(([, v]) => v));
    if (reto.tipo.value) for (const [k, v] of Object.entries({ 'portada.estilo': portada.variante, 'portada.pieza': portada.pieza, 'portada.color': portada.color })) if (v) r[k] = { id: v };
    return r;
  };
  async function lanzar(conVideo) {
    if (!form.reportValidity()) return;
    const lista = huecos();
    if (!lista.length) return avisar('No hay huecos libres desde esa fecha', '--aviso');
    const cuerpo = { ...lista[0], ...reto.valor(), eleccion: eleccion(), segundos: reto.tipo.value ? +segundos.value || undefined : undefined };
    const propia = origen.value === 'propia';
    if (propia) {
      Object.assign(cuerpo, { jugadas: undefined, fen: fen.value, solucion: separarJugadas(sol.value), rating: +rating.value || undefined });
    } else Object.assign(cuerpo, rango.valor());
    for (const b of botones) b.disabled = true;
    if (conVideo || lista.length > 1) {
      if (await hacer('POST', 'generar', { ...cuerpo, huecos: lista, soloDefinir: !conVideo }, conVideo ? 'Creación en marcha' : `Definiendo ${lista.length} retos…`)) {
        filtros.videos = conVideo ? 'todos' : 'e1-sin-revisar';
        location.hash = '#/videos';
      }
    } else {
      const r = await hacer('POST', 'videos', cuerpo, 'Reto definido. Revísalo aquí.');
      if (r) location.hash = `#/videos/${r.id}`;
    }
    for (const b of botones) b.disabled = false;
    verOrigen();
  }
  const definir = h('button.b.pri', { type: 'submit' }, 'Definir el reto');
  const deUnaVez = h('button.b', { type: 'button', onclick: () => lanzar(true) }, 'Definir y crear el video');
  const botones = [definir, deUnaVez];
  const notaDefinir = h('p.mini');
  const notaVideo = h('p.mini');
  const form = h('form.definir', { onsubmit(e) { e.preventDefault(); lanzar(false); } },
    h('div.form', { style: 'gap:20px' },
      h('section.tarjeta', null, h('h2', null, 'Reto'), h('div.dos', null, campo('Tipo de reto', reto.tipo), campo('Cuántos retos', cuantos)), campo('Posición', origen), deBanco, mia),
      cajas,
      h('section.tarjeta.form', { oninput: verPlan }, h('h2', { style: 'margin:0' }, 'Cuándo se publica'), cuando.nodo, plan)),
    h('div.vista', null, img, nota, definir, notaDefinir, deUnaVez, notaVideo));
  verElementos();
  verOrigen();
  verMuestra();
  return [h('div.cab', null, h('h1', null, 'Etapa 1 · Definir un reto'), hueco && h('span.sec', null, `${dia(fecha, true)}, ${hora}`)), h('p.sec', null, 'Elige lo que quieras; lo que dejes «Al azar» sale de las opciones activas. Después podrás cambiarlo todo en el formulario del reto.'), form];
}
