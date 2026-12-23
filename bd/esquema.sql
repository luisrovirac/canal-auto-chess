-- Esquema de la base de datos. Lo aplica `pnpm bd:preparar`; se puede repetir sin perder nada.
-- Lo que va en columnas `json` (y no `jsonb`) conserva el orden de las claves: el panel compara textos JSON.

create table if not exists usuarios (
  id uuid primary key default gen_random_uuid(),
  correo text not null unique check (correo = lower(correo)),
  nombre text not null,
  clave text not null,
  admin boolean not null default false,
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create table if not exists sesiones (
  token_hash text primary key,
  usuario_id uuid not null references usuarios on delete cascade,
  caduca timestamptz not null
);
create index if not exists sesiones_usuario on sesiones (usuario_id);

create table if not exists invitaciones (
  id uuid primary key default gen_random_uuid(),
  codigo_hash text not null unique,
  nota text not null default '',
  creada timestamptz not null default now(),
  caduca timestamptz not null,
  usada_por uuid references usuarios on delete set null,
  usada timestamptz
);

-- ───── datos de cada usuario ─────
-- nombre: automatizacion | opciones | tipos | historial | metricas
create table if not exists ajustes (
  usuario_id uuid not null references usuarios on delete cascade,
  nombre text not null,
  datos json not null,
  primary key (usuario_id, nombre)
);

create table if not exists retos (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null check (id ~ '^\d{3,6}$'),
  puzzle json not null,
  voz json,
  primary key (usuario_id, id)
);

create table if not exists cola (
  usuario_id uuid not null references usuarios on delete cascade,
  id text not null check (id ~ '^\d{3,6}$'),
  publicar_en timestamptz not null,
  estado text not null,
  item json not null,
  primary key (usuario_id, id)
);

create table if not exists usados (
  usuario_id uuid not null references usuarios on delete cascade,
  puzzle_id text not null,
  primary key (usuario_id, puzzle_id)
);

-- valor: cifrado con CLAVE_MAESTRA (AES-256-GCM). Nunca en claro.
create table if not exists credenciales (
  usuario_id uuid not null references usuarios on delete cascade,
  clave text not null,
  valor text not null,
  primary key (usuario_id, clave)
);

-- ───── aislamiento ─────
-- PostgreSQL solo deja ver y escribir las filas del usuario fijado en la transacción (app.usuario).
-- Si una consulta olvida filtrar, o no hay usuario fijado, no devuelve nada. FORCE: también para el dueño de las tablas.
do $$
declare t text;
begin
  foreach t in array array['ajustes', 'retos', 'cola', 'usados', 'credenciales'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('drop policy if exists solo_lo_suyo on %I', t);
    execute format($p$create policy solo_lo_suyo on %I
      using (usuario_id = nullif(current_setting('app.usuario', true), '')::uuid)
      with check (usuario_id = nullif(current_setting('app.usuario', true), '')::uuid)$p$, t);
  end loop;
end $$;
