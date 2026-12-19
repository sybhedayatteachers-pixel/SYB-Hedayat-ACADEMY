import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  GraduationCap,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  UserCheck,
  UserRound,
  UserX,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  ACADEMY_FEE_PLANS,
  PAYMENT_CURRENCIES,
  WEEKDAYS,
  buildPaymentShareText,
  feeForPlan,
  fmtFee,
  fmtMoneyWithPkr,
  getRecordCurrency,
  parseMoneyAmount,
  parseWeekdays,
  prettyDate,
  todayISO,
  whatsappHref,
} from '../lib/constants.js';
import { getAllCourseTitles } from '../lib/courses.js';
import {
  checkTeacherWeeklyAvailability,
  getFollowUpPipeline,
} from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import {
  Badge,
  Button,
  Card,
  CopyChip,
  EmptyState,
  FeeInfoModal,
  FeePlanBadge,
  FormSection,
  ModalShell,
  PageHeader,
  PaymentProofModal,
  StatCard,
  TimeTag,
} from './ui.jsx';
import { EntityHover } from './EntityHover.jsx';

const FILTER_OPTIONS = [
  ['All', 'All'],
  ['committed', 'Demo Done · Committed'],
  ['reschedule', 'Reschedule · Time Pending'],
  ['awaiting-payment', 'Awaiting Payment'],
  ['unpaid-roster', 'Unpaid in Students'],
  ['post-demo', 'Post-Demo Pending'],
  ['overdue', 'Overdue'],
];

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0 transition focus:border-brand focus:ring-2 focus:ring-brand/15';
const labelCls = 'mb-1.5 block text-[11px] font-semibold text-muted';

