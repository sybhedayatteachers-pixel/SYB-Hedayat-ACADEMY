import {
  DATA_VERSION,
  ENTITY_KEYS,
  WEEKDAYS,
  genId,
  normalize,
  parseWeekdays,
  todayISO,
} from './constants.js';

const MARK_SET = new Set(['Present', 'Absent', 'Excused']);

const cloneData = (d) => ({
  version: Math.max(Number(d?.version) || 1, DATA_VERSION),
  students: Array.isArray(d?.students) ? d.students.map((x) => ({ ...x })) : [],
  demos: Array.isArray(d?.demos) ? d.demos.map((x) => ({ ...x })) : [],
  leads: Array.isArray(d?.leads) ? d.leads.map((x) => ({ ...x })) : [],
  teachers: Array.isArray(d?.teachers) ? d.teachers.map((x) => ({ ...x })) : [],
  sessions: Array.isArray(d?.sessions) ? d.sessions.map((x) => ({ ...x })) : [],
  slots: Array.isArray(d?.slots) ? d.slots.map((x) => ({ ...x })) : [],
  zoom: Array.isArray(d?.zoom) ? d.zoom.map((x) => ({ ...x })) : [],
  users: Array.isArray(d?.users) ? d.users.map((x) => ({ ...x })) : [],
});

const toMinutes = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};

export const sessionStudentName = (s) => s?.name || s?.studentName || s?.student || 'Student';

export const deriveSessionStatus = (s) => {
  if (MARK_SET.has(s?.studentMark) || MARK_SET.has(s?.teacherMark)) return 'Recorded';
  return 'Pending';
};

export const isSessionPending = (s, refDate = todayISO()) =>
  Boolean(s?.date) && s.date <= refDate && !MARK_SET.has(s?.studentMark);

export function findStudentFor(students, idOrName) {
  if (!idOrName) return null;
  const byId = students.find((s) => s.id === idOrName);
  if (byId) return byId;
  const norm = normalize(idOrName);
  if (!norm) return null;
  return students.find((s) => normalize(s.name) === norm) || null;
}

export function findTeacherFor(teachers, idOrName) {
  if (!idOrName) return null;
  const byId = teachers.find((t) => t.id === idOrName);
  if (byId) return byId;
  const norm = normalize(idOrName);
  if (!norm) return null;
  return teachers.find((t) => normalize(t.name) === norm) || null;
}

