-- SYB Hedayat Academy Desk — FULL DATABASE SETUP (run once in Supabase SQL Editor)
-- Applies tables + authorized-only RLS + realtime in one go. Safe to re-run.
-- After this: turn OFF public sign-ups in Authentication settings, create
-- the first Admin in Authentication > Users, then insert its member row:
--   insert into public.academy_members (user_id,email,name,role)
--   select id,email,'Admin','Admin' from auth.users where email = 'YOUR_ADMIN_EMAIL';

-- SYB Hedayat Academy Desk shared state. Run in Supabase SQL Editor.
-- Turn off public sign-ups in Authentication settings and create team accounts manually.
--
-- AUTHORIZED-ONLY access: a Supabase Auth account alone is NOT enough â€”
-- the user must also have an Active row in academy_members (created by an
-- Admin in Staff Access). There are deliberately NO anon policies, so
-- signed-out/direct-link visitors get nothing from the database.
-- Run this file first, then supabase/role-rls.sql (kept in sync below);
-- or simply run supabase/setup.sql which applies everything in one go.

-- â”€â”€ Helpers (SECURITY DEFINER so policies can read academy_members) â”€â”€â”€â”€â”€â”€
create or replace function public.academy_member_is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.academy_members m
    where m.user_id = auth.uid() and m.status = 'Active'
  );
$$;

create or replace function public.academy_member_can_write()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.academy_members m
    where m.user_id = auth.uid()
      and m.status = 'Active'
      and m.role in ('Admin', 'Manager', 'Attendance', 'Teacher')
  );
$$;

create or replace function public.academy_member_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.academy_members m
    where m.user_id = auth.uid()
      and m.status = 'Active'
      and m.role = 'Admin'
  );
$$;

grant execute on function public.academy_member_is_active() to authenticated;
grant execute on function public.academy_member_can_write() to authenticated;
grant execute on function public.academy_member_is_admin() to authenticated;

-- â”€â”€ Shared academy state (single JSON payload, id = 'main') â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
create table if not exists public.academy_state (
  id text primary key check (id = 'main'),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.academy_state enable row level security;
drop policy if exists "Academy team can read shared state" on public.academy_state;
create policy "Academy team can read shared state" on public.academy_state
  for select to authenticated using (public.academy_member_is_active());
drop policy if exists "Academy team can write shared state" on public.academy_state;
create policy "Academy team can write shared state" on public.academy_state
  for all to authenticated
  using (public.academy_member_can_write())
  with check (public.academy_member_can_write());

-- Live updates for every open device. Without this the app only sees other
-- devices' changes after a reload, and a stale tab can overwrite newer work.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'academy_state'
     ) then
    alter publication supabase_realtime add table public.academy_state;
  end if;
end $$;



-- Team directory used to authorize invitations from the Cloudflare Pages Function.
create table if not exists public.academy_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null,
  role text not null check (role in ('Admin','Manager','Attendance','Teacher','Viewer')),
  status text not null default 'Active' check (status in ('Active','Disabled','Invited')),
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.academy_members enable row level security;
drop policy if exists "Members can read team directory" on public.academy_members;
create policy "Members can read team directory" on public.academy_members
  for select to authenticated using (public.academy_member_is_active());
drop policy if exists "Members can manage team directory" on public.academy_members;
create policy "Members can manage team directory" on public.academy_members
  for all to authenticated
  using (public.academy_member_is_admin())
  with check (public.academy_member_is_admin());
-- Bootstrap the first administrator after creating that account manually in Supabase Auth:
-- insert into public.academy_members (user_id,email,name,role)
-- select id,email,'Admin','Admin' from auth.users where email = 'YOUR_ADMIN_EMAIL';

-- Zoom integration: credentials entered from the app (service-role only; never
-- exposed to the browser) and webhook events used for automatic attendance.
create table if not exists public.zoom_settings (
  id text primary key check (id = 'main'),
  account_id text not null,
  client_id text not null,
  client_secret text not null,
  user_id text not null default 'me',
  updated_at timestamptz not null default now()
);
alter table public.zoom_settings enable row level security;
-- Deliberately no policies: only the server (service role) can read or write.

