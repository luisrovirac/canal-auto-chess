// Publica Reels en Instagram y en la página de Facebook (Graph API), subiendo el archivo local
// (Instagram: si falla la subida directa, con un enlace temporal; ver alojar.mjs).
// Con las claves del usuario actual: META_PAGE_ID, META_PAGE_TOKEN, IG_USER_ID (panel → Mi cuenta).
import fs from 'fs';
import { dormir, log } from '../lib/util.mjs';
import { archivo as enCarpeta } from '../lib/bd.mjs';
import { requerir } from '../lib/credenciales.mjs';
import { alojarTemporal } from './alojar.mjs';

const G = (cfg) => `https://graph.facebook.com/${cfg.metaApiVersion}`;

export async function graph(cfg, metodo, ruta, params = {}, cuerpo) {
  const [token] = requerir('META_PAGE_TOKEN');
  const url = new URL(`${G(cfg)}/${ruta}`);
  const qs = new URLSearchParams({ ...params, access_token: token });
  let r;
  if (metodo === 'GET') r = await fetch(`${url}?${qs}`);
  else if (cuerpo) {
    url.search = qs;
    r = await fetch(url, { method: metodo, body: cuerpo });
  } else r = await fetch(url, { method: metodo, body: qs });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(`Meta ${ruta} ${r.status}: ${d.error?.message ?? JSON.stringify(d).slice(0, 300)}`);
  return d;
}

async function subirBytes(urlSubida, archivo) {
  const [token] = requerir('META_PAGE_TOKEN');
  const datos = fs.readFileSync(archivo);
  const r = await fetch(urlSubida, {
    method: 'POST',
    headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(datos.length) },
    body: datos,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.success === false) throw new Error(`Meta subida ${r.status}: ${JSON.stringify(d).slice(0, 300)}`);
}

// Sube la portada como foto NO publicada de la página para obtener una URL pública (Instagram exige cover_url).
async function urlPortadaTemporal(cfg, item) {
  const [page] = requerir('META_PAGE_ID');
  const form = new FormData();
  form.append('source', new Blob([fs.readFileSync(enCarpeta(item.portada))], { type: 'image/png' }), 'portada.png');
  form.append('published', 'false');
  const { id } = await graph(cfg, 'POST', `${page}/photos`, {}, form);
  const { images } = await graph(cfg, 'GET', id, { fields: 'images' });
  return { id, url: images.sort((a, b) => b.width - a.width)[0].source };
}

// Crea el contenedor del Reel y espera a que Instagram lo procese (hasta 10 min). No publica.
async function contenedorInstagram(item, cfg, portada, videoUrl) {
  const [ig] = requerir('IG_USER_ID');
  const { id: cont, uri } = await graph(cfg, 'POST', `${ig}/media`, {
    media_type: 'REELS',
    ...(videoUrl ? { video_url: videoUrl } : { upload_type: 'resumable' }),
    caption: item.textos.caption,
    share_to_feed: String(cfg.plataformas.instagram.compartirEnFeed),
    ...(portada ? { cover_url: portada.url } : { thumb_offset: '1000' }),
  });
  if (!videoUrl) {
    try {
      await subirBytes(uri ?? `https://rupload.facebook.com/ig-api-upload/${cfg.metaApiVersion}/${cont}`, enCarpeta(item.video));
    } catch (e) {
      throw Object.assign(e, { subidaDirecta: true });
    }
  }
  for (let i = 0; ; i++) {
    const { status_code, status } = await graph(cfg, 'GET', cont, { fields: 'status_code,status' });
    if (status_code === 'FINISHED') return cont;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new Error(`Instagram procesado: ${status_code} ${status ?? ''}`);
    if (i > 60) throw new Error('Instagram tarda demasiado en procesar (se reintentará)');
    await dormir(10_000);
  }
}

// Deja el Reel listo para publicar. Con videoUrl usa ese enlace; si no, sube el archivo directamente y,
// si Meta lo rechaza (error 500 visto desde el 2026-12-22), lo aloja un momento en GitHub y pasa el enlace.
// Devuelve { cont, via, limpiar }; hay que llamar a limpiar() al terminar.
export async function prepararInstagram(item, cfg, { videoUrl } = {}) {
  let portada = null;
  let alojado = null;
  const limpiar = async () => {
    await alojado?.borrar();
    if (portada) await graph(cfg, 'DELETE', portada.id).catch(() => {});
  };
  try {
    portada = await urlPortadaTemporal(cfg, item);
  } catch (e) {
    log(`  (instagram: sin portada, se usa un fotograma: ${e.message})`);
  }
  try {
    if (videoUrl) return { cont: await contenedorInstagram(item, cfg, portada, videoUrl), via: 'enlace indicado', limpiar };
    try {
      return { cont: await contenedorInstagram(item, cfg, portada), via: 'subida directa', limpiar };
    } catch (e) {
      if (!e.subidaDirecta) throw e;
      log(`  (instagram: falló la subida directa, se usa un enlace temporal: ${e.message})`);
    }
    alojado = await alojarTemporal(enCarpeta(item.video));
    return { cont: await contenedorInstagram(item, cfg, portada, alojado.url), via: 'enlace temporal', limpiar };
  } catch (e) {
    await limpiar();
    throw e;
  }
}

export async function publicarInstagram(item, cfg, { videoUrl } = {}) {
  const [ig] = requerir('IG_USER_ID');
  const { cont, limpiar } = await prepararInstagram(item, cfg, { videoUrl });
  try {
    const { id } = await graph(cfg, 'POST', `${ig}/media_publish`, { creation_id: cont });
    const { permalink } = await graph(cfg, 'GET', id, { fields: 'permalink' }).catch(() => ({}));
    return { id, url: permalink };
  } finally {
    await limpiar();
  }
}

export async function publicarFacebook(item, cfg) {
  const [page] = requerir('META_PAGE_ID');
  const { video_id, upload_url } = await graph(cfg, 'POST', `${page}/video_reels`, { upload_phase: 'start' });
  await subirBytes(upload_url ?? `https://rupload.facebook.com/video-upload/${cfg.metaApiVersion}/${video_id}`, enCarpeta(item.video));
  await graph(cfg, 'POST', `${page}/video_reels`, {
    upload_phase: 'finish',
    video_id,
    video_state: 'PUBLISHED',
    description: item.textos.caption,
  });
  // portada (opcional; si Meta no la acepta para Reels, se queda el fotograma automático)
  try {
    const form = new FormData();
    form.append('source', new Blob([fs.readFileSync(enCarpeta(item.portada))], { type: 'image/png' }), 'portada.png');
    form.append('is_preferred', 'true');
    await graph(cfg, 'POST', `${video_id}/thumbnails`, {}, form);
  } catch (e) {
    log(`  (facebook: portada no aplicada: ${e.message})`);
  }
  // comprobar que terminó de procesarse (hasta 10 min); si sigue en proceso, se da por publicado igualmente
  for (let i = 0; i < 60; i++) {
    const { status } = await graph(cfg, 'GET', video_id, { fields: 'status' });
    if (status?.video_status === 'error') throw new Error(`Facebook procesado: ${JSON.stringify(status).slice(0, 300)}`);
    if (status?.video_status === 'ready' || status?.publishing_phase?.status === 'complete') break;
    await dormir(10_000);
  }
  return { id: video_id, url: `https://www.facebook.com/reel/${video_id}` };
}
