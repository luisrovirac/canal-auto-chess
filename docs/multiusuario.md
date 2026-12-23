# Versión multiusuario: PostgreSQL y túnel de Cloudflare

Cómo pasar el servidor a esta versión. Supone hechos los pasos 3, 4 y 6 de `despliegueServer.md` (herramientas, código y prueba de render). **Sustituye a sus pasos 5, 7, 8 y 9.**

Cambia `USUARIO` por tu usuario de Linux, `TUDOMINIO` por tu dominio y `tu@correo.com` por el correo con el que entrarás.

## Qué cambia

| | Antes | Ahora |
|---|---|---|
| Datos | Archivos JSON | PostgreSQL |
| Videos, portadas y voces | `out/`, `public/voz/` | `data/usuarios/<id>/`, una carpeta privada por cuenta |
| Entrar | Sin cuenta, o una clave común | Correo y contraseña. Registro solo con invitación |
| Claves de ElevenLabs, YouTube, Meta y GitHub | `.env` | Cada persona pone las suyas en **Mi cuenta**; se guardan cifradas |
| `git pull` | Chocaba con lo que cambiaba el panel | El panel ya no toca archivos de git |

**Aislamiento.** Cada fila lleva su dueño y PostgreSQL (seguridad por filas) solo devuelve las del usuario de la sesión, aunque el código olvide filtrar. Los administradores gestionan cuentas e invitaciones, pero el panel no les enseña los retos, videos ni claves de otros. Quien tenga acceso al servidor (tú) sí puede llegar técnicamente a los datos.

**Común a todos:** el banco de puzzles, la zona horaria del servidor y el render, que hace un video cada vez, por turnos.

## 1. Parar la versión anterior

> ⚠️ Antes de activar el cron nuevo no puede quedar nada más publicando, o los videos saldrán dos veces.

En el PC: `pnpm tarea quitar` y cierra el panel. En el servidor: quita las líneas de este proyecto de `crontab -e` y, si ya creaste el servicio, `sudo systemctl stop ajedrez-panel`.

Si aún no copiaste los datos del PC, hazlo ahora (paso 5 de `despliegueServer.md`, apartado b). Si los copiaste hace días y el PC siguió publicando, **cópialos otra vez**: la cola dice qué está ya publicado.

## 2. PostgreSQL

```bash
sudo apt install -y postgresql
CLAVE_BD=$(openssl rand -hex 24)
sudo -u postgres psql -c "create role ajedrez login password '$CLAVE_BD'"
sudo -u postgres createdb -O ajedrez ajedrez
echo "DATABASE_URL=postgresql://ajedrez:$CLAVE_BD@127.0.0.1:5432/ajedrez"
echo "CLAVE_MAESTRA=$(openssl rand -hex 32)"
```

Copia las dos últimas líneas en el `.env` del servidor y añade la dirección pública. **No borres todavía** las claves que ya tiene: el paso 4 las usa.

```
DATABASE_URL=...
CLAVE_MAESTRA=...
URL_PUBLICA=https://ajedrez.TUDOMINIO
```

Quita `PANEL_HOST` y `PANEL_CLAVE` si los pusiste. Guarda `CLAVE_MAESTRA` también fuera del servidor: sin ella no se pueden descifrar las claves de los usuarios. No abras el puerto 5432: la base de datos solo se usa desde el propio servidor.

## 3. Código y tablas

```bash
cd ~/projects/canal-auto-chess
git fetch
git switch multiusuario          # o git pull --ff-only, cuando ya esté en master
pnpm install --frozen-lockfile
pnpm exec remotion browser ensure
chmod 600 .env
pnpm bd:preparar
```

## 4. Tu cuenta y tus datos

```bash
pnpm usuarios crear tu@correo.com "Tu nombre" --admin     # muestra la contraseña una sola vez
pnpm migrar --usuario tu@correo.com
pnpm cola --usuario tu@correo.com                         # los mismos retos y estados que en el PC
pnpm publicar --simular
```

`migrar` copia retos, cola, opciones, tipos, historial, videos, voces y claves. No borra nada de lo antiguo. Cuando compruebes que todo está, quita del `.env` las líneas de ElevenLabs, YouTube, Meta y alojamiento: ya no se usan.

> La publicación llega como estaba en el PC: **activa**. Si prefieres mirar antes con calma, pulsa *Pausar* en el Resumen.

## 5. Panel como servicio

`sudo nano /etc/systemd/system/ajedrez-panel.service` (si ya lo creaste, solo cambian las líneas `After` y `Wants`):

```ini
[Unit]
Description=Panel del canal de ajedrez
After=network-online.target postgresql.service
Wants=network-online.target postgresql.service

[Service]
User=USUARIO
WorkingDirectory=/home/USUARIO/projects/canal-auto-chess
ExecStart=/usr/bin/node panel/server.mjs
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable ajedrez-panel
sudo systemctl restart ajedrez-panel
curl -s http://localhost:4600/api/estado      # {"error":"Tienes que entrar"}
```

## 6. Túnel de Cloudflare

El panel escucha solo en `127.0.0.1` y el túnel lo publica con HTTPS. No abras puertos en el router. No hace falta cambiar la cabecera Host.

**Túnel gestionado en la web** (Zero Trust → Networks → Tunnels → tu túnel): añade un *Public hostname* `ajedrez.TUDOMINIO` → `HTTP` → `localhost:4600`.