create table if not exists public.zoom_events (
  id bigint generated by default as identity primary key,
  meeting_id text not null default '',
  event text not null,
  event_ts bigint,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.zoom_events enable row level security;
drop policy if exists "Academy team can read Zoom events" on public.zoom_events;
create policy "Academy team can read Zoom events" on public.zoom_events
  for select to authenticated using (public.academy_member_is_active());
-- No insert/update/delete policies: Zoom webhooks write with the service role.
create index if not exists zoom_events_meeting_idx on public.zoom_events (meeting_id, created_at desc);


-- ============================================================
-- ROLE-AWARE RLS (supabase/role-rls.sql — identical policies, idempotent)
-- ============================================================

-- Authorized-only Row Level Security for SYB Hedayat Academy Desk.
-- Run in the Supabase SQL Editor AFTER supabase/schema.sql.
--
-- Login-only access: nobody can read or write academy data without an
-- authorized sign-in. A Supabase Auth account alone is NOT enough â€” the
-- user must also have an Active row in academy_members (created/changed
-- by an Admin in Staff Access, which writes through the members API).
--   * academy_state SELECT: only Active members (any role, incl. Viewer).
--   * academy_state WRITE : only Active write-capable roles
--     (Admin/Manager/Attendance/Teacher). Viewer can never write.
--   * academy_members SELECT: only Active members (staff directory view).
--   * academy_members WRITE : only Active Admins (direct SQL); the Staff
--     Access UI/API uses the service role and enforces the same rule.
-- There is deliberately NO anon policy: signed-out/Preview/demo-link
-- visitors get nothing from the database at all.
--
-- Note: academy_state is a single shared JSON payload, so RLS gates access
-- to the whole payload; finer per-section permissions (finance, delete,
-- backups, ...) are enforced in the app + AI + API layers.

-- Helper: is the current JWT user an Active academy member (any role)?
create or replace function public.academy_member_is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_members m
    where m.user_id = auth.uid()
      and m.status = 'Active'
  );
$$;

-- Helper: is the current JWT user an active member with a write-capable
-- role (anything except Viewer)?
create or replace function public.academy_member_can_write()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_members m
    where m.user_id = auth.uid()
      and m.status = 'Active'
      and m.role in ('Admin', 'Manager', 'Attendance', 'Teacher')
  );
$$;

-- Helper: is the current JWT user an active Admin?
create or replace function public.academy_member_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.academy_members m
    where m.user_id = auth.uid()
      and m.status = 'Active'
      and m.role = 'Admin'
  );
$$;

grant execute on function public.academy_member_is_active() to authenticated;
grant execute on function public.academy_member_can_write() to authenticated;
grant execute on function public.academy_member_is_admin() to authenticated;

-- academy_state: authorized members read; write-capable active members write.
drop policy if exists "Academy team can read shared state" on public.academy_state;
create policy "Academy team can read shared state" on public.academy_state
  for select to authenticated
  using (public.academy_member_is_active());

drop policy if exists "Academy team can write shared state" on public.academy_state;
create policy "Academy team can write shared state" on public.academy_state
  for all to authenticated
  using (public.academy_member_can_write())
  with check (public.academy_member_can_write());

-- academy_members: active members may read the team directory; only Admins
-- may change it directly (the members API uses the service role regardless).
drop policy if exists "Members can read team directory" on public.academy_members;
create policy "Members can read team directory" on public.academy_members
  for select to authenticated
  using (public.academy_member_is_active());

drop policy if exists "Members can manage team directory" on public.academy_members;
create policy "Members can manage team directory" on public.academy_members
  for all to authenticated
  using (public.academy_member_is_admin())
  with check (public.academy_member_is_admin());

-- zoom_events: read for Active members only; writes stay service-role only
-- (webhook), so no write policy is created.
drop policy if exists "Academy team can read Zoom events" on public.zoom_events;
create policy "Academy team can read Zoom events" on public.zoom_events
  for select to authenticated
  using (public.academy_member_is_active());

