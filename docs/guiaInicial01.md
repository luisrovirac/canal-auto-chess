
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

Con esto deberías poder activar el proyecto, meter un puzzle nuevo de principio a fin, y montarte tu propio calendario de publicación. Si me pasas los `scripts/*.mjs` puedo afinar los pasos de `voz`, `validar` y `render` (por ejemplo si `render.mjs` acepta argumentos por id o los renderiza todos de golpe).

**********************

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

*********************

Para publicar 3 videos diarios en YouTube, Facebook e Instagram de forma totalmente automática, necesitas abordar dos frentes: **la generación de los puzzles** (que actualmente es manual) y **la publicación multiplataforma** (que hoy no existe en tu proyecto). La buena noticia es que ambos son automatizables, pero requieren configuración y, en el caso de YouTube, un trámite de verificación.

---

## 🧩 Paso 1: ¿Los puzzles se hacen manualmente o se pueden automatizar?

**Hoy, en tu proyecto, los puzzles se crean a mano.** El flujo actual es: tú escribes `puzzles/001.json`, corres `pnpm voz`, `validar`, `render` y `portada`. No hay ningún generador automático.

**Sí es posible automatizar la generación.** Existen generadores de puzzles a partir de partidas en formato PGN (notación de partidas de ajedrez). Algunos proyectos open-source que hacen esto son `chess-puzzle-maker`, `pgn-tactics-generator` o `lichess-puzzler/generator`. Estos scripts analizan partidas, detectan posiciones tácticas y extraen puzzles con su solución. Podrías adaptar uno de ellos para que, en lugar de generar un PDF, escupa directamente archivos JSON con el formato que espera tu `timeline.ts`.

**La parte que NO se automatiza fácilmente es la narración.** Tu pipeline usa ElevenLabs para generar la voz a partir de los textos (`intro`, `pistas`, `pasos`). Puedes automatizar el *timing* (como ya hace `voz.mjs`), pero los textos narrativos ("Dama a h5, jaque") siguen siendo una decisión editorial. Una opción híbrida es usar un generador de puzzles que también produzca una plantilla de texto basada en la notación SAN y luego pasar esa plantilla por ElevenLabs. Requiere algo de programación, pero es viable.

**Resumen:** puedes automatizar la *generación de posiciones y soluciones* con un script, pero la *calidad editorial* de la narración seguirá necesitando tu criterio o un sistema de plantillas muy bien diseñado.

---

## 📤 Paso 2: Automatización de publicación — APIs y límites reales

Para publicar 3 videos diarios en las tres plataformas, necesitas usar las APIs oficiales. Aquí están los límites y costes reales de cada una:

### YouTube (Shorts)

La **YouTube Data API v3** es gratuita, pero funciona con cuotas diarias. Cada subida (`videos.insert`) cuesta **1.600 unidades de cuota**. La cuota diaria por defecto es de **10.000 unidades**, lo que permite aproximadamente **6 subidas al día** en el nivel gratuito. Para 3 videos diarios, **estás dentro del límite sin problema**.

⚠️ **Importante:** los proyectos de API creados después de julio de 2020 que no estén verificados tienen las subidas restringidas a **modo privado**. Para que los videos se publiquen como públicos, debes **someter tu proyecto a una auditoría de cumplimiento** en Google Cloud Console. Este trámite puede tardar días o semanas.

### Instagram (Reels)

La **Instagram Graph API** (a través de Meta) permite publicar Reels. El límite es de **25 publicaciones por cada 24 horas** para cuentas profesionales (Business/Creator). Para 3 videos diarios, **tienes margen de sobra**.

Requisitos: cuenta de Instagram **Business o Creator** conectada a una página de Facebook, una app de Meta con permisos `instagram_content_publish` y un token de acceso de larga duración (60 días, renovable).

### Facebook (Reels en Página)

La **API de Reels de Facebook** permite publicar en páginas de Facebook. El límite es de **30 publicaciones por cada 24 horas**. Para 3 videos diarios, también **estás dentro del límite**.

Necesitas un token de acceso de página con permisos `pages_manage_posts` y `pages_read_engagement`.

### Cuadro resumen de límites

| Plataforma | Límite diario (API) | ¿3/día es viable? | Coste |
|---|---|---|---|
| YouTube | ~6 subidas (cuota 10.000) | ✅ Sí | 0 € (requiere auditoría para modo público) |
| Instagram | 25 publicaciones | ✅ Sí | 0 € |
| Facebook | 30 publicaciones | ✅ Sí | 0 € |