export function hydrateAndRepairData(raw) {
  const next = cloneData(raw);

  // Build lookup maps
  const studentByNorm = new Map();
  for (const s of next.students) {
    if (s.name) studentByNorm.set(normalize(s.name), s);
  }
  const teacherByNorm = new Map();
  for (const t of next.teachers) {
    if (t.name) teacherByNorm.set(normalize(t.name), t);
  }

  // Link slots -> students & teachers, pause slots for non-Enrolled students
  next.slots = next.slots.map((slot) => {
    const stu =
      (slot.studentId ? next.students.find((s) => s.id === slot.studentId) : null) ||
      studentByNorm.get(normalize(slot.studentName));
    const tea = teacherByNorm.get(normalize(slot.teacher));
    const updated = {
      ...slot,
      studentId: stu?.id || slot.studentId || '',
      studentName: stu?.name || slot.studentName || '',
      teacherId: tea?.id || slot.teacherId || '',
      teacher: tea?.name || slot.teacher || '',
    };
    if (stu && ['Paused', 'Withdrawn'].includes(stu.status) && updated.status === 'Active') {
      updated.status = 'Paused';
    }
    return updated;
  });

  // Link sessions -> students & teachers, derive accurate status
  next.sessions = next.sessions.map((sess) => {
    const stu =
      (sess.student ? next.students.find((s) => s.id === sess.student) : null) ||
      studentByNorm.get(normalize(sessionStudentName(sess)));
    const tea = teacherByNorm.get(normalize(sess.teacher));
    const studentMark = MARK_SET.has(sess.studentMark) ? sess.studentMark : '';
    const teacherMark = MARK_SET.has(sess.teacherMark) ? sess.teacherMark : '';
    const updated = {
      ...sess,
      student: stu?.id || sess.student || '',
      name: stu?.name || sess.name || sess.studentName || '',
      teacher: tea?.name || sess.teacher || '',
      studentMark,
      teacherMark,
    };
    updated.status = deriveSessionStatus(updated);
    return updated;
  });

  // Sync student days from active slots if student has active slots
  for (const stu of next.students) {
    const stuSlots = next.slots.filter(
      (sl) =>
        sl.status !== 'Paused' &&
        (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
    );
    if (stuSlots.length > 0) {
      const daysOrdered = [...new Set(stuSlots.map((sl) => sl.weekday).filter(Boolean))].sort(
        (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
      );
      if (daysOrdered.length) {
        stu.days = daysOrdered.join(', ');
      }
      if (!stu.time && stuSlots[0].time) stu.time = stuSlots[0].time;
      if (!stu.teacher && stuSlots[0].teacher) stu.teacher = stuSlots[0].teacher;
    }
  }

  // Link Zoom accounts cleanly
  for (const z of next.zoom) {
    if (!z.person) continue;
    const pNorm = normalize(z.person);
    if (z.type === 'Teacher') {
      const t = teacherByNorm.get(pNorm);
      if (t) {
        if (!t.zoom) t.zoom = z.id;
        if (!t.link && z.meeting) t.link = z.meeting;
        if (z.status === 'Available') z.status = 'Assigned';
      }
    } else {
      const s = studentByNorm.get(pNorm);
      if (s) {
        if (!s.zoom) s.zoom = z.id;
        if (!s.link && z.meeting) s.link = z.meeting;
        if (z.status === 'Available') z.status = 'Assigned';
      }
    }
  }

  return next;
}

export function recurringFor(date, data) {
  if (!date || !data?.slots) return [];
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return [];
  const weekday = d.toLocaleDateString('en', { weekday: 'long' });

  return data.slots.filter((slot) => {
    if (slot.status !== 'Active' || slot.weekday !== weekday) return false;
    if (slot.from && slot.from > date) return false;
    if (slot.until && slot.until < date) return false;
    const stu = findStudentFor(data.students || [], slot.studentId || slot.studentName);
    if (stu && ['Paused', 'Withdrawn'].includes(stu.status)) return false;
    return true;
  });
}

export function getDaySessions(date, data) {
  const persisted = (data?.sessions || []).filter((s) => s.date === date);
  const templates = recurringFor(date, data)
    .filter(
      (slot) =>
        !persisted.some(
          (s) =>
            (slot.studentId && s.student && s.student === slot.studentId) ||
            normalize(sessionStudentName(s)) === normalize(slot.studentName)
        )
    )
    .map((slot) => ({
      id: `template-${slot.id}`,
      slotId: slot.id,
      student: slot.studentId || findStudentFor(data.students || [], slot.studentName)?.id || '',
      name: slot.studentName,
      type: 'Class',
      date,
      time: slot.time || '',
      duration: Number(slot.duration) || 30,
      teacher: slot.teacher || '',
      status: 'Not created',
      studentMark: '',
      teacherMark: '',
      notes: '',
      template: true,
    }));

  return [...persisted, ...templates].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

export function getPendingAttendance(data, refDate = todayISO()) {
  return (data?.sessions || [])
    .filter((s) => isSessionPending(s, refDate))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || ''));
}

export function getOverdueSessions(data, refDate = todayISO()) {
  return (data?.sessions || [])
    .filter((s) => s.date && s.date < refDate && !MARK_SET.has(s.studentMark))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || ''));
}

export function getStudentSummary(student, data) {
  if (!student) return null;
  const sNorm = normalize(student.name);
  const slots = (data?.slots || []).filter(
    (sl) => sl.studentId === student.id || (sNorm && normalize(sl.studentName) === sNorm)
  );
  const sessions = (data?.sessions || [])
    .filter((s) => s.student === student.id || (sNorm && normalize(sessionStudentName(s)) === sNorm))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const present = sessions.filter((s) => s.studentMark === 'Present').length;
  const absent = sessions.filter((s) => s.studentMark === 'Absent').length;
  const excused = sessions.filter((s) => s.studentMark === 'Excused').length;
  const markedTotal = present + absent + excused;
  const attendanceRate = markedTotal ? Math.round((present / markedTotal) * 100) : null;
  const pendingCount = sessions.filter((s) => isSessionPending(s)).length;
  const zoomAccount = (data?.zoom || []).find(
    (z) => (student.zoom && z.id === student.zoom) || (sNorm && normalize(z.person) === sNorm)
  );

  return {
    slots,
    activeSlots: slots.filter((sl) => sl.status === 'Active'),
    sessions,
    present,
    absent,
    excused,
    markedTotal,
    attendanceRate,
    pendingCount,
    zoomAccount,
  };
}

