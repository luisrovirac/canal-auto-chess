// Comprueba todo el camino de Instagram SIN publicar: sube el video y espera a que Instagram lo procese.
//   pnpm probar:instagram 2
// El contenedor que se crea no se publica y caduca solo a las 24 h.
import { cargarEnv, config, log, normalizarId } from './lib/util.mjs';
import { leerItem } from './lib/cola.mjs';
import { prepararInstagram } from './pub/meta.mjs';

cargarEnv();
const id = normalizarId(process.argv[2]);
const item = id && leerItem(id);
if (!item) throw new Error(id ? `No hay ${id} en la cola` : 'Uso: pnpm probar:instagram <id>');
const { limpiar, via } = await prepararInstagram(item, config());
await limpiar();
log(`✓ Instagram procesó ${id} (${via}). No se ha publicado nada.`);