---

## ⚙️ Paso 3: Cómo montar la automatización completa

Tienes dos caminos: **construir tu propio script de publicación** o **usar una herramienta que unifique las tres APIs**.

### Opción A: Script propio (`publicar.mjs`)

Puedes crear un script en Node.js que, después de `render.mjs`, itere sobre los videos generados y los suba a cada plataforma usando las APIs. La lógica sería:

1.  **YouTube:** usar la librería oficial `googleapis` (Node) o `google-api-python-client` (Python). El flujo incluye OAuth 2.0, subida con `videos.insert` y programación con `publishAt`.
2.  **Instagram:** hacer una llamada `POST /<IG_USER_ID>/media` para crear el contenedor del Reel (con `media_type=REELS`), esperar a que se procese y luego `POST /<IG_USER_ID>/media_publish` para publicarlo.
3.  **Facebook:** iniciar una sesión de subida en `/<PAGE_ID>/video_reels` con `upload_phase=start`, subir el archivo a `rupload.facebook.com`, y finalizar con `upload_phase=finish`.

Esto es totalmente factible, pero requiere manejar tokens, refrescarlos y gestionar errores. Es un desarrollo de varias horas/días.

### Opción B: Herramienta unificada (`creator-publish`)

Existe una librería en Python llamada **`creator-publish`** que abstrae las APIs oficiales de YouTube (incluidos Shorts), Instagram Reels y Facebook Page, entre otras. Su uso es muy simple:

```python
from creator_publish.publish import publish
from pathlib import Path

publish("youtube", Path("out/puzzle-001.mp4"), title="Mate en 2", description="...")
```

También incluye un planificador (`schedule.schedule_video(...)`) que permite programar publicaciones en lenguaje natural ("Friday 6pm") y gestiona una cola persistente con reintentos. Esta opción reduce mucho el tiempo de desarrollo, aunque sigue requiriendo que configures los tokens de cada plataforma.

---

## 🗓️ Plan de acción para llegar a 3 videos diarios automáticos

1.  **Semana 1 — Preparar las credenciales:**
    -   Crea el proyecto en Google Cloud, habilita YouTube Data API v3 y **solicita la auditoría** para poder publicar en modo público.
    -   Crea la app de Meta, configura los permisos de Instagram y Facebook, y obtén los tokens de larga duración.
    -   Instala `creator-publish` (o monta tu propio script) y haz una **prueba con `dry_run=True`** para validar que los tokens funcionan sin publicar de verdad.

2.  **Semana 2 — Automatizar la generación de puzzles (opcional pero recomendable):**
    -   Integra un generador de puzzles desde PGN (como `chess-puzzle-maker`) en un script que produzca los JSON con el formato de tu `timeline.ts`.
    -   Añade una capa de plantillas para los textos de narración, de modo que el generador también escupa el `intro` y los `texto` de cada paso.

3.  **Semana 3 — Unir todo en un pipeline:**
    -   Crea un script maestro (por ejemplo, `automatizar.mjs`) que ejecute secuencialmente: generar puzzles → `voz` → `validar` → `render` → `portada` → **publicar**.
    -   Programa este script con un **cron job** (por ejemplo, `cron` en Linux o el Programador de tareas en Windows) para que se ejecute una vez al día y genere+ publique los 3 videos.

4.  **Publicación programada:** en lugar de publicar instantáneamente, puedes usar el planificador de `creator-publish` o la programación nativa de las APIs (YouTube `publishAt`, Instagram/Facebook con `scheduled_publish_time`) para que los 3 videos salgan a horas distintas del día.

---

## ⚠️ Consideraciones importantes

-   **La auditoría de YouTube es el cuello de botella.** Sin ella, tus videos se subirán como privados. Empieza este trámite cuanto antes.
-   **Los tokens caducan.** Los tokens de Instagram duran 60 días; los de YouTube, si usas OAuth, pueden refrescarse. Tu script debe incluir lógica de renovación o fallará al cabo de un tiempo.
-   **El límite de YouTube (6/día) es suficiente para 3 videos, pero no para mucho más.** Si en el futuro quieres subir más, tendrás que solicitar un aumento de cuota en Google Cloud Console.
-   **La automatización total no elimina la revisión humana.** Aunque el pipeline genere y publique solo, conviene revisar periódicamente los videos (especialmente los generados automáticamente) para asegurar que la calidad y la exactitud de los puzzles se mantienen.