-- 0003_reviewed_attendance_lock.sql
-- Server-side guard for confirmed attendance (defense in depth on top of the
-- client/AI lock). A session with reviewed = true may not have its marks,
-- Conducted state, date, time or teacher changed by any client in the same
-- save, unless it is explicitly reopened first (reviewed becomes false).
--
-- Idempotent: safe to re-run.

create or replace function public.enforce_reviewed_attendance_lock()
returns trigger
language plpgsql
as $$
declare
  old_session jsonb;
  new_session jsonb;
begin
  if old.payload is null or new.payload is null then
    return new;
  end if;
  if jsonb_typeof(old.payload->'sessions') is distinct from 'array' then
    return new;
  end if;
  if jsonb_typeof(coalesce(new.payload->'sessions', '[]'::jsonb)) is distinct from 'array' then
    return new;
  end if;

  for old_session in
    select value
    from jsonb_array_elements(old.payload->'sessions')
    where value->>'reviewed' = 'true'
  loop
    new_session := null;
    select value
      into new_session
      from jsonb_array_elements(new.payload->'sessions')
      where value->>'id' = old_session->>'id'
      limit 1;

    -- Deleted in this save: leave that to the normal delete permission.
    if new_session is null then
      continue;
    end if;
    -- Explicitly reopened in this save: the edit is allowed.
    if coalesce(new_session->>'reviewed', 'false') <> 'true' then
      continue;
    end if;

    if (new_session->>'studentMark') is distinct from (old_session->>'studentMark')
       or (new_session->>'teacherMark') is distinct from (old_session->>'teacherMark')
       or (new_session->>'conducted') is distinct from (old_session->>'conducted')
       or (new_session->>'date') is distinct from (old_session->>'date')
       or (new_session->>'time') is distinct from (old_session->>'time')
       or (new_session->>'teacher') is distinct from (old_session->>'teacher') then
      raise exception 'Confirmed attendance is locked. Reopen the confirmation before editing it.'
        using errcode = 'P0001';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists reviewed_attendance_lock on public.academy_state;
create trigger reviewed_attendance_lock
before update on public.academy_state
for each row
execute function public.enforce_reviewed_attendance_lock();
-- 0004_reviewed_attendance_lock_identity.sql
-- Extend the server-side attendance lock: a confirmed session may not be
-- moved to another student or cancelled without reopening it first.
-- (0003 created the trigger; this only replaces its function.)
-- Idempotent: safe to re-run.

create or replace function public.enforce_reviewed_attendance_lock()
returns trigger
language plpgsql
as $$
declare
  old_session jsonb;
  new_session jsonb;
begin
  if old.payload is null or new.payload is null then
    return new;
  end if;
  if jsonb_typeof(old.payload->'sessions') is distinct from 'array' then
    return new;
  end if;
  if jsonb_typeof(coalesce(new.payload->'sessions', '[]'::jsonb)) is distinct from 'array' then
    return new;
  end if;

  for old_session in
    select value
    from jsonb_array_elements(old.payload->'sessions')
    where value->>'reviewed' = 'true'
  loop
    new_session := null;
    select value
      into new_session
      from jsonb_array_elements(new.payload->'sessions')
      where value->>'id' = old_session->>'id'
      limit 1;

    -- Deleted in this save: leave that to the normal delete permission.
    if new_session is null then
      continue;
    end if;
    -- Explicitly reopened in this save: the edit is allowed.
    if coalesce(new_session->>'reviewed', 'false') <> 'true' then
      continue;
    end if;

    if (new_session->>'studentMark') is distinct from (old_session->>'studentMark')
       or (new_session->>'teacherMark') is distinct from (old_session->>'teacherMark')
       or (new_session->>'conducted') is distinct from (old_session->>'conducted')
       or (new_session->>'date') is distinct from (old_session->>'date')
       or (new_session->>'time') is distinct from (old_session->>'time')
       or (new_session->>'teacher') is distinct from (old_session->>'teacher')
       or (new_session->>'student') is distinct from (old_session->>'student')
       or coalesce(new_session->>'cancelled', 'false') is distinct from coalesce(old_session->>'cancelled', 'false') then
      raise exception 'Confirmed attendance is locked. Reopen the confirmation before editing it.'
        using errcode = 'P0001';
    end if;
  end loop;

  return new;
end;
$$;
