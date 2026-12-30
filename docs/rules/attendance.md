# Attendance Rules

> Portable business rules for attendance, coverup classes and teacher pay. Each rule is testable and contains no code or code references. Implement them in order on any system.

## 1. Scope

- **AR-1** One attendance record represents one class occurrence for one student with one teacher on one date and start time.
- **AR-2** All dates and times use the academy's local timezone (PKT). A class is "today" by the academy date, never by the viewer's device timezone.
- **AR-3** A class may be a regular class, a demo class, or a coverup class. These three types follow different rules.

## 2. Access

- **AR-4** Only signed-in, authorized members may view attendance. There is no public, preview or signed-out access.
- **AR-5** Every active member role may view attendance, but changing it requires the attendance capability.
- **AR-6** Read-only members must not see or use any control that marks, confirms, reopens, toggles conducted state, schedules coverups, or bulk-marks.
- **AR-7** A teacher account may view and change only its own classes. The account must be linked to one teacher identity; if no teacher is linked, no classes may be marked.
- **AR-8** Any assistant, automation or bulk operation must obey the same role limits and teacher limits as a human user. Out-of-scope requests must be refused with a clear reason, never silently ignored.

## 3. Class Schedule and Attendance Start

- **AR-9** The weekly timetable generates scheduled class occurrences for each matching date. A scheduled occurrence is only a preview until attendance is recorded; recording attendance creates or updates the real attendance record.
- **AR-10** A class never runs before the student's joining date. The effective start is the later of the weekly class start date and the joining date.
- **AR-11** Paused, withdrawn and follow-up students must not generate future classes. Inactive teachers must not generate future classes. Existing records remain visible.
- **AR-12** Cancelled classes are excluded from day lists, overdue lists, coverup tracking and student/teacher summaries.
- **AR-13** A student's second class on the same day must never be hidden by the first.

## 4. When Attendance May Be Recorded

- **AR-14** Attendance may be recorded only after the class start time:
  - a past date is always eligible;
  - a future date is never eligible;
  - on today's date it becomes eligible at or after the start time;
  - a class with no time is treated as an all-day entry and is eligible on its date.
- **AR-15** Before the start time, the system must show a lock state and refuse marks, conducted changes, confirmation, bulk marking, imports and assistant actions.
- **AR-16** A future class is never payable, even if stored data incorrectly says it was conducted.
- **AR-17** A class with only one required mark stays pending. It must not look complete.
- **AR-18** Notes and other non-attendance details may be edited on a future class; attendance fields may not.

## 5. Marks and Status

- **AR-19** The only allowed marks are Present, Absent and Excused. Any other value must be rejected.
- **AR-20** Every regular class and coverup class has a student mark and a teacher mark. Demo classes are unpaid and require only the student mark.
- **AR-21** A class status is one of: Cancelled (class cancelled), Recorded (at least one mark exists), or Pending (no marks).
- **AR-22** The interface must show the combined state of both marks, including a half-marked state. It must never hide a missing mark.
- **AR-23** A class is conducted and payable only when all of these are true:
  - it is not cancelled;
  - it is not a demo;
  - the student is Present;
  - the teacher is Present;
  - it is not explicitly marked Not Conducted.
- **AR-24** An Absent or Excused mark, or a missing required mark, makes the class not conducted.
- **AR-25** "Mark Conducted" may succeed only when both marks are already Present, the class has started, the record already exists, and no active coverup exists. It must never invent or fill marks.
- **AR-26** Staff may change a conducted class back to Not Conducted. It then becomes eligible for a coverup.
- **AR-27** While an active coverup exists for a missed class, the original class may not be marked conducted, and a coverup may not be created for a conducted class. This prevents double payment.

## 6. Confirmation and Lock

- **AR-28** A class may be confirmed only when it has started and all required marks exist (student and teacher for regular/coverup, student only for a demo).
- **AR-29** Confirmation locks the attendance record. The following may not change while locked:
  - student and teacher marks;
  - conducted state;
  - date, start time and end time;
  - teacher and student assignment;
  - cancellation state.
- **AR-30** A locked record cannot be changed by a normal edit, bulk action, import or assistant. It must be reopened first.
- **AR-31** Reopening must be an explicit, separately saved action. Reopening and editing in the same save is refused.
- **AR-32** An import must preserve confirmed records even when they are missing from the imported sheet. It must never overwrite a confirmed record's attendance, date, time, teacher or student.
- **AR-33** The storage layer must enforce the lock independently of the interface. A direct save that edits a locked record while it is still locked must fail.
- **AR-34** Every attendance change keeps an audit trail: who changed it, when, and which attendance values changed. History is bounded and keeps the latest entries.
- **AR-35** When two editors change the same record at the same time, the newest version wins. A confirmed copy must not be overwritten by an unchanged unconfirmed copy. An explicit reopen or edit from the other side is allowed through.

