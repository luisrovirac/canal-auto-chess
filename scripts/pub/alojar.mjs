// Alojamiento temporal gratuito para Instagram: sube el MP4 como adjunto de una "release" de un repositorio PÚBLICO de GitHub
// y lo borra en cuanto Instagram lo ha descargado. Los adjuntos no entran en el historial de git: borrarlos libera el espacio.
// Claves del usuario actual (panel → Mi cuenta): ALOJAMIENTO_GITHUB_REPO (usuario/repo) y ALOJAMIENTO_GITHUB_TOKEN (solo ese repo, permiso Contents: Read and write).
import fs from 'fs';
import { randomBytes } from 'crypto';
import { log } from '../lib/util.mjs';
import { requerir } from '../lib/credenciales.mjs';

const ETIQUETA = 'temporal';
const NOMBRE = /^reto-[0-9a-f]{16}\.mp4$/; // solo se borran archivos con nuestro formato de nombre

async function gh(metodo, url, cuerpo, tipo = 'application/json') {
  const [token] = requerir('ALOJAMIENTO_GITHUB_TOKEN');
  const r = await fetch(url, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'node',
      ...(cuerpo ? { 'Content-Type': tipo } : {}),
    },
    body: cuerpo,
    signal: AbortSignal.timeout(180_000),
  });
  if (r.status === 204) return {};
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`GitHub ${metodo} ${r.status}: ${d.message ?? ''}`), { status: r.status });
  return d;
}

// Devuelve { url, borrar }. `borrar` nunca lanza: si falla, el archivo se limpia en una subida posterior.
export async function alojarTemporal(archivo) {
  const [repo] = requerir('ALOJAMIENTO_GITHUB_REPO', 'ALOJAMIENTO_GITHUB_TOKEN');
  const api = `https://api.github.com/repos/${repo}`;
  if ((await gh('GET', api)).private) throw new Error(`El repositorio ${repo} es privado: Instagram no podría descargar el video`);

  const rel = await gh('GET', `${api}/releases/tags/${ETIQUETA}`).catch((e) => {
    if (e.status !== 404) throw e;
    return gh('POST', `${api}/releases`, JSON.stringify({ tag_name: ETIQUETA, name: 'Archivos temporales', prerelease: true }));
  });

  // restos de ejecuciones cortadas (más de 1 día)
  for (const a of rel.assets ?? []) {
    if (NOMBRE.test(a.name) && Date.now() - new Date(a.created_at) > 86_400_000) await gh('DELETE', a.url).catch(() => {});
  }

  const nombre = `reto-${randomBytes(8).toString('hex')}.mp4`;
  const a = await gh('POST', `https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=${nombre}`, fs.readFileSync(archivo), 'video/mp4');
  return {
    url: a.browser_download_url,
    borrar: () => gh('DELETE', a.url).catch((e) => log(`  (alojamiento: no se pudo borrar ${nombre}: ${e.message})`)),
  };
}
