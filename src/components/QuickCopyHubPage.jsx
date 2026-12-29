import React, { useMemo, useState } from 'react';
import { Check, Copy, Search, Sparkles, Users, CalendarDays, BookOpen, Clock3 } from 'lucide-react';
import { prettyDate, shiftDate, todayISO, normalize, fmtTime } from '../lib/constants.js';
import { copyTextToClipboard } from '../lib/shareMessages.js';
import { buildAllTeachersWhatsAppText, buildQuickCopyText, QUICK_COPY_PRESETS, buildStudentInfoMessage, buildDemoInfoMessage, buildDemosListMessage, buildTeacherAttendanceSheetMessage } from '../lib/quickCopyHub.js';
import { usePermissions } from '../lib/permissions.js';
import { Button, Card, CardHeader, PageHeader } from './ui.jsx';

export function QuickCopyHubPage({ data, onNotify, askPrompt, embedded = false }) {
  const { can } = usePermissions();
  const canSeeCourses = can ? can('students') : true;
  const today = todayISO();
  const [teacherQ, setTeacherQ] = useState('');
  const [studentQ, setStudentQ] = useState('');
  const [demoQ, setDemoQ] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [preset, setPreset] = useState('full');
  const [date, setDate] = useState(today);
  const [copied, setCopied] = useState('');
  const [tab, setTab] = useState('teachers');

  const teachers = useMemo(() => {
    const list = (data?.teachers || []).filter((t) => t.status === 'Active');
    const q = teacherQ.trim().toLowerCase();
    return list
      .filter((t) => !q || String(t.name||'').toLowerCase().includes(q) || String(t.subjects||'').toLowerCase().includes(q))
      .slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  }, [data?.teachers, teacherQ]);

  const students = useMemo(() => {
    const list = (data?.students || []).slice();
    const q = studentQ.trim().toLowerCase();
    return list
      .filter((s) => !q || String(s.name||'').toLowerCase().includes(q) || String(s.teacher||'').toLowerCase().includes(q) || String(s.course||'').toLowerCase().includes(q))
      .slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  }, [data?.students, studentQ]);

  const demos = useMemo(() => {
    const list = (data?.demos || []).filter((d) => d.status !== 'Cancelled');
    const q = demoQ.trim().toLowerCase();
    return list
      .filter((d) => !q || String(d.name||'').toLowerCase().includes(q) || String(d.teacher||'').toLowerCase().includes(q))
      .slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')) || String(a.time||'').localeCompare(String(b.time||'')));
  }, [data?.demos, demoQ]);

  const doCopy = async (text, key) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(key);
      onNotify?.('Copied — ready to paste on WhatsApp.');
      setTimeout(() => setCopied(''), 1800);
    } else onNotify?.('Could not copy — please select the text manually.');
  };

  return (
    <div className={`${embedded ? '' : 'space-y-4'}`}>
      {!embedded && (
        <PageHeader
          eyebrow="TEACHER INFO · QUICK COPY"
          title="Quick Copy"
          sub="Copy teacher info, student lists, attendance sheets, and demo details in one click — ready to paste on WhatsApp or to the teacher. Ask the SYB Agent: 'Copy info for Teacher [name]'."
          primaryAction={
            <>
              <Button variant="soft" onClick={() => askPrompt?.('Copy info for a specific teacher or list all teachers with their students — whatever the admin needs to send')}>
                <Sparkles size={14} /> Ask SYB Agent to copy
              </Button>
            </>
          }
        />
      )}

      <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-pale p-1">
        {[
          ['teachers', 'Teachers', Users],
          ['students', 'Students', BookOpen],
          ['demos', 'Demos', CalendarDays],
        ].map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab===k ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'teachers' && (
        <>
          <Card className="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-9 min-w-[220px] flex-1 items-center gap-1.5 rounded-lg border border-line bg-white px-3">
                <Search size={14} className="text-muted" />
                <input value={teacherQ} onChange={(e)=>setTeacherQ(e.target.value)} placeholder="Search teacher by name or subject…" className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted" />
              </div>
              <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-muted">
                Date
                <input type="date" value={date} onChange={(e)=>setDate(e.target.value||today)} className="border-0 bg-transparent text-xs font-semibold text-ink outline-0" />
              </label>
              <select
                value={preset}
                onChange={(e)=>setPreset(e.target.value)}
                title={QUICK_COPY_PRESETS.find((p)=>p.key===preset)?.desc || ''}
                aria-label="Copy preset"
                className="h-9 w-full min-w-0 max-w-full rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 sm:w-auto"
              >
                {QUICK_COPY_PRESETS.map((p)=><option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <span className="hidden text-[11px] text-muted sm:inline">{QUICK_COPY_PRESETS.find((p)=>p.key===preset)?.desc}</span>
              <span className="text-[11px] text-muted">{teachers.length} active teachers</span>
              <Button size="sm" variant="primary" disabled={!teachers.length} onClick={()=>doCopy(buildAllTeachersWhatsAppText(data, teachers, { preset, date, canSeeCourses }), 'teachers-all')}>
                {copied==='teachers-all' ? <Check size={13}/> : <Copy size={13}/>} {copied==='teachers-all' ? 'Copied' : 'Copy all teachers for WhatsApp'}
              </Button>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {teachers.map((t) => {
              const text = buildQuickCopyText(data, t.name, preset, date, canSeeCourses);
              const k = `t-${t.id}`;
              return (
                <Card key={t.id} className="flex flex-col overflow-hidden">
                  <CardHeader
                    title={<span className="flex items-center gap-2">{t.name} <span className="text-[11px] font-medium text-muted">{String(t.subjects||'').split(',').slice(0,2).join(', ')}</span></span>}
                    sub={`${(data?.students||[]).filter(s=>normalize(s.teacher)===normalize(t.name) && s.status==='Enrolled').length} students`}
                    action={
                      <Button size="sm" variant="primary" onClick={()=>doCopy(text, k)}>
                        {copied===k ? <Check size={13}/> : <Copy size={13}/>} {copied===k ? 'Copied' : 'Copy'}
                      </Button>
                    }
                  />
                  <div className="max-h-[260px] overflow-y-auto overscroll-contain bg-pale/40 px-4 py-3">
                    <pre className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-ink">{text || 'No info available'}</pre>
                  </div>
                  <div className="flex flex-wrap gap-1.5 border-t border-line bg-white px-3 py-2">
                    {QUICK_COPY_PRESETS.map((p) => (
                      <button key={p.key} type="button" onClick={()=>doCopy(buildQuickCopyText(data,t.name,p.key,date,canSeeCourses), `${k}-${p.key}`)} className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${copied===`${k}-${p.key}` ? 'border-brand bg-mint text-brand' : 'border-line bg-pale text-muted hover:text-ink'}`}>
                        {copied===`${k}-${p.key}` ? 'Copied — ' : ''}{p.label}
                      </button>
                    ))}
                    <button type="button" onClick={()=>doCopy(buildTeacherAttendanceSheetMessage(data,t.name,date), `${k}-att`)} className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${copied===`${k}-att` ? 'border-brand bg-mint text-brand' : 'border-line bg-pale text-muted hover:text-ink'}`}>Attendance request</button>
                  </div>
                </Card>
              );
            })}
            {teachers.length===0 && <Card className="p-8 text-center text-sm text-muted">No active teachers match your search.</Card>}
          </div>
        </>
      )}

      {tab === 'students' && (
        <>
          <Card className="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-9 min-w-[240px] flex-1 items-center gap-1.5 rounded-lg border border-line bg-white px-3">
                <Search size={14} className="text-muted" />
                <input value={studentQ} onChange={(e)=>setStudentQ(e.target.value)} placeholder="Search student, teacher, or course…" className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted" />
              </div>
              <span className="text-[11px] text-muted">{students.length} enrolled students</span>
              <Button size="sm" variant="secondary" onClick={()=>doCopy(buildDemosListMessage(students.map(s=>({ name:s.name, course:s.course, teacher:s.teacher, date:s.joined, status:s.status, contact:s.contact })), 'Students list'), 'students-all')}>
                <Copy size={13}/> Copy full list
              </Button>
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-2">
            {students.slice(0,120).map((s) => {
              const txt = buildStudentInfoMessage(s);
              const k = `s-${s.id}`;
              return (
                <Card key={s.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <b className="block break-words text-xs font-semibold text-ink">{s.name}</b>
                    <span className="mt-0.5 block break-words text-[11px] text-muted">{s.course || ''} {s.teacher ? `· ${s.teacher}` : ''} {s.time ? `· ${fmtTime(s.time)}` : ''} {s.plan ? `· ${s.plan}` : ''}</span>
                  </div>
                  <Button size="sm" variant="secondary" onClick={()=>doCopy(txt, k)}>{copied===k ? <Check size={13}/> : <Copy size={13}/>} Copy</Button>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {tab === 'demos' && (
        <>
          <Card className="p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-9 min-w-[220px] flex-1 items-center gap-1.5 rounded-lg border border-line bg-white px-3">
                <Search size={14} className="text-muted" />
                <input value={demoQ} onChange={(e)=>setDemoQ(e.target.value)} placeholder="Search demo by name or teacher…" className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted" />
              </div>
              <span className="text-[11px] text-muted">{demos.length} demos</span>
              <Button size="sm" variant="secondary" onClick={()=>doCopy(buildDemosListMessage(demos, 'Demo classes'), 'demos-all')}><Copy size={13}/> Copy list</Button>
              <Button size="sm" variant="secondary" onClick={()=>doCopy(buildDemosListMessage(demos.filter(d=>d.date===today), `Demos — ${prettyDate(today)}`), 'demos-today')}><Clock3 size={13}/> Today</Button>
              <Button size="sm" variant="secondary" onClick={()=>doCopy(buildDemosListMessage(demos.filter(d=>d.date===shiftDate(today,1)), `Demos — ${prettyDate(shiftDate(today,1))}`), 'demos-tom')}><Clock3 size={13}/> Tomorrow</Button>
            </div>
          </Card>
          <div className="grid grid-cols-1 gap-2">
            {demos.slice(0,200).map((d) => {
              const txt = buildDemoInfoMessage(d);
              const k = `d-${d.id}`;
              return (
                <Card key={d.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <b className="block break-words text-xs font-semibold text-ink">{d.name}</b>
                    <span className="mt-0.5 block break-words text-[11px] text-muted">{d.course || ''} {d.date ? `· ${prettyDate(d.date)}` : ''} {d.time ? `· ${fmtTime(d.time)}` : ''} {d.teacher ? `· ${d.teacher}` : ''} · {d.status || 'Scheduled'}</span>
                  </div>
                  <Button size="sm" variant="secondary" onClick={()=>doCopy(txt, k)}>{copied===k ? <Check size={13}/> : <Copy size={13}/>} Copy</Button>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
