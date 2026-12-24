// Sustituye fetch en los procesos de prueba: nada sale a internet. Anota cada llamada en RED_FALSA_LOG.
//   node --import ./pruebas/red-falsa.mjs scripts/publicar.mjs
import fs from 'fs';
const ok = (d, cab) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json', ...cab } });
globalThis.fetch = async (url, o = {}) => {
  const u = String(url);
  const cuerpo = o.body instanceof URLSearchParams ? String(o.body) : '';
  fs.appendFileSync(process.env.RED_FALSA_LOG, JSON.stringify({ metodo: o.method ?? 'GET', url: u, cuerpo, auth: o.headers?.Authorization ?? '' }) + '\n');
  if (process.env.RED_FALSA_MORIR && u.includes(process.env.RED_FALSA_MORIR)) process.exit(9); // muere a mitad de una publicación
  if (u.includes('oauth2.googleapis.com')) return ok({ access_token: `acceso-${new URLSearchParams(cuerpo).get('refresh_token')}` });
  if (u.includes('uploadType=resumable')) return ok({}, { location: 'https://subida.falsa/yt' });
  if (u.startsWith('https://subida.falsa')) return ok({ id: 'video-falso', status: { privacyStatus: 'public' } });
  if (u.includes('youtubeanalytics.googleapis.com')) return new Response(JSON.stringify({ error: { message: 'deshabilitada', errors: [{ reason: 'accessNotConfigured' }] } }), { status: 403 });
  if (u.includes('/youtube/v3/videos?')) return ok({ items: [{ id: 'video-falso', statistics: { viewCount: '123', likeCount: '4', commentCount: '0' } }] });
  return new Response(JSON.stringify({ error: { message: 'red falsa' } }), { status: 400 });
};
