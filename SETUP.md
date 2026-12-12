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

## 9. Cloudflare Pages deployment, AI & Team invitations

Both `/api/ai` (Academy AI streaming proxy) and `/api/invite` (team invitations) are **Cloudflare Pages Functions** in `functions/api/`. Under `npm run dev`, Vite automatically proxies `/api/ai` using `.env.local`, while in production Cloudflare Pages runs `functions/api/ai.js` server-side so your ZenMux API key stays secret and free of browser CORS errors.

Note: `VITE_*` values are **build-time** variables for the frontend bundle, whereas `ZENMUX_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are **runtime** variables for Cloudflare Pages Functions.

1. Push/deploy the repo to **Cloudflare Pages** (not a static-assets-only Worker without Functions).
   - Build command: `npm run build`
   - Output directory: `dist`
2. In the Cloudflare Pages project, go to **Settings → Variables and Secrets** (for both Production and Preview if needed) and add:
   - **Frontend build variables**:
     - `VITE_SUPABASE_URL` – your Supabase project URL
     - `VITE_SUPABASE_ANON_KEY` – your Supabase public anon/publishable key
   - **AI Assistant (Cloudflare Pages Function `/api/ai`)**:
     - `ZENMUX_API_KEY` – your ZenMux API key (**Secret**, server-side only)
     - `ZENMUX_BASE_URL` – `https://zenmux.ai/api/v1` (optional, defaults to this)
     - `ZENMUX_MODELS` – `meta/muse-ember-1.1,inclusionai/lingsante-3.1-air-vl,z-ai/glm-4.7-flash-free,z-ai/glm-4.6v-flash-free,sapiens-ai/agnes-2.5-flash,dots-studio/dots3-note-prev` (optional; Muse is tried first, then free models auto-switch)
   - **Team Invitations (Cloudflare Pages Function `/api/invite`)**:
     - `SUPABASE_URL` – same Supabase project URL
     - `SUPABASE_ANON_KEY` – public anon key
     - `SUPABASE_SERVICE_ROLE_KEY` – service role key (**Secret**, never in `VITE_*`)
3. **Redeploy** the latest deployment so the new Variables and Secrets take effect.
4. Open **Settings → Academy AI (Cloudflare Pages)** in the app and click **Test AI connection** to verify `/api/ai` is live.
5. Only an active **Admin** in `academy_members` can invite users from **User management**.
6. Each invited person accepts the Supabase email and sets a password.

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
- The `service_role` key bypasses RLS — keep it only in Cloudflare secrets (`SUPABASE_SERVICE_ROLE_KEY`).
- The ZenMux API key runs server-side via `functions/api/ai.js` when set as `ZENMUX_API_KEY` in Cloudflare Pages secrets (never use `VITE_ZENMUX_API_KEY` in production).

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

## 12. Zoom integration

1. In the [Zoom App Marketplace](https://marketplace.zoom.us/develop/create), create a **Server-to-Server OAuth** app. Copy its **Account ID**, **Client ID**, and **Client Secret**.
2. Add the Zoom scopes you need on the app's **Scopes** page. Typical set:
   - `user:read:user:admin` (read the account / users)
   - `meeting:write:meeting:admin`, `meeting:read:meeting:admin` (create/read meetings)
   - `meeting:write:registrant:admin` (invite the teacher/student as registrants)
   - `report:read:list_meeting_participants:admin` (participant report for attendance)
   - `meeting:read:participant:admin` (participant webhook events)
3. Run the Zoom tables from [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor (`zoom_settings`, `zoom_events`).
4. Add these as **Cloudflare secrets** (or connect from **Zoom Meetings** inside the app while signed in as an Admin):
   - `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`
   - `ZOOM_USER_ID` (optional, default `me`)
   - `ZOOM_WEBHOOK_SECRET_TOKEN` (Secret Token from the Zoom app's Event Subscriptions)
5. In the Zoom app, enable **Event Subscriptions** and set the endpoint to `https://YOUR-DOMAIN/api/zoom/webhook` with events `meeting.started`, `meeting.ended`, `meeting.participant_joined`, and `meeting.participant_left`. Click **Validate**.
6. Open **Zoom Meetings** in the app, create a test meeting, and join it from the student and teacher devices for at least 5 minutes to verify automatic attendance. Classes hosted directly on a teacher's own Zoom account are marked manually in **Attendance**.
7. Local check: `node scripts/zoom-selftest.mjs`.
