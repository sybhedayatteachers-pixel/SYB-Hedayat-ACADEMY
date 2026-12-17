# Academy Operations — Detailed Business Rules & Sync Spec

> **Mandatory Companion Spec**: Read this file completely before editing scheduling, conflict detection, coverup classes, shared-family classes, teacher payouts, demo/enrollment completeness, fee plans, payment details, or cross-system sync code.

## 1. Teacher Schedule, Conflicts, Coverups & Shared Classes (Detailed)

- **Strict No-Overlap Booking**: If a teacher has any regular class (weekly or dated), demo, or coverup class overlapping in time, block assigning any new demo, regular class, or coverup class to that teacher at that time.
- **Multi-Day Enrollment Check**: When enrolling, editing, or reassigning a student (`Students`, `Schedule`, `Enrollment Intake`, or `SYB Agent`), check every class day and time against the teacher's regular classes and upcoming demos. Block on any conflict and show the conflicting day, time, and student/demo.
- **1-Hour Teacher Buffer Window**: Even though classes and demos are typically 30 minutes, every teacher booking reserves `max(actualDuration, 60)` minutes from start time for error and time management. No overlapping booking may start inside that 1-hour window.
- **Teacher Weekly Working Hours (Per-Day)**: Each teacher may save per-weekday working hours (`weeklyHours`: `{ Monday: { from: 'HH:MM', to: 'HH:MM' }, ... }` in 24h PKT, `null` for a day off, absent key = flexible that day) in the teacher form. Free-text availability notes such as "Monday 3 to 7 PM, other days 6 to 10" are parsed into the same structure on load/save (`parseWeeklyHoursText`/`normalizeWeeklyHours`/`getTeacherWeeklyHours` in `syncEngine.js`). Every booking check (`checkTeacherAvailability`, `checkTeacherWeeklyAvailability`, `findAvailableTeachers`, and all `upsertRecord` conflict gates for demos/sessions/slots/students/intake) must also verify the full 1-hour booking window fits inside that weekday's saved hours and never lands on a day off; teachers without saved hours for a day stay unrestricted there. A student may carry per-day class times (`dayTimes: { Monday: '15:00', ... }`) which sync into their weekly slots per weekday, so one student can run Monday 3 PM and Tuesday 6 PM with the same teacher. Existing bookings outside saved hours are never auto-deleted or hard-blocked on unrelated edits — `getScheduleConflicts` surfaces them as `outside-hours` ("Outside Teacher Hours" in the Issues tab, with `hoursViolation` + `teacherHoursLabel`) plus page banners (`getPagePendingIssues`) for admin review/edit. Teacher detail and hover previews show the saved hours; SYB Agent snapshot (`teacherWorkloads.weeklyHours/weeklyHoursLabel`) and prompt must stay synced.
- **Single Demo-Only Spare-Slot Exception**: Strictly for **demos** (never regular enrollments or coverup classes), if a conflicting regular student is not taking class on that specific date, mark that student's attendance for that date **`Absent`** or **`Excused`** (or cancel that dated class) first before assigning the demo.
- **Coverup / Makeup Classes (Synced Ledger)**: When a regular class was **not conducted** for any reason — student `Absent`/`Excused`, teacher `Absent`/`Excused`, both `Present` but marked Not Conducted, mixed marks, or a past class still unmarked (never cancelled, future, demo, or coverup classes; single source of truth `isCoverupEligible`/`coverupReasonFor` in `syncEngine.js`) — a **Coverup Class** (`type: 'Coverup'`) may be scheduled on another date/time **only if** the teacher has a completely free 1-hour window (no demo, regular class, or coverup class). Coverup classes cannot use the Demo-only spare-slot override, disallow duplicate active coverups for the same `makeupForDate` (`makeupForSessionId`), block other bookings within their 1-hour window, and sync bi-directionally across `Attendance` (including the **`Coverups`** tab), `Student Attendance Calendar`, `Schedule`, `Events`, and `Teacher Payouts`.
- **Joining-Date Attendance Start & Missed-Class Coverup Tasks**: An enrolled student's attendance records and class tracking begin exactly on their joining date (`joiningDate`/enrollment date); never generate or count classes before it. From that date onward every scheduled class is tracked, and each not-conducted regular class can be rescheduled as a coverup: the system auto-opens a coverup task in `Tasks` for it and keeps it open until a **Coverup Class** is scheduled (and eventually conducted), syncing across `Attendance`, `Student Attendance Calendar`, `Schedule`, `Events`, and `Teacher Payouts`.
- **Student Attendance Calendar Modal**: Clicking any student (`Attendance -> Student summary`, `Day`, `Overdue`, or `Students`) opens a monthly calendar marking **Present**, **Absent**, **Excused**, **Coverup Class**, and **Pending/Scheduled** class days. Non-class off-days (weekdays without a scheduled class or dated session) must remain **`disabled`** and visually muted. Clicking any active date shows full class details (whether the class happened, **which teacher** taught it, PKT/GMT time, student & teacher attendance, payable conducted state, coverup linkage, inline quick attendance controls, and 1-click coverup scheduling).
- **Related Students & Shared-Class Exception**: Record family relationships (`relatedTo`, `relationType`) on students and demos. If siblings/relatives study separately, keep the relation recorded and assign different teachers or separate non-overlapping 1-hour windows. Multiple related students may share the same teacher at the **exact same start time** only when `relatedTo`, `relationType`, `studyTogether: true`, `relationNotes` (or `notes`), and explicit admin confirmation (`sharedConfirmed: true`) are all provided. Unrelated overlaps remain blocked.
- **Issues Tab**: Maintain the `Issues` tab listing all existing/historical teacher timing overlaps (excluding demo-vs-regular overlaps freed via `Absent`/`Excused`), with direct Edit and attendance-marking resolution actions.

