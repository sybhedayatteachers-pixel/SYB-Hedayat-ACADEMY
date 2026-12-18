import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BookOpenText,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Copy,
  Edit3,
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  List,
  MessageSquareText,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  ACADEMY_FEE_PLANS,
  feeForPlan,
  fmtFee,
  normalize,
  todayISO,
  whatsappHref,
} from '../lib/constants.js';
import {
  COURSE_LEVELS,
  buildCourseShareText,
  buildCoursesText,
  getCourseMetricsMap,
  getMergedCourseCatalog,
} from '../lib/courses.js';
import { usePermissions } from '../lib/permissions.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FormSection,
  ModalShell,
  PageHeader,
  SlideOverDrawer,
  StatCard,
} from './ui.jsx';

const MESSAGE_STYLES = {
  short: {
    label: 'Short list',
    hint: 'Course names only',
    includeDetails: false,
    includeProgram: false,
    includeTagline: false,
  },
  intro: {
    label: 'Introduction',
    hint: 'Names with one-line summaries',
    includeDetails: false,
    includeProgram: true,
    includeTagline: true,
  },
  detailed: {
    label: 'Full details',
    hint: 'Names, summaries, and details',
    includeDetails: true,
    includeProgram: true,
    includeTagline: true,
  },
};

function levelBadgeTone(level) {
  if (level === 'Beginner') return 'Active';
  if (level === 'Intermediate') return 'Medium';
  if (level === 'Advanced') return 'Scheduled';
  return 'Neutral';
}

