import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronRight,
  CircleHelp,
  FileUp,
  GraduationCap,
  LoaderCircle,
  Send,
  Shield,
  Users,
  Video,
} from 'lucide-react';
import {
  ENTITY_KEYS,
  TABLES,
  WEEKDAYS,
  genId,
  normalize,
  parseWeekdays,
} from '../lib/constants.js';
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
      sub="Every new record syncs across schedules, students, teachers, and attendance."
      maxWidth="max-w-[460px]"
      onClose={onClose}
    >
      <div className="divide-y divide-line">
        {[
          ['tasks', 'Add a task', 'Track an action item, payment follow-up, or timetable fix', CheckSquare],
          ['events', 'Schedule an event', 'Add a meeting, fee milestone, or academy calendar event', CalendarRange],
          ['leads', 'Add a lead', 'Capture a potential student inquiry', Users],
          ['demos', 'Book a demo', 'Schedule a trial and assign teachers', Video],
          ['students', 'Enroll a student', 'Add a learner & auto-create weekly slots', GraduationCap],
          ['sessions', 'Add class booking', 'Put a dated session on the register', CalendarDays],
        ].map(([t, title, sub, Icon]) => (
          <button
            key={t}
            type="button"
            onClick={() => setModal({ type: 'record', table: t })}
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

export function RecordFormModal({ modal, data, onSave, onClose }) {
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

  const change = (k, v) => setValues((prev) => ({ ...prev, [k]: v }));

  const selectedDays = useMemo(() => parseWeekdays(values.days), [values.days]);
  const toggleDay = (day) => {
    const nextDays = selectedDays.includes(day)
      ? selectedDays.filter((d) => d !== day)
      : [...selectedDays, day].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
    change('days', nextDays.join(', '));
  };

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(table, values);
  };

  return (
    <ModalShell
      eyebrow={values._existing ? 'UPDATE RECORD' : 'NEW RECORD'}
      title={`${values._existing ? 'Edit' : 'Add'} ${cfg.singular}`}
      sub="Changes save and automatically sync related schedules, teachers, and Zoom accounts."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="record-modal-form" variant="primary">
            <Check size={15} /> Save {cfg.singular}
          </Button>
        </>
      }
    >
      <form id="record-modal-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {cfg.fields.map(([key, label, type, requiredOrOptions]) => {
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
                  required={isRequired}
                  value={values[key] || ''}
                  onChange={(e) => change(key, e.target.value)}
                  placeholder={type === 'time' ? 'HH:MM' : key === 'fee' ? 'e.g. 2000' : ''}
                  className={inputCls}
                />
              )}

              {type === 'time' && values[key] && (
                <div className="mt-1">
                  <TimeTag t={values[key]} />
                </div>
              )}
            </label>
          );
        })}

        {table === 'students' && (
          <div className="flex items-start gap-2 rounded-xl border border-line bg-pale px-3 py-2.5 text-[11px] text-muted sm:col-span-2">
            <CircleHelp size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Selecting class days and a class time automatically creates and syncs weekly timetable slots and upcoming pending sessions.
            </span>
          </div>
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
      title="Bring your records into the desk"
      sub={`${modal.file} · ${sheets.length} worksheet${sheets.length === 1 ? '' : 's'} detected`}
      maxWidth="max-w-[520px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!sheet} onClick={handleImport}>
            <FileUp size={15} /> Import records
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block text-xs font-semibold text-ink">
          Worksheet
          <select
            value={sheet}
            onChange={(e) => setSheet(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0"
          >
            <option value="">Choose a worksheet…</option>
            {sheets.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-ink">
          Import into table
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
                {(modal.parsed[sheet] || []).length} rows detected
              </b>
              <p className="mt-1 text-[11px] text-muted">
                Matched records are merged and synced automatically across related tables.
              </p>
            </>
          ) : (
            <span className="text-muted">Select a worksheet to preview its columns.</span>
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
