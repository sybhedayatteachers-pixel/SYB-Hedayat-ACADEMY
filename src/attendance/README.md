# Attendance module (`src/attendance/`)

The Attendance frontend domain: one shared mark control, the derived-state
helpers and a single API client that talks to whichever attendance backend is
configured.

This repository has **no PHP attendance service** - its data layer is Supabase
through `src/lib/syncEngine.js`. The contract-shaped client below therefore
ships with three adapters, and the app uses the academy adapter while the REST
adapter is ready for the PHP service described in the brief.

## Files

```
src/attendance/
  helpers.js       pure derived helpers (no React, no state)
  api.js           createAttendanceApi + REST and academy adapters
  fixtures.js      DEV ONLY fixture data + fixture adapter
  MarkButtons.jsx  the single P / A / E control used everywhere
  primitives.jsx   re-exports the app's existing UI primitives
  index.js         module entrance
scripts/
  attendance-helpers-selftest.mjs
  attendance-api-selftest.mjs
```

## Run

```bash
npm install
npm run dev                 # the academy app
npm run test:attendance     # helper + API client tests (no test framework needed)
npm run build               # production build check
```

## Connecting the API

The base URL comes from `VITE_ATTENDANCE_API_BASE_URL` (default
`/api/attendance`) and is only used by the REST adapter:

```js
import { createAttendanceApi, createRestAdapter } from './src/attendance/index.js';

const api = createAttendanceApi({
  adapter: createRestAdapter({ baseUrl: import.meta.env.VITE_ATTENDANCE_API_BASE_URL }),
});

await api.getDay('2026-12-22');
await api.markSession('session-id', 'studentMark', 'Present');
```

Inside this app, use the academy adapter so writes still go through
`syncEngine` (validation, confirmation lock, coverup links and cross-section
sync all stay intact):

```js
const api = createAttendanceApi({
  adapter: createAcademyAdapter({
    getData: () => data,
    commit: (nextData) => setData(nextData),
    actor: member,
  }),
});
```

For UI work without a backend (dev only):

```js
const api = createAttendanceApi({ adapter: createFixtureAdapter() });
```

Every adapter method returns a promise; failures reject with
`AttendanceApiError` carrying the server's plain-English message.

## Contract notes (fields the brief does not fully define)

- `GET /student-calendar` documents `days: [...]` without a day shape. The
  fixture adapter returns the fields the calendar UI reads (`date`, `dayNum`,
  `weekday`, `isToday`, `isPast`, `isActive`, `state`, `hasCoverup`,
  `coveredBy`, `sessions`), matching what `syncEngine` already produces.
- `month` is treated as a **zero-based month index** by the academy adapter
  (the app's convention). The REST adapter passes the caller's value through,
  so a 1-based PHP endpoint only needs a `+1` at that boundary.
- There is no endpoint to **cancel** or **reschedule** a coverup, and no
  session **delete** endpoint. `PATCH /session/{id}` covers edits, but a
  cancellation reason has nowhere to go in the contract yet.
- `GET /teacher-availability` only promises `{ available, label }`. The
  academy adapter also returns `conflicts`, `outsideHours` and
  `hoursViolation` so the coverup form can name the exact conflict.
- `POST /mark-all-present` takes `teacherId`, while this app's engine keys
  teachers by name; the academy adapter resolves the id to a name first.
- `{"ok": false}` can carry both `error` and `message`; the client prefers
  `error`.
- There is no documented auth/CSRF mechanism, pagination, week-view endpoint
  or per-day summary endpoint. Week and summary data are derived client-side
  from day reads and `tallyDay`.