function CourseEditorModal({ initialCourse, programOptions, onSave, onClose }) {
  const isEdit = Boolean(initialCourse?.slug);
  const [form, setForm] = useState({
    _existingSlug: initialCourse?.slug || '',
    title: initialCourse?.title || '',
    program: initialCourse?.program || programOptions[0] || '',
    programBadge: initialCourse?.programBadge || '',
    tagline: initialCourse?.tagline || '',
    level: initialCourse?.level || 'Beginner',
    audience: initialCourse?.audience || 'All Ages',
    recommendedPlan: initialCourse?.recommendedPlan || '3 days a week',
    short: initialCourse?.short || '',
    highlightsText: Array.isArray(initialCourse?.highlights)
      ? initialCourse.highlights.join('\n')
      : '',
  });
  const [error, setError] = useState('');

  const inputCls =
    'mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setError('Please enter a course title.');
      return;
    }
    const res = onSave?.({
      _existingSlug: form._existingSlug || undefined,
      title: form.title.trim(),
      program: form.program.trim() || 'Academy Programs',
      programBadge: form.programBadge.trim(),
      tagline: form.tagline.trim(),
      level: form.level,
      audience: form.audience.trim() || 'All Ages',
      recommendedPlan: form.recommendedPlan.trim() || '3 days a week',
      short: form.short.trim(),
      highlights: form.highlightsText,
    });
    if (res && !res.ok) {
      setError(res.error || 'Could not save this course.');
      return;
    }
    onClose();
  };

  return (
    <ModalShell
      eyebrow={isEdit ? 'EDIT COURSE' : 'NEW COURSE'}
      title={isEdit ? `Edit ${initialCourse.title}` : 'Add Academy Course'}
      sub="Keep your academy course catalog, recommended plans, and WhatsApp summaries up to date."
      onClose={onClose}
      maxWidth="max-w-[600px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="course-editor-form" variant="primary">
            <Check size={14} /> {isEdit ? 'Save Changes' : 'Add Course'}
          </Button>
        </>
      }
    >
      <form id="course-editor-form" onSubmit={handleSubmit} className="space-y-3.5">
        {error && (
          <div className="rounded-xl border border-danger/25 bg-danger/10 px-3 py-2 text-xs font-medium text-danger">
            {error}
          </div>
        )}

        <FormSection
          title="Course identity"
          desc="Title, program, level and who it is for."
          tone="brand"
          icon={BookOpen}
        >
        <label className="block text-xs font-semibold text-ink sm:col-span-2">
          Course Title <span className="text-danger">*</span>
          <input
            required
            value={form.title}
            onChange={(e) => {
              setError('');
              setForm((p) => ({ ...p, title: e.target.value }));
            }}
            placeholder="e.g. Hifz-ul-Quran Course"
            className={inputCls}
          />
        </label>

        <label className="block text-xs font-semibold text-ink">
          Program Category
          <input
            list="syb-program-options"
            value={form.program}
            onChange={(e) => setForm((p) => ({ ...p, program: e.target.value }))}
            placeholder="e.g. Bayaan-ul-Quran"
            className={inputCls}
          />
          <datalist id="syb-program-options">
            {programOptions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>

        <label className="block text-xs font-semibold text-ink">
          Level
          <select
            value={form.level}
            onChange={(e) => setForm((p) => ({ ...p, level: e.target.value }))}
            className={inputCls}
          >
            {COURSE_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-semibold text-ink">
          Target Audience
          <input
            value={form.audience}
            onChange={(e) => setForm((p) => ({ ...p, audience: e.target.value }))}
            placeholder="e.g. Kids & Adults"
            className={inputCls}
          />
        </label>

        <label className="block text-xs font-semibold text-ink">
          Program Subtitle (Optional)
          <input
            value={form.programBadge}
            onChange={(e) => setForm((p) => ({ ...p, programBadge: e.target.value }))}
            placeholder="Short motto for the program"
            className={inputCls}
          />
        </label>
        </FormSection>

        <FormSection
          title="Plan & description"
          desc="Recommended weekly plan and the text shared with students."
          tone="amber"
          icon={GraduationCap}
        >
        <div className="sm:col-span-2">
          <span className="block text-xs font-semibold text-ink">Recommended Weekly Plan</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ACADEMY_FEE_PLANS.map((plan) => {
              const active = normalize(form.recommendedPlan) === normalize(plan.label);
              return (
                <button
                  key={plan.daysPerWeek}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, recommendedPlan: plan.label }))}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-brand bg-mint text-brand'
                      : 'border-line bg-pale/60 text-muted hover:border-brand/30 hover:text-ink'
                  }`}
                >
                  {plan.label} · {plan.formatted}
                </button>
              );
            })}
          </div>
          <input
            value={form.recommendedPlan}
            onChange={(e) => setForm((p) => ({ ...p, recommendedPlan: e.target.value }))}
            placeholder="e.g. 3 days a week"
            className={inputCls}
          />
        </div>

        <label className="block text-xs font-semibold text-ink sm:col-span-2">
          One-Line Summary (Tagline)
          <input
            value={form.tagline}
            onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
            placeholder="Clear one-line overview shown in lists and messages"
            className={inputCls}
          />
        </label>

        <label className="block text-xs font-semibold text-ink sm:col-span-2">
          Course Description
          <textarea
            rows={3}
            value={form.short}
            onChange={(e) => setForm((p) => ({ ...p, short: e.target.value }))}
            placeholder="Detailed plain-English description of what the student learns…"
            className={`${inputCls} h-auto py-2.5`}
          />
        </label>

        <label className="block text-xs font-semibold text-ink sm:col-span-2">
          Key Highlights (one point per line)
          <textarea
            rows={3}
            value={form.highlightsText}
            onChange={(e) => setForm((p) => ({ ...p, highlightsText: e.target.value }))}
            placeholder={'One-on-one live practice\nCorrect Tajweed and Makharij\nFlexible timings in PKT'}
            className={`${inputCls} h-auto py-2.5`}
          />
        </label>
        </FormSection>
      </form>
    </ModalShell>
  );
}

export function CoursesPage({
  data,
  go,
  setModal,
  askPrompt,
  onSaveCourse,
  onDeleteCourse,
  onRestoreCourses,
  onNotify,
  initialCourse = '',
}) {
  const { canEdit, can } = usePermissions();
  const canCourses = can ? can('students') : canEdit;
  const [query, setQuery] = useState('');
  const [activeProgram, setActiveProgram] = useState('all');
  const [levelFilter, setLevelFilter] = useState('All');
  const [viewMode, setViewMode] = useState('Cards');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const [collapsedPrograms, setCollapsedPrograms] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [activeCourseSlug, setActiveCourseSlug] = useState('');
  const [confirmRemoveSlug, setConfirmRemoveSlug] = useState('');
  const [editorModal, setEditorModal] = useState(null); // null | { course }

  // Share modal state
  const [shareOpen, setShareOpen] = useState(false);
  const [template, setTemplate] = useState('detailed');
  const [includeHighlights, setIncludeHighlights] = useState(true);
  const [includeFeePlans, setIncludeFeePlans] = useState(false);
  const [includeBankDetails, setIncludeBankDetails] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [greeting, setGreeting] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const catalog = useMemo(() => getMergedCourseCatalog(data), [data]);
  const metricsMap = useMemo(
    () => getCourseMetricsMap(data, catalog.courses),
    [data, catalog.courses]
  );

  useEffect(() => {
    if (!initialCourse) return;
    const normTarget = normalize(initialCourse);
    const match = catalog.courses.find(
      (c) =>
        c.slug === initialCourse ||
        normalize(c.slug) === normTarget ||
        normalize(c.title) === normTarget ||
        normalize(c.title).includes(normTarget)
    );
    if (match) {
      setActiveCourseSlug(match.slug);
      setConfirmRemoveSlug('');
    }
  }, [initialCourse, catalog.courses]);

  const activeCourse = useMemo(
    () => catalog.courses.find((c) => c.slug === activeCourseSlug) || null,
    [catalog.courses, activeCourseSlug]
  );

  const recipientOptions = useMemo(() => {
    const map = new Map();
    const push = (list, kind) => {
      for (const r of list || []) {
        if (!r?.name) continue;
        const key = normalize(r.name);
        if (!map.has(key)) {
          map.set(key, {
            name: r.name,
            phone: r.whatsapp || r.contact || '',
            kind,
          });
        }
      }
    };
    push(data?.demos, 'Demo');
    push(data?.leads, 'Lead');
    push(data?.students, 'Student');
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data?.demos, data?.leads, data?.students]);

  const matchedRecipient = useMemo(
    () => recipientOptions.find((r) => normalize(r.name) === normalize(recipientName)) || null,
    [recipientOptions, recipientName]
  );

  const summaryStats = useMemo(() => {
    const studentIds = new Set();
    const demoIds = new Set();
    const leadIds = new Set();
    for (const c of catalog.courses) {
      const m = metricsMap.get(c.slug);
      if (!m) continue;
      for (const s of m.students) studentIds.add(s.id || s.name);
      for (const d of m.demos) demoIds.add(d.id || d.name);
      for (const l of m.leads) leadIds.add(l.id || l.name);
    }
    return {
      enrolledMatched: studentIds.size,
      demosAndLeads: demoIds.size + leadIds.size,
    };
  }, [catalog.courses, metricsMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.categories
      .filter((category) => activeProgram === 'all' || String(category.id) === String(activeProgram))
      .map((category) => {
        const categoryMatch =
          Boolean(q) &&
          (category.name.toLowerCase().includes(q) || category.badge.toLowerCase().includes(q));
        let courses = category.courses;
        if (selectedOnly) courses = courses.filter((course) => selected.has(course.slug));
        if (levelFilter !== 'All') {
          courses = courses.filter((course) => (course.level || 'All Ages') === levelFilter);
        }
        if (q && !categoryMatch) {
          courses = courses.filter(
            (course) =>
              course.title.toLowerCase().includes(q) ||
              (course.tagline || '').toLowerCase().includes(q) ||
              (course.short || '').toLowerCase().includes(q) ||
              (course.audience || '').toLowerCase().includes(q) ||
              (course.level || '').toLowerCase().includes(q) ||
              (course.highlights || []).some((h) => h.toLowerCase().includes(q))
          );
        }
        return courses.length ? { ...category, courses } : null;
      })
      .filter(Boolean);
  }, [catalog.categories, query, activeProgram, levelFilter, selectedOnly, selected]);

  const visibleCourses = useMemo(
    () => filtered.flatMap((category) => category.courses),
    [filtered]
  );
  const allVisibleSelected =
    visibleCourses.length > 0 && visibleCourses.every((course) => selected.has(course.slug));

  const selectedCourses = useMemo(() => {
    const list = [];
    for (const category of catalog.categories) {
      for (const course of category.courses) {
        if (selected.has(course.slug)) list.push({ ...course, program: category.name });
      }
    }
    return list;
  }, [catalog.categories, selected]);

  const generatedMessage = useMemo(() => {
    const tpl = MESSAGE_STYLES[template];
    return buildCourseShareText({
      courses: selectedCourses,
      includeDetails: tpl.includeDetails,
      includeProgram: tpl.includeProgram,
      includeTagline: tpl.includeTagline,
      includeHighlights: template === 'detailed' && includeHighlights,
      includeFeePlans,
      includeBankDetails,
      recipientName: recipientName.trim(),
      greeting: greeting.trim(),
    });
  }, [
    selectedCourses,
    template,
    includeHighlights,
    includeFeePlans,
    includeBankDetails,
    recipientName,
    greeting,
  ]);

  const shareText = messageDraft || generatedMessage;

  const copyText = async (text, key, toastLabel) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.(toastLabel);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      onNotify?.('Could not copy automatically — please copy the text manually.');
    }
  };

  const openWhatsApp = () => {
    if (!shareText) return;
    const directUrl = matchedRecipient?.phone ? whatsappHref(matchedRecipient.phone, shareText) : '';
    const url = directUrl || `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(url, '_blank', 'noopener');
  };

  const toggleCourse = (slug) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
    setMessageDraft('');
  };

  const openShareForCourse = (course) => {
    setSelected((prev) => new Set(prev).add(course.slug));
    setMessageDraft('');
    setShareOpen(true);
  };

  const toggleProgram = (category) => {
    const slugs = category.courses.map((course) => course.slug);
    const allSelected = slugs.every((slug) => selected.has(slug));
    setSelected((prev) => {
      const next = new Set(prev);
      for (const slug of slugs) {
        if (allSelected) next.delete(slug);
        else next.add(slug);
      }
      return next;
    });
    setMessageDraft('');
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const course of visibleCourses) {
        if (allVisibleSelected) next.delete(course.slug);
        else next.add(course.slug);
      }
      return next;
    });
    setMessageDraft('');
  };

  const clearSelection = () => {
    setSelected(new Set());
    setMessageDraft('');
  };

  const toggleExpanded = (slug) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const toggleCollapsed = (id) => {
    setCollapsedPrograms((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const programNames = useMemo(
    () => catalog.categories.map((c) => c.name),
    [catalog.categories]
  );

  const renderDetailBody = (course) => {
    const m = metricsMap.get(course.slug) || { students: [], demos: [], leads: [], teachers: [] };
    const planFee = feeForPlan(course.recommendedPlan);
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col bg-white">
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
            Course Details
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveCourseSlug('');
              setConfirmRemoveSlug('');
            }}
            className="grid size-8 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink"
            aria-label="Close course details"
          >
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 pb-8">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge status="Active">{course.program}</Badge>
              {course.level && <Badge status={levelBadgeTone(course.level)}>{course.level}</Badge>}
              {course.isCustom && <Badge status="Medium">Custom</Badge>}
            </div>
            <h2 className="mt-2 font-display text-lg font-extrabold tracking-tight text-ink">
              {course.title}
            </h2>
            {course.tagline && (
              <p className="mt-1 text-xs font-medium leading-relaxed text-brand-2">
                {course.tagline}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-line bg-pale/60 p-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Audience
              </span>
              <b className="mt-0.5 block text-xs font-semibold text-ink">
                {course.audience || 'All Ages'}
              </b>
            </div>
            <div className="rounded-xl border border-line bg-pale/60 p-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Suggested Plan
              </span>
              <b className="mt-0.5 block text-xs font-semibold text-ink">
                {course.recommendedPlan || '3 days a week'}
                {planFee ? ` · ${fmtFee(planFee)}` : ''}
              </b>
            </div>
          </div>

          {/* 1-Click Admin Actions */}
          <div className="space-y-1.5">
            {canCourses && setModal && (
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  size="sm"
                  variant="primary"
                  className="w-full"
                  onClick={() =>
                    setModal({
                      type: 'record',
                      table: 'demos',
                      record: {
                        course: course.title,
                        plan: course.recommendedPlan || '',
                        fee: planFee || '',
                        date: todayISO(),
                        status: 'Scheduled',
                      },
                    })
                  }
                >
                  <Video size={13} /> Book Demo
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  className="w-full"
                  onClick={() =>
                    setModal({
                      type: 'record',
                      table: 'students',
                      record: {
                        course: course.title,
                        plan: course.recommendedPlan || '',
                        fee: planFee || '',
                        joined: todayISO(),
                        status: 'Enrolled',
                      },
                    })
                  }
                >
                  <GraduationCap size={13} /> Enroll Student
                </Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {canCourses && setModal && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() =>
                    setModal({
                      type: 'record',
                      table: 'leads',
                      record: {
                        course: course.title,
                        status: 'New',
                        created: todayISO(),
                      },
                    })
                  }
                >
                  <Users size={13} /> Add Lead
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => openShareForCourse(course)}
              >
                <MessageSquareText size={13} /> Share Info
              </Button>
              {askPrompt && (
                <Button
                  size="sm"
                  variant="soft"
                  className="col-span-2 w-full"
                  onClick={() =>
                    askPrompt(
                      `For "${course.title}", show enrolled students, active demos/leads, recommended free teachers for this subject, and draft a warm plain-text WhatsApp introduction.`
                    )
                  }
                >
                  <Sparkles size={13} /> Ask SYB Agent about this course
                </Button>
              )}
            </div>
            {canCourses && (onSaveCourse || onDeleteCourse) && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {onSaveCourse && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full border border-line"
                    onClick={() => setEditorModal({ course })}
                  >
                    <Edit3 size={13} /> Edit Course
                  </Button>
                )}
                {onDeleteCourse && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-full border border-line text-danger hover:bg-danger/10"
                    onClick={() => setConfirmRemoveSlug(course.slug)}
                  >
                    <Trash2 size={13} /> Remove
                  </Button>
                )}
              </div>
            )}
          </div>

          {confirmRemoveSlug === course.slug && (
            <div className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-danger">
                <AlertTriangle size={14} /> Remove &quot;{course.title}&quot;?
              </div>
              <p className="mt-1 text-[11px] text-muted">
                Existing student and demo records stay untouched. You can restore default courses anytime.
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmRemoveSlug('')}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    onDeleteCourse?.(course.slug);
                    setConfirmRemoveSlug('');
                    setActiveCourseSlug('');
                  }}
                >
                  Yes, Remove
                </Button>
              </div>
            </div>
          )}

          {course.short && (
            <div className="rounded-xl border border-line bg-pale/40 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Overview
              </span>
              <p className="mt-1 text-xs leading-relaxed text-ink">{course.short}</p>
            </div>
          )}

          {Array.isArray(course.highlights) && course.highlights.length > 0 && (
            <div className="rounded-xl border border-line bg-white p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                What Students Cover
              </span>
              <ul className="mt-2 space-y-1.5">
                {course.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-ink">
                    <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-brand" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Connected Academy Records */}
          <div className="space-y-3 rounded-xl border border-line bg-pale/50 p-3">
            <b className="block text-xs font-bold text-ink">Academy Activity</b>

            <div>
              <span className="mb-1 flex items-center justify-between text-[11px] font-semibold text-muted">
                <span>Enrolled Students ({m.students.length})</span>
                {go && m.students.length > 0 && (
                  <button
                    type="button"
                    onClick={() => go('Students')}
                    className="text-brand-2 hover:underline"
                  >
                    View all
                  </button>
                )}
              </span>
              {m.students.length === 0 ? (
                <p className="text-[11px] text-muted">No enrolled students matched yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {m.students.slice(0, 10).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => go?.('Students', { selected: st })}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-[11px] font-medium text-brand-2 transition hover:border-brand/30 hover:bg-mint/40 hover:text-brand"
                    >
                      {st.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-semibold text-muted">
                Demos &amp; Leads ({m.demos.length + m.leads.length})
              </span>
              {m.demos.length + m.leads.length === 0 ? (
                <p className="text-[11px] text-muted">No active demos or leads for this course.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {m.demos.slice(0, 6).map((dm) => (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => go?.('Demos', { selected: dm })}
                      className="inline-flex items-center gap-1 rounded-md border border-gold/25 bg-[#fbf7ec] px-2 py-1 text-[11px] font-medium text-gold transition hover:border-gold"
                    >
                      Demo: {dm.name}
                    </button>
                  ))}
                  {m.leads.slice(0, 6).map((ld) => (
                    <button
                      key={ld.id}
                      type="button"
                      onClick={() => go?.('Leads', { selected: ld })}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-[11px] font-medium text-ink transition hover:border-brand/30 hover:text-brand"
                    >
                      Lead: {ld.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-semibold text-muted">
                Subject Teachers ({m.teachers.length})
              </span>
              {m.teachers.length === 0 ? (
                <p className="text-[11px] text-muted">No teacher subjects matched directly.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {m.teachers.map((tea) => (
                    <button
                      key={tea.id}
                      type="button"
                      onClick={() => go?.('Teachers', { selected: tea })}
                      className="inline-flex items-center gap-1 rounded-md border border-brand/20 bg-mint/60 px-2 py-1 text-[11px] font-semibold text-brand transition hover:bg-mint"
                    >
                      <BookOpen size={11} /> {tea.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-16 lg:pb-10">
      <PageHeader
        eyebrow="ACADEMY OFFERINGS"
        title="Courses"
        sub={`Manage all ${catalog.totalCount} courses across ${catalog.categories.length} programs, track live enrollments & demos, and build ready-to-send WhatsApp messages.`}
        primaryAction={
          <>
            {askPrompt && <Button variant="soft" onClick={() => askPrompt('Summarize our current courses, highlight which courses have the most enrolled students and active demos, and help me recommend courses to new parents.')}><Sparkles size={14} /> Ask SYB Agent</Button>}
            {selected.size > 0 ? (
              <Button variant="primary" onClick={() => setShareOpen(true)}><MessageSquareText size={14} /> Share Message ({selected.size})</Button>
            ) : canCourses && onSaveCourse ? (
              <Button variant="primary" onClick={() => setEditorModal({ course: null })}><Plus size={14} /> Add Course</Button>
            ) : null}
          </>
        }
        action={
          <>
            <Button
              variant="secondary"
              onClick={() =>
                copyText(buildCoursesText(catalog.categories), 'all', 'Full course list copied')
              }
            >
              {copiedKey === 'all' ? <Check size={14} /> : <Copy size={14} />}
              {copiedKey === 'all' ? 'Copied!' : 'Copy Full List'}
            </Button>
            {selected.size > 0 && canCourses && onSaveCourse && (
              <Button variant="secondary" onClick={() => setEditorModal({ course: null })}>
                <Plus size={14} /> Add Course
              </Button>
            )}
          </>
        }
      />

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total courses"
          value={catalog.totalCount}
          delta={`${catalog.categories.length} programs active`}
          icon={BookOpenText}
          tint="mint"
        />
        <StatCard
          label="Enrolled students"
          value={summaryStats.enrolledMatched}
          delta="Matched across active courses"
          icon={GraduationCap}
          tint="blue"
          onClick={go ? () => go('Students') : undefined}
        />
        <StatCard
          label="Active demos & leads"
          value={summaryStats.demosAndLeads}
          delta="Prospective inquiries"
          icon={Video}
          tint="gold"
          onClick={go ? () => go('Demos') : undefined}
        />
        <StatCard
          label="Selected to share"
          value={selected.size}
          delta={selected.size ? 'Click to review message' : 'Pick courses below'}
          icon={MessageSquareText}
          tint="mint"
          onClick={selected.size ? () => setShareOpen(true) : undefined}
        />
      </div>

      {/* Filters & View Switcher */}
      <Card>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search course, topic, audience, or level…"
                className="h-9 w-full rounded-lg border border-line bg-pale/50 pl-9 pr-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>

            {/* Cards / List Toggle */}
            <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
              {[
                ['Cards', LayoutGrid],
                ['List', List],
              ].map(([mode, ModeIcon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    viewMode === mode ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  <ModeIcon size={12} /> {mode}
                </button>
              ))}
            </div>

            <Button
              size="sm"
              variant={selectedOnly ? 'primary' : 'secondary'}
              onClick={() => setSelectedOnly((v) => !v)}
            >
              <CheckSquare size={13} />
              Selected only{selected.size ? ` (${selected.size})` : ''}
            </Button>
            <Button size="sm" variant="secondary" onClick={toggleAllVisible}>
              {allVisibleSelected ? <Minus size={13} /> : <Check size={13} />}
              {allVisibleSelected ? 'Unselect shown' : 'Select all shown'}
            </Button>
            {selected.size > 0 && (
              <Button size="sm" variant="ghost" onClick={clearSelection}>
                <X size={13} /> Clear
              </Button>
            )}
            {catalog.hasCustomChanges && canCourses && onRestoreCourses && (
              <Button
                size="sm"
                variant="ghost"
                onClick={onRestoreCourses}
                title="Restore built-in academy course catalog"
              >
                <RotateCcw size={13} /> Restore Defaults
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['All', ...COURSE_LEVELS].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  levelFilter === lvl
                    ? 'border-brand-2 bg-mint text-brand'
                    : 'border-line bg-pale/50 text-muted hover:text-ink'
                }`}
              >
                {lvl === 'All' ? 'All levels' : lvl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
            <button
              type="button"
              onClick={() => setActiveProgram('all')}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                activeProgram === 'all'
                  ? 'border-brand bg-brand text-white'
                  : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
              }`}
            >
              All programs ({catalog.totalCount})
            </button>
            {catalog.categories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveProgram(category.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  String(activeProgram) === String(category.id)
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                }`}
              >
                {category.name} ({category.courses.length})
              </button>
            ))}
            <span className="ml-auto text-[11px] text-muted">{visibleCourses.length} courses shown</span>
          </div>
        </div>
      </Card>

      {/* Main Content + Detail Panel */}
      <div
        className={`grid items-start gap-4 overflow-clip ${
          activeCourse ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px]' : 'grid-cols-1'
        }`}
      >
        <div className="min-w-0 space-y-4">
          {filtered.length === 0 ? (
            <Card>
              <EmptyState
                icon={BookOpenText}
                title={selectedOnly ? 'No selected course matches your filters' : 'No course matches your search'}
                sub="Try clearing a filter or searching for Quran, Tajweed, Hadith, or Islamic Studies."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setActiveProgram('all');
                      setLevelFilter('All');
                      setSelectedOnly(false);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Card>
          ) : (
            filtered.map((category) => {
              const allSelected = category.courses.every((course) => selected.has(course.slug));
              const someSelected = category.courses.some((course) => selected.has(course.slug));
              const isCollapsed = collapsedPrograms.has(category.id);
              return (
                <Card key={category.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
                    <button
                      type="button"
                      onClick={() => toggleCollapsed(category.id)}
                      aria-expanded={!isCollapsed}
                      className="flex min-w-0 items-center gap-2 text-left"
                    >
                      <ChevronDown
                        size={15}
                        className={`shrink-0 text-muted transition-transform ${
                          isCollapsed ? '-rotate-90' : ''
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block font-display text-sm font-bold tracking-tight text-ink">
                          {category.name}
                        </span>
                        <span className="mt-0.5 block break-words text-xs text-muted">
                          {category.badge}
                        </span>
                      </span>
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status="Active">
                        {category.courses.length} course{category.courses.length === 1 ? '' : 's'}
                      </Badge>
                      <Button size="sm" variant="soft" onClick={() => toggleProgram(category)}>
                        {allSelected ? (
                          <CheckSquare size={13} />
                        ) : someSelected ? (
                          <Minus size={13} />
                        ) : (
                          <Square size={13} />
                        )}
                        {allSelected ? 'Unselect' : 'Select all'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          copyText(
                            category.courses
                              .map((course) => `${course.title} — ${course.tagline}`)
                              .join('\n'),
                            `program-${category.id}`,
                            `${category.name} courses copied`
                          )
                        }
                      >
                        {copiedKey === `program-${category.id}` ? (
                          <Check size={13} />
                        ) : (
                          <Copy size={13} />
                        )}
                        Copy list
                      </Button>
                    </div>
                  </div>

                  {!isCollapsed && viewMode === 'Cards' && (
                    <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                      {category.courses.map((course) => {
                        const isSelected = selected.has(course.slug);
                        const isActiveDetail = activeCourseSlug === course.slug;
                        const m = metricsMap.get(course.slug) || {
                          students: [],
                          demos: [],
                          leads: [],
                          teachers: [],
                        };
                        const planFee = feeForPlan(course.recommendedPlan);
                        return (
                          <div
                            key={course.slug}
                            onClick={() => {
                              setActiveCourseSlug(course.slug);
                              setConfirmRemoveSlug('');
                            }}
                            className={`flex cursor-pointer flex-col justify-between gap-3 rounded-xl border p-3.5 transition ${
                              isActiveDetail
                                ? 'border-brand bg-mint/45 shadow-xs'
                                : isSelected
                                  ? 'border-brand/40 bg-mint/25'
                                  : 'border-line bg-pale/35 hover:border-brand/30 hover:bg-white'
                            }`}
                          >
                            <div>
                              <div className="flex items-start gap-2.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCourse(course.slug);
                                  }}
                                  aria-pressed={isSelected}
                                  aria-label={`${isSelected ? 'Unselect' : 'Select'} ${course.title}`}
                                  className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition ${
                                    isSelected
                                      ? 'border-brand bg-brand text-white'
                                      : 'border-line bg-white text-transparent hover:border-brand/40'
                                  }`}
                                >
                                  <Check size={13} />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <b className="font-display text-[13px] font-bold text-ink">
                                      {course.title}
                                    </b>
                                    {course.level && (
                                      <Badge
                                        status={levelBadgeTone(course.level)}
                                        className="px-1.5 py-0 text-[10px]"
                                      >
                                        {course.level}
                                      </Badge>
                                    )}
                                  </div>
                                  {course.tagline && (
                                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted">
                                      {course.tagline}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span className="rounded-md border border-line bg-white px-2 py-0.5 font-medium text-ink">
                                  {course.audience || 'All Ages'}
                                </span>
                                {course.recommendedPlan && (
                                  <span className="rounded-md border border-line bg-white px-2 py-0.5 font-medium text-brand-2">
                                    {course.recommendedPlan}
                                    {planFee ? ` · PKR ${planFee}` : ''}
                                  </span>
                                )}
                                <span className="rounded-md bg-mint/70 px-2 py-0.5 font-semibold text-brand">
                                  {m.students.length} student{m.students.length === 1 ? '' : 's'}
                                </span>
                                {m.demos.length + m.leads.length > 0 && (
                                  <span className="rounded-md bg-[#fbf7ec] px-2 py-0.5 font-semibold text-gold">
                                    {m.demos.length + m.leads.length} active inq.
                                  </span>
                                )}
                              </div>
                            </div>

                            <div
                              className="flex items-center justify-between gap-1.5 border-t border-line/80 pt-2.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCourseSlug(course.slug);
                                  setConfirmRemoveSlug('');
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand hover:underline"
                              >
                                View details <ExternalLink size={11} />
                              </button>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(
                                      `${course.title} — ${course.tagline}${
                                        course.short ? `\n${course.short}` : ''
                                      }`,
                                      course.slug,
                                      `${course.title} copied`
                                    )
                                  }
                                  className="grid size-7 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                  title={`Copy ${course.title}`}
                                >
                                  {copiedKey === course.slug ? (
                                    <Check size={13} className="text-brand" />
                                  ) : (
                                    <Copy size={13} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openShareForCourse(course)}
                                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-white px-2 text-[11px] font-semibold text-ink transition hover:border-brand/30 hover:bg-mint/40 hover:text-brand"
                                >
                                  <MessageSquareText size={12} /> Share
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!isCollapsed && viewMode === 'List' && (
                    <div className="divide-y divide-line">
                      {category.courses.map((course) => {
                        const isSelected = selected.has(course.slug);
                        const isExpanded = expanded.has(course.slug);
                        const isActiveDetail = activeCourseSlug === course.slug;
                        const m = metricsMap.get(course.slug) || {
                          students: [],
                          demos: [],
                          leads: [],
                          teachers: [],
                        };
                        return (
                          <div
                            key={course.slug}
                            className={`px-4 py-3 transition ${
                              isActiveDetail
                                ? 'bg-mint/45'
                                : isSelected
                                  ? 'bg-mint/25'
                                  : 'hover:bg-pale/40'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <button
                                type="button"
                                onClick={() => toggleCourse(course.slug)}
                                aria-pressed={isSelected}
                                aria-label={`${isSelected ? 'Unselect' : 'Select'} ${course.title}`}
                                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition ${
                                  isSelected
                                    ? 'border-brand bg-brand text-white'
                                    : 'border-line bg-white text-transparent hover:border-brand/40'
                                }`}
                              >
                                <Check size={13} />
                              </button>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveCourseSlug(course.slug);
                                    setConfirmRemoveSlug('');
                                  }}
                                  className="flex min-w-0 flex-wrap items-center gap-2 text-left"
                                >
                                  <b className="text-xs font-semibold text-ink hover:text-brand">
                                    {course.title}
                                  </b>
                                  {course.level && (
                                    <Badge
                                      status={levelBadgeTone(course.level)}
                                      className="px-1.5 py-0 text-[10px]"
                                    >
                                      {course.level}
                                    </Badge>
                                  )}
                                  <span className="text-[11px] text-muted">{course.tagline}</span>
                                </button>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-muted">
                                  <span>{m.students.length} enrolled</span>
                                  <span>·</span>
                                  <span>{m.demos.length} demos</span>
                                  {course.recommendedPlan && (
                                    <>
                                      <span>·</span>
                                      <span>{course.recommendedPlan}</span>
                                    </>
                                  )}
                                </div>
                                {isExpanded && (
                                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                                    {course.short}
                                  </p>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => toggleExpanded(course.slug)}
                                  aria-expanded={isExpanded}
                                  aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${course.title}`}
                                  className="grid size-8 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                >
                                  <ChevronDown
                                    size={14}
                                    className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(
                                      `${course.title} — ${course.tagline}${
                                        course.short ? `\n${course.short}` : ''
                                      }`,
                                      course.slug,
                                      `${course.title} copied`
                                    )
                                  }
                                  className="grid size-8 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                  aria-label={`Copy ${course.title}`}
                                  title={`Copy ${course.title}`}
                                >
                                  {copiedKey === course.slug ? (
                                    <Check size={14} className="text-brand" />
                                  ) : (
                                    <Copy size={14} />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>

        {/* Course Detail Panel (Desktop Sticky + Mobile Slide-Over) */}
        {activeCourse && (
          <>
            <aside className="sticky top-20 hidden h-[calc(100dvh-156px)] min-h-[340px] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.05)] xl:flex">
              {renderDetailBody(activeCourse)}
            </aside>

            <SlideOverDrawer
              open
              onClose={() => {
                setActiveCourseSlug('');
                setConfirmRemoveSlug('');
              }}
              breakpointClass="xl:hidden"
              lockOnlyBelowXl
              widthClass="max-w-[400px]"
            >
              {renderDetailBody(activeCourse)}
            </SlideOverDrawer>
          </>
        )}
      </div>

      {/* Floating Selection Bar */}
      {selected.size > 0 && (
        <div className="fixed bottom-[4.5rem] left-1/2 z-[70] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg lg:bottom-5">
          <Badge status="Active">{selected.size} selected</Badge>
          <Button size="sm" variant="primary" onClick={() => setShareOpen(true)}>
            <MessageSquareText size={13} /> Review message
          </Button>
          <button
            type="button"
            onClick={clearSelection}
            className="grid size-7 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
            aria-label="Clear selection"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Add / Edit Course Modal */}
      {editorModal && (
        <CourseEditorModal
          initialCourse={editorModal.course}
          programOptions={programNames}
          onSave={(payload) => {
            const res = onSaveCourse?.(payload);
            if (res?.ok && res.course?.slug) {
              setActiveCourseSlug(res.course.slug);
            }
            return res;
          }}
          onClose={() => setEditorModal(null)}
        />
      )}

      {/* Share Message Modal */}
      {shareOpen && (
        <ModalShell
          eyebrow="COURSE SHARING"
          title="Share Course Details"
          sub={`${selected.size} course${selected.size === 1 ? '' : 's'} selected`}
          onClose={() => setShareOpen(false)}
          maxWidth="max-w-[640px]"
          footer={
            <>
              <Button variant="secondary" onClick={() => setShareOpen(false)}>
                Close
              </Button>
              <Button variant="secondary" onClick={openWhatsApp} disabled={!shareText}>
                <ExternalLink size={14} />{' '}
                {matchedRecipient?.phone ? `WhatsApp ${matchedRecipient.name}` : 'Open WhatsApp'}
              </Button>
              <Button
                variant="primary"
                onClick={() => copyText(shareText, 'share', 'Course message copied')}
                disabled={!shareText}
              >
                {copiedKey === 'share' ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey === 'share' ? 'Copied!' : 'Copy Message'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">
                Message Style
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(MESSAGE_STYLES).map(([key, tpl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setTemplate(key);
                      setMessageDraft('');
                    }}
                    title={tpl.hint}
                    className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition ${
                      template === key
                        ? 'border-brand bg-mint text-brand'
                        : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-ink">
                Parent / Student Name (Optional)
                <input
                  list="course-share-recipients"
                  value={recipientName}
                  onChange={(e) => {
                    setRecipientName(e.target.value);
                    setMessageDraft('');
                  }}
                  placeholder="Pick a demo, lead, or student…"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
                <datalist id="course-share-recipients">
                  {recipientOptions.map((r) => (
                    <option key={r.name} value={r.name}>
                      {r.kind}
                    </option>
                  ))}
                </datalist>
              </label>

              <label className="block text-xs font-semibold text-ink">
                Custom Opening Line (Optional)
                <input
                  value={greeting}
                  onChange={(e) => {
                    setGreeting(e.target.value);
                    setMessageDraft('');
                  }}
                  placeholder="Assalamu Alaikum! Here are the courses…"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>
            </div>

            <div className="space-y-2">
              {[
                ...(template === 'detailed'
                  ? [
                      [
                        includeHighlights,
                        setIncludeHighlights,
                        'Include curriculum highlights',
                        'Adds key learning bullet points under each course.',
                      ],
                    ]
                  : []),
                [
                  includeFeePlans,
                  setIncludeFeePlans,
                  'Include monthly fee plans',
                  'Adds the standard 2–5 days per week fee list.',
                ],
                [
                  includeBankDetails,
                  setIncludeBankDetails,
                  'Include HBL bank details',
                  'Adds bank title, account number, and IBAN (plain text only).',
                ],
              ].map(([checked, setter, title, desc]) => (
                <button
                  key={title}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => {
                    setter((v) => !v);
                    setMessageDraft('');
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-pale/40 px-3 py-2 text-left transition hover:border-brand/30 hover:bg-pale"
                >
                  <span>
                    <b className="block text-xs font-semibold text-ink">{title}</b>
                    <span className="text-[11px] text-muted">{desc}</span>
                  </span>
                  <span
                    className={`relative h-4 w-7 shrink-0 rounded-full transition ${
                      checked ? 'bg-brand' : 'bg-line'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-3 rounded-full bg-white shadow-xs transition-all ${
                        checked ? 'left-3.5' : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>

            <label className="block text-xs font-semibold text-ink">
              <span className="flex items-center justify-between">
                <span>Message Preview (editable)</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-medium text-muted">
                    {shareText.length} characters
                  </span>
                  {messageDraft && (
                    <button
                      type="button"
                      onClick={() => setMessageDraft('')}
                      className="text-[11px] font-semibold text-brand-2 hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </span>
              </span>
              <textarea
                rows={10}
                value={shareText}
                onChange={(e) => setMessageDraft(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-line bg-pale/50 p-3 font-sans text-xs leading-relaxed text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>

            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <Sparkles size={13} className="text-brand-2" /> Plain text only — no links are added to
              the message.
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
