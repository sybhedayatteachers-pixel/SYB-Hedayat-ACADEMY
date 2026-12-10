-- SYB Hedayat Academy Desk shared state. Run in Supabase SQL Editor.
-- Turn off public sign-ups in Authentication settings and create team accounts manually.
create table if not exists public.academy_state (
  id text primary key check (id = 'main'),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.academy_state enable row level security;
drop policy if exists "Academy team can read shared state" on public.academy_state;
drop policy if exists "Academy team can write shared state" on public.academy_state;
create policy "Academy team can read shared state" on public.academy_state
  for select to authenticated using (true);
create policy "Academy team can write shared state" on public.academy_state
  for all to authenticated using (true) with check (true);


-- Team directory used to authorize invitations from the Cloudflare Pages Function.
create table if not exists public.academy_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null,
  role text not null check (role in ('Admin','Manager','Attendance')),
  status text not null default 'Active' check (status in ('Active','Disabled','Invited')),
  created_at timestamptz not null default now()
);
alter table public.academy_members enable row level security;
drop policy if exists "Members can read team directory" on public.academy_members;
create policy "Members can read team directory" on public.academy_members
  for select to authenticated using (true);
-- Bootstrap the first administrator after creating that account manually in Supabase Auth:
-- insert into public.academy_members (user_id,email,name,role)
-- select id,email,'Admin','Admin' from auth.users where email = 'YOUR_ADMIN_EMAIL';