function PlanQuickButtons({ plan, onSelectPlan }) {
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {ACADEMY_FEE_PLANS.map((p) => {
        const active = String(plan || '').toLowerCase().includes(String(p.daysPerWeek));
        return (
          <button
            key={p.daysPerWeek}
            type="button"
            onClick={() => onSelectPlan(p)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              active
                ? 'border-brand bg-mint text-brand'
                : 'border-line bg-pale/60 text-muted hover:border-brand/30 hover:text-ink'
            }`}
          >
            {p.label} · PKR {p.fee}
          </button>
        );
      })}
    </div>
  );
}

function ConfirmEnrollModal({ item, data, onConfirm, onClose }) {
  const courseList = useMemo(() => getAllCourseTitles(data), [data]);
  const teacherList = useMemo(
    () =>
      (data?.teachers || [])
        .filter((t) => !t.status || t.status === 'Active')
        .map((t) => t.name)
        .filter(Boolean)
        .sort(),
    [data?.teachers]
  );

  const initialPlan = item.plan || '';
  const initialCurrency = item.currency || getRecordCurrency(item);
  const initialFee = item.fee || (initialCurrency === 'PKR' ? feeForPlan(initialPlan) : '') || '';
  const [form, setForm] = useState({
    payment: 'Paid',
    plan: initialPlan,
    fee: initialFee,
    currency: initialCurrency,
    fxRateToPKR: item.fxRateToPKR || '',
    paymentAmount: item.paymentAmount || initialFee || '',
    paymentDate: todayISO(),
    teacher: item.teacher || '',
    days: item.days || '',
    time: item.time || '',
    course: item.course || '',
    joined: todayISO(),
    notes: item.notes || '',
  });
  const [error, setError] = useState('');

  const selectedDays = useMemo(() => parseWeekdays(form.days), [form.days]);

  const selectPlan = (p) => {
    setError('');
    setForm((prev) => {
      const isPkr = (prev.currency || 'PKR') === 'PKR';
      return {
        ...prev,
        plan: p.label,
        fee: isPkr ? p.fee : prev.fee,
        paymentAmount:
          prev.payment === 'Free'
            ? '0'
            : !isPkr
              ? prev.paymentAmount
              : !prev.paymentAmount || prev.paymentAmount === prev.fee
                ? p.fee
                : prev.paymentAmount,
      };
    });
  };

  const handleMoneyBlur = (field, raw) => {
    const parsed = parseMoneyAmount(raw);
    if (parsed.currency && parsed.numeric != null) {
      setForm((prev) => ({ ...prev, [field]: parsed.amount, currency: parsed.currency }));
    }
  };

  const handleCurrencyChange = (code) =>
    setForm((prev) => {
      const next = { ...prev, currency: code };
      if (code !== 'PKR' && ACADEMY_FEE_PLANS.some((x) => x.fee === String(prev.fee || '').trim())) {
        next.fee = '';
        if (String(prev.paymentAmount || '').trim() === String(prev.fee || '').trim()) next.paymentAmount = '';
      }
      return next;
    });

  const toggleDay = (day) => {
    setError('');
    const nextDays = selectedDays.includes(day)
      ? selectedDays.filter((d) => d !== day)
      : [...selectedDays, day].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b));
    setForm((prev) => {
      const next = { ...prev, days: nextDays.join(', ') };
      if (nextDays.length >= 2 && nextDays.length <= 5) {
        const autoPlan = `${nextDays.length} days a week`;
        const autoFee = (prev.currency || 'PKR') === 'PKR' ? feeForPlan(autoPlan) : '';
        if (!prev.plan || /^[2-5]\s*days?\s*(a\s*)?week$/i.test(prev.plan)) {
          next.plan = autoPlan;
          if (autoFee && (!prev.fee || ACADEMY_FEE_PLANS.some((x) => x.fee === prev.fee))) {
            next.fee = autoFee;
            if (!prev.paymentAmount || prev.paymentAmount === prev.fee) {
              next.paymentAmount = prev.payment === 'Free' ? '0' : autoFee;
            }
          }
        }
      }
      return next;
    });
  };

  const availability = useMemo(() => {
    if (!form.teacher || !form.time || selectedDays.length === 0) return null;
    return checkTeacherWeeklyAvailability(data, form.teacher, selectedDays, form.time, 30, {
      excludeStudentId: item.studentId || '',
      excludeStudentName: item.name || '',
      effectiveFrom: form.joined || todayISO(),
      ignoreSameStudentSlots: true,
    });
  }, [data, form.teacher, form.time, form.joined, selectedDays, item.studentId, item.name]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    const res = onConfirm(item, form);
    if (res && !res.ok) {
      setError(res.error || 'Could not complete enrollment.');
      return;
    }
    onClose();
  };

  return (
    <ModalShell
      eyebrow="CONFIRM PAYMENT & ENROLL"
      title={`Enroll ${item.name}`}
      sub="Payment must be confirmed as Paid or Free before moving this student into Students and setting up classes."
      maxWidth="max-w-[600px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={availability && !availability.available}
            onClick={handleSubmit}
          >
            <UserCheck size={15} /> Confirm Payment & Enroll
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {(error || (availability && !availability.available)) && (
          <div className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-xs font-medium text-danger">
            {error || availability?.label}
          </div>
        )}

        <div>
          <span className={labelCls}>Standard Monthly Fee Plans</span>
          <PlanQuickButtons plan={form.plan} onSelectPlan={selectPlan} />
        </div>

        <FormSection
          title="Payment & fee"
          desc="Confirm the payment, plan and amount before enrolling."
          tone="amber"
          icon={Wallet}
        >
          <div>
            <label className={labelCls}>Payment Status</label>
            <select
              value={form.payment}
              onChange={(e) => {
                const v = e.target.value;
                setError('');
                setForm((prev) => ({
                  ...prev,
                  payment: v,
                  fee:
                    v === 'Free'
                      ? '0'
                      : prev.fee === '0'
                        ? (prev.currency || 'PKR') === 'PKR'
                          ? feeForPlan(prev.plan) || ''
                          : ''
                        : prev.fee,
                  paymentAmount:
                    v === 'Free'
                      ? '0'
                      : prev.paymentAmount === '0' || !prev.paymentAmount
                        ? prev.fee || ((prev.currency || 'PKR') === 'PKR' ? feeForPlan(prev.plan) : '')
                        : prev.paymentAmount,
                }));
              }}
              className={inputCls}
            >
              <option value="Paid">Paid</option>
              <option value="Free">Free / Scholarship</option>
            </select>
          </div>

          <div>
            <label className={labelCls}>Classes per week / Plan</label>
            <input
              type="text"
              value={form.plan}
              onChange={(e) => setForm((p) => ({ ...p, plan: e.target.value }))}
              placeholder="e.g. 4 days a week"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Monthly Fee ({form.currency || 'PKR'})</label>
            <input
              type="text"
              value={form.fee}
              disabled={form.payment === 'Free'}
              onChange={(e) => setForm((p) => ({ ...p, fee: e.target.value }))}
              onBlur={(e) => handleMoneyBlur('fee', e.target.value)}
              placeholder={form.currency === 'GBP' ? 'e.g. 30' : 'e.g. 5000'}
              className={inputCls}
            />
            <FeePlanBadge record={form} showExact />
          </div>

          <div>
            <label className={labelCls}>Amount Paid ({form.currency || 'PKR'})</label>
            <input
              type="text"
              value={form.paymentAmount}
              disabled={form.payment === 'Free'}
              onChange={(e) => setForm((p) => ({ ...p, paymentAmount: e.target.value }))}
              onBlur={(e) => handleMoneyBlur('paymentAmount', e.target.value)}
              placeholder={form.currency === 'GBP' ? 'e.g. 30' : 'e.g. 5000'}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Fee Currency</label>
            <select
              value={form.currency || 'PKR'}
              onChange={(e) => handleCurrencyChange(e.target.value)}
              className={inputCls}
            >
              {PAYMENT_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Exchange Rate (1 unit = PKR)</label>
            <input
              type="text"
              value={form.fxRateToPKR}
              disabled={form.currency === 'PKR'}
              onChange={(e) => setForm((p) => ({ ...p, fxRateToPKR: e.target.value }))}
              placeholder={form.currency && form.currency !== 'PKR' ? 'e.g. 340 for GBP' : 'Only for foreign currency'}
              className={inputCls}
            />
            {form.currency && form.currency !== 'PKR' && form.fee && form.fxRateToPKR ? (
              <span className="mt-1 block text-[11px] font-medium text-muted">
                {fmtMoneyWithPkr(form.fee, form)}
              </span>
            ) : null}
          </div>

          <div>
            <label className={labelCls}>Payment Date</label>
            <input
              type="date"
              value={form.paymentDate}
              onChange={(e) => setForm((p) => ({ ...p, paymentDate: e.target.value }))}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Class Teacher (Optional now, required for classes)</label>
            <select
              value={form.teacher}
              onChange={(e) => setForm((p) => ({ ...p, teacher: e.target.value }))}
              className={inputCls}
            >
              <option value="">Select teacher</option>
              {teacherList.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </FormSection>

        <FormSection
          title="Classes & teacher"
          desc="Class time, course and weekly days for the new student."
          tone="violet"
          icon={CalendarDays}
        >
          <div>
            <label className={labelCls}>Class Time (PKT)</label>
            <input
              type="time"
              value={form.time}
              onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Course</label>
            <input
              list="followup-courses-list"
              type="text"
              value={form.course}
              onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))}
              placeholder="e.g. Noorani Qaida / Nazra"
              className={inputCls}
            />
            <datalist id="followup-courses-list">
              {courseList.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="sm:col-span-2">
            <span className={labelCls}>Class Days</span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const active = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-pale/50 text-ink hover:border-brand/30'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
        </FormSection>

        {availability && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              availability.available
                ? 'border-brand/25 bg-mint text-brand'
                : 'border-danger/25 bg-danger/10 text-danger'
            }`}
          >
            <Clock size={14} className="shrink-0" />
            <span>{availability.label}</span>
          </div>
        )}
      </form>
    </ModalShell>
  );
}

