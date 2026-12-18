# SYB Hedayat Academy Desk — Database Sync Status (single page)

> **This page is the one place that tells the truth about the database:**
> every table, policy, helper and migration, what code feature needs it,
> and whether it has been applied to live Supabase. When anything in the
> DB changes, update this page **in the same commit** (see AGENTS.md
> Section 5). The SYB Agent prompt is kept in sync with this page
> (`systemState` in `src/lib/aiEngine.js`).

Last verified: **2026-12-15** — live tables present (REST probe HTTP 200);
new authorized-only RLS pending first auto-apply (see "Apply status").
`0003_reviewed_attendance_lock.sql` added 2026-12-18 — **not applied/verified**
(no `SUPABASE_ACCESS_TOKEN` in this environment); it applies automatically on
the next authorized deploy.

---

## How the DB stays in sync (no manual SQL Editor step)

| Step | Command / trigger |
|---|---|
| Local apply | `npm run db:apply` — applies `supabase/migrations/*.sql` in order via the Supabase Management API |
| Verify live | `npm run db:check` — probes tables + helper functions + RLS policies |
| Push deploy (CI) | `.github/workflows/deploy.yml` — every push to `main`: DB apply → build → Cloudflare deploy |
| Push deploy (local) | `npm run deploy` — same order locally (`scripts/deploy.mjs`) |

**Token (one-time setup):** add `SUPABASE_ACCESS_TOKEN=sbp_…` to `.env.local`
(Supabase Dashboard → Account → Access Tokens) and, for CI, the same value
as the GitHub repo secret `SUPABASE_ACCESS_TOKEN`. Project ref is derived
from `VITE_SUPABASE_URL`. All migrations are idempotent — re-running is safe.

**Apply status:** ⏳ PENDING first run — token not yet configured in
`.env.local`/CI secrets, so `0002_role_rls.sql` and
`0003_reviewed_attendance_lock.sql` have not been applied to the live project
yet. App + API gates already enforce the same rules; run `npm run db:apply`
once the token is set and flip this line to ✅ with the date. The reviewed
attendance trigger in `0003` is written and documented but **unverified
against a live database** until then.

---

## Tables (live project `gpmbhomnufgaiuanylqc`)

| Table | Purpose | RLS | Written by |
|---|---|---|---|
| `public.academy_state` (`id='main'`) | **All academy data** — single JSON payload (students, demos, leads, teachers, sessions, slots, tasks, events, zoom accounts/meetings, courses, student links, agent chats, users[]) | SELECT: Active members only · WRITE: Active Admin/Manager/Attendance/Teacher | App (`writeCloud`), SYB Agent actions, realtime merges |
| `public.academy_members` | Staff directory: role/status/permissions per Auth user | SELECT: Active members · WRITE: Active Admin only (direct); Staff Access UI via service-role API | `functions/api/members.js` (Admin-gated) |
| `public.zoom_settings` | Zoom Server-to-Server credentials entered in-app | RLS on, **no policies** (service role only) | `functions/api/zoom.js` (Admin connect/disconnect) |
| `public.zoom_events` | Zoom webhook events → auto-attendance | SELECT: Active members · WRITE: none (service role) | Zoom webhook (`functions/api/zoom/webhook.js`) |

Realtime publication `supabase_realtime` includes `academy_state`
(live cross-device updates).

## Helper functions (SECURITY DEFINER, `authenticated` EXECUTE)

| Function | Used by |
|---|---|
| `academy_member_is_active()` | SELECT policies (any Active role incl. Viewer) |
| `academy_member_can_write()` | `academy_state` write policy (non-Viewer roles) |
| `academy_member_is_admin()` | `academy_members` write policy (Admin only) |

## RLS / auth rules in force (code + DB together)

- **Login-only:** no anon policies anywhere; signed-out visitors get
  nothing (app shows only the login screen; `/api/demo-view` requires an
  Active member session, 401 otherwise).
- **Authorized-only:** Supabase Auth account + Active `academy_members`
  row required (`isAuthorizedMember` in `src/main.jsx`); non-members and
  Disabled/Invited accounts are signed out to login.
- **Roles:** Admin / Manager / Attendance / Teacher / Viewer (+ per-member
  permission toggles). `academy_members.role` CHECK constraint includes
  `Teacher`. Roles changeable anytime by Admins via Staff Access.
