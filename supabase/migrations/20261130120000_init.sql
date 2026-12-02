-- Township showroom schema.
-- Geometry lives in the static layout JSON (src/data/layout.json); the database
-- holds sales data keyed by plot number, settings, content and leads.
--
-- Security model: the anon role gets NO access. Every public read/write goes
-- through the Next.js server with the service key (after validation, Turnstile
-- and rate limits). Staff use Supabase Auth; RLS checks the staff table.

create type public.plot_status as enum ('available', 'reserved', 'booked', 'sold', 'blocked');
create type public.lead_kind as enum ('site_visit', 'plot_enquiry');
create type public.lead_status as enum ('new', 'contacted', 'converted', 'closed');
create type public.media_kind as enum ('image', 'video', 'brochure', 'logo');

-- ---------------------------------------------------------------- staff

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now()
);

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = (select auth.uid()));
$$;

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
  updated_by uuid references auth.users (id) on delete set null
);

create table public.plot_status_history (
  id bigint generated always as identity primary key,
  plot_no text not null references public.plots (plot_no) on delete cascade,
  old_status public.plot_status,
  new_status public.plot_status not null,
  changed_by uuid,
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
language plpgsql security definer set search_path = '' as $$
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
  storage_path text,                -- object path in the "media" bucket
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

-- ---------------------------------------------------------------- access control

alter table public.staff enable row level security;
alter table public.project enable row level security;
alter table public.plots enable row level security;
alter table public.plot_status_history enable row level security;
alter table public.places enable row level security;
alter table public.amenities enable row level security;
alter table public.media enable row level security;
alter table public.pois enable row level security;
alter table public.leads enable row level security;
alter table public.lead_events enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

create policy "staff read own row" on public.staff for select to authenticated using (user_id = (select auth.uid()));
create policy "staff manage project" on public.project for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff manage plots" on public.plots for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff read history" on public.plot_status_history for select to authenticated using (public.is_staff());
create policy "staff manage places" on public.places for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff manage amenities" on public.amenities for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff manage media" on public.media for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff manage pois" on public.pois for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff manage leads" on public.leads for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy "staff read lead events" on public.lead_events for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------- storage: public marketing media, staff-only writes

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 104857600,
        array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm', 'application/pdf'])
on conflict (id) do nothing;

create policy "staff upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());
create policy "staff update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_staff());
create policy "staff delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_staff());
