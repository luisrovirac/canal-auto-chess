# Instagram profesional + página de Facebook

Es el requisito previo para publicar Reels desde este proyecto. Se hace una sola vez.

Pasos tomados de la ayuda oficial de Meta el 22 de diciembre de 2026 (enlaces al final). Meta cambia los menús a menudo: si un nombre no coincide, busca el más parecido.

**Antes de empezar, ten a mano:**

- El móvil con la app de Instagram actualizada y la sesión iniciada en la cuenta **del canal**.
- La cuenta personal de Facebook que administra (o va a administrar) la página.

## Paso 1. Tener una página de Facebook

Tiene que ser una **página**. No sirven un perfil personal, un perfil en "modo profesional" ni un grupo. Si el canal ya tiene página, pasa al paso 2.

En el ordenador:

1. Entra en [facebook.com](https://www.facebook.com) y haz clic en **Páginas**, a la izquierda.
2. **Crear página** → **Página pública** → **Siguiente** → **Comenzar**.
3. Pon el nombre y la categoría, y haz clic en **Crear página**.
4. Completa la foto y los datos. WhatsApp e invitar amigos se pueden omitir.

Necesitas **control total** de la página. Si la creaste tú, ya lo tienes.

## Paso 2. Pasar Instagram a cuenta profesional

> ⚠️ Si la cuenta es **privada**, pasará a ser **pública** y se aceptarán solas todas las solicitudes de seguimiento pendientes.

En la app de Instagram:

1. Toca tu **foto de perfil**, abajo a la derecha.
2. Toca **Más (☰)**, arriba a la derecha, para abrir **Configuración y actividad**.
3. En **Para profesionales**, toca **Tipo de cuenta y herramientas**.
4. Toca **Cambiar a cuenta profesional**.
5. Elige una **categoría**. No influye en el tipo de cuenta.
6. Toca **Cambiar a cuenta profesional** y elige **Creador**, que es lo que Meta recomienda para productores de contenido. **Empresa** también sirve para este proyecto.
7. Toca **Siguiente**. Los datos de contacto se pueden omitir: **No usar mi información de contacto**.
8. Si te ofrece conectar una página de Facebook, toca **Iniciar sesión en Facebook**, elige la página del canal y salta a la comprobación. Si no, sigue con el paso 3.

¿No aparece **Cambiar a cuenta profesional**? Seguramente la cuenta ya es profesional.

## Paso 3. Vincular Instagram con la página

Usa **una** de las dos opciones.

### Opción A: desde la app de Instagram

1. Ve a tu perfil y toca **Editar perfil**.
2. Baja hasta **Información del perfil** (cuenta de creador) o **Información pública de la empresa** (cuenta de empresa).
3. Toca **Página** → **Conectar o crear** → **Continuar**.
4. Toca **Iniciar sesión en Facebook** → **Continuar**. Si sale otra cuenta, toca **Cambiar cuenta de Facebook**.
5. Elige la página del canal y toca **Conectar**.

### Opción B: desde Facebook, en el ordenador

1. Haz clic en tu foto de perfil, arriba a la derecha → **Ver todos los perfiles** → elige la **página** del canal.
2. Vuelve a hacer clic en la foto, que ahora es la de la página → **Configuración y privacidad** → **Configuración**.
3. En **Permisos**, haz clic en **Cuentas vinculadas** → **Instagram** → **Conectar cuenta**.
4. Inicia sesión con el Instagram del canal y sigue los pasos.

> ⚠️ **El Centro de cuentas no basta.** Ahí se une Instagram con tu *perfil* de Facebook, no con la *página*. La vinculación que necesita el proyecto es la de este paso.

## Comprobación

- [ ] En Instagram: **Editar perfil** → **Página** muestra el nombre de la página del canal.
- [ ] En Facebook, como página: **Configuración** → **Cuentas vinculadas** → **Instagram** muestra la cuenta del canal.

La prueba definitiva llega más adelante: al ejecutar `pnpm auth:meta` debe salir `✓ Página "..." + Instagram @...`. Si dice que la página no tiene una cuenta de Instagram vinculada, repite el paso 3.

## Si no se deja vincular

| Qué pasa | Qué hacer |
|---|---|
| No aparece tu página en la lista | Has entrado con otra cuenta de Facebook, o no tienes control total de la página. |
| Instagram ya está unido a otra página | **Editar perfil** → **Página** → **Desconectar página**, y repite el paso 3. Si pagas Meta Verified, desconectar puede cancelar la suscripción. |
| Habla de un **portfolio comercial** (Business) | Instagram y la página deben estar en el mismo portfolio, e Instagram solo puede estar en uno. Quítalo del antiguo y añádelo al de la página en [business.facebook.com](https://business.facebook.com) → **Configuración**. |

## Qué cambia después de vincular

- Quien administre la página podrá gestionar también el Instagram, y al revés.
- Desde Instagram solo podrás compartir publicaciones en esa página, no en otras ni en tu perfil.
- Puedes volver a cuenta personal cuando quieras, pero la publicación automática en Instagram dejará de funcionar.

## Siguiente paso

Crear la app de Meta y conectar las cuentas: `docs/automatizacion.md`, sección **Facebook + Instagram**.

## Fuentes oficiales

- [Configurar una cuenta profesional de Instagram](https://help.instagram.com/502981923235522)
- [Conectar Instagram a una página, desde la app](https://www.facebook.com/business/help/898752960195806)
- [Conectar Instagram a una página, desde el ordenador](https://www.facebook.com/help/1148909221857370)
- [Crear una página de Facebook](https://www.facebook.com/help/104002523024878)