## 7. Pending and Overdue Monitoring

- **AR-36** Pending means a saved, non-cancelled class on or before today that is missing the student mark, or, for a non-demo class, the teacher mark.
- **AR-37** Overdue means every past saved class that is still missing a mark, plus every scheduled past class that was never recorded. Unrecorded scheduled classes are checked within a bounded lookback window (60 days).
- **AR-38** The overdue list is newest first, and every item offers a direct way to fix it.
- **AR-39** The system raises separate alerts for:
  - unmarked past classes;
  - marked but unconfirmed classes;
  - missed classes that still need a coverup;
  - blocked or overlapping class times.

## 8. Attendance Views and Summaries

- **AR-40** The day view shows the selected date, summary counts, and per-class controls: student and teacher marks, conducted state, confirm/reopen, schedule coverup, and copy details.
- **AR-41** Day summary counts a row as Present, Absent or Excused only when both marks agree on that value. Mismatched or half-marked rows show their combined state and count as pending.
- **AR-42** "Mark all present" must:
  - ask for confirmation first;
  - affect only classes that have already started;
  - skip confirmed classes;
  - respect the current teacher filter;
  - be limited to the teacher's own classes for a teacher account;
  - never include future classes.
- **AR-43** The week view shows one card per day with present, absent and pending counts. Selecting a day opens the day view.
- **AR-44** The overdue view lists all overdue classes with inline marks.
- **AR-45** The coverups view shows counts and lists for needs coverup, scheduled coverups, and completed/payable coverups.
- **AR-46** The student summary shows one row per student who is not in Follow-up, with present, absent, excused and pending counts, coverup counts (done, booked, needed), and an attendance rate.
- **AR-47** Student attendance rate = Present / (Present + Absent + Excused) × 100, using only the student's saved non-demo, non-cancelled classes. It is empty when nothing is marked.
- **AR-48** The teacher summary shows assigned students, weekly classes, conducted classes, demos, punctuality, pending count and today's classes.
- **AR-49** Teacher punctuality = teacher Present marks / (teacher Present + Absent + Excused) × 100.

## 9. Student Attendance Calendar

- **AR-50** Selecting a student opens a monthly calendar for that student.
- **AR-51** Every date is selectable. Off-days are visually muted but can still be selected so a coverup can be arranged on any date.
- **AR-52** Class days are derived from the weekly timetable and saved records, respecting joining date, class start and end dates, class status, and paused/withdrawn status.
- **AR-53** The calendar distinguishes: Present, Absent, Excused, Coverup scheduled, Coverup completed, Coverup missed, Unmarked past class, Scheduled class, and Off-day.
- **AR-54** Selecting a date shows its classes with teacher, time, marks, conducted state, coverup links, inline marking, conducted toggle, confirm/reopen and edit details.
- **AR-55** The coverup form checks teacher availability as the user types and explains any conflict before saving.
- **AR-56** A ledger lists every missed class with its coverup status and every coverup, including coverups that are not linked to a missed class.
- **AR-57** The monthly summary counts present, absent, excused, coverup, pending, covered misses, and misses still needing a coverup.

## 10. Coverup Classes

### Eligibility

- **AR-58** A saved class is eligible for a coverup when all of these are true:
  - it is not cancelled;
  - it is not a preview/template;
  - it is not a demo;
  - it is not itself a coverup;
  - it has a date and has started;
  - it is not conducted.
- **AR-59** This covers every "not conducted" reason: student absent, student excused, teacher absent, teacher excused, both present but marked not conducted, mixed marks, or a past class left unmarked.
- **AR-60** Future classes are never eligible.
- **AR-61** The reason must be named in the interface, for example: Student absent, Student excused, Teacher absent, Teacher excused, Marked not conducted, Not conducted, or Class not held (unmarked).

### Scheduling

- **AR-62** A coverup must link to a real missed class of the same student.
- **AR-63** It is refused when the missed class was conducted or has not happened yet.
- **AR-64** A coverup may not be dated before the class it covers.
- **AR-65** At most one active coverup may exist per missed class or missed date. The existing one must be rescheduled or cancelled first.
- **AR-66** A coverup requires a teacher, a date and a start time.
- **AR-67** A coverup reserves only its own class time. It needs no one-hour teacher buffer, so it may run back-to-back with a regular class. A real time overlap with a demo, regular class or another coverup is still blocked.
- **AR-68** A coverup must fit the teacher's saved working hours for that weekday.
- **AR-69** A coverup may be scheduled on any date, including a day with no regular class.
- **AR-70** The demo-only spare-slot exception never applies to a coverup.
- **AR-71** Links are kept both ways. Moving a missed class updates the linked coverups' missed date.