- **Viewer:** read-only everywhere (UI hidden controls, AI read-only,
  DB write denied by `academy_member_can_write`).
- **Read-only never sees** Course details, Payment Details, Lead Messages
  (UI gates + AI snapshot/prompt omission + `finance`/`students`/
  `admissions` page gates).
- **Database-only CRUD:** no academy data in localStorage; failed saves
  roll back to the last verified DB payload.

## Migrations (apply in order — `npm run db:apply`)

| File | Contents | Code feature that needs it |
|---|---|---|
| `supabase/migrations/0001_schema.sql` | Tables, helpers, authorized-only RLS, realtime publication, zoom tables + indexes | Everything (base schema) |
| `supabase/migrations/0002_role_rls.sql` | Role-aware RLS refresh (identical policies, idempotent re-apply) | Role-based access hardening |
| `supabase/migrations/0003_reviewed_attendance_lock.sql` | `enforce_reviewed_attendance_lock()` trigger on `academy_state`: a `reviewed` session cannot change marks/Conducted/date/time/teacher unless reopened first | Confirmed-attendance lock (server-side defense in depth) |

`supabase/schema.sql` and `supabase/role-rls.sql` mirror the migrations
(kept identical; `schema.sql` now includes `0003`). `supabase/setup.sql` =
all migrations combined for one-shot manual runs.
`supabase/demo-view-policy.sql` is **deprecated — never run** (would reopen
public anon reads).

## Triggers on `academy_state`

| Trigger | Function | Effect |
|---|---|---|
| `reviewed_attendance_lock` (BEFORE UPDATE) | `enforce_reviewed_attendance_lock()` | Raises `P0001` when a session that was `reviewed: true` is saved with different `studentMark`, `teacherMark`, `conducted`, `date`, `time` or `teacher` while still reviewed. Reopening (`reviewed: false`) is allowed. |

## Change history (DB-relevant, newest first)

- **2026-12-18** — Confirmed-attendance lock at the database level:
  `0003_reviewed_attendance_lock.sql` adds the
  `enforce_reviewed_attendance_lock()` trigger on `academy_state` (blocks edits
  to a reviewed session's marks/Conducted/date/time/teacher unless it is
  reopened first). App + AI already enforce the same rule; the trigger covers
  old clients, imports and direct API writes. **Not applied or verified here**
  (no `SUPABASE_ACCESS_TOKEN`); `schema.sql`/`setup.sql` include it and it
  applies automatically on the next authorized deploy. No table or policy
  change.
- **2026-12-17** — Multi-currency fees/payments: `currency` (PKR/GBP/USD/EUR/AED/SAR,
  default PKR) + optional manual `fxRateToPKR` fields on student/demo/intake
  records. Both fields live **inside the `academy_state` JSON payload** next to
  `fee`/`paymentAmount` — **no table, policy, helper or column change and no
  new migration** (the JSON column already stores every record field), so
  `npm run db:apply` is not required for this change. Old records without the
  fields read as PKR. App + SYB Agent snapshot/prompt/actions synced;
  `scripts/currency-selftest.mjs` covers the storage chokepoint.
- **2026-12-15** — Login-only + authorized-only + DB-only CRUD: helpers
  (`academy_member_is_active/can_write/is_admin`), Active-only SELECT,
  non-Viewer WRITE, Admin-only `academy_members` writes, `Teacher` in
  role CHECK, no anon access. Migrations `0001`/`0002`, auto-apply
  pipeline (`scripts/db-apply.mjs`, GitHub Actions deploy workflow,
  `npm run deploy`), this status page, SYB Agent `systemState` synced.
- **2026-12-14** — Role-based access (3 layers): `Teacher` role added
  (client presets + `functions/api/members.js`), `PAGE_PERMISSION_MAP` /
  `AI_ACTION_PERMISSION_MAP`, Zoom API `requireZoomUser`, AI API
  signed-out rate limit server-side, first `role-rls.sql`.
- **2026-12-14** — Shared-database sync hardening: optimistic-concurrency
  saves, realtime publication on `academy_state`.
- **2026-12-12** — Goal Mode (no schema change; actions ride the same
  `academy_state` payload).
