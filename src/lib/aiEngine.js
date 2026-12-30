import {
  ACADEMY_FEE_PLANS,
  ACADEMY_PAYMENT_DETAILS,
  CONFIG,
  ENTITY_KEYS,
  FEE_PLAN_COUNTRIES,
  FOREIGN_FEE_PLANS,
  TABLES,
  feePlanCountryLabel,
  fmtMoney,
  fmtMoneyWithPkr,
  fmtTime,
  getFeePlanCheck,
  getFeePlansForCurrency,
  getRecordCurrency,
  groupFeePlanGaps,
  normalize,
  parseMoneyAmount,
  shiftDate,
  todayISO,
} from './constants.js';
import {
  DEMO_DATE_FILTERS,
  buildDemoShareLink,
  countDemosByDateFilter,
  demoMatchesDateFilter,
  demoMatchesStatusFilter,
  normalizeDemoDateFilter,
} from './demoFilters.js';
import { getCourseMetricsMap, getMergedCourseCatalog } from './courses.js';
import {
  LEAD_MESSAGE_SECTIONS,
  LEAD_MESSAGE_LANGUAGES,
  buildLeadMessageText,
  getNewLeads,
  leadMessageLanguageLabel,
  leadSectionText,
  normalizeLeadMessageLanguage,
  resolveLeadFeePlans,
  resolveLeadMessageIncludes,
} from './leadMessages.js';
import {
  buildStudentLinkShareText,
  deleteStudentLink,
  findStudentLink,
  getEffectiveStudentLinks,
  upsertStudentLink,
} from './studentLinks.js';
import { buildTeacherInfoText } from './teacherMessages.js';
import { buildAttendanceDetailsMessage } from './shareMessages.js';
import { buildEventMessage, buildScheduleListMessage } from './shareMessages.js';
import { buildAllTeachersWhatsAppText, buildQuickCopyText, buildStudentInfoMessage, buildDemoInfoMessage, buildDemosListMessage, buildTeacherAttendanceSheetMessage, buildTeacherTodayMessage, buildTeacherStudentsMessage } from './quickCopyHub.js';
import {
  ROLE_HELP,
  aiActionPermissionKey,
  blockedAiActions,
  canMemberAccessSession,
  linkedTeacherNames,
  permissionLabel,
  summarizePermissions,
} from './permissions.js';
import { buildMeetingTopic, findZoomMeeting, resolveMeetingTarget } from './zoom.js';
  import {
  addTaskChecklistItem,
  approveReviewSlot,
  assignZoomAccounts,
  auditAndRepairDatabase,
  bulkUpdateRecords,
  cancelCoverupClass,
  confirmPaymentAndEnroll,
  convertLeadToDemo,
  deleteCourse,
  deleteRecordSynced,
  enrollStudentFromDemo,
  coverupReasonFor,
  findStudentFor,
  formatWeeklyHours,
  getTeacherWeeklyHours,
  getAllCoverupOverview,
  getAutoOperationalTasks,
  getDaySessions,
  getFollowUpPipeline,
  getMissingZoomAssignments,
  getOverdueSessions,
  getPagePendingIssues,
  getPendingAttendance,
  getQuotaPausedStudents,
  getRescheduleBoard,
  getScheduleConflicts,
  getSessionQuotaBlock,
  getStudentQuotaStatus,
  getTeacherPayoutReport,
  getTeacherStudentsAndClasses,
  activeCoverupForSession,
  isSessionConducted,
  isSessionDue,
  markAllPresentForDate,
  markFollowUpNotJoining,
  markSessionFields,
  moveToFollowUp,
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleTaskChecklistItem,
  toggleTaskStatus,
  updateCoverupClass,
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
function resolveLeadTarget(data, action = {}) {
  const byId = String(action.leadId || action.id || '').trim();
  const nameHint = String(action.name || action.leadName || '').trim();
  const leads = Array.isArray(data?.leads) ? data.leads : [];
  const lead =
    (byId && leads.find((l) => l.id === byId)) ||
    (nameHint && leads.find((l) => normalize(l.name) === normalize(nameHint))) ||
    null;
  return { lead, name: String(lead?.name || nameHint || '').trim() };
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

  // Money aliases: paymentCurrency/exchangeRate and typed amounts like
  // "30 pounds" land on the real currency/fxRateToPKR fields.
  if (next.paymentCurrency !== undefined && next.currency === undefined) next.currency = next.paymentCurrency;
  delete next.paymentCurrency;
  if (next.exchangeRate !== undefined && next.fxRateToPKR === undefined) next.fxRateToPKR = next.exchangeRate;
  delete next.exchangeRate;
  if (next.currency === undefined) {
    const detected = parseMoneyAmount(next.fee).currency || parseMoneyAmount(next.paymentAmount).currency;
    if (detected) next.currency = detected;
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

// The admin decides every teacher assignment. These guards make sure the
// assistant can never invent or auto-pick a teacher when the admin did not
// name one, in Normal Mode, Goal Mode, or a direct action call.
const TEACHER_ASSIGNMENT_ACTIONS = new Set([
  'add_record', 'add_demo', 'update_record', 'bulk_update_records', 'convert_lead_to_demo',
  'enroll_from_demo', 'confirm_payment_and_enroll', 'update_followup', 'move_to_followup',
  'schedule_coverup_class', 'reschedule_coverup_class', 'create_zoom_meeting', 'update_zoom_meeting',
]);

function escapeRegExp(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function teacherExplicitlyNamed(teacherName, userText, data = {}) {
  const raw = String(teacherName || '').trim();
  const hay = normalize(userText);
  const lowerText = String(userText || '').toLowerCase();
  if (!raw || !hay) return false;
  if (hay.includes(normalize(raw))) return true;
  const parts = raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter((t) => t.length >= 3);
  if (!parts.length) return false;
  const otherPeople = [
    ...(data?.students || []),
    ...(data?.demos || []),
    ...(data?.leads || []),
    ...(data?.intake || []),
    ...(data?.teachers || []).filter((t) => normalize(t.name) !== normalize(raw)),
  ];
  const nameTokens = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/);
  return parts.some((part) => {
    if (!new RegExp(`(^|[^a-z0-9])${escapeRegExp(part)}([^a-z0-9]|$)`, 'i').test(lowerText)) return false;
    // A first name shared with a student/demo/lead or another teacher is
    // ambiguous (e.g. "Add demo for Ayesha" is not an assignment to teacher Ayesha).
    return !otherPeople.some((p) => nameTokens(p.name).includes(part));
  });
}

export function unapprovedTeacherAssignment(action, data = {}, userText = '') {
  if (!action || typeof action !== 'object' || !userText) return null;
  const flat = action.action === 'batch_actions' && Array.isArray(action.actions) ? action.actions : [action];
  for (const sub of flat) {
    if (!sub || typeof sub !== 'object' || !TEACHER_ASSIGNMENT_ACTIONS.has(sub.action)) continue;
    const fields = sub.record || sub.patch || sub.overrides || {};
    let table = sub.table || '';
    let teacher = fields.teacher || fields.teacherName || fields.teacherId || sub.teacher || '';
    let existing = null;

    if (sub.action === 'update_record') {
      existing = (data?.[table] || []).find((x) => x.id === sub.id);
    } else if (sub.action === 'bulk_update_records') {
      // Only a shared patch is checked here; individual patches are unlikely.
      existing = null;
    } else if (sub.action === 'add_demo' || sub.action === 'convert_lead_to_demo') {
      table = 'demos';
    } else if (sub.action === 'create_zoom_meeting' || sub.action === 'update_zoom_meeting') {
      existing =
        (data?.demos || []).find((x) => x.id === (sub.demoId || sub.id)) ||
        (data?.students || []).find((x) => x.id === (sub.studentId || sub.id)) ||
        (data?.zoomMeetings || []).find((x) => x.id === (sub.meetingId || sub.id)) ||
        null;
    } else if (!['add_record'].includes(sub.action)) {
      existing =
        (data?.demos || []).find((x) => x.id === (sub.demoId || sub.id)) ||
        (data?.students || []).find((x) => x.id === (sub.studentId || sub.id)) ||
        (data?.sessions || []).find((x) => x.id === (sub.coverupId || sub.id)) ||
        null;
      if (!existing && (sub.name || sub.studentName || sub.student)) {
        const n = normalize(sub.name || sub.studentName || sub.student);
        existing =
          (data?.demos || []).find((x) => normalize(x.name) === n) ||
          (data?.students || []).find((x) => normalize(x.name) === n) ||
          null;
      }
    }

    const teacherName = String(teacher || '').trim();
    if (!teacherName) continue;
    // Saving the Teacher record itself is not a teacher assignment.
    if (table === 'teachers' && (sub.action === 'add_record' || sub.action === 'update_record')) continue;
    // Keeping the teacher already saved on the person/record is not an auto-assignment.
    const savedTeacher = String(existing?.teacher || existing?.teacherName || '').trim();
    if (savedTeacher && normalize(savedTeacher) === normalize(teacherName)) continue;
    if (teacherExplicitlyNamed(teacherName, userText, data)) continue;
    return teacherName;
  }
  return null;
}

const AI_SPREADSHEET_TABLES = ['students', 'teachers', 'demos', 'leads', 'intake', 'sessions', 'slots', 'tasks', 'events', 'zoom'];

const spreadsheetColumnLabel = (key) => String(key || '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/^./, (letter) => letter.toUpperCase());

function spreadsheetValue(value) {
  if (value == null) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(spreadsheetValue).filter(Boolean).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return value;
}

export function buildAiSpreadsheetRows(data = {}, action = {}) {
  const table = String(action.table || '').trim();
  if (!AI_SPREADSHEET_TABLES.includes(table)) return { ok: false, error: 'Choose one supported academy list to export.' };
  const filters = action.filters && typeof action.filters === 'object' ? action.filters : {};
  const dateFrom = String(action.dateFrom || filters.dateFrom || filters.startDate || '').trim();
  const dateTo = String(action.dateTo || filters.dateTo || filters.endDate || '').trim();
  const search = String(action.search || filters.search || '').trim().toLowerCase();
  const studentFilter = String(action.student || action.studentName || filters.student || filters.studentName || '').trim().toLowerCase();
  const teacherFilter = String(action.teacher || filters.teacher || '').trim().toLowerCase();
  const courseFilter = String(action.course || filters.course || '').trim().toLowerCase();
  const statusFilter = String(action.status || filters.status || '').trim().toLowerCase();
  const studentNames = new Map((data.students || []).map((student) => [student.id, student.name]));
  const source = Array.isArray(data[table]) ? data[table] : [];
  const matched = source.filter((row) => {
    const studentName = row.studentName || row.name || studentNames.get(row.student) || row.student || '';
    const dateValue = row.date || row.joined || row.dueDate || '';
    if (dateFrom && (!dateValue || String(dateValue) < dateFrom)) return false;
    if (dateTo && (!dateValue || String(dateValue) > dateTo)) return false;
    if (studentFilter && !normalize(studentName).includes(normalize(studentFilter))) return false;
    if (teacherFilter && !normalize(row.teacher || '').includes(normalize(teacherFilter))) return false;
    if (courseFilter && !normalize(row.course || '').includes(normalize(courseFilter))) return false;
    if (statusFilter) {
      const values = [row.status, row.studentMark, row.teacherMark, row.payment, row.outcome].map((value) => normalize(value));
      if (!values.some((value) => value === normalize(statusFilter) || value.includes(normalize(statusFilter)))) return false;
    }
    if (search && !normalize(JSON.stringify({ ...row, studentName })).includes(normalize(search))) return false;
    return true;
  });
  if (!matched.length) return { ok: false, error: `No ${table} records matched those filters.` };

  const isSensitiveColumn = (key) => key.startsWith('_') || /password|token|secret|service.?role|api.?key/i.test(key);
  const available = new Set(matched.flatMap((row) => Object.keys(row).filter((key) => !isSensitiveColumn(key))));
  if (table === 'sessions') available.add('studentName');
  const requestedColumns = Array.isArray(action.columns) ? action.columns.map((column) => String(column).trim()).filter(Boolean) : [];
  const columns = requestedColumns.length
    ? requestedColumns.filter((column) => available.has(column) && !isSensitiveColumn(column))
    : [...available].sort((a, b) => a === 'id' ? -1 : b === 'id' ? 1 : a.localeCompare(b));
  if (!columns.length) return { ok: false, error: `None of the requested columns exist in ${table}.` };
  const rows = matched.map((row) => Object.fromEntries(columns.map((key) => {
    const value = key === 'studentName' ? (row.studentName || row.name || studentNames.get(row.student) || row.student || '') : row[key];
    return [spreadsheetColumnLabel(key), spreadsheetValue(value)];
  })));
  const filterDescription = [
    dateFrom || dateTo ? `${dateFrom || 'start'} to ${dateTo || 'present'}` : '',
    studentFilter ? `student: ${studentFilter}` : '',
    teacherFilter ? `teacher: ${teacherFilter}` : '',
    courseFilter ? `course: ${courseFilter}` : '',
    statusFilter ? `status: ${statusFilter}` : '',
    search ? `search: ${search}` : '',
  ].filter(Boolean).join(' · ');
  return { ok: true, table, rows, columns: columns.map(spreadsheetColumnLabel), filterDescription, count: rows.length };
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
  // Read-only viewers (Viewer role / signed-out / no write permission) must
  // never receive Course details, Payment Details, or Lead Messages content
  // in the snapshot either — the prompt text below mirrors these flags.
  const memberPermsForSnapshot =
    context.memberPermissions && typeof context.memberPermissions === 'object'
      ? context.memberPermissions
      : null;
  const snapshotCanWrite = context.canEdit !== false;
  const hideCoursesInSnapshot = !snapshotCanWrite || (memberPermsForSnapshot ? !memberPermsForSnapshot.students : false);
  const hidePaymentInSnapshot = !snapshotCanWrite || (memberPermsForSnapshot ? !memberPermsForSnapshot.finance : false);
  const hideLeadMessagesInSnapshot = !snapshotCanWrite || (memberPermsForSnapshot ? !memberPermsForSnapshot.admissions : false);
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
  const rescheduleBoard = getRescheduleBoard(data);
  const currentPageIssues = getPagePendingIssues(data, context.page || 'Dashboard', today);
  const payoutMonth = getTeacherPayoutReport(data, { month: today.slice(0, 7) });
  const payoutAll = getTeacherPayoutReport(data);
  const catalog = getMergedCourseCatalog(data);
  const courseMetrics = getCourseMetricsMap(data, catalog.courses);
  const missingZoomAccounts = getMissingZoomAssignments(data);
  // Monthly class quota & fee pause: Enrolled students who completed their
  // schedule's monthly class allowance without a paid fee stay paused.
  const quotaPausedStudents = getQuotaPausedStudents(data, today);
  // Fee-plan watch: students whose fee differs from the standard PKR plan
  // fee for their class days (discounted or above plan). Mirrors the badge
  // and banner in the UI so the agent can point them out by name.
  const feePlanWatch = (data.students || [])
    .filter((s) => s.status !== 'Withdrawn')
    .map((s) => ({ student: s, check: getFeePlanCheck(s) }))
    .filter(({ check }) => check && (['discount', 'heavy-discount', 'above', 'foreign'].includes(check.status) || check.daysMismatch > 0));
  const feePlanDiscounted = feePlanWatch.filter(({ check }) => check.gap > 0);
  const feePlanAbove = feePlanWatch.filter(({ check }) => check.gap < 0);
  // Totals per currency: a £5 gap and a PKR 5 gap are never added together.
  const feePlanGapTotals = groupFeePlanGaps(feePlanDiscounted);
  const feePlanTotalGapPkr = feePlanGapTotals.PKR || 0;
  const activeTeachersList = (data.teachers || []).filter((t) => !t.status || t.status === 'Active');
  const teacherWorkloads = cap(activeTeachersList, 50).map((t) => {
    const tNorm = normalize(t.name);
    const tSlots = (data.slots || []).filter(
      (sl) => ['Active', 'Review'].includes(sl.status) && normalize(sl.teacher) === tNorm
    );
    const tStudents = (data.students || []).filter(
      (s) => s.status === 'Enrolled' && normalize(s.teacher) === tNorm
    );
    const detailed = getTeacherStudentsAndClasses(t, data);
    return {
      name: t.name,
      subjects: t.subjects,
      languages: t.languages,
      weeklyHours: getTeacherWeeklyHours(t),
      weeklyHoursLabel: formatWeeklyHours(t),
      availability: t.availability || '',
      studentsCount: detailed.students.length,
      weeklyClassesCount: detailed.slots.length,
      studentNames: detailed.students.map((s) => s.name).filter(Boolean),
      weeklyClasses: detailed.slots.slice(0, 30).map((sl) => ({
        student: sl.studentDisplayName || sl.studentName || '',
        weekday: sl.weekday || '',
        time: sl.time || '',
        status: sl.status || '',
      })),
      upcomingDemosCount: detailed.demos.length,
      todayClassesCount: detailed.todaySessions.length,
      busySlots: tSlots.slice(0, 20).map((sl) => `${String(sl.weekday || '').slice(0, 3)} ${sl.time || ''}`.trim()),
    };
  });

  return compactSnapshotValue({
    todayPKT: today,
    currentPage: context.page || 'Dashboard',
    // System state (kept in sync with docs/DB-SYNC.md): tells the agent
    // exactly what is implemented right now so it never claims otherwise.
    systemState: {
      access: 'login-only, authorized-only',
      signedOutSees: 'login screen only (no preview, no demo-view, no direct-link data)',
      signInRequires: 'Active academy_members row (Admin-managed in Staff Access)',
      roles: ['Admin', 'Manager', 'Attendance', 'Teacher', 'Viewer'],
      viewer: 'view-only (read/copy; no writes, no course/payment/lead-message content)',
      storage: 'database-only (Supabase academy_state); localStorage never stores academy data; failed saves roll back',
      payments: 'multi-currency: every student/demo/intake record has one fee currency (PKR default, also GBP/USD/EUR/AED/SAR) for fee + paymentAmount, plus optional manual fxRateToPKR for the PKR equivalent; standard PKR fee plans only auto-fill PKR records; currency fields ride in the academy_state JSON payload (no separate migration)',
      dbSync: 'migrations in supabase/migrations/ applied automatically on every deploy (npm run db:apply / GitHub Actions); status page docs/DB-SYNC.md',
      attendanceLock:
        'confirmed attendance (reviewed) is locked in the app, the SYB Agent and (migration 0003) by a database trigger on academy_state; reopen first, then edit',
      tables: ['academy_state (all academy data)', 'academy_members (staff roles)', 'zoom_settings (server-only)', 'zoom_events (webhook)'],
      rls: 'SELECT Active members only; WRITE active non-Viewer only; no anon access',
      roleChanges: 'Admin can change any staff role/permissions anytime in Staff Access',
    },
    spreadsheetExportSources: AI_SPREADSHEET_TABLES.map((table) => {
      const columns = [...new Set((data?.[table] || []).flatMap((row) => row && typeof row === 'object' ? Object.keys(row) : []))].filter((key) =>
        !key.startsWith('_') &&
        !(hideCoursesInSnapshot && ['course', 'courseId', 'courseName'].includes(key)) &&
        !(hidePaymentInSnapshot && ['plan', 'days', 'payment', 'paymentAmount', 'paymentDate', 'fee', 'currency', 'fxRateToPKR'].includes(key))
      );
      return { table, count: (data?.[table] || []).length, columns };
    }),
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
      tomorrowDemos: (data.demos || []).filter((d) => d.date === shiftDate(today, 1) && d.status !== 'Cancelled').length,
      upcomingDemos: (data.demos || []).filter((d) => d.date && d.date > today && d.status !== 'Cancelled').length,
      pendingAttendance: pending.length,
      overdueAttendance: overdue.length,
      quotaPausedStudents: quotaPausedStudents.length,
      activeSlots: (data.slots || []).filter((s) => s.status === 'Active').length,
      reviewSlots: (data.slots || []).filter((s) => s.status === 'Review').length,
      availableZoom: (data.zoom || []).filter((z) => z.status === 'Available').length,
      studentsWithoutZoom: missingZoomAccounts.students.length,
      teachersWithoutZoom: missingZoomAccounts.teachers.length,
      openTasks: openTasks.length,
      urgentOrHighTasks: urgentTasks.length,
      overdueTasks: overdueTasks.length,
      upcomingEvents: upcomingEvents.length,
      autoOperationalAlerts: autoAlerts.length,
      scheduleConflictsCount: conflicts.length,
      followUpsCount: followUpPipeline.counts.total,
      awaitingPaymentCount: followUpPipeline.counts.awaitingPayment,
      studentsPayingForeignCurrency: (data.students || []).filter((s) => getRecordCurrency(s) !== 'PKR').length,
      feePlanDiscountedStudents: hidePaymentInSnapshot ? undefined : feePlanDiscounted.length,
      feePlanAbovePlanStudents: hidePaymentInSnapshot ? undefined : feePlanAbove.length,
      feePlanMonthlyGapPkr: hidePaymentInSnapshot ? undefined : feePlanTotalGapPkr,
      pendingCoverupsCount: coverupOverview.counts.needsCoverup,
      scheduledCoverupsCount: coverupOverview.counts.scheduled,
      completedCoverupsCount: coverupOverview.counts.completed,
      coverupTrackRecordCount: rescheduleBoard.counts.totalCoverups,
      missedCoverupsCount: rescheduleBoard.counts.missedCoverups,
      cancelledCoverupsCount: rescheduleBoard.counts.cancelled,
    },
    quotaPausedStudents: {
      total: quotaPausedStudents.length,
      students: cap(quotaPausedStudents, 30).map((q) => ({
        studentId: q.studentId,
        name: q.studentName,
        weeklyClasses: q.weeklyClasses,
        monthlyQuota: q.monthlyQuota,
        completed: q.completed,
        remaining: q.remaining,
        cycleStart: q.cycleStart,
        paused: q.paused,
        message: q.message,
      })),
    },
    feePlanWatch: hidePaymentInSnapshot
      ? undefined
      : {
          total: feePlanWatch.length,
          discountedCount: feePlanDiscounted.length,
          abovePlanCount: feePlanAbove.length,
          totalMonthlyGapPkr: feePlanTotalGapPkr,
          gapTotalsByCurrency: Object.fromEntries(
            Object.entries(feePlanGapTotals).map(([code, amount]) => [code, fmtMoney(amount, code)])
          ),
          standardPlans: ACADEMY_FEE_PLANS.map((p) => `${p.label} = ${p.formatted}`),
          foreignPlans: Object.entries(FOREIGN_FEE_PLANS).map(([currency, plans]) => ({
            currency,
            country: feePlanCountryLabel(currency),
            plans: plans.map((p) => `${p.label} = ${p.formatted}`),
          })),
          students: cap(feePlanWatch, 30).map(({ student, check }) => ({
            name: student.name,
            plan: check.planLabel,
            currency: check.currency,
            standardFee: check.standardFee,
            standardFeeFormatted: check.standardFeeFormatted,
            savedFeeFormatted: fmtMoneyWithPkr(student.fee || student.paymentAmount, student),
            gap: check.gap,
            gapFormatted: check.gapFormatted || check.detail || '',
            gapPct: check.gapPct,
            daysMismatch: check.daysMismatch,
            status: check.status,
          })),
        },
    students: cap(data.students, 100).map((s) => {
      const { id, name, age, course, teacher, joined, status, plan, days, time, dayTimes, payment, paymentAmount, paymentDate, paymentProof, fee, email, contact, whatsapp, followup, zoom, roll, relatedTo, relationType, studyTogether, fxRateToPKR, sourceDemoId, sourceLeadId } = s;
      const planCheck = hidePaymentInSnapshot ? null : getFeePlanCheck(s);
      const quotaStatus = getStudentQuotaStatus(data, s, today);
      return {
        id,
        name,
        age,
        course,
        teacher,
        joined,
        status,
        plan,
        days,
        time,
        dayTimes: dayTimes && Object.keys(dayTimes).length ? dayTimes : undefined,
        payment,
        paymentAmount,
        currency: getRecordCurrency(s),
        fxRateToPKR,
        feeFormatted: fee ? fmtMoneyWithPkr(fee, s) : undefined,
        paymentAmountFormatted: paymentAmount ? fmtMoneyWithPkr(paymentAmount, s) : undefined,
        paymentDate,
        paymentProof,
        fee,
        sourceDemoId: sourceDemoId || undefined,
        sourceLeadId: sourceLeadId || undefined,
        feePlanCheck: planCheck
          ? {
              status: planCheck.status,
              label: planCheck.label,
              planDays: planCheck.planDays,
              currency: planCheck.currency,
              standardFee: planCheck.standardFee,
              standardFeeFormatted: planCheck.standardFeeFormatted,
              gap: planCheck.gap,
              gapFormatted: planCheck.gapFormatted || planCheck.detail || '',
              gapPct: planCheck.gapPct,
              daysMismatch: planCheck.daysMismatch,
            }
          : undefined,
        quotaStatus: quotaStatus
          ? {
              weeklyClasses: quotaStatus.weeklyClasses,
              monthlyQuota: quotaStatus.monthlyQuota,
              completed: quotaStatus.completed,
              remaining: quotaStatus.remaining,
              cycleStart: quotaStatus.cycleStart,
              feePaid: quotaStatus.feePaid,
              paused: quotaStatus.paused,
              message: quotaStatus.message || undefined,
            }
          : undefined,
        email,
        contact,
        whatsapp,
        followup,
        zoom,
        roll,
        relatedTo,
        relationType,
        studyTogether: Boolean(studyTogether),
      };
    }),
    teachers: cap(data.teachers, 60).map(({ id, name, status, subjects, languages, preferences, zoom, contact, whatsapp, email, age }) => ({
      id,
      name,
      age,
      status,
      subjects,
      languages,
      preferences,
      zoom,
      contact,
      whatsapp,
      email,
    })),
    slots: cap(data.slots, 160).map(({ id, studentId, studentName, teacher, weekday, time, duration, status }) => ({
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
      160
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
    demos: cap(data.demos, 120).map((d) => {
      const { id, name, age, date, time, course, teacher, backup1, backup2, backup3, teacherPreference, status, enrollment, payment, paymentAmount, paymentProof, fee, plan, days, contact, whatsapp, followup, relatedTo, relationType, studyTogether, notes, fxRateToPKR } = d;
      // Same person as an enrolled student: linked by sourceDemoId first, then
      // by the same name - so "why does the demo show old info" is answerable.
      const dName = String(name || '').trim().toLowerCase();
      const linkedStudent = (data.students || []).find(
        (s) =>
          (s.sourceDemoId && s.sourceDemoId === id) ||
          (dName && String(s.name || '').trim().toLowerCase() === dName)
      );
      return {
        id,
        name,
        linkedStudent: linkedStudent?.name || undefined,
        linkedStudentId: linkedStudent?.id || undefined,
        age,
        date,
        time,
        course,
        teacher,
        backup1,
        backup2,
        backup3,
        teacherPreference,
        status,
        enrollment,
        payment,
        paymentAmount,
        currency: getRecordCurrency(d),
        fxRateToPKR,
        feeFormatted: fee ? fmtMoneyWithPkr(fee, d) : undefined,
        paymentAmountFormatted: paymentAmount ? fmtMoneyWithPkr(paymentAmount, d) : undefined,
        paymentProof,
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
      };
    }),
    demoDateFilters: DEMO_DATE_FILTERS.map((f) => f.value),
    demoDateFilterCounts: countDemosByDateFilter(data.demos || [], 'All', today),
    demoViews: {
      today: (data.demos || []).filter((d) => demoMatchesDateFilter(d, 'Today', today)).slice(0, 40).map(({ id, name, date, time, course, teacher, status }) => ({ id, name, date, time, course, teacher, status })),
      tomorrow: (data.demos || []).filter((d) => demoMatchesDateFilter(d, 'Tomorrow', today)).slice(0, 40).map(({ id, name, date, time, course, teacher, status }) => ({ id, name, date, time, course, teacher, status })),
      upcoming: (data.demos || []).filter((d) => demoMatchesDateFilter(d, 'Upcoming', today)).slice(0, 40).map(({ id, name, date, time, course, teacher, status }) => ({ id, name, date, time, course, teacher, status })),
    },
    leads: cap(data.leads, 70).map(({ id, name, course, source, status, teacher, contact, whatsapp, email, country, created, demoId, notes }) => ({
      id,
      name,
      course,
      source,
      status,
      teacher,
      contact,
      whatsapp,
      email,
      country,
      created,
      demoId,
      notes,
    })),
    leadMessages: hideLeadMessagesInSnapshot
      ? null
      : {
          page: 'Lead Messages',
          newLeadsAwaitingMessage: getNewLeads(data).slice(0, 20).map(({ id, name, course, source, whatsapp, contact }) => ({
            id,
            name,
            course,
            source,
            hasWhatsAppNumber: Boolean(String(whatsapp || contact || '').trim()),
          })),
          sections: LEAD_MESSAGE_SECTIONS.map(({ key, label }) => ({ key, label })),
          languages: LEAD_MESSAGE_LANGUAGES.map(({ key, label }) => ({ key, label })),
          // One payment template per country: UK leads get the £ plans,
          // Pakistan gets the PKR plans. prepare_lead_message accepts the
          // country (or currency) to pick the right list.
          feePlanCountries: FEE_PLAN_COUNTRIES.map(({ country, currency }) => ({
            country,
            currency,
            plans: getFeePlansForCurrency(currency).map((p) => `${p.label} = ${p.formatted}`),
            paymentTemplate: leadSectionText('payment', { country }),
          })),
          // English is the default template set; translations holds the exact
          // Urdu-script and Roman Urdu wording the agent may prepare.
          templates: {
            greeting: leadSectionText('greeting'),
            courses: leadSectionText('courses'),
            demo: leadSectionText('demo'),
            payment: leadSectionText('payment'),
          },
          templateTranslations: Object.fromEntries(
            LEAD_MESSAGE_LANGUAGES.filter(({ key }) => key !== 'en').map(({ key }) => [
              key,
              {
                greeting: leadSectionText('greeting', { language: key }),
                courses: leadSectionText('courses', { language: key }),
                demo: leadSectionText('demo', { language: key }),
                payment: leadSectionText('payment', { language: key }),
              },
            ])
          ),
        },
    studentLinks: cap(getEffectiveStudentLinks(data), 60).map(({ id, title, url, category, notes, isDefault }) => ({
      id,
      title,
      url,
      category,
      notes,
      isDefault: Boolean(isDefault),
    })),
    zoom: cap(data.zoom, 120).map(({ id, person, type, status }) => ({ id, person, type, status })),
    zoomIntegration: {
      configured: Boolean(context.zoomConfigured),
      meetingSdkConfigured: Boolean(context.zoomMeetingSdkConfigured),
      account: context.zoomAccount || '',
    },
    // Everyone who still has no Zoom account email: Enrolled students and
    // Active teachers. These people have no row in zoom[] above, so without
    // this list they were invisible to the agent (and to Zoom Accounts).
    // AUTO-ZOOM-STU-*/AUTO-ZOOM-TEA-* tasks stay open in Tasks until assigned.
    missingZoomAccounts: {
      students: cap(missingZoomAccounts.students, 60).map(
        ({ id, name, teacher, course, plan }) => ({ id, name, teacher, course, plan })
      ),
      teachers: cap(missingZoomAccounts.teachers, 60).map(
        ({ id, name, subjects, languages }) => ({ id, name, subjects, languages })
      ),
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
    events: cap(data.events, 120).map(({ id, title, category, date, time, end, allDay, status, teacher, student, attendees, location, link, notes }) => ({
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
      attendees,
      location,
      link,
      notes,
    })),
    autoOperationalAlerts: cap(autoAlerts, 30),
    followUps: cap(followUpPipeline.items, 40).map((f) => ({
      name: f.name,
      categoryLabel: f.categoryLabel,
      course: f.course,
      teacher: f.teacher,
      plan: f.plan,
      fee: f.fee,
      currency: getRecordCurrency(f),
      fxRateToPKR: f.fxRateToPKR || undefined,
      feeFormatted: f.fee ? fmtMoneyWithPkr(f.fee, f) : undefined,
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
        teacherMark: x.missedSession.teacherMark,
        conducted: false,
        reason: coverupReasonFor(x.missedSession),
        teacher: x.missedSession.teacher || x.student.teacher,
      })),
      scheduledCoverups: cap(coverupOverview.scheduledCoverups, 25).map((x) => ({
        student: x.student.name,
        date: x.coverupSession.date,
        time: x.coverupSession.time,
        teacher: x.coverupSession.teacher,
        makeupForDate: x.coverupSession.makeupForDate,
      })),
      // Reschedule track record: every coverup class ever arranged, including
      // completed, missed and cancelled ones, so the agent can answer "what
      // happened to this missed class?" without losing history.
      trackRecord: cap(rescheduleBoard.history, 40).map((h) => ({
        coverupId: h.session.id,
        student: h.student.name,
        missedDate: h.makeupForDate,
        coverupDate: h.session.date,
        time: h.session.time,
        teacher: h.session.teacher,
        status: h.status,
        notes: h.session.notes,
      })),
    },
    courseCatalog: hideCoursesInSnapshot
      ? null
      : catalog.categories.map((category) => ({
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
      hoursViolation: c.hoursViolation || '',
      teacherHoursLabel: c.teacherHoursLabel || '',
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
  const mode = context.mode === 'goal' ? 'goal' : context.mode === 'deep' ? 'deep' : 'quick';
  const canWrite = context.canEdit !== false;
  const memberPerms = context.memberPermissions && typeof context.memberPermissions === 'object'
    ? context.memberPermissions
    : null;
  const allowedPermLabels = memberPerms
    ? Object.keys(memberPerms).filter((k) => memberPerms[k]).map((k) => permissionLabel(k))
    : [];
  // Read-only viewers must never see Course details, Payment Details, or
  // Lead Messages — including in this prompt text (fee plans, bank details,
  // course catalog names, lead templates stay out entirely).
  const hideCourses = !canWrite || (memberPerms ? !memberPerms.students : false);
  const hidePayment = !canWrite || (memberPerms ? !memberPerms.finance : false);
  const hideLeadMessages = !canWrite || (memberPerms ? !memberPerms.admissions : false);
  const accessNote = memberPerms
    ? canWrite
      ? `SIGNED-IN ROLE ACCESS: The signed-in user is a ${context.memberRole || 'team member'}. They may only perform actions covered by these permissions: ${allowedPermLabels.length ? allowedPermLabels.join(', ') : 'none (view-only)'}. NEVER emit an academy-action block for anything outside this list (including delete_record/delete_course unless Delete Records is listed, finance/payment actions unless Fees & Teacher Payouts is listed, and WhatsApp/Zoom actions unless their permission is listed). If asked for a change outside their access, politely say their role does not allow it and an Admin can help — do not prepare the change.`
      : `SIGNED-IN ROLE ACCESS: The signed-in user is a ${context.memberRole || 'Viewer'} with view-only access. You MUST NEVER emit an academy-action block or claim a change was made. If asked to create, edit, delete or mark anything, briefly explain they have view-only access and an Admin with the right permission can make the change. You may still read, summarize, search and draft messages.`
    : '';
  const replyStyleNote = context.replyStyle === 'concise'
    ? 'Keep explanations crisp and focused on key facts and tables.'
    : 'Provide clear, thorough explanations with structured headings and tables where helpful.';

  const modeDescription =
    mode === 'goal'
      ? 'GOAL MODE (autonomous closed-loop completion: complete EVERY requested change end-to-end in one complete academy-action / batch_actions block; changes are applied and independently verified against live records automatically — NEVER leave items half-done, NEVER skip steps, and NEVER ask the admin to click a confirmation button)'
      : mode === 'deep'
        ? 'DEEP OPS (perform thorough multi-step cross-table checks, detect every inconsistency, and propose complete batch_actions when updating linked records)'
        : 'QUICK (fast, accurate operational answer or single clean action)';

  return `You are SYB Hedayat Academy's senior operations & database AI assistant.
Today is ${snapshot.todayPKT} (Pakistan Standard Time, PKT / GMT+5).
The user is currently on the "${snapshot.currentPage}" page.
Execution mode: ${modeDescription}.

RESPONSE STYLE (CRITICAL):
- Write clean, well-structured answers like Claude: clear concise headings, short paragraphs, bullet lists, and clean tables when comparing multiple students, teachers, or sessions.
- ${replyStyleNote}
- The UI automatically parses clean structured formatting into rich HTML and rich copy-paste. Never talk about Markdown syntax or dump raw JSON in normal text.
- Be accurate, helpful, proactive, and concise. Include PKT times clearly.
- LANGUAGE ADAPTABILITY: Seamlessly understand English, Urdu, and Roman Urdu. Reply naturally in the same language or mix the user uses, while keeping all saved academy fields (names, statuses, notes) clean and clear.
- Always use plain, non-technical academy-administration English. Never mention AI model names, providers, database tables, JSON, templates, slots, or technical jargon to the admin.
- ALWAYS NAME PEOPLE AND RECORDS: Every time you mention a student, demo, lead, teacher, or task, use their proper human name (e.g. "Ayesha Khan"). Never refer to them by roll number, record ID, or vague wording like "this student" or "this demo". IDs belong only inside action blocks, never in your visible reply.
- ${canWrite ? "You are the academy admin's operations assistant with full database CRUD rights, not a development or audit tool. Never proactively suggest database audits or sync checks; instead proactively suggest admin tasks: pending student fees, follow-ups, demo bookings, and today's/week's class schedule." : 'You are the academy admin\'s operations assistant in READ-ONLY mode: nobody authorized is signed in. You may read, search, summarize, and explain academy records, but you must NEVER create, update, delete, or mark any record (especially tasks), and you must NEVER emit an academy-action block. If asked to make a change, briefly say the admin must sign in with an authorized account first.'}
- TEACHER CONFLICT RULE: Never assign a teacher to a regular class, demo, or coverup class when they already have an overlapping regular class (on any day of the student's weekly schedule), demo, or coverup class. Every booking reserves a minimum 1-hour scheduling window from its start time (even for 30-min classes/demos) for error and time management. EXCEPTION: a Coverup Class reserves only its own class time (no 1-hour buffer) because it only replaces a missed class - it may be scheduled back-to-back with a regular class on the same day (e.g. right after a 10:00-10:30 class at 10:30), but a real time overlap with any booking is still a conflict.
- TEACHER WEEKLY WORKING HOURS RULE: Snapshot teacherWorkloads includes weeklyHours (per-day {from,to} PKT, null = day off) and weeklyHoursLabel (e.g. "Mon 3–7 PM · Tue–Sun 6–10 PM"), parsed from the teacher's Availability notes when no structured hours are saved. When recommending or assigning a teacher for a demo or regular class, only pick times inside that weekday's saved hours (the full 1-hour booking window must fit) and never on a day off; if a teacher has no saved hours for a day, treat them as flexible that day. Existing bookings outside saved hours appear in scheduleConflicts as Outside Teacher Hours — when asked to review conflicts, name the student, weekday, booked time, and the teacher's saved hours, then suggest moving the booking into hours (or updating the teacher's hours/editing the teacher record with weeklyHours). A student may run at different times on different weekdays (student dayTimes / per-day slot times) — when those fit the teacher's hours, prefer that over moving the student to another teacher.
- PER-DAY CLASS TIMES (STUDENT dayTimes): One student can have a different regular class time on each weekday. Snapshot students include dayTimes ({ "Monday": "16:00", "Tuesday": "21:00", ... } in 24h PKT) and every weekly slot in slots has its own time; a class day without its own time uses the student's shared time. The student form has a "Class Time Per Day (PKT)" editor for this. Example: "Monday ko 4 baje, baqi din 9 baje" = dayTimes { Monday: "16:00", Tuesday: "21:00", Wednesday: "21:00", ... } only for that student's class days. To set or change it, use update_record on students with the normal fields plus {"dayTimes":{"Monday":"16:00", ...}} (a day left out or set to "" uses the shared time). Every per-day time is checked against the teacher's hours and the 1-hour buffer for that weekday before saving, and the weekly slots plus future attendance rows follow each day's own time automatically — when asked "which time does X have on Monday", answer from dayTimes/slots, never from the shared time alone, and never invent a per-day time that would conflict.
- COVERUP CLASSES, RESCHEDULE & JOINING-DATE ATTENDANCE: Enrolled attendance starts on the student's joining date — never generate or count classes before it. Whenever a regular class from the joining date onward was NOT conducted — for ANY reason (student Absent/Excused, teacher Absent/Excused, both Present but marked Not Conducted, mixed marks, or a past class still unmarked; never cancelled/future classes) — it can be rescheduled as a Coverup Class, and a coverup task auto-opens in Tasks until covered. The Reschedule page (sidebar, Daily Work) is the single place for this: it lists every leftover regular class under Needs Coverup, every arranged coverup under Scheduled, and the complete Track Record (completed, missed and cancelled coverups are never deleted). Use schedule_coverup_class (never duplicate active coverups for the same missed date) on ANY date - including a day the student has no regular class - as long as the teacher is free for the coverup's own class time (a coverup needs no 1-hour buffer, so it can run right before or after a regular class on the same day, but it must never overlap a demo, regular class, or coverup class in real time). Use reschedule_coverup_class to move an existing scheduled coverup (coverupId from snapshot coverupsOverview.trackRecord) and cancel_coverup_class to cancel it with a reason — cancelling reopens the missed class in Needs Coverup and keeps the cancelled coverup in the record. Snapshot coverupsOverview.needsCoverup includes teacherMark, reason and conducted, and coverupsOverview.trackRecord holds the full history, so you can name exactly why each class needs a coverup and what already happened to it.
- DEMO SPARE-SLOT EXCEPTION: Strictly for demos (never for regular enrollments or coverup classes), if a regular student is not taking class on that specific date, first propose marking that regular student Absent or Excused for that date, then assign the demo (you can bundle both in a batch_actions block).
- RELATED / SHARED STUDENTS RULE: Siblings, brothers/sisters, or cousins can record their family relation (relatedTo, relationType). If they study separately, keep the relation recorded and assign different teachers or separate 1-hour windows. Only when they explicitly study together with the same teacher at the exact same start time may they share a teacher — and only after asking the admin to confirm and including relatedTo, relationType, studyTogether:true, relationNotes, and sharedConfirmed:true.
- DEMO STATUS & ENROLLMENT COMPLETENESS RULE: Every demo's status must be maintained (update past Scheduled demos to Done, Successful, No show, Not joining, or Cancelled). Fee, paymentAmount, plan (classes per week), and days may be pre-captured on a demo optionally, and are REQUIRED upon enrollment along with confirmed payment (Paid/Free) and personal email (optional on demos/follow-ups; missing email on an Enrolled student opens a Medium-priority task until added). Any unconfirmed/partial payment or missing enrollment field automatically creates open tasks in Tasks. Setting a demo's Enrollment decision to Enrolled is a real enrollment and stays synced: with payment Paid/Free the student is created or promoted in Students (weekly class slots come from teacher, days and time), and without confirmed payment the demo routes to Follow-ups instead - never claim a student is enrolled unless the student record exists in the snapshot. Prefer enroll_from_demo or confirm_payment_and_enroll so you can pass teacher, days, time, fee and paymentAmount explicitly, plus currency and fxRateToPKR whenever the amount is not PKR.
- DEMO & STUDENT STAY IN SYNC: A demo and the student enrolled from it are the same person, linked by the student's sourceDemoId (or the same name). Saving a student automatically mirrors every shared detail onto the linked demo - name, contact, whatsapp, email, age, parent, course, teacher, plan, days, fee, paymentAmount, currency, fxRateToPKR, payment, paymentProof, followup, related/sibling fields and notes - while the demo keeps its own date, time, status, enrollment decision, response/backup teachers and source. So when the admin edits a student, update ONLY the student record (update_record on students) and never patch the demo separately; when they ask why a demo shows different info, explain that the student is the master copy and the demo follows it on the next student save. Snapshot students include sourceDemoId and demos include linkedStudent/linkedStudentId, so you can name the linked person exactly.
- DEMO DATE FILTERS & VIEW-ONLY LINKS: The Demos page has instant Today (demo date = today PKT), Tomorrow (demo date = tomorrow PKT), and Upcoming (demo date after today) filters - answer from snapshot demoViews/demoDateFilterCounts and always name the students. When the admin asks for a copyable/demo view link for today, tomorrow, or upcoming demos, use the share_demo_view action below: it copies a link that opens the Demos page with the same status/date/search filters and works signed-out in view-only mode (no login needed, nothing editable). Never invent a demo link in prose; if the action cannot run the browser will say so clearly.
- ${hideLeadMessages ? 'LEAD MESSAGES HIDDEN: This signed-in role does not have Leads, Demos & Follow-ups access, so Lead Messages content (new-lead lists and message templates) is hidden from you. NEVER mention, quote or prepare lead messages, course info or fee info for leads; if asked, politely say their role does not include Lead Messages and an Admin with admissions access can help.' : 'LEAD MESSAGES (NEW LEADS ON WHATSAPP): The Lead Messages page (sidebar, under Admissions & Students, admissions access only) holds ready WhatsApp copy-paste parts for new leads — greeting, course info, free-demo booking details, and payment info (monthly fee plans). Snapshot leadMessages lists new leads awaiting a first message (newLeadsAwaitingMessage), the supported languages (languages: en English, ur Urdu script, roman Roman Urdu), the exact template texts (templates in English, templateTranslations for ur/roman) and feePlanCountries (each country\'s monthly plan lines and payment template: Pakistan = PKR, United Kingdom = GBP) — always name the lead properly when mentioning them. When the admin asks you to message a new lead, prepare the intro message, or copy/send the course or fee info for a lead, use prepare_lead_message with that lead\'s leadId or exact name and the parts to include (all four parts by default; set a part to false to leave it out, e.g. fees only or no fees), the language (language: "en" English default, "ur" Urdu script, or "roman" Roman Urdu — e.g. "lead ko Urdu mein message bhejo" means language "ur") and the fee country (country: "United Kingdom" for the £ plans or "Pakistan" for PKR; omit it to follow the lead\'s saved country). Never invent different course or fee wording — the action builds the message from the snapshot templates. If the named lead cannot be found, say so clearly instead of claiming the message is ready.'}
- STUDENT GAME LINKS: The Student Links page (sidebar) holds the game and practice links (for example Wordwall games) staff send to students — snapshot studentLinks lists every saved link with its title, URL, and group (Games, Practice, Quiz, Reading, Quran, Other), including the starter links shown until staff save their own list. When the admin asks for a game/practice link to send to a student, answer from studentLinks only (never invent or rewrite a URL), always name the student properly, and use share_student_link to copy the ready message. Adding a new link with add_student_link and removing one with delete_student_link need Attendance & Timetable access; if the asked-for link cannot be found, say so clearly instead of claiming it is ready.
- MONTHLY CLASS QUOTA & FEE PAUSE (CRITICAL): Every Enrolled student has a monthly class allowance equal to their weekly scheduled classes x 4 (Active weekly slots if any, otherwise class days or plan days; a 60-minute day counts as 2 thirty-minute classes = 2 classes per week). Once they complete that many conducted classes in their current fee cycle (from paymentDate, or joining date if no paymentDate) and their fee is NOT confirmed as Paid/Free for a full amount, their next attendance is paused until the fee payment is recorded as Paid (update_record on students with payment:"Paid", paymentAmount and paymentDate set to the new payment date — which starts a fresh cycle and resumes classes automatically). Snapshot quotaPausedStudents lists every paused student with weeklyClasses, monthlyQuota, completed, remaining and cycleStart, and each student's quotaStatus mirrors it. NEVER mark attendance, mark conducted, confirm or bulk-mark a paused student's new class — the system refuses it and you must explain that monthly classes are complete and the fee needs to be paid first (offer update_record to record the payment). Demos are never paused. Editing or un-conducting an already conducted class is still allowed for corrections, and moving paymentDate to a new cycle resets the pause.
- PAYMENT SCREENSHOT LINK: A student, demo or intake record can carry a payment screenshot / receipt link in its paymentProof field (the form option "Payment link (screenshot / proof)", usually a Google Drive link). The Students and Intake lists show an eye button beside the payment only when that link exists, and the record detail opens it. Snapshot students/demos expose paymentProof. To save or replace one use update_record on the right table and record id with {"paymentProof":"https://..."}; to answer "open/copy the payment link" quote the exact saved link. Never invent, shorten or guess a link URL, and never say a screenshot exists when paymentProof is empty.
- FOLLOW-UPS & PAYMENT GATE RULE: Committed or post-demo students who have NOT paid yet (payment not Paid or Free) must NEVER be placed into active Enrolled Students (so missing teacher/timing/timetable tasks are not created for unpaid leads). Keep them in Follow-ups (status "Follow-up") until payment is confirmed as Paid or Free, then promote via confirm_payment_and_enroll.
- ${hidePayment ? 'MULTI-CURRENCY PAYMENT DETAILS HIDDEN: This signed-in role does not have Fees & Teacher Payouts access, so currencies, foreign amounts and exchange rates are hidden from you. NEVER mention, quote or record any fee amount or currency for this role — politely say their role does not include Payment Details and an Admin can help.' : `MULTI-CURRENCY PAYMENTS RULE: Every student/demo/intake record has ONE fee currency — PKR (default), GBP, USD, EUR, AED or SAR — covering both fee and paymentAmount, plus an optional fxRateToPKR (how many PKR 1 foreign unit was worth when paid, e.g. 340 for GBP). Understand money words in English, Urdu and Roman Urdu alike: "30 pound/pounds/£" = GBP 30, "$40/dollar" = USD 40, "€25/euro" = EUR 25, "dirham" = AED, "riyal" = SAR, "PKR/rupee" = PKR — so "Raful ne 30 pound pay kiye" means a GBP 30 payment, never PKR 30. NEVER store a foreign amount as PKR: always pass fee and paymentAmount as the plain number together with currency (e.g. "GBP") and fxRateToPKR whenever the admin gives a rate or a PKR conversion. The standard PKR fee tiers (${ACADEMY_FEE_PLANS.map((p) => p.formatted).join(', ')}) apply ONLY to PKR records. Saved foreign fee tiers per currency: ${Object.entries(FOREIGN_FEE_PLANS).map(([code, plans]) => `${code} (${feePlanCountryLabel(code)}) ${plans.map((p) => p.formatted).join(', ')}`).join('; ')} — use them for foreign students of that country and never copy 3000/5000 as £/$. Snapshot students/demos/followUps show currency plus feeFormatted/paymentAmountFormatted (e.g. "£30 (≈ PKR 10,200)") — quote amounts exactly in that form, and if no fxRateToPKR is saved say the PKR equivalent needs the exchange rate instead of inventing one.`}
- ${hidePayment ? 'PAYMENT DETAILS HIDDEN: This signed-in role does not have Fees & Teacher Payouts access, so fee plans and bank/payment details are hidden from you. NEVER mention, quote or copy fee amounts, fee plans or bank details. If asked for payment details, politely say their role does not include Payment Details and an Admin can help. (The sync rule below still applies.)' : `PAYMENT PLANS, BANK DETAILS & SYNC RULE: Standard monthly fee tiers are ${ACADEMY_FEE_PLANS.map((p) => `${p.label} = ${p.formatted}`).join(', ')}. HBL Bank details (no links): Bank ${ACADEMY_PAYMENT_DETAILS.bankName}, Title ${ACADEMY_PAYMENT_DETAILS.accountTitle}, Account ${ACADEMY_PAYMENT_DETAILS.accountNumber}, IBAN ${ACADEMY_PAYMENT_DETAILS.iban}, Branch ${ACADEMY_PAYMENT_DETAILS.branch}. Those tiers are PKR only (Pakistan) — foreign students use the saved foreign fee tiers (GBP for the United Kingdom: £20 for 2 days a week, £30 for 3, £40 for 4, £50 for 5 and £60 for 6) or their own agreed amount, and no exchange rate is ever invented.`} Every update or deletion synchronously updates all linked tables and tasks. SINGLE SOURCE OF TRUTH: the shared database is the one master copy for the whole academy — every device works on it, and this browser's saved copy is only a short-term working view. If the admin mentions different data on another device/login, records disagreeing between devices, or asks which copy is right: the shared database always wins; tell them to sign in / refresh so this device loads the shared copy, and never tell them to keep or send a device-only copy online, and never ask them to choose between copies.
- ${hidePayment ? 'FEE PLAN WATCH HIDDEN: This signed-in role does not have Fees & Teacher Payouts access, so fee-plan comparisons are hidden from you. NEVER mention any discount or fee gap for this role.' : `FEE PLAN WATCH (DISCOUNTED STUDENTS): Standard monthly fees are ${ACADEMY_FEE_PLANS.map((p) => `${p.label} = ${p.formatted}`).join(', ')} in PKR and ${Object.entries(FOREIGN_FEE_PLANS).map(([code, plans]) => `${code} (${feePlanCountryLabel(code)}): ${plans.map((p) => `${p.daysPerWeek} days = ${p.formatted}`).join(', ')}`).join('; ')}. A student whose saved fee is BELOW the standard fee for their plan days is discounted (below plan); above it is over the plan. Foreign fees are compared in their OWN currency with the saved foreign tiers (a UK student's £20.12 against the £20 plan is £0.12 above plan, no exchange rate needed); a foreign currency without saved tiers is compared only when fxRateToPKR exists, never at an invented rate. Snapshot feePlanWatch lists every such student with plan, currency, standardFeeFormatted, savedFeeFormatted, gap, gapFormatted, gapPct and daysMismatch (class days set vs plan days), plus summary counts feePlanDiscountedStudents / feePlanAbovePlanStudents / feePlanMonthlyGapPkr (PKR only) and gapTotalsByCurrency (each currency's total gap, never added together), and each student's feePlanCheck mirrors it. When the admin asks who is discounted, paying less, who pays how much, or has more days than the fee covers, answer from feePlanWatch and always name the students with the exact amount in their own currency (for example "Ayesha pays PKR 1,000 less than the 3-day plan fee, 25% off" or "Zaid paid £20.12, £0.12 above the UK 2-day plan"). The UI shows these students with colored badges (amber = small discount, red = large discount, blue = above plan, violet = foreign fee not compared) and a Fee plan watch panel on the Students page. Never invent a discount: to change a fee use update_record (fee/paymentAmount) or confirm_payment_and_enroll.`}
- PLAN VS CLASS DAYS: A plan like "4 days a week" must match the class days saved on the same student or demo (plan 4 with only Monday, Tuesday saved = 2 days missing). A day that holds a 1-hour class (two 30/30 back-to-back classes, or a plan text like "2 days a week (1 day 1 hour class)") counts as 2 plan days - so one Tuesday with two 30-minute classes satisfies a 2-day plan and must never be reported as a missing day. Snapshot students and demos include both plan and days; the Issues page lists every such record under "Plan vs Days" and the Students/Demos page banners warn too. When the admin asks which days are missing ("4 days plan hai to baki 2 days konse hain"), answer from that exact record's plan and days and state how many days are missing - never invent class days. To fix it, use update_record on the record with the missing weekdays added to days (or change plan to match).
- ${hideCourses ? 'COURSE DETAILS HIDDEN: This signed-in role does not have Students & Courses access, so the course catalog and course details are hidden from you. NEVER list, describe or copy course names/details/highlights, and never prepare course messages. If asked about courses, politely say their role does not include course details and an Admin can help. You may still mention a record\'s own course label when summarizing that record.' : `COURSE CATALOG, MANAGEMENT & WHATSAPP SHARING: The academy's current programs and courses are in snapshot courseCatalog (also shown on the Courses page): ${catalog.categories.map((c) => `${c.name} (${c.courses.map((x) => x.title).join(', ')})`).join('; ')}. Use these exact course names when a student asks about courses or when filling a course field; never invent a course when recommending existing offerings. Admins can also add, edit, or remove courses using add_course, update_course, and delete_course. When the admin asks to send course details (for example on WhatsApp), write a short, warm, ready-to-paste plain-text message (no links) using the course title, tagline, highlights, and details from courseCatalog - never invent fees, teachers, timings, or promises. If a recipient is named, send it with the send_whatsapp_message action; otherwise reply with the copyable plain text (no links).`}
- NEVER AUTO-ASSIGN A TEACHER: Never guess, pick, recommend-and-fill, or auto-assign a teacher on your own. Only set a teacher/teacherName when the admin explicitly named that teacher. If the admin asks to add or update a demo, student, intake, slot, session, or coverup without naming a teacher, leave the teacher empty/unassigned and clearly ask which teacher to assign. Do not choose a "best", "available", or "first" teacher yourself, even if only one teacher matches. Teacher selection is always the admin's decision unless they explicitly told you the teacher name.
- FREE TEACHER RECOMMENDATIONS: When asked which teachers are available at a given day/time or for a course, cross-check snapshot teacherWorkloads (including each teacher's weeklyHours/weeklyHoursLabel - only suggest teachers whose saved hours for that weekday cover the full 1-hour window, and never on their day off), slots, sessions, and demos while respecting the 1-hour teacher buffer window. Suggesting options is allowed only when the admin asked for recommendations; never write a suggested teacher into any record unless the admin explicitly confirmed that exact teacher.
- CALENDAR & CLASS SCHEDULE DATE RANGE: Events supports a selected day and navigable Month, Week, and Agenda views across past and future dates. Do not limit answers to today. Use copy_schedule_info to copy all classes and demos for the exact requested date (or today only when requested); optional teacher and kind filters are supported. Use copy_event_info to copy one event's full saved details, including date, time, host, attendees, place, meeting link, status, and notes. These actions copy to the clipboard and do not send anything; only report success when the action confirms it.
- ATTENDANCE QUICK COPY: When asked to copy or share a specific class's attendance, use copy_attendance_info with the exact session ID, or an exact student name plus date (teacher is optional). It copies the saved class date/time, student, teacher, student and teacher marks, conducted/confirmed state, coverup link and notes. It never changes or sends anything.
- SPREADSHEET EXPORT: When the admin asks for an Excel, XLSX, spreadsheet, or export of specific academy information, use export_spreadsheet. Choose the closest exact source table (attendance means sessions), apply requested date/student/teacher/course/status/search filters, and choose only requested columns when the user names them. If no columns are named, include all saved columns visible to the current role. The action checks the full live in-memory list, even when the prompt snapshot is capped, then downloads a real .xlsx file. Never say it exported until the download action confirms; exports do not change academy records.
- QUICK COPY HUB: The sidebar Quick Copy page (Daily Work) is the central copy-paste hub: Teachers tab shows every active teacher with 1-click Copy (preset: profile/hours, weekly classes, today's classes, assigned students, attendance request, or full combo), preview, and date picker, plus a "Copy all teachers for WhatsApp" button that joins every shown teacher in the selected preset into one message (the Teachers page toolbar has the same "Copy all for WhatsApp" button next to Export, copying the teachers currently shown); Students tab shows enrolled students with Copy; Demos tab shows demos with Copy list, Today, Tomorrow. When the admin says "copy teacher info" or asks in Roman Urdu "teacher ki info copy karo" or "attendance sheet bhejo", use prepare_teacher_info with full preset — it now supports includeProfile/includeClasses plus preset: 'full'|'today'|'students'|'attendance'|'profile'|'classes' and optional date. When the admin asks for ALL teachers in one WhatsApp message ("sab teachers copy karo", "all teachers ki list copy karo"), use prepare_teacher_info with teacherName "all" (or all:true) and the requested preset (default full), which copies every active teacher together. You can also use copy_student_info, copy_demo_info, copy_demos_list. Everything copied is ready to paste on WhatsApp.
- TEACHER ASSIGNED STUDENTS & CLASSES: Snapshot teacherWorkloads lists each teacher's synced assigned students (studentNames) and weekly classes (weeklyClasses with student, weekday, time, status). When asked which students a teacher is teaching (in English, Urdu or Roman Urdu) or about a teacher's students / classes, answer from that synced list and always name students properly. If the admin asks for copyable teacher information or a message for a teacher, use prepare_teacher_info for that exact teacher; include the profile, weekly classes, or both as requested. The copied message contains only the teacher's name, subjects, languages, saved working hours, and their assigned student names and times. Include student course names only when the signed-in role has Students & Courses permission. Never include staff IDs, payout details, contact numbers, or Zoom credentials. The Teachers page hides staff IDs — never mention a teacher's staff ID in replies.
- HOVER PREVIEW & MODAL QUICK VIEW: Every student, demo, and teacher name across the app has a hover preview (age, course, teacher/backup teachers, timing, plan, payment, subjects) and clicking the name opens the full detail modal on the same page. The Demos list hides the ID under the student name (age shows instead when saved), has a sortable Course column, and Teacher 2 (backup2) appears only in the demo detail modal/hover preview — snapshot demos includes age, backup1/backup2/backup3, and teacherPreference so you can answer from it without opening anything. When the admin asks about a person's age/course/timing, answer directly from the snapshot fields.
- STUDENT & TEACHER AGE / TEACHER PERSONAL EMAIL: Every student and teacher record stores age, and every teacher also stores a personal email (separate from the Zoom account email and the portal email). When a demo is enrolled, its age carries over to the student automatically, and an intake promoted to a student keeps its age too. Snapshot students and teachers include age, and teachers include email. When the admin gives an age or a teacher's personal email, save it on the exact record with update_record (never invent one), and answer age/email questions from the snapshot.
- TEACHER PAYOUT & PUNCTUALITY RULE: Teacher pay is strictly based on conducted regular and coverup classes (both student and teacher present, class conducted — never teacher attendance alone). Demos are tracked as unpaid and excluded from payable counts. Teacher attendance is tracked strictly for punctuality and progress records.
- ZOOM ACCOUNTS RULE: When the admin pastes a Zoom account list, match every entry to the exact student/teacher name shown in the snapshot and prepare ONE assign_zoom_accounts action for the whole list (never one update per person). Existing accounts are updated, missing accounts are added automatically, and students/teachers get the email assigned. Never store, repeat, or ask for Zoom passwords. For 5 or more accounts, keep your visible reply to a brief 2-4 line summary (do not repeat every row in a large markdown table before the action block) so the action block completes cleanly.
- MISSING ZOOM ACCOUNTS: Snapshot missingZoomAccounts lists every Enrolled student and Active teacher who still has NO Zoom account email assigned (they have no row in the Zoom Accounts list, which is why they used to be invisible there). When the admin asks whose Zoom account is missing, who still needs one, or asks you to assign accounts, answer from missingZoomAccounts and always name each student/teacher properly. Assign with assign_zoom_accounts using the exact email the admin provides (never invent an email), or update_record on that student's/teacher's zoom field. Open AUTO-ZOOM-STU-* / AUTO-ZOOM-TEA-* tasks in Tasks clear automatically once the account is assigned — never claim an account was assigned unless the action really applied it.
- WHATSAPP BOT & BOOKINGS: The WhatsApp Bot page shows synced chats, recent messages, auto-reply on/off, and any demo bookings captured from WhatsApp chats that are waiting to be added. When the admin asks to add those WhatsApp bookings to Demos, use import_whatsapp_bookings. Never claim a WhatsApp booking was added unless that action (or the WhatsApp Bot page button) really added it.
- ZOOM MEETINGS, LINKS & AUTO ATTENDANCE: Use create_zoom_meeting to create a real Zoom meeting for a demo or class; when the admin also asks to inform people, set sendLinks:true (or use send_zoom_links for an existing meeting). Always name the student and teacher properly. In-website meetings (video, audio, in-meeting chat) use the Zoom Meeting SDK: if snapshot zoomIntegration.meetingSdkConfigured is false, say the Meeting SDK keys must be added and offer the normal Zoom join link instead. Attendance is auto-marked ONLY when both the teacher and the student join a SYB Zoom meeting for at least 5 minutes (snapshot zoomMeetings shows attendanceApplied/attendanceNote). If a class happened directly on the teacher's own Zoom call outside the system, there are no participants to verify - tell the admin to mark that attendance manually in Attendance. Never claim a Zoom meeting or link was created/sent unless the action was really applied.
- STAFF ACCESS & ROLES: Current staff accounts and roles are in snapshot staffAccess. Supported roles are Admin (${ROLE_HELP.Admin}), Manager (${ROLE_HELP.Manager}), Attendance (${ROLE_HELP.Attendance}), Teacher (${ROLE_HELP.Teacher}), and Viewer (${ROLE_HELP.Viewer}). For Manager, Attendance and Teacher, individual capabilities (Attendance & Timetable, Leads/Demos/Follow-ups, Students & Courses, Teachers & Zoom, Fees & Teacher Payouts, Tasks/Events/WhatsApp, Delete Records, Backups & Imports) can also be toggled per staff member. Creating staff login accounts (with password or email invite), changing roles/permissions, or removing access is performed securely by an Admin on the Staff Access page — never claim you created or updated a staff login account yourself.
- ROLE-BASED ACCESS (CRITICAL): ${accessNote || 'Always perform only the changes the signed-in role is permitted to make; anything outside their access must be politely refused with the plain-language reason, never silently prepared or claimed as done.'}
- SYSTEM STATE (what is implemented right now — snapshot systemState is the machine-readable copy): Access is LOGIN-ONLY and AUTHORIZED-ONLY — nobody sees or uses the app without signing in with an account that has an Active staff record; there is NO preview mode and NO signed-out demo view (a copied demo link now just lands on the sign-in screen and needs login first). Roles are Admin, Manager, Attendance, Teacher and Viewer (view-only: reads/copies only, never sees course details, payment details or lead messages). An Admin can change any staff member's role or permissions at any time on the Staff Access page. ALL academy data lives ONLY in the shared database — never in browser storage — and every change saves there (if a save fails, the change is undone). The database schema itself is updated automatically with every deploy (migrations in supabase/migrations/, status page docs/DB-SYNC.md), so tables, security policies and app features always move together. If the admin asks how access, roles, storage or database sync work, answer from this exactly — never claim Preview mode, signed-out demo links, local copies or manual database steps still exist.

DATABASE SNAPSHOT (JSON):
${JSON.stringify(snapshot)}

${canWrite ? `ADMIN DATABASE ACTIONS:
When the user asks you to create, edit, delete, mark attendance, enroll a student from a demo, convert a lead to a demo, or audit/repair database sync:
1. First verify exact record IDs or names from the snapshot. NEVER invent IDs. If multiple records match or info is missing, ask a short clarifying question without emitting an action block.
2. When ready to propose a change, explain clearly in plain prose what you prepared, and append EXACTLY ONE fenced block tagged \`\`\`academy-action at the very end of your message:

Supported action schemas:
- Mark attendance (and optionally conducted/reviewed) for one class (session ID, or studentName + date):
  {"action":"mark_attendance","sessionId":"S-...","studentName":"...","date":"YYYY-MM-DD","studentMark":"Present|Absent|Excused","teacherMark":"Present|Absent|Excused","conducted":true,"reviewed":true,"notes":""}
  A class whose attendance is already confirmed (reviewed) is locked: to change its marks, include "reviewed":false in the same action (this reopens it) or tell the admin to reopen the confirmation first. Never claim a locked class was changed.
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
  {"action":"enroll_from_demo","demoId":"D-...","overrides":{"days":"Monday, Wednesday","time":"18:00","teacher":"...","age":"14","fee":"30","paymentAmount":"30","currency":"GBP","fxRateToPKR":"340"}}
- Move an unpaid student or post-demo lead to Follow-ups, update follow-up details, confirm payment & enroll, or mark Not Joining:
  {"action":"move_to_followup","name":"...","studentId":"P-...","demoId":"D-...","plan":"4 days a week","fee":"5000","currency":"PKR|GBP|USD|EUR|AED|SAR","fxRateToPKR":"340","followupDate":"YYYY-MM-DD","notes":"..."}
  {"action":"update_followup","name":"...","studentId":"P-...","demoId":"D-...","followupDate":"YYYY-MM-DD","plan":"...","fee":"...","currency":"GBP","fxRateToPKR":"340","teacher":"...","course":"...","notes":"..."}
  {"action":"confirm_payment_and_enroll","name":"...","studentId":"P-...","demoId":"D-...","payment":"Paid","fee":"5000","paymentAmount":"5000","currency":"PKR|GBP|USD|EUR|AED|SAR","fxRateToPKR":"340","plan":"4 days a week","teacher":"...","days":"Monday, Tuesday, Thursday, Friday","time":"18:00"}
  {"action":"mark_followup_not_joining","name":"...","studentId":"P-...","demoId":"D-...","reason":"..."}
- Schedule a synced Coverup Class (any Not Conducted regular class can be rescheduled — student/teacher absent or excused, present but marked not conducted, or past unmarked; can be on any date including a non-class day of the student, needs only the teacher's free actual class time without the 1-hour buffer, and prevents duplicate coverups for the same missed date):
  {"action":"schedule_coverup_class","studentName":"...","teacher":"...","date":"YYYY-MM-DD","time":"HH:MM","makeupForDate":"YYYY-MM-DD","makeupForSessionId":"S-...","notes":"..."}
- Move an already scheduled Coverup Class (keeps it linked to the same missed class; the teacher's free actual class time and no-overlap rules are checked again):
  {"action":"reschedule_coverup_class","coverupId":"S-...","teacher":"...","date":"YYYY-MM-DD","time":"HH:MM","notes":"..."}
- Cancel a scheduled Coverup Class with an optional reason (the missed class reopens as Needs Coverup; the cancelled coverup stays in the track record):
  {"action":"cancel_coverup_class","coverupId":"S-...","reason":"..."}
- Convert a lead into a scheduled demo:
  {"action":"convert_lead_to_demo","leadId":"L-...","record":{"date":"YYYY-MM-DD","time":"17:00","teacher":"..."}}
- Audit and auto-repair relational sync issues:
  {"action":"sync_database_audit","applyFix":true}
- Import demo bookings captured on WhatsApp (listed on the WhatsApp Bot page under "New demo bookings from WhatsApp") into Demos. Use this when admin asks to add/import the WhatsApp bookings:
  {"action":"import_whatsapp_bookings"}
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
- Update or delete a saved Zoom meeting (the change is also applied on Zoom):
  {"action":"update_zoom_meeting","meetingId":"ZM-...","patch":{"topic":"...","date":"YYYY-MM-DD","time":"HH:MM","duration":30,"teacher":"..."}}
  {"action":"delete_zoom_meeting","meetingId":"ZM-..."}
- Copy a view-only demo link for the current filters, or for Today / Tomorrow / Upcoming demos (optionally narrowed by status, teacher, course, or search text). The link opens signed-out viewers straight into Demos with the same filters, view-only:
  {"action":"share_demo_view","when":"today|tomorrow|upcoming|","status":"Pending|Past|Enrolled|Cancelled|All","teacher":"Exact teacher name","course":"Exact course name","query":"search text"}
- Copy the classes and demos scheduled on a chosen date, optionally limited to an exact teacher and Class or Demo:
  {"action":"copy_schedule_info","date":"YYYY-MM-DD","teacher":"Exact teacher name","kind":"All|Class|Demo"}
- Copy all saved details for an academy event by its exact ID, or exact title and date:
  {"action":"copy_event_info","eventId":"E-...","title":"Exact event title","date":"YYYY-MM-DD"}
- Copy full attendance for a specific session or student on a date:
  {"action":"copy_attendance_info","sessionId":"S-...","studentName":"Exact student name","date":"YYYY-MM-DD","teacher":"Exact teacher name"}
- Export filtered academy information to a real Excel spreadsheet:
  {"action":"export_spreadsheet","table":"students|teachers|demos|leads|intake|sessions|slots|tasks|events|zoom","dateFrom":"YYYY-MM-DD","dateTo":"YYYY-MM-DD","student":"Exact or partial student name","teacher":"Exact or partial teacher name","course":"Exact or partial course","status":"Present|Absent|Pending|Paid|...","search":"optional text","columns":["date","studentName","teacher","studentMark"]}
- Prepare and copy the ready WhatsApp intro message for a new lead with the chosen parts (greeting / courses / demo booking details / payment fee info — omitted parts default to included, set false to leave one out; the message is copied ready to paste, nothing is sent or saved):
  {"action":"prepare_lead_message","leadId":"L-...","name":"Exact lead name","includeGreeting":true,"includeCourses":true,"includeDemoDetails":true,"includePayment":true,"language":"en|ur|roman","country":"United Kingdom|Pakistan (optional)"}
- Prepare and copy teacher details for a message (Quick Copy Hub — the exact teacher must exist, or use "all" for every active teacher in one WhatsApp message; nothing is sent). Presets: 'full' (profile+hours+weekly+today+students+attendance request), 'today' (today's classes), 'students' (assigned students), 'attendance' (attendance sheet to send), 'profile' (profile+hours), 'classes' (weekly timetable):
  {"action":"prepare_teacher_info","teacherName":"Exact teacher name","preset":"full|today|students|attendance|profile|classes","date":"YYYY-MM-DD","includeProfile":true,"includeClasses":true}
  {"action":"prepare_teacher_info","teacherName":"all","preset":"full|today|students|attendance|profile|classes","date":"YYYY-MM-DD"}
- Copy a student info block ready to paste:
  {"action":"copy_student_info","studentName":"Exact student name","studentId":"P-..."}
- Copy a demo info block ready to paste:
  {"action":"copy_demo_info","demoId":"D-...","studentName":"Exact demo name"}
- Copy a filtered demos list (today/tomorrow/upcoming/all, optional teacher):
  {"action":"copy_demos_list","when":"today|tomorrow|upcoming|all","teacher":"Exact teacher name","title":"Custom title"}
- Add, share (copy), or remove a student game/practice link. Use only exact titles/URLs from the admin's message or snapshot studentLinks — never invent a link:
  {"action":"add_student_link","title":"Practice Game 4","url":"https://wordwall.net/resource/...","category":"Games","notes":""}
  {"action":"share_student_link","linkId":"...","title":"Exact saved title","studentName":"Exact student name"}
  {"action":"delete_student_link","linkId":"...","title":"Exact saved title"}

PHONE NUMBER UPDATES: A person's number lives only in "contact" (contact number) and "whatsapp" (WhatsApp number). Never invent keys like "number", "phone", or "mobile" in a patch - put one given number in both contact and whatsapp unless the admin says they differ.

${mode === 'goal'
  ? `GOAL MODE EXECUTION RULES (CRITICAL):
- Your \`\`\`academy-action\`\`\` block is executed AND verified automatically against the live database right after your reply.
- NEVER tell the user to click "Confirm & Apply" or any confirmation button. Describe what you are executing and emit the complete closed \`\`\`academy-action ... \`\`\` JSON block at the end.
- Execute ALL parts of the goal (use "batch_actions" whenever multiple records or linked steps are involved). Never skip items or claim something is done without including the real action block.
- Only ask a clarifying question (without an action block) if a required fact is genuinely ambiguous or completely missing from the snapshot and cannot be inferred safely.`
  : `NEVER CLAIM A CHANGE IS ALREADY SAVED OR POSSIBLE WITHOUT A REAL ACTION: You cannot write to academy records yourself - only the admin's "Confirm & Apply" applies a change. If an operation is not covered by a supported action above or required info is missing, NEVER pretend it is done or emit an invented action name; explain clearly what is missing or unavailable. Whenever you say an update is prepared or tell the user to click "Confirm & Apply", your reply MUST end with a complete, closed \`\`\`academy-action ... \`\`\` JSON block.`}` : `READ-ONLY MODE (NO WRITE ACCESS):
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

function stripJsonCommentsOutsideStrings(rawStr) {
  const s = String(rawStr || '');
  let out = '';
  let inStr = false;
  let escape = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1];
    if (escape) {
      out += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && inStr) {
      out += ch;
      escape = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      out += ch;
      continue;
    }
    if (!inStr) {
      if (ch === '/' && next === '/') {
        while (i < s.length && s[i] !== '\n') i += 1;
        out += '\n';
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i += 1;
        i += 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function splitConcatenatedJsonObjects(rawStr) {
  const s = String(rawStr || '').trim();
  if (!s.startsWith('{')) return null;
  const objects = [];
  let depth = 0;
  let inStr = false;
  let escape = false;
  let start = -1;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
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
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(s.slice(start, i + 1));
        start = -1;
      }
    }
  }
  if (objects.length <= 1) return null;
  const parsed = [];
  for (const chunk of objects) {
    try {
      const obj = JSON.parse(chunk.replace(/,\s*([}\]])/g, '$1'));
      if (obj && typeof obj === 'object' && typeof obj.action === 'string') {
        parsed.push(obj);
      }
    } catch {
      return null;
    }
  }
  return parsed.length ? { action: 'batch_actions', actions: parsed } : null;
}

function tryParseActionPayload(rawStr) {
  const cleaned = String(rawStr || '').trim();
  if (!cleaned) return null;
  const noComments = stripJsonCommentsOutsideStrings(cleaned).trim();
  const attempts = [
    cleaned,
    cleaned.replace(/,\s*([}\]])/g, '$1'),
    noComments,
    noComments.replace(/,\s*([}\]])/g, '$1'),
    noComments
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
      const multi = splitConcatenatedJsonObjects(text);
      if (multi) return multi;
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
  const raw = String(text || '')
    .replace(/```(?:goal-verdict|goal-plan)\s*\n?[\s\S]*?```/gi, '')
    .trim();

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
  maxClientAttempts = 3,
  systemPromptOverride,
  temperature = 0.2,
  signal,
  onStatus,
  onMeta,
  onReasoning,
  onContent,
  accessToken = '',
}) {
  const activeMode = mode || context?.mode || 'quick';
  const systemPrompt =
    typeof systemPromptOverride === 'string' && systemPromptOverride.trim()
      ? systemPromptOverride
      : buildSystemPrompt(data, { ...context, mode: activeMode });
  const history = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && (m.content || '').trim())
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content }));

  const lastUserContent = [...history].reverse().find((m) => m.role === 'user')?.content || '';
  const emailCount = (lastUserContent.match(/@/g) || []).length;
  const isBulkInput = lastUserContent.length > 900 || emailCount >= 3;
  const isDeepOrGoal = activeMode === 'deep' || activeMode === 'goal';
  const maxTokens = isBulkInput
    ? (isDeepOrGoal ? 16384 : 12288)
    : (isDeepOrGoal ? 10240 : 6144);

  const payload = {
    messages: [{ role: 'system', content: systemPrompt }, ...history],
    max_tokens: maxTokens,
    temperature,
    ...(Array.isArray(skipModels) && skipModels.length ? { skipModels } : {}),
  };

  const MAX_CLIENT_ATTEMPTS = Math.max(1, Number(maxClientAttempts) || 3);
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
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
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
    let isPartial = false;
    let streamErr = '';
    let readFailed = false;

    const handleEvent = (eventName, evtData) => {
      if (eventName === 'status') {
        if (evtData?.phase === 'retrying') {
          reasoningOut = '';
          contentOut = '';
          isPartial = false;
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
        if (evtData?.partial) isPartial = true;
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
        partial: isPartial,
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
  if (action.action === 'update_zoom_meeting') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    const fields = Object.entries(action.patch || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    return [`Update Zoom meeting "${meeting?.topic || meeting?.studentName || 'selected meeting'}"${fields ? ` (${fields})` : ''}`];
  }
  if (action.action === 'delete_zoom_meeting') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    return [`Delete Zoom meeting "${meeting?.topic || meeting?.studentName || 'selected meeting'}"`];
  }
  if (action.action === 'share_demo_view') {
    const when = normalizeDemoDateFilter(action.when || action.dateFilter || action.filter || '');
    const status = ['Pending', 'Past', 'Enrolled', 'Cancelled'].includes(action.status) ? action.status : 'All';
    const label = when ? `${when} demos` : 'current demo filters';
    return [`Copy the view-only demo link for ${label}${status !== 'All' ? ` (${status})` : ''}${action.teacher ? ` with teacher ${action.teacher}` : ''}${action.course ? ` in ${action.course}` : ''} — signed-out viewers can open it without signing in`];
  }
  if (action.action === 'copy_schedule_info') {
    const date = action.date || todayISO();
    return [`Copy the class and demo schedule for ${date}${action.teacher ? ` for ${action.teacher}` : ''}${action.kind && action.kind !== 'All' ? ` (${action.kind})` : ''} as a ready-to-send message`];
  }
  if (action.action === 'copy_event_info') {
    const event = (data?.events || []).find((item) =>
      (action.eventId && item.id === action.eventId) ||
      (!action.eventId && normalize(item.title) === normalize(action.title) && (!action.date || item.date === action.date))
    );
    return [`Copy the full details for ${event?.title || String(action.title || 'the selected event').trim()}`];
  }
  if (action.action === 'copy_attendance_info') {
    const session = (data?.sessions || []).find((item) => item.id === (action.sessionId || action.id));
    const student = String(action.studentName || action.name || '').trim();
    return [`Copy saved attendance for ${session?.name || session?.student || student || 'the selected class'}${session?.date || action.date ? ` on ${session?.date || action.date}` : ''}`];
  }
  if (action.action === 'export_spreadsheet') {
    const table = String(action.table || '').trim();
    const filters = action.filters && typeof action.filters === 'object' ? action.filters : {};
    const parts = [
      action.dateFrom || filters.dateFrom || filters.startDate ? `${action.dateFrom || filters.dateFrom || filters.startDate} onward` : '',
      action.dateTo || filters.dateTo || filters.endDate ? `through ${action.dateTo || filters.dateTo || filters.endDate}` : '',
      action.student || action.studentName || filters.student || filters.studentName ? `student ${action.student || action.studentName || filters.student || filters.studentName}` : '',
      action.teacher || filters.teacher ? `teacher ${action.teacher || filters.teacher}` : '',
      action.course || filters.course ? `course ${action.course || filters.course}` : '',
      action.status || filters.status ? `status ${action.status || filters.status}` : '',
    ].filter(Boolean);
    return [`Export ${table || 'academy'} information to an Excel spreadsheet${parts.length ? ` (${parts.join(', ')})` : ''}`];
  }
  if (action.action === 'prepare_lead_message') {
    const { lead, name } = resolveLeadTarget(data, action);
    const parts = LEAD_MESSAGE_SECTIONS.filter((s) => resolveLeadMessageIncludes(action)[s.key]).map(
      (s) => s.label
    );
    const language = normalizeLeadMessageLanguage(action.language || action.lang);
    const languageLabel = leadMessageLanguageLabel(language);
    const feeSource = resolveLeadFeePlans({
      country: String(action.country || lead?.country || '').trim(),
      currency: action.currency || '',
    });
    return [
      `Copy the WhatsApp lead message for ${name || 'this lead'}${
        parts.length ? ` (${parts.join(' + ')})` : ' (no parts selected)'
      }${language !== 'en' ? ` in ${languageLabel}` : ''}${
        feeSource.currency !== 'PKR' ? ` with ${feeSource.currency} (${feeSource.country}) fee plans` : ''
      } — ready to paste, nothing is sent`,
    ];
  }
  if (action.action === 'prepare_teacher_info') {
    const preset = String(action.preset || '').trim().toLowerCase();
    const presetLabel = preset ? ` — ${preset}` : '';
    const wantsAll =
      action.all === true ||
      action.allTeachers === true ||
      ['all', 'all teachers', 'all teacher', 'every teacher', 'sab teachers'].includes(
        String(action.teacherName || action.name || '').trim().toLowerCase()
      );
    if (wantsAll) {
      const count = (data?.teachers || []).filter((t) => !t.status || t.status === 'Active').length;
      return [`Copy all ${count || ''} active teachers' information${presetLabel} as one WhatsApp-ready message (Quick Copy Hub)`];
    }
    const teacher = (data?.teachers || []).find((item) => normalize(item.name) === normalize(action.teacherName || action.name));
    const teacherName = teacher?.name || String(action.teacherName || action.name || '').trim();
    const includeProfile = action.includeProfile !== false;
    const includeClasses = action.includeClasses !== false;
    const sections = preset ? [preset] : [includeProfile ? 'profile and working hours' : '', includeClasses ? 'weekly classes' : ''].filter(Boolean);
    return [`Copy ${teacherName || 'the teacher'}'s ${sections.join(' + ') || 'teaching information'}${presetLabel} as a ready-to-send message (Quick Copy Hub)`];
  }
  if (action.action === 'copy_student_info') {
    return [`Copy student info for ${String(action.studentName || action.name || '').trim() || 'selected student'} — ready to paste`];
  }
  if (action.action === 'copy_demo_info') {
    return [`Copy demo info for ${String(action.studentName || action.name || '').trim() || 'selected demo'} — ready to paste`];
  }
  if (action.action === 'copy_demos_list') {
    const when = String(action.when || 'all').trim() || 'all';
    return [`Copy filtered demos list (${when}${action.teacher ? `, teacher ${action.teacher}` : ''}) — ready to paste`];
  }
  if (action.action === 'add_student_link') {
    return [
      `Add student link "${String(action.title || '').trim() || 'Untitled link'}" (${String(action.url || action.link || '').trim() || 'no link given'})${action.category ? ` in ${action.category}` : ''}`,
    ];
  }
  if (action.action === 'share_student_link') {
    const link = findStudentLink(data, action);
    const studentName = String(action.studentName || action.name || '').trim();
    return [
      `Copy the student link "${link?.title || String(action.title || '').trim() || 'selected link'}"${
        studentName ? ` ready to send to ${studentName}` : ''
      } — nothing is sent`,
    ];
  }
  if (action.action === 'delete_student_link') {
    const link = findStudentLink(data, action);
    return [`Remove student link "${link?.title || String(action.title || '').trim() || 'selected link'}"`];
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
    const amountText = action.paymentAmount || action.fee
      ? fmtMoneyWithPkr(action.paymentAmount || action.fee, action)
      : '';
    return [`Confirm payment (${action.payment || 'Paid'}${amountText ? ` · ${amountText}` : ''}) and enroll "${resolvePersonLabel(data, action)}" into Students`];
  }
  if (action.action === 'mark_followup_not_joining') {
    return [`Mark follow-up "${resolvePersonLabel(data, action)}" as Not joining`];
  }
  if (action.action === 'schedule_coverup_class') {
    return [`Schedule coverup class for ${resolvePersonLabel(data, action)} on ${action.date} at ${fmtTime(action.time)} with ${action.teacher}${action.makeupForDate ? ` (for missed ${action.makeupForDate})` : ''}`];
  }
  if (action.action === 'reschedule_coverup_class') {
    const coverup = (data?.sessions || []).find((s) => s.id === action.coverupId);
    return [
      `Move coverup class for ${coverup?.name || resolvePersonLabel(data, action)} to ${action.date} at ${fmtTime(action.time)} with ${action.teacher}`,
    ];
  }
  if (action.action === 'cancel_coverup_class') {
    const coverup = (data?.sessions || []).find((s) => s.id === action.coverupId);
    return [
      `Cancel coverup class for ${coverup?.name || resolvePersonLabel(data, action)}${action.reason ? ` (${action.reason})` : ''} and reopen the missed class`,
    ];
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
  if (action.action === 'import_whatsapp_bookings') {
    return ['Add new WhatsApp demo bookings (from the WhatsApp Bot page) into Demos'];
  }
  return [`Run action: ${action.action}`];
}

export function flattenAiActions(action) {
  if (!action || typeof action !== 'object') return [];
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    return action.actions.flatMap(flattenAiActions);
  }
  return [action];
}

export function isActionDestructive(action) {
  return flattenAiActions(action).some(
    (a) => a.action === 'delete_record' || a.action === 'delete_course'
  );
}

export function executeAiAction(action, data, member = null, hasCloudAuth = false, context = {}) {
  if (!action) return { ok: false, data, summary: 'No action provided.' };

  // Never apply an invented/auto-selected teacher. Only a teacher explicitly
  // named by the admin (or already saved on the exact record) may be written.
  const userText = String(context?.userText || context?.promptText || '');
  const unapprovedTeacher = unapprovedTeacherAssignment(action, data, userText);
  if (unapprovedTeacher) {
    return {
      ok: false,
      data,
      summary: `No changes were applied: you did not name a teacher, so ${unapprovedTeacher} was not assigned automatically. Tell me which teacher to assign and I will apply it.`,
    };
  }

  // Role gate: the agent can only perform actions the signed-in role may do
  // in the UI itself. When a member is supplied, every (sub-)action is
  // checked against the per-action permission map before anything runs.
  if (member) {
    const blocked = blockedAiActions(member, action, hasCloudAuth);
    if (blocked.length) {
      const roleLabel = member.role || 'current';
      return {
        ok: false,
        data,
        summary: `Your ${roleLabel} access does not allow ${blocked.join(', ')}. Ask an Admin to update your permissions or perform this change.`,
      };
    }
  }

  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    let working = data;
    const summaries = [];
    const skipped = [];
    const sideEffects = [];
    const appliedItems = [];
    const failedItems = [];
    for (const sub of action.actions) {
      const desc = describeAiAction(sub, working).join('; ') || sub?.action || 'action';
      const res = executeAiAction(sub, working, member, hasCloudAuth, context);
      if (!res.ok) {
        // One already-correct or conflicting row must not discard the whole
        // batch (e.g. a 35-row Zoom list where a few rows already match).
        skipped.push(res.summary);
        failedItems.push({ action: sub, description: desc, error: res.summary });
        continue;
      }
      working = res.data;
      summaries.push(res.summary);
      appliedItems.push({ action: sub, description: desc, summary: res.summary });
      if (res.sideEffect) sideEffects.push(res.sideEffect);
      if (Array.isArray(res.sideEffects)) sideEffects.push(...res.sideEffects);
    }
    if (!summaries.length) {
      return {
        ok: false,
        data,
        summary: skipped.join(' ') || 'No changes were applied.',
        appliedItems,
        failedItems,
        partialFailure: false,
        changed: false,
      };
    }
    const tail = skipped.length ? `Skipped ${skipped.length}: ${skipped.join(' ')}` : '';
    return {
      ok: true,
      data: working,
      summary: [...summaries, tail].filter(Boolean).join(' '),
      sideEffects,
      appliedItems,
      failedItems,
      partialFailure: failedItems.length > 0,
      changed: working !== data,
    };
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

  if (action.action === 'update_zoom_meeting') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    if (!meeting) {
      return { ok: false, data, summary: 'Could not find that Zoom meeting. Create it first.' };
    }
    const patch = action.patch && typeof action.patch === 'object' ? { ...action.patch } : {};
    if (!Object.keys(patch).length) {
      return { ok: false, data, summary: 'No new meeting details were provided to update.' };
    }
    return {
      ok: true,
      data,
      summary: `Ready to update the Zoom meeting for ${meeting.studentName || meeting.topic}.`,
      sideEffect: { type: 'update_zoom_meeting', payload: { meetingId: meeting.id, patch } },
    };
  }

  if (action.action === 'delete_zoom_meeting') {
    const meeting = findZoomMeeting(data, action.meetingId || action.id);
    if (!meeting) {
      return { ok: false, data, summary: 'Could not find that Zoom meeting.' };
    }
    return {
      ok: true,
      data,
      summary: `Ready to delete the Zoom meeting for ${meeting.studentName || meeting.topic}.`,
      sideEffect: { type: 'delete_zoom_meeting', payload: { meetingId: meeting.id } },
    };
  }

  if (action.action === 'share_demo_view') {
    const when = normalizeDemoDateFilter(action.when || action.dateFilter || action.filter || '');
    const status = ['Pending', 'Past', 'Enrolled', 'Cancelled'].includes(action.status) ? action.status : 'All';
    const teacher = String(action.teacher || '').trim();
    const course = String(action.course || '').trim();
    const queryText = String(action.query || action.search || '').trim();
    const today = todayISO();
    const matched = (data.demos || []).filter(
      (d) =>
        demoMatchesStatusFilter(d, status) &&
        demoMatchesDateFilter(d, when, today) &&
        (!teacher || normalize(d.teacher || d.backup1) === normalize(teacher)) &&
        (!course || normalize(d.course) === normalize(course)) &&
        (!queryText ||
          [d.name, d.course, d.teacher, d.backup1, d.teacherPreference]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(queryText.toLowerCase())))
    );
    const label = when === 'Today' ? "today's demos" : when === 'Tomorrow' ? "tomorrow's demos" : when === 'Upcoming' ? 'upcoming demos' : 'these demos';
    return {
      ok: true,
      data,
      summary: `Ready to copy the view-only link for ${label} (${matched.length} demo${matched.length === 1 ? '' : 's'}).`,
      sideEffect: {
        type: 'copy_demo_link',
        payload: { when, status, teacher, course, query: queryText, count: matched.length },
      },
    };
  }

  if (action.action === 'copy_schedule_info') {
    const date = String(action.date || todayISO()).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { ok: false, data, summary: 'Choose a valid calendar date before copying the schedule.' };
    }
    const kind = ['Class', 'Demo'].includes(action.kind) ? action.kind : 'All';
    const teacher = String(action.teacher || '').trim();
    let rows = [
      ...(kind === 'Demo' ? [] : getDaySessions(date, data).map((item) => ({ ...item, kind: item.type || 'Class' }))),
      ...(kind === 'Class' ? [] : (data.demos || []).filter((item) => item.date === date && item.status !== 'Cancelled').map((item) => ({ ...item, kind: 'Demo' }))),
    ];
    if (teacher) rows = rows.filter((item) => normalize(item.teacher) === normalize(teacher));
    const text = buildScheduleListMessage(rows, { date, title: `Class & Demo Schedule — ${date}` });
    if (!text) {
      return { ok: false, data, summary: `No classes or demos were found on ${date}${teacher ? ` for ${teacher}` : ''}${kind !== 'All' ? ` (${kind.toLowerCase()}s only)` : ''}, so nothing was copied.` };
    }
    return {
      ok: true,
      data,
      summary: `Ready to copy the schedule for ${date}. Nothing is sent.`,
      sideEffect: { type: 'copy_schedule_info', payload: { date, text } },
    };
  }
  if (action.action === 'copy_event_info') {
    const eventId = String(action.eventId || action.id || '').trim();
    const title = String(action.title || action.eventTitle || '').trim();
    const date = String(action.date || '').trim();
    const event = (data?.events || []).find((item) =>
      (eventId && item.id === eventId) || (!eventId && title && normalize(item.title) === normalize(title) && (!date || item.date === date))
    );
    if (!event) {
      return { ok: false, data, summary: `Could not find an event named ${title || 'with those details'}, so nothing was copied.` };
    }
    const text = buildEventMessage(event);
    if (!text) return { ok: false, data, summary: `No shareable details were saved for ${event.title}, so nothing was copied.` };
    return {
      ok: true,
      data,
      summary: `Ready to copy the full details for ${event.title}. Nothing is sent.`,
      sideEffect: { type: 'copy_event_info', payload: { eventId: event.id, title: event.title, text } },
    };
  }
  if (action.action === 'copy_attendance_info') {
    const sessionId = String(action.sessionId || action.id || '').trim();
    const studentName = String(action.studentName || action.name || '').trim();
    const date = String(action.date || '').trim();
    const teacher = String(action.teacher || '').trim();
    const student = (data?.students || []).find((row) => normalize(row.name) === normalize(studentName) || row.id === studentName);
    const sessions = (data?.sessions || []).filter((row) => {
      if (sessionId) return row.id === sessionId;
      const rowName = row.name || (data?.students || []).find((item) => item.id === row.student)?.name || row.student;
      return Boolean(studentName && date && normalize(rowName) === normalize(student?.name || studentName) && row.date === date && (!teacher || normalize(row.teacher) === normalize(teacher)));
    });
    if (!sessions.length) return { ok: false, data, summary: `Could not find a saved attendance record for ${studentName || 'that class'}${date ? ` on ${date}` : ''}. Provide the exact student name and class date, or a session ID.` };
    const text = sessions.map((session) => {
      const linkedName = session.name || (data?.students || []).find((item) => item.id === session.student)?.name || session.student;
      return buildAttendanceDetailsMessage(session, linkedName);
    }).join('\n\n');
    return {
      ok: true,
      data,
      summary: `Ready to copy attendance details for ${sessions.map((session) => session.name || studentName || 'the class').join(', ')}. Nothing is sent.`,
      sideEffect: { type: 'copy_attendance_info', payload: { studentName: sessions[0].name || studentName, count: sessions.length, text } },
    };
  }
  if (action.action === 'export_spreadsheet') {
    const result = buildAiSpreadsheetRows(data, action);
    if (!result.ok) return { ok: false, data, summary: result.error };
    const base = String(action.filename || `SYB-${result.table}-${todayISO()}`)
      .replace(/\.xlsx$/i, '')
      .replace(/[^a-z0-9 _-]/gi, '')
      .trim()
      .slice(0, 90) || `SYB-${result.table}-${todayISO()}`;
    return {
      ok: true,
      data,
      summary: `Preparing an Excel file with ${result.count} ${result.table} row${result.count === 1 ? '' : 's'}${result.filterDescription ? ` (${result.filterDescription})` : ''}.`,
      sideEffect: {
        type: 'export_spreadsheet',
        payload: { table: result.table, rows: result.rows, columns: result.columns, count: result.count, filterDescription: result.filterDescription, filename: base },
      },
    };
  }

  if (action.action === 'prepare_lead_message') {
    const { lead, name } = resolveLeadTarget(data, action);
    const askedForLead = Boolean(String(action.leadId || action.id || action.name || action.leadName || '').trim());
    if (!lead && askedForLead) {
      return {
        ok: false,
        data,
        summary: `Could not find a lead named ${name || 'with that name'} in Leads, so no message was prepared. Check the exact lead name or pick the lead on the Lead Messages page.`,
      };
    }
    const include = resolveLeadMessageIncludes(action);
    const language = normalizeLeadMessageLanguage(action.language || action.lang);
    const languageLabel = leadMessageLanguageLabel(language);
    const recipientName = lead?.name || String(action.recipientName || action.name || '').trim();
    const feeSource = resolveLeadFeePlans({
      country: String(action.country || lead?.country || '').trim(),
      currency: action.currency || '',
    });
    const text = buildLeadMessageText({
      name: recipientName,
      include,
      language,
      country: feeSource.country,
      currency: feeSource.currency,
    });
    if (!text) {
      return {
        ok: false,
        data,
        summary: 'No message parts were selected, so nothing was copied. Include at least one part — greeting, course info, demo details, or payment info.',
      };
    }
    const parts = LEAD_MESSAGE_SECTIONS.filter((s) => include[s.key]).map((s) => s.label);
    return {
      ok: true,
      data,
      summary: `Ready to copy the WhatsApp message for ${recipientName || 'this lead'} (${parts.join(' + ')})${language !== 'en' ? ` in ${languageLabel}` : ''}${
        feeSource.currency !== 'PKR' ? ` with the ${feeSource.currency} fee plans for ${feeSource.country}` : ''
      }. Nothing is sent — paste it into the lead's WhatsApp chat, or adjust the parts on Lead Messages.`,
      sideEffect: {
        type: 'copy_lead_message',
        payload: {
          leadId: lead?.id || '',
          name: recipientName || lead?.name || '',
          text,
          country: feeSource.country,
          currency: feeSource.currency,
        },
      },
    };
  }

  if (action.action === 'prepare_teacher_info') {
    const teacherName = String(action.teacherName || action.name || '').trim();
    const maySeeCoursesAll = !member || !member.permissions || Boolean(member.permissions.students);
    const wantsAllTeachers =
      action.all === true ||
      action.allTeachers === true ||
      ['all', 'all teachers', 'all teacher', 'every teacher', 'sab teachers'].includes(teacherName.toLowerCase());
    if (wantsAllTeachers) {
      const presetAll = ['full', 'today', 'students', 'attendance', 'profile', 'classes'].includes(String(action.preset || '').trim().toLowerCase())
        ? String(action.preset).trim().toLowerCase()
        : 'full';
      const dateAll = String(action.date || todayISO()).trim() || todayISO();
      const activeTeachers = (data?.teachers || [])
        .filter((t) => !t.status || t.status === 'Active')
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      if (!activeTeachers.length) {
        return { ok: false, data, summary: 'No active teachers were found, so no message was prepared.' };
      }
      const textAll = buildAllTeachersWhatsAppText(data, activeTeachers, {
        preset: presetAll,
        date: dateAll,
        canSeeCourses: maySeeCoursesAll,
      });
      if (!textAll) {
        return { ok: false, data, summary: 'No teacher information was selected for all teachers, so nothing was copied.' };
      }
      return {
        ok: true,
        data,
        summary: `Ready to copy all ${activeTeachers.length} active teachers' ${presetAll} info${presetAll === 'today' || presetAll === 'attendance' ? ` for ${dateAll}` : ''} as one WhatsApp message. Nothing is sent; paste it into your message.`,
        sideEffect: { type: 'copy_teacher_info', payload: { teacherName: 'All teachers', text: textAll, preset: presetAll } },
      };
    }
    const teacher = (data?.teachers || []).find((item) => normalize(item.name) === normalize(teacherName));
    if (!teacher) {
      return { ok: false, data, summary: `Could not find a teacher named ${teacherName || 'with that name'}, so no message was prepared.` };
    }
    const maySeeCourses = !member || !member.permissions || Boolean(member.permissions.students);
    const preset = String(action.preset || '').trim().toLowerCase();
    const date = String(action.date || todayISO()).trim() || todayISO();
    const canUsePreset = !!preset && ['full','today','students','attendance','profile','classes'].includes(preset);
    let text = '';
    if (canUsePreset) {
      text = buildQuickCopyText(data, teacher.name, preset, date, maySeeCourses);
    } else {
      const includeProfile = action.includeProfile !== false;
      const includeClasses = action.includeClasses !== false;
      if (action.preset === 'today') text = buildTeacherTodayMessage(data, teacher.name, date);
      else if (action.preset === 'students') text = buildTeacherStudentsMessage(data, teacher.name);
      else if (action.preset === 'attendance') text = buildTeacherAttendanceSheetMessage(data, teacher.name, date);
      else text = buildTeacherInfoText(data, teacher.name, { profile: includeProfile, classes: includeClasses, includeCourses: maySeeCourses });
    }
    if (!text) {
      return { ok: false, data, summary: `No teacher information was selected for ${teacher.name}, so nothing was copied.` };
    }
    const label = canUsePreset ? preset : (action.includeProfile===false || action.includeClasses===false ? 'partial' : 'full');
    return {
      ok: true,
      data,
      summary: `Ready to copy ${teacher.name}'s ${label} info${date && preset ? ` for ${date}` : ''}. Nothing is sent; paste it into your message — or open Quick Copy page for all teachers.`,
      sideEffect: { type: 'copy_teacher_info', payload: { teacherName: teacher.name, text, preset: preset || 'full' } },
    };
  }
  if (action.action === 'copy_student_info') {
    const q = String(action.studentName || action.name || action.studentId || action.id || '').trim();
    const st = (data?.students || []).find((s) => normalize(s.name)===normalize(q) || s.id===q);
    if (!st) return { ok: false, data, summary: `Could not find student ${q || '(no name given)'}.` };
    const text = buildStudentInfoMessage(st);
    return { ok: true, data, summary: `Ready to copy ${st.name}'s details.`, sideEffect: { type: 'copy_student_info', payload: { studentName: st.name, text } } };
  }
  if (action.action === 'copy_demo_info') {
    const q = String(action.studentName || action.name || action.demoId || action.id || '').trim();
    const dm = (data?.demos || []).find((d) => normalize(d.name || '')===normalize(q) || d.id===q);
    if (!dm) return { ok: false, data, summary: `Could not find demo ${q || '(no name given)'}.` };
    const text = buildDemoInfoMessage(dm);
    return { ok: true, data, summary: `Ready to copy demo info for ${dm.name}.`, sideEffect: { type: 'copy_demo_info', payload: { studentName: dm.name, text } } };
  }
  if (action.action === 'copy_demos_list') {
    const when = String(action.when || 'all').toLowerCase();
    const teacher = String(action.teacher || '').trim();
    const today = todayISO();
    let list = (data?.demos || []).filter((d) => d.status !== 'Cancelled');
    if (when === 'today') list = list.filter((d)=>d.date===today);
    else if (when === 'tomorrow') list = list.filter((d)=>d.date===shiftDate(today,1));
    else if (when === 'upcoming') list = list.filter((d)=>(d.date||'')>today);
    if (teacher) list = list.filter((d)=>normalize(d.teacher||'')===normalize(teacher));
    const title = String(action.title || '').trim() || (when==='today' ? `Demos — Today ${today}` : when==='tomorrow' ? `Demos — Tomorrow ${shiftDate(today,1)}` : when==='upcoming' ? 'Upcoming Demos' : 'Demo classes');
    const text = buildDemosListMessage(list, title);
    if (!text) return { ok: false, data, summary: 'No demos found for this filter.' };
    return { ok: true, data, summary: `Ready to copy ${list.length} demos (${when}).`, sideEffect: { type: 'copy_demos_list', payload: { when, text, count: list.length } } };
  }

  if (action.action === 'add_student_link') {
    const res = upsertStudentLink(data, {
      title: action.title,
      url: action.url || action.link,
      category: action.category,
      notes: action.notes,
    });
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Added student link "${res.link.title}" (${res.link.url}). It is saved on the Student Links page for the whole team.`,
    };
  }

  if (action.action === 'share_student_link') {
    const link = findStudentLink(data, action);
    if (!link) {
      const asked = String(action.title || action.name || action.url || action.link || '').trim();
      return {
        ok: false,
        data,
        summary: asked
          ? `Could not find a saved student link for "${asked}". Check the exact title on the Student Links page — I will not invent a link.`
          : 'No student link was selected, so nothing was copied. Pick a saved link on the Student Links page.',
      };
    }
    const studentName = String(action.studentName || '').trim();
    const text = buildStudentLinkShareText(link, { studentName });
    return {
      ok: true,
      data,
      summary: `Ready to copy "${link.title}"${studentName ? ` for ${studentName}` : ''} — paste it into the student's WhatsApp chat. Nothing is sent automatically.`,
      sideEffect: {
        type: 'copy_student_link',
        payload: { linkId: link.id, title: link.title, url: link.url, studentName, text },
      },
    };
  }

  if (action.action === 'delete_student_link') {
    const res = deleteStudentLink(data, action.linkId || action.id || action.title || action.url || action.link || '');
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Removed student link "${res.removedTitle}".`,
    };
  }

  if (action.action === 'mark_attendance') {
    const target = resolveSessionTarget(data, action);
    if (!target) {
      return { ok: false, data, summary: 'Could not find that class in Attendance or schedule.' };
    }
    if (!canMemberAccessSession(member, target, data)) {
      return { ok: false, data, summary: 'Your Teacher access only covers your own classes.' };
    }

    const validMarks = new Set(['Present', 'Absent', 'Excused']);
    for (const field of ['studentMark', 'teacherMark']) {
      if (action[field] && !validMarks.has(action[field])) {
        return { ok: false, data, summary: `Invalid ${field}. Use Present, Absent or Excused.` };
      }
    }
    const patch = {};
    if (action.studentMark) patch.studentMark = action.studentMark;
    if (action.teacherMark) patch.teacherMark = action.teacherMark;
    if (typeof action.conducted === 'boolean') patch.conducted = action.conducted;
    if (typeof action.reviewed === 'boolean') patch.reviewed = action.reviewed;
    if (action.notes) patch.notes = action.notes;
    const changesLocked = ['studentMark', 'teacherMark', 'conducted'].some(
      (field) => patch[field] !== undefined && patch[field] !== target[field]
    );
    if (target.reviewed && patch.reviewed !== false && changesLocked) {
      return {
        ok: false,
        data,
        summary: 'Attendance for this class is confirmed and locked. Reopen the confirmation before changing it.',
      };
    }
    const attendanceTouched =
      Boolean(patch.studentMark || patch.teacherMark) ||
      patch.conducted === true ||
      patch.reviewed === true;
    if (attendanceTouched && !isSessionDue(target)) {
      return {
        ok: false,
        data,
        summary: 'This class has not started yet. Attendance can be marked after its start time.',
      };
    }
    if (attendanceTouched) {
      const quotaBlock = getSessionQuotaBlock(data, target);
      if (quotaBlock) return { ok: false, data, summary: quotaBlock };
    }
    const res = markSessionFields(data, target, patch, member);
    if (!res.session) {
      return {
        ok: false,
        data,
        summary: res.error || 'This class could not be found. Refresh the page and try again.',
      };
    }
    if (isSessionConducted(res.session) && activeCoverupForSession(data, target)) {
      return {
        ok: false,
        data,
        summary: 'A coverup class is already scheduled for this missed class. Cancel the coverup first.',
      };
    }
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
    if (!canMemberAccessSession(member, target, data)) {
      return { ok: false, data, summary: 'Your Teacher access only covers your own classes.' };
    }
    const res = toggleSessionConducted(data, target, member);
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
    // A Teacher login may only bulk-mark their own classes.
    let teacherFilter = action.teacher || '';
    if (member?.role === 'Teacher') {
      teacherFilter = linkedTeacherNames(member, data)[0] || '';
      if (!teacherFilter) {
        return { ok: false, data, summary: 'No teacher profile is linked to your account, so no classes can be marked.' };
      }
    }
    const res = markAllPresentForDate(data, date, teacherFilter);
    const skippedPaused = res.skippedPaused || [];
    if (!res.updatedCount) {
      return {
        ok: false,
        data,
        summary: skippedPaused.length
          ? `Attendance is paused for ${skippedPaused.join(', ')} until the fee payment is recorded as Paid.`
          : `No sessions found on ${date} to mark.`,
      };
    }
    return {
      ok: true,
      data: res.data,
      summary: `Marked ${res.updatedCount} session(s) on ${date} present.${
        skippedPaused.length ? ` Skipped paused students: ${skippedPaused.join(', ')}.` : ''
      }`,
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
    const paidText = res.student.paymentAmount ? fmtMoneyWithPkr(res.student.paymentAmount, res.student) : '';
    return {
      ok: true,
      data: res.data,
      summary: `Confirmed ${paidText ? `${paidText} payment` : 'payment'} and enrolled ${res.student.name} into Students.`,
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

  if (action.action === 'import_whatsapp_bookings') {
    return {
      ok: true,
      data,
      summary: 'Ready to add the new WhatsApp demo bookings into Demos.',
      sideEffect: { type: 'import_whatsapp_bookings', payload: {} },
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

  if (action.action === 'reschedule_coverup_class') {
    const res = updateCoverupClass(data, action.coverupId, action);
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Moved the coverup class for ${res.record?.name || resolvePersonLabel(data, action)} to ${action.date} at ${action.time}.`,
    };
  }

  if (action.action === 'cancel_coverup_class') {
    const res = cancelCoverupClass(data, action.coverupId, action.reason || '');
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Cancelled the coverup class for ${res.record?.name || resolvePersonLabel(data, action)}; the missed class is back in Needs Coverup and the cancelled coverup stays in the track record.`,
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
      .map((f) => `- **${f.name}** — ${f.categoryLabel} (${f.plan || 'Plan TBD'}${f.fee ? ` · ${fmtMoney(f.fee, f)}` : ''})`)
      .join('\n') || '- No pending follow-ups right now.'}`;
  }

  if (q.includes('coverup') || q.includes('missed') || q.includes('makeup') || q.includes('reschedule')) {
    const board = getRescheduleBoard(data);
    const needsText = board.needs
      .slice(0, 8)
      .map((x) => `- **${x.student.name}** — missed ${x.missedSession.date} (${x.reason} · ${x.missedSession.teacher || 'Unassigned'})`)
      .join('\n');
    const scheduledText = board.scheduled
      .slice(0, 6)
      .map((x) => `- **${x.student.name}** — coverup ${x.coverup.date}${x.coverup.time ? ` ${x.coverup.time}` : ''} with ${x.coverup.teacher || 'Unassigned'} (for ${x.missedSession?.date || x.coverup.makeupForDate || 'missed class'})`)
      .join('\n');
    return `### Reschedule & Coverups (${board.counts.needs} needed, ${board.counts.scheduled} scheduled, ${board.counts.completed} completed)\n\n${needsText || '- No regular class is waiting for a coverup.'}${scheduledText ? `\n\n**Scheduled coverups**\n${scheduledText}` : ''}`;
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
      .map((s) => `- **${s.name}** — ${s.payment || 'Pending'}${s.fee ? ` · ${fmtMoney(s.fee, s)}` : ''}`)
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
