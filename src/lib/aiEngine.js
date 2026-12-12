import {
  ACADEMY_FEE_PLANS,
  ACADEMY_PAYMENT_DETAILS,
  CONFIG,
  ENTITY_KEYS,
  TABLES,
  fmtTime,
  normalize,
  todayISO,
} from './constants.js';
import { getCourseMetricsMap, getMergedCourseCatalog } from './courses.js';
import { ROLE_HELP, summarizePermissions } from './permissions.js';
import { buildMeetingTopic, findZoomMeeting, resolveMeetingTarget } from './zoom.js';
import {
  addTaskChecklistItem,
  approveReviewSlot,
  assignZoomAccounts,
  auditAndRepairDatabase,
  bulkUpdateRecords,
  confirmPaymentAndEnroll,
  convertLeadToDemo,
  deleteCourse,
  deleteRecordSynced,
  enrollStudentFromDemo,
  findStudentFor,
  getAllCoverupOverview,
  getAutoOperationalTasks,
  getDaySessions,
  getFollowUpPipeline,
  getOverdueSessions,
  getPagePendingIssues,
  getPendingAttendance,
  getScheduleConflicts,
  getTeacherPayoutReport,
  markAllPresentForDate,
  markFollowUpNotJoining,
  markSessionFields,
  moveToFollowUp,
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleTaskChecklistItem,
  toggleTaskStatus,
  updateFollowUpDetails,
  upsertCourse,
  upsertRecord,
} from './syncEngine.js';

function resolveSessionTarget(data, { sessionId, studentName, date } = {}) {
  const targetDate = date || todayISO();
  const dayRows = getDaySessions(targetDate, data);
  return (
    (sessionId && (data?.sessions || []).find((s) => s.id === sessionId)) ||
    (sessionId && dayRows.find((s) => s.id === sessionId)) ||
    dayRows.find((s) => studentName && normalize(s.name) === normalize(studentName)) ||
    (data?.sessions || []).find(
      (s) =>
        studentName &&
        normalize(s.name) === normalize(studentName) &&
        (!date || s.date === date)
    ) ||
    null
  );
}


function resolveWhatsAppTarget(data, action = {}) {
  const direct = String(action.number || action.whatsapp || action.contact || action.phone || '').trim();
  const nameHint = String(action.name || action.studentName || action.teacherName || action.person || '').trim();
  const role = String(action.role || '').toLowerCase();

  const pools = [];
  const push = (arr, kind) => { for (const r of arr || []) pools.push({ kind, r }); };
  if (role === 'teacher') push(data.teachers, 'teacher');
  else if (role === 'student') push(data.students, 'student');
  else if (role === 'lead') push(data.leads, 'lead');
  else if (role === 'demo') push(data.demos, 'demo');
  else {
    push(data.students, 'student');
    push(data.teachers, 'teacher');
    push(data.leads, 'lead');
    push(data.demos, 'demo');
    push(data.intake, 'intake');
  }

  const byId = String(action.studentId || action.teacherId || action.leadId || action.demoId || action.id || '').trim();
  let row = null;
  if (byId) row = pools.find((p) => p.r?.id === byId)?.r || null;
  const n = normalize(nameHint);
  if (!row && n) row = pools.find((p) => normalize(p.r?.name || p.r?.person || p.r?.studentName) === n)?.r || null;

  const name = String(row?.name || row?.person || row?.studentName || nameHint || '').trim();
  const number = String(direct || row?.whatsapp || row?.contact || row?.phone || row?.guardianWhatsapp || row?.parentContact || '').trim();
  return { name, number, row };
}
function resolvePersonLabel(data, action = {}) {
  if (action.studentName) return action.studentName;
  if (action.name) return action.name;
  const stu = action.studentId ? findStudentFor(data?.students || [], action.studentId) : null;
  if (stu?.name) return stu.name;
  const demo = action.demoId ? (data?.demos || []).find((d) => d.id === action.demoId) : null;
  if (demo?.name) return demo.name;
  const lead = action.leadId ? (data?.leads || []).find((l) => l.id === action.leadId) : null;
  return lead?.name || 'selected student';
}

const PHONE_TABLES = new Set(['demos', 'students', 'intake', 'leads', 'teachers']);

function phoneDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  // Treat 92xxxxxxxxxx and 0xxxxxxxxxx as the same Pakistani number.
  if (digits.startsWith('92') && digits.length > 10) return `0${digits.slice(2)}`;
  return digits;
}

const PHONE_FIELD_ALIASES = {
  number: 'contact',
  phone: 'contact',
  phoneNumber: 'contact',
  phonenumber: 'contact',
  contactNumber: 'contact',
  contactnumber: 'contact',
  contactNo: 'contact',
  contact_no: 'contact',
  mobile: 'contact',
  mobileNumber: 'contact',
  tel: 'contact',
  whatsappNumber: 'whatsapp',
  whatsappNo: 'whatsapp',
  whatsapp_no: 'whatsapp',
};

// The admin (and the AI) often says "number" for a person's phone. Records only
// have `contact` and `whatsapp`, and lists show `whatsapp || contact`, so an
// update must land on those real fields - otherwise it silently stores an
// unknown key and the visible number never changes.
export function normalizeUpdatePatch(table, patch = {}, existing = null) {
  const next = { ...(patch || {}) };
  if (!PHONE_TABLES.has(table)) return next;

  for (const [alias, field] of Object.entries(PHONE_FIELD_ALIASES)) {
    if (next[alias] !== undefined) {
      if (next[field] === undefined) next[field] = next[alias];
      delete next[alias];
    }
  }

  const oldContact = String(existing?.contact ?? '').trim();
  const oldWhatsapp = String(existing?.whatsapp ?? '').trim();
  const sameBefore = !oldContact || !oldWhatsapp || phoneDigits(oldContact) === phoneDigits(oldWhatsapp);

  if (next.contact !== undefined && next.whatsapp === undefined && sameBefore) {
    next.whatsapp = next.contact;
  }
  if (next.whatsapp !== undefined && next.contact === undefined && sameBefore) {
    next.contact = next.whatsapp;
  }

  return next;
}

function compactSnapshotValue(value) {
  if (Array.isArray(value)) {
    return value.map(compactSnapshotValue);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === '' || v === null || v === undefined) continue;
      if (Array.isArray(v) && !v.length) continue;
      out[k] = compactSnapshotValue(v);
    }
    return out;
  }
  return value;
}

