// Vista de métricas: qué funciona y qué no, para decidir horas, dificultad y tipo de reto.
import { E, h, $, NOMBRE, dia, filtros, hacer, pintar } from './app.js';

const PLATS = ['youtube', 'facebook', 'instagram']; // literal: app.js y este módulo se importan entre sí
const HORAS_MADURO = 48; // antes de 2 días un video no se compara: aún está acumulando vistas
const MIN_GRUPO = 5; // videos por grupo para atreverse a recomendar

const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const nk = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });
const cant = (v) => (v === undefined || v === null ? '—' : v >= 10_000 ? nk.format(v) : nf.format(v));
const pct = (v) => (v === undefined || v === null ? '—' : `${nf.format(v)} %`);
const media = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : undefined);
const suma = (l, k) => { const v = l.map((x) => x[k]).filter((x) => x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) : undefined; };

function verTooltip(ev, titulo, filas) {
  const t = $('#tooltip');
  t.replaceChildren(h('div.mini', null, titulo), ...filas.map(([v, n, c]) => h('div', null, c && h('i', { style: `background:var(${c})` }), h('b', null, v), n)));
  t.hidden = false;
  const r = ev.type === 'focus' ? ev.target.getBoundingClientRect() : { left: ev.clientX, top: ev.clientY, width: 0 };
  t.style.left = `${Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, r.left + r.width / 2 + 12))}px`;
  t.style.top = `${Math.max(8, r.top - t.offsetHeight - 10)}px`;
}
const quitarTooltip = () => { $('#tooltip').hidden = true; };
const conTooltip = (titulo, filas) => ({ tabindex: '0', onpointermove: (e) => verTooltip(e, titulo, filas), onfocus: (e) => verTooltip(e, titulo, filas), onpointerleave: quitarTooltip, onblur: quitarTooltip });

// Une las métricas de las plataformas elegidas en una fila por video.
function filasVideos(plats, desde) {
  const met = E.metricas?.videos ?? {};
  return E.items.flatMap((i) => {
    const pubs = plats.filter((p) => i.plataformas[p]?.estado === 'ok');
    if (!pubs.length) return [];
    const cuando = pubs.map((p) => new Date(i.plataformas[p].publicado)).sort((a, b) => a - b)[0];
    if (desde && cuando < desde) return [];
    const m = pubs.map((p) => met[i.id]?.[p]).filter(Boolean);
    const vistas = suma(m, 'vistas');
    const likes = suma(m, 'likes');
    const comentarios = suma(m, 'comentarios');
    const compartidos = suma(m, 'compartidos');
    const guardados = suma(m, 'guardados');
    const inter = [likes, comentarios, compartidos, guardados].filter((x) => x !== undefined);
    // retención media ponderada por vistas
    const ret = m.filter((x) => x.pctVisto !== undefined && x.vistas);
    const pesos = ret.reduce((s, x) => s + x.vistas, 0);
    return [{
      item: i, cuando, vistas, likes, comentarios, compartidos, seguidores: suma(m, 'seguidores'),
      retencion: pesos ? ret.reduce((s, x) => s + x.pctVisto * x.vistas, 0) / pesos : undefined,
      interaccion: vistas && inter.length ? (inter.reduce((a, b) => a + b, 0) / vistas) * 100 : undefined,
      porPlat: Object.fromEntries(pubs.map((p) => [p, met[i.id]?.[p]?.vistas])),
      maduro: new Date(E.ahora) - cuando >= HORAS_MADURO * 3_600_000 && vistas !== undefined,
    }];
  });
}

