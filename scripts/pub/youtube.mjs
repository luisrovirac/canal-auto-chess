// Sube un Short a YouTube (Data API v3, subida resumible).
// Con las claves del usuario actual: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN (panel → Mi cuenta).
import fs from 'fs';
import { archivo as enCarpeta } from '../lib/bd.mjs';
import { requerir } from '../lib/credenciales.mjs';

export async function tokenYouTube() {
  const [id, secret, refresh] = requerir('YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`YouTube OAuth: ${d.error} ${d.error_description ?? ''}`);
  return d.access_token;
}

export async function publicarYouTube(item, cfg, { privado } = {}) {
  const token = await tokenYouTube();
  const video = fs.readFileSync(enCarpeta(item.video));
  const privacidad = privado ? 'private' : cfg.plataformas.youtube.privacidad;
  const meta = {
    snippet: {
      title: item.textos.titulo,
      description: item.textos.descripcion,
      tags: item.textos.tags,
      categoryId: cfg.plataformas.youtube.categoria,
      defaultLanguage: 'es',
      defaultAudioLanguage: 'es',
    },
    status: { privacyStatus: privacidad, selfDeclaredMadeForKids: false },
  };
  const ini = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(video.length),
      'X-Upload-Content-Type': 'video/mp4',
    },
    body: JSON.stringify(meta),
  });
  if (!ini.ok) throw new Error(`YouTube inicio ${ini.status}: ${(await ini.text()).slice(0, 300)}`);
  const url = ini.headers.get('location');

  const sub = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: video });
  const d = await sub.json();
  if (!sub.ok) throw new Error(`YouTube subida ${sub.status}: ${JSON.stringify(d).slice(0, 300)}`);

  const res = { id: d.id, url: `https://youtube.com/shorts/${d.id}`, privacidad: d.status?.privacyStatus };
  if (d.status?.privacyStatus !== privacidad) {
    res.aviso = `YouTube lo dejó en "${d.status?.privacyStatus}" en vez de "${privacidad}": el proyecto de Google Cloud necesita la auditoría de la API.`;
  }
  return res;
}