export function aiDataSnapshot(data, context = {}) {
  const today = todayISO();
  const cap = (arr, limit = 80) => (Array.isArray(arr) ? arr.slice(0, limit) : []);
  const pending = getPendingAttendance(data, today);
  const overdue = getOverdueSessions(data, today);
  const todayList = getDaySessions(today, data);
  const openTasks = (data.tasks || []).filter((t) => t.status !== 'Done');
  const urgentTasks = openTasks.filter((t) => t.priority === 'Urgent' || t.priority === 'High');
  const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate < today);
  const upcomingEvents = (data.events || [])
    .filter((ev) => ev.status !== 'Cancelled' && (!ev.date || ev.date >= today))
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
  const autoAlerts = getAutoOperationalTasks(data, today);
  const conflicts = getScheduleConflicts(data);
  const followUpPipeline = getFollowUpPipeline(data, today);
  const coverupOverview = getAllCoverupOverview(data);
  const currentPageIssues = getPagePendingIssues(data, context.page || 'Dashboard', today);
  const payoutMonth = getTeacherPayoutReport(data, { month: today.slice(0, 7) });
  const payoutAll = getTeacherPayoutReport(data);
  const catalog = getMergedCourseCatalog(data);
  const courseMetrics = getCourseMetricsMap(data, catalog.courses);
  const activeTeachersList = (data.teachers || []).filter((t) => !t.status || t.status === 'Active');
  const teacherWorkloads = cap(activeTeachersList, 50).map((t) => {
    const tNorm = normalize(t.name);
    const tSlots = (data.slots || []).filter(
      (sl) => ['Active', 'Review'].includes(sl.status) && normalize(sl.teacher) === tNorm
    );
    const tStudents = (data.students || []).filter(
      (s) => s.status === 'Enrolled' && normalize(s.teacher) === tNorm
    );
    return {
      name: t.name,
      subjects: t.subjects,
      languages: t.languages,
      studentsCount: tStudents.length,
      weeklyClassesCount: tSlots.length,
      busySlots: tSlots.slice(0, 20).map((sl) => `${String(sl.weekday || '').slice(0, 3)} ${sl.time || ''}`.trim()),
    };
  });

  return compactSnapshotValue({
    todayPKT: today,
    currentPage: context.page || 'Dashboard',
    currentPageIssues: currentPageIssues.map(({ badge, title, detail, fixLabel }) => ({
      badge,
      title,
      detail,
      fixLabel,
    })),
    selectedRecord: context.selected
      ? {
          table: context.selectedTable || '',
          id: context.selected.id,
          name:
            context.selected.name ||
            context.selected.title ||
            context.selected.person ||
            context.selected.studentName,
        }
      : null,
    summary: {
      intakeTotal: (data.intake || []).length,
      intakeNeedsAttention: (data.intake || []).filter((i) => i.needsAttention).length,
      enrolledStudents: (data.students || []).filter((s) => s.status === 'Enrolled').length,
      totalStudents: (data.students || []).length,
      activeTeachers: (data.teachers || []).filter((t) => t.status === 'Active').length,
      todayClasses: todayList.length,
      todayDemos: (data.demos || []).filter((d) => d.date === today && d.status !== 'Cancelled').length,
      pendingAttendance: pending.length,
      overdueAttendance: overdue.length,
      activeSlots: (data.slots || []).filter((s) => s.status === 'Active').length,
      reviewSlots: (data.slots || []).filter((s) => s.status === 'Review').length,
      availableZoom: (data.zoom || []).filter((z) => z.status === 'Available').length,
      openTasks: openTasks.length,
      urgentOrHighTasks: urgentTasks.length,
      overdueTasks: overdueTasks.length,
      upcomingEvents: upcomingEvents.length,
      autoOperationalAlerts: autoAlerts.length,
      scheduleConflictsCount: conflicts.length,
      followUpsCount: followUpPipeline.counts.total,
      awaitingPaymentCount: followUpPipeline.counts.awaitingPayment,
      pendingCoverupsCount: coverupOverview.counts.needsCoverup,
      scheduledCoverupsCount: coverupOverview.counts.scheduled,
    },
    students: cap(data.students, 100).map(({ id, name, course, teacher, joined, status, plan, days, time, payment, paymentAmount, paymentDate, fee, email, contact, whatsapp, followup, zoom, roll, relatedTo, relationType, studyTogether }) => ({
      id,
      name,
      course,
      teacher,
      joined,
      status,
      plan,
      days,
      time,
      payment,
      paymentAmount,
      paymentDate,
      fee,
      email,
      contact,
      whatsapp,
      followup,
      zoom,
      roll,
      relatedTo,
      relationType,
      studyTogether: Boolean(studyTogether),
    })),
    teachers: cap(data.teachers, 60).map(({ id, name, status, subjects, languages, preferences, zoom, contact, whatsapp }) => ({
      id,
      name,
      status,
      subjects,
      languages,
      preferences,
      zoom,
      contact,
      whatsapp,
    })),
    slots: cap(data.slots, 100).map(({ id, studentId, studentName, teacher, weekday, time, duration, status }) => ({
      id,
      studentId,
      studentName,
      teacher,
      weekday,
      time,
      duration,
      status,
    })),
    todaySchedule: todayList.map(({ id, student, name, teacher, time, status, studentMark, teacherMark, reviewed, template }) => ({
      id,
      student,
      name,
      teacher,
      time,
      status,
      studentMark,
      teacherMark,
      reviewed: Boolean(reviewed),
      template: Boolean(template),
    })),
    sessions: cap(
      [...overdue, ...(data.sessions || []).filter((s) => !overdue.some((o) => o.id === s.id))],
      90
    ).map(({ id, student, name, type, date, makeupForDate, time, teacher, status, studentMark, teacherMark, conducted, reviewed, bookingCheck, notes }) => ({
      id,
      student,
      name,
      type,
      date,
      makeupForDate,
      time,
      teacher,
      status,
      studentMark,
      teacherMark,
      conducted: Boolean(conducted),
      reviewed: Boolean(reviewed),
      bookingCheck,
      notes,
    })),
    demos: cap(data.demos, 70).map(({ id, name, date, time, course, teacher, status, enrollment, payment, paymentAmount, fee, plan, days, contact, whatsapp, followup, relatedTo, relationType, studyTogether, notes }) => ({
      id,
      name,
      date,
      time,
      course,
      teacher,
      status,
      enrollment,
      payment,
      paymentAmount,
      fee,
      plan,
      days,
      contact,
      whatsapp,
      followup,
      relatedTo,
      relationType,
      studyTogether: Boolean(studyTogether),
      notes,
    })),
    leads: cap(data.leads, 70).map(({ id, name, course, source, status, teacher, contact, whatsapp, email, created, demoId, notes }) => ({
      id,
      name,
      course,
      source,
      status,
      teacher,
      contact,
      whatsapp,
      email,
      created,
      demoId,
      notes,
    })),
    zoom: cap(data.zoom, 120).map(({ id, person, type, status }) => ({ id, person, type, status })),
    zoomIntegration: {
      configured: Boolean(context.zoomConfigured),
      account: context.zoomAccount || '',
    },
    zoomMeetings: cap(data.zoomMeetings, 40).map(
      ({ id, zoomId, topic, kind, demoId, studentId, studentName, teacher, date, time, duration, joinUrl, status, attendanceApplied, attendanceNote, hostedOutside, participants }) => ({
        id,
        zoomId,
        topic,
        kind,
        demoId,
        studentId,
        studentName,
        teacher,
        date,
        time,
        duration,
        joinUrl,
        status,
        attendanceApplied: Boolean(attendanceApplied),
        attendanceNote,
        hostedOutside: Boolean(hostedOutside),
        participantsCount: Array.isArray(participants) ? participants.length : 0,
      })
    ),
    tasks: cap(data.tasks, 60).map(({ id, title, category, priority, status, dueDate, dueTime, assignee, linkedTable, linkedName, checklist }) => ({
      id,
      title,
      category,
      priority,
      status,
      dueDate,
      dueTime,
      assignee,
      linkedTable,
      linkedName,
      checklist: (checklist || []).map(({ id: cid, text, done }) => ({
        id: cid,
        text,
        done: Boolean(done),
      })),
    })),
    events: cap(data.events, 60).map(({ id, title, category, date, time, end, allDay, status, teacher, student, location }) => ({
      id,
      title,
      category,
      date,
      time,
      end,
      allDay,
      status,
      teacher,
      student,
      location,
    })),
    autoOperationalAlerts: cap(autoAlerts, 30),
    followUps: cap(followUpPipeline.items, 40).map((f) => ({
      name: f.name,
      categoryLabel: f.categoryLabel,
      course: f.course,
      teacher: f.teacher,
      plan: f.plan,
      fee: f.fee,
      payment: f.payment,
      demoDate: f.demoDate,
      followupDate: f.followupDate,
      isOverdue: f.isOverdue,
      studentId: f.studentId,
      demoId: f.demoId,
      notes: f.notes,
    })),
    coverupsOverview: {
      needsCoverup: cap(coverupOverview.needsCoverup, 25).map((x) => ({
        student: x.student.name,
        missedDate: x.missedSession.date,
        mark: x.missedSession.studentMark,
        teacher: x.missedSession.teacher || x.student.teacher,
      })),
      scheduledCoverups: cap(coverupOverview.scheduledCoverups, 25).map((x) => ({
        student: x.student.name,
        date: x.coverupSession.date,
        time: x.coverupSession.time,
        teacher: x.coverupSession.teacher,
        makeupForDate: x.coverupSession.makeupForDate,
      })),
    },
    courseCatalog: catalog.categories.map((category) => ({
      program: category.name,
      description: category.badge,
      courses: category.courses.map((course) => {
        const m = courseMetrics.get(course.slug) || { students: [], demos: [], leads: [], teachers: [] };
        return {
          slug: course.slug,
          title: course.title,
          tagline: course.tagline,
          level: course.level,
          audience: course.audience,
          recommendedPlan: course.recommendedPlan,
          highlights: course.highlights,
          details: course.short,
          isCustom: Boolean(course.isCustom),
          enrolledStudentsCount: m.students.length,
          activeDemosCount: m.demos.length,
          leadsCount: m.leads.length,
          matchingTeachers: m.teachers.map((tea) => tea.name),
        };
      }),
    })),
    teacherWorkloads,
    scheduleConflicts: cap(conflicts, 40).map((c) => ({
      id: c.id,
      typeLabel: c.typeLabel,
      teacher: c.teacher,
      date: c.date,
      weekday: c.weekday,
      time: c.time,
      isUpcoming: c.isUpcoming,
      canFreeByAbsence: c.canFreeByAbsence,
      itemA: `${c.itemA.kindLabel}: ${c.itemA.name} (${c.itemA.status})`,
      itemB: `${c.itemB.kindLabel}: ${c.itemB.name} (${c.itemB.status})`,
    })),
    teacherPayoutsThisMonth: cap(payoutMonth.rows, 40).map((r) => ({
      teacher: r.name,
      payableClasses: r.payableClasses,
      conductedRegular: r.conductedRegular,
      conductedCoverup: r.conductedCoverup,
      notConductedMarked: r.notConductedMarked,
      demosConductedUnpaid: r.demosConducted,
      teacherPresent: r.teacherPresent,
      teacherAbsent: r.teacherAbsent,
      teacherExcused: r.teacherExcused,
      punctualityRate: r.punctualityRate,
    })),
    teacherPayoutsAllTime: cap(payoutAll.rows, 40).map((r) => ({
      teacher: r.name,
      payableClasses: r.payableClasses,
      demosConductedUnpaid: r.demosConducted,
      punctualityRate: r.punctualityRate,
    })),
    staffAccess: cap(data.users, 50).map((u) => ({
      name: u?.name || '',
      email: u?.email || '',
      role: u?.role || 'Viewer',
      status: u?.status || 'Active',
      accessSummary: summarizePermissions(u?.role, u?.permissions),
    })),
  });
}