## 2. Teacher Payouts, Conducted Classes & Punctuality (Detailed)

- **Payable Classes Only**: Teacher pay counts strictly regular and coverup classes that were actually conducted (`!cancelled`, `type !== 'Demo'`, `studentMark === 'Present'`, `teacherMark === 'Present'`, `conducted !== false`). Teacher attendance alone (student `Absent`/`Excused`) is never payable.
- **Demos Tracked as Unpaid**: Demos taken (`Done`, `Successful`, `Unsuccessful`, `Not joining`) are tracked alongside classes for visibility but are unpaid and excluded from payable totals.
- **Teacher Attendance = Punctuality**: Teacher marks (`Present`, `Absent`, `Excused`) track punctuality rate and progress records only.
- **Teacher Payouts Page**: Maintain `Teacher Payouts` showing payable regular/coverup classes, non-conducted classes, unpaid demos, punctuality rate, expandable per-class breakdown, month/all-time filtering, and `.xlsx` export.

## 3. Demo Status, Follow-ups, Enrollment Payment Gate & Auto-Tasks (Detailed)

- **Demo Status Maintenance**: Update every demo's status (`Scheduled` -> `Done`, `Successful`, `Unsuccessful`, `Not joining`, `No show`, or `Cancelled`). Past `Scheduled` demos automatically open `AUTO-DEMO-STATUS-*` tasks.
- **Enrollment Payment Gate**: A committed or post-demo student **must not** enter active `Enrolled` Students (`status: 'Enrolled'`) until payment is confirmed (`Paid` or `Free`). Creating or enrolling an unpaid student routes them into **`Follow-ups`** (`status: 'Follow-up'`), preventing noisy missing-teacher, missing-class-time, or timetable tasks. Existing active-class students with ongoing renewal fees `Due` stay in `Students`, while unpaid roster students with **no active classes** are surfaced in **`Follow-ups`** for 1-click move or payment confirmation.
- **Dedicated `Follow-ups` Page & 3 Buckets**:
  1. `Awaiting Payment`: Students in `status: 'Follow-up'` or demos/intake marked `Follow-up` / committed (`Done`/`Successful` with pending payment).
  2. `Unpaid in Students`: Existing `Enrolled` students with unconfirmed payment (`Pending`/`Due`) and zero active weekly classes.
  3. `Post-Demo Pending`: Completed demos (`Done`) still awaiting enrollment decision or commitment.
- **Follow-ups Actions & Atomic Sync**: Provide 1-click **`Confirm Payment & Enroll`** (validates `Paid` with fee/amount or `Free`, checks teacher schedule & 1-hour gap if teacher/days/time given, promotes synchronously to `Enrolled` across `Students`, `Demos`, `Leads`, `Enrollment Intake`, `Schedule`, and `Tasks`), **`Move to Follow-ups`**, **`Copy Payment Info`** (plain text, zero links), **`Edit Follow-up`**, and **`Not Joining`**.
- **Optional Demo Pre-Capture & Mandatory Enrollment Data**: Fee (`fee`), amount paid (`paymentAmount`), classes per week (`plan`), and preferred days (`days`) may be captured on demos/follow-ups early and carry over on enrollment. Personal email is optional on demos/follow-ups but required for `Enrolled` Students: enrollment still succeeds, a `Medium` priority auto-task (never `Urgent`) opens and stays until the email is added, and student details offer quick copy. Once promoted to `Enrolled` Students, confirmed payment (`Paid`/`Free`), personal email, monthly fee, amount paid, classes per week, and specific class days are required - missing/partial items auto-create and auto-resolve `AUTO-PAY-*` and `AUTO-ENR-*` tasks.