export function getTeacherSummary(teacher, data) {
  if (!teacher) return null;
  const tNorm = normalize(teacher.name);
  const students = (data?.students || []).filter(
    (s) => tNorm && normalize(s.teacher) === tNorm && s.status === 'Enrolled'
  );
  const slots = (data?.slots || []).filter(
    (sl) => tNorm && normalize(sl.teacher) === tNorm && sl.status === 'Active'
  );
  const todaySessions = getDaySessions(todayISO(), data).filter(
    (s) => tNorm && normalize(s.teacher) === tNorm
  );
  const upcomingDemos = (data?.demos || []).filter(
    (d) => d.date >= todayISO() && d.status !== 'Cancelled' && tNorm && normalize(d.teacher) === tNorm
  );
  const zoomAccount = (data?.zoom || []).find(
    (z) => (teacher.zoom && z.id === teacher.zoom) || (tNorm && normalize(z.person) === tNorm)
  );

  return { students, slots, todaySessions, upcomingDemos, zoomAccount };
}

function checkBookingConflict(data, table, clean, existingId) {
  if (['sessions', 'demos'].includes(table) && clean.date && clean.time) {
    const start = toMinutes(clean.time);
    if (start == null) return null;
    const end = clean.end ? toMinutes(clean.end) : start + (Number(clean.duration) || 30);
    const personNorm = normalize(clean.name || clean.studentName);
    const teacherNorm = normalize(clean.teacher);

    const pool = [
      ...(data.sessions || []).map((x) => ({ ...x, _table: 'sessions' })),
      ...(data.demos || []).filter((x) => x.status !== 'Cancelled').map((x) => ({ ...x, _table: 'demos' })),
    ];

    const clash = pool.find((x) => {
      if (x.id === existingId && x._table === table) return false;
      if (x.date !== clean.date || !x.time) return false;
      const sameTeacher = teacherNorm && normalize(x.teacher) === teacherNorm;
      const sameStudent = personNorm && normalize(sessionStudentName(x)) === personNorm;
      if (!sameTeacher && !sameStudent) return false;
      const otherStart = toMinutes(x.time);
      if (otherStart == null) return false;
      const otherEnd = x.end ? toMinutes(x.end) : otherStart + (Number(x.duration) || 30);
      return start < otherEnd && otherStart < end;
    });

    if (clash) {
      return `Booking conflict with ${clash.name || clash.teacher || clash.id} at ${clash.time} on ${clash.date}.`;
    }
  }

  if (table === 'slots' && clean.weekday && clean.time && clean.status !== 'Paused') {
    const start = toMinutes(clean.time);
    if (start == null) return null;
    const end = start + (Number(clean.duration) || 30);
    const stuNorm = normalize(clean.studentName);
    const teaNorm = normalize(clean.teacher);

    const clash = (data.slots || []).find((x) => {
      if (x.id === existingId || x.status === 'Paused') return false;
      if (x.weekday !== clean.weekday || !x.time) return false;
      const sameTeacher = teaNorm && normalize(x.teacher) === teaNorm;
      const sameStudent = stuNorm && normalize(x.studentName) === stuNorm;
      if (!sameTeacher && !sameStudent) return false;
      const otherStart = toMinutes(x.time);
      if (otherStart == null) return false;
      const otherEnd = otherStart + (Number(x.duration) || 30);
      return start < otherEnd && otherStart < end;
    });

    if (clash) {
      return `Schedule conflict: ${clash.studentName || clash.teacher} already has a slot on ${clash.weekday} at ${clash.time}.`;
    }
  }

  return null;
}