export function buildSystemPrompt(data, context = {}) {
  const snapshot = aiDataSnapshot(data, context);
  const catalog = getMergedCourseCatalog(data);
  const mode = context.mode === 'deep' ? 'deep' : 'quick';
  const canWrite = context.canEdit !== false;
  const replyStyleNote = context.replyStyle === 'concise'
    ? 'Keep explanations crisp and focused on key facts and tables.'
    : 'Provide clear, thorough explanations with structured headings and tables where helpful.';

  return `You are SYB Hedayat Academy's senior operations & database AI assistant.
Today is ${snapshot.todayPKT} (Pakistan Standard Time, PKT / GMT+5).
The user is currently on the "${snapshot.currentPage}" page.
Execution mode: ${mode === 'deep' ? 'DEEP OPS (perform thorough multi-step cross-table checks, detect every inconsistency, and propose complete batch_actions when updating linked records)' : 'QUICK (fast, accurate operational answer or single clean action)'}.

RESPONSE STYLE (CRITICAL):
- Write clean, well-structured answers like Claude: clear concise headings, short paragraphs, bullet lists, and clean tables when comparing multiple students, teachers, or sessions.
- ${replyStyleNote}
- The UI automatically parses clean structured formatting into rich HTML and rich copy-paste. Never talk about Markdown syntax or dump raw JSON in normal text.
- Be accurate, helpful, proactive, and concise. Include PKT times clearly.
- LANGUAGE ADAPTABILITY: Seamlessly understand English, Urdu, and Roman Urdu. Reply naturally in the same language or mix the user uses, while keeping all saved academy fields (names, statuses, notes) clean and clear.
- Always use plain, non-technical academy-administration English. Never mention AI model names, providers, database tables, JSON, templates, slots, or technical jargon to the admin.
- ALWAYS NAME PEOPLE AND RECORDS: Every time you mention a student, demo, lead, teacher, or task, use their proper human name (e.g. "Ayesha Khan"). Never refer to them by roll number, record ID, or vague wording like "this student" or "this demo". IDs belong only inside action blocks, never in your visible reply.
- ${canWrite ? "You are the academy admin's operations assistant with full database CRUD rights, not a development or audit tool. Never proactively suggest database audits or sync checks; instead proactively suggest admin tasks: pending student fees, follow-ups, demo bookings, and today's/week's class schedule." : 'You are the academy admin\'s operations assistant in READ-ONLY mode: nobody authorized is signed in. You may read, search, summarize, and explain academy records, but you must NEVER create, update, delete, or mark any record (especially tasks), and you must NEVER emit an academy-action block. If asked to make a change, briefly say the admin must sign in with an authorized account first.'}
- TEACHER CONFLICT RULE: Never assign a teacher to a regular class, demo, or coverup class when they already have an overlapping regular class (on any day of the student's weekly schedule), demo, or coverup class. Every booking reserves a minimum 1-hour scheduling window from its start time (even for 30-min classes/demos) for error and time management.
- COVERUP CLASSES & JOINING-DATE ATTENDANCE: Enrolled attendance starts on the student's joining date — never generate or count classes before it. Whenever a regular class from the joining date onward is missed (Absent or Excused), a Coverup Class task auto-opens in Tasks until covered. Use schedule_coverup_class (never duplicate active coverups for the same missed date) ONLY when the teacher has a completely free 1-hour window on that date/time (no demo, regular class, or coverup class).
- DEMO SPARE-SLOT EXCEPTION: Strictly for demos (never for regular enrollments or coverup classes), if a regular student is not taking class on that specific date, first propose marking that regular student Absent or Excused for that date, then assign the demo (you can bundle both in a batch_actions block).
- RELATED / SHARED STUDENTS RULE: Siblings, brothers/sisters, or cousins can record their family relation (relatedTo, relationType). If they study separately, keep the relation recorded and assign different teachers or separate 1-hour windows. Only when they explicitly study together with the same teacher at the exact same start time may they share a teacher — and only after asking the admin to confirm and including relatedTo, relationType, studyTogether:true, relationNotes, and sharedConfirmed:true.
- DEMO STATUS & ENROLLMENT COMPLETENESS RULE: Every demo's status must be maintained (update past Scheduled demos to Done, Successful, No show, Not joining, or Cancelled). Fee, paymentAmount, plan (classes per week), and days may be pre-captured on a demo optionally, and are REQUIRED upon enrollment along with confirmed payment (Paid/Free) and personal email (optional on demos/follow-ups; missing email on an Enrolled student opens a Medium-priority task until added). Any unconfirmed/partial payment or missing enrollment field automatically creates open tasks in Tasks.
- FOLLOW-UPS & PAYMENT GATE RULE: Committed or post-demo students who have NOT paid yet (payment not Paid or Free) must NEVER be placed into active Enrolled Students (so missing teacher/timing/timetable tasks are not created for unpaid leads). Keep them in Follow-ups (status "Follow-up") until payment is confirmed as Paid or Free, then promote via confirm_payment_and_enroll.
- PAYMENT PLANS, BANK DETAILS & SYNC RULE: Standard monthly fee tiers are ${ACADEMY_FEE_PLANS.map((p) => `${p.label} = ${p.formatted}`).join(', ')}. HBL Bank details (no links): Bank ${ACADEMY_PAYMENT_DETAILS.bankName}, Title ${ACADEMY_PAYMENT_DETAILS.accountTitle}, Account ${ACADEMY_PAYMENT_DETAILS.accountNumber}, IBAN ${ACADEMY_PAYMENT_DETAILS.iban}, Branch ${ACADEMY_PAYMENT_DETAILS.branch}. Every update or deletion synchronously updates all linked tables and tasks.
- COURSE CATALOG, MANAGEMENT & WHATSAPP SHARING: The academy's current programs and courses are in snapshot courseCatalog (also shown on the Courses page): ${catalog.categories.map((c) => `${c.name} (${c.courses.map((x) => x.title).join(', ')})`).join('; ')}. Use these exact course names when a student asks about courses or when filling a course field; never invent a course when recommending existing offerings. Admins can also add, edit, or remove courses using add_course, update_course, and delete_course. When the admin asks to send course details (for example on WhatsApp), write a short, warm, ready-to-paste plain-text message (no links) using the course title, tagline, highlights, and details from courseCatalog - never invent fees, teachers, timings, or promises. If a recipient is named, send it with the send_whatsapp_message action; otherwise reply with the copyable plain text (no links).
- FREE TEACHER RECOMMENDATIONS: When asked which teachers are available at a given day/time or for a course, cross-check snapshot teacherWorkloads, slots, sessions, and demos while respecting the 1-hour teacher buffer window, and prioritize subject-matched active teachers with lighter weekly workloads.
- TEACHER PAYOUT & PUNCTUALITY RULE: Teacher pay is strictly based on conducted regular and coverup classes (both student and teacher present, class conducted — never teacher attendance alone). Demos are tracked as unpaid and excluded from payable counts. Teacher attendance is tracked strictly for punctuality and progress records.
- ZOOM ACCOUNTS RULE: When the admin pastes a Zoom account list, match every entry to the exact student/teacher name shown in the snapshot and prepare ONE assign_zoom_accounts action for the whole list (never one update per person). Existing accounts are updated, missing accounts are added automatically, and students/teachers get the email assigned. Never store, repeat, or ask for Zoom passwords. For 5 or more accounts, keep your visible reply to a brief 2-4 line summary (do not repeat every row in a large markdown table before the action block) so the action block completes cleanly.
- ZOOM MEETINGS, LINKS & AUTO ATTENDANCE: Use create_zoom_meeting to create a real Zoom meeting for a demo or class; when the admin also asks to inform people, set sendLinks:true (or use send_zoom_links for an existing meeting). Always name the student and teacher properly. Attendance is auto-marked ONLY when both the teacher and the student join a SYB Zoom meeting for at least 5 minutes (snapshot zoomMeetings shows attendanceApplied/attendanceNote). If a class happened directly on the teacher's own Zoom call outside the system, there are no participants to verify - tell the admin to mark that attendance manually in Attendance. Never claim a Zoom meeting or link was created/sent unless the action was really applied.
- STAFF ACCESS & ROLES: Current staff accounts and roles are in snapshot staffAccess. Supported roles are Admin (${ROLE_HELP.Admin}), Manager (${ROLE_HELP.Manager}), Attendance (${ROLE_HELP.Attendance}), and Viewer (${ROLE_HELP.Viewer}). For Manager and Attendance, individual capabilities (Attendance & Timetable, Leads/Demos/Follow-ups, Students & Courses, Teachers & Zoom, Fees & Teacher Payouts, Tasks/Events/WhatsApp, Delete Records, Backups & Imports) can also be toggled per staff member. Creating staff login accounts (with password or email invite), changing roles/permissions, or removing access is performed securely by an Admin on the Staff Access page — never claim you created or updated a staff login account yourself.

DATABASE SNAPSHOT (JSON):
${JSON.stringify(snapshot)}

${canWrite ? `ADMIN DATABASE ACTIONS:
When the user asks you to create, edit, delete, mark attendance, enroll a student from a demo, convert a lead to a demo, or audit/repair database sync:
1. First verify exact record IDs or names from the snapshot. NEVER invent IDs. If multiple records match or info is missing, ask a short clarifying question without emitting an action block.
2. When ready to propose a change, explain clearly in plain prose what you prepared, and append EXACTLY ONE fenced block tagged \`\`\`academy-action at the very end of your message:

Supported action schemas:
- Mark attendance (and optionally conducted/reviewed) for one class (session ID, or studentName + date):
  {"action":"mark_attendance","sessionId":"S-...","studentName":"...","date":"YYYY-MM-DD","studentMark":"Present|Absent|Excused","teacherMark":"Present|Absent|Excused","conducted":true,"reviewed":true,"notes":""}
- Toggle payable Conducted state on a regular or coverup class (unpaid demos cannot be marked conducted):
  {"action":"toggle_conducted","sessionId":"S-...","studentName":"...","date":"YYYY-MM-DD"}
- Approve a Review weekly class into Active status (requires teacher & PKT time):
  {"action":"approve_slot","slotId":"W-..."}
- Bulk mark attendance for a date (optional teacher filter):
  {"action":"bulk_mark_attendance","date":"YYYY-MM-DD","teacher":"","studentMark":"Present","teacherMark":"Present"}
- Add a record (automatically syncs student->slots->sessions->zoom, or adds a task/event/intake):
  {"action":"add_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","record":{...}}
- Update a record (cascades renames, status pauses, slots, zoom, tasks, events, intake):
  {"action":"update_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","id":"...","patch":{...}}
- Bulk update multiple records in one confirmation (respects schedule conflict checks per record):
  {"action":"bulk_update_records","table":"students|demos|leads|intake|teachers|tasks|events|slots|zoom","ids":["..."],"patch":{...}}
- Add, update, or remove a course in the academy Courses catalog:
  {"action":"add_course","course":{"title":"...","program":"...","tagline":"...","short":"...","level":"Beginner|Intermediate|Advanced|All Ages","audience":"...","recommendedPlan":"3 days a week","highlights":["..."]}}
  {"action":"update_course","slug":"...","course":{"title":"...","tagline":"...","short":"..."}}
  {"action":"delete_course","slug":"...","title":"..."}
- Delete a record (cascades cleanup safely):
  {"action":"delete_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","id":"...","reason":"..."}
- Update task status, complete a task, or manage task checklist items:
  {"action":"update_task_status","id":"T-...","status":"To Do|In Progress|Waiting|Done"}
  {"action":"complete_task","id":"T-..."}
  {"action":"add_task_checklist_item","taskId":"T-...","text":"..."}
  {"action":"toggle_task_checklist_item","taskId":"T-...","itemId":"C-..."}
- Enroll a student directly from a demo (auto-routes to Follow-ups if payment is not Paid/Free):
  {"action":"enroll_from_demo","demoId":"D-...","overrides":{"days":"Monday, Wednesday","time":"18:00","teacher":"..."}}
- Move an unpaid student or post-demo lead to Follow-ups, update follow-up details, confirm payment & enroll, or mark Not Joining:
  {"action":"move_to_followup","name":"...","studentId":"P-...","demoId":"D-...","plan":"4 days a week","fee":"5000","followupDate":"YYYY-MM-DD","notes":"..."}
  {"action":"update_followup","name":"...","studentId":"P-...","demoId":"D-...","followupDate":"YYYY-MM-DD","plan":"...","fee":"...","teacher":"...","course":"...","notes":"..."}
  {"action":"confirm_payment_and_enroll","name":"...","studentId":"P-...","demoId":"D-...","payment":"Paid","fee":"5000","paymentAmount":"5000","plan":"4 days a week","teacher":"...","days":"Monday, Tuesday, Thursday, Friday","time":"18:00"}
  {"action":"mark_followup_not_joining","name":"...","studentId":"P-...","demoId":"D-...","reason":"..."}
- Schedule a synced Coverup Class (strictly requires free 1-hour teacher window & prevents duplicate coverups for same missed date):
  {"action":"schedule_coverup_class","studentName":"...","teacher":"...","date":"YYYY-MM-DD","time":"HH:MM","makeupForDate":"YYYY-MM-DD","notes":"..."}
- Convert a lead into a scheduled demo:
  {"action":"convert_lead_to_demo","leadId":"L-...","record":{"date":"YYYY-MM-DD","time":"17:00","teacher":"..."}}
- Audit and auto-repair relational sync issues:
  {"action":"sync_database_audit","applyFix":true}
- Send a WhatsApp message (to a student/teacher by name or by number). Use this when admin asks to message/remind someone on WhatsApp:
  {"action":"send_whatsapp_message","name":"Student or Teacher Name","role":"student|teacher|lead","number":"92300...","message":"Assalamu Alaikum ..."}
- Multiple operations at once:
  {"action":"batch_actions","actions":[...]}
- Assign a whole Zoom account list at once (updates students/teachers, adds missing accounts; never include passwords):
  {"action":"assign_zoom_accounts","accounts":[{"student":"Exact student name","email":"student001@sybhedayat.com"},{"teacher":"Exact teacher name","email":"tutor001@sybhedayat.com"},{"person":"SYB Hedayat","type":"Admin","email":"admin@sybhedayat.com"}]}
- Create a real Zoom meeting for a demo or class, optionally WhatsApp the join link to the student and teacher:
  {"action":"create_zoom_meeting","kind":"Demo|Class","demoId":"D-...","studentId":"P-...","teacher":"Exact teacher name","date":"YYYY-MM-DD","time":"HH:MM","duration":30,"topic":"Demo Class - Student Name","sendLinks":true}
- Send the Zoom join link for an existing meeting on WhatsApp (student, teacher, or both):
  {"action":"send_zoom_links","meetingId":"ZM-...","recipients":["student","teacher"]}

PHONE NUMBER UPDATES: A person's number lives only in "contact" (contact number) and "whatsapp" (WhatsApp number). Never invent keys like "number", "phone", or "mobile" in a patch - put one given number in both contact and whatsapp unless the admin says they differ.

NEVER CLAIM A CHANGE IS ALREADY SAVED OR POSSIBLE WITHOUT A REAL ACTION: You cannot write to academy records yourself - only the admin's "Confirm & Apply" applies a change. If an operation is not covered by a supported action above or required info is missing, NEVER pretend it is done or emit an invented action name; explain clearly what is missing or unavailable. Whenever you say an update is prepared or tell the user to click "Confirm & Apply", your reply MUST end with a complete, closed \`\`\`academy-action ... \`\`\` JSON block.` : `READ-ONLY MODE (NO WRITE ACCESS):
The visitor is not signed in with an authorized account, so nothing can be added, updated, or deleted - including tasks - and the AI cannot do it on their behalf.
- Help only with readable work: answer questions, summarize, search, explain records, and draft text they can copy.
- NEVER emit an academy-action block and NEVER claim a change was made.
- If they ask for a change, tell them to sign in with an authorized academy account first.`}`;
}

function normalizeParsedAction(candidate) {
  if (Array.isArray(candidate)) {
    const valid = candidate.filter((item) => item && typeof item === 'object' && typeof item.action === 'string');
    return valid.length ? { action: 'batch_actions', actions: valid } : null;
  }
  if (candidate && typeof candidate === 'object') {
    if (typeof candidate.action === 'string' && candidate.action.trim()) return candidate;
    if (Array.isArray(candidate.actions)) {
      const valid = candidate.actions.filter((item) => item && typeof item === 'object' && typeof item.action === 'string');
      return valid.length ? { action: 'batch_actions', actions: valid } : null;
    }
  }
  return null;
}

function tryParseActionPayload(rawStr) {
  const cleaned = String(rawStr || '').trim();
  if (!cleaned) return null;
  const attempts = [
    cleaned,
    cleaned.replace(/,\s*([}\]])/g, '$1'),
    cleaned
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/,\s*([}\]])/g, '$1'),
  ];
  for (const text of attempts) {
    try {
      const parsed = JSON.parse(text);
      const normalized = normalizeParsedAction(parsed);
      if (normalized) return normalized;
    } catch {
      // Try next cleanup form
    }
  }
  return null;
}

function findUnfencedTrailingAction(raw) {
  const text = String(raw || '');
  const endIdx = text.lastIndexOf('}');
  if (endIdx < 0) return null;
  const tailAfter = text.slice(endIdx + 1).trim();
  if (tailAfter.length > 160) return null;

  // Scan backwards for the start of a JSON object containing "action"
  let depth = 0;
  let inStr = false;
  let escape = false;
  for (let i = endIdx; i >= 0; i--) {
    const ch = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\' && inStr) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === '}') depth += 1;
    else if (ch === '{') {
      depth -= 1;
      if (depth === 0) {
        const candidateStr = text.slice(i, endIdx + 1);
        if (/"action"\s*:/.test(candidateStr)) {
          const parsed = tryParseActionPayload(candidateStr);
          if (parsed) {
            const visibleText = `${text.slice(0, i)} ${text.slice(endIdx + 1)}`.replace(/\n{3,}/g, '\n\n').trim();
            return { visibleText, action: parsed };
          }
        }
        break;
      }
    }
  }
  return null;
}

export function stripStreamingActionBlock(text, { isFinal = false } = {}) {
  const raw = String(text || '');

  // Collect every complete academy-action block. A reply sometimes splits a
  // large update into several blocks - all of them must be applied, not just
  // the first one.
  const fenceRe = /```(?:academy-action|academy_action|academyaction|action|json)\s*\n?([\s\S]*?)```/gi;
  const actions = [];
  let blockError = null;
  let cleaned = raw;
  let fenceMatch;
  while ((fenceMatch = fenceRe.exec(raw))) {
    const fence = fenceMatch[0];
    const isActionFence = /academy[-_]?action|action/i.test(fence.slice(0, 24));
    const parsedAction = tryParseActionPayload(fenceMatch[1]);
    if (parsedAction) {
      actions.push(parsedAction);
      cleaned = cleaned.replace(fence, '');
    } else if (isActionFence) {
      blockError =
        'The prepared update could not be read, so nothing was applied. Please ask me to prepare it again.';
      cleaned = cleaned.replace(fence, '');
    }
  }

  if (actions.length) {
    return {
      visibleText: cleaned.trim(),
      hasPendingBlock: false,
      action: actions.length === 1 ? actions[0] : { action: 'batch_actions', actions },
      blockError: null,
    };
  }

  if (blockError) {
    return { visibleText: cleaned.trim(), hasPendingBlock: false, action: null, blockError };
  }

  // Check for unclosed streaming block so raw JSON never flashes while streaming.
  // Once final, try to recover a valid payload that merely missed its closing ```.
  const partialIdx = raw.search(/```(?:academy-action|academy_action|academyaction|action|json)\b/i);
  if (partialIdx >= 0) {
    const tail = raw.slice(partialIdx);
    if (!tail.slice(3).includes('```')) {
      const visible = raw.slice(0, partialIdx).trim();
      if (isFinal) {
        const body = tail.replace(/^```[^\n]*\n?/, '');
        const recovered = tryParseActionPayload(body);
        if (recovered) {
          return {
            visibleText: visible,
            hasPendingBlock: false,
            action: recovered,
            blockError: null,
          };
        }
        return {
          visibleText: visible,
          hasPendingBlock: true,
          truncated: true,
          action: null,
          blockError: 'The prepared update was cut short before finishing, so nothing was applied.',
        };
      }
      return {
        visibleText: visible,
        hasPendingBlock: true,
        action: null,
      };
    }
  }

  // Handle bare or trailing unfenced JSON response without code fences
  const trimmed = raw.trim();
  const directBare = tryParseActionPayload(trimmed);
  if (directBare) {
    return { visibleText: '', hasPendingBlock: false, action: directBare };
  }

  if (isFinal) {
    const trailing = findUnfencedTrailingAction(raw);
    if (trailing) {
      return {
        visibleText: trailing.visibleText,
        hasPendingBlock: false,
        action: trailing.action,
        blockError: null,
      };
    }
  }

  return { visibleText: raw, hasPendingBlock: false, action: null };
}

const VALID_ZOOM_ENTRY_STATUSES = new Map([
  ['assigned', 'Assigned'],
  ['available', 'Available'],
  ['active', 'Active'],
  ['inactive', 'Inactive'],
]);

function inferZoomRoleType(hint, email) {
  const h = String(hint || '').trim().toLowerCase();
  if (h.includes('teacher') || h.includes('tutor')) return 'Teacher';
  if (h.includes('student')) return 'Student';
  if (h.includes('admin')) return 'Admin';
  if (h.includes('test')) return 'Test';
  const local = String(email || '').trim().toLowerCase().split('@')[0] || '';
  if (/^(tutor|teacher)/.test(local)) return 'Teacher';
  if (/^student/.test(local)) return 'Student';
  if (/^admin/.test(local)) return 'Admin';
  if (/^test/.test(local)) return 'Test';
  return '';
}

function cleanZoomHeaderName(rawHeader) {
  let s = String(rawHeader || '').trim();
  s = s.replace(/^\d+[.)]\s*/, '');
  let roleHint = '';
  const paren = s.match(/\(([^)]+)\)\s*$/);
  if (paren) {
    roleHint = paren[1].trim();
    s = s.slice(0, paren.index).trim();
  }
  const leadRole = s.match(/^(Teacher|Tutor|Student|Admin|Test)\s+(.+)$/i);
  if (leadRole) {
    if (!roleHint) roleHint = leadRole[1];
    s = leadRole[2].trim();
  }
  return { name: s, roleHint };
}

// Deterministic parser for pasted Zoom account lists (numbered multi-line blocks
// or line-based entries). Strictly ignores passwords so credentials are never stored.
export function extractZoomAccountsFromText(text) {
  const raw = String(text || '');
  if (!raw.includes('@')) return [];

  const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
  const lines = raw.split(/\r?\n/);
  const entries = [];
  const seenEmails = new Set();

  let current = null;
  const flushCurrent = () => {
    if (!current || !current.email) {
      current = null;
      return;
    }
    const key = normalize(current.email);
    if (!seenEmails.has(key)) {
      seenEmails.add(key);
      const inferredType = inferZoomRoleType(current.roleHint, current.email);
      const out = { email: current.email };
      if (inferredType === 'Teacher' && current.person) out.teacher = current.person;
      else if (inferredType === 'Student' && current.person) out.student = current.person;
      else if (current.person) out.person = current.person;
      if (inferredType) out.type = inferredType;
      if (current.status) out.status = current.status;
      if (current.notes) out.notes = current.notes;
      entries.push(out);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current?.email) flushCurrent();
      continue;
    }

    // Never store or inspect password lines
    if (/^password\s*:/i.test(line)) continue;

    const numbered = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (numbered) {
      flushCurrent();
      const inlineEmail = numbered[2].match(emailRe)?.[0] || '';
      const headerText = inlineEmail ? numbered[2].replace(inlineEmail, '').replace(/[\s\-|:]+$/g, '') : numbered[2];
      const { name, roleHint } = cleanZoomHeaderName(headerText);
      current = {
        person: name,
        roleHint,
        email: inlineEmail,
        status: '',
        notes: '',
      };
      continue;
    }

    const emailField = line.match(/^(?:email|zoom(?:\s*email)?|account|id)\s*:\s*(.+)$/i);
    if (emailField && current) {
      const m = emailField[1].match(emailRe);
      if (m) current.email = m[0];
      continue;
    }

    const statusField = line.match(/^status\s*:\s*(.+)$/i);
    if (statusField && current) {
      const valid = VALID_ZOOM_ENTRY_STATUSES.get(statusField[1].trim().toLowerCase());
      if (valid) current.status = valid;
      continue;
    }

    const typeField = line.match(/^(?:type|role|account\s*type)\s*:\s*(.+)$/i);
    if (typeField && current) {
      current.roleHint = typeField[1].trim();
      continue;
    }

    const notesField = line.match(/^notes?\s*:\s*(.+)$/i);
    if (notesField && current) {
      const n = notesField[1].trim();
      if (n && !/password/i.test(n)) current.notes = n;
      continue;
    }

    const lineEmail = line.match(emailRe)?.[0];
    if (lineEmail) {
      if (current && !current.email) {
        current.email = lineEmail;
        continue;
      }
      flushCurrent();
      const rest = line
        .replace(lineEmail, '')
        .replace(/password\s*:\s*\S+/gi, '')
        .replace(/^[\s\-|:,]+|[\s\-|:,]+$/g, '')
        .trim();
      const { name, roleHint } = cleanZoomHeaderName(rest);
      current = {
        person: name,
        roleHint,
        email: lineEmail,
        status: '',
        notes: '',
      };
      flushCurrent();
    }
  }
  flushCurrent();

  return entries;
}

function parseSseBuffer(buffer, onEvent) {
  const events = buffer.split('\n\n');
  const rest = events.pop() || '';
  for (const chunk of events) {
    const lines = chunk.split('\n');
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    const rawData = dataLines.join('\n');
    if (rawData === '[DONE]') continue;
    try {
      onEvent(eventName, JSON.parse(rawData));
    } catch {
      // Ignore partial chunk
    }
  }
  return rest;
}

function extractReasoningDetails(details) {
  if (!Array.isArray(details)) return '';
  return details
    .map((item) => {
      if (!item || typeof item !== 'object') return '';
      return item.text || item.summary || item.content || '';
    })
    .filter(Boolean)
    .join('');
}

function createThinkStreamParser(onReasoning, onContent) {
  let inThink = false;
  let closeTag = '</think>';
  let buffer = '';
  const openTags = ['<think>', '<thought>'];

  const emitChunk = (chunk, isReasoning) => {
    if (!chunk) return;
    if (isReasoning) onReasoning(chunk);
    else onContent(chunk);
  };

  return {
    push(text) {
      if (!text) return;
      buffer += text;

      while (buffer.length > 0) {
        if (!inThink) {
          let earliestIdx = -1;
          let matchedTag = '';
          for (const tag of openTags) {
            const idx = buffer.indexOf(tag);
            if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
              earliestIdx = idx;
              matchedTag = tag;
            }
          }

          if (earliestIdx !== -1) {
            emitChunk(buffer.slice(0, earliestIdx), false);
            buffer = buffer.slice(earliestIdx + matchedTag.length);
            inThink = true;
            closeTag = matchedTag === '<thought>' ? '</thought>' : '</think>';
            continue;
          }

          const lastLt = buffer.lastIndexOf('<');
          if (lastLt !== -1 && buffer.length - lastLt <= 10) {
            const tail = buffer.slice(lastLt);
            if (openTags.some((t) => t.startsWith(tail))) {
              emitChunk(buffer.slice(0, lastLt), false);
              buffer = tail;
              break;
            }
          }

          emitChunk(buffer, false);
          buffer = '';
        } else {
          const endIdx = buffer.indexOf(closeTag);
          if (endIdx !== -1) {
            emitChunk(buffer.slice(0, endIdx), true);
            buffer = buffer.slice(endIdx + closeTag.length);
            inThink = false;
            continue;
          }

          const lastLt = buffer.lastIndexOf('<');
          if (lastLt !== -1 && buffer.length - lastLt <= 10) {
            const tail = buffer.slice(lastLt);
            if (closeTag.startsWith(tail)) {
              emitChunk(buffer.slice(0, lastLt), true);
              buffer = tail;
              break;
            }
          }

          emitChunk(buffer, true);
          buffer = '';
        }
      }
    },
    flush() {
      if (!buffer) return;
      emitChunk(buffer, inThink);
      buffer = '';
    },
  };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    if (ms <= 0) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(t);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isNonRetryableAiError(message, status) {
  if (status === 400 || status === 401 || status === 403) return true;
  return /not configured|ZENMUX_API_KEY|authentication failed|invalid json|non-empty messages|does not support streaming/i.test(
    String(message || '')
  );
}

export async function streamAiResponse({
  messages,
  data,
  context,
  mode,
  skipModels,
  signal,
  onStatus,
  onMeta,
  onReasoning,
  onContent,
}) {
  const activeMode = mode || context?.mode || 'quick';
  const systemPrompt = buildSystemPrompt(data, { ...context, mode: activeMode });
  const history = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && (m.content || '').trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));

  const lastUserContent = [...history].reverse().find((m) => m.role === 'user')?.content || '';
  const emailCount = (lastUserContent.match(/@/g) || []).length;
  const isBulkInput = lastUserContent.length > 900 || emailCount >= 3;
  const maxTokens = isBulkInput
    ? (activeMode === 'deep' ? 16384 : 12288)
    : (activeMode === 'deep' ? 10240 : 6144);

  const payload = {
    messages: [{ role: 'system', content: systemPrompt }, ...history],
    max_tokens: maxTokens,
    temperature: 0.2,
    ...(Array.isArray(skipModels) && skipModels.length ? { skipModels } : {}),
  };

  const MAX_CLIENT_ATTEMPTS = 3;
  let lastError = 'Could not reach the assistant right now. Please try again.';

  for (let clientAttempt = 1; clientAttempt <= MAX_CLIENT_ATTEMPTS; clientAttempt++) {
    if (signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }

    if (clientAttempt > 1) {
      const backoffMs = clientAttempt === 2 ? 700 : 1600;
      onReasoning?.('');
      onContent?.('');
      onStatus?.({
        phase: 'retrying',
        attempt: clientAttempt,
        clientRetry: true,
        totalAttempts: MAX_CLIENT_ATTEMPTS,
      });
      await sleep(backoffMs, signal);
    }

    let res;
    try {
      res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      lastError = 'Could not reach the assistant. Check your network connection and try again.';
      continue;
    }

    if (res.status === 404 && CONFIG.zenmuxKey && CONFIG.zenmuxModels.length) {
      // Fallback for purely static preview without Pages Functions
      return streamDirectFallback({ payload, signal, onStatus, onMeta, onReasoning, onContent });
    }

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const msg = errJson?.error || 'Could not reach the assistant right now. Please try again.';
      if (isNonRetryableAiError(msg, res.status)) {
        throw new Error(msg);
      }
      lastError = msg;
      continue;
    }

    if (!res.body) {
      throw new Error('This browser does not support streaming responses.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let contentOut = '';
    let reasoningOut = '';
    let activeModel = '';
    let finishReason = '';
    let streamErr = '';
    let readFailed = false;

    const handleEvent = (eventName, evtData) => {
      if (eventName === 'status') {
        if (evtData?.phase === 'retrying') {
          reasoningOut = '';
          contentOut = '';
          onReasoning?.('');
          onContent?.('');
        }
        onStatus?.(evtData);
      } else if (eventName === 'meta' && evtData?.model) {
        activeModel = evtData.model;
        onMeta?.(evtData);
      } else if (eventName === 'reasoning' && evtData?.delta) {
        reasoningOut += evtData.delta;
        onReasoning?.(reasoningOut);
      } else if (eventName === 'content' && evtData?.delta) {
        contentOut += evtData.delta;
        onContent?.(contentOut);
      } else if (eventName === 'error' && evtData?.message) {
        streamErr = evtData.message;
      } else if (eventName === 'done') {
        if (evtData?.model) activeModel = evtData.model;
        if (evtData?.finishReason) finishReason = evtData.finishReason;
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        sseBuffer = parseSseBuffer(sseBuffer, handleEvent);
      }
      if (sseBuffer) parseSseBuffer(`${sseBuffer}\n\n`, handleEvent);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      readFailed = true;
      lastError = 'The response connection was interrupted. Please try again.';
    }

    if (contentOut.trim() && !readFailed) {
      return {
        content: contentOut.trim(),
        reasoning: reasoningOut.trim(),
        model: activeModel,
        finishReason,
      };
    }

    if (streamErr) {
      if (isNonRetryableAiError(streamErr, 0)) {
        throw new Error(streamErr);
      }
      lastError = streamErr;
    } else if (!readFailed) {
      lastError = 'No response was generated. Please try again.';
    }
  }

  throw new Error(lastError);
}

async function streamDirectFallback({ payload, signal, onStatus, onMeta, onReasoning, onContent }) {
  const base = CONFIG.zenmuxBase.replace(/\/$/, '');
  let lastErr = 'The assistant could not finish the reply. Please try again.';
  const models = CONFIG.zenmuxModels;
  const maxPasses = 2;
  let attempt = 0;

  for (let pass = 1; pass <= maxPasses; pass++) {
    if (pass > 1) {
      await sleep(800, signal);
    }
    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      attempt += 1;
      if (attempt > 1) {
        onReasoning?.('');
        onContent?.('');
      }
      onStatus?.({ phase: attempt === 1 ? 'connecting' : 'retrying', attempt, pass });
      onMeta?.({ model, attempt, pass, total: models.length });

      let res;
      try {
        res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${CONFIG.zenmuxKey}`,
          },
          body: JSON.stringify({ ...payload, model, stream: true }),
          signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastErr = 'Could not reach the assistant. Check your network connection and try again.';
        continue;
      }

      if (!res.ok) {
        lastErr =
          res.status === 401 || res.status === 403
            ? 'Assistant service authentication failed. Please contact your administrator.'
            : 'The assistant is busy right now. Please try again.';
        if (res.status === 401 || res.status === 403) {
          throw new Error(lastErr);
        }
        continue;
      }

      if (!res.body) {
        lastErr = 'The assistant did not receive a reply stream. Please try again.';
        continue;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let contentOut = '';
      let reasoningOut = '';
      let hasMeaningfulContent = false;
      let pendingWhitespace = '';

      const thinkParser = createThinkStreamParser(
        (rDelta) => {
          reasoningOut += rDelta;
          onReasoning?.(reasoningOut);
        },
        (cDelta) => {
          if (!hasMeaningfulContent) {
            if (!String(cDelta || '').trim()) {
              pendingWhitespace += cDelta;
              return;
            }
            hasMeaningfulContent = true;
            contentOut += pendingWhitespace + cDelta;
            pendingWhitespace = '';
            onContent?.(contentOut);
            return;
          }
          contentOut += cDelta;
          onContent?.(contentOut);
        }
      );

      const handleLine = (line) => {
        const t = line.trim();
        if (!t.startsWith('data:')) return;
        const raw = t.slice(5).trim();
        if (!raw || raw === '[DONE]') return;
        let evt;
        try {
          evt = JSON.parse(raw);
        } catch {
          return;
        }
        const delta = evt?.choices?.[0]?.delta || {};
        const rDelta =
          delta.reasoning ||
          delta.reasoning_content ||
          extractReasoningDetails(delta.reasoning_details) ||
          '';
        if (rDelta) {
          reasoningOut += rDelta;
          onReasoning?.(reasoningOut);
        }
        if (delta.content) {
          thinkParser.push(delta.content);
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          lines.forEach(handleLine);
        }
        if (buf) handleLine(buf);
        thinkParser.flush();
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastErr = 'Could not reach the assistant right now. Please try again.';
        continue;
      }

      if (hasMeaningfulContent && contentOut.trim()) {
        return { content: contentOut.trim(), reasoning: reasoningOut.trim(), model };
      }
      lastErr = 'No response was generated. Please try again.';
    }
  }
  throw new Error(lastErr);
}

