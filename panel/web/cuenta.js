// Entrar, registrarse, "Mi cuenta" (contraseña y conexiones) y "Usuarios" (solo administradores).
import { $, h, avisar, campo, dialogo, pedir, pintar } from './app.js';

const entrada = (extra) => h('input', { required: true, ...extra });
async function intentar(fn, mensaje) {
  try {
    const r = await fn();
    if (mensaje) avisar(mensaje);
    return r;
  } catch (e) { avisar(e.message, '--error'); }
}

// ───────────────────────── entrar y registrarse ─────────────────────────
export function pintarEntrada() {
  document.body.classList.add('fuera');
  $('#menu').hidden = $('#lista').hidden = $('#tarea').hidden = true;
  if ($('#dialogo').open) $('#dialogo').close();
  const [r, codigo] = location.hash.replace(/^#\/?/, '').split('/');
  const registro = r === 'registro';
  const correo = entrada({ type: 'email', autocomplete: 'username', maxLength: 200 });
  const clave = entrada({ type: 'password', autocomplete: registro ? 'new-password' : 'current-password', minLength: registro ? 10 : 1, maxLength: 200 });
  const nombre = entrada({ autocomplete: 'name', maxLength: 60 });
  const cod = entrada({ autocomplete: 'off', value: codigo ? decodeURIComponent(codigo) : '' });
  const error = h('p', { role: 'alert', style: 'color:var(--error)', hidden: true });
  const boton = h('button.b.pri', { type: 'submit' }, registro ? 'Crear la cuenta' : 'Entrar');
  $('#vista').replaceChildren(h('form.tarjeta.form.entrada', {
    async onsubmit(e) {
      e.preventDefault();
      boton.disabled = true;
      error.hidden = true;
      try {
        await pedir('POST', registro ? 'registrar' : 'entrar', { correo: correo.value, clave: clave.value, ...(registro ? { nombre: nombre.value, codigo: cod.value } : {}) });
        if (registro) location.hash = '#/cuenta';
        location.reload(); // empezar de cero: nada de lo que hubiera en memoria de otra cuenta
      } catch (x) {
        error.textContent = x.message;
        error.hidden = false;
        boton.disabled = false;
      }
    },
  },
  h('div.fila', null, h('img', { src: '/icono.svg', alt: '', width: 34, height: 34 }), h('h1', null, registro ? 'Crear cuenta' : 'Panel del canal')),
  registro && campo('Código de invitación', cod), registro && campo('Nombre', nombre),
  campo('Correo', correo), campo(registro ? 'Contraseña (mínimo 10 caracteres)' : 'Contraseña', clave), error, boton,
  h('p.mini', null, registro ? '¿Ya tienes cuenta? ' : '¿Te invitaron? ', h('a', { href: registro ? '#/' : '#/registro' }, registro ? 'Entrar' : 'Crear cuenta')),
  !registro && h('p.mini', null, 'Si olvidaste la contraseña, pide otra al administrador.')));
  (registro ? (codigo ? nombre : cod) : correo).focus();
}
export async function salir() {
  if (await intentar(() => pedir('POST', 'salir', {}))) { location.hash = '#/'; location.reload(); }
}

// ───────────────────────── mi cuenta ─────────────────────────
const SERVICIOS = [
  { id: 'voz', nombre: 'Voz (ElevenLabs)', listo: (d) => d.conexiones.voz, ayuda: 'Para crear los videos. El gasto va a tu cuenta de ElevenLabs. La clave se crea en Developers → API Keys; el id de la voz, en Voices.',
    campos: [['ELEVENLABS_API_KEY', 'Clave de API'], ['ELEVENLABS_VOICE_ID', 'Id de la voz', true]] },
  { id: 'youtube', nombre: 'YouTube', listo: (d) => d.conexiones.youtube, ayuda: 'En Google Cloud, crea un proyecto, habilita YouTube Data API v3 y YouTube Analytics API, y crea un cliente OAuth de tipo «Aplicación web» con esta dirección de redirección:',
    campos: [['YT_CLIENT_ID', 'Id de cliente', true], ['YT_CLIENT_SECRET', 'Secreto de cliente']] },
  { id: 'meta', nombre: 'Facebook e Instagram', listo: (d) => d.conexiones.facebook, ayuda: 'Hace falta una página de Facebook con un Instagram profesional vinculado y una app de Meta en modo Live. Guarda primero la app; después, conecta la página.',
    campos: [['META_APP_ID', 'Id de la app', true], ['META_APP_SECRET', 'Clave secreta de la app']] },
  { id: 'alojamiento', nombre: 'Enlace temporal para Instagram (opcional)', listo: (d) => d.claves.includes('ALOJAMIENTO_GITHUB_REPO') && d.claves.includes('ALOJAMIENTO_GITHUB_TOKEN'), ayuda: 'Si Instagram rechaza la subida directa, el video se aloja unos minutos en un repositorio público tuyo de GitHub. El token solo necesita ese repositorio, con permiso Contents: Read and write.',
    campos: [['ALOJAMIENTO_GITHUB_REPO', 'Repositorio (usuario/nombre)', true], ['ALOJAMIENTO_GITHUB_TOKEN', 'Token']] },
];
function conectarPagina() {
  const token = entrada({ type: 'password', autocomplete: 'off' });
  const pagina = h('input', { maxLength: 100 });
  dialogo('Conectar la página', [
    h('p.sec', null, 'En el Graph API Explorer, elige tu app y genera un token de usuario con: pages_show_list, pages_read_engagement, pages_manage_posts, business_management, instagram_basic, instagram_content_publish, read_insights, pages_manage_engagement e instagram_manage_insights.'),
    campo('Token de usuario', token), campo('Nombre de la página (solo si tienes varias)', pagina),
  ], 'Conectar', async () => {
    const r = await intentar(() => pedir('POST', 'cuenta/meta', { token: token.value, pagina: pagina.value }));
    if (!r) return false;
    avisar(`Conectada: ${r.pagina}${r.instagram ? ` e Instagram @${r.instagram}` : ''}`);
    for (const a of r.avisos) avisar(a, '--aviso');
    return true;
  });
}
function tarjetaServicio(s, d) {
  const listo = s.listo(d);
  const algo = s.campos.some(([k]) => d.claves.includes(k));
  const appLista = s.campos.every(([k]) => d.claves.includes(k));
  const inputs = Object.fromEntries(s.campos.map(([k, , visible]) => [k, h('input', { type: visible ? 'text' : 'password', autocomplete: 'off', placeholder: d.claves.includes(k) ? 'Guardada. Escribe otra para cambiarla' : '' })]));
  return h('form.tarjeta.form', {
    async onsubmit(e) {
      e.preventDefault();
      if (await intentar(() => pedir('PUT', `cuenta/${s.id}`, Object.fromEntries(Object.entries(inputs).map(([k, x]) => [k, x.value]))), 'Claves guardadas')) pintar();
    },
  },
  h('div.fila', null, h('h2', null, s.nombre), h('span.tag', { style: `--t: var(${listo ? '--ok' : '--aviso'})` }, listo ? '✓ Conectado' : '● Sin conectar')),
  h('p.mini', null, s.ayuda), s.id === 'youtube' && h('code.mini', { style: 'overflow-wrap:anywhere' }, d.redirect),
  h('div.dos', null, s.campos.map(([k, t]) => campo(t, inputs[k]))),
  h('div.fila', null, h('button.b.pri', { type: 'submit' }, 'Guardar'),
    s.id === 'youtube' && appLista && h('a.b', { href: '/oauth/youtube/iniciar' }, listo ? 'Volver a autorizar el canal' : 'Autorizar el canal'),
    s.id === 'meta' && appLista && h('button.b', { type: 'button', onclick: conectarPagina }, listo ? 'Cambiar de página' : 'Conectar la página'),
    algo && h('button.b.mal', { type: 'button', onclick: () => dialogo(`Quitar: ${s.nombre}`, h('p.sec', null, 'Se borran estas claves del servidor. Lo que dependa de ellas dejará de funcionar.'), 'Quitar', () => intentar(() => pedir('DELETE', `cuenta/${s.id}`), 'Claves borradas'), true) }, 'Quitar')));
}
export async function vistaCuenta(resultado) {
  if (resultado) {
    const r = decodeURIComponent(resultado);
    history.replaceState(null, '', '#/cuenta');
    if (r === 'youtube-conectado') avisar('Canal de YouTube autorizado'); else avisar(r, '--error');
  }
  const [d, yo] = await Promise.all([pedir('GET', 'cuenta'), pedir('GET', 'yo')]);
  const actual = entrada({ type: 'password', autocomplete: 'current-password' });
  const nueva = entrada({ type: 'password', autocomplete: 'new-password', minLength: 10, maxLength: 200 });
  return [
    h('div.cab', null, h('h1', null, 'Mi cuenta'), h('span.sec', null, `${yo.nombre} · ${yo.correo}`), h('button.b', { onclick: salir }, 'Cerrar sesión')),
    h('p.sec', null, 'Tus claves se guardan cifradas y no se vuelven a mostrar. Solo se usan para tus videos.'),
    ...SERVICIOS.map((s) => tarjetaServicio(s, d)),
    h('form.tarjeta.form', {
      async onsubmit(e) {
        e.preventDefault();
        if (await intentar(() => pedir('POST', 'cuenta/clave', { actual: actual.value, nueva: nueva.value }), 'Contraseña cambiada. Las demás sesiones se han cerrado.')) e.target.reset();
      },
    }, h('h2', null, 'Contraseña'), h('div.dos', null, campo('Actual', actual), campo('Nueva (mínimo 10 caracteres)', nueva)), h('div', null, h('button.b', { type: 'submit' }, 'Cambiar la contraseña'))),
  ];
}

// ───────────────────────── usuarios ─────────────────────────
const fecha = (f) => new Date(f).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
function dialogoInvitar() {
  const nota = h('input', { maxLength: 100, placeholder: 'Opcional: para quién es' });
  dialogo('Invitar a alguien', [campo('Nota', nota), h('p.mini', null, 'Vale para una cuenta y caduca en 7 días.')], 'Crear la invitación', async () => {
    const i = await intentar(() => pedir('POST', 'admin/invitaciones', { nota: nota.value }));
    if (!i) return false;
    const enlace = h('input', { readOnly: true, value: `${location.origin}/#/registro/${i.codigo}`, onfocus: (e) => e.target.select() });
    setTimeout(() => dialogo('Invitación creada', [h('p.sec', null, 'Envía este enlace. No se volverá a mostrar.'), campo('Enlace', enlace)], 'Copiar', async () => {
      try { await navigator.clipboard.writeText(enlace.value); avisar('Enlace copiado'); return true; } catch { enlace.select(); avisar('Cópialo a mano', '--aviso'); return false; }
    }));
    return true;
  });
}
export async function vistaUsuarios() {
  const d = await pedir('GET', 'admin');
  const yo = await pedir('GET', 'yo');
  const fila = (...x) => h('div.fila', { style: 'padding:8px 0;border-top:1px solid var(--borde)' }, ...x);
  return [
    h('div.cab', null, h('h1', null, 'Usuarios'), h('button.b.pri', { onclick: dialogoInvitar }, 'Invitar')),
    h('section.tarjeta', null, h('h2', null, 'Cuentas'), d.usuarios.map((u) => fila(
      h('b', { style: 'font-weight:500' }, u.nombre), h('span.sec', null, u.correo), h('span.mini', null, `desde el ${fecha(u.creado)}`),
      u.admin && h('span.tag', null, 'Administrador'), !u.activo && h('span.tag', { style: '--t: var(--error)' }, 'Desactivada'),
      u.correo !== yo.correo && h('button.b.sep', { async onclick() { if (await intentar(() => pedir('PATCH', `admin/usuarios/${u.id}`, { activo: !u.activo }), u.activo ? 'Cuenta desactivada: no puede entrar ni se publica nada suyo' : 'Cuenta activada')) pintar(); } }, u.activo ? 'Desactivar' : 'Activar')))),
    h('section.tarjeta', null, h('h2', null, 'Invitaciones sin usar'), d.invitaciones.length ? d.invitaciones.map((i) => fila(
      h('span', null, i.nota || 'Sin nota'), h('span.mini', null, `caduca el ${fecha(i.caduca)}`),
      h('button.b.mal.sep', { async onclick() { if (await intentar(() => pedir('DELETE', `admin/invitaciones/${i.id}`), 'Invitación anulada')) pintar(); } }, 'Anular'))) : h('p.sec', null, 'Ninguna.')),
    h('p.mini', null, 'Los administradores no ven los retos, los videos ni las claves de los demás.'),
  ];
}
