# Guía de uso del proyecto `ajedrez-canal`

Voy a explicarte cómo está montado el proyecto, cómo activarlo, cómo crear cada video nuevo, y qué parte de la "frecuencia" es decisión tuya vs. del código.

---

## 1. Qué es esto (visión general)

Es un proyecto **Remotion** (videos hechos en React). Cada "puzzle" es un archivo JSON con la posición + narración + solución. Un pipeline de scripts (`voz`, `validar`, `render`, `portada`) convierte eso en:

- Un **video vertical 1080×1920** para Reels / Shorts (composición `puzzle-<id>`)
- Una **portada** (Still 1080×1920) con 7 variantes disponibles (`caos`, `ruta`, `lluvia`, `zoom`, `rey`, `tablero`, `mitad`)

Fuentes de verdad en el código:
- `src/puzzles.ts` → registro de qué puzzles existen
- `src/timeline.ts` → define la forma del `Puzzle` y del `Voz`
- `src/Root.tsx` → qué composiciones se exponen a Remotion
- `puzzles/<id>.json` y `puzzles/<id>.voz.json` → datos por puzzle

---

## 2. Activación inicial (una sola vez)

```bash
# 1. Instalar dependencias
pnpm install

# 2. Comprobar que Remotion levanta bien el proyecto
pnpm studio
```

`pnpm studio` abre una pestaña del navegador con todos los compositions disponibles. Si ves `puzzle-001`, `portada-001`, `portada-001-caos`, etc., está todo bien.

Si tu máquina no tiene los scripts `scripts/voz.mjs`, `scripts/validar.mjs`, `scripts/render.mjs`, `scripts/portada.mjs` (no los tengo a la vista), esos son el pegamento: hay que tenerlos en `scripts/` antes de poder usar los comandos `pnpm voz|validar|render|portada`. Asumo que ya están en tu repo.

---

## 3. Anatomía de un puzzle

Mira `puzzles/001.json`. Tiene que cumplir exactamente el tipo `Puzzle` de `src/timeline.ts`:

```jsonc
{
  "id": "001",                        // string, sin ceros de más ni nada
  "idioma": "es",                     // "es" o "en"
  "fen": "rnbqkbnr/pp...",            // posición inicial (turno del que mueve)
  "titulo": "Mate en 2",              // sale en el título
  "bando": "Blancas",                 // quién mueve (va con el puntito blanco/negro)
  "segundos": 8,                      // duración de la cuenta atrás
  "gancho": "¿Lo ves?",               // opcional, palabras del gancho inicial
  "intro": "Blancas juegan y dan mate en 2...",  // narración inicial
  "pistas": ["Mira la diagonal", "El rey está encerrado"], // opcional, salen durante la cuenta
  "pasos": [                          // la solución, jugada a jugada, en SAN
    { "jugada": "Qh5+", "texto": "Dama a h5, jaque.", "retraso": 0.9, "insignia": "!" },
    { "jugada": "Qxf7#", "texto": "Dama toma f7, jaque mate." }
  ],
  "cierre": "Sígueme para más puzzles.",   // opcional
  "portada": {                             // opcional
    "texto": "MATE EN 2",
    "variante": "caos"                     // o "ruta","lluvia","zoom","rey","tablero","mitad"
  }
}
```

Notas importantes sobre los `pasos`:
- `jugada` es **SAN** (`Qh5+`, `Qxf7#`, `e4`, `Nf3`, `O-O`...). chess.js lo valida.
- El video detecta automáticamente `jaque`, `mate`, `captura` y la casilla del rey con `chess.js` — tú solo pones la jugada.
- `retraso` (opcional, segundos) es cuánto espera antes de mover la pieza desde que empieza la frase.
- `insignia` (opcional) es un texto en un círculo negro que aparece sobre la casilla destino (`"!"`, `"??"`, `"#"`...).

El archivo hermano `puzzles/001.voz.json` es el **timing de la voz**:

