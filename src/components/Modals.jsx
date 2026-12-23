import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  CircleHelp,
  Clock,
  FileUp,
  GraduationCap,
  HeartHandshake,
  Link2,
  ListChecks,
  LoaderCircle,
  Phone,
  PhoneCall,
  Send,
  Shield,
  StickyNote,
  UserRound,
  Users,
  Video,
  Wallet,
} from 'lucide-react';
import {
  ACADEMY_FEE_PLANS,
  ENTITY_KEYS,
  FORM_SECTIONS,
  PAYMENT_CURRENCIES,
  TABLES,
  WEEKDAYS,
  feeForPlan,
  fmtMoneyWithPkr,
  genId,
  getFeePlansForCurrency,
  getPlanDaysInfo,
  normalize,
  normalizeCurrency,
  parseMoneyAmount,
  parseWeekdays,
  todayISO,
} from '../lib/constants.js';
import {
  checkTeacherAvailability,
  checkTeacherWeeklyAvailability,
  findAvailableTeachers,
  findStudentFor,
  formatWeeklyHours,
  getTeacherWeeklyHours,
  getStudentMissingEnrollmentFields,
  isPaymentConfirmed,
  normalizeWeeklyHours,
  parseWeeklyHoursText,
  validateSharedIntent,
} from '../lib/syncEngine.js';
import { getAllCourseTitles } from '../lib/courses.js';
import { findDuplicatePhoneOwner, normalizePhoneDigits } from '../lib/dailyWhatsApp.js';
import { Button, FeePlanBadge, FormSection, ModalShell, TimeTag } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const PHONE_FIELDS = ['phone', 'whatsapp', 'parentPhone', 'contact'];

function aliasMatch(t, k, source) {
  const aliases = {
    students: {
      name: ['Student'],
      joined: ['Joined', 'Joining Date'],
      teacher: ['Class teacher'],
      contact: ['Number', 'Contact Number', 'Contact'],
      days: ['Course days'],
      time: ['Class Time'],
      fee: ['Fee', 'Monthly fee', 'Monthly fee (PKR)', 'Payment amount'],
    },
    demos: {
      name: ['Student name', 'Student name '],
      date: ['Demo Date'],
      time: ['Start · PKT', 'Demo Time'],
      end: ['End · PKT'],
      contact: ['Contact number', 'Contact Number'],
      status: ['Demo outcome', 'Demo status'],
      teacher: ['Confirmed teacher', 'Demo Teacher Assigned'],
      backup1: ['Teacher 1'],
      response1: ['Response 1'],
      backup2: ['Teacher 2'],
      response2: ['Response 2'],
      backup3: ['Teacher 3'],
      response3: ['Response 3'],
      notes: ['Manager notes'],
    },
    leads: { name: ['Name'], contact: ['Contact Number'], created: ['Created Date'] },
    teachers: { name: ['Teacher'], zoom: ['Zoom account'], id: ['Staff ID'] },
    sessions: { name: ['Student'], date: ['Session date'] },
  };
  if (t === 'slots' && k === 'studentName' && normalize(source) === 'student') return true;
  return (aliases[t]?.[k] || []).some((a) => normalize(a) === normalize(source));
}

function pktClockSafe(t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '';
  const h = Number(m[1]) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m[2] === '00' ? `${h12} ${suffix}` : `${h12}:${m[2]} ${suffix}`;
}

// Section icons referenced by FORM_SECTIONS in constants.js.
const SECTION_ICONS = {
  user: UserRound,
  phone: Phone,
  book: BookOpen,
  calendar: CalendarDays,
  wallet: Wallet,
  family: HeartHandshake,
  note: StickyNote,
  check: ListChecks,
  link: Link2,
  shield: Shield,
  clock: Clock,
  video: Video,
};

export function QuickAddModal({ setModal, onClose }) {
  const { can } = usePermissions();
  const canFor = (key) => (can ? can(key) : true);
  // Only offer quick-add actions this role may actually perform.
  const quickItems = [
    ['tasks', 'Add a task', 'Track a follow-up, fee reminder, or schedule change', CheckSquare, 'messaging'],
    ['events', 'Schedule an event', 'Add a meeting, fee reminder, or academy event', CalendarRange, 'messaging'],
    ['leads', 'Add a lead', 'Save a new prospective student inquiry', Users, 'admissions'],
    ['demos', 'Book a demo', 'Schedule a trial class and assign teachers', Video, 'admissions'],
    ['followup', 'Add a follow-up', 'Track a committed or post-demo student awaiting payment', PhoneCall, 'admissions'],
    ['students', 'Enroll a student', 'Add an enrolled student and set their weekly classes', GraduationCap, 'students'],
    ['sessions', 'Add a class', 'Add a dated class to today\'s attendance', CalendarDays, 'attendance'],
    ['coverup', 'Schedule a coverup class', 'Book a makeup class for a missed regular class in a free 1-hour window', CalendarDays, 'attendance'],
  ].filter(([, , , , key]) => canFor(key));
  return (
    <ModalShell
      eyebrow="QUICK ACTION"
      title="What would you like to add?"
      sub="Everything you add updates the student timetable, teacher schedule, and attendance."
      maxWidth="max-w-[460px]"
      onClose={onClose}
    >
      <div className="divide-y divide-line">
        {quickItems.length ? (
          quickItems.map(([t, title, sub, Icon]) => (
          <button
            key={t}
            type="button"
            onClick={() =>
              t === 'coverup'
                ? setModal({
                    type: 'record',
                    table: 'sessions',
                    record: { date: todayISO(), type: 'Coverup', status: 'Pending' },
                  })
                : t === 'followup'
                  ? setModal({
                      type: 'record',
                      table: 'students',
                      record: { status: 'Follow-up', payment: 'Pending', followup: todayISO() },
                    })
                  : setModal({ type: 'record', table: t })
            }
            className="flex w-full items-center gap-3 py-3.5 text-left transition hover:bg-pale/70"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint text-brand">
              <Icon size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-bold text-ink">{title}</b>
              <small className="mt-0.5 block text-[11px] text-muted">{sub}</small>
            </div>
            <ChevronRight size={16} className="text-muted" />
          </button>
          ))
        ) : (
          <p className="py-6 text-center text-xs text-muted">
            Your account has no add access. Ask an Admin to update your permissions.
          </p>
        )}
      </div>
    </ModalShell>
  );
}

