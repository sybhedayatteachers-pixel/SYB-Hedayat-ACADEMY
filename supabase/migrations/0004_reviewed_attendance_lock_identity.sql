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