function syncZoomBinding(next, personName, personType, zoomEmail, meetingLink) {
  if (!zoomEmail) return;
  const zIdx = next.zoom.findIndex((z) => normalize(z.id) === normalize(zoomEmail));
  if (zIdx >= 0) {
    next.zoom[zIdx] = {
      ...next.zoom[zIdx],
      person: personName || next.zoom[zIdx].person,
      type: personType || next.zoom[zIdx].type,
      status: personName ? 'Assigned' : next.zoom[zIdx].status,
      meeting: meetingLink || next.zoom[zIdx].meeting || '',
    };
  }
}

function recomputeStudentDaysFromSlots(next, studentId, studentName) {
  const sIdx = next.students.findIndex(
    (s) => (studentId && s.id === studentId) || normalize(s.name) === normalize(studentName)
  );
  if (sIdx < 0) return;
  const stu = next.students[sIdx];
  const activeSlots = next.slots.filter(
    (sl) =>
      sl.status !== 'Paused' &&
      ((studentId && sl.studentId === stu.id) || normalize(sl.studentName) === normalize(stu.name))
  );
  if (activeSlots.length > 0) {
    const daysOrdered = [...new Set(activeSlots.map((sl) => sl.weekday).filter(Boolean))].sort(
      (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
    );
    next.students[sIdx] = {
      ...stu,
      days: daysOrdered.join(', '),
      time: activeSlots[0].time || stu.time || '',
      teacher: activeSlots[0].teacher || stu.teacher || '',
    };
  }
}

export function upsertRecord(data, table, record) {
  if (!ENTITY_KEYS.includes(table)) {
    return { ok: false, error: `Unknown table: ${table}` };
  }

  const next = cloneData(data);
  const existingId = record?._existing || null;
  const clean = { ...record };
  delete clean._existing;

  const conflict = checkBookingConflict(next, table, clean, existingId);
  if (conflict) {
    return { ok: false, error: conflict };
  }

  const today = todayISO();

  if (table === 'sessions') {
    const stu = findStudentFor(next.students, clean.student || clean.name);
    if (stu) {
      clean.student = stu.id;
      clean.name = stu.name;
    }
    clean.status = deriveSessionStatus(clean);
  }

  if (table === 'slots') {
    const stu = findStudentFor(next.students, clean.studentId || clean.studentName);
    if (stu) {
      clean.studentId = stu.id;
      clean.studentName = stu.name;
    }
    clean.duration = Number(clean.duration) || 30;
    clean.status = clean.status || 'Active';
  }

  if (table === 'demos') {
    for (const n of [1, 2, 3]) {
      if (clean[`response${n}`] === 'Confirmed' && clean[`backup${n}`] && !clean.teacher) {
        clean.teacher = clean[`backup${n}`];
      }
    }
  }

  const oldRecord = existingId ? next[table].find((x) => x.id === existingId) : null;
  let saved;

  if (existingId && oldRecord) {
    saved = { ...oldRecord, ...clean };
    next[table] = next[table].map((x) => (x.id === existingId ? saved : x));
  } else {
    const prefix =
      table === 'students'
        ? 'P'
        : table === 'demos'
          ? 'D'
          : table === 'leads'
            ? 'L'
            : table === 'sessions'
              ? 'S'
              : table === 'slots'
                ? 'W'
                : table === 'teachers'
                  ? 'Tutor'
                  : 'ID';
    saved = { ...clean, id: clean.id || genId(prefix) };
    next[table] = [saved, ...next[table]];
  }

  // --- Relational Cascades ---
  if (table === 'students') {
    const oldNameNorm = normalize(oldRecord?.name);
    const newName = saved.name;

    // 1. Name rename cascade
    if (oldRecord && oldNameNorm && normalize(newName) !== oldNameNorm) {
      next.slots = next.slots.map((sl) =>
        sl.studentId === saved.id || normalize(sl.studentName) === oldNameNorm
          ? { ...sl, studentId: saved.id, studentName: newName }
          : sl
      );
      next.sessions = next.sessions.map((ss) =>
        ss.student === saved.id || normalize(ss.name) === oldNameNorm
          ? { ...ss, student: saved.id, name: newName }
          : ss
      );
      next.demos = next.demos.map((dm) =>
        normalize(dm.name) === oldNameNorm ? { ...dm, name: newName } : dm
      );
      next.zoom = next.zoom.map((z) =>
        z.type === 'Student' && normalize(z.person) === oldNameNorm ? { ...z, person: newName } : z
      );
    }

    // 2. Status cascade (Paused / Withdrawn / Enrolled)
    const isStopped = ['Paused', 'Withdrawn'].includes(saved.status);
    if (isStopped) {
      next.slots = next.slots.map((sl) =>
        sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)
          ? { ...sl, status: 'Paused' }
          : sl
      );
      if (saved.status === 'Withdrawn') {
        next.sessions = next.sessions.filter(
          (ss) =>
            !(
              (ss.student === saved.id || normalize(ss.name) === normalize(saved.name)) &&
              ss.date >= today &&
              !MARK_SET.has(ss.studentMark) &&
              !MARK_SET.has(ss.teacherMark)
            )
        );
      }
    } else if (oldRecord && ['Paused', 'Withdrawn'].includes(oldRecord.status) && saved.status === 'Enrolled') {
      next.slots = next.slots.map((sl) =>
        sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)
          ? { ...sl, status: 'Active' }
          : sl
      );
    }

    // 3. Days / Time / Teacher sync to slots
    const targetDays = parseWeekdays(saved.days);
    const stuSlots = next.slots.filter(
      (sl) => sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)
    );

    if (targetDays.length > 0 && (saved.time || stuSlots.length > 0)) {
      const targetTime = saved.time || stuSlots[0]?.time || '';
      const targetTeacher = saved.teacher || stuSlots[0]?.teacher || '';
      const slotStatus = isStopped ? 'Paused' : 'Active';

      for (const day of targetDays) {
        const existingSlot = next.slots.find(
          (sl) =>
            (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
            sl.weekday === day
        );
        if (existingSlot) {
          existingSlot.studentId = saved.id;
          existingSlot.studentName = saved.name;
          if (saved.teacher) existingSlot.teacher = saved.teacher;
          if (saved.time) existingSlot.time = saved.time;
          existingSlot.status = slotStatus;
        } else if (targetTime) {
          next.slots.push({
            id: genId('W'),
            studentId: saved.id,
            studentName: saved.name,
            teacher: targetTeacher,
            weekday: day,
            time: targetTime,
            duration: 30,
            status: slotStatus,
            from: saved.joined || today,
            until: '',
          });
        }
      }

      // Pause slots for weekdays removed from student's plan
      if (oldRecord && oldRecord.days !== saved.days) {
        for (const sl of next.slots) {
          if (
            (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
            !targetDays.includes(sl.weekday)
          ) {
            sl.status = 'Paused';
          }
        }
      }
    } else if (stuSlots.length > 0 && (saved.teacher || saved.time)) {
      for (const sl of next.slots) {
        if (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) {
          if (saved.teacher) sl.teacher = saved.teacher;
          if (saved.time) sl.time = saved.time;
        }
      }
    }

    // 4. Cascade teacher/time to today & future pending sessions
    next.sessions = next.sessions.map((ss) => {
      if (
        (ss.student === saved.id || normalize(ss.name) === normalize(saved.name)) &&
        ss.date >= today &&
        !MARK_SET.has(ss.studentMark) &&
        !MARK_SET.has(ss.teacherMark)
      ) {
        return {
          ...ss,
          student: saved.id,
          name: saved.name,
          teacher: saved.teacher || ss.teacher,
          time: saved.time || ss.time,
        };
      }
      return ss;
    });

    // 5. Sync Zoom
    syncZoomBinding(next, saved.name, 'Student', saved.zoom, saved.link);
  }

  if (table === 'slots') {
    recomputeStudentDaysFromSlots(next, saved.studentId, saved.studentName);
    // Sync future pending sessions for that student on that weekday
    next.sessions = next.sessions.map((ss) => {
      if (ss.date < today || MARK_SET.has(ss.studentMark) || MARK_SET.has(ss.teacherMark)) return ss;
      const d = new Date(`${ss.date}T12:00:00`);
      const wd = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { weekday: 'long' });
      const matchesStu =
        (saved.studentId && ss.student === saved.studentId) ||
        normalize(ss.name) === normalize(saved.studentName);
      if (matchesStu && wd === saved.weekday) {
        return {
          ...ss,
          teacher: saved.teacher || ss.teacher,
          time: saved.time || ss.time,
          duration: saved.duration || ss.duration,
        };
      }
      return ss;
    });
  }

  if (table === 'teachers') {
    const oldNorm = normalize(oldRecord?.name);
    const newName = saved.name;
    if (oldRecord && oldNorm && normalize(newName) !== oldNorm) {
      next.students = next.students.map((st) =>
        normalize(st.teacher) === oldNorm ? { ...st, teacher: newName } : st
      );
      next.slots = next.slots.map((sl) =>
        normalize(sl.teacher) === oldNorm ? { ...sl, teacher: newName } : sl
      );
      next.sessions = next.sessions.map((ss) =>
        normalize(ss.teacher) === oldNorm ? { ...ss, teacher: newName } : ss
      );
      next.leads = next.leads.map((ld) =>
        normalize(ld.teacher) === oldNorm ? { ...ld, teacher: newName } : ld
      );
      next.demos = next.demos.map((dm) => ({
        ...dm,
        teacher: normalize(dm.teacher) === oldNorm ? newName : dm.teacher,
        backup1: normalize(dm.backup1) === oldNorm ? newName : dm.backup1,
        backup2: normalize(dm.backup2) === oldNorm ? newName : dm.backup2,
        backup3: normalize(dm.backup3) === oldNorm ? newName : dm.backup3,
      }));
      next.zoom = next.zoom.map((z) =>
        z.type === 'Teacher' && normalize(z.person) === oldNorm ? { ...z, person: newName } : z
      );
    }
    syncZoomBinding(next, saved.name, 'Teacher', saved.zoom, saved.link);
  }

  if (table === 'demos') {
    const dNorm = normalize(saved.name);
    const leadIdx = next.leads.findIndex(
      (l) => (dNorm && normalize(l.name) === dNorm) || (saved.contact && l.contact === saved.contact)
    );
    if (leadIdx >= 0) {
      const targetStatus =
        saved.enrollment === 'Enrolled' || saved.status === 'Successful'
          ? 'Converted'
          : 'Demo Booked';
      next.leads[leadIdx] = {
        ...next.leads[leadIdx],
        status: targetStatus,
        teacher: saved.teacher || next.leads[leadIdx].teacher,
      };
    }
  }

  if (table === 'zoom') {
    const pNorm = normalize(saved.person);
    if (saved.type === 'Teacher' && pNorm) {
      next.teachers = next.teachers.map((t) =>
        normalize(t.name) === pNorm
          ? { ...t, zoom: saved.id, link: saved.meeting || t.link }
          : t
      );
    } else if (pNorm) {
      next.students = next.students.map((s) =>
        normalize(s.name) === pNorm
          ? { ...s, zoom: saved.id, link: saved.meeting || s.link }
          : s
      );
    }
  }

  return { ok: true, data: next, record: saved };
}

