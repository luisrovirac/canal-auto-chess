// Crea o actualiza las tablas (bd/esquema.sql):  pnpm bd:preparar
// No borra datos: se puede repetir tras cada actualización.
import fs from 'fs';
import path from 'path';
import { ROOT, log } from './lib/util.mjs';
import { bd, cerrarBd, comprobarBd, transaccion } from './lib/bd.mjs';

try {
  bd();
  await transaccion((cl) => cl.query(fs.readFileSync(path.join(ROOT, 'bd', 'esquema.sql'), 'utf8')));
  await comprobarBd();
  log('✓ Base de datos lista');
} catch (e) {
  console.error(`Error: ${e.message || e.code}`);
  process.exitCode = 1;
} finally { await cerrarBd(); }
