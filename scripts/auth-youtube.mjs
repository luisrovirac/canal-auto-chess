// Autoriza el canal de YouTube una sola vez y guarda YT_REFRESH_TOKEN en .env.
//   1. Pon YT_CLIENT_ID y YT_CLIENT_SECRET en .env (cliente OAuth de tipo "App de escritorio").
//   2. pnpm auth:youtube  → abre la URL que imprime, acepta con la cuenta del canal.
// En un servidor sin navegador: hazlo en tu PC y copia las líneas YT_* del .env al servidor.
import http from 'http';
import { cargarEnv, guardarEnv, requerirEnv } from './lib/util.mjs';

cargarEnv();
const [id, secret] = requerirEnv('YT_CLIENT_ID', 'YT_CLIENT_SECRET');
const PUERTO = 8765;
const redirect = `http://127.0.0.1:${PUERTO}`;
const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: id,
  redirect_uri: redirect,
  response_type: 'code',
  scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly',
  access_type: 'offline',
  prompt: 'consent',
});

console.log('\nAbre esta URL en el navegador e inicia sesión con la cuenta del canal:\n\n' + url + '\n');

const server = http.createServer(async (req, res) => {
  const code = new URL(req.url, redirect).searchParams.get('code');
  if (!code) return res.end('Esperando autorización…');
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
    });
    const d = await r.json();
    if (!d.refresh_token) throw new Error(JSON.stringify(d));
    guardarEnv({ YT_REFRESH_TOKEN: d.refresh_token });
    const ch = await (await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: { Authorization: `Bearer ${d.access_token}` } })).json();
    const nombre = ch.items?.[0]?.snippet?.title ?? (ch.error ? `(no se pudo leer el canal: ${ch.error.errors?.[0]?.reason ?? ch.error.message})` : '(sin canal)');
    res.end(`Listo: canal "${nombre}" autorizado. Puedes cerrar esta pestana.`);
    console.log(`✓ Autorizado el canal "${nombre}". YT_REFRESH_TOKEN guardado en .env`);
  } catch (e) {
    res.end('Error: ' + e.message);
    console.error('✗', e.message);
  }
  server.close();
});
server.listen(PUERTO, '127.0.0.1');