************
Para tu caso concreto, tienes una ventaja importante: **el canal que ya existe (con 7 años y 6 videos) es perfectamente utilizable**. No necesitas crear uno nuevo ni perder el historial. Vamos por partes, centrándonos solo en YouTube.

### 🔑 Cómo acceder a tu cuenta de YouTube existente

El acceso es directo a través de la cuenta de Google (Gmail) que tengas vinculada a ese canal. El correo que ya conoces es la llave.

1. **Entra en YouTube Studio directamente**: ve a `studio.youtube.com` en tu navegador.
2. **Inicia sesión**: introduce el correo de Google (Gmail) y la contraseña de la cuenta que gestiona el canal.
3. **Verifica el canal activo**: si esa cuenta de Google administra más de un canal, asegúrate de que en la esquina superior derecha está seleccionado el canal de ajedrez correcto antes de hacer cambios.

### ✏️ Puedes cambiar el nombre del canal (y es seguro hacerlo)

Sí, puedes cambiar el nombre del canal y, en principio, **no perderás ni los 6 videos ni los suscriptores que ya tengas**. Es un cambio de identidad visual, no una migración de datos.

**Cómo hacerlo desde el ordenador (YouTube Studio)：**

1. Dentro de YouTube Studio, en el menú de la izquierda, haz clic en **Personalización** (Customization).
2. En la parte superior, selecciona la pestaña **Información básica** (Basic Info).
3. Verás tu nombre actual; haz clic en el icono del **lápiz** (editar) que está a su lado.
4. Escribe el nuevo nombre y haz clic en **Publicar** (Publish) en la esquina superior derecha.

El cambio suele reflejarse casi de inmediato en todo YouTube, aunque a veces puede tardar unos días en propagarse por completo.

**Consideraciones importantes antes de cambiarlo:**

- **Límite de cambios**: no puedes cambiar el nombre a capricho. YouTube permite **dos cambios cada 14 días** (o tres cada 90 días, según la fuente). Si abusas de esta opción, la función puede bloquearse temporalmente.
- **Verificación**: si tu canal tiene la insignia de verificación, **al cambiar el nombre se pierde** y tendrás que volver a solicitarla.
- **El "handle" (@usuario) es independiente**: el nombre del canal y el identificador `@tuusuario` son cosas distintas. Cambiar el nombre **no cambia automáticamente el handle**. Puedes dejarlo como está o, si quieres que coincida, tendrás que editarlo manualmente en el mismo menú de Personalización. Ten en cuenta que si cambias el handle, las URLs antiguas con `@ViejoHandle` dejarán de funcionar.

### ⚙️ Pasos específicos de YouTube para tu automatización

Aquí viene una corrección importante respecto a lo que te dije antes sobre la auditoría. La documentación oficial actual de Google aclara que **no necesitas ninguna auditoría para subir videos públicos o no listados dentro de tu cuota predeterminada**. La auditoría solo es obligatoria si algún día necesitas **más cuota** de la que viene por defecto.

**Tu situación con la cuota es holgada:**

- La cuota predeterminada de la API de YouTube Data v3 incluye **100 llamadas a `videos.insert` al día** (además de 10.000 unidades para el resto de operaciones).
- Cada subida de video consume 1 llamada de `videos.insert`.
- **Para 3 videos diarios, tienes un margen enorme** (100 disponibles frente a 3 necesarios). No necesitas solicitar ningún aumento de cuota ni pasar por auditorías.

**Pasos para configurar el acceso de tu script a YouTube:**

Para que tu script (Node.js) pueda subir videos a tu canal, necesita autenticarse mediante OAuth 2.0. El proceso es este:

1. **Entra en Google Cloud Console** (`console.cloud.google.com`) con la misma cuenta de Google de tu canal.
2. **Crea un proyecto** (o selecciona uno existente). Puedes llamarlo, por ejemplo, "Ajedrez Canal Automatización".
3. **Habilita la API**: ve a "APIs y servicios" > "Biblioteca", busca **"YouTube Data API v3"** y actívala.
4. **Crea las credenciales OAuth 2.0**: ve a "APIs y servicios" > "Credenciales". Haz clic en "Crear credenciales" > "ID de cliente de OAuth". Selecciona el tipo de aplicación **"Aplicación de escritorio"** (Desktop app).
5. **Descarga el archivo JSON** de credenciales. Guárdalo en tu proyecto (por ejemplo, como `~/.google/youtube_credentials.json` o en una carpeta segura que tu script pueda leer).
6. **Primera autenticación**: cuando ejecutes tu script por primera vez, se abrirá una ventana del navegador pidiéndote que inicies sesión y autorices el acceso a tu canal. Una vez concedido, el script guardará un **token** (normalmente en un archivo como `youtube_token.pickle` o similar) que reutilizará en las siguientes ejecuciones para no tener que autenticarse cada vez.