```jsonc
{
  "gancho": { "dur": 1.2, "palabras": [[0.0, 0.3, "¿Lo"], [0.3, 0.6, "ves?"]] },
  "intro":  { "dur": 3.5, "palabras": [...] },
  "p1":     { "dur": 2.1, "palabras": [...] },
  "p2":     { "dur": 2.4, "palabras": [...] },
  "cierre": { "dur": 1.8, "palabras": [...] }
}
```

- Las claves (`gancho`, `intro`, `p1..pN`, `cierre`) coinciden con los audios que se cargan en `Video.tsx` (`voz/<id>/gancho.mp3`, `intro.mp3`, `pN.mp3`, `cierre.mp3`).
- `dur` en **segundos** (se multiplica por `FPS = 30` en `timeline.ts`).
- `palabras` es `[inicio_s, fin_s, texto]` — alimenta el karaoke de `Subtitulos.tsx`.

---

## 4. Workflow: añadir un video nuevo (paso a paso)

### Paso 1 — Crear el JSON del puzzle
Crea `puzzles/002.json` con la estructura de arriba. Elige:
- Un FEN con una posición de mate/puzzle real
- Sanity check rápido: abre el `studio` una vez esté registrado, o usa `chess.js` en un script de consola para validar que todas las jugadas son legales.

### Paso 2 — Registrar en `src/puzzles.ts`
```ts
import p002 from '../puzzles/002.json';
import v002 from '../puzzles/002.voz.json';

export const PUZZLES = [
  { puzzle: p001, voz: v001 },
  { puzzle: p002, voz: v002 },
];
```
Esto expone automáticamente `puzzle-002` + `portada-002` + las 7 variantes de portada en `Root.tsx`.

### Paso 3 — Generar la voz
```bash
pnpm voz
```
Este script (no está en los archivos que me pasaste, pero por convención) lee los textos de `puzzles/*.json` y produce:
- `public/voz/<id>/gancho.mp3`, `intro.mp3`, `p1.mp3`, …, `cierre.mp3`
- `puzzles/<id>.voz.json` con los `dur` y `palabras`

Si tu `voz.mjs` no los genera solos, tendrás que editar `voz.json` a mano con los timings (mira cómo está `001.voz.json` y copia el formato).

### Paso 4 — Validar
```bash
pnpm validar
```
Comprueba coherencia (FEN válido, jugadas legales, todos los audios existen, todos los `dur` > 0, etc.). No pases de aquí sin que esté en verde.

### Paso 5 — Previsualizar en Remotion Studio
```bash
pnpm studio
```
Abre `puzzle-002` y comprueba:
- Título, subtítulos y karaoke sincronizan
- Cada jugada anima bien y cae en la casilla correcta
- El mate dispara chispas, flash rojo y "JAQUE MATE"
- La cuenta atrás va de `segundos` a 0

Si algo no cuadra, casi siempre es porque un `dur` en `voz.json` no coincide con la duración real del mp3 o falta un paso en `pasos`.

### Paso 6 — Render
```bash
pnpm render
```
Debería producir el MP4 (probablemente en `out/puzzle-<id>.mp4` — no lo sé sin ver `render.mjs`). Si prefieres render selectivo, Remotion te deja afinar:

```bash
pnpm exec remotion render src/index.ts puzzle-002 out/002.mp4
```

### Paso 7 — Portada
```bash
pnpm portada
```
Genera los PNGs. En `Root.tsx` tienes para cada puzzle:
- `portada-<id>` → variante automática (`varianteDe` en `Portada.tsx` decide según `portada.variante` o por defecto `'caos'`)
- `portada-<id>-caos`, `-ruta`, `-lluvia`, `-zoom`, `-rey`, `-tablero`, `-mitad`

