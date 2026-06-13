-- ============================================================================
-- CircleUp - Supabase Schema
-- Jalankan SEKALI di Supabase Dashboard → SQL Editor → New Query → Run.
-- ============================================================================
-- PERINGATAN: skrip ini meresetstruktur tabel CircleUp (DROP TABLE IF EXISTS)
-- karena kita migrasi dari skema Android lama. Backup dulu kalau ada data
-- penting di tabel: activities, profiles, post_event_responses, dll.
-- ============================================================================

-- ---- Reset bersih ----------------------------------------------------------
drop table if exists public.post_event_responses cascade;
drop table if exists public.activity_participants cascade;
drop table if exists public.activities             cascade;
drop table if exists public.categories             cascade;
drop table if exists public.profiles               cascade;
drop function if exists public.rpc_join_activity(uuid, uuid) cascade;
drop function if exists public.handle_new_user() cascade;

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. profiles : 1-1 dengan auth.users
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null default '',
  bio           text not null default '',
  photo_url     text,
  role          text not null default 'user' check (role in ('user','host','admin')),
  hosted_count  int  not null default 0,
  is_newcomer   boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. categories : tree (primary + subcategory)
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id          text primary key,
  label       text not null,
  parent_id   text references public.categories(id) on delete cascade,
  sort_order  int not null default 0,
  emoji_icon  text
);

-- ----------------------------------------------------------------------------
-- 3. activities
-- price_amount disimpan sebagai bigint (rupiah, bilangan bulat).
-- Format "Rp 50.000" hanya dibuat di layer presentasi.
-- ----------------------------------------------------------------------------
create table if not exists public.activities (
  id                     uuid primary key default gen_random_uuid(),
  title                  text not null,
  description            text not null default '',
  starts_at              timestamptz not null,
  location               text not null,
  primary_category       text not null references public.categories(id),
  subcategory            text references public.categories(id),
  capacity               int  not null check (capacity > 0),
  host_id                uuid not null references public.profiles(id) on delete cascade,
  price_amount           bigint not null default 0 check (price_amount >= 0),
  currency               text not null default 'IDR',
  payment_type           text not null default 'FREE'
                           check (payment_type in ('FREE','PAY_UPFRONT','PAY_AT_EVENT')),
  vibe_tags              text[] not null default '{}',
  energy_level           text check (energy_level in ('quiet','chill','social') or energy_level is null),
  arrival_tip            text not null default '',
  is_newcomer_friendly   boolean not null default false,
  approval_mode          text not null default 'OPEN' check (approval_mode in ('OPEN','REQUIRES_APPROVAL')),
  hero_image_url         text,
  created_at             timestamptz not null default now()
);

create index if not exists idx_activities_starts_at on public.activities(starts_at);
create index if not exists idx_activities_host on public.activities(host_id);
create index if not exists idx_activities_primary_cat on public.activities(primary_category);

