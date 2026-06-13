-- ============================================================================
-- CircleUp - Migration 002
-- - solo signal (datang sendiri)
-- - approval mode benar-benar PENDING vs CONFIRMED
-- - attendance (host mark)
-- - public reviews (host + participant) — scaffold
-- - RLS profile: lock kolom sensitif (role/hosted_count/is_newcomer)
-- - rpc_join_activity v2 menerima p_joined_solo + honor approval_mode
-- - rpc_approve_request + rpc_mark_attendance
-- Aman dijalankan setelah migration 001 (hanya menambah).
-- ============================================================================

-- 1. Tambah kolom join intent & attendance
alter table public.activity_participants
  add column if not exists joined_solo boolean,
  add column if not exists attendance_status text
    check (attendance_status in ('PRESENT','ABSENT','NO_SHOW') or attendance_status is null);

-- 2. Scaffold tabel public reviews
create table if not exists public.event_reviews (
  id          uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  target_id   uuid not null references public.profiles(id) on delete cascade,
  target_kind text not null check (target_kind in ('host','participant')),
  sentiment   text not null check (sentiment in ('positive','neutral','negative')),
  tags        text[] not null default '{}',
  note        text not null default '',
  created_at  timestamptz not null default now(),
  unique (activity_id, reviewer_id, target_id, target_kind)
);

create index if not exists idx_reviews_target on public.event_reviews(target_id, target_kind);
create index if not exists idx_reviews_activity on public.event_reviews(activity_id);

alter table public.event_reviews enable row level security;

drop policy if exists "reviews_select_all" on public.event_reviews;
drop policy if exists "reviews_insert_self" on public.event_reviews;
create policy "reviews_select_all" on public.event_reviews for select using (true);
create policy "reviews_insert_self" on public.event_reviews for insert with check ((select auth.uid()) = reviewer_id);

grant select on public.event_reviews to anon, authenticated;
grant insert on public.event_reviews to authenticated;
grant all on public.event_reviews to service_role;

-- 3. Lock sensitive profile columns from client updates.
--    Trigger memaksa role/hosted_count/is_newcomer tidak boleh diubah kecuali oleh service_role.
create or replace function public.lock_profile_internal_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) <> 'service_role' then
    new.role         := old.role;
    new.hosted_count := old.hosted_count;
    new.is_newcomer  := old.is_newcomer;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_internal on public.profiles;
create trigger profiles_lock_internal
  before update on public.profiles
  for each row execute function public.lock_profile_internal_fields();

-- 4. rpc_join_activity v2 — menerima p_joined_solo + honor approval_mode.
drop function if exists public.rpc_join_activity(uuid, uuid);
create or replace function public.rpc_join_activity(
  p_activity_id uuid,
  p_profile_id  uuid,
  p_joined_solo boolean default null
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity      int;
  v_host          uuid;
  v_starts_at     timestamptz;
  v_count         int;
  v_existing      int;
  v_approval_mode text;
  v_status        text;
begin
  select capacity, host_id, starts_at, approval_mode
    into v_capacity, v_host, v_starts_at, v_approval_mode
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

  -- capacity check hanya menghitung CONFIRMED.
  select count(*) into v_count
  from public.activity_participants
  where activity_id = p_activity_id
    and status = 'CONFIRMED';
  if v_count >= v_capacity then
    return json_build_object('status','full');
  end if;

  if v_approval_mode = 'REQUIRES_APPROVAL' then
    v_status := 'PENDING';
  else
    v_status := 'CONFIRMED';
  end if;

  insert into public.activity_participants(activity_id, profile_id, status, joined_solo)
  values (p_activity_id, p_profile_id, v_status, p_joined_solo);

  return json_build_object('status', case when v_status='PENDING' then 'pending_approval' else 'joined' end);
end;
$$;

grant execute on function public.rpc_join_activity(uuid, uuid, boolean) to anon, authenticated, service_role;

-- 5. Approve / reject request — hanya host yang boleh.
create or replace function public.rpc_decide_request(
  p_activity_id uuid,
  p_target_profile uuid,
  p_caller_profile uuid,
  p_decision text  -- 'approve' | 'reject'
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_host uuid;
  v_capacity int;
  v_confirmed int;
begin
  select host_id, capacity into v_host, v_capacity
  from public.activities where id = p_activity_id;

  if v_host is null then return json_build_object('status','not_found'); end if;
  if v_host <> p_caller_profile then return json_build_object('status','not_host'); end if;

  if p_decision not in ('approve','reject') then
    return json_build_object('status','bad_decision');
  end if;

  if p_decision = 'reject' then
    delete from public.activity_participants
      where activity_id = p_activity_id and profile_id = p_target_profile;
    return json_build_object('status','rejected');
  end if;

  -- approve: cek kapasitas
  select count(*) into v_confirmed
  from public.activity_participants
  where activity_id = p_activity_id and status = 'CONFIRMED';
  if v_confirmed >= v_capacity then
    return json_build_object('status','full');
  end if;

  update public.activity_participants
     set status = 'CONFIRMED'
   where activity_id = p_activity_id
     and profile_id  = p_target_profile
     and status      = 'PENDING';

  return json_build_object('status','approved');
end;
$$;

grant execute on function public.rpc_decide_request(uuid, uuid, uuid, text) to anon, authenticated, service_role;

-- 6. Host mark attendance.
create or replace function public.rpc_mark_attendance(
  p_activity_id   uuid,
  p_target_profile uuid,
  p_caller_profile uuid,
  p_status        text  -- 'PRESENT'|'ABSENT'|'NO_SHOW'
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare v_host uuid;
begin
  select host_id into v_host from public.activities where id = p_activity_id;
  if v_host is null then return json_build_object('status','not_found'); end if;
  if v_host <> p_caller_profile then return json_build_object('status','not_host'); end if;
  if p_status not in ('PRESENT','ABSENT','NO_SHOW') then
    return json_build_object('status','bad_status');
  end if;

  update public.activity_participants
     set attendance_status = p_status
   where activity_id = p_activity_id
     and profile_id  = p_target_profile;

  return json_build_object('status','ok');
end;
$$;

grant execute on function public.rpc_mark_attendance(uuid, uuid, uuid, text) to anon, authenticated, service_role;
