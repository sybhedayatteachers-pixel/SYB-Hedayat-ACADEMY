# Attendance System Audit — Fix Checklist

Source: user report (attendance not synced, confirmed attendance still editable, Schedule crash) plus the full code audit of `syncEngine.js`, `AttendancePage.jsx`, `StudentAttendanceModal.jsx`, `Modals.jsx`, `zoom.js` and `main.jsx`.

Status legend: `[x]` fixed and tested · `[~]` mitigated / residual risk documented · `[ ]` open

## Already done
- [x] Confirmed attendance locked in Attendance page, student calendar, bulk mark-all, record form (upsert guard) and SYB Agent action.
- [x] React #426 crash on page/modal navigation (transition + Suspense boundaries).
- [x] Cross-admin refresh (realtime version guard + 20s/focus re-read).

## Critical
- [x] 1. Block marking/confirming a class before its date/time (no future Present/Conducted).
- [x] 2. Confirm requires both marks (student + teacher; student only for demos) and never locks a half-marked class.
- [x] 3. Confirming a template must not auto-fill both marks as Present.
- [x] 4. Close reviewed-lock bypasses: Zoom auto-attendance, record-form reopen+edit in one save, import, merge. (Devtools / an old cached client can still write, as with any client-side rule.)
- [x] 5. Block double pay: no coverup for a conducted class, no conducted original while an active coverup exists.
- [x] 6. Validate marks/booleans/dates/times/duration on write; normalize 12-hour times.
- [x] 7. Duplicate session IDs: stronger IDs, dedupe on load, update only the first match.
- [x] 8. Teacher role can only mark their own classes (UI marking, bulk, form, AI).
- [x] 9. Half-marked classes stay pending/overdue until both marks exist.
- [x] 10. Attendance display does not hide a missing mark (`stateOf`, tally, "all marked").

## Coverup
- [x] 11. Validate coverup links (missed class exists, same student, eligible, not a demo, not conducted).
- [x] 12. Coverup date must not be before the missed class date.
- [x] 13. Duplicate active coverup blocked by session id OR date.
- [x] 14. Reviewed coverups cannot be moved/cancelled without reopening.
- [x] 15. Editing a missed class date keeps coverup links in sync.
- [x] 16. Coverup overview includes coverups of removed/withdrawn students.
- [x] 17. Today's class is not "missed" before its start time.
- [x] 18. Two missed classes on the same date no longer collide in the ledger (one coverup covers one class).
- [x] 19. Auto coverup task per missed class (not per student).

## Sync / multi-admin
- [x] 20. Realtime drop: recovery is automatic on reconnect (channel `SUBSCRIBED` callback), on focus/visibility, every 20 seconds, and across tabs; a dropped socket is a network condition, not lost app data (closed tabs read the shared copy on next load).
- [x] 21. Merge never lets an unconfirmed copy overwrite confirmed attendance (reviewed wins unless explicitly reopened).
- [x] 22. Clock skew no longer hides updates: realtime and polling compare payload content, not `updated_at` values.
- [x] 23. A failed save only rolls back when nothing newer was edited; newer changes are kept and retried.
- [x] 24. `pagehide` sends a keepalive save (optimistic-concurrency filtered); `beforeunload` still warns. Best effort by nature.
- [x] 25. Audit trail: who marked/confirmed/reopened and when (`attendanceLog` on the session, shown in RecordDetail).
- [x] Two tabs / two admins editing the same class: each attendance edit carries a per-record `attendanceUpdatedAt` (plus the audit log), and the merge keeps the newest edit; a BroadcastChannel signal also makes another tab re-read the shared copy after a save.
- [x] Whole-document size: growth is bounded (chat history keeps 300 messages per conversation and 20k characters per message) and the current shared data size is shown in Settings with a warning above 5 MB. Splitting `academy_state` into relational tables remains an option if the document ever outgrows the platform limit.
- [x] Server-side lock: `reviewed_attendance_lock` trigger (`supabase/migrations/0003_reviewed_attendance_lock.sql`, mirrored in `schema.sql`/`setup.sql`, documented in `docs/DB-SYNC.md`) applied to the live database on 2026-12-18 and verified with a rolled-back edit test (`P0001`, edit rejected).

## Templates / summaries / UI
- [x] 26. Loaded sessions keep `slotId`/`end` links to the weekly class.
- [x] 27. Templates respect the student joining date and inactive teachers.
- [x] 28. A second weekly class on the same day is not hidden; calendar shows all slots.
- [x] 29. Student summary excludes cancelled/demo sessions.
- [x] 30. Calendar pending count ignores future coverups.
- [x] 31. Page banners do not cap attendance items.
- [x] 32. Viewer UI hides coverup and quick-mark controls; RecordDetail shows the confirmed lock.
- [x] 33. Marking a stale/missing row reports a real error instead of a false success.

## Verification
- [x] `node scripts/attendance-lock-selftest.mjs` covers every fixed item.
- [x] `node scripts/cloud-flush-selftest.mjs` (keepalive request + failed-save decision).
- [x] Newest-edit merge covered in `scripts/attendance-lock-selftest.mjs`.
- [x] `node scripts/chat-history-selftest.mjs` (payload bounds + size helpers).
- [x] `node scripts/sync-merge-selftest.mjs`, `zoom-selftest.mjs`, `currency-selftest.mjs`.
- [x] `npm run build`.