**Sobre la programación de las publicaciones:**

Una vez autenticado, tu script puede subir los videos y usar el parámetro `publishAt` para **programar la fecha y hora exacta** de publicación. El video se sube como privado y YouTube lo hace público automáticamente en el momento que indiques. Esto te permite generar los 3 videos del día por la mañana y que se publiquen a horas distintas sin intervención tuya.

### 📋 Resumen de tu plan de acción en YouTube

| Paso | Acción | Dónde |
|---|---|---|
| 1 | Acceder al canal existente | `studio.youtube.com` con tu Gmail |
| 2 | (Opcional) Cambiar nombre del canal | Personalización → Información básica |
| 3 | Crear proyecto y habilitar API | Google Cloud Console |
| 4 | Generar credenciales OAuth 2.0 | Google Cloud Console (tipo "Desktop app") |
| 5 | Autenticar el script por primera vez | Ejecutar tu script de subida (se abre el navegador) |
| 6 | Subir y programar videos | Tu script con `videos.insert` y `publishAt` |

Con esto, tu canal de ajedrez de hace 7 años queda listo para recibir los Shorts automáticos sin necesidad de crear nada nuevo ni de trámites de auditoría por el volumen de publicación que manejas.

*********************
Para tu caso concreto, la respuesta corta es: **no es indiferente**. En el contexto de automatización con las APIs de Meta, lo que marca la diferencia no es si la cuenta es nueva o vieja, sino si es de tipo **Profesional (Business o Creator)** y si está **vinculada a una página de Facebook**. Tu cuenta de Instagram de hace un mes, aunque no publiques nada, es perfectamente convertible y no necesitas crear una desde cero. Vamos por partes.

---

### 🆕 ¿Puedes crear una cuenta de Instagram con el mismo correo de tu Facebook?

Sí, sin problema. Instagram permite crear y gestionar varias cuentas con la **misma dirección de correo electrónico**, siempre que cada una tenga un **nombre de usuario distinto**. De hecho, al registrarte tienes la opción de usar el botón "Continuar con Facebook" para agilizar el proceso si ya tienes la sesión iniciada en el navegador.

Esto significa que podrías crear una cuenta nueva de Instagram para el canal de ajedrez usando exactamente el mismo Gmail que ya usas para tu Facebook, sin tener que inventar otro correo.

---

### 🤔 ¿Cuenta existente o cuenta nueva? Lo que realmente importa

Aquí está el punto clave. Para poder publicar automáticamente vía API, **la API de Instagram Graph solo funciona con cuentas Business o Creator**, y además **exige que esa cuenta esté vinculada a una página de Facebook**. Las cuentas personales no pueden autorizar el acceso a la API en absoluto.

Dicho esto, la comparación entre tus dos opciones es esta:

- **Usar tu cuenta de Instagram existente (1 mes, sin publicaciones)**: Puedes convertirla a Business o Creator en unos pocos clics desde la app, sin perder nada. Es la vía más rápida y limpia. Una cuenta con un mes de antigüedad, aunque sea poca, transmite una señal ligeramente más "normal" al sistema que una cuenta creada ayer, lo cual es un detalle menor pero no irrelevante si vas a automatizar publicaciones.
- **Crear una cuenta nueva desde cero**: También es válido, pero una cuenta recién creada tiene "poco historial" a ojos del algoritmo. Si empiezas a publicar 3 veces al día desde el día 1, puedes activar señales de alerta. Si optas por esta vía, conviene hacer un periodo de "calentamiento" (unas semanas de actividad manual moderada) antes de lanzar la automatización a pleno rendimiento.

**Mi recomendación para tu caso**: **usa tu cuenta existente y conviértela a Business**. No ganas nada creando una nueva si el nombre de usuario actual no te desagrada. Si el nombre de usuario actual es un problema (porque es personal o no encaja con la marca de ajedrez), entonces sí merece la pena crear una nueva con un `@handle` limpio y alineado con el canal. Pero el correo de Facebook te sirve en ambos escenarios.