**Túnel con archivo** (normalmente `/etc/cloudflared/config.yml`): añade esto **encima** de la regla final `http_status:404`, sin tocar las demás:

```yaml
  - hostname: ajedrez.TUDOMINIO
    service: http://localhost:4600
```

```bash
sudo cloudflared --config /etc/cloudflared/config.yml tunnel ingress validate
cloudflared tunnel route dns NOMBRE_DEL_TUNEL ajedrez.TUDOMINIO
sudo systemctl restart cloudflared    # corta un momento las demás apps del túnel
```

Entra en `https://ajedrez.TUDOMINIO`, cambia tu contraseña en **Mi cuenta** y comprueba que las conexiones salen como *Conectado*.

**Cloudflare Access (opcional).** Añade una segunda puerta antes del panel, pero tendrás que autorizar en Cloudflare el correo de cada persona que invites. Sin Access, la protección es la del panel: invitación, contraseña y límite de intentos.

## 7. Cron

`crontab -e` con tu usuario. Primero la simulación:

```cron
*/10 * * * * cd /home/USUARIO/projects/canal-auto-chess && /usr/bin/node scripts/publicar.mjs --simular >> data/publicar.log 2>&1
```

Cuando `tail data/publicar.log` diga lo esperado, cámbiala por estas. Sirven para todas las cuentas:

```cron
*/10 * * * * cd /home/USUARIO/projects/canal-auto-chess && /usr/bin/node scripts/publicar.mjs >> data/publicar.log 2>&1
15 * * * * cd /home/USUARIO/projects/canal-auto-chess && /usr/bin/node scripts/automatico.mjs definir >> data/definir.log 2>&1
5,35 * * * * cd /home/USUARIO/projects/canal-auto-chess && /usr/bin/node scripts/automatico.mjs producir >> data/producir.log 2>&1
40 8,20 * * * cd /home/USUARIO/projects/canal-auto-chess && /usr/bin/node scripts/metricas.mjs >> data/metricas.log 2>&1
```

Las dos de `automatico` solo trabajan para quien lo active en **Ajustes → Automático**; están apagadas de partida, también en tu cuenta.

## 8. Invitar a alguien

**Usuarios → Invitar** crea un enlace de un solo uso, válido 7 días. Cada persona empieza sin retos, con la publicación apagada y una copia de las frases y tipos de `config/`. En **Mi cuenta** conecta lo suyo:

- **ElevenLabs**: clave de API e id de la voz. Es imprescindible para crear videos.
- **YouTube**: su proyecto de Google Cloud y un cliente OAuth de tipo **Aplicación web**, con la dirección de redirección que muestra la pantalla.
- **Facebook e Instagram**: su app de Meta en modo Live y un token del Graph API Explorer.

Tu cliente de Google actual es de tipo *App de escritorio*. El permiso migrado sigue valiendo, pero si algún día tienes que volver a autorizar el canal, crea antes un cliente de tipo *Aplicación web*.

Si alguien olvida la contraseña: `pnpm usuarios clave correo@ejemplo.com`.

## 9. Copias de seguridad

```bash
mkdir -p ~/copias && cd ~/projects/canal-auto-chess
sudo -u postgres pg_dump -Fc ajedrez > ~/copias/ajedrez-$(date +%F).dump
tar czf ~/copias/ajedrez-archivos-$(date +%F).tar.gz .env data/usuarios
chmod 600 ~/copias/*
```

Hay que hacerla como `postgres`: el usuario `ajedrez` está limitado por el aislamiento y su copia fallaría. El `.env` contiene `CLAVE_MAESTRA`; la copia de la base de datos no sirve para recuperar las claves sin ella.

## 10. Actualizar

Haz la copia, espera a que no haya videos creándose y:

```bash
cd ~/projects/canal-auto-chess
git pull --ff-only
pnpm install --frozen-lockfile
pnpm exec remotion browser ensure
pnpm bd:preparar                 # se puede repetir: no borra datos
sudo systemctl restart ajedrez-panel
```

## Comandos

Los que trabajan con retos necesitan la cuenta: `--usuario correo` o `CANAL_USUARIO=correo` en el `.env`. Por ejemplo, `pnpm generar --etapa 1 --usuario tu@correo.com`.

`pnpm probar` ejecuta las pruebas de aislamiento, sesiones y publicación simulada. Necesita `DATABASE_URL_PRUEBAS` con otra base de datos cuyo nombre contenga `prueba`, porque **la vacía**.

## Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| `Falta DATABASE_URL` o `CLAVE_MAESTRA` | Revisa el `.env` (paso 2) |
| `es superusuario o tiene BYPASSRLS` | `DATABASE_URL` debe usar `ajedrez`, no `postgres` |
| `No se puede descifrar …` | `CLAVE_MAESTRA` cambió. Recupera la anterior o vuelve a poner las claves en Mi cuenta |
| «Se cortó mientras se publicaba» | El proceso murió subiendo el video. Mira en la plataforma si salió; si no, pulsa *Reintentar* |
| Google dice `redirect_uri_mismatch` | La dirección del cliente OAuth no es exactamente la de Mi cuenta, o `URL_PUBLICA` está mal |
| Parar todo ya | Comenta la línea de `publicar` en `crontab -e` |
