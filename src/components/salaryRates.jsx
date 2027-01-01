// Per-teacher salary rates (user-confirmed 2027-01-01): pay is per
// 30-minute session at each teacher's own rate. A 60-minute class is
// 2 sessions. Default Rs 300/session; Fatima Ubaid and Humaira Iqbal
// Rs 400/session. A teacher record may carry `salaryRatePerSession`
// (editable in the teacher form; legacy `salaryRatePerUnit` is also
// read) — when set it wins over the name defaults below, so future
// rate changes need no code edit.
export const DEFAULT_SALARY_RATE_PER_SESSION = 300;
export const TEACHER_SALARY_RATE_DEFAULTS = {
  'fatima ubaid': 400,
  'humaira iqbal': 400,
  'humera iqbal': 400,
};
const normName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function teacherSalaryRate(rowOrTeacher) {
  const obj = rowOrTeacher?.teacherObj || rowOrTeacher || {};
  const fromRecord = Number(
    obj.salaryRatePerSession ?? obj.salaryRatePerUnit ?? obj.salaryRate ?? obj.payRate
  );
  if (Number.isFinite(fromRecord) && fromRecord > 0) return fromRecord;
  return TEACHER_SALARY_RATE_DEFAULTS[normName(obj.name || rowOrTeacher?.name)] || DEFAULT_SALARY_RATE_PER_SESSION;
}
// Sessions in one class: 30 min = 1 session, 60 min = 2 sessions.
export function classSalarySessions(session) {
  const d = Number(session?.duration);
  const mins = Number.isFinite(d) && d > 0 ? d : 30;
  return Math.max(1, Math.round(mins / 30));
}
export function rowSalarySessions(row) {
  return (row?.conductedList || []).reduce((sum, s) => sum + classSalarySessions(s), 0);
}
export function rowSalaryAmount(row) {
  return rowSalarySessions(row) * teacherSalaryRate(row);
}
export function enrichSalaryRow(row) {
  return { ...row, salaryRate: teacherSalaryRate(row), salarySessions: rowSalarySessions(row), salaryAmount: rowSalaryAmount(row) };
}