Recomendación: sube 3-4 portadas a un A/B de Instagram y quédate con la que mejor CTR dé. `Portada.tsx` está pensada para que la franja central 1080×1350 (recorte feed) tenga todo lo importante — el resto es sangrado para el recorte 9:16.

---

## 5. Cómo decides y añades contenido / frecuencia

El proyecto **no tiene planificador**. Es un pipeline "a demanda": tú metes N puzzles en `puzzles/`, corres `pnpm voz && pnpm validar && pnpm render && pnpm portada`, y obtienes N videos + N portadas. La frecuencia con la que publicas es decisión tuya y no la toca el código.

Lo que yo te recomendaría como operativa:

1. **Cadencia**: define de antemano cuántos videos por semana (p. ej. 3/semana lunes-miércoles-viernes). El pipeline rinde más si produces en lotes (un domingo haces 5 puzzles y los programas).
2. **Batch**:
   - Semana 1: escribes 3 puzzles en `puzzles/003..005.json`, registras en `puzzles.ts`
   - `pnpm voz` → `validar` → `studio` (revisión rápida) → `render` → `portada`
3. **Programación de publicación**: Remotion no publica. Usa:
   - **Meta Business Suite** para Instagram Reels
   - **YouTube Studio** para Shorts
   - O un programador externo (Buffer, Later, Metricool) si quieres todo en un calendario
4. **Portadas**: para cada video, genera las 7 variantes y elige una (o rota). Si publicas 3/semana, puedes probar 1 variante por semana para saber cuál tira más en tu audiencia.
5. **Escalar**: cuando el ritmo te lo pida, la forma natural es meter un script `render.mjs` que itere sobre `PUZZLES` y llame a Remotion por cada id, más un `portada.mjs` que renderice las 7 variantes de cada uno. Si esos scripts ya lo hacen, perfecto — solo añade puzzles y repite.

---

## 6. Checklist rápida (para pegar en un README mental)

```
[ ] pnpm install
[ ] pnpm studio                  → comprobar que arranca
[ ] Escribir puzzles/<id>.json      → cumplir tipo Puzzle
[ ] Registrar en src/puzzles.ts     → import + entrada en PUZZLES
[ ] pnpm voz                     → audio + voz.json
[ ] pnpm validar                 → sin errores
[ ] pnpm studio                  → revisar puzzle-<id>
[ ] pnpm render                  → MP4
[ ] pnpm portada                 → PNGs
[ ] Subir a IG/YT con programación externa
```

---

## 7. Detalles finos que conviene saber

- **FPS fijo a 30** (`timeline.ts → FPS = 30`). Si cambias FPS, cambia también los `dur` de `voz.json` o re-genera la voz.
- **El turno define la orientación del tablero**: si el FEN tiene blancas a mover, tablero con blancas abajo; si tienen negras, invertido. No hay que decirlo.
- **La notación se localiza sola**: `sanLocal` en `timeline.ts` traduce K/Q/R/B/N → R/D/T/A/C cuando `idioma = "es"`. Los subtítulos sin embargo los pones tú en `voz.json` (no se traducen).
- **Variantes de portada**: si quieres fijar una para un puzzle, pon `"portada": { "variante": "rey" }` en su JSON. Si no, cae a `"caos"` (estilo fijo de canal, según el comentario en `Portada.tsx`).
- **No hay "cada cuánto" en código**: el repo es manual. Automatizar la publicación es un paso aparte (cron + Meta API / YouTube Data API, o servicio tipo Buffer).

Con esto deberías poder activar el proyecto, meter un puzzle nuevo de principio a fin, y montarte tu propio calendario de publicación. En los `scripts/*.mjs` puedes afinar los pasos de `voz`, `validar` y `render` (por ejemplo si `render.mjs` acepta argumentos por id o los renderiza todos de golpe).

***************
El proyecto que tienes genera los archivos (MP4 y PNG), pero **no incluye ningún sistema de publicación automática**. Publicar es un paso que haces tú, bien de forma manual a través de las herramientas oficiales (Meta Business Suite y YouTube Studio), o bien montando tu propia integración con las APIs. Aquí tienes el desglose de costes y los pasos concretos para cada vía.

