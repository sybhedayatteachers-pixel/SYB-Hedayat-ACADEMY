import {
  BookOpen,
  CalendarDays,
  GraduationCap,
  ListChecks,
  Shield,
  Users,
  Video,
} from 'lucide-react';
import { seed } from '../seedData.js';

const envList = (value) =>
  String(value || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const env = import.meta.env || {};

export const CONFIG = {
  supabaseUrl: env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || '',
  zenmuxKey: env.VITE_ZENMUX_API_KEY || '',
  zenmuxBase: env.VITE_ZENMUX_BASE_URL || 'https://zenmux.ai/api/v1',
  zenmuxModels: [
    ...new Set(envList(env.VITE_ZENMUX_MODELS || env.VITE_ZENMUX_MODEL)),
  ],
};

export const DATA_VERSION = seed.version || 3;
export const ENTITY_KEYS = ['students', 'demos', 'leads', 'teachers', 'sessions', 'slots', 'zoom', 'users'];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

export function shiftDate(date, by) {
  const d = new Date(`${date || todayISO()}T12:00:00`);
  d.setDate(d.getDate() + by);
  return d.toLocaleDateString('en-CA');
}

export function prettyDate(x) {
  if (!x) return '—';
  const d = new Date(`${x}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? x
    : d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const pad2 = (n) => String(n).padStart(2, '0');

export const timeParts = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return { h: +m[1] % 24, m: +m[2] };
};

export const clock12 = (h, m) => `${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`;

export const pktClock = (t) => {
  const p = timeParts(t);
  return p ? clock12(p.h, p.m) : null;
};

export const gmtClock = (t) => {
  const p = timeParts(t);
  if (!p) return null;
  const mins = p.h * 60 + p.m;
  const total = (mins - 300 + 1440) % 1440;
  return {
    label: clock12(Math.floor(total / 60), total % 60),
    prevDay: mins < 300,
  };
};

export const fmtTime = (t) => {
  const p = pktClock(t);
  if (!p) return t || '—';
  const g = gmtClock(t);
  return `${p} PKT · ${g.label} GMT${g.prevDay ? ' (prev day)' : ''}`;
};

export function getGreetingPKT() {
  const hourStr = new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    hour12: false,
  });
  const hour = Number(hourStr);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const normalize = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export const genId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

export function parseWeekdays(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  if (/\b(daily|every\s*day|7\s*days)\b/.test(lower)) return [...WEEKDAYS];

  const found = [];
  const aliases = [
    ['Monday', /\b(mon|monday)\b/i],
    ['Tuesday', /\b(tue|tues|tuesday)\b/i],
    ['Wednesday', /\b(wed|wednesday)\b/i],
    ['Thursday', /\b(thu|thur|thurs|thursday)\b/i],
    ['Friday', /\b(fri|friday)\b/i],
    ['Saturday', /\b(sat|saturday)\b/i],
    ['Sunday', /\b(sun|sunday)\b/i],
  ];

  for (const [day, regex] of aliases) {
    if (regex.test(raw)) found.push(day);
  }
  return found;
}

export const TABLES = {
  students: {
    title: 'Students',
    singular: 'student',
    icon: GraduationCap,
    fields: [
      ['name', 'Student name', 'text', true],
      ['course', 'Course', 'text'],
      ['teacher', 'Class teacher', 'teacher-select'],
      ['joined', 'Joining date', 'date'],
      ['status', 'Status', 'select', 'Enrolled|Paused|Withdrawn'],
      ['contact', 'Contact number', 'text'],
      ['email', 'Email', 'email'],
      ['days', 'Class days', 'weekdays'],
      ['time', 'Class time · PKT', 'time'],
      ['zoom', 'Zoom account', 'zoom-select'],
      ['link', 'Meeting link', 'url'],
      ['payment', 'Payment status', 'select', 'Paid|Due|Free'],
    ],
  },
  demos: {
    title: 'Demos',
    singular: 'demo',
    icon: Video,
    fields: [
      ['name', 'Student name', 'text', true],
      ['date', 'Demo date', 'date', true],
      ['time', 'Start time · PKT', 'time'],
      ['end', 'End time · PKT', 'time'],
      ['contact', 'Contact number', 'text'],
      ['course', 'Course', 'text'],
      ['teacher', 'Confirmed teacher', 'teacher-select'],
      ['backup1', 'Teacher 1', 'teacher-select'],
      ['response1', 'Response 1', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['backup2', 'Teacher 2', 'teacher-select'],
      ['response2', 'Response 2', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['backup3', 'Teacher 3', 'teacher-select'],
      ['response3', 'Response 3', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['status', 'Demo status', 'select', 'Scheduled|Done|Successful|Unsuccessful|Not joining|No show|Cancelled'],
      ['enrollment', 'Enrollment decision', 'select', 'Pending|Enrolled|Not enrolled'],
      ['payment', 'Payment', 'select', 'Pending|Paid|Due'],
      ['followup', 'Follow-up date', 'date'],
      ['notes', 'Manager notes', 'textarea'],
    ],
  },
  leads: {
    title: 'Leads',
    singular: 'lead',
    icon: Users,
    fields: [
      ['name', 'Name', 'text', true],
      ['course', 'Interested course', 'text'],
      ['contact', 'Contact number', 'text'],
      ['email', 'Email', 'email'],
      ['source', 'Source', 'text'],
      ['status', 'Lead status', 'select', 'New|Contacted|Demo Booked|Converted|Not Interested'],
      ['teacher', 'Assigned teacher', 'teacher-select'],
      ['created', 'Created date', 'date'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  teachers: {
    title: 'Teachers',
    singular: 'teacher',
    icon: BookOpen,
    fields: [
      ['name', 'Teacher name', 'text', true],
      ['id', 'Staff ID', 'text'],
      ['status', 'Status', 'select', 'Active|Inactive'],
      ['contact', 'Contact number', 'text'],
      ['subjects', 'Subjects', 'text'],
      ['zoom', 'Zoom account email', 'zoom-select'],
      ['link', 'Personal meeting link', 'url'],
      ['availability', 'Availability / notes', 'textarea'],
    ],
  },
  sessions: {
    title: 'Attendance',
    singular: 'session',
    icon: ListChecks,
    fields: [
      ['name', 'Student', 'student-select', true],
      ['type', 'Session type', 'select', 'Class|Demo'],
      ['date', 'Session date', 'date', true],
      ['time', 'Start time · PKT', 'time'],
      ['teacher', 'Teacher', 'teacher-select'],
      ['studentMark', 'Student mark', 'select', 'Present|Absent|Excused'],
      ['teacherMark', 'Teacher mark', 'select', 'Present|Absent|Excused'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  slots: {
    title: 'Schedule',
    singular: 'weekly slot',
    icon: CalendarDays,
    fields: [
      ['studentName', 'Student', 'student-select', true],
      ['teacher', 'Teacher', 'teacher-select', true],
      ['weekday', 'Weekday', 'select', 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday'],
      ['time', 'Start time · PKT', 'time', true],
      ['duration', 'Duration (minutes)', 'number'],
      ['status', 'Status', 'select', 'Active|Paused'],
      ['from', 'Effective from', 'date'],
      ['until', 'Effective until', 'date'],
    ],
  },
  zoom: {
    title: 'Zoom accounts',
    singular: 'Zoom account',
    icon: Video,
    fields: [
      ['person', 'Assigned to', 'text', true],
      ['type', 'Account type', 'select', 'Student|Teacher'],
      ['id', 'Account email', 'email'],
      ['meeting', 'Meeting link', 'url'],
      ['status', 'Status', 'select', 'Available|Assigned|Inactive'],
    ],
  },
  users: {
    title: 'User management',
    singular: 'user',
    icon: Shield,
    fields: [
      ['name', 'Name', 'text', true],
      ['email', 'Email', 'email', true],
      ['role', 'Role', 'select', 'Admin|Manager|Attendance'],
      ['status', 'Status', 'select', 'Active|Disabled|Invited'],
    ],
  },
};

export function statusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (
    s.includes('enroll') ||
    s === 'active' ||
    s === 'paid' ||
    s === 'present' ||
    s === 'recorded' ||
    s === 'successful' ||
    s === 'done' ||
    s === 'assigned' ||
    s === 'converted' ||
    s === 'confirmed'
  ) {
    return 'bg-mint text-brand border border-brand/15';
  }
  if (
    s.includes('pending') ||
    s === 'scheduled' ||
    s === 'demo booked' ||
    s === 'awaiting reply' ||
    s === 'contacted' ||
    s === 'available' ||
    s === 'new' ||
    s === 'invited' ||
    s === 'not created'
  ) {
    return 'bg-[#f7f1e5] text-gold border border-gold/20';
  }
  if (
    s.includes('not joining') ||
    s === 'absent' ||
    s === 'disabled' ||
    s === 'withdrawn' ||
    s === 'inactive' ||
    s === 'cancelled' ||
    s === 'due' ||
    s === 'no show' ||
    s === 'unsuccessful' ||
    s === 'unavailable'
  ) {
    return 'bg-danger/10 text-danger border border-danger/20';
  }
  return 'bg-pale text-muted border border-line';
}