export function RecordFormModal({ modal, data, onSave, onQuickMarkAttendance, onClose }) {
  const table = modal.table || 'demos';
  const cfg = TABLES[table];
  const [values, setValues] = useState(() =>
    modal.record ? { ...modal.record, _existing: modal.record.id } : {}
  );
  // Contact + WhatsApp are one number for most people: the WhatsApp field only
  // appears when the admin says it is different (the checkbox below the
  // contact field), so the form never asks for the same number twice.
  const hasContactPair =
    (cfg.fields || []).some(([k]) => k === 'contact') && (cfg.fields || []).some(([k]) => k === 'whatsapp');
  const [separateWhatsApp, setSeparateWhatsApp] = useState(() => {
    const wa = normalizePhoneDigits(modal.record?.whatsapp);
    return Boolean(wa) && wa !== normalizePhoneDigits(modal.record?.contact);
  });

  const teacherList = useMemo(
    () => (data.teachers || []).map((t) => t.name).filter(Boolean).sort(),
    [data.teachers]
  );
  const studentList = useMemo(
    () => (data.students || []).map((s) => s.name).filter(Boolean).sort(),
    [data.students]
  );
  const zoomList = useMemo(
    () => (data.zoom || []).map((z) => z.id).filter(Boolean).sort(),
    [data.zoom]
  );
  const courseList = useMemo(() => getAllCourseTitles(data), [data]);
  const relatedPersonList = useMemo(() => {
    const selfNorm = normalize(values.name || values.studentName);
    const names = new Set();
    for (const s of data.students || []) if (s.name && normalize(s.name) !== selfNorm) names.add(s.name);
    for (const d of data.demos || []) if (d.name && normalize(d.name) !== selfNorm) names.add(d.name);
    return Array.from(names).sort();
  }, [data.students, data.demos, values.name, values.studentName]);

  const standardFees = new Set(ACADEMY_FEE_PLANS.map((p) => p.fee));

  const change = (k, v) =>
    setValues((prev) => {
      const next = {
        ...prev,
        [k]: v,
        ...(k === 'studyTogether' && !v ? { sharedConfirmed: false } : {}),
      };
      if (k === 'plan' && ['students', 'demos', 'intake'].includes(table)) {
        // Standard PKR plan fees only auto-fill PKR records — a £/$ fee is
        // always the agreed local amount, never a PKR tier number.
        const matchedFee = (prev.currency || 'PKR') === 'PKR' ? feeForPlan(v) : '';
        if (matchedFee && (!String(prev.fee || '').trim() || standardFees.has(String(prev.fee || '').trim()))) {
          next.fee = matchedFee;
        }
      }
      return next;
    });

  const handleCurrencyChange = (code) =>
    setValues((prev) => {
      const next = { ...prev, currency: code };
      if (code !== 'PKR' && standardFees.has(String(prev.fee || '').trim())) {
        next.fee = '';
        if (String(prev.paymentAmount || '').trim() === String(prev.fee || '').trim()) next.paymentAmount = '';
      }
      return next;
    });

  const toggleSeparateWhatsApp = (on) => {
    setSeparateWhatsApp(on);
    if (!on) change('whatsapp', '');
  };

  const duplicatePhoneOwner = (key) =>
    PHONE_FIELDS.includes(key) && values[key]
      ? findDuplicatePhoneOwner(data, values[key], {
          id: values._existing || values.id || '',
          name: values.name || values.studentName || '',
          sourceDemoId: values.sourceDemoId,
          sourceLeadId: values.sourceLeadId,
          demoId: values.demoId,
        })
      : null;

  // Typing "£30" or "30 pounds" in a money field picks the currency and
  // leaves just the plain number behind (on blur, so typing never jumps).
  const handleMoneyBlur = (key, raw) => {
    const parsed = parseMoneyAmount(raw);
    if (parsed.currency && parsed.numeric != null) {
      setValues((prev) => ({ ...prev, [key]: parsed.amount, currency: parsed.currency }));
    }
  };

  const selectedDays = useMemo(() => parseWeekdays(values.days), [values.days]);
  const [showFreeTeachers, setShowFreeTeachers] = useState(true);

  // Active weekly slots of this student: each slot is one 30-minute class, so
  // two 30/30 classes on one day already satisfy a "2 days a week" plan and
  // the plan-vs-days warning must not fire.
  const studentActiveSlots = useMemo(() => {
    if (table !== 'students') return [];
    const stuId = values._existing || values.id || '';
    const stuNorm = normalize(values.name);
    if (!stuId && !stuNorm) return [];
    return (data.slots || []).filter(
      (sl) =>
        ['Active', 'Review'].includes(sl.status) &&
        ((stuId && sl.studentId === stuId) || (stuNorm && normalize(sl.studentName) === stuNorm))
    );
  }, [data.slots, table, values._existing, values.id, values.name]);

  const studentDayTimes = useMemo(() => {
    if (table !== 'students') return null;
    const raw =
      values.dayTimes && typeof values.dayTimes === 'object' && !Array.isArray(values.dayTimes) ? values.dayTimes : {};
    // Seed from this student's existing weekly slots so a student who runs
    // Monday 3 PM / Tuesday 6 PM opens with those exact times (and saving an
    // unrelated field never overwrites them with the single shared time).
    const stuId = values._existing || values.id || '';
    const stuNorm = normalize(values.name);
    const slotTimes = {};
    if (stuId || stuNorm) {
      for (const sl of data.slots || []) {
        if (
          ['Active', 'Review'].includes(sl.status) &&
          sl.weekday &&
          sl.time &&
          ((stuId && sl.studentId === stuId) || (stuNorm && normalize(sl.studentName) === stuNorm))
        ) {
          slotTimes[sl.weekday] = sl.time;
        }
      }
    }
    const out = {};
    for (const day of selectedDays) {
      out[day] = raw[day] || slotTimes[day] || values.time || '';
    }
    return out;
  }, [table, values.dayTimes, values.time, values._existing, values.id, values.name, selectedDays, data.slots]);

  const setStudentDayTime = (day, time) => {
    setValues((prev) => {
      const current =
        prev.dayTimes && typeof prev.dayTimes === 'object' && !Array.isArray(prev.dayTimes) ? { ...prev.dayTimes } : {};
      if (time) current[day] = time;
      else delete current[day];
      const cleaned = {};
      for (const wd of WEEKDAYS) {
        if (current[wd]) cleaned[wd] = current[wd];
      }
      const next = { ...prev, dayTimes: cleaned };
      // Only seed the shared time when it is empty (it stays the fallback for
      // days without their own time) - editing one day must never silently
      // change the time of the other days.
      if (!prev.time && time) next.time = time;
      return next;
    });
  };

  const freeTeachers = useMemo(() => {
    if (!['demos', 'students', 'slots', 'sessions'].includes(table)) return [];
    if (!values.time) return [];
    if ((table === 'demos' || table === 'sessions') && !values.date) return [];
    if (table === 'slots' && !values.weekday) return [];
    if (table === 'students' && !selectedDays.length) return [];
    return findAvailableTeachers(data, {
      date: table === 'demos' || table === 'sessions' ? values.date : '',
      weekday: table === 'slots' ? values.weekday : '',
      weekdays: table === 'students' ? selectedDays : [],
      dayTimes: table === 'students' && studentDayTimes && Object.keys(studentDayTimes).length ? studentDayTimes : null,
      time: values.time,
      end: values.end || '',
      duration: Number(values.duration) || 30,
      bookingKind: table === 'demos' ? 'demo' : values.type === 'Coverup' ? 'coverup' : 'class',
      course: values.course || '',
      excludeStudentId: table === 'slots' ? values.studentId || '' : values._existing || values.id || '',
      excludeStudentName: table === 'slots' ? values.studentName || '' : values.name || '',
    }).filter((t) => t.available);
  }, [table, data, values.time, values.date, values.end, values.weekday, values.duration, values.type, values.course, values._existing, values.id, values.name, values.studentId, values.studentName, selectedDays, studentDayTimes]);
  const toggleDay = (day) => {
    const nextDays = selectedDays.includes(day)
      ? selectedDays.filter((d) => d !== day)
      : [...selectedDays, day].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
    setValues((prev) => {
      const next = { ...prev, days: nextDays.join(', ') };
      if (['students', 'demos', 'intake'].includes(table) && nextDays.length >= 2 && nextDays.length <= 5) {
        const curPlan = String(prev.plan || '').trim();
        if (!curPlan || /^[2-5]\s*days?\s*(a\s*)?week$/i.test(curPlan)) {
          next.plan = `${nextDays.length} days a week`;
          const matchedFee = (prev.currency || 'PKR') === 'PKR' ? feeForPlan(next.plan) : '';
          if (matchedFee && (!String(prev.fee || '').trim() || standardFees.has(String(prev.fee || '').trim()))) {
            next.fee = matchedFee;
          }
        }
      }
      return next;
    });
  };

  const availabilityCheck = useMemo(() => {
    if (table === 'demos') {
      if (values.status === 'Cancelled') return null;
      const orig = modal.record;
      if (
        values._existing &&
        orig &&
        ['Not joining', 'No show', 'Reschedule', 'Unsuccessful', 'Done', 'Successful'].includes(values.status)
      ) {
        const timingChanged =
          normalize(values.teacher) !== normalize(orig.teacher) ||
          (values.date || '') !== (orig.date || '') ||
          (values.time || '') !== (orig.time || '') ||
          (values.end || '') !== (orig.end || '');
        if (!timingChanged) return null;
      }
      const effTeacher =
        values.teacher ||
        [1, 2, 3].map((n) => (values[`response${n}`] === 'Confirmed' ? values[`backup${n}`] : '')).find(Boolean) ||
        '';
      if (!effTeacher || !values.date || !values.time) return null;
      return checkTeacherAvailability(
        data,
        effTeacher,
        values.date,
        values.time,
        values.end,
        values._existing || '',
        { bookingKind: 'demo', excludeTable: 'demos', candidateRecord: values }
      );
    }

    if (table === 'sessions') {
      if (values.cancelled || values.studentMark === 'Absent' || values.studentMark === 'Excused') {
        return null;
      }
      if (!values.teacher || !values.date || !values.time) return null;
      const kind = values.type === 'Demo' ? 'demo' : values.type === 'Coverup' ? 'coverup' : 'class';
      return checkTeacherAvailability(
        data,
        values.teacher,
        values.date,
        values.time,
        values.end,
        values._existing || '',
        {
          bookingKind: kind,
          excludeTable: 'sessions',
          excludeStudentId: values.student || '',
          excludeStudentName: values.name || '',
          duration: Number(values.duration) || 30,
          ignoreCompletedSameStudentDemo: kind === 'class',
          candidateRecord: values,
        }
      );
    }

    if (table === 'slots') {
      if (['Paused', 'Closed'].includes(values.status)) return null;
      if (!values.teacher || !values.weekday || !values.time) return null;
      return checkTeacherWeeklyAvailability(
        data,
        values.teacher,
        [values.weekday],
        values.time,
        Number(values.duration) || 30,
        {
          excludeSlotId: values._existing || '',
          excludeStudentId: values.studentId || '',
          excludeStudentName: values.studentName || '',
          effectiveFrom: values.from || '',
          effectiveUntil: values.until || '',
          candidateRecord: values,
        }
      );
    }

    if (table === 'students') {
      if (['Paused', 'Withdrawn', 'Follow-up'].includes(values.status)) return null;
      let targetDays = parseWeekdays(values.days);
      if (!targetDays.length && (values._existing || values.name)) {
        const stuId = values._existing || values.id || '';
        const stuNorm = normalize(values.name);
        targetDays = [
          ...new Set(
            (data.slots || [])
              .filter(
                (sl) =>
                  ['Active', 'Review'].includes(sl.status) &&
                  ((stuId && sl.studentId === stuId) || (stuNorm && normalize(sl.studentName) === stuNorm))
              )
              .map((sl) => sl.weekday)
              .filter(Boolean)
          ),
        ];
      }
      if (!values.teacher || !values.time || !targetDays.length) return null;
      const baseCheck = checkTeacherWeeklyAvailability(data, values.teacher, targetDays, values.time, 30, {
        excludeStudentId: values._existing || values.id || '',
        excludeStudentName: values.name || '',
        effectiveFrom: values.joined || '',
        ignoreSameStudentSlots: true,
        candidateRecord: values,
      });
      const dt =
        values.dayTimes && typeof values.dayTimes === 'object' && !Array.isArray(values.dayTimes) && Object.values(values.dayTimes).some(Boolean)
          ? values.dayTimes
          : studentDayTimes && Object.values(studentDayTimes).some(Boolean) && Object.values(studentDayTimes).some((v, i) => v && v !== values.time)
            ? studentDayTimes
            : null;
      if (!dt || !Object.values(dt).some(Boolean)) return baseCheck;
      const perDayChecks = targetDays
        .filter((day) => dt[day])
        .map((day) =>
          checkTeacherWeeklyAvailability(data, values.teacher, [day], dt[day], 30, {
            excludeStudentId: values._existing || values.id || '',
            excludeStudentName: values.name || '',
            effectiveFrom: values.joined || '',
            ignoreSameStudentSlots: true,
            candidateRecord: values,
          })
        );
      const bad = perDayChecks.find((c) => !c.available);
      if (!bad) return { ...baseCheck, available: true, label: `Available · Per-day times fit (${targetDays.filter((d) => dt[d]).map((d) => `${d.slice(0, 3)} ${pktClockSafe(dt[d])}`).join(' · ')})` };
      return bad;
    }

    if (table === 'intake') {
      const isEnrolled = values.rosterStatus === 'Enrolled' || values.enrollmentRequest === 'Enrolled';
      if (!isEnrolled || !values.teacher) return null;
      const stu = findStudentFor(data.students || [], values._existing || values.id || values.name);
      if (!stu || ['Paused', 'Withdrawn', 'Follow-up'].includes(stu.status) || !stu.time) return null;
      const targetDays = parseWeekdays(stu.days).length
        ? parseWeekdays(stu.days)
        : [
            ...new Set(
              (data.slots || [])
                .filter(
                  (sl) =>
                    ['Active', 'Review'].includes(sl.status) &&
                    (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
                )
                .map((sl) => sl.weekday)
                .filter(Boolean)
            ),
          ];
      if (!targetDays.length) return null;
      return checkTeacherWeeklyAvailability(data, values.teacher, targetDays, stu.time, 30, {
        excludeStudentId: stu.id,
        excludeStudentName: stu.name,
        effectiveFrom: values.joined || stu.joined || '',
        ignoreSameStudentSlots: true,
      });
    }

    return null;
  }, [table, values, data, modal.record]);

  const sharedValidationError = useMemo(
    () => (['demos', 'students', 'slots', 'sessions'].includes(table) ? validateSharedIntent(values) : null),
    [table, values]
  );

  const enrollmentChecklist = useMemo(() => {
    if (table !== 'students') return null;
    const effStatus = values.status || 'Enrolled';
    if (['Paused', 'Withdrawn', 'Follow-up'].includes(effStatus)) return null;
    if (!values._existing && effStatus === 'Enrolled' && !isPaymentConfirmed(values.payment)) return null;
    return getStudentMissingEnrollmentFields({ ...values, status: effStatus }, data);
  }, [table, values, data]);

  const willRouteToFollowUp =
    table === 'students' &&
    !values._existing &&
    (values.status || 'Enrolled') === 'Enrolled' &&
    !isPaymentConfirmed(values.payment);

  // Group the configured fields into the labelled sections from
  // FORM_SECTIONS (student details, contact, payment, …). Any field not
  // listed in a section still renders in a final "More details" group, so a
  // newly added field never disappears from the form.
  const visibleFields = useMemo(
    () =>
      cfg.fields.filter(
        ([key]) => !(table === 'sessions' && key === 'makeupForDate' && values.type !== 'Coverup')
      ),
    [cfg.fields, table, values.type]
  );

  const formSections = useMemo(() => {
    const byKey = new Map(visibleFields.map((f) => [f[0], f]));
    const used = new Set();
    const out = [];
    for (const def of FORM_SECTIONS[table] || []) {
      const fields = def.fields.map((k) => byKey.get(k)).filter(Boolean);
      fields.forEach((f) => used.add(f[0]));
      if (fields.length) out.push({ ...def, fields });
    }
    const rest = visibleFields.filter((f) => !used.has(f[0]));
    if (rest.length) {
      out.push({
        key: 'more',
        title: 'More details',
        desc: 'Extra fields for this record.',
        tone: 'slate',
        icon: 'note',
        fields: rest,
      });
    }
    return out;
  }, [table, visibleFields]);

  const showFreeTeachersBlock =
    ['demos', 'students', 'slots', 'sessions'].includes(table) &&
    values.time &&
    (table === 'slots' ? values.weekday : table === 'students' ? selectedDays.length > 0 : Boolean(values.date));
  const showSharedBlock = ['demos', 'students', 'slots', 'sessions'].includes(table) && values.studyTogether;
  const showAvailabilityBlock = Boolean(availabilityCheck && availabilityCheck.label !== 'Unchecked');
  const hasChecksBlock = showFreeTeachersBlock || showSharedBlock || showAvailabilityBlock;

  const isBlocked = Boolean((availabilityCheck && !availabilityCheck.available) || sharedValidationError);

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const teacherHours = useMemo(
    () => (table === 'teachers' ? getTeacherWeeklyHours(values) : null),
    [table, values]
  );
  const setTeacherDayHours = (day, patch) => {
    setValues((prev) => {
      const current = normalizeWeeklyHours(prev.weeklyHours) || parseWeeklyHoursText(prev.availability) || {};
      const next = { ...current };
      if (patch === null) {
        delete next[day];
      } else if (patch === 'off') {
        next[day] = null;
      } else {
        const existing = next[day] && typeof next[day] === 'object' ? next[day] : { from: '18:00', to: '22:00' };
        next[day] = { ...existing, ...patch };
      }
      const cleaned = {};
      for (const wd of WEEKDAYS) {
        if (wd in next) cleaned[wd] = next[wd];
      }
      return { ...prev, weeklyHours: cleaned, availability: formatWeeklyHours(cleaned) };
    });
  };

  const [saving, setSaving] = useState(false);
  const initialValuesRef = useRef(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    initialValuesRef.current = JSON.stringify(values);
    // seed once on mount / when record changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal.record?.id, table]);

  const isDirty = useMemo(() => {
    if (!initialValuesRef.current) return false;
    try {
      return JSON.stringify(values) !== initialValuesRef.current;
    } catch {
      return false;
    }
  }, [values]);

  const requestClose = () => {
    if (saving) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBlocked || saving) return;
    setSaving(true);
    try {
      // "WhatsApp number is different" unchecked means it is the contact
      // number, so nothing is stored twice.
      const payload = { ...values };
      if (hasContactPair && !separateWhatsApp) delete payload.whatsapp;
      // Preserve existing per-day slot times: if the admin never touched the
      // per-day editor, save the seeded dayTimes (from existing slots) instead
      // of dropping them — syncEngine writes them back into the weekly slots.
      if (
        table === 'students' &&
        studentDayTimes &&
        Object.values(studentDayTimes).some(Boolean) &&
        (!values.dayTimes || !Object.values(values.dayTimes).some(Boolean))
      ) {
        await onSave(table, { ...payload, dayTimes: studentDayTimes });
        return;
      }
      await onSave(table, payload);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      eyebrow={values._existing ? 'EDIT DETAILS' : 'ADD NEW'}
      title={`${values._existing ? 'Edit' : 'Add'} ${cfg.singular}`}
      sub="Changes save automatically across schedules, teachers, and Zoom accounts."
      onClose={requestClose}
      footer={
        <>
          <Button variant="secondary" onClick={requestClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="record-modal-form" variant="primary" disabled={isBlocked || saving}>
            {saving ? (
              <>
                <LoaderCircle size={15} className="animate-spin" /> Saving…
              </>
            ) : (
              <>
                <Check size={15} /> Save {cfg.singular}
              </>
            )}
          </Button>
        </>
      }
    >
      {confirmDiscard && (
        <div className="mb-3.5 flex flex-wrap items-center gap-2 rounded-lg border border-gold/40 bg-[#fdf4e4] px-3 py-2.5 text-xs text-ink">
          <AlertTriangle size={14} className="shrink-0 text-gold" />
          <span className="min-w-0 flex-1 font-medium">Discard unsaved changes?</span>
          <Button size="sm" variant="danger" onClick={() => { setConfirmDiscard(false); onClose(); }}>
            Discard
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </Button>
        </div>
      )}
      <form id="record-modal-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5">
        {formSections.map((section) => (
          <FormSection
            key={section.key}
            title={section.title}
            desc={section.desc}
            tone={section.tone}
            icon={SECTION_ICONS[section.icon]}
            count={section.fields.filter(([k]) => !(k === 'whatsapp' && hasContactPair && !separateWhatsApp)).length}
          >
        {section.fields.map(([key, label, type, requiredOrOptions]) => {
          const isRequired = requiredOrOptions === true;
          const fullSpan = type === 'textarea' || type === 'weekdays';

          // Same number by default: one "WhatsApp number is different" option
          // reveals the WhatsApp field, otherwise it stays hidden and the
          // contact number is used for WhatsApp too.
          if (key === 'whatsapp' && hasContactPair) {
            const dup = duplicatePhoneOwner(key);
            return (
              <div key={key} className="block text-xs font-semibold text-ink">
                <span>{label}</span>
                <label className="mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-pale/50 px-3 py-2.5 text-[11px] font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={separateWhatsApp}
                    onChange={(e) => toggleSeparateWhatsApp(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>WhatsApp number is different</span>
                </label>
                {separateWhatsApp ? (
                  <>
                    <input
                      type="text"
                      value={values[key] || ''}
                      onChange={(e) => change(key, e.target.value)}
                      placeholder="e.g. +92 300 1234567"
                      className={inputCls}
                    />
                    <span className={`mt-1 block text-[11px] font-normal ${dup ? 'font-semibold text-danger' : 'text-muted'}`}>
                      {dup
                        ? `This number already belongs to ${dup.name} (${dup.status || 'record'}) — please check for a duplicate`
                        : 'WhatsApp number used for messages'}
                    </span>
                  </>
                ) : (
                  <span className="mt-1 block text-[11px] font-normal text-muted">
                    Messages go to the contact number.
                  </span>
                )}
              </div>
            );
          }

          return (
            <label key={key} className={`block text-xs font-semibold text-ink ${fullSpan ? 'sm:col-span-2' : ''}`}>
              <span>
                {label}
                {isRequired && <span className="ml-0.5 text-danger">*</span>}
              </span>

              {type === 'select' ? (
                <select
                  required={isRequired}
                  value={values[key] || ''}
                  onChange={(e) => change(key, e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select…</option>
                  {String(requiredOrOptions || '')
                    .split('|')
                    .filter(Boolean)
                    .map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                </select>
              ) : type === 'currency-select' ? (
                <select
                  required={isRequired}
                  value={values[key] || 'PKR'}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className={inputCls}
                >
                  {PAYMENT_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.label}
                    </option>
                  ))}
                </select>
              ) : type === 'teacher-select' ? (
                <>
                  <input
                    list="academy-teachers-list"
                    required={isRequired}
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="Select or type teacher…"
                    className={inputCls}
                  />
                  <datalist id="academy-teachers-list">
                    {teacherList.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : type === 'student-select' ? (
                <>
                  <input
                    list="academy-students-list"
                    required={isRequired}
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="Select or type student…"
                    className={inputCls}
                  />
                  <datalist id="academy-students-list">
                    {studentList.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : type === 'related-select' ? (
                <>
                  <input
                    list="academy-related-list"
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="Select or type sibling / relative…"
                    className={inputCls}
                  />
                  <datalist id="academy-related-list">
                    {relatedPersonList.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : type === 'zoom-select' ? (
                <>
                  <input
                    list="academy-zoom-list"
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="Select or type Zoom email…"
                    className={inputCls}
                  />
                  <datalist id="academy-zoom-list">
                    {zoomList.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                </>
              ) : type === 'course-select' ? (
                <>
                  <input
                    list="academy-courses-list"
                    required={isRequired}
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="Select or type course…"
                    className={inputCls}
                  />
                  <datalist id="academy-courses-list">
                    {courseList.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </>
              ) : type === 'weekdays' ? (() => {
                const daysInfo = getPlanDaysInfo(values, { slots: studentActiveSlots });
                const shortOfPlan = Boolean(daysInfo.planDays) && daysInfo.missingDays > 0;
                return (
                <div className="mt-1.5 space-y-2">
                  <div className={`flex flex-wrap items-center gap-1.5 ${shortOfPlan ? 'rounded-lg ring-2 ring-gold/40' : ''}`}>
                    {WEEKDAYS.map((day) => {
                      const active = selectedDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleDay(day)}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                            active
                              ? 'border-brand bg-mint text-brand'
                              : 'border-line bg-pale text-muted hover:text-ink'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                    {shortOfPlan && (
                      <span className="rounded-md bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold text-gold">
                        {daysInfo.scheduledDays}/{daysInfo.planDays} days
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="e.g. Monday, Wednesday, Friday"
                    className={inputCls}
                  />
                </div>
                );
              })() : type === 'checkbox' ? (
                <label className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-pale/50 px-3 py-2.5 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={Boolean(values[key])}
                    onChange={(e) => change(key, e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>{values[key] ? 'Yes' : 'No'}</span>
                </label>
              ) : type === 'textarea' ? (
                <textarea
                  rows={3}
                  value={values[key] || ''}
                  onChange={(e) => change(key, e.target.value)}
                  placeholder="Add notes…"
                  className={`${inputCls} h-auto py-2.5`}
                />
              ) : (
                <input
                  type={type}
                  list={key === 'plan' && ['students', 'demos', 'intake'].includes(table) ? 'academy-plans-list' : undefined}
                  required={isRequired}
                  value={values[key] || ''}
                  onChange={(e) => change(key, e.target.value)}
                  onBlur={['fee', 'paymentAmount'].includes(key) ? (e) => handleMoneyBlur(key, e.target.value) : undefined}
                  placeholder={
                    type === 'time'
                      ? 'HH:MM'
                      : PHONE_FIELDS.includes(key)
                        ? key === 'parentPhone'
                          ? 'e.g. +92 300 1234567'
                          : 'e.g. 0300 1234567'
                        : key === 'fee'
                          ? (values.currency || 'PKR') === 'PKR'
                            ? 'e.g. 3000 / 4000 / 5000 / 6000'
                            : 'e.g. 30'
                          : key === 'paymentAmount'
                          ? (values.currency || 'PKR') === 'PKR'
                            ? 'e.g. 5000'
                            : 'e.g. 30'
                          : key === 'plan'
                            ? 'e.g. 3 days a week'
                            : ''
                  }
                  className={inputCls}
                />
              )}

              {(() => {
                const phoneKey = PHONE_FIELDS.includes(key);
                const dup = duplicatePhoneOwner(key);
                const hint =
                  dup
                    ? `This number already belongs to ${dup.name} (${dup.status || 'record'}) — please check for a duplicate`
                    : phoneKey
                    ? key === 'whatsapp'
                      ? 'Only needed when the WhatsApp number is different from the contact number'
                      : key === 'parentPhone'
                        ? 'Parent or guardian number'
                        : 'Phone number for calls and messages'
                    : key === 'email' || key === 'personalEmail'
                      ? table === 'students'
                        ? 'Required for an enrolled student'
                        : 'Optional — can stay empty for a demo/follow-up'
                      : key === 'fxRateToPKR'
                        ? 'Only for a foreign currency: how many PKR is 1 unit worth at payment time (e.g. 340 for GBP). Leave empty for PKR.'
                        : key === 'fee' || key === 'paymentAmount'
                          ? (() => {
                              const curr = values.currency || 'PKR';
                              if (curr === 'PKR') {
                                return 'PKR per month — fills automatically when a plan is selected. Typing £30 switches the currency.';
                              }
                              const eq = fmtMoneyWithPkr(values[key], values);
                              return eq && eq !== '—' && eq.includes('PKR')
                                ? `In ${curr} — ${eq}`
                                : `In ${curr} — add the exchange rate below to show the PKR equivalent. Type e.g. £30 and the currency is picked automatically.`;
                            })()
                        : type === 'time'
                          ? 'Pakistan time (PKT) — e.g. 18:00'
                          : key === 'date'
                            ? 'Class/demo date (PKT)'
                            : '';
                return hint ? (
                  <span className={`mt-1 block text-[11px] font-normal ${dup ? 'font-semibold text-danger' : 'text-muted'}`}>{hint}</span>
                ) : null;
              })()}

              {key === 'plan' && ['students', 'demos', 'intake'].includes(table) && (() => {
                const planCurrency = normalizeCurrency(values.currency || 'PKR') || 'PKR';
                const planOptions = getFeePlansForCurrency(planCurrency);
                const planDaysInfo = getPlanDaysInfo(values, { slots: studentActiveSlots });
                return (
                  <>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {planOptions.length === 0 ? (
                        <span className="text-[10px] font-medium text-muted">
                          No monthly plan prices are saved for {planCurrency} yet - enter the agreed fee yourself.
                        </span>
                      ) : (
                        planOptions.map((p) => {
                          const active = String(values.plan || '').toLowerCase().includes(String(p.daysPerWeek));
                          return (
                            <button
                              key={p.daysPerWeek}
                              type="button"
                              onClick={() =>
                                setValues((prev) => ({
                                  ...prev,
                                  plan: p.label,
                                  fee:
                                    (prev.currency || 'PKR') === 'PKR' &&
                                    (!String(prev.fee || '').trim() || standardFees.has(String(prev.fee || '').trim()))
                                      ? p.fee
                                      : prev.fee,
                                }))
                              }
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                                active
                                  ? 'border-brand bg-mint text-brand'
                                  : 'border-line bg-pale text-muted hover:border-brand/30 hover:text-ink'
                              }`}
                            >
                              {p.daysPerWeek}d · {planCurrency === 'PKR' ? `${Number(p.fee) / 1000}k` : p.formatted.replace('/month', '')}
                            </button>
                          );
                        })
                      )}
                      {planCurrency !== 'PKR' && (
                        <span className="text-[10px] font-semibold text-muted">({planCurrency})</span>
                      )}
                    </div>
                    {planDaysInfo.planDays && planDaysInfo.missingDays > 0 ? (
                      <div className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-gold/40 bg-[#fbf7ec] px-2 py-1.5 text-[10px] font-semibold leading-snug text-[#755d34]">
                        <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                        <span>
                          The plan is {planDaysInfo.planDays} days a week but only {planDaysInfo.scheduledDays} class day
                          {planDaysInfo.scheduledDays === 1 ? '' : 's'} selected - add {planDaysInfo.missingDays} more day
                          {planDaysInfo.missingDays === 1 ? '' : 's'} or change the plan.
                        </span>
                      </div>
                    ) : null}
                  </>
                );
              })()}

              {key === 'fee' && ['students', 'demos', 'intake'].includes(table) && (
                <div className="mt-1.5">
                  <FeePlanBadge record={values} showExact />
                </div>
              )}

              {type === 'time' && values[key] && (
                <div className="mt-1">
                  <TimeTag t={values[key]} />
                </div>
              )}
            </label>
          );
        })}

        {section.key === 'schedule' && table === 'students' && (
          <>
            <div className="flex items-start gap-2 rounded-xl border border-line bg-white/70 px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
              <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
              <span>
                Selecting class days and a class time automatically sets up the student&apos;s weekly timetable and upcoming classes.
              </span>
            </div>
            {selectedDays.length > 0 && (
              <div className="space-y-2 rounded-xl border border-line bg-white/70 px-3 py-2.5 sm:col-span-2">
                <b className="block text-[11px] font-bold text-ink">Class Time Per Day (PKT)</b>
                <p className="text-[11px] leading-relaxed text-muted">
                  Most students keep one time every day. If this teacher works different hours on different days, set each
                  day&apos;s own time here — for example Monday at 3:00 PM and Tuesday at 6:00 PM. Leave a day on the shared
                  class time above and it uses that time.
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {selectedDays.map((day) => (
                    <label key={day} className="flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                      <span className="w-24 shrink-0 text-[11px] font-bold text-ink">{day}</span>
                      <input
                        type="time"
                        value={studentDayTimes?.[day] || values.time || ''}
                        onChange={(e) => setStudentDayTime(day, e.target.value)}
                        className="h-8 min-w-0 flex-1 rounded-md border border-line bg-pale px-2 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white"
                        aria-label={`${day} class time`}
                      />
                      {studentDayTimes?.[day] && values.time && studentDayTimes[day] !== values.time && (
                        <span className="shrink-0 rounded bg-mint px-1.5 py-0.5 text-[10px] font-bold text-brand">Custom</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {section.key === 'payment' && table === 'students' && (
          <>
            {willRouteToFollowUp && (
              <div className="rounded-xl border border-gold/30 bg-white/70 px-3 py-2.5 text-[11px] text-[#755d34] sm:col-span-2">
                <b className="block font-bold">Payment Gate — saves to Follow-ups first</b>
                <span>
                  Payment status is not confirmed as <b>Paid</b> or <b>Free</b> yet. Saving now places this student in{' '}
                  <b>Follow-ups</b> instead of Enrolled Students so missing teacher or class timing tasks are not created until payment is confirmed.
                </span>
              </div>
            )}
            {enrollmentChecklist && !enrollmentChecklist.isComplete && (
              <div className="rounded-xl border border-gold/30 bg-white/70 px-3 py-2.5 text-[11px] text-[#755d34] sm:col-span-2">
                <b className="block font-bold">
                  Incomplete enrollment / pending payment — open tasks will be added to Tasks automatically:
                </b>
                <ul className="mt-1 list-disc pl-4">
                  {enrollmentChecklist.paymentPending && (
                    <li>Confirm payment status (currently {values.payment || 'Pending'})</li>
                  )}
                  {enrollmentChecklist.partialPayment && (
                    <li>
                      Remaining balance {fmtMoneyWithPkr(enrollmentChecklist.partialPayment.balance, values)} (paid{' '}
                      {fmtMoneyWithPkr(enrollmentChecklist.partialPayment.paidNum, values)} of{' '}
                      {fmtMoneyWithPkr(enrollmentChecklist.partialPayment.feeNum, values)})
                    </li>
                  )}
                  {enrollmentChecklist.missingFields.map((f) => (
                    <li key={f}>Missing: {f}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {section.key === 'attendance' && table === 'sessions' && values.type === 'Coverup' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-white/70 px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Coverup classes require a free 1-hour teacher window with no other regular class, demo, or coverup class at that time.
            </span>
          </div>
        )}

        {section.key === 'outcome' && table === 'demos' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-white/70 px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Keep Demo status updated after the trial. Agreed fee, amount paid, classes per week, and preferred days are optional here and carry over automatically if the student enrolls.
            </span>
          </div>
        )}

          </FormSection>
        ))}

        {table === 'teachers' && (
          <div className="space-y-2 rounded-xl border border-brand/20 bg-mint/40 px-3 py-2.5">
            <b className="block text-[11px] font-bold text-brand">Weekly Working Hours (PKT)</b>
            <p className="text-[11px] leading-relaxed text-ink">
              Set the hours this teacher can take demos and classes on each day. Bookings outside these hours are
              blocked automatically. Leave a day unset to keep it flexible, or mark it <b>Off</b> for a weekly day off.
              Example: Monday 3–7 PM, other days 6–10 PM.
            </p>
            <div className="space-y-1.5">
              {WEEKDAYS.map((day) => {
                const dayHours = teacherHours && day in teacherHours ? teacherHours[day] : undefined;
                const isOff = dayHours === null;
                const isSet = dayHours !== undefined && !isOff;
                return (
                  <div key={day} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                    <span className="w-24 text-[11px] font-bold text-ink">{day}</span>
                    <div className="flex rounded-md border border-line bg-pale p-0.5">
                      {[
                        ['work', 'Working'],
                        ['off', 'Off'],
                        ['unset', 'Not set'],
                      ].map(([mode, label]) => {
                        const active = mode === 'work' ? isSet : mode === 'off' ? isOff : dayHours === undefined;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              if (mode === 'work') setTeacherDayHours(day, isSet ? {} : { from: (dayHours && dayHours.from) || '18:00', to: (dayHours && dayHours.to) || '22:00' });
                              else if (mode === 'off') setTeacherDayHours(day, 'off');
                              else setTeacherDayHours(day, null);
                            }}
                            className={`rounded px-2 py-1 text-[10px] font-semibold transition ${
                              active ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    {isSet && (
                      <span className="flex items-center gap-1.5 text-[11px] text-muted">
                        <input
                          type="time"
                          value={dayHours.from}
                          onChange={(e) => setTeacherDayHours(day, { from: e.target.value })}
                          className="h-8 rounded-md border border-line bg-pale px-2 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white"
                          aria-label={`${day} start time`}
                        />
                        <span>to</span>
                        <input
                          type="time"
                          value={dayHours.to}
                          onChange={(e) => setTeacherDayHours(day, { to: e.target.value })}
                          className="h-8 rounded-md border border-line bg-pale px-2 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white"
                          aria-label={`${day} end time`}
                        />
                        <span className="font-semibold text-brand">
                          {pktClockSafe(dayHours.from)}–{pktClockSafe(dayHours.to)}
                        </span>
                      </span>
                    )}
                    {isOff && <span className="text-[11px] font-semibold text-danger">Day off — no classes or demos</span>}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setValues((prev) => {
                    const cleaned = {};
                    for (const day of WEEKDAYS) cleaned[day] = day === 'Monday' ? { from: '15:00', to: '19:00' } : { from: '18:00', to: '22:00' };
                    return { ...prev, weeklyHours: cleaned, availability: formatWeeklyHours(cleaned) };
                  })
                }
                className="rounded-md border border-brand/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand transition hover:border-brand"
              >
                Apply example: Mon 3–7 PM, other days 6–10 PM
              </button>
              <button
                type="button"
                onClick={() =>
                  setValues((prev) => {
                    const cleaned = {};
                    for (const day of WEEKDAYS) cleaned[day] = { from: '18:00', to: '22:00' };
                    return { ...prev, weeklyHours: cleaned, availability: formatWeeklyHours(cleaned) };
                  })
                }
                className="rounded-md border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-brand/30"
              >
                Same hours every day (6–10 PM)
              </button>
            </div>
            {teacherHours && (
              <p className="text-[11px] font-semibold text-brand">
                Saved hours preview: {formatWeeklyHours(teacherHours) || 'No specific days set — flexible every day.'}
              </p>
            )}
          </div>
        )}

        {hasChecksBlock && (
          <FormSection
            title="Checks & suggestions"
            desc="Teacher availability, shared-class confirmation and timing hints for what you entered."
            tone="emerald"
            icon={CheckCircle2}
          >
        {showSharedBlock && (
          <div className="space-y-2 rounded-xl border border-brand/25 bg-mint/40 px-3 py-2.5 text-xs sm:col-span-2">
            <b className="block font-bold text-brand">
              Shared Teacher &amp; Time Confirmation ({values.relationType || 'Related Students'})
            </b>
            <p className="text-[11px] leading-relaxed text-ink">
              Sharing one teacher at the exact same start time is an exception strictly for related students studying together.
              {values.relatedTo ? ` Linked to: ${values.relatedTo}.` : ''}
            </p>
            {sharedValidationError && (
              <div className="text-[11px] font-semibold text-danger">{sharedValidationError}</div>
            )}
            <label className="flex items-center gap-2 rounded-lg border border-brand/20 bg-white px-3 py-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={Boolean(values.sharedConfirmed)}
                onChange={(e) => change('sharedConfirmed', e.target.checked)}
                className="size-4 accent-brand"
              />
              <span>
                I confirm these related students will take this {table === 'demos' ? 'demo' : 'class'} together with the same teacher at the same time.
              </span>
            </label>
          </div>
        )}

        {showFreeTeachersBlock && (
          <div className="rounded-xl border border-brand/20 bg-pale/60 px-3 py-2.5 text-xs sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[11px] font-bold text-ink">
                {freeTeachers.length} active teacher{freeTeachers.length === 1 ? '' : 's'} free at this time
              </b>
              <button
                type="button"
                onClick={() => setShowFreeTeachers((v) => !v)}
                className="text-[11px] font-semibold text-brand-2 hover:underline"
              >
                {showFreeTeachers ? 'Hide' : 'Show'}
              </button>
            </div>
            {showFreeTeachers && (
              freeTeachers.length === 0 ? (
                <p className="mt-1 text-[11px] text-danger">
                  No active teacher is free in a full 1-hour window here. Try another time or free a demo slot via attendance.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {freeTeachers.slice(0, 12).map((t) => {
                    const picked = normalize(values.teacher) === normalize(t.name);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => change('teacher', t.name)}
                        title={[t.subjects ? `Subjects: ${t.subjects}` : '', t.weeklyHoursLabel ? `Hours: ${t.weeklyHoursLabel}` : ''].filter(Boolean).join(' · ') || 'Click to assign teacher'}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          picked
                            ? 'border-brand bg-brand text-white'
                            : t.subjectMatch
                              ? 'border-brand/30 bg-mint text-brand hover:border-brand'
                              : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                        }`}
                      >
                        <span>{t.name}</span>
                        {t.weeklyHoursLabel && !picked && (
                          <span className="rounded bg-pale px-1 text-[9px] font-bold text-muted">{t.weeklyHoursLabel}</span>
                        )}
                        {t.subjectMatch && !picked && (
                          <span className="rounded bg-white px-1 text-[9px] font-bold text-brand">Match</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )
            )}
          </div>
        )}

        {showAvailabilityBlock && (
          <div
            className={`space-y-2 rounded-xl border px-3 py-2.5 text-xs sm:col-span-2 ${
              availabilityCheck.available
                ? 'border-brand/20 bg-mint/50 text-brand'
                : 'border-danger/30 bg-danger/10 text-danger'
            }`}
          >
            <div className="flex items-start gap-2 font-semibold">
              {availabilityCheck.available ? (
                <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              )}
              <span>{availabilityCheck.label}</span>
            </div>

            {!availabilityCheck.available && (availabilityCheck.conflicts || []).length > 1 && (
              <ul className="list-disc space-y-0.5 pl-6 text-[11px]">
                {availabilityCheck.conflicts.slice(0, 4).map((c, idx) => (
                  <li key={`${c.id || idx}-${c.weekday || c.time}`}>
                    {c.kind}: {c.label} — {c.weekday ? `${c.weekday} ` : ''}
                    {c.date ? `(${c.date}) ` : ''}at {c.time}
                  </li>
                ))}
              </ul>
            )}

            {!availabilityCheck.available &&
              !values.studyTogether &&
              ['demos', 'students', 'slots', 'sessions'].includes(table) && (
                <div className="border-t border-danger/20 pt-2 text-[11px] text-ink">
                  Siblings or relatives studying together? Select <b>Related Student</b>, <b>Relation</b>, add <b>Shared Notes</b>, enable <b>Study Together</b>, and confirm. Separate-study siblings require different teachers or 1-hour apart timings.
                </div>
              )}

            {!availabilityCheck.available &&
              table === 'demos' &&
              availabilityCheck.canFreeByAbsence &&
              availabilityCheck.regularTargetsToMark?.length > 0 &&
              onQuickMarkAttendance && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-danger/20 pt-2 text-[11px] text-ink">
                  <span>
                    If the regular student is not attending on {values.date}, mark attendance first to free this demo time:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {availabilityCheck.regularTargetsToMark.map((target) => (
                      <React.Fragment key={target.id || target.name}>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onQuickMarkAttendance(target, 'studentMark', 'Absent')}
                        >
                          Mark {target.name} Absent
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onQuickMarkAttendance(target, 'studentMark', 'Excused')}
                        >
                          Mark {target.name} Excused
                        </Button>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}
          </FormSection>
        )}
        {['students', 'demos', 'intake'].includes(table) && (
          <datalist id="academy-plans-list">
            {getFeePlansForCurrency(values.currency || 'PKR').map((p) => (
              <option key={p.label} value={p.label}>
                {p.formatted}
              </option>
            ))}
          </datalist>
        )}
      </form>
    </ModalShell>
  );
}

export function ImportModal({ modal, data, onImportDone, onClose }) {
  const sheets = Object.keys(modal.parsed || {});
  const [sheet, setSheet] = useState(sheets[0] || '');
  const [table, setTable] = useState(modal.table || 'students');
  const [mode, setMode] = useState('append');
  const [error, setError] = useState('');

  const handleImport = () => {
    const rows = modal.parsed[sheet] || [];
    const fields = TABLES[table].fields;
    const existing = data[table] || [];

    const converted = rows
      .map((r) => {
        const out = {};
        for (const [key, label] of fields) {
          const found = Object.keys(r).find(
            (k) =>
              normalize(k) === normalize(label) ||
              normalize(k) === normalize(key) ||
              aliasMatch(table, key, k)
          );
          if (found) {
            let val = r[found];
            if (val instanceof Date) {
              val =
                key === 'joined' || key === 'date' || key === 'created'
                  ? val.toISOString().slice(0, 10)
                  : val.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
            }
            out[key] = key === 'allDay'
              ? val === true || /^(true|yes|1)$/i.test(String(val))
              : val == null ? '' : String(val);
          }
        }
        const prefix = { students: 'P', demos: 'D', leads: 'L', teachers: 'T', events: 'E', tasks: 'TK', sessions: 'S', slots: 'SL', zoom: 'Z' }[table] || 'I';
        out.id = out.id || genId(prefix);
        return out;
      })
      .filter((x) => Object.keys(x).length > 1);

    const requiredKeys = fields.filter((field) => field[3]).map((field) => field[0]);
    const validRows = converted.filter((row) => requiredKeys.every((key) => String(row[key] ?? '').trim()));
    const skipped = converted.length - validRows.length;
    if (!validRows.length) {
      setError(`No usable rows found. Check that ${requiredKeys.join(' and ')} ${requiredKeys.length === 1 ? 'is' : 'are'} included.`);
      return;
    }
    setError('');

    let nextRows;
    if (mode === 'replace') {
      nextRows = validRows;
    } else {
      const keyOf = (r) =>
        table === 'events'
          ? `${normalize(r.title)}|${r.date || ''}|${r.time || ''}`
          : table === 'demos'
          ? `${normalize(r.name)}|${r.date || ''}`
          : table === 'sessions'
            ? `${normalize(r.name)}|${r.date || ''}|${r.time || ''}`
            : normalize(r.name || r.person || r.email);
      const merged = [...validRows];
      for (const old of existing) {
        const idx = merged.findIndex((x) => keyOf(x) === keyOf(old) && keyOf(x) !== '');
        if (idx >= 0) merged[idx] = { ...old, ...merged[idx], id: old.id };
        else merged.push(old);
      }
      nextRows = merged;
    }

    onImportDone(table, nextRows, validRows.length, skipped);
  };

  return (
    <ModalShell
      eyebrow="IMPORT SPREADSHEET"
      title="Import from a spreadsheet"
      sub={`${modal.file} · ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} found`}
      maxWidth="max-w-[520px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!sheet} onClick={handleImport}>
            <FileUp size={15} /> Import Data
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <div role="alert" className="rounded-xl border border-danger/20 bg-danger/5 px-3 py-2 text-xs text-danger">{error}</div>}
        <FormSection
          title="Source & destination"
          desc="Pick the sheet and the section it should update."
          tone="brand"
          icon={FileUp}
        >
        <label className="block text-xs font-semibold text-ink">
          Sheet
          <select
            value={sheet}
            onChange={(e) => setSheet(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0"
          >
            <option value="">Choose a sheet…</option>
            {sheets.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-ink">
          Import into section
          <select
            value={table}
            onChange={(e) => setTable(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0"
          >
            {ENTITY_KEYS.filter((x) => x !== 'users').map((t) => (
              <option key={t} value={t}>
                {TABLES[t].title}
              </option>
            ))}
          </select>
        </label>
        </FormSection>

        <div className="rounded-xl border border-line bg-pale p-3 text-xs">
          {sheet ? (
            <>
              <b className="block font-semibold text-ink">
                {(modal.parsed[sheet] || []).length} rows found
              </b>
              <p className="mt-1 text-[11px] text-muted">
                Review the sheet and destination before importing. Matching entries update existing records.
              </p>
              <div className="mt-3 space-y-2">
                {(modal.parsed[sheet] || []).slice(0, 3).map((row, index) => (
                  <div key={index} className="rounded-lg border border-line bg-white p-2.5">
                    <b className="mb-1 block text-[10px] uppercase tracking-wide text-muted">Sample row {index + 1}</b>
                    <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
                      {Object.entries(row).slice(0, 8).map(([key, value]) => (
                        <div key={key} className="min-w-0 break-words"><span className="font-semibold text-ink">{key}:</span> <span className="text-muted">{String(value ?? '') || '—'}</span></div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <span className="text-muted">Select a sheet to preview its rows.</span>
          )}
        </div>

        <FormSection
          title="Import mode"
          desc="Merge keeps existing records; replace starts the section fresh."
          tone="amber"
          icon={CheckSquare}
        >
        <div className="space-y-2 text-xs text-ink sm:col-span-2">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === 'append'}
              onChange={() => setMode('append')}
              className="accent-brand"
            />
            Merge with existing {TABLES[table].title.toLowerCase()}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
              className="accent-brand"
            />
            Replace all {TABLES[table].title.toLowerCase()}
          </label>
          {mode === 'replace' && <p className="rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-[11px] text-danger">This replaces every existing {TABLES[table].title.toLowerCase()} record. Make sure the sheet contains the complete list.</p>}
        </div>
        </FormSection>
      </div>
    </ModalShell>
  );
}

export function InviteModal({ onInvite, onClose }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Manager');
  const [busy, setBusy] = useState(false);

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onInvite({ name, email, role });
    setBusy(false);
    onClose();
  };

  return (
    <ModalShell
      eyebrow="TEAM ACCESS"
      title="Invite a team member"
      sub="They will receive an invitation email to set their password."
      maxWidth="max-w-[480px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="invite-modal-form" variant="primary" disabled={busy}>
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
            Send invitation
          </Button>
        </>
      }
    >
      <form id="invite-modal-form" onSubmit={handleSubmit} className="space-y-3.5">
        <FormSection
          title="Team member"
          desc="Name and email the invitation is sent to."
          tone="brand"
          icon={UserRound}
        >
          <label className="block text-xs font-semibold text-ink">
            Full name
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </label>
          <label className="block text-xs font-semibold text-ink">
            Email address
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputCls}
            />
          </label>
        </FormSection>
        <FormSection title="Access" desc="What the invited member can open." tone="violet" icon={Shield}>
          <label className="block text-xs font-semibold text-ink sm:col-span-2">
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
              <option value="Manager">Manager</option>
              <option value="Attendance">Attendance</option>
              <option value="Admin">Admin</option>
            </select>
          </label>
        </FormSection>
        <div className="flex items-start gap-2 rounded-xl border border-line bg-pale p-3 text-[11px] leading-relaxed text-muted">
          <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
          <span>
            Invitations are sent securely to authorized staff members. Public sign-ups remain disabled.
          </span>
        </div>
      </form>
    </ModalShell>
  );
}