---

## 💰 Costes: lo que pagas y lo que no

Antes de los pasos, es importante que sepas qué cuesta cada opción:

- **Publicación manual (Meta Business Suite / YouTube Studio): 0 €.** Son herramientas gratuitas de Meta y Google. No hay límite de publicaciones más allá de los límites lógicos de la plataforma (por ejemplo, Instagram permite programar hasta 25 publicaciones al día con hasta 75 días de antelación).

- **APIs oficiales (si decides automatizar en el futuro): 0 € a nivel de plataforma.** La Instagram Graph API es gratuita; Meta no cobra por llamada ni por suscripción. La YouTube Data API también es gratuita, pero funciona con cuotas diarias: 100 subidas de video al día, 100 búsquedas y 10.000 unidades para el resto de llamadas. El "coste" real de automatizar es tu tiempo de desarrollo (revisión de apps de Meta, gestión de tokens, lógica de OAuth).

- **Herramientas de terceros (Buffer, Later, Metricool, etc.):** tienen planes gratuitos limitados y planes de pago (por ejemplo, algunos empiezan en torno a 10-12 $/mes por canal). Si publicas a bajo volumen, las herramientas nativas gratuitas son más que suficientes.

- **Coste oculto del proyecto:** la generación de voz con ElevenLabs (script `voz.mjs`) sí consume tu cuota/plan de ElevenLabs. Eso ya lo tienes asumido, pero conviene recordarlo porque es el único gasto recurrente real del pipeline.

---

## 📱 Publicar en Instagram Reels con Meta Business Suite

Requisito previo: tu cuenta de Instagram debe ser **Business o Creator** y estar **conectada a una página de Facebook**. Sin esto, Meta Business Suite no te dejará programar Reels.

**Pasos para programar desde el ordenador (versión de escritorio):**

