-- RoomMuse: Supabase schema
-- Run this entire file in the Supabase SQL editor.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.settings (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  budget numeric(12,2) not null default 1800,
  wall_width numeric(8,2) not null default 144,
  wall_height numeric(8,2) not null default 96,
  wall_color text not null default '#e7d8c7',
  currency text not null default 'USD',
  shopping_analysis jsonb,
  shopping_analysis_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.settings add column if not exists shopping_analysis jsonb;
alter table public.settings add column if not exists shopping_analysis_updated_at timestamptz;

create table if not exists public.items (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null default 'Other',
  vendor text,
  url text,
  image_url text,
  file_path text,
  file_type text,
  original_name text,
  status text not null default 'Idea',
  priority text not null default 'Medium',
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  shipping numeric(12,2) not null default 0,
  order_date date,
  eta_date date,
  delivered_date date,
  room_zone text,
  dimensions text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.inspiration (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  source_url text,
  image_url text,
  file_path text,
  file_type text,
  original_name text,
  tags text[] not null default '{}',
  notes text,
  palette text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.art_assets (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  artist text,
  source_url text,
  image_url text,
  file_path text,
  file_type text,
  original_name text,
  print_width numeric(8,2) not null default 18,
  print_height numeric(8,2) not null default 24,
  print_status text not null default 'Considering',
  print_shop text,
  print_cost numeric(12,2) not null default 0,
  rights_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wall_layouts (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Main sofa wall',
  wall_width numeric(8,2) not null default 144,
  wall_height numeric(8,2) not null default 96,
  wall_color text not null default '#e7d8c7',
  layout jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  done boolean not null default false,
  due_date date,
  phase text not null default 'Project',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists items_user_status_idx on public.items(user_id, status);
create index if not exists items_user_eta_idx on public.items(user_id, eta_date);
create index if not exists inspiration_user_created_idx on public.inspiration(user_id, created_at desc);
create index if not exists art_assets_user_created_idx on public.art_assets(user_id, created_at desc);
create index if not exists tasks_user_done_idx on public.tasks(user_id, done);

-- Updated-at triggers
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['settings','items','inspiration','art_assets','wall_layouts','tasks']
  LOOP
    EXECUTE format('drop trigger if exists set_updated_at on public.%I', table_name);
    EXECUTE format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name);
  END LOOP;
END $$;

-- Row Level Security: every signed-in person can access only their own rows.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['settings','items','inspiration','art_assets','wall_layouts','tasks']
  LOOP
    EXECUTE format('alter table public.%I enable row level security', table_name);
    EXECUTE format('drop policy if exists "own rows select" on public.%I', table_name);
    EXECUTE format('drop policy if exists "own rows insert" on public.%I', table_name);
    EXECUTE format('drop policy if exists "own rows update" on public.%I', table_name);
    EXECUTE format('drop policy if exists "own rows delete" on public.%I', table_name);
    EXECUTE format('create policy "own rows select" on public.%I for select using (auth.uid() = user_id)', table_name);
    EXECUTE format('create policy "own rows insert" on public.%I for insert with check (auth.uid() = user_id)', table_name);
    EXECUTE format('create policy "own rows update" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', table_name);
    EXECUTE format('create policy "own rows delete" on public.%I for delete using (auth.uid() = user_id)', table_name);
  END LOOP;
END $$;

-- Private file bucket. The app creates one-hour signed URLs for previews.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'room-files',
  'room-files',
  false,
  52428800,
  array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','image/heic','image/heif','application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage policies restrict paths to: <auth user id>/<folder>/<filename>
drop policy if exists "room files read own" on storage.objects;
drop policy if exists "room files insert own" on storage.objects;
drop policy if exists "room files update own" on storage.objects;
drop policy if exists "room files delete own" on storage.objects;

create policy "room files read own"
on storage.objects for select
using (bucket_id = 'room-files' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "room files insert own"
on storage.objects for insert
with check (bucket_id = 'room-files' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "room files update own"
on storage.objects for update
using (bucket_id = 'room-files' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'room-files' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "room files delete own"
on storage.objects for delete
using (bucket_id = 'room-files' and (storage.foldername(name))[1] = auth.uid()::text);
