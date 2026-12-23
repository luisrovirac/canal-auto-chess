// Conecta las redes del usuario actual con SUS apps de Google y Meta, y guarda los tokens cifrados.
import { configBase } from '../lib/util.mjs';
import { cargarCredenciales, guardarCredenciales, requerir, FORMATO } from '../lib/credenciales.mjs';

const fallo = (m, codigo = 400) => Object.assign(new Error(m), { codigo });
const ESPERA = () => AbortSignal.timeout(30_000);

// ───────────────────────── YouTube ─────────────────────────
export async function urlYouTube(redirect, state) {
  await cargarCredenciales();
  const [client_id] = requerir('YT_CLIENT_ID', 'YT_CLIENT_SECRET');
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id, redirect_uri: redirect, response_type: 'code', state,
    scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly',
    access_type: 'offline', prompt: 'consent',
  });
}
export async function terminarYouTube(code, redirect) {
  await cargarCredenciales();
  const [client_id, client_secret] = requerir('YT_CLIENT_ID', 'YT_CLIENT_SECRET');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: ESPERA(),
    body: new URLSearchParams({ code, client_id, client_secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.refresh_token) throw fallo(`Google no dio el permiso: ${d.error_description ?? d.error ?? 'respuesta sin token'}`);
  await guardarCredenciales({ YT_REFRESH_TOKEN: d.refresh_token });
}

// ───────────────────────── Facebook + Instagram ─────────────────────────
const PUBLICAR = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
const METRICAS = ['read_insights', 'pages_manage_engagement', 'instagram_manage_insights'];
// `token`: de usuario, corto, del Graph API Explorer. No se guarda: se cambia por el de la página, que no caduca.
export async function conectarMeta({ token, pagina }) {
  if (typeof token !== 'string' || !FORMATO.META_PAGE_TOKEN.test(token.trim())) throw fallo('Pega el token de usuario del Graph API Explorer');
  await cargarCredenciales();
  const [appId, appSecret] = requerir('META_APP_ID', 'META_APP_SECRET');
  const get = async (ruta, params) => {
    const r = await fetch(`https://graph.facebook.com/${configBase().metaApiVersion}/${ruta}?${new URLSearchParams(params)}`, { signal: ESPERA() });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw fallo(`Meta: ${d.error?.message ?? `error ${r.status}`}`);
    return d;
  };
  const { access_token: largo } = await get('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: token.trim() });
  const { data: paginas } = await get('me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', access_token: largo });
  if (!paginas?.length) throw fallo('El token no ve ninguna página. ¿Diste pages_show_list y elegiste la página al autorizar?');
  const q = String(pagina ?? '').trim();
  const p = q ? paginas.find((x) => x.id === q || x.name === q) : paginas.length === 1 ? paginas[0] : null;
  if (!p) throw fallo(`Indica qué página usar: ${paginas.map((x) => x.name).join(' · ')}`);
  const ig = p.instagram_business_account;
  const dbg = await get('debug_token', { input_token: p.access_token, access_token: `${appId}|${appSecret}` });
  await guardarCredenciales({ META_PAGE_ID: p.id, META_PAGE_TOKEN: p.access_token, IG_USER_ID: ig?.id ?? null });
  const faltan = [...PUBLICAR, ...METRICAS].filter((x) => !dbg.data?.scopes?.includes(x));
  return {
    pagina: p.name, instagram: ig?.username ?? null,
    avisos: [
      !ig && 'La página no tiene una cuenta de Instagram profesional vinculada: Instagram queda sin conectar.',
      faltan.length && `Faltan permisos: ${faltan.join(', ')}.`,
      dbg.data?.expires_at && `El token caduca el ${new Date(dbg.data.expires_at * 1000).toLocaleDateString('es')}.`,
      'La app de Meta tiene que estar en modo Live; en desarrollo, lo publicado solo lo ves tú.',
    ].filter(Boolean),
  };
}