export function deleteRecordSynced(data, table, row) {
  const next = cloneData(data);
  const rowId = row?.id;
  next[table] = next[table].filter((x) => x.id !== rowId);
  const today = todayISO();

  if (table === 'students' && row) {
    const sNorm = normalize(row.name);
    next.slots = next.slots.filter(
      (sl) => sl.studentId !== row.id && normalize(sl.studentName) !== sNorm
    );
    next.sessions = next.sessions.filter(
      (ss) =>
        !(
          (ss.student === row.id || normalize(ss.name) === sNorm) &&
          ss.date >= today &&
          !MARK_SET.has(ss.studentMark) &&
          !MARK_SET.has(ss.teacherMark)
        )
    );
    next.zoom = next.zoom.map((z) =>
      z.type === 'Student' && (z.id === row.zoom || normalize(z.person) === sNorm)
        ? { ...z, person: '', status: 'Available' }
        : z
    );
  }

  if (table === 'slots' && row) {
    recomputeStudentDaysFromSlots(next, row.studentId, row.studentName);
  }

  if (table === 'zoom' && row) {
    const pNorm = normalize(row.person);
    if (row.type === 'Teacher') {
      next.teachers = next.teachers.map((t) =>
        t.zoom === row.id || (pNorm && normalize(t.name) === pNorm) ? { ...t, zoom: '' } : t
      );
    } else {
      next.students = next.students.map((s) =>
        s.zoom === row.id || (pNorm && normalize(s.name) === pNorm) ? { ...s, zoom: '' } : s
      );
    }
  }

  return next;
}

