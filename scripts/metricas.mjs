// Descarga las métricas de los videos publicados de cada cuenta (las muestra el panel).
//   pnpm metricas        → pensado para cron, 1–4 veces al día. Con --usuario correo, solo esa cuenta.
// Una plataforma que falla no afecta a las demás y conserva sus últimos datos.
import { log, fechaLocal } from './lib/util.mjs';
import { conCandado, conUsuario, dato, escribir, guardarDato, leer } from './lib/bd.mjs';
import { comando, usuarioPedido } from './lib/cli.mjs';
import { cargarCredenciales, requerir } from './lib/credenciales.mjs';
import { usuariosActivos } from './lib/usuarios.mjs';
import { config, leerCola } from './lib/cola.mjs';
import { tokenYouTube } from './pub/youtube.mjs';
import { graph } from './pub/meta.mjs';

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const redondear = (v) => (num(v) === undefined ? undefined : +v.toFixed(1));
const retencion = (seg, total) => (num(seg) !== undefined && total ? redondear((seg / total) * 100) : undefined);

// Primero YouTube Analytics (todo, con 1–3 días de retraso); si falla, lo básico de la Data API.
async function youtube(videos) {
  const token = await tokenYouTube();
  try { return await youtubeAnalytics(videos, token); } catch (e) {
    let basico;
    try { basico = await youtubeBasico(videos, token); } catch (e2) {
      log(`  youtube, respaldo: ${e2.message}`);
      throw e; // lo que hay que arreglar es Analytics
    }
    return { videos: basico, aviso: `${e.message} Mientras tanto solo se actualizan vistas, me gusta y comentarios.` };
  }
}

// Data API v3: 1 unidad de cuota por cada 50 videos.
async function youtubeBasico(videos, token) {
  const out = {};
  for (let i = 0; i < videos.length; i += 50) {
    const lote = videos.slice(i, i + 50);
    const q = new URLSearchParams({ part: 'statistics', id: lote.map((v) => v.ref).join(','), maxResults: '50' });
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    const d = await r.json();
    if (!r.ok) throw new Error(`YouTube Data ${r.status}: ${d.error?.message?.slice(0, 200)}`);
    for (const { id, statistics: e = {} } of d.items ?? []) {
      const v = lote.find((x) => x.ref === id);
      const n = (x) => (x === undefined ? undefined : Number(x)); // vienen como texto
      if (v) out[v.id] = { vistas: n(e.viewCount), likes: n(e.likeCount), comentarios: n(e.commentCount) };
    }
  }
  return out;
}

async function youtubeAnalytics(videos, token) {
  const out = {};
  const desde = videos.map((v) => v.publicado.slice(0, 10)).sort()[0];
  for (let i = 0; i < videos.length; i += 200) {
    const lote = videos.slice(i, i + 200);
    const q = new URLSearchParams({
      ids: 'channel==MINE', startDate: desde, endDate: fechaLocal(), dimensions: 'video',
      metrics: 'views,likes,comments,shares,averageViewDuration,averageViewPercentage,subscribersGained',
      filters: `video==${lote.map((v) => v.ref).join(',')}`,
    });
    const r = await fetch(`https://youtubeanalytics.googleapis.com/v2/reports?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    const d = await r.json();
    if (!r.ok) {
      if (d.error?.errors?.[0]?.reason === 'accessNotConfigured') {
        const proyecto = requerir('YT_CLIENT_ID')[0].match(/^\d+(?=-)/)?.[0]; // el id de cliente empieza por el número del proyecto
        throw new Error(`Falta habilitar "YouTube Analytics API" en Google Cloud: https://console.cloud.google.com/apis/library/youtubeanalytics.googleapis.com${proyecto ? `?project=${proyecto}` : ''} .`);
      }
      if (r.status === 401 || r.status === 403) throw new Error(`Sin permiso para leer métricas: vuelve a conectar YouTube en Mi cuenta. (${d.error?.message?.slice(0, 160)})`);
      throw new Error(`YouTube Analytics ${r.status}: ${d.error?.message?.slice(0, 200)}`);
    }
    const col = d.columnHeaders.map((c) => c.name);
    for (const fila of d.rows ?? []) {
      const f = Object.fromEntries(col.map((c, k) => [c, fila[k]]));
      const v = lote.find((x) => x.ref === f.video);
      if (!v) continue;
      out[v.id] = {
        vistas: f.views, likes: f.likes, comentarios: f.comments, compartidos: f.shares, seguidores: f.subscribersGained,
        segMedio: redondear(f.averageViewDuration), pctVisto: redondear(f.averageViewPercentage),
      };
    }
  }
  return { videos: out };
}

async function porVideo(videos, leer) {
  const out = {};
  const fallos = [];
  for (const v of videos) {
    try { out[v.id] = await leer(v); } catch (e) { fallos.push(`${v.id}: ${e.message}`); }
  }
  if (fallos.length === videos.length) throw new Error(fallos[0]);
  return { videos: out, aviso: fallos.length ? `${fallos.length} video(s) sin leer. ${fallos[0]}` : undefined };
}

