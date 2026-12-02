-- Township showroom schema (plain Postgres: Neon in production, Docker locally).
-- Geometry lives in the static layout JSON (src/data/layout.json); the database
-- holds sales data keyed by plot number, settings, content and leads.
--
-- Security model: the database is never exposed to browsers. Every read and write
-- goes through the Next.js server (after validation, Turnstile and rate limits).
-- Staff sign in with Neon Auth; only users listed in `staff` can use the admin.

create type public.plot_status as enum ('available', 'reserved', 'booked', 'sold', 'blocked');
create type public.lead_kind as enum ('site_visit', 'plot_enquiry');
create type public.lead_status as enum ('new', 'contacted', 'converted', 'closed');
create type public.media_kind as enum ('image', 'video', 'brochure', 'logo');

-- ---------------------------------------------------------------- staff

-- Neon Auth user ids, allow-listed for the admin. Logins themselves live in Neon Auth.
create table public.staff (
  user_id text primary key,
  email text not null default '',
  name text not null default '',
  created_at timestamptz not null default now()
);

-- Failed admin sign-ins, for brute-force throttling.
create table public.login_attempts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null,
  ip_hash text
);
create index login_attempts_email_idx on public.login_attempts (email, created_at desc);
create index login_attempts_ip_idx on public.login_attempts (ip_hash, created_at desc);

-- ---------------------------------------------------------------- project settings (single row)

create table public.project (
  id smallint primary key default 1 check (id = 1),
  name text not null,
  tagline text not null default '',
  builder_name text not null default '',
  location_label text not null default '',
  address text not null default '',
  description text not null default '',
  rera_number text not null default '',
  rera_url text not null default '',
  approval_number text not null default '',
  disclaimer text not null default '',
  whatsapp text not null default '',          -- E.164, e.g. +919876543210
  phone text not null default '',
  email text not null default '',
  lead_notify_email text not null default '',
  show_price boolean not null default false,
  rate_unit text not null default 'sqyd' check (rate_unit in ('sqyd', 'sqft', 'sqm')),
  default_rate numeric check (default_rate is null or default_rate >= 0),
  theme jsonb not null default '{}',
  control_points jsonb not null default '[]',  -- [{local:[x,y], lat, lng, label}]
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- plots (sales data)

create table public.plots (
  plot_no text primary key,
  active boolean not null default true,
  status public.plot_status not null default 'available',
  rate numeric check (rate is null or rate >= 0),    -- ₹ per project.rate_unit; null = project default
  price numeric check (price is null or price >= 0),  -- fixed price override, ₹
  plc jsonb not null default '[]',                    -- [{label, pct}]
  facing_override text check (facing_override in ('N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW')),
  type_override text,
  notes text not null default '',                     -- internal, never public
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text                                     -- staff user id
);

create table public.plot_status_history (
  id bigint generated always as identity primary key,
  plot_no text not null references public.plots (plot_no) on delete cascade,
  old_status public.plot_status,
  new_status public.plot_status not null,
  changed_by text,
  changed_at timestamptz not null default now()
);
create index plot_status_history_plot_idx on public.plot_status_history (plot_no, changed_at desc);

-- Optimistic locking: every update bumps version; writers send the version they read.
create function public.touch_plot() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
create trigger plots_touch before update on public.plots
  for each row execute function public.touch_plot();

create function public.log_plot_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.plot_status_history (plot_no, old_status, new_status, changed_by)
    values (new.plot_no, case when tg_op = 'UPDATE' then old.status end, new.status, new.updated_by);
  end if;
  return new;
end $$;
create trigger plots_status_history after insert or update on public.plots
  for each row execute function public.log_plot_status();

-- ---------------------------------------------------------------- content

create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  icon text not null default 'pin',
  position jsonb not null,          -- [x, y] layout metres
  camera jsonb,                     -- {azimuthDeg, polarDeg, distance}; null = default framing
  sort_order integer not null default 0,
  visible boolean not null default true
);

create table public.amenities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  icon text not null default 'sparkles',
  sort_order integer not null default 0,
  visible boolean not null default true
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  kind public.media_kind not null,
  storage_path text,                -- key in the "media" blob store, served at /media/<key>
  external_url text,                -- e.g. a YouTube link
  title text not null default '',
  caption text not null default '',
  sort_order integer not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  check (storage_path is not null or external_url is not null)
);

create table public.pois (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('school', 'hospital', 'transport', 'shopping', 'airport', 'temple', 'recreation', 'office', 'other')),
  name text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  drive_minutes integer check (drive_minutes is null or drive_minutes >= 0),
  featured boolean not null default false,
  visible boolean not null default true,
  source text not null default 'manual',
  sort_order integer not null default 0
);

-- ---------------------------------------------------------------- leads

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind public.lead_kind not null,
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  email text check (email is null or char_length(email) <= 200),
  message text not null default '' check (char_length(message) <= 2000),
  plot_no text,
  preferred_date date,
  consent_version text not null,
  consent_at timestamptz not null default now(),
  utm jsonb not null default '{}',
  ref text,
  source_path text,
  ip_hash text,
  status public.lead_status not null default 'new',
  notes text not null default ''
);
create index leads_created_idx on public.leads (created_at desc);
create index leads_phone_idx on public.leads (phone);
create index leads_ip_idx on public.leads (ip_hash, created_at desc);

create table public.lead_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('whatsapp_click', 'call_click')),
  plot_no text,
  ref text,
  utm jsonb not null default '{}',
  ip_hash text
);
create index lead_events_created_idx on public.lead_events (created_at desc);