### Lifecycle and Record

- **AR-72** While a coverup is active, the original missed class may not be marked conducted.
- **AR-73** A conducted coverup is a payable coverup class.
- **AR-74** If the coverup itself is marked Absent or Excused, it becomes Coverup Missed and the original missed class reopens as Needs Coverup.
- **AR-75** A scheduled coverup may be rescheduled only while it is neither cancelled nor conducted. All booking rules are checked again.
- **AR-76** A coverup may be cancelled with a reason only while it is not conducted. The missed class reopens and the cancelled coverup stays in the record.
- **AR-77** Completed, missed, awaiting-attendance and cancelled coverups are never deleted.
- **AR-78** Track-record statuses are: Scheduled, Completed, Coverup Missed, Awaiting Attendance, Cancelled.
- **AR-79** Coverups belonging to removed students remain visible.
- **AR-80** Each missed class keeps an automatic coverup task or alert open until it is covered.

## 11. Teacher Payouts

- **AR-81** Payable classes are conducted regular or coverup classes whose date has arrived.
- **AR-82** Future classes are never paid.
- **AR-83** Teacher attendance alone is never payable. The student must also be Present and the class must be conducted.
- **AR-84** Demos are tracked as unpaid (Done, Successful, Unsuccessful, Not joining) and excluded from payable totals.
- **AR-85** The not-conducted list counts only classes with an actual mark. A scheduled coverup with no marks is not yet a not-conducted class.
- **AR-86** Payout views must support month and all-time filtering, a per-class breakdown, and an export.

## 12. Data Consistency

- **AR-87** The shared server database is the only source of truth for attendance. Device-local storage must never hold attendance records. Remembering a selected date, view, search or filter is allowed because it does not affect records.
- **AR-88** Every attendance change must update all linked views atomically: attendance, schedule, events, tasks, teacher payouts, student calendar and summaries.
- **AR-89** Saves use optimistic concurrency. A failed save rolls the view back to the last verified server copy instead of keeping an unconfirmed local copy.
- **AR-90** Pending saves flush when the tab closes, reconnects, or becomes hidden.
- **AR-91** Other users' changes arrive through live updates plus a periodic and focus refresh, so a dropped live connection never hides a mark made elsewhere.
- **AR-92** Closing or reloading with an unconfirmed change shows a leave warning while the change is still pending.

## 13. Validation, Imports and Duplicates

- **AR-93** Marks must be one of the allowed values. Dates must be real dates. Times must be valid and normalized; 12-hour input is accepted. Duration must be positive and within the maximum.
- **AR-94** Imports must:
  - reassign duplicate IDs;
  - skip exact duplicate classes (same student, date, time and teacher);
  - clear attendance on future classes;
  - clear invalid marks;
  - keep confirmed records unchanged;
  - never delete a confirmed class that is missing from the sheet.
- **AR-95** Booking checks apply before a class is saved: no teacher overlap, one-hour buffer for regular classes and demos (coverups use real time only), teacher working hours, joining date, and paused/withdrawn/follow-up students.
- **AR-96** Moving a missed class must keep its coverups linked to the new date.

## 14. Automatic Attendance from Online Meetings

- **AR-97** Automatic attendance applies only to meetings created by the system.
- **AR-98** Both the assigned teacher and the student must have joined for at least five minutes each.
- **AR-99** Participants are matched by account email first, then by normalized display name.
- **AR-100** On success, the matching class gets student Present, teacher Present, and conducted for regular classes. Demos remain unpaid.
- **AR-101** If only one person joined, or either stayed under five minutes, nothing is marked and the interface explains who is missing.
- **AR-102** A class hosted directly on a teacher's personal account outside the system cannot be verified. Attendance must be marked manually.

## 15. Alerts, Tasks and Banners

- **AR-103** The system must create and maintain:
  - a task for unmarked past classes;
  - a task for marked but unconfirmed classes;
  - a task for each missed class needing a coverup;
  - an alert for blocked or overlapping class times.
- **AR-104** Every alert must offer a direct action that opens the exact record or view.
- **AR-105** Priority: unmarked past classes are High, or Urgent when ten or more; unconfirmed attendance is Medium; a missed class needing a coverup is High.
- **AR-106** A page-level banner lists the pending issues for that page and hides itself when there are none.