---

### 📱 Paso a paso para Instagram (cuenta existente → Business)

1. **Abre la app de Instagram** e inicia sesión con la cuenta de un mes que ya tienes.
2. Ve a tu perfil (icono de persona abajo a la derecha) y toca el menú de tres líneas (☰) arriba a la derecha.
3. Entra en **Configuración y privacidad** → **Tipo de cuenta y herramientas** (o "Cuenta profesional", según la versión de la app).
4. Toca **"Cambiar a cuenta profesional"**.
5. Elige **"Empresa"** (Business) o **"Creador de contenido"** (Creator). Para un canal de contenido como el tuyo, **Creator** suele encajar mejor; para publicación vía API, ambas funcionan igual.
6. Selecciona una categoría (por ejemplo, "Entretenimiento" o "Juegos/Deportes") y completa el perfil si te lo pide. El proceso es gratuito y reversible.

Con esto, tu cuenta ya es "profesional" y está lista para el siguiente paso: vincularla a una página de Facebook.

---

### 🔗 Vincular Instagram Business con tu página de Facebook

Para que la API funcione, la cuenta de Instagram **debe estar conectada a una página de Facebook** (no basta con tu perfil personal de Facebook).

**Si aún no tienes una página de Facebook para el canal**, créala primero: en Facebook, ve al menú → Páginas → Crear nueva página. Es gratis y te llevará un par de minutos.

**Para vincularlas**:

1. Desde la app de Instagram (ya como cuenta profesional), ve a **Configuración** → **Cuenta** → **Compartir en otras apps** o busca la opción **"Vincular cuenta de Facebook"**.
2. Inicia sesión con la cuenta de Facebook que administra la página.
3. Selecciona la página de Facebook del canal de ajedrez.
4. Confirma la conexión.

También puedes hacerlo desde el otro lado: en la página de Facebook, ve a **Configuración** → **Cuentas vinculadas** → **Instagram** → **Conectar cuenta**. El resultado es el mismo: ambas quedan enlazadas.

---

### ⚙️ Lo que necesitas para la publicación automática (API de Meta)

Una vez tengas la cuenta de Instagram Business vinculada a tu página de Facebook, el paso técnico es crear una **app en Meta for Developers** (gratuita) y solicitar los permisos de publicación (`instagram_content_publish` para Instagram y `pages_manage_posts` para Facebook).

Un detalle importante que debes tener en cuenta: la API de Instagram Graph pasa por un **proceso de revisión de la app por parte de Meta** que puede tardar entre **2 y 12 semanas**. Durante ese tiempo no podrás publicar automáticamente en Instagram a través de la API oficial. Es un trámite administrativo, no técnico, pero conviene iniciarlo cuanto antes para que no te pille por sorpresa cuando el pipeline de videos esté listo.

Los límites de publicación que tendrás una vez aprobada la app son holgados para tu volumen: **25 publicaciones al día en Instagram** y **30 al día en Facebook**. Tus 3 videos diarios quedan muy por debajo de ambos umbrales.

---

### 📋 Resumen de tu plan de acción en Meta

| Paso | Acción | Dónde |
|---|---|---|
| 1 | Convertir tu cuenta de Instagram existente a Business/Creator | App de Instagram |
| 2 | Crear (si no la tienes) una página de Facebook para el canal | Facebook |
| 3 | Vincular la cuenta de Instagram Business con la página de Facebook | Instagram o Facebook |
| 4 | Crear una app en Meta for Developers y solicitar permisos de publicación | developers.facebook.com |
| 5 | Esperar la revisión de la app (2–12 semanas) | — |
| 6 | Configurar tu script para publicar Reels vía API | Tu código (Node.js) |

En resumen: **no crees una cuenta nueva salvo que el nombre de usuario actual sea un estorbo**. Convierte la que tienes a Business, vincúlala a una página de Facebook y empieza el trámite de la app de Meta cuanto antes. El correo de Facebook te sirve perfectamente como identificador para todo el ecosistema.

*****************************
Quiero publicar 3 a 6 videos diarios en youtube, facebook e instagram. Quiero hacerlo todo automático, hasta las publicaciones. Ya tengo las 3 cuentas y lo de Remotion.

