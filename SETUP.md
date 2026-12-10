# Backend / Database Setup (Supabase)

The app runs in local mode until Supabase is configured. Follow these steps once.

## 1. Create the project

1. Go to <https://supabase.com> and sign in.
2. Click **New project**.
3. Choose an organization, name it (for example `syb-hedayat-academy`), set a database password, and pick the closest region.
4. Wait until the project finishes provisioning.

## 2. Create the tables

1. Open **SQL Editor** in the left sidebar.
2. Click **New query**.
3. Copy the entire contents of [`supabase/schema.sql`](supabase/schema.sql) and paste it.
4. Click **Run**. You should see "Success. No rows returned".

This creates:

- `academy_state` – one shared row (`id = 'main'`) holding all app data.
- `academy_members` – team directory used to authorize invites.
- Row Level Security policies so only signed-in users can read/write.

## 3. Disable public sign-ups

1. Go to **Authentication → Sign In / Providers** (or **Providers → Email**).
2. Turn **Enable sign ups** (public registration) **off**.
3. Keep Email + Password enabled.
4. Save.

## 4. Create the first admin login

1. Go to **Authentication → Users**.
2. Click **Add user → Create new user**.
3. Enter the admin email and a strong password.
4. Tick **Auto Confirm User** so no email confirmation is needed.
5. Click **Create user**.

## 5. Register the admin in the team table

In **SQL Editor**, run this with the same email you just created:

```sql
insert into public.academy_members (user_id, email, name, role)
select id, email, 'Admin', 'Admin'
from auth.users
where email = 'YOUR_ADMIN_EMAIL'
on conflict (user_id) do update set role = 'Admin', status = 'Active';
```

Verify:

```sql
select email, name, role, status from public.academy_members;
```

## 6. Get the project URL and public key

1. Go to **Project Settings → API** (new dashboards: **Project Settings → API Keys**).
2. Copy the **Project URL**, for example `https://abcdefghijkl.supabase.co`.
3. Copy the **anon / publishable** key (`sb_publishable_...` or the legacy `anon` JWT).
4. Never copy the `service_role` / secret key into the website.

## 7. Add the values to `.env.local`

```env
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR-ANON-OR-PUBLISHABLE-KEY
```

Restart the dev server (stop it and run `npm run dev` again, or edit and save — Vite restarts on env changes).

## 8. Verify cloud mode

1. Open <http://localhost:5173/>.
2. The app should now show the **sign-in screen**.
3. Sign in with the admin email/password from step 4.
4. The sidebar should show **Cloud synced** instead of "Local workspace".
5. Make a small edit (for example add a lead). Reload the page — the record should persist.
6. Check **Table Editor → academy_state** in Supabase; the `payload` JSON should contain your data.

## 9. Team invitations (deploy only)

The `/api/invite` endpoint is a Cloudflare Pages Function. It runs only on Cloudflare Pages - not on a Worker that serves static assets only - and it does not run under `npm run dev`.

Note: the app's `VITE_*` values are **build-time** variables. Set them where the build runs (for example Cloudflare Workers Builds → Settings → Build → Variables and secrets, or a local `.env.local`). The runtime "Variables and secrets" section of a static-assets-only Worker rejects entries by design; that message is expected.

1. Push/deploy the repo to **Cloudflare Pages**.
   - Build command: `npm run build`
   - Output directory: `dist`
2. In the Cloudflare Pages project, go to **Settings → Variables and Secrets** and add:
   - `SUPABASE_URL` – same project URL
   - `SUPABASE_ANON_KEY` – public anon key
   - `SUPABASE_SERVICE_ROLE_KEY` – service role key (**secret**, never in Vite/browser)
3. Redeploy.
4. Only an active **Admin** in `academy_members` can invite users from **User management**.
5. Each invited person accepts the Supabase email and sets a password.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Still "Using this browser only" | Env values missing/typo, or dev server not restarted. Check `.env.local`. |
| "Invalid API key" on sign in | Wrong anon key or extra spaces/quotes in `.env.local`. |
| `new row violates row-level security policy` | `schema.sql` policies not applied; re-run section 2. |
| No login screen | Both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` must be set. |
| Invite returns 503 | Cloudflare secrets missing; this endpoint does not work in local dev. |
| Invite returns 403 | Signed-in user is not an active Admin in `academy_members`. |
| Cloudflare: "Variables cannot be added to a Worker that only has static assets" | Expected for a static site. Set `VITE_*` values as build variables (or in `.env.local`) and redeploy; nothing needs to be added at runtime. |
| Settings no longer shows Supabase / ZenMux fields | Configuration moved to environment variables. See section 7 and `.env.example`. |

## Security notes

- Every `VITE_*` value is embedded in the browser bundle. Only public keys belong there.
- The `service_role` key bypasses RLS — keep it only in Cloudflare secrets.
- The ZenMux API key is also exposed in the browser bundle. For production, move AI calls to a server-side proxy and rotate the key.

## 10. Imported academy data

The app ships with `src/seedData.js`, generated from the academy spreadsheets:

- 11 enrolled students
- 36 demos (D-001 to D-036)
- 25 leads
- 15 teachers
- 23 weekly class slots
- 13 Zoom / web accounts
- a rolling three-week attendance register generated from the slots

Regenerate it after editing the source sheets:

```bash
node scripts/extract-raw.cjs
node scripts/build-seed.cjs
```

`scripts/raw-dump.json` is the intermediate sheet dump. If you want existing browsers to replace their saved copy with the new seed, increase `version` in `scripts/build-seed.cjs`. In cloud mode, the Supabase payload stays the source of truth, so import new rows from the app instead.

A few class times are blank in the spreadsheets (Lisa Ahmed, Raful Khan, Muhammad bin Noman). They stay blank in the app until you add them in **Students** or **Class schedule**.

## 11. Attendance workflow

- **Attendance → Day** lists the sessions for the selected date. If the weekly timetable has a class that was never registered, a **Create sessions** button turns it into a dated record.
- Mark the student and teacher with **P / A / E**. Each click saves immediately.
- **Mark all present** records both marks for every row on that day.
- **Week** shows a seven-day summary. **Overdue** lists past sessions that still need a student mark.