export function markSessionFields(data, row, patch) {
  const next = cloneData(data);
  const stu = findStudentFor(next.students, row.student || row.name);
  if (row.template) {
    const created = {
      id: genId('S'),
      student: stu?.id || row.student || '',
      name: stu?.name || row.name || '',
      type: row.type || 'Class',
      date: row.date,
      time: row.time || '',
      duration: Number(row.duration) || 30,
      teacher: row.teacher || '',
      studentMark: '',
      teacherMark: '',
      notes: '',
      ...patch,
    };
    created.status = deriveSessionStatus(created);
    next.sessions = [created, ...next.sessions];
    return { data: next, session: created };
  }

  let updatedSession = null;
  next.sessions = next.sessions.map((s) => {
    if (s.id !== row.id) return s;
    const merged = {
      ...s,
      student: stu?.id || s.student || '',
      name: stu?.name || s.name || '',
      ...patch,
    };
    merged.status = deriveSessionStatus(merged);
    updatedSession = merged;
    return merged;
  });

  return { data: next, session: updatedSession };
}

export function markSessionAttendance(data, row, field, value) {
  return markSessionFields(data, row, { [field]: value });
}

export function createSessionsForDate(data, date) {
  const next = cloneData(data);
  const dayRows = getDaySessions(date, next).filter((r) => r.template);
  if (!dayRows.length) return { data: next, createdCount: 0 };

  const created = dayRows.map((r) => {
    const stu = findStudentFor(next.students, r.student || r.name);
    return {
      id: genId('S'),
      student: stu?.id || r.student || '',
      name: stu?.name || r.name || '',
      type: 'Class',
      date,
      time: r.time || '',
      duration: Number(r.duration) || 30,
      teacher: r.teacher || '',
      status: 'Pending',
      studentMark: '',
      teacherMark: '',
      notes: '',
    };
  });

  next.sessions = [...created, ...next.sessions];
  return { data: next, createdCount: created.length };
}