## 16. Assistant and Automation Rules

- **AR-107** Any assistant must see the live state it needs: pending attendance, overdue attendance, lock state, coverup overview and coverup history.
- **AR-108** It may act only through supported attendance actions: mark, bulk mark, toggle conducted, schedule coverup, reschedule coverup, cancel coverup, copy details and export.
- **AR-109** It must obey the same permissions and teacher scope as the signed-in user.
- **AR-110** It must never claim a change was made unless it really succeeded. Unsupported or invalid requests must return a clear failure.
- **AR-111** It must refuse locked, future, out-of-role or otherwise invalid changes with the reason, never apply them silently.

## 17. Acceptance Checks

- **AR-112** A future class cannot be marked, confirmed or paid.
- **AR-113** A confirmed class cannot be edited without reopening.
- **AR-114** A confirmed class can never be lost by an import.
- **AR-115** A class cannot be paid twice because of a coverup.
- **AR-116** A half-marked class stays pending and overdue.
- **AR-117** A coverup cannot be scheduled before its missed class, for a conducted class, or twice for the same miss.
- **AR-118** A coverup can run back-to-back with another class but never overlaps one.
- **AR-119** Cancelling a coverup reopens the missed class and keeps the coverup in history.
- **AR-120** A teacher account cannot mark another teacher's class.
- **AR-121** Two admins editing the same class end with the newest edit, and a confirmation is never lost by a stale save.
- **AR-122** A past scheduled class that was never loaded still appears in overdue within the lookback window.
- **AR-123** Every summary, calendar and payout figure matches the saved attendance records.

## 18. Monthly Class Quota & Fee Pause (New)

- **AR-124** Every Enrolled student has a monthly class allowance equal to their weekly scheduled classes × 4 (Active weekly slots if any, otherwise class days or plan days; a 60-minute day counts as 2 thirty-minute classes = 2 classes per week). The allowance resets at the start of each fee cycle (from `paymentDate`, or `joined` date if no paymentDate).

- **AR-125** Once a student completes their monthly quota of conducted classes (non-demo, non-cancelled, with student Present + teacher Present + conducted===true) in the current fee cycle, and their fee is NOT confirmed as Paid/Free for the full amount, their next attendance stays paused until the fee payment is recorded as Paid (with a valid `paymentDate` that starts a new cycle).

- **AR-126** The pause is a derived state: no record is mutated to mark a student as paused. The system simply refuses new attendance marks, `mark conducted`, confirmation, or bulk-mark actions for a student whose quota is complete and fee unpaid. An error explains: "Monthly classes for [student name] are complete (X of Y) for this fee cycle. Attendance is paused until the fee payment is recorded as Paid."

- **AR-127** Editing or un-conducting an already-conducted class is still allowed for corrections. Moving the `paymentDate` to a new cycle resets the pause and resumes classes automatically.

- **AR-128** Demos are never subject to the monthly quota or fee pause rule.

- **AR-129** The `getStudentQuotaStatus` helper returns `{ weeklyClasses, monthlyQuota, completed, remaining, cycleStart, feePaid, paused, message }` for any student, enabling UI badges, task generation, and SYB Agent parity.

- **AR-130** Auto-tasks `AUTO-FEE-PAUSE-${stu.id}` (category: Payment, priority: High) are created for enrolled students whose quota is complete and fee unpaid, and auto-resolve when the fee is recorded as Paid or the cycle resets.

- **AR-131** The `getQuotaPausedStudents` function returns all enrolled students currently paused for fee payment, enabling page banners (Attendance/Students/Dashboard) and summary counts.

- **AR-132** The `getSessionQuotaBlock` function returns a refusal message when a session's student is paused for fees and the session is not already conducted (existing conducted classes stay editable for corrections and un-conducting).

- **AR-133** Page-level pending issue banners (via `getPagePendingIssues`) list each paused student with a "Fee Paused" severity badge, title, detail, and "Record Payment" action that opens the student record for fee entry.

- **AR-134** MarkButtons, StudentAttendanceModal, and AttendancePage UIs display a "Fee Paused" badge/tooltip on rows for paused students, and disable Conducted/Confirm/Mark All actions with the pause reason.

- **AR-135** The SYB Agent snapshot includes `quotaPausedStudents` with per-student `quotaStatus`, and the prompt rule explains: "weekly × 4 = monthly quota, pause when complete + unpaid, allow corrections to conducted classes, resume by recording payment Paid with new paymentDate."
