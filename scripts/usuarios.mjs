// Cuentas desde la terminal del servidor (lo demás se hace en el panel → Usuarios).
//   pnpm usuarios                                   → lista
//   pnpm usuarios crear correo@ejemplo.com "Nombre" [--admin]   → crea la cuenta y muestra su contraseña una vez
//   pnpm usuarios clave correo@ejemplo.com          → contraseña nueva (si alguien la olvidó) y cierra sus sesiones
//   pnpm usuarios invitar ["para quién"]            → código de registro de un solo uso
import { comando } from './lib/cli.mjs';
import { buscarUsuario, cambiarClave, claveAlAzar, crearUsuario, invitar, listarUsuarios } from './lib/usuarios.mjs';

await comando(async () => {
  const [accion, a, b] = process.argv.slice(2).filter((x) => x !== '--admin');
  if (accion === 'crear') {
    const clave = claveAlAzar();
    const u = await crearUsuario({ correo: a, nombre: b ?? a?.split('@')[0], clave, admin: process.argv.includes('--admin') });
    console.log(`Cuenta creada${u.admin ? ' (administrador)' : ''}: ${u.correo}\nContraseña: ${clave}\nCámbiala al entrar, en Mi cuenta.`);
  } else if (accion === 'clave') {
    const u = await buscarUsuario(a);
    const clave = claveAlAzar();
    await cambiarClave(u.id, clave);
    console.log(`Contraseña nueva de ${u.correo}: ${clave}`);
  } else if (accion === 'invitar') {
    const i = await invitar(a);
    console.log(`Código: ${i.codigo}\nVale para una cuenta, hasta el ${i.caduca.toLocaleString('es')}.`);
  } else if (!accion) {
    for (const u of await listarUsuarios()) console.log(`${u.activo ? '✓' : '✗'} ${u.correo}  ${u.nombre}${u.admin ? '  (administrador)' : ''}`);
  } else throw new Error('Acciones: crear, clave, invitar (o nada, para listar)');
});
