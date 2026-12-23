// Pasa a una cuenta los datos de la versión de un solo usuario (archivos JSON y claves del .env).
//   pnpm migrar --usuario correo@ejemplo.com [--desde /carpeta/del/proyecto/antiguo]
// Copia, no borra: los archivos de origen se quedan como están. Solo admite cuentas sin retos.
import fs from 'fs';
import path from 'path';
import { ROOT, leerJSON, log } from './lib/util.mjs';
import { archivo, consulta, dato, escribir, guardarDato, guardarVoz, usuario } from './lib/bd.mjs';
import { comandoDeUsuario } from './lib/cli.mjs';
import { FORMATO, guardarCredenciales } from './lib/credenciales.mjs';
import { guardarItem, guardarPuzzle, idsPuzzles } from './lib/cola.mjs';

await comandoDeUsuario(async () => {
  const i = process.argv.indexOf('--desde');
  const de = i > 0 ? path.resolve(process.argv[i + 1]) : ROOT;
  const json = (...r) => leerJSON(path.join(de, ...r));
  const lista = (...r) => { const d = path.join(de, ...r); return fs.existsSync(d) ? fs.readdirSync(d) : []; };
  const cola = lista('data', 'cola').filter((f) => /^\d{3,6}\.json$/.test(f)).map((f) => json('data', 'cola', f));
  const ids = lista('puzzles').map((f) => f.match(/^(\d{3,6})\.json$/)?.[1]).filter(Boolean);
  if (!cola.length) throw new Error(`No hay cola en ${path.join(de, 'data', 'cola')}`);

  // archivos primero: si algo falla, la base de datos sigue vacía y se puede repetir
  const copiar = (desde, hasta) => { if (fs.existsSync(desde)) fs.cpSync(desde, hasta, { recursive: true }); };
  for (const f of lista('out').filter((x) => /^(puzzle|portada)-\d{3,6}\.(mp4|png)$/.test(x))) copiar(path.join(de, 'out', f), archivo('out', f));
  for (const id of ids) copiar(path.join(de, 'public', 'voz', id), archivo('publico', 'voz', id));

  await escribir(() => {
    if (idsPuzzles().length) throw new Error('Esta cuenta ya tiene retos: no se mezclan');
    const automatico = dato('ajustes', 'automatizacion').automatico;
    guardarDato('ajustes', 'automatizacion', { automatico, ...json('config', 'automatizacion.json') });
    for (const n of ['opciones', 'tipos']) guardarDato('ajustes', n, json('config', `${n}.json`));
    for (const [n, f] of [['historial', 'historial-plantillas.json'], ['metricas', 'metricas.json']]) { const d = json('data', f); if (d) guardarDato('ajustes', n, d); }
    for (const id of ids) guardarPuzzle(id, json('puzzles', `${id}.json`));
    for (const item of cola) guardarItem(item);
  });
  for (const id of ids) { const v = json('puzzles', `${id}.voz.json`); if (v) await guardarVoz(id, v); }
  const usados = json('data', 'usados.json') ?? [];
  await consulta('insert into usados (usuario_id, puzzle_id) select $1, unnest($2::text[]) on conflict do nothing', [usuario(), usados]);

  const env = path.join(de, '.env');
  const cred = {};
  for (const l of fs.existsSync(env) ? fs.readFileSync(env, 'utf8').split(/\r?\n/) : []) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && Object.hasOwn(FORMATO, m[1]) && m[2].trim()) cred[m[1]] = m[2].trim();
  }
  await guardarCredenciales(cred);
  log(`✓ ${ids.length} retos, ${cola.length} en la cola, ${usados.length} puzzles usados y ${Object.keys(cred).length} claves (cifradas).`);
  log('Cuando compruebes que todo funciona, quita esas claves del .env: ya no se usan.');
});