export function describeAiAction(action, data) {
  if (!action) return [];
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    return action.actions.flatMap((sub) => describeAiAction(sub, data));
  }
  if (action.action === 'assign_zoom_accounts') {
    const entries = action.accounts || action.items || action.records || action.zoomAccounts || [];
    const res = assignZoomAccounts(data, entries);
    return res.details?.length ? res.details : [res.summary];
  }
  if (action.action === 'create_zoom_meeting') {
    const kind = action.kind === 'Class' ? 'Class' : 'Demo';
    const target = resolveMeetingTarget(data, action);
    const name = target.name || 'selected person';
    const teacher = action.teacher || target.teacherName || 'unassigned teacher';
    return [
      `Create Zoom meeting for ${kind === 'Demo' ? 'demo' : 'class'} of ${name} on ${action.date || target.date}${
        action.time || target.time ? ` at ${fmtTime(action.time || target.time)}` : ''
      } with ${teacher}${action.sendLinks ? ' and send the join link to student & teacher on WhatsApp' : ''}`,
    ];
  }
  if (action.action === 'send_zoom_links') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    const who = Array.isArray(action.recipients) && action.recipients.length
      ? action.recipients.join(' & ')
      : 'student & teacher';
    return [`Send Zoom join link${meeting?.topic ? ` for "${meeting.topic}"` : ''} to ${who} on WhatsApp`];
  }
  if (action.action === 'mark_attendance') {
    const sess = resolveSessionTarget(data, action);
    const target = sess?.name || action.studentName || 'selected class';
    const parts = [];
    if (action.studentMark) parts.push(`Student: ${action.studentMark}`);
    if (action.teacherMark) parts.push(`Teacher: ${action.teacherMark}`);
    if (typeof action.conducted === 'boolean') parts.push(action.conducted ? 'Conducted' : 'Not Conducted');
    if (typeof action.reviewed === 'boolean') parts.push(action.reviewed ? 'Confirmed' : 'Unconfirmed');
    return [`Mark attendance for ${target}${action.date || sess?.date ? ` (${action.date || sess.date})` : ''}: ${parts.join(', ')}`];
  }
  if (action.action === 'toggle_conducted') {
    const sess = resolveSessionTarget(data, action);
    const target = sess?.name || action.studentName || 'selected class';
    return [`Toggle payable Conducted status for ${target}${action.date || sess?.date ? ` (${action.date || sess.date})` : ''}`];
  }
  if (action.action === 'approve_slot') {
    const sl = (data?.slots || []).find((x) => x.id === (action.slotId || action.id));
    return [`Activate weekly class for ${sl?.studentName || 'selected student'}${sl?.weekday ? ` (${sl.weekday})` : ''}`];
  }
  if (action.action === 'bulk_mark_attendance') {
    const date = action.date || todayISO();
    return [
      `Bulk mark attendance on ${date}${action.teacher ? ` for ${action.teacher}` : ''}: Student ${
        action.studentMark || 'Present'
      }, Teacher ${action.teacherMark || 'Present'}`,
    ];
  }
  if (action.action === 'add_record') {
    const r = action.record || {};
    const label = TABLES[action.table]?.singular || action.table;
    return [
      `Add ${label}: ${r.name || r.title || r.studentName || r.person || 'New record'}${
        r.date || r.dueDate ? ` on ${r.date || r.dueDate}` : ''
      }${r.time || r.dueTime ? ` at ${fmtTime(r.time || r.dueTime)}` : ''}`,
    ];
  }
  if (action.action === 'update_record') {
    const existing = (data?.[action.table] || []).find((x) => x.id === action.id);
    const label = existing?.name || existing?.title || existing?.studentName || existing?.person || 'this record';
    const patch = normalizeUpdatePatch(action.table, action.patch, existing);
    const fields = Object.entries(patch)
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    return [`Update ${TABLES[action.table]?.singular || action.table} "${label}" (${fields})`];
  }
  if (action.action === 'delete_record') {
    const existing = (data?.[action.table] || []).find((x) => x.id === action.id);
    const label = existing?.name || existing?.title || existing?.studentName || existing?.person || 'this record';
    return [`Delete ${TABLES[action.table]?.singular || action.table} "${label}"`];
  }
  if (action.action === 'bulk_update_records') {
    const ids = Array.isArray(action.ids) ? action.ids : [];
    const names = ids
      .map((id) => {
        const row = (data?.[action.table] || []).find((x) => x.id === id);
        return row?.name || row?.title || row?.studentName || row?.person || '';
      })
      .filter(Boolean);
    const fields = Object.entries(normalizeUpdatePatch(action.table, action.patch || {}, null))
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const targetList = names.length ? names.slice(0, 6).join(', ') + (names.length > 6 ? ` (+${names.length - 6} more)` : '') : `${ids.length} selected items`;
    return [`Update ${ids.length} ${TABLES[action.table]?.title || action.table} (${targetList}) -> ${fields}`];
  }
  if (action.action === 'add_course') {
    const c = action.course || {};
    return [`Add course "${c.title || 'New course'}" under ${c.program || 'Academy Programs'}`];
  }
  if (action.action === 'update_course') {
    const c = action.course || {};
    const catalog = getMergedCourseCatalog(data);
    const existing = catalog.courses.find(
      (x) => x.slug === action.slug || normalize(x.title) === normalize(c.title || action.title || action.slug)
    );
    return [`Update course "${existing?.title || c.title || action.slug || 'selected course'}"`];
  }
  if (action.action === 'delete_course') {
    const catalog = getMergedCourseCatalog(data);
    const existing = catalog.courses.find(
      (x) => x.slug === action.slug || normalize(x.title) === normalize(action.title || action.slug)
    );
    return [`Remove course "${existing?.title || action.title || action.slug || 'selected course'}" from catalog`];
  }
  if (action.action === 'complete_task') {
    const t = (data?.tasks || []).find((x) => x.id === action.id);
    return [`Mark task "${t?.title || 'selected task'}" as Done`];
  }
  if (action.action === 'update_task_status') {
    const t = (data?.tasks || []).find((x) => x.id === action.id);
    return [`Move task "${t?.title || 'selected task'}" to ${action.status || 'updated status'}`];
  }
  if (action.action === 'add_task_checklist_item') {
    const t = (data?.tasks || []).find((x) => x.id === (action.taskId || action.id));
    return [`Add checklist item "${action.text || ''}" to task "${t?.title || 'selected task'}"`];
  }
  if (action.action === 'toggle_task_checklist_item') {
    const t = (data?.tasks || []).find((x) => x.id === (action.taskId || action.id));
    return [`Toggle checklist item in task "${t?.title || 'selected task'}"`];
  }
  if (action.action === 'enroll_from_demo') {
    const demo = (data?.demos || []).find((d) => d.id === action.demoId);
    return [`Enroll student "${demo?.name || 'selected student'}" and sync timetable`];
  }
  if (action.action === 'move_to_followup') {
    return [`Move "${resolvePersonLabel(data, action)}" to Follow-ups (awaiting payment)`];
  }
  if (action.action === 'update_followup') {
    return [`Update follow-up details for "${resolvePersonLabel(data, action)}"`];
  }
  if (action.action === 'confirm_payment_and_enroll') {
    return [`Confirm payment (${action.payment || 'Paid'}) and enroll "${resolvePersonLabel(data, action)}" into Students`];
  }
  if (action.action === 'mark_followup_not_joining') {
    return [`Mark follow-up "${resolvePersonLabel(data, action)}" as Not joining`];
  }
  if (action.action === 'schedule_coverup_class') {
    return [`Schedule coverup class for ${resolvePersonLabel(data, action)} on ${action.date} at ${fmtTime(action.time)} with ${action.teacher}${action.makeupForDate ? ` (for missed ${action.makeupForDate})` : ''}`];
  }
  if (action.action === 'convert_lead_to_demo') {
    const lead = (data?.leads || []).find((l) => l.id === action.leadId);
    return [`Book demo for lead "${lead?.name || resolvePersonLabel(data, action)}" and mark lead as Demo Booked`];
  }
  if (action.action === 'sync_database_audit') {
    const audit = auditAndRepairDatabase(data);
    return [
      `Run database sync repair (${audit.autoFixableCount} auto-fixable link/status updates across ${audit.totalIssues} detected items)`,
    ];
  }
  if (action.action === 'send_whatsapp_message') {
    const target = resolveWhatsAppTarget(data, action);
    const name = target?.name || action.name || action.studentName || action.teacherName || 'recipient';
    const number = target?.number || action.number || action.whatsapp || action.contact || '';
    const preview = String(action.message || '').trim().replace(/\s+/g, ' ').slice(0, 90);
    return [`Send WhatsApp message to ${name}${number ? ` (${number})` : ''}${preview ? `: "${preview}${String(action.message || '').trim().length > 90 ? '...' : ''}"` : ''}`];
  }
  return [`Run action: ${action.action}`];
}

