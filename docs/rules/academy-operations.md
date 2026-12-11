# Academy Operations — Detailed Business Rules & Sync Spec

> **Mandatory Companion Spec**: Read this file completely before editing scheduling, conflict detection, coverup classes, shared-family classes, teacher payouts, demo/enrollment completeness, fee plans, payment details, or cross-system sync code.

## 1. Teacher Schedule, Conflicts, Coverups & Shared Classes (Detailed)

- **Strict No-Overlap Booking**: If a teacher has any regular class (weekly or dated), demo, or coverup class overlapping in time, block assigning any new demo, regular class, or coverup class to that teacher at that time.
- **Multi-Day Enrollment Check**: When enrolling, editing, or reassigning a student (`Students`, `Schedule`, `Enrollment Intake`, or `SYB Agent`), check every class day and time against the teacher's regular classes and upcoming demos. Block on any conflict and show the conflicting day, time, and student/demo.
- **1-Hour Teacher Buffer Window**: Even though classes and demos are typically 30 minutes, every teacher booking reserves `max(actualDuration, 60)` minutes from start time for error and time management. No overlapping booking may start inside that 1-hour window.
- **Single Demo-Only Spare-Slot Exception**: Strictly for **demos** (never regular enrollments or coverup classes), if a conflicting regular student is not taking class on that specific date, mark that student's attendance for that date **`Absent`** or **`Excused`** (or cancel that dated class) first before assigning the demo.
- **Coverup / Makeup Classes**: When a regular class is missed (`Absent` or `Excused`), a **Coverup Class** (`type: 'Coverup'`) may be scheduled on another date/time **only if** the teacher has a completely free 1-hour window (no demo, regular class, or coverup class). Coverup classes cannot use the Demo-only spare-slot override, and once scheduled they block other bookings within their 1-hour window.
- **Related Students & Shared-Class Exception**: Record family relationships (`relatedTo`, `relationType`) on students and demos. If siblings/relatives study separately, keep the relation recorded and assign different teachers or separate non-overlapping 1-hour windows. Multiple related students may share the same teacher at the **exact same start time** only when `relatedTo`, `relationType`, `studyTogether: true`, `relationNotes` (or `notes`), and explicit admin confirmation (`sharedConfirmed: true`) are all provided. Unrelated overlaps remain blocked.
- **Issues Tab**: Maintain the `Issues` tab listing all existing/historical teacher timing overlaps (excluding demo-vs-regular overlaps freed via `Absent`/`Excused`), with direct Edit and attendance-marking resolution actions.

## 2. Teacher Payouts, Conducted Classes & Punctuality (Detailed)

- **Payable Classes Only**: Teacher pay counts strictly regular and coverup classes that were actually conducted (`!cancelled`, `type !== 'Demo'`, `studentMark === 'Present'`, `teacherMark === 'Present'`, `conducted !== false`). Teacher attendance alone (student `Absent`/`Excused`) is never payable.
- **Demos Tracked as Unpaid**: Demos taken (`Done`, `Successful`, `Unsuccessful`, `Not joining`) are tracked alongside classes for visibility but are unpaid and excluded from payable totals.
- **Teacher Attendance = Punctuality**: Teacher marks (`Present`, `Absent`, `Excused`) track punctuality rate and progress records only.
- **Teacher Payouts Page**: Maintain `Teacher Payouts` showing payable regular/coverup classes, non-conducted classes, unpaid demos, punctuality rate, expandable per-class breakdown, month/all-time filtering, and `.xlsx` export.

## 3. Demo Status, Enrollment Completeness & Auto-Tasks (Detailed)

- **Demo Status Maintenance**: Update every demo's status (`Scheduled` -> `Done`, `Successful`, `Unsuccessful`, `Not joining`, `No show`, or `Cancelled`). Past `Scheduled` demos automatically open `AUTO-DEMO-STATUS-*` tasks.
- **Optional Demo Pre-Capture**: Fee (`fee`), amount paid (`paymentAmount`), classes per week (`plan`), and preferred days (`days`) may be saved on a demo early and carry over on enrollment.
- **Mandatory Enrollment Data**: Enrolled students must have confirmed payment (`Paid`/`Free`), monthly fee (`fee`), amount paid (`paymentAmount`), classes per week (`plan`), and specific class days (`days`). Missing/unconfirmed/partial items automatically create/reopen `AUTO-PAY-*` and `AUTO-ENR-*` tasks and auto-complete once filled.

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

## 5. Pure & Transparent Cross-System Synchronization

- Every create, edit, status change, attendance mark, or delete in any module (`Students`, `Demos`, `Enrollment Intake`, `Schedule`, `Attendance`, `Teachers`, `Leads`, `Zoom Accounts`, `Tasks`, `Events`) must synchronously propagate to all linked records, derived schedules, intake attention flags, and auto-tasks in one atomic state update:
  - `Students` <-> `Intake` <-> `Schedule (Slots)` <-> `Attendance (Sessions)` <-> `Zoom Accounts` <-> `Leads`
  - `Demos` <-> `Leads` <-> `Intake` <-> `Students` (on enrollment)
  - `Teachers` rename/edit -> cascades across `Students`, `Intake`, `Slots`, `Sessions`, `Leads`, `Demos`, `Zoom`, `Tasks`, and `Events`
  - Every `students`, `demos`, `intake`, `slots` mutation or delete re-runs `syncEnrollmentAndDemoTasks` immediately.