Ya está todo el pipeline: elige el puzzle, escribe la narración, genera voz, video y
  portada, los programa en una cola y los publica en YouTube, Facebook e Instagram. Lo
  probé con un video real (el 002, un mate en 2) y queda con el mismo estilo que el 001.
  La publicación todavía no la he probado: faltan las claves de las tres cuentas, y eso
  solo lo puedes hacer tú.

  Cómo funciona
  - Puzzles: salen de la base pública de Lichess (gratuita). Quedan unos 262.000 mates en
    2 y en 3 populares, así que hay para años. Cada uno se comprueba con tu validar.mjs
    antes de usarse.
  - Narración: sale de grupos de frases para cada parte (gancho, intro, pistas, cada tipo
    de jugada, cierre, portada y textos de publicación). Se eligen al azar sin repetir las
    de los últimos videos. Las frases cambian según la jugada: sacrificio, jaque doble,
    rey que huye, pieza que tapa el jaque. Si el mate tiene nombre conocido, lo dice ("el
    famoso mate del pasillo"), y la jugada brillante lleva el "!!".
  - Sincronía: la pieza se mueve justo cuando la voz la nombra.
  - Colchón de un día: pnpm generar prepara los videos de mañana. Si alguno no te
    gusta, pnpm cola vetar <id> y no se publica.
  - Publicación: pnpm publicar sube como mucho un video por ejecución. Si el servidor
    estuvo apagado, los atrasados salen espaciados y no todos de golpe. Cada plataforma se
    reintenta por separado y nunca se publica dos veces en la misma.
  - Velocidad: cada video tarda alrededor de 1 minuto entre voz, render y portada.

  Lo que tienes que hacer tú (los pasos completos están en docs/automatizacion.md):
  1. YouTube: crear un proyecto en Google Cloud con su cliente OAuth y luego correr pnpm
     auth:youtube. La app tiene que quedar "En producción"; si se queda en "Prueba",
     el acceso caduca cada 7 días y deja de publicar.
  2. Meta: crear una app en modo desarrollo, sacar un token en el Graph API Explorer y
     correr pnpm auth:meta <token>. Como es para tus propias cuentas, no hace falta
     la revisión de Meta de 1 a 4 semanas que menciona tu Readme.
  3. Probar cada plataforma con el 002: pnpm publicar --id 002 --ya --solo youtube
     --privado. Ojo: en Facebook e Instagram no existe "privado", así que esas pruebas se
     publican de verdad.
  4. Servidor Linux: copiar el proyecto con tu .env, ejecutar pnpm install --frozen-lockfile y pnpm importar, y
     añadir las dos líneas de cron de la guía con tu zona horaria.

  Lo que debes saber
  - YouTube: antes, los proyectos sin auditar subían todo en privado. Hay fuentes que
    dicen que Google lo quitó en noviembre de 2026 y otras que no. Si al publicar sale el
    aviso de "private", habrá que pedir la auditoría.
  - ElevenLabs es el único coste: unos 75.000 caracteres al mes con 4 videos al día, y
    unos 110.000 con 6. Revisa que tu plan alcance.
  - El 002 está programado para mañana a las 09:00. Solo saldrá si a esa hora ya están las
    claves y algo está ejecutando publicar.
  - Horarios: por defecto son 4 videos al día (09:00, 13:00, 17:00 y 20:30). Se cambian en
    config/automatizacion.json.

  Cuando tengas las claves, puedo hacer contigo las primeras publicaciones de prueba. Si
  me das acceso SSH al servidor, también puedo dejarlo instalado allí.

  Fuentes:
  - YouTube videos.insert (https://developers.google.com/youtube/v3/docs/videos/insert)
  - YouTube: auditorías de cuota
    (https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)
  - Socialync: cuotas de YouTube 2026
    (https://www.socialync.io/blog/youtube-api-quota-and-upload-limits-2026)
  - Blotato: precios de la API de YouTube
    (https://www.blotato.com/blog/youtube-api-pricing)
  - Instagram: publicación de contenido
    (https://developers.facebook.com/documentation/instagram-platform/content-publishing)
  - Instagram: subidas resumibles (https://developers.facebook.com/documentation/instagram
    -platform/content-publishing/resumable-uploads)
  - Instagram: límite de publicación (https://developers.facebook.com/docs/instagram-platf
    orm/instagram-graph-api/reference/ig-user/content_publishing_limit)
  - Facebook: API de Reels
    (https://developers.facebook.com/docs/video-api/guides/reels-publishing)
    