## 4. Payment Details, Monthly Fee Plans & Quick Share (Detailed)

- **Standard Monthly Fee Plans**:
  - `2 days a week` = `3,000 PKR/month` (`3000`)
  - `3 days a week` = `4,000 PKR/month` (`4000`)
  - `4 days a week` = `5,000 PKR/month` (`5000`)
  - `5 days a week` = `6,000 PKR/month` (`6000`)
- **Centralized HBL Bank Account & QR Code**:
  - QR Code image: `/hbl-qr.png` (cropped from the academy's HBL Share Details QR)
  - Bank: `HBL (Habib Bank Limited)`
  - Account Title: `Shaheryaar`
  - Account Number: `53117000249203`
  - IBAN: `PK53HABB0053117000249203`
  - Branch: `IBB LAKE CITY BR, LHR`
- **Quick Share (Plain Copy-Paste Text Only)**: Provide a copy-paste message builder (no links/URLs) on `Payment Details` and 1-click copy buttons on Student/Demo/Lead detail views so admins can send fee plans and/or bank details immediately when asked.
- **Multi-Currency Fees & Payments**: Each student/demo/intake record carries ONE fee `currency` (`PKR` default, `GBP`/`USD`/`EUR`/`AED`/`SAR` supported) that applies to both `fee` and `paymentAmount`, stored as plain numbers plus the code; an optional manual `fxRateToPKR` (PKR per 1 foreign unit at payment time) yields the PKR equivalent (`£30 (≈ PKR 10,200)`) and is never invented when absent. Typed money words (`£30`, `30 pounds`, `$40`, `€25`, dirham, riyal — including Roman Urdu instructions to the SYB Agent) auto-pick the currency via `parseMoneyAmount`, and `normalizePaymentFields` in `syncEngine.js` is the single storage chokepoint so a foreign amount can never be saved or displayed as PKR. The standard PKR fee tiers auto-fill **only** PKR records (forms, Follow-ups, enrollment, demo-to-student promotion); partial-payment balances, tasks, Dashboard fee totals (per currency, PKR headline only from saved rates), exports, print receipts and copy messages all format amounts in the record's own currency. Fields ride in the `academy_state` JSON payload — no SQL migration (see `docs/DB-SYNC.md`).

## 5. Pure & Transparent Cross-System Synchronization

- Every create, edit, status change, attendance mark, or delete in any module (`Students`, `Demos`, `Enrollment Intake`, `Schedule`, `Attendance`, `Teachers`, `Leads`, `Zoom Accounts`, `Tasks`, `Events`) must synchronously propagate to all linked records, derived schedules, intake attention flags, and auto-tasks in one atomic state update:
  - `Students` <-> `Intake` <-> `Schedule (Slots)` <-> `Attendance (Sessions)` <-> `Zoom Accounts` <-> `Leads`
  - `Demos` <-> `Leads` <-> `Intake` <-> `Students` (on enrollment)
  - `Teachers` rename/edit -> cascades across `Students`, `Intake`, `Slots`, `Sessions`, `Leads`, `Demos`, `Zoom`, `Tasks`, and `Events`
  - Every `students`, `demos`, `intake`, `slots` mutation or delete re-runs `syncEnrollmentAndDemoTasks` immediately.

## 6. SYB Agent Capability Parity & Action Sync (Mandatory Checklist)

Whenever any feature, business rule, record field, or workflow improvement is added or updated in the app, the **SYB Agent** (`src/lib/aiEngine.js`) **must** be upgraded in the exact same task using these 4 checks:

1. **Snapshot Visibility (`aiDataSnapshot`)**: Expose every newly added/changed field, status, and derived summary (e.g. `email`, `makeupForDate`, `followUps`, `coverupsOverview`, task `checklist`) so the agent sees the real live state.
2. **Prompt & Rule Guidance (`buildSystemPrompt`)**: Document the new behavior, constraints, validation rules, and exact `academy-action` schema so the AI knows how to carry out the workflow accurately.
3. **Executable Actions (`describeAiAction` + `executeAiAction`)**: Wire real `syncEngine.js` mutations (never mock or drop requests silently), keep all summaries and action descriptions using proper human names, and return `{ ok: false, data, summary }` on invalid/unsupported requests so the AI never falsely claims "done".
4. **Verification**: Exercise every new or updated AI action directly via `executeAiAction` (and check `describeAiAction` + `aiDataSnapshot`) before reporting completion.
