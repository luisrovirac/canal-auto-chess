# Automatización: de Lichess a YouTube, Facebook e Instagram

> **Versión multiusuario.** Los datos están en PostgreSQL y cada cuenta conecta sus servicios en el panel → **Mi cuenta**: donde esta guía diga «copia en `.env`», `pnpm auth:youtube` o `pnpm auth:meta`, hazlo allí (esos dos comandos ya no existen, y el cliente de Google es de tipo *Aplicación web*). Los comandos con retos necesitan `--usuario correo`. Despliegue y cron: [multiusuario.md](multiusuario.md).

```
banco Lichess ──► generar (día anterior) ──► data/cola/<id>.json ──► publicar (cada 10 min) ──► YT · FB · IG
                   validar · plantillas · voz · render · portada          ▲
                                                                     tú: pnpm panel (aprobar)
```

- **Contenido**: puzzles de la base pública de Lichess (CC0), solo mates en 2 y 3 populares. Cada uno se vuelve a validar con `validar.mjs` (mate forzado, sin mate más corto, clave única).
- **Narración**: opciones en `config/opciones.json`, que se gestionan en el panel → **Opciones** (ganchos, mensajes, intros, pistas, frases de cada tipo de jugada, cierres, portadas y textos de publicación). Se elige al azar entre las activas, evitando las usadas en los últimos videos.
- **Sincronía**: la pieza se mueve cuando la voz empieza a nombrar la jugada (tiempos de palabra de ElevenLabs).
- **Colchón**: `generar` prepara los videos de **mañana**. Solo se publica lo que apruebes en el panel (se puede desactivar en Ajustes).

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm importar` | Descarga Lichess y crea `data/banco.jsonl` (una vez; ~3 min) |
| `pnpm generar` | Rellena los huecos de mañana (`config/automatizacion.json → horas`) |
| `pnpm generar --fecha 2026-12-24 --n 2` | Día concreto / solo N videos |
| `pnpm generar --etapa 1` | Solo define los retos de mañana: sin voz ni video, sin gasto |
| `pnpm producir` | Crea los videos de todos los retos en «etapa 1 · revisado» (o de los que indiques: `pnpm producir 12 13`) |
| `pnpm publicar` | Publica el siguiente video vencido (uno por ejecución) |
| `pnpm publicar --id 002 --ya --solo youtube --privado` | Prueba manual |
| `pnpm probar:instagram 002` | Prueba Instagram sin publicar |
| `pnpm muestras` | Rehace las imágenes de muestra de las portadas que enseña el panel (solo si cambia su diseño) |
| `pnpm panel` | Abre el panel en http://localhost:4600 |
| `pnpm rehacer 12` | Regenera voz, video y portada tras editar un puzzle |
| `pnpm metricas` | Descarga las métricas de lo publicado |
| `pnpm cola` | Lo pendiente y lo reciente, con errores por plataforma |
| `pnpm cola revisar 12` / `aprobar 12` / `vetar 12` / `reactivar 12` / `mover 12 2026-12-23 09:00` | Gestionar la cola |

Ajustes en `config/automatizacion.json`: `horas` (3–6 entradas = videos al día), mezcla mate en 2 / mate en 3, rango de rating, plataformas activas, días que se guardan los MP4 tras publicar.

## Panel

**Lanzar las etapas**: en Resumen y en Videos hay tres tarjetas: *Pack de videos*, *Etapa 1 · Definir el reto* y *Etapa 2 · Crear el video*. Dentro de cada video están las dos etapas, para ese video.

**Pack de videos** (Resumen o Videos → Crear un pack): crea hasta 28 de una vez turnando los tipos de reto (mate, brillante, final, ventaja, mate…). Los tipos salen de `config/tipos.json` (solo los activos): se marcan los que se quieran y se ordenan arrastrando. El reparto *Normal* sigue ese orden hueco a hueco; *Al azar cada día* sortea, día por día, en qué horario va cada uno de sus retos (se ve antes de crear y se puede volver a sortear). Van a los primeros huecos libres desde ahora o, si se desmarca esa casilla, desde una fecha y una hora; nunca mueven ni pisan los ya programados. Las horas son las de Ajustes. Con *Etapa 1* solo se definen; con *Etapa 2* se crea también el video, que queda sin revisar. En la terminal: `pnpm generar --etapa 1 --huecos 2026-12-27_13:00,2026-12-27_17:00 --tipos final,mate`.

**Tipos de reto** (panel → Tipos de reto, `config/tipos.json`): Mate, Jugada brillante, Final y Lograr ventaja, y los que se añadan. Cada uno dice qué etiquetas de Lichess pide y excluye, cuántas jugadas tiene la solución y con qué frecuencia sale. Las frases se reparten en Opciones con «Vale para» (campo `tipos` de cada opción; sin él, vale para todos). En el JSON del reto: `tipo` y `remate` (el rótulo de la última jugada); sin ellos, es un mate.
Los mates se comprueban aquí; en los demás se confía en la solución de Lichess, que ya la analizó con un motor. Una posición propia sin mate no se puede comprobar: el panel avisa.

**Definir reto** (panel → Definir reto): se elige el tipo, la posición, los textos y la portada; lo que quede «Al azar» sale de las opciones activas. Con **Cuántos retos** (hasta 28) se definen varios de una vez: llenan los huecos libres desde la fecha y la hora elegidas, aunque sean de varios días. En la terminal: `pnpm generar --etapa 1 --tipo final --jugadas 3`.

**Portadas**: en Opciones → *Estilos*, *Piezas* y *Colores de portada* se ve cada una y se activa o desactiva para los retos nuevos. En un reto se eligen con imágenes, y **Probar la portada** la crea con sus textos sin guardar nada (`out/prueba-<id>.png`). En el JSON: `portada.variante`, `portada.pieza` (rey, dama, torre, caballo, alfil) y `portada.color` (blancas, negras). Los estilos Zoom, Tablero y Mitad enseñan la posición y no usan pieza ni color. El acento de los estilos planos (Zoom, Pieza grande, Tablero y Mitad) es lima `#c8f031`, en `src/Portada.tsx`; si se cambia, hay que rehacer las muestras con `pnpm muestras`.

