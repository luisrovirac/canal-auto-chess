// Arranque de los comandos: decide con qué usuario trabajan y cierra la base de datos al acabar.
//   --usuario correo   o la variable CANAL_USUARIO (correo o id; el panel la pone al lanzar tareas)
import { cargarEnv } from './util.mjs';
import { cerrarBd, comprobarBd, conUsuario } from './bd.mjs';
import { cargarCredenciales } from './credenciales.mjs';
import { buscarUsuario } from './usuarios.mjs';

// Quita --usuario de los argumentos para que los comandos no lo confundan con los suyos.
function pedido() {
  const i = process.argv.indexOf('--usuario');
  if (i > 0) {
    const [, correo] = process.argv.splice(i, 2);
    if (!correo) throw new Error('--usuario necesita un correo');
    return correo;
  }
  return process.env.CANAL_USUARIO;
}
export async function comando(fn) {
  try {
    cargarEnv();
    await comprobarBd();
    await fn();
  } catch (e) {
    console.error(`Error: ${e.message}`);
    if (process.env.DEPURAR) console.error(e);
    process.exitCode = 1;
  } finally { await cerrarBd(); }
}
export async function usuarioPedido() {
  const u = pedido();
  if (!u) return null;
  return /^[0-9a-f-]{36}$/.test(u) ? u : (await buscarUsuario(u)).id;
}
export const comandoDeUsuario = (fn) => comando(async () => {
  const uid = await usuarioPedido();
  if (!uid) throw new Error('Indica la cuenta: --usuario correo@ejemplo.com (o CANAL_USUARIO en .env)');
  await conUsuario(uid, async () => { await cargarCredenciales(); await fn(); });
});
