// Configura Facebook + Instagram una sola vez: guarda META_PAGE_ID, META_PAGE_TOKEN (no caduca) e IG_USER_ID en .env.
//   1. Pon META_APP_ID y META_APP_SECRET en .env.
//   2. En el Graph API Explorer genera un token de usuario con los permisos:
//      pages_show_list, pages_read_engagement, pages_manage_posts, business_management,
//      instagram_basic, instagram_content_publish
//      y para las métricas: read_insights, pages_manage_engagement, instagram_manage_insights
//   3. pnpm auth:meta <TOKEN_DE_USUARIO> [--pagina "Nombre o id"]
import { cargarEnv, config, guardarEnv, requerirEnv } from './lib/util.mjs';

cargarEnv();
const v = config().metaApiVersion;
const [appId, appSecret] = requerirEnv('META_APP_ID', 'META_APP_SECRET');
const corto = process.argv.slice(2).find((a) => a !== '--');
if (!corto || corto.startsWith('--')) throw new Error('Uso: pnpm auth:meta <TOKEN_DE_USUARIO> [--pagina "Nombre"]');
const i = process.argv.indexOf('--pagina');
const pagina = i > 0 ? process.argv[i + 1] : process.env.META_PAGE_ID;

const get = async (ruta, params) => {
  const r = await fetch(`https://graph.facebook.com/${v}/${ruta}?${new URLSearchParams(params)}`);
  const d = await r.json();
  if (d.error) throw new Error(`${ruta}: ${d.error.message}`);
  return d;
};

// token de usuario de larga duración → los tokens de página que salen de él no caducan
const { access_token: largo } = await get('oauth/access_token', {
  grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: corto,
});
const { data: paginas } = await get('me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', access_token: largo });
if (!paginas.length) throw new Error('El token no ve ninguna página. ¿Diste pages_show_list y elegiste la página al autorizar?');

const p = pagina ? paginas.find((x) => x.id === pagina || x.name === pagina) : paginas.length === 1 ? paginas[0] : null;
if (!p) {
  console.log('Hay varias páginas; repite con --pagina "<nombre o id>":');
  for (const x of paginas) console.log(`  ${x.id}  ${x.name}  IG: ${x.instagram_business_account?.username ?? '—'}`);
  process.exit(1);
}
const ig = p.instagram_business_account;
if (!ig) console.log('⚠ La página no tiene una cuenta de Instagram profesional vinculada: Instagram quedará sin configurar.');

const dbg = await get('debug_token', { input_token: p.access_token, access_token: `${appId}|${appSecret}` });
guardarEnv({ META_PAGE_ID: p.id, META_PAGE_TOKEN: p.access_token, ...(ig ? { IG_USER_ID: ig.id } : {}) });
console.log(`✓ Página "${p.name}"${ig ? ` + Instagram @${ig.username}` : ''} guardadas en .env`);
console.log(`  Token de página: ${dbg.data.expires_at === 0 ? 'no caduca' : 'caduca el ' + new Date(dbg.data.expires_at * 1000).toLocaleString()}`);
const PUBLICAR = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
const METRICAS = ['read_insights', 'pages_manage_engagement', 'instagram_manage_insights'];
const faltan = (l) => l.filter((x) => !dbg.data.scopes?.includes(x));
if (faltan(PUBLICAR).length) console.log(`  ✗ Faltan permisos para publicar: ${faltan(PUBLICAR).join(', ')}`);
if (faltan(METRICAS).length) console.log(`  ⚠ Faltan permisos para las métricas: ${faltan(METRICAS).join(', ')}`);
if (!faltan([...PUBLICAR, ...METRICAS]).length) console.log('  Permisos: completos');
console.log('  Recuerda: la app de Meta debe estar en modo LIVE. En modo desarrollo, lo publicado solo lo ves tú.');