`pnpm panel` → http://localhost:4600. Sirve para revisar, editar, aprobar o desaprobar, crear y borrar videos, ver los días cubiertos y las métricas. El panel no publica: eso lo hace `publicar.mjs` desde el cron.

Al abrir un video, la columna de al lado muestra el mismo grupo elegido en Videos (por ejemplo, «Etapa 1 · sin revisar») para pasar de uno a otro sin volver atrás. El grupo se cambia ahí mismo; si hay cambios sin guardar, avisa antes de salir.

### Etapas y estados

Los videos se numeran con cinco cifras (`00001`). En los comandos vale el número corto (`12`).

| Estado | Qué significa | Cómo se avanza |
|---|---|---|
| Etapa 1 · sin revisar | El reto está definido, sin voz ni video | «Dar por revisado» |
| Etapa 1 · revisado | Listo para crear el video | «Crear el video», «Crear los N videos» o `pnpm producir` |
| Etapa 2 · sin revisar | El video está creado | «Dar por revisado» |
| Etapa 2 · revisado | Visto, pero todavía no sale | «Aprobar para publicar» |
| Etapa 2 · aprobado | Sale a su hora (si la publicación no está en pausa) | — |

Además: *desaprobado*, *publicado*, *publicado en parte* y *con errores*. Editar un reto lo devuelve a «sin revisar» en su etapa. «Devolver a la etapa 1» y «Cambiar el puzzle» descartan el video actual. Al crear se puede elegir entre dos etapas, de una vez (como antes) o una posición propia.

- **Pausa** (`publicacion.activa` en la configuración): mientras esté en `false`, el cron no publica nada. Solo se salta con `pnpm publicar --id X --ya`.
- **Aprobación** (`publicacion.requiereAprobacion`): lo que no esté aprobado no sale. Editar un video anula su aprobación.
- **Fuera de hora** (`publicacion.retrasoMaxHoras`, 6): un video con más retraso no sale solo; hay que darle otra fecha. Evita una ráfaga al quitar la pausa.
- **Reprogramar los atrasados** (Resumen y Videos): pasa los videos cuya hora ya pasó a los primeros huecos libres, en orden, y enseña las fechas antes de aplicarlas. No incluye los que todavía van a salir solos, los desaprobados ni los publicados en parte.
- **Desde otro equipo de la red**: pon `PANEL_CLAVE=...` en `.env` y arranca con `PANEL_HOST=0.0.0.0`. La conexión no va cifrada: úsalo solo en tu red local, no lo abras a internet.