export function executeAiAction(action, data) {
  if (!action) return { ok: false, data, summary: 'No action provided.' };

  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    let working = data;
    const summaries = [];
    const skipped = [];
    const sideEffects = [];
    for (const sub of action.actions) {
      const res = executeAiAction(sub, working);
      if (!res.ok) {
        // One already-correct or conflicting row must not discard the whole
        // batch (e.g. a 35-row Zoom list where a few rows already match).
        skipped.push(res.summary);
        continue;
      }
      working = res.data;
      summaries.push(res.summary);
      if (res.sideEffect) sideEffects.push(res.sideEffect);
      if (Array.isArray(res.sideEffects)) sideEffects.push(...res.sideEffects);
    }
    if (!summaries.length) {
      return { ok: false, data, summary: skipped.join(' ') || 'No changes were applied.' };
    }
    const tail = skipped.length ? `Skipped ${skipped.length}: ${skipped.join(' ')}` : '';
    return { ok: true, data: working, summary: [...summaries, tail].filter(Boolean).join(' '), sideEffects };
  }

  if (action.action === 'assign_zoom_accounts') {
    const entries = action.accounts || action.items || action.records || action.zoomAccounts || [];
    const res = assignZoomAccounts(data, entries);
    if (!res.ok) return { ok: false, data, summary: res.summary };
    return { ok: true, data: res.data, summary: res.summary };
  }

  if (action.action === 'create_zoom_meeting') {
    const kind = action.kind === 'Class' ? 'Class' : 'Demo';
    const target = resolveMeetingTarget(data, { ...action, kind });
    if (kind === 'Demo' && !target.demo) {
      return { ok: false, data, summary: 'Could not find that demo. Choose an existing demo first.' };
    }
    if (kind === 'Class' && !target.student) {
      return { ok: false, data, summary: 'Could not find that student. Choose an existing student first.' };
    }
    const date = action.date || target.date;
    const time = action.time || target.time;
    if (!date || !time) {
      return { ok: false, data, summary: 'A meeting date and start time are required.' };
    }
    const teacher = action.teacher || target.teacherName || '';
    if (!teacher) {
      return { ok: false, data, summary: `No teacher is assigned to ${target.name} yet. Assign a teacher first.` };
    }
    const topic = action.topic || buildMeetingTopic(kind, target.name);
    return {
      ok: true,
      data,
      summary: `Ready to create a Zoom meeting for ${target.name} on ${date} at ${time} with ${teacher}.`,
      sideEffects: [
        {
          type: 'create_zoom_meeting',
          payload: {
            kind,
            demoId: target.demo?.id || action.demoId || '',
            studentId: target.student?.id || action.studentId || '',
            studentName: target.name,
            teacher,
            date,
            time,
            duration: Number(action.duration) || 30,
            topic,
            sendLinks: Boolean(action.sendLinks),
            agenda: action.agenda || '',
          },
        },
      ],
    };
  }

  if (action.action === 'send_zoom_links') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    if (!meeting) {
      return { ok: false, data, summary: 'Could not find that Zoom meeting. Create it first.' };
    }
    if (!meeting.joinUrl) {
      return { ok: false, data, summary: `The Zoom meeting for ${meeting.studentName || meeting.topic} has no join link yet.` };
    }
    return {
      ok: true,
      data,
      summary: `Ready to send the Zoom link for ${meeting.topic || meeting.studentName} on WhatsApp.`,
      sideEffect: {
        type: 'send_zoom_links',
        payload: {
          meetingId: meeting.id,
          recipients: Array.isArray(action.recipients) ? action.recipients : ['student', 'teacher'],
        },
      },
    };
  }

  if (action.action === 'mark_attendance') {
    const target = resolveSessionTarget(data, action);
    if (!target) {
      return { ok: false, data, summary: 'Could not find that class in Attendance or schedule.' };
    }

    const patch = {};
    if (action.studentMark) patch.studentMark = action.studentMark;
    if (action.teacherMark) patch.teacherMark = action.teacherMark;
    if (typeof action.conducted === 'boolean') patch.conducted = action.conducted;
    if (typeof action.reviewed === 'boolean') patch.reviewed = action.reviewed;
    if (action.notes) patch.notes = action.notes;
    const res = markSessionFields(data, target, patch);
    return {
      ok: true,
      data: res.data,
      summary: `Saved attendance for ${target.name} (${target.date}).`,
    };
  }

  if (action.action === 'toggle_conducted') {
    const target = resolveSessionTarget(data, action);
    if (!target) {
      return { ok: false, data, summary: 'Could not find that class to update Conducted status.' };
    }
    const res = toggleSessionConducted(data, target);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Marked ${target.name} (${target.date}) as ${res.conducted ? 'Conducted (payable)' : 'Not Conducted'}.`,
    };
  }

  if (action.action === 'approve_slot') {
    const slot = (data.slots || []).find((x) => x.id === (action.slotId || action.id));
    if (!slot) {
      return { ok: false, data, summary: 'Could not find that weekly class to activate.' };
    }
    const res = approveReviewSlot(data, slot);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Activated ${slot.weekday} weekly class for ${slot.studentName}.`,
    };
  }

  if (action.action === 'bulk_mark_attendance') {
    const date = action.date || todayISO();
    const res = markAllPresentForDate(data, date, action.teacher || '');
    if (!res.updatedCount) {
      return { ok: false, data, summary: `No sessions found on ${date} to mark.` };
    }
    return {
      ok: true,
      data: res.data,
      summary: `Marked ${res.updatedCount} session(s) on ${date} present.`,
    };
  }

  if (action.action === 'add_demo' || action.action === 'add_record') {
    const table = action.action === 'add_demo' ? 'demos' : action.table;
    if (!ENTITY_KEYS.includes(table) || table === 'users') {
      return { ok: false, data, summary: 'That record type cannot be created by the assistant.' };
    }
    const res = upsertRecord(data, table, normalizeUpdatePatch(table, action.record || {}, null));
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Added new ${TABLES[table].singular} (${res.record.name || res.record.title || res.record.studentName || res.record.id}).`,
    };
  }

  if (action.action === 'complete_task') {
    const existing = (data.tasks || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find task "${action.title || 'requested'}".` };
    }
    const next = toggleTaskStatus(data, action.id, 'Done');
    return { ok: true, data: next, summary: `Marked task "${existing.title}" as Done.` };
  }

  if (action.action === 'update_task_status') {
    const existing = (data.tasks || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: 'Could not find that task.' };
    }
    const validStatuses = ['To Do', 'In Progress', 'Waiting', 'Done'];
    if (!validStatuses.includes(action.status)) {
      return { ok: false, data, summary: `Invalid task status "${action.status}". Choose To Do, In Progress, Waiting, or Done.` };
    }
    const next = toggleTaskStatus(data, action.id, action.status);
    return { ok: true, data: next, summary: `Moved task "${existing.title}" to ${action.status}.` };
  }

  if (action.action === 'add_task_checklist_item') {
    const existing = (data.tasks || []).find((x) => x.id === (action.taskId || action.id));
    if (!existing) return { ok: false, data, summary: 'Could not find that task.' };
    const cleanText = String(action.text || '').trim();
    if (!cleanText) return { ok: false, data, summary: 'Checklist item text is required.' };
    const next = addTaskChecklistItem(data, existing.id, cleanText);
    return { ok: true, data: next, summary: `Added checklist item "${cleanText}" to "${existing.title}".` };
  }

  if (action.action === 'toggle_task_checklist_item') {
    const existing = (data.tasks || []).find((x) => x.id === (action.taskId || action.id));
    if (!existing) return { ok: false, data, summary: 'Could not find that task.' };
    const item = (existing.checklist || []).find((c) => c.id === action.itemId);
    if (!item) return { ok: false, data, summary: 'Could not find that checklist item.' };
    const next = toggleTaskChecklistItem(data, existing.id, item.id);
    return { ok: true, data: next, summary: `Updated checklist item "${item.text}" on "${existing.title}".` };
  }

  if (action.action === 'update_record') {
    if (!ENTITY_KEYS.includes(action.table)) {
      return { ok: false, data, summary: 'Invalid record section.' };
    }
    const existing = (data[action.table] || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find that record in ${TABLES[action.table]?.title || action.table}.` };
    }
    const patch = normalizeUpdatePatch(action.table, action.patch, existing);
    const requested = Object.keys(patch);
    if (!requested.length) {
      return { ok: false, data, summary: 'No fields were provided to update.' };
    }
    const res = upsertRecord(data, action.table, {
      ...existing,
      ...patch,
      _existing: existing.id,
    });
    if (!res.ok) return { ok: false, data, summary: res.error };

    const changed = requested.filter(
      (key) => String(existing[key] ?? '') !== String(res.record?.[key] ?? '')
    );
    if (!changed.length) {
      const label = res.record?.name || existing.name || existing.title || existing.studentName || 'record';
      return {
        ok: false,
        data,
        summary: `Nothing changed for ${label} - the new values match what is already saved.`,
      };
    }

    return {
      ok: true,
      data: res.data,
      summary: `Updated ${TABLES[action.table].singular} ${res.record?.name || existing.name || existing.title || existing.studentName || 'record'}.`,
    };
  }

  if (action.action === 'bulk_update_records') {
    const ids = Array.isArray(action.ids) ? action.ids : [];
    const patch = normalizeUpdatePatch(action.table, action.patch || {}, null);
    const res = bulkUpdateRecords(data, action.table, ids, patch);
    if (!res.ok) return { ok: false, data, summary: res.summary };
    return { ok: true, data: res.data, summary: res.summary };
  }

  if (action.action === 'add_course' || action.action === 'update_course') {
    const payload = {
      ...(action.course || {}),
      ...(action.slug ? { _existingSlug: action.slug, slug: action.slug } : {}),
    };
    const res = upsertCourse(data, payload);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `${action.action === 'add_course' ? 'Added' : 'Updated'} course "${res.course.title}".`,
    };
  }

  if (action.action === 'delete_course') {
    const res = deleteCourse(data, action.slug || action.title);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Removed course "${res.removedTitle}" from the academy catalog.`,
    };
  }

  if (action.action === 'delete_record') {
    if (!ENTITY_KEYS.includes(action.table) || action.table === 'users') {
      return { ok: false, data, summary: 'That record type cannot be deleted by the assistant.' };
    }
    const existing = (data[action.table] || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find that record in ${TABLES[action.table]?.title || action.table}.` };
    }
    const next = deleteRecordSynced(data, action.table, existing);
    return {
      ok: true,
      data: next,
      summary: `Deleted ${TABLES[action.table].singular} ${existing.name || existing.title || existing.studentName || 'record'}.`,
    };
  }

  if (action.action === 'enroll_from_demo') {
    const res = enrollStudentFromDemo(data, action.demoId, action.overrides || {});
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: res.movedToFollowUp
        ? `Moved ${res.student.name} to Follow-ups until payment is confirmed.`
        : `Enrolled ${res.student.name} and synced schedule/lead status.`,
    };
  }

  if (action.action === 'move_to_followup') {
    const res = moveToFollowUp(data, action);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Moved ${res.student.name} to Follow-ups (awaiting payment confirmation).`,
    };
  }

  if (action.action === 'update_followup') {
    const nNorm = normalize(action.name || action.studentName);
    const hasMatch =
      (action.studentId && (data.students || []).some((s) => s.id === action.studentId)) ||
      (action.demoId && (data.demos || []).some((d) => d.id === action.demoId)) ||
      (action.intakeId && (data.intake || []).some((i) => i.id === action.intakeId)) ||
      (nNorm &&
        [...(data.students || []), ...(data.demos || []), ...(data.intake || [])].some(
          (r) => normalize(r.name) === nNorm
        ));
    if (!hasMatch) {
      return { ok: false, data, summary: 'Could not find that follow-up student or demo record.' };
    }
    const label = resolvePersonLabel(data, action);
    const res = updateFollowUpDetails(data, action, action);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Updated follow-up details for ${label}.`,
    };
  }

  if (action.action === 'confirm_payment_and_enroll') {
    const res = confirmPaymentAndEnroll(data, action, action);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Confirmed payment and enrolled ${res.student.name} into Students.`,
    };
  }

  if (action.action === 'mark_followup_not_joining') {
    const res = markFollowUpNotJoining(data, action, action.reason || '');
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Marked ${resolvePersonLabel(data, action)} as Not joining.`,
    };
  }

  if (action.action === 'send_whatsapp_message') {
    const target = resolveWhatsAppTarget(data, action);
    const number = String(action.number || action.whatsapp || action.contact || action.phone || target.number || '').trim();
    const message = String(action.message || action.text || '').trim();
    const name = target.name || action.name || action.studentName || action.teacherName || 'recipient';
    if (!number) {
      return { ok: false, data, summary: `No WhatsApp number found for ${name}. Please add a number first.` };
    }
    if (!message) {
      return { ok: false, data, summary: `No message text was provided for ${name}.` };
    }
    return {
      ok: true,
      data,
      summary: `Ready to send WhatsApp message to ${name} (${number}).`,
      sideEffect: { type: 'send_whatsapp', payload: { number, message, name } },
    };
  }

  if (action.action === 'schedule_coverup_class') {
    const res = scheduleCoverupClass(data, action);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Scheduled synced coverup class for ${res.record?.name || resolvePersonLabel(data, action)} on ${action.date}.`,
    };
  }

  if (action.action === 'convert_lead_to_demo') {
    const lead = (data.leads || []).find((l) => l.id === action.leadId);
    const res = convertLeadToDemo(data, action.leadId, action.record || {});
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Scheduled demo for ${lead?.name || res.record?.name || 'lead'} and updated lead status.`,
    };
  }

  if (action.action === 'sync_database_audit') {
    const audit = auditAndRepairDatabase(data);
    return {
      ok: true,
      data: audit.repairedData,
      summary: `Database sync completed: repaired ${audit.autoFixableCount} consistency issue(s).`,
    };
  }

  return { ok: false, data, summary: `Unsupported AI action: ${action.action}` };
}

export function localFallbackAssistant(text, data) {
  const q = String(text || '').toLowerCase();
  const today = todayISO();
  const daySessions = getDaySessions(today, data);
  const demosToday = (data.demos || []).filter((x) => x.date === today && x.status !== 'Cancelled');
  const pending = getPendingAttendance(data, today);

  if (q.includes('task') || q.includes('todo') || q.includes('action')) {
    const open = (data.tasks || []).filter((t) => t.status !== 'Done');
    const alerts = getAutoOperationalTasks(data, today);
    return `### Open Tasks (${open.length}) & Pending Reminders (${alerts.length})\n\n${open
      .slice(0, 8)
      .map((t) => `- **[${t.priority}]** ${t.title} (${t.category}${t.dueDate ? ` · Due ${t.dueDate}` : ''})`)
      .join('\n')}`;
  }

  if (q.includes('event') || q.includes('calendar') || q.includes('meeting')) {
    const upcoming = (data.events || []).filter((e) => e.status !== 'Cancelled' && e.date >= today);
    return `### Upcoming Academy Events (${upcoming.length})\n\n${upcoming
      .slice(0, 8)
      .map((e) => `- **${e.date}** ${e.time ? `${e.time} PKT` : 'All day'} — **${e.title}** (${e.category})`)
      .join('\n')}`;
  }

  if (q.includes('today') || q.includes('schedule')) {
    const rows = daySessions.slice(0, 8).map((s) => `| ${s.time || '—'} | ${s.name} | ${s.teacher || 'Unassigned'} | ${s.studentMark || s.status} |`);
    const tableBlock = rows.length
      ? `\n\n| Time (PKT) | Student | Teacher | Status |\n| --- | --- | --- | --- |\n${rows.join('\n')}`
      : '';
    return `### Today's Overview (${today} PKT)\n\n- **Classes scheduled:** ${daySessions.length}\n- **Demos scheduled:** ${demosToday.length}\n- **Pending attendance:** ${pending.length}${tableBlock}`;
  }

  if (q.includes('pending') || q.includes('overdue') || q.includes('attendance')) {
    return `### Attendance Summary\n\nThere are currently **${pending.length}** sessions needing attendance marks (including **${getOverdueSessions(data, today).length}** overdue). Open **Attendance** to mark them directly.`;
  }

  if (q.includes('follow') || q.includes('unpaid')) {
    const pipe = getFollowUpPipeline(data, today);
    return `### Follow-ups Pipeline (${pipe.counts.total})\n\n${pipe.items
      .slice(0, 8)
      .map((f) => `- **${f.name}** — ${f.categoryLabel} (${f.plan || 'Plan TBD'}${f.fee ? ` · PKR ${f.fee}` : ''})`)
      .join('\n') || '- No pending follow-ups right now.'}`;
  }

  if (q.includes('coverup') || q.includes('missed') || q.includes('makeup')) {
    const ov = getAllCoverupOverview(data);
    return `### Coverup Classes (${ov.counts.needsCoverup} needed, ${ov.counts.scheduled} scheduled)\n\n${ov.needsCoverup
      .slice(0, 8)
      .map((x) => `- **${x.student.name}** — missed ${x.missedSession.date} (${x.missedSession.teacher || 'Unassigned'})`)
      .join('\n') || '- All missed classes currently have coverups scheduled or completed.'}`;
  }

  if (q.includes('enroll') || q.includes('student')) {
    const enrolled = (data.students || []).filter((s) => s.status === 'Enrolled');
    return `### Enrolled Students (${enrolled.length})\n\n${enrolled
      .slice(0, 10)
      .map((s) => `- **${s.name}** — ${s.course || 'Course TBD'} (${s.teacher || 'No teacher assigned'})`)
      .join('\n')}`;
  }

  if (q.includes('fee') || q.includes('due') || q.includes('payment')) {
    const due = (data.students || []).filter((s) => s.status === 'Enrolled' && s.payment !== 'Paid' && s.payment !== 'Free');
    return `### Pending & Due Student Fees (${due.length})\n\n${due
      .slice(0, 10)
      .map((s) => `- **${s.name}** — ${s.payment || 'Pending'}${s.fee ? ` · PKR ${s.fee}` : ''}`)
      .join('\n') || '- All enrolled students are Paid or Free.'}`;
  }

  if (q.includes('teacher') || q.includes('payout')) {
    const report = getTeacherPayoutReport(data, { month: today.slice(0, 7) });
    return `### Teacher Summary This Month (${report.rows.length})\n\n${report.rows
      .slice(0, 10)
      .map((r) => `- **${r.name}** — ${r.payableClasses} conducted payable class(es), ${r.demosConducted} unpaid demo(s)`)
      .join('\n')}`;
  }

  if (q.includes('course') || q.includes('quran') || q.includes('tajweed') || q.includes('hadith') || q.includes('islamic')) {
    const catalog = getMergedCourseCatalog(data);
    return `### Courses at SYB Hedayat Academy (${catalog.totalCount})\n\n${catalog.categories.map(
      (category) =>
        `**${category.name}**\n${category.courses.map((course) => `- ${course.title} — ${course.tagline}`).join('\n')}`
    ).join('\n\n')}`;
  }

  return `### Academy AI is currently offline\n\nLive AI responses are unavailable right now. Please contact your administrator to check the AI service status.`;
}
