# SYB Hedayat Academy Desk

A fast, minimal academy operations web app for students, leads, demos, attendance, weekly scheduling, Zoom accounts, and team records. It replaces spreadsheet navigation with a unified dashboard and direct links to specific pages.

## Run it

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the local URL Vite prints. The app starts in local mode, with starter records saved in the current browser. Import an `.xlsx`, `.xls`, or `.csv` file from Students, Demos, Leads, etc. Data can be exported to Excel. Download a full JSON backup in Settings.

## Main workflows

- **Leads:** capture intake and track follow-up status.
- **Demos:** schedule demos, list up to three teacher backups and response status, record outcomes, and track enrollment handoff.
- **Students:** maintain one enrolled-student roster with teacher, course, joining date, regular days/time, Zoom and payment information.
- **Attendance:** a day/week register built from the timetable, overdue tracking, and one-click present / absent / excused marks for students and teachers.
- **Daily schedule:** date-specific session list, with a shareable `#daily-schedule` page link.
- **Weekly schedule:** repeating class slots by weekday. The daily view surfaces matching active weekly slots and can create a dated attendance session for them.
- **Teachers / Zoom accounts:** maintain staff availability details and account assignments.
- **AI assistant:** configure ZenMux through environment variables (`VITE_ZENMUX_API_KEY`, `VITE_ZENMUX_BASE_URL`, `VITE_ZENMUX_MODELS`) in `.env.local` or the build environment. It answers from current records and proposes supported changes; each proposed change must be confirmed in the chat before it is applied. The key is compiled into the browser bundle and sent directly to ZenMux, so production teams should put it behind a server-side proxy before sharing the app.

## Shared database and no-signup access

Local mode is private to one browser profile and is useful for trying the UI. For team use, create a Supabase project and apply [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor. In Supabase Auth, turn off public sign-ups and create each team login yourself. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` or the build environment. The app will require sign-in, load one shared JSON state, and sync edits to the database. Use individual Auth accounts rather than sharing one password. The User management page sends invitations through a Cloudflare Pages Function. Configure its `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` secrets in Cloudflare Pages; never add the service key to Vite or browser settings. Create the first admin account in Supabase Auth, then insert it into `academy_members` using the bootstrap SQL comment. Roles are recorded and checked for invitations, but app data editing is currently shared among all signed-in team accounts; per-role permissions are not yet enforced.

## Free hosting

Build the static site with `npm run build` and deploy the `dist` output. Every `VITE_*` value is compiled into the bundle at build time, so set them as **build** environment variables - for example in Cloudflare Workers Builds under Settings → Build → Variables and secrets - or in a local `.env.local`. A Worker that only serves static assets cannot have runtime variables or bindings; Cloudflare's "Variables cannot be added to a Worker that only has static assets" message is expected and does not affect the app. If you need the `/functions/api/invite.js` invite endpoint, deploy to Cloudflare Pages instead, because Pages Functions do not run on a static-assets-only Worker. Cloudflare's static site hosting has a free tier. Supabase's free database can host this small dataset, but the free tier pauses projects after seven days of low activity. For a system the academy must rely on every day without interruptions, no provider can promise that forever at zero cost; enable backups and consider paid hosting when uptime becomes essential.

For production hardening before entering sensitive student data, move ZenMux calls to a server-side proxy, implement role-based database policies, and test restoring backups. Do not expose a Supabase service-role key in this website.