export function markAllPresentForDate(data, date, filterTeacher = '') {
  const next = cloneData(data);
  const teacherNorm = normalize(filterTeacher);
  const rows = getDaySessions(date, next).filter(
    (r) => !teacherNorm || normalize(r.teacher) === teacherNorm
  );
  if (!rows.length) return { data: next, updatedCount: 0 };

  const templateIds = new Set(rows.filter((r) => r.template).map((r) => r.id));
  const persistedIds = new Set(rows.filter((r) => !r.template).map((r) => r.id));

  next.sessions = next.sessions.map((s) =>
    persistedIds.has(s.id)
      ? { ...s, studentMark: 'Present', teacherMark: 'Present', status: 'Recorded' }
      : s
  );

  const created = rows
    .filter((r) => templateIds.has(r.id))
    .map((r) => {
      const stu = findStudentFor(next.students, r.student || r.name);
      return {
        id: genId('S'),
        student: stu?.id || r.student || '',
        name: stu?.name || r.name || '',
        type: 'Class',
        date,
        time: r.time || '',
        duration: Number(r.duration) || 30,
        teacher: r.teacher || '',
        status: 'Recorded',
        studentMark: 'Present',
        teacherMark: 'Present',
        notes: '',
      };
    });

  next.sessions = [...created, ...next.sessions];
  return { data: next, updatedCount: rows.length };
}

export function enrollStudentFromDemo(data, demoId, overrides = {}) {
  const demo = (data?.demos || []).find((d) => d.id === demoId);
  if (!demo) return { ok: false, error: 'Demo record not found.' };

  const existingStu = findStudentFor(data.students || [], demo.name);
  const studentPayload = {
    ...(existingStu ? { ...existingStu, _existing: existingStu.id } : {}),
    name: overrides.name || demo.name,
    course: overrides.course || demo.course || '',
    teacher: overrides.teacher || demo.teacher || demo.backup1 || '',
    joined: overrides.joined || todayISO(),
    status: 'Enrolled',
    contact: overrides.contact || demo.contact || '',
    days: overrides.days || '',
    time: overrides.time || demo.time || '',
    payment: overrides.payment || (demo.payment === 'Paid' ? 'Paid' : 'Due'),
  };

  const stuResult = upsertRecord(data, 'students', studentPayload);
  if (!stuResult.ok) return stuResult;

  const demoResult = upsertRecord(stuResult.data, 'demos', {
    ...demo,
    _existing: demo.id,
    status: 'Successful',
    enrollment: 'Enrolled',
    teacher: studentPayload.teacher || demo.teacher,
  });
  if (!demoResult.ok) return demoResult;

  return { ok: true, data: demoResult.data, student: stuResult.record };
}