// ───────────────────────── gráfica: vistas nuevas por día ─────────────────────────
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...hijos) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
  el.append(...hijos);
  return el;
}
function escala(max) {
  const paso0 = Math.max(1, max / 4);
  const base = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 5, 10].map((x) => x * base).find((x) => x >= paso0);
  const n = Math.max(1, Math.ceil(max / paso));
  return Array.from({ length: n + 1 }, (_, i) => i * paso);
}
function vistasPorDia(plats, desde) {
  const serie = E.metricas?.serie ?? [];
  const out = [];
  for (let i = 1; i < serie.length; i++) {
    const [a, b] = [serie[i - 1], serie[i]];
    if (desde && new Date(`${b.fecha}T23:59:59`) < desde) continue;
    const v = Object.fromEntries(plats.map((p) => [p, Math.max(0, (b.totales[p] ?? 0) - (a.totales[p] ?? 0))]));
    out.push({ fecha: b.fecha, desde: a.fecha, v, total: plats.reduce((x, p) => x + v[p], 0) });
  }
  return out;
}
function columnas(datos, plats) {
  const [W, H, izq, abajo, arriba] = [900, 240, 48, 26, 10];
  const ticks = escala(Math.max(1, ...datos.map((d) => d.total)));
  const tope = ticks.at(-1);
  const y = (v) => arriba + (H - arriba - abajo) * (1 - v / tope);
  const banda = (W - izq) / datos.length;
  const ancho = Math.min(24, banda * 0.65);
  const cada = Math.ceil(datos.length / 10);
  const svg = s('svg', { class: 'g', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Vistas nuevas por día' });
  for (const t of ticks) svg.append(s('line', { class: 'rej', x1: izq, x2: W, y1: y(t), y2: y(t) }), s('text', { x: izq - 8, y: y(t) + 4, 'text-anchor': 'end' }, tope >= 10_000 ? nk.format(t) : nf.format(t)));
  datos.forEach((d, k) => {
    const x = izq + banda * k + (banda - ancho) / 2;
    let ac = 0;
    const conDatos = plats.filter((p) => d.v[p] > 0);
    conDatos.forEach((p, j) => {
      const y0 = y(ac);
      ac += d.v[p];
      const y1 = y(ac);
      const alto = Math.max(1, y0 - y1 - (j ? 2 : 0)); // 2 px de separación entre tramos
      const ultima = j === conDatos.length - 1;
      const r = ultima ? Math.min(4, alto, ancho / 2) : 0;
      const base = y1 + alto;
      svg.append(s('path', { d: `M${x} ${base}V${y1 + r}q0 ${-r} ${r} ${-r}H${x + ancho - r}q${r} 0 ${r} ${r}V${base}z`, style: `fill:var(--${p})` }));
    });
    if (k % cada === 0) svg.append(s('text', { x: x + ancho / 2, y: H - 6, 'text-anchor': 'middle' }, dia(d.fecha).replace(/^\S+\s/, '')));
    const titulo = `${dia(d.fecha)}${diasEntre(d.desde, d.fecha) > 1 ? ` (desde el ${dia(d.desde)})` : ''}`;
    const filas = [...plats.map((p) => [cant(d.v[p]), NOMBRE[p], `--${p}`]), ...(plats.length > 1 ? [[cant(d.total), 'total']] : [])];
    svg.append(s('rect', { class: 'toque', x: izq + banda * k, y: arriba, width: banda, height: H - arriba - abajo, fill: 'transparent', 'aria-label': `${titulo}: ${filas.map((f) => `${f[1]} ${f[0]}`).join(', ')}`, ...conTooltip(titulo, filas) }));
  });
  return svg;
}
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 86_400_000);

// ───────────────────────── comparativas ─────────────────────────
const franja = (r) => (r < 1400 ? 'Fácil (<1400)' : r < 1800 ? 'Media' : 'Difícil (≥1800)');
const FACTORES = [
  ['Hora programada', (f) => f.item.hora],
  ['Tipo de reto', (f) => f.item.reto],
  ['Dificultad', (f) => f.item.rating && franja(f.item.rating)],
  ['Día de la semana', (f) => f.cuando.toLocaleDateString('es', { weekday: 'long' })],
];
const ORDEN = ['Fácil (<1400)', 'Media', 'Difícil (≥1800)', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
function agrupar(filas, clave) {
  const g = new Map();
  for (const f of filas.filter((x) => x.maduro)) { const k = clave(f); if (k) g.set(k, [...(g.get(k) ?? []), f]); }
  return [...g].map(([k, l]) => ({ k, n: l.length, vistas: Math.round(media(l.map((f) => f.vistas))), retencion: media(l.map((f) => f.retencion).filter((x) => x !== undefined)) }))
    .sort((a, b) => ORDEN.indexOf(a.k) - ORDEN.indexOf(b.k) || a.k.localeCompare(b.k));
}
function conclusion(grupos) {
  const ok = grupos.filter((g) => g.n >= MIN_GRUPO).sort((a, b) => b.vistas - a.vistas);
  if (ok.length < 2) return `Aún no hay datos para decidir (hacen falta ${MIN_GRUPO} videos por grupo).`;
  const [mejor, peor] = [ok[0], ok.at(-1)];
  const dif = peor.vistas ? (mejor.vistas / peor.vistas - 1) * 100 : Infinity;
  if (dif < 25) return 'Sin diferencias claras.';
  return `De momento, mejor: ${mejor.k}${Number.isFinite(dif) ? `, con un ${nf.format(Math.round(dif))} % más de vistas que ${peor.k}` : ''}.`;
}
function comparativa(titulo, grupos) {
  const max = Math.max(1, ...grupos.map((g) => g.vistas));
  return h('section.tarjeta', null, h('h2', { style: 'margin-bottom:2px' }, titulo), h('p.mini', { style: 'margin-bottom:10px' }, conclusion(grupos)),
    grupos.map((g) => h('div.barra', conTooltip(g.k, [[cant(g.vistas), 'vistas de media'], [pct(g.retencion), 'del video visto'], [String(g.n), g.n === 1 ? 'video' : 'videos']]),
      h('span', null, g.k), h('span.pista', null, h('i', { style: `width:${(g.vistas / max) * 100}%` })), h('b', null, cant(g.vistas)))),
    h('details', null, h('summary', null, 'Ver tabla'), h('div.tabla', null, h('table', null,
      h('thead', null, h('tr', null, [titulo, 'Vistas (media)', '% visto', 'Videos'].map((t) => h('th', null, t)))),
      h('tbody', null, grupos.map((g) => h('tr', null, h('td', null, g.k), h('td', null, cant(g.vistas)), h('td', null, pct(g.retencion)), h('td', null, g.n))))))));
}

// ───────────────────────── vista ─────────────────────────
const COLUMNAS = [
  ['cuando', 'Publicado', (f) => f.cuando.toLocaleDateString('es', { day: 'numeric', month: 'short' })],
  ['vistas', 'Vistas', (f) => cant(f.vistas)],
  ['retencion', '% visto', (f) => pct(f.retencion)],
  ['interaccion', 'Interacción', (f) => pct(f.interaccion)],
  ['likes', 'Me gusta', (f) => cant(f.likes)],
  ['comentarios', 'Coment.', (f) => cant(f.comentarios)],
  ['compartidos', 'Compart.', (f) => cant(f.compartidos)],
  ['seguidores', 'Seguidores', (f) => cant(f.seguidores)],
];

export function vistaMetricas() {
  const m = E.metricas;
  const plats = filtros.plataforma === 'todas' ? PLATS : [filtros.plataforma];
  let desde = null;
  if (filtros.dias !== 'todo') { desde = new Date(E.ahora); desde.setDate(desde.getDate() - +filtros.dias); }
  const filas = filasVideos(plats, desde);
  const conDatos = filas.filter((f) => f.vistas !== undefined);
  const ocupado = E.tareas.some((t) => t.id === 'metricas' && ['espera', 'marcha'].includes(t.estado));

  const selector = (clave, lista, nombre) => h('select', { style: 'width:auto', 'aria-label': nombre, onchange(e) { filtros[clave] = e.target.value; e.target.blur(); pintar(); } }, lista.map(([v, t]) => h('option', { value: v, selected: v === filtros[clave] }, t)));
  const cab = [
    h('div.cab', null, h('h1', null, 'Métricas'), h('span.mini', null, m?.actualizado ? `Actualizadas ${new Date(m.actualizado).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}` : ''),
      h('button.b', { disabled: ocupado, async onclick() { if (await hacer('POST', 'metricas', {}, 'Descargando métricas…')) pintar(); } }, ocupado ? 'Actualizando…' : 'Actualizar')),
    h('div.fila', null, selector('dias', [['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['todo', 'Todo']], 'Periodo'), selector('plataforma', [['todas', 'Todas las plataformas'], ...PLATS.map((p) => [p, NOMBRE[p]])], 'Plataforma')),
    ...Object.entries(m?.errores ?? {}).map(([p, e]) => h('div.aviso', { style: '--t: var(--aviso)' }, h('div', null, h('b', null, `${NOMBRE[p]}: `), e))),
  ];
  if (!conDatos.length) {
    const hay = E.items.some((i) => Object.values(i.plataformas).some((p) => p.estado === 'ok'));
    return [...cab, h('div.tarjeta.vacio-msg', null,
      h('h2', null, filas.length ? 'Las métricas aún no han llegado' : hay ? 'Sin publicaciones con estos filtros' : 'Todavía no hay nada publicado'),
      h('p', null, filas.length ? 'YouTube tarda de 1 a 3 días, e Instagram hasta 48 horas. Prueba a actualizar más tarde.' : hay ? 'Amplía el periodo o elige otra plataforma.' : 'Cuando salgan los primeros videos verás aquí qué hora, dificultad y tipo de reto funcionan mejor.'))];
  }

  const total = (k) => suma(conDatos, k);
  const ret = conDatos.filter((f) => f.retencion !== undefined && f.vistas);
  const pesos = ret.reduce((x, f) => x + f.vistas, 0);
  const inter = conDatos.filter((f) => f.interaccion !== undefined);
  const vistasInter = inter.reduce((x, f) => x + f.vistas, 0);
  const cifra = (t, v, nota) => h('div.tarjeta.cifra', null, h('span.sec', null, t), h('b', null, v), h('span.mini', null, nota));
  const cuentas = plats.filter((p) => m?.cuentas?.[p]?.seguidores !== undefined);

  const porDia = vistasPorDia(plats, desde);
  const orden = [...filas].sort((a, b) => ((a[filtros.orden] ?? -1) - (b[filtros.orden] ?? -1)) * (filtros.asc ? 1 : -1));
  return [
    ...cab,
    h('div.cifras', null,
      cifra('Vistas', cant(total('vistas')), `${conDatos.length} ${conDatos.length === 1 ? 'video publicado' : 'videos publicados'} en el periodo`),
      cifra('Vistas por video', cant(Math.round(media(conDatos.map((f) => f.vistas)))), 'media'),
      cifra('Parte del video vista', pct(pesos ? ret.reduce((x, f) => x + f.retencion * f.vistas, 0) / pesos : undefined), 'media; más del 100 % = lo repiten'),
      cifra('Interacción', pct(vistasInter ? inter.reduce((x, f) => x + f.interaccion * f.vistas, 0) / vistasInter : undefined), 'me gusta, comentarios, compartidos y guardados'),
      cifra('Seguidores ganados', cant(total('seguidores')), 'YouTube y Facebook los dan por video'),
      ...cuentas.map((p) => cifra(`Seguidores en ${NOMBRE[p]}`, cant(m.cuentas[p].seguidores), 'total de la cuenta'))),
    h('div.graf', null,
      h('section.tarjeta.todo', null, h('div.fila', { style: 'margin-bottom:12px' }, h('h2', { style: 'margin-right:auto' }, 'Vistas nuevas por día'),
        plats.length > 1 && h('div.leyenda', null, plats.map((p) => h('span', null, h('i', { style: `background:var(--${p})` }), NOMBRE[p])))),
      porDia.length ? [columnas(porDia, plats), h('details', null, h('summary', null, 'Ver tabla'), h('div.tabla', null, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Día'), plats.map((p) => h('th', null, NOMBRE[p])), h('th', null, 'Total'))),
        h('tbody', null, [...porDia].reverse().map((d) => h('tr', null, h('td', null, dia(d.fecha)), plats.map((p) => h('td', null, cant(d.v[p]))), h('td', null, cant(d.total))))))))]
        : h('p.sec', null, 'Hacen falta al menos dos días de datos. Se guarda una foto cada día que se actualizan las métricas.')),
      FACTORES.map(([t, k]) => [t, agrupar(filas, k)]).filter(([, g]) => g.length).map(([t, g]) => comparativa(t, g))),
    h('p.mini', null, `Las comparativas muestran la media de vistas por video y solo cuentan videos con más de ${HORAS_MADURO} horas publicados.`),
    h('section.tarjeta', null, h('h2', null, 'Video a video'), h('div.tabla', null, h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Video'), COLUMNAS.map(([k, t]) => h('th', { 'aria-sort': filtros.orden === k ? (filtros.asc ? 'ascending' : 'descending') : 'none' },
        h('button', { onclick() { filtros.asc = filtros.orden === k && !filtros.asc; filtros.orden = k; pintar(); } }, t, filtros.orden === k ? (filtros.asc ? ' ↑' : ' ↓') : ''))))),
      h('tbody', null, orden.map((f) => h('tr', null, h('td.largo', null, h('a', { href: `#/videos/${f.item.id}` }, f.item.id), ` ${f.item.textos.titulo}`), COLUMNAS.map(([, , v]) => h('td', null, v(f))))))))),
  ];
}