const valores = (d) => Object.fromEntries((d.data ?? []).map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value]));

async function instagram(videos, cfg) {
  const res = await porVideo(videos, async (v) => {
    const m = valores(await graph(cfg, 'GET', `${v.ref}/insights`, { metric: 'views,reach,likes,comments,saved,shares,ig_reels_avg_watch_time' }));
    const seg = num(m.ig_reels_avg_watch_time) === undefined ? undefined : m.ig_reels_avg_watch_time / 1000; // viene en ms
    return {
      vistas: m.views, alcance: m.reach, likes: m.likes, comentarios: m.comments, guardados: m.saved, compartidos: m.shares,
      segMedio: redondear(seg), pctVisto: retencion(seg, v.segundos),
    };
  });
  const c = await graph(cfg, 'GET', requerir('IG_USER_ID')[0], { fields: 'followers_count' }).catch(() => ({}));
  return { ...res, seguidores: c.followers_count };
}

async function facebook(videos, cfg) {
  const res = await porVideo(videos, async (v) => {
    const m = valores(await graph(cfg, 'GET', `${v.ref}/video_insights`)); // sin `metric` devuelve todas las disponibles
    const s = await graph(cfg, 'GET', v.ref, { fields: 'likes.limit(0).summary(true),comments.limit(0).summary(true)' }).catch(() => ({}));
    const seg = num(m.post_video_avg_time_watched) === undefined ? undefined : m.post_video_avg_time_watched / 1000; // viene en ms
    const social = m.post_video_social_actions;
    return {
      vistas: num(m.fb_reels_total_plays) ?? num(m.blue_reels_play_count),
      alcance: num(m.post_impressions_unique), seguidores: num(m.post_video_followers),
      likes: num(s.likes?.summary?.total_count), comentarios: num(s.comments?.summary?.total_count) ?? num(social?.COMMENT),
      compartidos: num(social?.SHARE),
      segMedio: redondear(seg), pctVisto: retencion(seg, v.segundos),
    };
  });
  const c = await graph(cfg, 'GET', requerir('META_PAGE_ID')[0], { fields: 'followers_count' }).catch(() => ({}));
  return { ...res, seguidores: c.followers_count };
}

const FUENTES = { youtube, facebook, instagram };

async function actualizar() {
  await cargarCredenciales();
  const { cfg, cola, met } = await leer(() => ({ cfg: config(), cola: leerCola(), met: dato('ajustes', 'metricas') ?? { videos: {}, serie: [], cuentas: {}, errores: {} } }));
  let leidas = 0;
  for (const [p, leerDe] of Object.entries(FUENTES)) {
    const publicados = cola
      .filter((i) => i.plataformas[p]?.estado === 'ok' && i.plataformas[p].id)
      .map((i) => ({ id: i.id, ref: i.plataformas[p].id, publicado: i.plataformas[p].publicado, segundos: i.segundos }));
    if (!publicados.length) { delete met.errores[p]; continue; }
    try {
      const { videos, seguidores, aviso } = await leerDe(publicados, cfg);
      for (const [id, m] of Object.entries(videos)) {
        const nuevos = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== null));
        (met.videos[id] ??= {})[p] = { ...met.videos[id][p], ...nuevos }; // lo que hoy no llegó conserva su último valor
      }
      if (seguidores !== undefined) met.cuentas[p] = { seguidores };
      if (aviso) met.errores[p] = aviso;
      else delete met.errores[p];
      leidas++;
      log(`✓ ${p}: ${Object.keys(videos).length}/${publicados.length} videos`);
    } catch (e) {
      met.errores[p] = e.message;
      log(`✗ ${p}: ${e.message}`);
    }
  }
  if (leidas) {
    // foto del día: vistas acumuladas por video y plataforma (de ahí sale la gráfica de vistas por día)
    const totales = {};
    for (const v of Object.values(met.videos)) for (const [p, m] of Object.entries(v)) totales[p] = (totales[p] ?? 0) + (m.vistas ?? 0);
    const hoy = fechaLocal();
    met.serie = [...met.serie.filter((s) => s.fecha !== hoy), { fecha: hoy, totales }];
    met.actualizado = new Date().toISOString();
  }
  await escribir(() => guardarDato('ajustes', 'metricas', met));
  if (!leidas && !Object.keys(met.errores).length) log('Todavía no hay videos publicados: nada que medir.');
}

await comando(async () => {
  const uid = await usuarioPedido();
  for (const u of await usuariosActivos()) {
    if (uid && u.id !== uid) continue;
    try { await conUsuario(u.id, () => conCandado('metricas', actualizar)); } catch (e) {
      log(`Error (${u.correo}): ${e.message}`);
      process.exitCode = 1;
    }
  }
});
