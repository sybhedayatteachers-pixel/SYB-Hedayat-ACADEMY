# Zoom Integration — Detailed Spec

> **Mandatory Companion Spec**: Read this file before editing Zoom connection, meeting creation, WhatsApp link sharing, webhook handling, or automatic attendance code.

## 1. Connection (Server-to-Server OAuth)

- Zoom does not allow apps to sign in with an email and password. The academy connects its Zoom admin account with a **Server-to-Server OAuth** app: `Account ID`, `Client ID`, `Client Secret`, and an optional meeting host (`me` by default).
- Credentials are entered in **Zoom Meetings** by an active academy **Admin** and stored in the `zoom_settings` table, which has RLS enabled with **no policies**: only the server (service role) can read or write it. Secrets are never returned to the browser, never stored in `academy_state`, and never committed.
- An administrator may also provide `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, and `ZOOM_USER_ID` as server environment secrets. App-entered credentials take priority; environment values are the fallback.
- `GET /api/zoom?action=status` reports whether Zoom is configured, reachable, and whether webhooks are configured. Connecting/disconnecting requires a valid Supabase session for an active Admin.

## 2. Meetings

- `POST /api/zoom` actions: `create_meeting`, `update_meeting`, `delete_meeting`, `add_registrants`, `connect`, `disconnect`. Read actions: `status`, `users`, `meeting`, `participants`, `past_meetings`.
- Meetings are 30 minutes by default, PKT (`Asia/Karachi`), waiting room on, join-before-host off. The frontend converts PKT date/time to an ISO timestamp with `pktDateTimeToIso`.
- Registrants: the student and teacher Zoom emails are added as registrants when available. A registrant failure is a warning, not a meeting failure, because the join link still works.
- Every created meeting is stored in `data.zoomMeetings` (synced with the rest of the academy data) with: `id`, `zoomId`, `uuid`, `topic`, `kind` (`Demo`/`Class`), `demoId`, `studentId`, `studentName`, `teacherId`, `teacher`, `date`, `time`, `duration`, `joinUrl`, `startUrl`, `password`, `status`, `participants`, `attendanceApplied`, `attendanceNote`, `hostedOutside`.
- Deleting a meeting deletes it on Zoom and locally (if Zoom already deleted it, the local copy is still removed with a warning).
- Join links are shared with the student and teacher through the academy WhatsApp bot (`/api/whatsapp/api/send`) or a `wa.me` link. Messages are plain text and include the topic, date, PKT time, join URL, meeting ID, and passcode.

## 2b. In-Website Meetings (Zoom Meeting SDK)

- Meeting cards offer **Join here** (and, when a start URL exists, **Host** on Zoom). Joining in the website uses the Zoom Meeting SDK Component View (`@zoom/meetingsdk/embedded`), lazy-loaded only when someone joins so it never slows the rest of the app.
- The server generates the SDK JWT signature in `/api/zoom` (`meeting_signature`), using `ZOOM_MEETING_SDK_KEY` and `ZOOM_MEETING_SDK_SECRET`. These are server secrets only; the SDK secret is never sent to the browser.
- Role `0` joins as a participant. Role `1` (host) also needs a Zoom Access Key (ZAK) from `GET /users/{userId}/token?type=zak`; if that fails, the room explains it and the user can join as a participant.
- In-meeting chat, video and audio come from the SDK UI. Persistent Zoom Team Chat is a separate product and is not part of this integration.
- The Meeting SDK app must be activated. If the SDK keys are missing, the Zoom page shows a clear setup card, and the normal Zoom join link keeps working.
- Zoom's Component View is for desktop browsers; on phones, use the normal Zoom app join link.

## 3. Automatic Attendance

- Attendance is auto-marked **only** for meetings created by this system, and only when **both** the assigned teacher and the student joined for at least **5 minutes** each.
- Matching uses the participant email first (student/teacher Zoom email) and the normalized display name second. If one person is identified, another participant may represent the other person (shared/family device or different display name).
- On success: the matching session for that student/teacher/date is marked `studentMark: Present`, `teacherMark: Present`, `conducted: true` for regular classes (demos remain unpaid), and the meeting gets `attendanceApplied: true` with a note. If no session exists, one is created.
- If only one person joined, or either stayed under 5 minutes, nothing is marked and the UI explains who is still missing.
- If a teacher hosts a class directly from their own Zoom account (outside SYB), the system cannot verify participants. Attendance must be marked manually in **Attendance**; the UI offers a direct shortcut and records `hostedOutside`.
- Past meetings can be reconciled with the Zoom participant report (`participants`) using **Sync from Zoom**.

## 4. Webhooks (Live)

- Endpoint: `/api/zoom/webhook` (Cloudflare Worker/Pages Function).
- Required events: `meeting.started`, `meeting.ended`, `meeting.participant_joined`, `meeting.participant_left`.
- `ZOOM_WEBHOOK_SECRET_TOKEN` is mandatory. Requests are verified with `x-zm-signature` = `v0=` + HMAC-SHA256(secret, `v0:${timestamp}:${rawBody}`). The `endpoint.url_validation` CRC challenge is answered with `{ plainToken, encryptedToken }`.
- Verified events are written to the `zoom_events` table by the service role. Signed-in staff may read them (RLS select policy); no client can write them.
- While the app is open, it polls recent `zoom_events` every 30 seconds and reconciles them into `zoomMeetings`; once both joined long enough, attendance is applied. Events are idempotent because an already-applied meeting is skipped.

## 5. SYB Agent Actions

- `create_zoom_meeting`: `{ kind, demoId|studentId, teacher, date, time, duration, topic, sendLinks }` creates the real meeting through `/api/zoom`, then optionally sends links.
- `send_zoom_links`: `{ meetingId, recipients }` sends the existing join link on WhatsApp.
- `aiDataSnapshot` exposes `zoomIntegration` (configured/account), `zoomMeetings`, participant counts, and attendance state. The prompt requires proper human names and forbids claiming a meeting/link exists unless the action really succeeded.
- Zoom actions run as side effects after confirmation; a failure is reported honestly (`Could not complete` / `Applied with issues`), never as "Done".

## 6. Security & Verification

- Never expose `ZOOM_CLIENT_SECRET`, the service-role key, or webhook secret in the browser bundle or UI.
- `zoom_settings` stays service-role only; `zoom_events` is read-only for authenticated staff.
- Run `node scripts/zoom-selftest.mjs` (webhook signature/CRC, PKT conversion, invite text, participant parsing, auto-attendance) and `npm run build` after changes.
