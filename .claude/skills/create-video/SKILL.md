---
name: create-video
description: Crea un video completo del canal de ajedrez (reto vertical 1080×1920 con voz, subtítulos y solución) y su portada 3D estilo "caos", a partir de una idea escrita. Usar cuando se pida /create-video, "crea un video", "haz otro reto", "nuevo puzzle" o cualquier video nuevo para este canal.
---

# create-video

Entrada: una idea en texto libre (ej. "mate en 2 con sacrificio de dama", "el mate del pasillo", "reto en inglés de mate en 3", o un FEN concreto).
Salida: `out/puzzle-<id>.mp4` y `out/portada-<id>.png`.

Todo el estilo ya está en el código. No rediseñar: solo crear el puzzle nuevo y lanzar los scripts.

## Pasos

1. **Id**: siguiente número libre en `puzzles/` con cinco cifras (`00012`, `00013`…).

2. **Posición**: buscar o componer una posición que encaje con la idea. Mate forzado en N con primera jugada única. Validar siempre, nunca fiarse de memoria:

   ```bash
   node scripts/validar.mjs "<FEN>" <N>
   ```

   Si falla (no hay mate, hay uno más corto o hay varias claves), cambiar la posición y repetir hasta que pase. No seguir con un puzzle sin validar.

3. **Puzzle**: escribir `puzzles/<id>.json` copiando la forma de `puzzles/00001.json`:
   - `idioma`: `es` salvo que se pida inglés.
   - `titulo`: `MATE EN N` (mayúsculas, corto). `bando`: `Juegan blancas` / `Juegan negras`.
   - `segundos`: 10.
   - `gancho`: una frase corta que pique (sale palabra a palabra como título al segundo 0).
   - `intro`: dice el reto y el tiempo. Ej. "Mate en tres, juegan blancas. ¡Tienes diez segundos!".
   - `pistas`: 4 textos cortos en mayúsculas; la última avisa de que se acaba el tiempo.
   - `pasos`: una entrada por jugada de la solución (ambos bandos), en notación SAN inglesa (`Nh6+`, `Qg8+`, `Rxg8`, `Nf7#`). `texto` = lo que dice la voz, natural y con energía, nombrando la jugada en palabras. `insignia: "!!"` solo en la jugada brillante.
   - `tipo` (opcional): `mate` (por defecto), `brillante`, `final`, `ventaja` u otro de `config/tipos.json`. Si no es mate, poner `remate` (rótulo de la última jugada, máx. 24 letras: "¡BRILLANTE!") y no hablar de mate en los textos; `validar` solo sirve para mates.
   - `cierre`: llamada a seguir que valga tanto para quien lo vio como para quien no.
   - `portada.texto`: 3–4 palabras, gancho de la portada. No poner `portada.variante` (por defecto `caos`). Opcional: `portada.pieza` (`rey`, `dama`, `torre`, `caballo`, `alfil`) y `portada.color` (`blancas`, `negras`); por defecto, rey blanco.

4. **Registrar** en `src/puzzles.ts`: importar `<id>.json` y `<id>.voz.json` y añadir `{ puzzle, voz }` al array `PUZZLES`.

5. **Voz** (ElevenLabs, claves en `.env`; no mostrar nunca la clave):

   ```bash
   pnpm voz <id>
   ```

   Genera `public/voz/<id>/*.mp3` y `puzzles/<id>.voz.json`. Solo regenera clips cuyo texto cambió.

6. **Sincronía**: en `puzzles/<id>.voz.json` cada clip trae `palabras: [[inicio, fin, texto], …]`. Para cada paso, poner `retraso` = segundo en que la voz empieza a nombrar la jugada (menos ~0,1 s), para que la pieza se mueva justo al decirla. Jugadas de respuesta obvias: `retraso` 0.3. Cambiar `retraso` no regenera voz.

7. **Video**:

   ```bash
   pnpm render <id>
   ```

8. **Portada**:

   ```bash
   pnpm portada <id>
   ```

9. **Revisar** sin navegador: extraer 4–5 fotogramas con ffmpeg (gancho, cuenta atrás, jugada brillante, mate) al scratchpad y mirarlos junto con la portada. Comprobar: texto que no desborda, subtítulos sin palabras huérfanas, jugada sincronizada con la voz, titular de portada sin piezas detrás. Corregir y volver a renderizar lo que haga falta.

10. **Entregar**: enviar `out/puzzle-<id>.mp4` y `out/portada-<id>.png` y decir en dos líneas qué puzzle es y qué quedó flojo.

## Reglas del canal (no romper)

- Video: fondo negro, todo plano (sin gradientes, sombras ni brillos), blanco/gris, rojo `#ff2a40` solo para urgencia, jaque y mate. Inter 700/900.
- Tablero visible y montado desde el fotograma 0. Sin animación de entrada.
- Solo voz. Ningún efecto de sonido ni música.
- Subtítulos tipo karaoke marcando la palabra que se dice.
- Flecha de jugada por encima de las piezas.
- Portada: montaje `caos` (pieza protagonista, por defecto el rey blanco luminoso, entre piezas del otro color flotando, fondo negro, sin rojo), titular arriba a la izquierda limpio, sin piezas detrás del texto ni junto a la cruz. La portada nunca enseña la posición del reto.
- Responder en español.

## Dónde está cada cosa

- `src/Video.tsx`, `src/Board.tsx`, `src/Subtitulos.tsx`, `src/timeline.ts`: video.
- `src/Portada.tsx`, `src/Portada3D.tsx`: portada.
- `scripts/validar.mjs`, `scripts/voz.mjs`, `scripts/render.mjs`, `scripts/portada.mjs`: herramientas.
- Si se pide cambiar el estilo, cambiar el código (afecta a todos los videos), no parchear un puzzle suelto.