1.  Entra en [business.facebook.com](https://business.facebook.com) e inicia sesión con la cuenta que administra tu página de Facebook y tu Instagram.
2.  En la barra lateral izquierda, selecciona **Contenido** o **Planificador** (Planner).
3.  Haz clic en **Crear reel** (o "Crear publicación", pero para video vertical elige Reel).
4.  Selecciona la cuenta de Instagram donde quieres publicar (y decide si también quieres que se publique en la página de Facebook).
5.  **Sube tu archivo `out/puzzle-001.mp4`**. Meta Business Suite acepta video vertical 9:16; tu archivo 1080×1920 encaja perfectamente.
6.  Añade el texto de la publicación (caption) con hashtags y menciones. Puedes guardar hashtags reutilizables para no escribirlos cada vez.
7.  En **Opciones de programación**, activa el interruptor **Establecer fecha y hora**. Elige el día y la hora exactos en que quieres que salga.
8.  Haz clic en **Programar**. El Reel aparecerá en el Planificador en la fecha indicada.

**Alternativa desde el móvil:** la app de Meta Business Suite también permite programar Reels, y la app nativa de Instagram (solo en cuentas Business/Creator) permite programar hasta 25 publicaciones al día desde la propia app.

**Para la portada:** genera con `pnpm portada 001 todas` las variantes que quieras y súbelas como imagen de portada del Reel, o elige una para la vista previa del perfil. La franja central 1080×1350 que cuida `Portada.tsx` está pensada para que el recorte del feed no corte el texto.

---

## ▶️ Publicar en YouTube Shorts con YouTube Studio

Un video se convierte automáticamente en Short si cumple los requisitos: **relación de aspecto vertical o cuadrada** y **duración máxima de 3 minutos** (antes eran 60 s, pero desde finales de 2024 el límite subió). Tu MP4 de 1080×1920 y ~30-40 s cumple de sobra. No necesitas añadir `#Shorts` al título si el archivo ya es vertical y corto; YouTube lo detecta por la forma y la duración.

**Pasos para subir y programar desde el ordenador:**

1.  Entra en [studio.youtube.com](https://studio.youtube.com) e inicia sesión con tu canal.
2.  En la esquina superior derecha, haz clic en **CREAR → Subir videos**.
3.  Selecciona tu archivo `out/puzzle-001.mp4`. Puedes arrastrar hasta **15 Shorts a la vez** si has renderizado varios puzzles en lote; luego editas cada borrador individualmente antes de publicar.
4.  Rellena los detalles: **título**, **descripción**, etiquetas (tags). Si quieres que quede claro, puedes incluir `#Shorts` en la descripción, aunque no es obligatorio.
5.  En **Visibilidad**, elige **Programar** (en lugar de "Publicar ahora"). Selecciona la fecha y hora de publicación. YouTube Studio te permite también ver "Mejores momentos" (Active times) para elegir franjas con más audiencia (la misma lógica aplica a YouTube).
6.  Pasa por los pasos de **Elementos del video** (miniatura, pantallas finales, tarjetas) y **Chequeos** (derechos de autor). Para Shorts la miniatura no es tan crítica, pero si quieres usar las portadas que generas, puedes subir una en este paso.
7.  Haz clic en **Programar** o **Guardar**. El Short quedará en la cola de publicación.

**Consejo de cadencia:** si vas a subir varios puzzles de golpe (por ejemplo, 3 por semana), puedes subir los 15 archivos de una tacada y programarlos todos con fechas distintas en la misma sesión. Es la forma más rápida de mantener una parrilla constante sin tocar el pipeline de Remotion.

---

## ⚙️ ¿Y si más adelante quieres automatizar la publicación?

Si en algún momento quieres que un script suba los MP4 automáticamente (por ejemplo, un `publicar.mjs` que se ejecute después de `render.mjs`), necesitarías:

- **Para Instagram:** la **Instagram Graph API** (gratuita). Requiere una app de Meta, permisos `instagram_content_publish` y que la cuenta sea Business/Creator vinculada a una página de Facebook. El flujo de publicación de Reels implica crear un contenedor de video, esperar a que se procese y luego publicarlo. La parte tediosa es la revisión de la app por parte de Meta (puede tardar de 1 a 4 semanas por envío).

- **Para YouTube:** la **YouTube Data API v3** (gratuita con cuota diaria). Una subida (`videos.insert`) consume 1 llamada del cupo de 100 subidas/día. Necesitas un proyecto en Google Cloud, habilitar la API y configurar OAuth 2.0 para tu canal. La documentación oficial de Google es bastante directa para este caso.

Si no quieres lidiar con OAuth y revisiones de apps, la programación manual en Business Suite y YouTube Studio es la vía más práctica para un canal que publica a ritmo de 2-5 videos por semana. Cuando el volumen crezca hasta el punto de que la subida manual sea un cuello de botella, entonces merece la pena invertir en la capa de API.

---

## 🗓️ Resumen operativo de una semana de publicación

| Día | Acción |
|---|---|
| Domingo | Escribes los puzzles de la semana, corres `voz` → `validar` → `render` → `portada`. |
| Lunes | Subes el primer MP4 a **Meta Business Suite** (programar para lunes/miércoles/viernes) y a **YouTube Studio** (misma fecha). |
| Miércoles | No tocas nada: las programaciones se disparan solas. |
| Viernes | Revisas métricas en Business Suite / YouTube Analytics para decidir qué variante de portada funciona mejor. |

Todo lo que no sea generar el video (que ya lo tienes automatizado con Remotion) y subirlo (que haces manualmente en minutos) queda fuera del código. Si más adelante me pasas los scripts de renderizado final, puedo ayudarte a montar un `publicar.mjs` mínimo que llame a las APIs oficiales cuando quieras dar el salto a la automatización total.