export function convertLeadToDemo(data, leadId, demoOverrides = {}) {
  const lead = (data?.leads || []).find((l) => l.id === leadId);
  if (!lead) return { ok: false, error: 'Lead record not found.' };

  const res = upsertRecord(data, 'demos', {
    name: lead.name,
    date: demoOverrides.date || todayISO(),
    time: demoOverrides.time || '',
    contact: lead.contact || '',
    course: lead.course || '',
    teacher: demoOverrides.teacher || lead.teacher || '',
    backup1: demoOverrides.backup1 || lead.teacher || '',
    response1: demoOverrides.teacher ? 'Confirmed' : 'Not called',
    status: 'Scheduled',
    enrollment: 'Pending',
    payment: 'Pending',
    source: lead.source || '',
    notes: demoOverrides.notes || lead.notes || '',
  });
  return res;
}

export function auditAndRepairDatabase(data) {
  const issues = [];
  const raw = cloneData(data);

  // 1. Check slots missing student link or belonging to paused/withdrawn student
  for (const sl of raw.slots) {
    const stu = findStudentFor(raw.students, sl.studentId || sl.studentName);
    if (!stu) {
      issues.push({
        severity: 'warning',
        category: 'Unlinked slot',
        message: `Slot ${sl.id} (${sl.studentName}, ${sl.weekday}) has no matching student in Students roster.`,
      });
    } else {
      if (!sl.studentId) {
        issues.push({
          severity: 'info',
          category: 'Missing ID link',
          message: `Slot ${sl.id} (${sl.studentName}) is not linked by student ID (${stu.id}).`,
        });
      }
      if (['Paused', 'Withdrawn'].includes(stu.status) && sl.status === 'Active') {
        issues.push({
          severity: 'high',
          category: 'Status mismatch',
          message: `${stu.name} is ${stu.status} but still has an Active slot (${sl.weekday} ${sl.time}).`,
        });
      }
    }
  }

  // 2. Check sessions missing student link or wrong status
  for (const ss of raw.sessions) {
    const stu = findStudentFor(raw.students, ss.student || ss.name);
    if (!ss.student && stu) {
      issues.push({
        severity: 'info',
        category: 'Unlinked session',
        message: `Session ${ss.id} (${ss.name} on ${ss.date}) is missing student ID ${stu.id}.`,
      });
    }
    const expectedStatus = deriveSessionStatus(ss);
    if (ss.status !== expectedStatus) {
      issues.push({
        severity: 'info',
        category: 'Status drift',
        message: `Session ${ss.id} (${ss.name}) has status "${ss.status}" instead of "${expectedStatus}".`,
      });
    }
  }

  // 3. Check Enrolled students missing teacher or time
  for (const stu of raw.students.filter((s) => s.status === 'Enrolled')) {
    if (!stu.teacher) {
      issues.push({
        severity: 'warning',
        category: 'Missing teacher',
        message: `Enrolled student ${stu.name} has no assigned class teacher.`,
      });
    }
    if (!stu.time) {
      issues.push({
        severity: 'warning',
        category: 'Missing class time',
        message: `Enrolled student ${stu.name} has no class time set.`,
      });
    }
  }

  // 4. Check Zoom mismatches
  for (const z of raw.zoom) {
    if (z.person && z.status === 'Available') {
      issues.push({
        severity: 'info',
        category: 'Zoom status',
        message: `Zoom account ${z.id} is assigned to ${z.person} but marked "Available".`,
      });
    }
  }

  const repairedData = hydrateAndRepairData(raw);
  const autoFixableCount = issues.filter((i) =>
    ['Missing ID link', 'Status mismatch', 'Unlinked session', 'Status drift', 'Zoom status'].includes(
      i.category
    )
  ).length;

  return {
    issues,
    repairedData,
    autoFixableCount,
    totalIssues: issues.length,
  };
}
