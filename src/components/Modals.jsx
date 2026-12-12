import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  CircleHelp,
  FileUp,
  GraduationCap,
  LoaderCircle,
  PhoneCall,
  Send,
  Shield,
  Users,
  Video,
} from 'lucide-react';
import {
  ACADEMY_FEE_PLANS,
  ENTITY_KEYS,
  TABLES,
  WEEKDAYS,
  feeForPlan,
  genId,
  normalize,
  parseWeekdays,
  todayISO,
} from '../lib/constants.js';
import {
  checkTeacherAvailability,
  checkTeacherWeeklyAvailability,
  findAvailableTeachers,
  findStudentFor,
  getStudentMissingEnrollmentFields,
  isPaymentConfirmed,
  validateSharedIntent,
} from '../lib/syncEngine.js';
import { getAllCourseTitles } from '../lib/courses.js';
import { Button, ModalShell, TimeTag } from './ui.jsx';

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

export function QuickAddModal({ setModal, onClose }) {
  return (
    <ModalShell
      eyebrow="QUICK ACTION"
      title="What would you like to add?"
      sub="Everything you add updates the student timetable, teacher schedule, and attendance."
      maxWidth="max-w-[460px]"
      onClose={onClose}
    >
      <div className="divide-y divide-line">
        {[
          ['tasks', 'Add a task', 'Track a follow-up, fee reminder, or schedule change', CheckSquare],
          ['events', 'Schedule an event', 'Add a meeting, fee reminder, or academy event', CalendarRange],
          ['leads', 'Add a lead', 'Save a new prospective student inquiry', Users],
          ['demos', 'Book a demo', 'Schedule a trial class and assign teachers', Video],
          ['followup', 'Add a follow-up', 'Track a committed or post-demo student awaiting payment', PhoneCall],
          ['students', 'Enroll a student', 'Add an enrolled student and set their weekly classes', GraduationCap],
          ['sessions', 'Add a class', 'Add a dated class to today\'s attendance', CalendarDays],
          ['coverup', 'Schedule a coverup class', 'Book a makeup class for a missed regular class in a free 1-hour window', CalendarDays],
        ].map(([t, title, sub, Icon]) => (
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
        ))}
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
        const matchedFee = feeForPlan(v);
        if (matchedFee && (!String(prev.fee || '').trim() || standardFees.has(String(prev.fee || '').trim()))) {
          next.fee = matchedFee;
        }
      }
      return next;
    });

  const selectedDays = useMemo(() => parseWeekdays(values.days), [values.days]);
  const [showFreeTeachers, setShowFreeTeachers] = useState(true);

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
      time: values.time,
      end: values.end || '',
      duration: Number(values.duration) || 30,
      bookingKind: table === 'demos' ? 'demo' : values.type === 'Coverup' ? 'coverup' : 'class',
      course: values.course || '',
      excludeStudentId: table === 'slots' ? values.studentId || '' : values._existing || values.id || '',
      excludeStudentName: table === 'slots' ? values.studentName || '' : values.name || '',
    }).filter((t) => t.available);
  }, [table, data, values.time, values.date, values.end, values.weekday, values.duration, values.type, values.course, values._existing, values.id, values.name, values.studentId, values.studentName, selectedDays]);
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
          const matchedFee = feeForPlan(next.plan);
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
      return checkTeacherWeeklyAvailability(data, values.teacher, targetDays, values.time, 30, {
        excludeStudentId: values._existing || values.id || '',
        excludeStudentName: values.name || '',
        effectiveFrom: values.joined || '',
        ignoreSameStudentSlots: true,
        candidateRecord: values,
      });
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

  const isBlocked = Boolean((availabilityCheck && !availabilityCheck.available) || sharedValidationError);

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isBlocked) return;
    onSave(table, values);
  };

  return (
    <ModalShell
      eyebrow={values._existing ? 'EDIT DETAILS' : 'ADD NEW'}
      title={`${values._existing ? 'Edit' : 'Add'} ${cfg.singular}`}
      sub="Changes save automatically across schedules, teachers, and Zoom accounts."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="record-modal-form" variant="primary" disabled={isBlocked}>
            <Check size={15} /> Save {cfg.singular}
          </Button>
        </>
      }
    >
      <form id="record-modal-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {cfg.fields
          .filter(([key]) => !(table === 'sessions' && key === 'makeupForDate' && values.type !== 'Coverup'))
          .map(([key, label, type, requiredOrOptions]) => {
          const isRequired = requiredOrOptions === true;
          const fullSpan = type === 'textarea' || type === 'weekdays';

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
              ) : type === 'weekdays' ? (
                <div className="mt-1.5 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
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
                  </div>
                  <input
                    type="text"
                    value={values[key] || ''}
                    onChange={(e) => change(key, e.target.value)}
                    placeholder="e.g. Monday, Wednesday, Friday"
                    className={inputCls}
                  />
                </div>
              ) : type === 'checkbox' ? (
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
                  placeholder={type === 'time' ? 'HH:MM' : key === 'fee' ? 'e.g. 3000 / 4000 / 5000 / 6000' : key === 'plan' ? 'e.g. 3 days a week' : ''}
                  className={inputCls}
                />
              )}

              {key === 'plan' && ['students', 'demos', 'intake'].includes(table) && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {ACADEMY_FEE_PLANS.map((p) => {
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
                              !String(prev.fee || '').trim() || standardFees.has(String(prev.fee || '').trim())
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
                        {p.daysPerWeek}d · {Number(p.fee) / 1000}k
                      </button>
                    );
                  })}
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

        {table === 'demos' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-pale px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Keep Demo status updated after the trial. Agreed fee, amount paid, classes per week, and preferred days are optional here and carry over automatically if the student enrolls.
            </span>
          </div>
        )}

        {table === 'students' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-pale px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Selecting class days and a class time automatically sets up the student&apos;s weekly timetable and upcoming classes.
            </span>
          </div>
        )}

        {table === 'students' && willRouteToFollowUp && (
          <div className="rounded-xl border border-gold/30 bg-[#fbf7ec] px-3 py-2.5 text-[11px] text-[#755d34] sm:col-span-2">
            <b className="block font-bold">Payment Gate — saves to Follow-ups first</b>
            <span>
              Payment status is not confirmed as <b>Paid</b> or <b>Free</b> yet. Saving now places this student in{' '}
              <b>Follow-ups</b> instead of Enrolled Students so missing teacher or class timing tasks are not created until payment is confirmed.
            </span>
          </div>
        )}

        {table === 'students' && enrollmentChecklist && !enrollmentChecklist.isComplete && (
          <div className="rounded-xl border border-gold/30 bg-[#fbf7ec] px-3 py-2.5 text-[11px] text-[#755d34] sm:col-span-2">
            <b className="block font-bold">
              Incomplete enrollment / pending payment — open tasks will be added to Tasks automatically:
            </b>
            <ul className="mt-1 list-disc pl-4">
              {enrollmentChecklist.paymentPending && (
                <li>Confirm payment status (currently {values.payment || 'Pending'})</li>
              )}
              {enrollmentChecklist.partialPayment && (
                <li>
                  Remaining balance PKR {enrollmentChecklist.partialPayment.balance} (paid PKR{' '}
                  {enrollmentChecklist.partialPayment.paidNum} of PKR {enrollmentChecklist.partialPayment.feeNum})
                </li>
              )}
              {enrollmentChecklist.missingFields.map((f) => (
                <li key={f}>Missing: {f}</li>
              ))}
            </ul>
          </div>
        )}

        {table === 'sessions' && values.type === 'Coverup' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-pale px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Coverup classes require a free 1-hour teacher window with no other regular class, demo, or coverup class at that time.
            </span>
          </div>
        )}

        {['demos', 'students', 'slots', 'sessions'].includes(table) && values.studyTogether && (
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

        {['demos', 'students', 'slots', 'sessions'].includes(table) && values.time && (table === 'slots' ? values.weekday : table === 'students' ? selectedDays.length > 0 : Boolean(values.date)) && (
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
                        title={t.subjects ? `Subjects: ${t.subjects}` : 'Click to assign teacher'}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          picked
                            ? 'border-brand bg-brand text-white'
                            : t.subjectMatch
                              ? 'border-brand/30 bg-mint text-brand hover:border-brand'
                              : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                        }`}
                      >
                        <span>{t.name}</span>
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

        {availabilityCheck && availabilityCheck.label !== 'Unchecked' && (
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
        {['students', 'demos', 'intake'].includes(table) && (
          <datalist id="academy-plans-list">
            {ACADEMY_FEE_PLANS.map((p) => (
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
            out[key] = val == null ? '' : String(val);
          }
        }
        out.id =
          out.id ||
          genId(table === 'students' ? 'P' : table === 'demos' ? 'D' : table === 'leads' ? 'L' : 'I');
        return out;
      })
      .filter((x) => Object.keys(x).length > 1);

    let nextRows;
    if (mode === 'replace') {
      nextRows = converted;
    } else {
      const keyOf = (r) =>
        table === 'demos'
          ? `${normalize(r.name)}|${r.date || ''}`
          : table === 'sessions'
            ? `${normalize(r.name)}|${r.date || ''}|${r.time || ''}`
            : normalize(r.name || r.person || r.email);
      const merged = [...converted];
      for (const old of existing) {
        const idx = merged.findIndex((x) => keyOf(x) === keyOf(old) && keyOf(x) !== '');
        if (idx >= 0) merged[idx] = { ...old, ...merged[idx], id: old.id };
        else merged.push(old);
      }
      nextRows = merged;
    }

    onImportDone(table, nextRows, converted.length);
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

        <div className="rounded-xl border border-line bg-pale p-3 text-xs">
          {sheet ? (
            <>
              <b className="block font-semibold text-ink">
                {(modal.parsed[sheet] || []).length} rows found
              </b>
              <p className="mt-1 text-[11px] text-muted">
                Matching entries are updated automatically across related sections.
              </p>
            </>
          ) : (
            <span className="text-muted">Select a sheet to preview its rows.</span>
          )}
        </div>

        <div className="space-y-2 text-xs text-ink">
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
        </div>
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
        <label className="block text-xs font-semibold text-ink">
          Role
          <select value={role} onChange={(e) => setRole(e.target.value)} className={inputCls}>
            <option value="Manager">Manager</option>
            <option value="Attendance">Attendance</option>
            <option value="Admin">Admin</option>
          </select>
        </label>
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