-- ----------------------------------------------------------------------------
-- 4. activity_participants
-- ----------------------------------------------------------------------------
create table if not exists public.activity_participants (
  activity_id  uuid not null references public.activities(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'CONFIRMED'
                 check (status in ('PENDING','CONFIRMED','CANCELLED')),
  joined_at    timestamptz not null default now(),
  primary key (activity_id, profile_id)
);

create index if not exists idx_participants_profile on public.activity_participants(profile_id);

-- ----------------------------------------------------------------------------
-- 5. post_event_responses : 1 emoji + 1 word + want_again toggle
-- ----------------------------------------------------------------------------
create table if not exists public.post_event_responses (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references public.activities(id) on delete cascade,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  emoji        text not null,
  word         text not null,
  want_again   boolean not null,
  created_at   timestamptz not null default now(),
  unique (activity_id, profile_id)
);

-- ============================================================================
-- RPC: rpc_join_activity (race-safe)
-- ============================================================================
create or replace function public.rpc_join_activity(
  p_activity_id uuid,
  p_profile_id  uuid
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity   int;
  v_host       uuid;
  v_starts_at  timestamptz;
  v_count      int;
  v_existing   int;
begin
  -- lock the activity row
  select capacity, host_id, starts_at
    into v_capacity, v_host, v_starts_at
  from public.activities
  where id = p_activity_id
  for update;

  if v_capacity is null then
    return json_build_object('status','not_found');
  end if;
  if v_starts_at < now() then
    return json_build_object('status','past');
  end if;
  if v_host = p_profile_id then
    return json_build_object('status','host_self');
  end if;

  select count(*) into v_existing
  from public.activity_participants
  where activity_id = p_activity_id
    and profile_id  = p_profile_id
    and status <> 'CANCELLED';

  if v_existing > 0 then
    return json_build_object('status','already_joined');
  end if;

  select count(*) into v_count
  from public.activity_participants
  where activity_id = p_activity_id
    and status = 'CONFIRMED';

  if v_count >= v_capacity then
    return json_build_object('status','full');
  end if;

  insert into public.activity_participants(activity_id, profile_id, status)
  values (p_activity_id, p_profile_id, 'CONFIRMED');

  return json_build_object('status','joined');
end;
$$;

-- ============================================================================
-- RLS
-- ============================================================================
alter table public.profiles               enable row level security;
alter table public.categories             enable row level security;
alter table public.activities             enable row level security;
alter table public.activity_participants  enable row level security;
alter table public.post_event_responses   enable row level security;

-- profiles : world-readable, self-writable (kecuali kolom 'role')
drop policy if exists "profiles_select_all"     on public.profiles;
drop policy if exists "profiles_insert_self"    on public.profiles;
drop policy if exists "profiles_update_self"    on public.profiles;
create policy "profiles_select_all"     on public.profiles for select using (true);
create policy "profiles_insert_self"    on public.profiles for insert with check ((select auth.uid()) = id);
create policy "profiles_update_self"    on public.profiles for update using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- categories : world-readable, write hanya via service_role (otomatis bypass RLS)
drop policy if exists "categories_select_all" on public.categories;
create policy "categories_select_all" on public.categories for select using (true);

-- activities : world-readable, host-writable
drop policy if exists "activities_select_all"   on public.activities;
drop policy if exists "activities_insert_host"  on public.activities;
drop policy if exists "activities_update_host"  on public.activities;
drop policy if exists "activities_delete_host"  on public.activities;
create policy "activities_select_all"   on public.activities for select using (true);
create policy "activities_insert_host"  on public.activities for insert with check ((select auth.uid()) = host_id);
create policy "activities_update_host"  on public.activities for update using ((select auth.uid()) = host_id);
create policy "activities_delete_host"  on public.activities for delete using ((select auth.uid()) = host_id);

-- participants : user lihat keanggotaannya sendiri + host lihat semua peserta activity-nya.
-- Insert hanya via RPC (security definer) -- jadi tidak ada policy INSERT untuk authenticated.
drop policy if exists "participants_select_self_or_host" on public.activity_participants;
drop policy if exists "participants_update_self"         on public.activity_participants;
create policy "participants_select_self_or_host"
  on public.activity_participants for select
  using (
    (select auth.uid()) = profile_id
    or exists (
      select 1 from public.activities a
      where a.id = activity_id and a.host_id = (select auth.uid())
    )
  );
create policy "participants_update_self" on public.activity_participants
  for update using ((select auth.uid()) = profile_id)
  with check ((select auth.uid()) = profile_id);

-- post_event_responses : hanya pemilik baris yang baca/tulis
drop policy if exists "per_select_self" on public.post_event_responses;
drop policy if exists "per_insert_self" on public.post_event_responses;
drop policy if exists "per_update_self" on public.post_event_responses;
create policy "per_select_self" on public.post_event_responses for select using ((select auth.uid()) = profile_id);
create policy "per_insert_self" on public.post_event_responses for insert with check ((select auth.uid()) = profile_id);
create policy "per_update_self" on public.post_event_responses for update
  using ((select auth.uid()) = profile_id) with check ((select auth.uid()) = profile_id);

-- ============================================================================
-- Trigger : auto-create profile row saat auth.users baru dibuat
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- DONE
-- ============================================================================
