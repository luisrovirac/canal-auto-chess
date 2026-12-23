// Comprueba todo el camino de Instagram SIN publicar: sube el video y espera a que Instagram lo procese.
//   pnpm probar:instagram 2
// El contenedor que se crea no se publica y caduca solo a las 24 h.
import { log, normalizarId } from './lib/util.mjs';
import { leer } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { config, leerItem } from './lib/cola.mjs';
import { prepararInstagram } from './pub/meta.mjs';

await comandoDeUsuario(async () => {
const id = normalizarId(process.argv[2]);
const [item, cfg] = await leer(() => [id && leerItem(id), config()]);
if (!item) throw new Error(id ? `No hay ${id} en la cola` : 'Uso: pnpm probar:instagram <id>');
const { limpiar, via } = await prepararInstagram(item, cfg);
await limpiar();
log(`✓ Instagram procesó ${id} (${via}). No se ha publicado nada.`);
});