## Configuración única de cuentas

### YouTube

1. [console.cloud.google.com](https://console.cloud.google.com) → proyecto nuevo → *APIs y servicios* → habilitar **YouTube Data API v3**.
2. *Pantalla de consentimiento OAuth*: tipo **Externo**. Añade tu correo como usuario de prueba y luego pulsa **Publicar app (En producción)**. Si se queda en "Prueba", el token caduca cada 7 días y la publicación se cae. No hace falta verificar la app para uso propio: Google solo mostrará el aviso de "app no verificada" al autorizar.
3. *Credenciales* → crear **ID de cliente OAuth** → tipo **App de escritorio**. Copia en `.env`:
   ```
   YT_CLIENT_ID=...
   YT_CLIENT_SECRET=...
   ```
4. `pnpm auth:youtube`, abre la URL e inicia sesión con la cuenta **del canal**. Se guarda `YT_REFRESH_TOKEN`.
5. Prueba: `pnpm publicar --id <id> --ya --solo youtube --privado`.

> ⚠️ Antes, los proyectos sin auditar subían todo en **privado**. Hay fuentes que dicen que Google lo quitó en noviembre de 2026 y otras que no. Si al publicar ves el aviso `YouTube lo dejó en "private"`, pide la auditoría en el [formulario de la API](https://support.google.com/youtube/contact/yt_api_form). Cuota: unas 100 subidas al día, así que 6 caben de sobra.

### Métricas de YouTube

La cuota normal de lectura de la API está agotada en este proyecto, así que las métricas salen de otra API:

1. En Google Cloud (proyecto del canal) busca **YouTube Analytics API** y pulsa *Enable*.
2. Si el panel pide permiso, vuelve a conectar YouTube en **Mi cuenta** y acepta ver los informes de YouTube Analytics.

Mientras Analytics falle, se intenta leer lo básico (vistas, me gusta y comentarios) de la YouTube Data API.

### Facebook + Instagram

Requisito: el Instagram es **profesional** (Creador o Empresa) y está **vinculado a tu página de Facebook**. Cómo hacerlo: [xPasos.md](xPasos.md).

1. [Crear app](https://developers.facebook.com/apps/creation/): nombre y correo → casos de uso **Manage everything on your Page** y el de **Instagram** (gestionar mensajes y contenido) → en *Business*, "I don't want to connect a business portfolio yet" → *Go to dashboard*.
2. En *Use cases → Customize* añade los permisos que falten de esta lista:
   - Publicar: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `business_management`, `instagram_basic`, `instagram_content_publish`
   - Métricas: `read_insights`, `pages_manage_engagement`, `instagram_manage_insights`
3. *App settings → Basic*: copia en `.env`:
   ```
   META_APP_ID=...
   META_APP_SECRET=...
   ```
   En la misma pantalla rellena icono, categoría, *Privacy Policy URL*, *Terms of Service URL* y *User data deletion* (sirve la misma página `privacidad.html` para las tres).
4. **Pasa la app a modo Live.** En modo desarrollo, lo que publica la app solo lo ven sus administradores ([documentación](https://developers.facebook.com/documentation/development/build-and-test/app-modes)). Para usarla solo con tus propias cuentas basta el acceso estándar.
5. [Graph API Explorer](https://developers.facebook.com/tools/explorer) → elige tu app → *Generate Access Token* con todos los permisos del paso 2. Al autorizar, marca tu página y tu Instagram.
6. `pnpm auth:meta <ese token>` (si tienes varias páginas, añade `--pagina "Nombre"`). Guarda `META_PAGE_ID`, `META_PAGE_TOKEN` (no caduca) e `IG_USER_ID`, y avisa si falta algún permiso.
7. Prueba, con el video aprobado en el panel: `pnpm publicar --id <id> --ya --solo facebook`, y luego `--solo instagram`. **En Meta no existe "privado": estas pruebas se publican de verdad.** Mira el Reel desde una ventana sin sesión para confirmar que es público.

### Instagram: enlace temporal en GitHub

La subida directa de Instagram falla con `Meta subida 500` desde el 22 de diciembre de 2026. `publicar` la intenta igualmente y, si falla, sube el MP4 a un repositorio público de GitHub, le pasa el enlace a Instagram y lo borra al terminar. Configuración, una sola vez:

1. En GitHub crea un repositorio **público** solo para esto, por ejemplo `videos-temporales`, marcando *Add a README file* (vacío no sirve).
2. [Crea un token fine-grained](https://github.com/settings/personal-access-tokens/new): *Only select repositories* → ese repositorio; *Permissions → Contents → Read and write*. Apunta la caducidad: al vencer, Instagram dejará de publicar.
3. En `.env`:
   ```
   ALOJAMIENTO_GITHUB_REPO=tu-usuario/videos-temporales
   ALOJAMIENTO_GITHUB_TOKEN=...
   ```
4. `pnpm probar:instagram <id>`: recorre todo el camino **sin publicar**.

El video es público con un nombre aleatorio durante unos minutos. También se puede dar un enlace propio: `pnpm publicar --id <id> --ya --solo instagram --video-url https://...mp4`.

Límites de Meta: Instagram admite unas 100 publicaciones por API cada 24 h y los Reels de Facebook, 30. Con 6 al día sobra.

## Windows (pruebas en el PC)

El equivalente del cron es una tarea del Programador de tareas, `AjedrezCanal-Publicar`, que ejecuta `publicar.mjs` cada 10 minutos.

| Comando | Qué hace |
|---|---|
| `pnpm tarea instalar -Simular` | Instala la tarea en simulación: apunta qué publicaría, sin publicar |
| `pnpm tarea instalar` | La instala de verdad (sustituye a la simulada). **Publica en las cuentas reales** |
| `pnpm tarea estado` | Modo, última y próxima ejecución, y últimas líneas del registro |
| `pnpm tarea quitar` | La borra |

Registro: `data/publicar.log`. La tarea solo corre con tu sesión de Windows abierta y el PC encendido, sin suspender; al volver, publica lo vencido si no supera `retrasoMaxHoras`. Quítala antes de activar el cron del servidor: cada equipo tiene su propia cola y se publicaría dos veces.

## Servidor Linux

```bash
# dependencias del sistema (Debian/Ubuntu)
sudo apt install -y ffmpeg libnss3 libdbus-1-3 libatk1.0-0 libatk-bridge2.0-0 libgbm1 libasound2 \
  libxrandr2 libxkbcommon0 libxfixes3 libxcomposite1 libxdamage1 libpango-1.0-0 libcairo2 libcups2
# Node 22.15+ (hace falta zstd en zlib)
node -v
# pnpm con el instalador oficial (sin npm)
curl -fsSL https://get.pnpm.io/install.sh | sh -

# copiar el proyecto (sin node_modules, out ni data/lichess), luego:
pnpm install --frozen-lockfile
cp /ruta/segura/.env .env          # el .env del PC, con todos los tokens ya autorizados
pnpm importar
pnpm generar --n 1           # prueba: debe dejar 1 video en out/
```

La portada 3D usa WebGL. En Linux sin GPU se usa `swangle` (por CPU) automáticamente. Si sale negra, prueba con `REMOTION_GL=angle-egl` en el entorno.

**cron** (`crontab -e`). Pon la zona horaria en la que quieres publicar:

```cron
TZ=America/Mexico_City
CRON_TZ=America/Mexico_City
# genera los videos de mañana (cada hora; si ya están, no hace nada)
15 * * * *  cd /home/USUARIO/AjedrezCanal && /usr/bin/node scripts/generar.mjs  >> data/generar.log 2>&1
#   en dos etapas: usa  pnpm generar --etapa 1  en esa línea y crea los videos desde el panel
#   (o añade otra línea con  pnpm producir  para que se creen solos los ya revisados)
# publica lo que toque
*/10 * * * * cd /home/USUARIO/AjedrezCanal && /usr/bin/node scripts/publicar.mjs >> data/publicar.log 2>&1
# métricas, dos veces al día
40 8,20 * * * cd /home/USUARIO/AjedrezCanal && /usr/bin/node scripts/metricas.mjs >> data/metricas.log 2>&1
```

Las horas de `config/automatizacion.json` se interpretan en la zona horaria del proceso (`TZ`).

**Revisión diaria (opcional)**: los videos de mañana están en `out/puzzle-<id>.mp4` desde poco después de medianoche. `pnpm cola` muestra cuáles son.

## Costes

- Lichess, APIs de YouTube y Meta, y Remotion para uso individual: 0 €.
- **ElevenLabs** es el único coste variable, y se paga al **generar** (no al publicar). De media, 257 caracteres un mate en 2 y 332 un mate en 3: ~287 por video. Con `eleven_v4` el historial de la cuenta muestra ~0,44 créditos por carácter (diciembre de 2026), unos 126 créditos por video: ~15.000 al mes con 4 al día y ~23.000 con 6. Si pasara a 1 crédito por carácter: ~34.000 y ~52.000. Al rehacer un video solo se pagan las frases cambiadas. Si se acaban los créditos, `generar` falla y lo deja en `data/generar.log`.

***************
Estás bien: esa es la página de inicio de Google Cloud. Ahora mismo estás dentro de otro
  proyecto tuyo ("Verificador de Pagos"). Crea uno nuevo solo para el canal, para que la
  cuota de YouTube y la pantalla de permisos no se mezclen con esa otra app.

  No necesitas el "Free Trial" ni poner tarjeta. Ignora el botón Start free de arriba.

  1. Crear el proyecto

  1. Haz clic en el botón Verificador de Pagos (arriba a la izquierda, junto al logo).
  2. En la ventana que se abre, pulsa New project (arriba a la derecha).
  3. En el nombre pon, por ejemplo, Canal Ajedrez, y pulsa Create.
  4. Cuando termine, vuelve a pulsar el selector de proyecto y elige "Canal Ajedrez".
     Comprueba que el botón de arriba ya muestra ese nombre.

  2. Habilitar la API de YouTube

  1. Escribe YouTube Data API v3 en la barra de búsqueda de arriba.
  2. Ábrela y pulsa Enable.

  3. Pantalla de consentimiento

  1. Ve al menú ☰ → APIs & Services → OAuth consent screen. Puede aparecer como "Google
     Auth Platform"; pulsa Get started.
  2. App name: Canal Ajedrez. User support email: tu correo.
  3. Audience: elige External.
  4. Contact information: tu correo. Acepta los términos y pulsa Create.
  5. En el menú de la izquierda entra en Audience y pulsa Publish app → Confirm. Así el
     estado queda en "In production".
     - Este paso es importante: si se queda en "Testing", el acceso caduca cada 7 días y
       deja de publicar.
     - No hace falta mandar nada a verificar.

  4. Crear las credenciales

  1. En el menú de la izquierda entra en Clients (o en Credentials → Create credentials →
     OAuth client ID).
  2. Application type: elige Desktop app. Ponle de nombre publicador y pulsa Create.
  3. Copia el Client ID y el Client secret y pégalos en el archivo .env del proyecto:
  YT_CLIENT_ID=xxxxxxxx.apps.googleusercontent.com
  YT_CLIENT_SECRET=GOCSPX-xxxxxxxx
     No me los pegues aquí en el chat: escríbelos directamente en .env.

  5. Autorizar el canal

  Ejecuta en la terminal:
  pnpm auth:youtube
  Abre la URL que aparece e inicia sesión con la cuenta que tiene el canal. Si tienes
  varios canales, elige el de ajedrez. Google te mostrará el aviso "Google no ha
  verificado esta app": pulsa Configuración avanzada → Ir a Canal Ajedrez (no seguro) →
  Continuar. Es tu propia app, así que no hay riesgo.

  Cuando termine, la terminal debe decir ✓ Autorizado el canal "...". Avísame y hacemos la
  primera subida de prueba en privado con el 002.

  ******************************

  Sí, selecciona fischerteachchess. Ya tienes un proyecto creado para el canal, así que no
  hace falta crear otro: sáltate el paso 1.

  Una aclaración: esto es un proyecto de Google Cloud, no el canal. Que se llamen igual
  solo sirve para orientarte. El canal de YouTube se elige más adelante, en el paso 5 (npm
  run auth:youtube), al iniciar sesión con la cuenta dueña de fischerteachchess.

  Como el proyecto ya existía, puede que tenga cosas configuradas. Al seguir los pasos:
  - Paso 2 (API): si en lugar de Enable ves Manage, ya está habilitada. Sigue al paso 3.
  - Paso 3 (consentimiento): si no aparece Get started y ves directamente el panel de la
    app, entra en Audience y fíjate en el Publishing status. Si dice Testing, pulsa
    Publish app. Tiene que quedar en In production.
  - Paso 4 (credenciales): si ya hay un cliente creado, mira su tipo. Si es Desktop,
    puedes usarlo. Si es de otro tipo (por ejemplo, Web application), crea uno nuevo de
    tipo Desktop app.
  Ya no se usa npm en ninguna parte del proyecto: las dependencias, los scripts y la
  documentación pasan todos por pnpm. Comprobé que los comandos, la cola, el render del
  video y la portada siguen funcionando igual.

  Qué cambió:
  - Dependencias: convertí el archivo de versiones de npm al de pnpm (pnpm-lock.yaml)
    conservando las mismas versiones. Después borré package-lock.json y reinstalé todo con
    pnpm 12.14. En package.json quedó fijado "packageManager": "pnpm@12.14.0".
  - Scripts de instalación bloqueados: pnpm 12 no ejecuta scripts de instalación de
    terceros salvo que los autorices. El único que pedía permiso era esbuild, y lo dejé
    denegado en pnpm-workspace.yaml porque no hace falta: su programa ya viene incluido.
  - Sin npx: render.mjs y portada.mjs ahora llaman directamente a la copia de Remotion
    instalada en el proyecto.
  - Documentación y comentarios: cambié todas las referencias en docs/, en los scripts y
    en la skill create-video. Para el servidor, la guía instala pnpm con su instalador
    oficial, sin npm.

  Cómo se escriben ahora los comandos (ya no hace falta --):
  pnpm auth:youtube
  pnpm generar --n 1
  pnpm publicar --id 002 --ya --solo youtube --privado
  pnpm cola vetar 012

  Ya puedes seguir con el paso 5: pnpm auth:youtube.

  Este error sale porque la app sigue en modo "Testing": en ese modo solo pueden entrar
  los correos que hayas añadido como probadores. Es justo el paso 3.5, que no llegó a
  aplicarse.

  Arreglo (en Google Cloud, con el proyecto fischerteachchess seleccionado):
  1. Abre menú ☰ → APIs & Services → OAuth consent screen. Puede aparecer como Google
     Auth Platform.
  2. En el menú de la izquierda, entra en Audience.
  3. En Publishing status verás Testing. Pulsa Publish app → Confirm.
  4. Comprueba que ahora dice In production.

  Atajo directo: https://console.cloud.google.com/auth/audience?project=fischerteachchess

  No envíes nada a verificar. Si te ofrece "Prepare for verification", ignóralo.

  Luego reintenta:
  - Si la terminal donde corriste pnpm auth:youtube sigue abierta y esperando, vuelve a
    abrir la misma URL en el navegador.
  - Si ya la cerraste, ejecuta otra vez pnpm auth:youtube.

  Esta vez, en lugar del bloqueo, verás el aviso "Google no ha verificado esta app". Pulsa
  Configuración avanzada (Advanced) → Ir a Canal Ajedrez (no seguro) → Continuar, y marca
  los permisos que te pida.

  Hay otra forma de quitar el bloqueo: añadir tu cuenta en Audience → Test users y dejar
  la app en Testing. Pero así el permiso caduca cada 7 días y la publicación automática se
  cortaría sola, por eso es mejor publicar la app.

  Correcto: el aviso dice lo que falta. Google pide en Branding una página de inicio y una
  política de privacidad, y las dos tienen que ser URLs públicas. Para uso propio basta
  con que existan y sean coherentes; nadie las revisa a fondo.

  Te dejé las dos páginas preparadas en el proyecto:
  - legal/index.html: página de inicio. Explica que es una herramienta privada del canal
    fischerteachchess.
  - legal/privacidad.html: política de privacidad. Incluye los permisos que usa, que los
    tokens solo se guardan en tu equipo y la mención a la política de datos de Google.

  No puse tu correo en ninguna. Como contacto aparece "a través del canal". Si prefieres
  poner un correo, dímelo y lo cambio.

  1. Publicarlas gratis con GitHub Pages

  1. Entra en https://github.com y crea una cuenta si no tienes.
  2. Pulsa New repository. De nombre pon exactamente luisrovirac.github.io (tu usuario de
     GitHub), márcalo Public y pulsa Create repository.
  3. Pulsa uploading an existing file y arrastra los dos archivos de
     legal/ de este proyecto. Pulsa Commit changes.
  4. Espera 1 o 2 minutos y comprueba que abren:
     - https://luisrovirac.github.io/
     - https://luisrovirac.github.io/privacidad.html

  2. Rellenar Branding en Google Cloud

  En el menú de la izquierda entra en Branding:
  - App name: Canal Ajedrez. User support email: tu correo.
  - Application home page: https://luisrovirac.github.io/
  - Application privacy policy link: https://luisrovirac.github.io/privacidad.html
  - Terms of service: déjalo vacío.
  - Authorized domains: luisrovirac.github.io
  - Developer contact: tu correo.

  Pulsa Save.

  3. Volver a Audience

  Pulsa Publish app → Confirm. Ahora debería dejarte. Después reintenta pnpm auth:youtube.

  Si te encuentras otro aviso, mándame la captura.

✻ Crunched for 34s · done 11:11 p.m.

> [Image #6] ...que debo poner?
  ⎿  [Image #6]

● Campo por campo:

  ┌──────────────────┬────────────────────────────────────────────────────────────────┐
  │      Campo       │                           Qué poner                            │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ User support     │ Déjalo como está (tu correo).                                  │
  │ email            │                                                                │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ App logo         │ Nada. No subas logo. Como dice el texto de la pantalla, si     │
  │                  │ subes un logo Google te obliga a pasar la verificación.        │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ Application home │ https://luisrovirac.github.io/                                   │
  │  page            │                                                                │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ Application      │                                                                │
  │ privacy policy   │ https://luisrovirac.github.io/privacidad.html                    │
  │ link             │                                                                │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ Application      │                                                                │
  │ terms of service │ Vacío.                                                         │
  │  link            │                                                                │
  ├──────────────────┼────────────────────────────────────────────────────────────────┤
  │ Authorized       │                                                                │
  │ domains → + Add  │ luisrovirac.github.io (sin https:// ni barra final)              │
  │ domain           │                                                                │
  └──────────────────┴────────────────────────────────────────────────────────────────┘

  Cambia luisrovirac por tu usuario de GitHub. Antes de rellenar esto tienes que haber
  subido las dos páginas al repositorio luisrovirac.github.io (el paso 1 que te expliqué).
  Abre las dos URLs en el navegador para comprobar que cargan.

  Más abajo, en Developer contact information, pon también tu correo.
  Luego pulsa Save.

  Después ve a Audience → Publish app → Confirm, y reintenta pnpm auth:youtube
  
  ****************************
  YouTube aceptó la subida en oculto: https://youtube.com/shorts/sZt6meShZMI

  La API respondió unlisted, no private, así que todo indica que tu proyecto no tiene el
  bloqueo a privado y los videos públicos saldrán públicos.

  Para estar seguros, compruébalo en Studio. Antes, ese bloqueo se aplicaba unos minutos
  después de la subida y no siempre se reflejaba en la respuesta. No puedo consultarlo yo
  por la API porque el compartimento general de cuota está a 0.

  1. Espera unos 5 minutos y entra en https://studio.youtube.com → Contenido.
  2. En la columna Visibilidad, "PRUEBA oculta – Mate en 2…" debe decir Oculto (Unlisted).
     - Si dice Oculto, YouTube está listo.
     - Si dice Privado con un aviso de "bloqueado" o "restringido", el proyecto necesita
       la auditoría y te ayudo con el formulario.
  3. Después, borra los dos videos de prueba (el privado y el oculto) para que no queden
     en el canal.

  Cuando lo confirmes, seguimos con Facebook e Instagram, que es el siguiente bloque de
  configuración.

  