function FollowUpEditModal({ item, data, mode = 'edit', onSave, onClose }) {
  const courseList = useMemo(() => getAllCourseTitles(data), [data]);
  const teacherList = useMemo(
    () =>
      (data?.teachers || [])
        .filter((t) => !t.status || t.status === 'Active')
        .map((t) => t.name)
        .filter(Boolean)
        .sort(),
    [data?.teachers]
  );

  const editCurrency = item?.currency || getRecordCurrency(item || {});
  const [form, setForm] = useState({
    name: item?.name || '',
    course: item?.course || '',
    teacher: item?.teacher || '',
    plan: item?.plan || '',
    fee: item?.fee || (editCurrency === 'PKR' ? feeForPlan(item?.plan) : '') || '',
    currency: editCurrency,
    fxRateToPKR: item?.fxRateToPKR || '',
    contact: item?.contact || '',
    whatsapp: item?.whatsapp || '',
    followupDate: item?.followupDate || todayISO(),
    notes: item?.notes || '',
  });
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === 'add' && !form.name.trim()) {
      setError('Enter the student name first.');
      return;
    }
    const res = onSave(form);
    if (res && !res.ok) {
      setError(res.error || 'Could not save follow-up.');
      return;
    }
    onClose();
  };

  return (
    <ModalShell
      eyebrow={mode === 'add' ? 'NEW FOLLOW-UP' : 'UPDATE FOLLOW-UP'}
      title={mode === 'add' ? 'Add Payment Follow-up' : `Edit Follow-up — ${item.name}`}
      sub="Track prospective or post-demo students awaiting fee confirmation before active enrollment."
      maxWidth="max-w-[540px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {mode === 'add' ? 'Save to Follow-ups' : 'Save Changes'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            {error}
          </div>
        )}

        {mode === 'add' && (
          <FormSection title="Student" desc="Who this follow-up is for." tone="brand" icon={UserRound}>
            <div className="sm:col-span-2">
              <label className={labelCls}>Student Name *</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Full name"
                className={inputCls}
              />
            </div>
          </FormSection>
        )}

        <FormSection
          title="Plan & fee"
          desc="Agreed plan, monthly fee, currency and follow-up date."
          tone="amber"
          icon={Wallet}
        >
          <div className="sm:col-span-2">
            <span className={labelCls}>Agreed Plan (Optional)</span>
            <PlanQuickButtons
              plan={form.plan}
              onSelectPlan={(p) =>
                setForm((prev) => ({
                  ...prev,
                  plan: p.label,
                  fee: (prev.currency || 'PKR') === 'PKR' ? p.fee : prev.fee,
                }))
              }
            />
          </div>
          <div>
            <label className={labelCls}>Follow-up Date</label>
            <input
              type="date"
              value={form.followupDate}
              onChange={(e) => setForm((p) => ({ ...p, followupDate: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Monthly Fee ({form.currency || 'PKR'})</label>
            <input
              type="text"
              value={form.fee}
              onChange={(e) => setForm((p) => ({ ...p, fee: e.target.value }))}
              onBlur={(e) => {
                const parsed = parseMoneyAmount(e.target.value);
                if (parsed.currency && parsed.numeric != null) {
                  setForm((p) => ({ ...p, fee: parsed.amount, currency: parsed.currency }));
                }
              }}
              placeholder={form.currency === 'GBP' ? 'e.g. 30' : 'e.g. 5000'}
              className={inputCls}
            />
            <FeePlanBadge record={form} showExact />
          </div>
          <div>
            <label className={labelCls}>Fee Currency</label>
            <select
              value={form.currency || 'PKR'}
              onChange={(e) => {
                const code = e.target.value;
                setForm((prev) => {
                  const next = { ...prev, currency: code };
                  if (code !== 'PKR' && ACADEMY_FEE_PLANS.some((x) => x.fee === String(prev.fee || '').trim())) next.fee = '';
                  return next;
                });
              }}
              className={inputCls}
            >
              {PAYMENT_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Exchange Rate (1 unit = PKR)</label>
            <input
              type="text"
              value={form.fxRateToPKR}
              disabled={form.currency === 'PKR'}
              onChange={(e) => setForm((p) => ({ ...p, fxRateToPKR: e.target.value }))}
              placeholder={form.currency && form.currency !== 'PKR' ? 'e.g. 340 for GBP' : 'Only for foreign currency'}
              className={inputCls}
            />
            {form.currency && form.currency !== 'PKR' && form.fee && form.fxRateToPKR ? (
              <span className="mt-1 block text-[11px] font-medium text-muted">{fmtMoneyWithPkr(form.fee, form)}</span>
            ) : null}
          </div>
        </FormSection>

        <FormSection
          title="Student & contact"
          desc="Plan label, teacher, course and WhatsApp number."
          tone="sky"
          icon={Phone}
        >
          <div>
            <label className={labelCls}>Plan</label>
            <input
              type="text"
              value={form.plan}
              onChange={(e) => setForm((p) => ({ ...p, plan: e.target.value }))}
              placeholder="e.g. 4 days a week"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Preferred Teacher</label>
            <select
              value={form.teacher}
              onChange={(e) => setForm((p) => ({ ...p, teacher: e.target.value }))}
              className={inputCls}
            >
              <option value="">Not assigned yet</option>
              {teacherList.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Course</label>
            <input
              list="followup-courses-list"
              type="text"
              value={form.course}
              onChange={(e) => setForm((p) => ({ ...p, course: e.target.value }))}
              placeholder="e.g. Quran Nazra"
              className={inputCls}
            />
            <datalist id="followup-courses-list">
              {courseList.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label className={labelCls}>Contact / WhatsApp</label>
            <input
              type="text"
              value={form.whatsapp || form.contact}
              onChange={(e) =>
                setForm((p) => ({ ...p, whatsapp: e.target.value, contact: p.contact || e.target.value }))
              }
              placeholder="+92..."
              className={inputCls}
            />
          </div>
        </FormSection>

        <FormSection
          title="Notes"
          desc="Commitment details, fee discussion or preferred timings."
          tone="slate"
          icon={StickyNote}
        >
          <div className="sm:col-span-2">
            <label className={labelCls}>Follow-up Notes</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Commitment details, fee discussion, or preferred timings…"
              className="w-full rounded-lg border border-line bg-white p-3 text-xs text-ink outline-0 transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
          </div>
        </FormSection>
      </form>
    </ModalShell>
  );
}

export function FollowUpsPage({
  data,
  go,
  onMoveToFollowUp,
  onConfirmPaymentAndEnroll,
  onUpdateFollowUp,
  onMarkNotJoining,
  onAddFollowUp,
  onNotify,
  onOpenQuickView,
  askPrompt,
  onSendWhatsApp,
}) {
  const { canEdit, can } = usePermissions();
  const canAdmissions = can ? can('admissions') : canEdit;
  const canFinance = can ? can('finance') : canEdit;
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [confirmItem, setConfirmItem] = useState(null);
  const [editItem, setEditItem] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [notJoiningItem, setNotJoiningItem] = useState(null);
  const [notJoiningReason, setNotJoiningReason] = useState('');
  // The fee-plan badge opens a read-only Fee info modal (payment, plan check).
  const [feeInfoItem, setFeeInfoItem] = useState(null);
  // Payment screenshot viewer - opens in-app instead of a new browser tab.
  const [proofView, setProofView] = useState(null);

  const today = todayISO();
  const pipeline = useMemo(() => getFollowUpPipeline(data, today), [data, today]);
  const { items, counts } = pipeline;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'overdue' && !item.isOverdue) return false;
      if (filter === 'committed' && item.bucket !== 'committed') return false;
      if (filter === 'reschedule' && item.bucket !== 'reschedule') return false;
      if (
        !['All', 'overdue', 'committed', 'reschedule'].includes(filter) &&
        item.category !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return [item.name, item.course, item.teacher, item.plan, item.contact, item.whatsapp, item.notes]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [items, filter, query]);

  const hasFollowUpFilters = Boolean(filter !== 'All' || query.trim());
  const clearFollowUpFilters = () => {
    setFilter('All');
    setQuery('');
  };

  const copyShareInfo = (item) => {
    const text = buildPaymentShareText({
      studentName: item.name,
      plan: item.plan,
      fee: item.fee,
      includePlans: true,
      includeAccount: true,
    });
    navigator.clipboard?.writeText(text);
    onNotify?.(`Copied payment & plan message for ${item.name}`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ADMISSIONS & PAYMENT PIPELINE"
        title="Follow-ups"
        sub="Post-demo and committed students waiting for fee confirmation stay here — never cluttering Enrolled Students or creating missing-teacher tasks until paid."
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt?.('Review all follow-ups awaiting payment and suggest who to message today.')}><Sparkles size={15} /> Ask Assistant</Button>
            {canAdmissions && <Button variant="primary" onClick={() => setAddOpen(true)}><Plus size={15} /> Add Follow-up</Button>}
          </>
        }
        action={
          <>
            <Button variant="secondary" onClick={() => go?.('Payment Details')}>
              <Copy size={15} /> Payment Details
            </Button>
          </>
        }
      />

      {/* Payment Gate Rule Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/25 bg-[#fbf7ec] px-4 py-3 text-xs text-[#755d34]">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold" />
          <div>
            <b className="font-bold text-ink">Payment Gate Before Enrollment:</b>{' '}
            Students stay in Follow-ups until payment is confirmed as <b>Paid</b> or <b>Free</b>. Once confirmed, click{' '}
            <b>Confirm Payment & Enroll</b> to promote them into Students across every section.
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total Follow-ups"
          value={counts.total}
          delta="Out of active Students roster"
          icon={PhoneCall}
          tint="gold"
          onClick={() => setFilter('All')}
        />
        <StatCard
          label="Awaiting Payment"
          value={counts.awaitingPayment}
          delta="Committed / post-demo follow-ups"
          icon={Clock}
          tint="amber"
          onClick={() => setFilter('awaiting-payment')}
        />
        <StatCard
          label="Unpaid in Students"
          value={counts.unpaidRoster}
          delta="Unpaid with no active classes"
          icon={GraduationCap}
          tint="rose"
          onClick={() => setFilter('unpaid-roster')}
        />
        <StatCard
          label="Post-Demo Pending"
          value={counts.postDemo}
          delta="Completed demos awaiting reply"
          icon={Video}
          tint="violet"
          onClick={() => setFilter('post-demo')}
        />
      </div>

      {/* Filter Tabs + Search */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map(([key, label]) => {
              const active = filter === key;
              const badgeCount =
                key === 'All'
                  ? counts.total
                  : key === 'committed'
                    ? counts.committed
                    : key === 'reschedule'
                      ? counts.reschedule
                      : key === 'awaiting-payment'
                        ? counts.awaitingPayment
                        : key === 'unpaid-roster'
                          ? counts.unpaidRoster
                          : key === 'post-demo'
                            ? counts.postDemo
                            : counts.overdue;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-brand bg-mint text-brand'
                      : 'border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-brand text-white' : 'bg-pale text-muted'
                    }`}
                  >
                    {badgeCount}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="order-last relative ml-auto w-full sm:w-64 max-sm:ml-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search follow-ups by name, plan, teacher…"
              className="h-9 w-full rounded-lg border border-line bg-pale/50 pl-8 pr-3 text-xs text-ink outline-0 transition focus:border-brand focus:bg-white"
            />
          </div>
          {hasFollowUpFilters && (
            <Button size="sm" variant="secondary" onClick={clearFollowUpFilters}>
              <X size={13} /> Clear filters
            </Button>
          )}
        </div>

        {/* List */}
        {visible.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No matching follow-ups"
            sub="Committed students awaiting payment and completed demos awaiting a decision appear here automatically."
          />
        ) : (
          <div className="divide-y divide-line">
            {visible.map((item) => (
              <div key={item.uid} className="p-4 transition hover:bg-pale/35 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className="font-display text-base font-bold text-ink">
                        {item.bucket === 'reschedule' || item.demoId ? (
                          <EntityHover kind="demo" name={item.name} demoId={item.demoId} data={data} onOpen={onOpenQuickView}>
                            {item.name}
                          </EntityHover>
                        ) : (
                          <EntityHover kind="student" name={item.name} studentId={item.studentId} data={data} onOpen={onOpenQuickView}>
                            {item.name}
                          </EntityHover>
                        )}
                      </b>
                      <Badge status={item.categoryLabel}>{item.categoryLabel}</Badge>
                      {item.bucket === 'committed' && (
                        <Badge status="Committed">Demo Done · Committed</Badge>
                      )}
                      {item.bucket === 'reschedule' && (
                        <Badge status="Reschedule">Reschedule · Time Pending</Badge>
                      )}
                      <Badge status={item.payment || 'Pending'}>
                        Payment: {item.payment || 'Pending'}
                      </Badge>
                      {item.followupDate && (
                        <Badge status={item.isOverdue ? 'Urgent' : 'Follow-up'}>
                          <CalendarDays size={11} className="mr-1" />
                          Follow-up: {prettyDate(item.followupDate)}
                          {item.isOverdue ? ' (Overdue)' : ''}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                      <span>
                        Course: <b className="font-semibold text-ink">{item.course || 'Not set'}</b>
                      </span>
                      <span>
                        Plan: <b className="font-semibold text-ink">{item.plan || 'Not selected'}</b>
                      </span>
                      <span>
                        Monthly Fee:{' '}
                        <b className="font-semibold text-brand">
                          {item.fee ? fmtFee(item.fee, item) : 'Not set'}
                        </b>
                      </span>
                      <FeePlanBadge record={item} onClick={canFinance ? setFeeInfoItem : undefined} />
                      <span>
                        Teacher:{' '}
                        <b className="font-semibold text-ink">
                          {item.teacher ? (
                            <EntityHover kind="teacher" name={item.teacher} data={data} onOpen={onOpenQuickView}>
                              {item.teacher}
                            </EntityHover>
                          ) : (
                            'Unassigned'
                          )}
                        </b>
                      </span>
                      {item.demoDate && (
                        <span>
                          Demo: <b className="font-semibold text-ink">{prettyDate(item.demoDate)}</b>
                          {item.time ? (
                            <span className="ml-1.5 inline-flex align-middle">
                              <TimeTag t={item.time} compact />
                            </span>
                          ) : null}
                        </span>
                      )}
                    </div>

                    {(item.whatsapp || item.contact) && (
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                        {item.contact && (
                          <span className="inline-flex items-center gap-1.5">
                            Contact: <CopyChip value={item.contact} className="font-semibold text-ink" />
                          </span>
                        )}
                        {item.whatsapp && item.whatsapp !== item.contact && (
                          <span className="inline-flex items-center gap-1.5">
                            WhatsApp: <CopyChip value={item.whatsapp} className="font-semibold text-ink" />
                          </span>
                        )}
                      </div>
                    )}

                    {item.notes && (
                      <p className="rounded-lg border border-line bg-pale/60 px-3 py-2 text-xs text-ink/85">
                        {item.notes}
                      </p>
                    )}

                    {item.category === 'unpaid-roster' && (
                      <p className="rounded-lg border border-danger/20 bg-danger/5 px-3 py-2 text-[11px] font-medium text-danger">
                        Currently listed in Students without confirmed payment or active classes — move to Follow-ups so missing teacher/timing tasks do not pile up.
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 lg:max-w-[340px] lg:justify-end">
                    {canFinance && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setConfirmItem(item)}
                      >
                        <UserCheck size={14} /> Confirm Payment &amp; Enroll
                      </Button>
                    )}
                    {canFinance && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyShareInfo(item)}
                      >
                        <Copy size={14} /> Copy Payment Info
                      </Button>
                    )}
                    {canFinance && onSendWhatsApp && (can ? can('messaging') : canEdit) && (
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() =>
                          onSendWhatsApp(
                            [item],
                            () =>
                              buildPaymentShareText({
                                studentName: item.name,
                                plan: item.plan,
                                fee: item.fee,
                                includePlans: true,
                                includeAccount: true,
                              }),
                            {}
                          )
                        }
                      >
                        <MessageCircle size={14} /> Send Fee Reminder
                      </Button>
                    )}
                    {whatsappHref(item.whatsapp || item.contact) && (
                      <a
                        href={whatsappHref(item.whatsapp || item.contact)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand/25 bg-mint px-2.5 text-xs font-semibold text-brand transition hover:bg-mint/80"
                      >
                        <ExternalLink size={13} /> WhatsApp
                      </a>
                    )}
                    {canAdmissions && item.category !== 'awaiting-payment' && (
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() => onMoveToFollowUp?.(item)}
                      >
                        <PhoneCall size={14} /> Move to Follow-ups
                      </Button>
                    )}
                    {canAdmissions && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setEditItem(item)}
                        >
                          <Edit3 size={14} /> Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            setNotJoiningItem(item);
                            setNotJoiningReason('');
                          }}
                        >
                          <UserX size={14} /> Not Joining
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {confirmItem && (
        <ConfirmEnrollModal
          item={confirmItem}
          data={data}
          onConfirm={onConfirmPaymentAndEnroll}
          onClose={() => setConfirmItem(null)}
        />
      )}

      {editItem && (
        <FollowUpEditModal
          item={editItem}
          data={data}
          mode="edit"
          onSave={(patch) => onUpdateFollowUp?.(editItem, patch)}
          onClose={() => setEditItem(null)}
        />
      )}

      {addOpen && (
        <FollowUpEditModal
          item={null}
          data={data}
          mode="add"
          onSave={(form) => onAddFollowUp?.(form)}
          onClose={() => setAddOpen(false)}
        />
      )}

      {feeInfoItem && (
        <FeeInfoModal
          record={feeInfoItem}
          onClose={() => setFeeInfoItem(null)}
          onOpenScreenshot={(url) =>
            setProofView({ url, title: `Payment screenshot — ${feeInfoItem.name || 'record'}` })
          }
        />
      )}

      {proofView && (
        <PaymentProofModal
          url={proofView.url}
          title={proofView.title}
          onClose={() => setProofView(null)}
        />
      )}

      {notJoiningItem && (
        <ModalShell
          eyebrow="CLOSE FOLLOW-UP"
          title={`Mark ${notJoiningItem.name} as Not Joining`}
          sub="This removes them from Follow-ups and updates their linked demo and lead status cleanly."
          maxWidth="max-w-[440px]"
          onClose={() => setNotJoiningItem(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setNotJoiningItem(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  onMarkNotJoining?.(notJoiningItem, notJoiningReason);
                  setNotJoiningItem(null);
                }}
              >
                <UserX size={14} /> Confirm Not Joining
              </Button>
            </>
          }
        >
          <div>
            <label className={labelCls}>Reason (Optional)</label>
            <textarea
              rows={3}
              value={notJoiningReason}
              onChange={(e) => setNotJoiningReason(e.target.value)}
              placeholder="e.g. Fee out of budget, schedule unavailable, did not respond…"
              className="w-full rounded-lg border border-line bg-white p-3 text-xs text-ink outline-0 transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
          </div>
        </ModalShell>
      )}
    </div>
  );
}
