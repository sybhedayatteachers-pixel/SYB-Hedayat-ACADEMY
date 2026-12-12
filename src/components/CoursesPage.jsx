import React, { useMemo, useState } from 'react';
import {
  BookOpenText,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  ExternalLink,
  MessageSquareText,
  Minus,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { ACADEMY_FEE_PLANS } from '../lib/constants.js';
import {
  SYB_COURSE_CATEGORIES,
  SYB_COURSE_COUNT,
  buildCourseShareText,
  buildCoursesText,
} from '../lib/courses.js';
import { Badge, Button, Card, EmptyState, ModalShell, PageHeader } from './ui.jsx';

const TEMPLATES = {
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

export function CoursesPage({ onNotify }) {
  const [query, setQuery] = useState('');
  const [activeProgram, setActiveProgram] = useState('all');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const [collapsedPrograms, setCollapsedPrograms] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [shareOpen, setShareOpen] = useState(false);
  const [template, setTemplate] = useState('detailed');
  const [includeFeePlans, setIncludeFeePlans] = useState(false);
  const [greeting, setGreeting] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SYB_COURSE_CATEGORIES.filter(
      (category) => activeProgram === 'all' || category.id === activeProgram
    )
      .map((category) => {
        const categoryMatch =
          Boolean(q) &&
          (category.name.toLowerCase().includes(q) || category.badge.toLowerCase().includes(q));
        let courses = category.courses;
        if (selectedOnly) courses = courses.filter((course) => selected.has(course.slug));
        if (q && !categoryMatch) {
          courses = courses.filter(
            (course) =>
              course.title.toLowerCase().includes(q) ||
              course.tagline.toLowerCase().includes(q) ||
              (course.short || '').toLowerCase().includes(q)
          );
        }
        return courses.length ? { ...category, courses } : null;
      })
      .filter(Boolean);
  }, [query, activeProgram, selectedOnly, selected]);

  const visibleCourses = useMemo(
    () => filtered.flatMap((category) => category.courses),
    [filtered]
  );
  const allVisibleSelected =
    visibleCourses.length > 0 && visibleCourses.every((course) => selected.has(course.slug));

  const selectedCourses = useMemo(() => {
    const list = [];
    for (const category of SYB_COURSE_CATEGORIES) {
      for (const course of category.courses) {
        if (selected.has(course.slug)) list.push({ ...course, program: category.name });
      }
    }
    return list;
  }, [selected]);

  const generatedMessage = useMemo(() => {
    const tpl = TEMPLATES[template];
    const core = buildCourseShareText({
      courses: selectedCourses,
      includeDetails: tpl.includeDetails,
      includeProgram: tpl.includeProgram,
      includeTagline: tpl.includeTagline,
      greeting: greeting.trim(),
    });
    if (!core || !includeFeePlans) return core;
    const feeBlock = [
      'Monthly Fee Plans:',
      ...ACADEMY_FEE_PLANS.map((plan) => `- ${plan.label}: ${plan.formatted}`),
    ].join('\n');
    return `${core}\n\n${feeBlock}`;
  }, [selectedCourses, template, includeFeePlans, greeting]);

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
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener');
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

  const visibleCount = visibleCourses.length;

  return (
    <div className="space-y-5 pb-16 lg:pb-10">
      <PageHeader
        eyebrow="ACADEMY OFFERINGS"
        title="Courses"
        sub={`All ${SYB_COURSE_COUNT} courses offered by SYB Hedayat, grouped by program. Select courses to build a ready-to-send WhatsApp message.`}
        action={
          <>
            <Button
              variant="secondary"
              onClick={() => copyText(buildCoursesText(), 'all', 'Full course list copied')}
            >
              {copiedKey === 'all' ? <Check size={14} /> : <Copy size={14} />}
              {copiedKey === 'all' ? 'Copied!' : 'Copy Full List'}
            </Button>
            <Button variant="primary" disabled={selected.size === 0} onClick={() => setShareOpen(true)}>
              <MessageSquareText size={14} />
              Share Message{selected.size ? ` (${selected.size})` : ''}
            </Button>
          </>
        }
      />

      <Card>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a course, program, or topic…"
                className="h-9 w-full rounded-lg border border-line bg-pale/50 pl-9 pr-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>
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
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveProgram('all')}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                activeProgram === 'all'
                  ? 'border-brand bg-brand text-white'
                  : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
              }`}
            >
              All programs
            </button>
            {SYB_COURSE_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setActiveProgram(category.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  activeProgram === category.id
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                }`}
              >
                {category.name}
              </button>
            ))}
            <span className="ml-auto text-[11px] text-muted">{visibleCount} courses shown</span>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpenText}
            title={selectedOnly ? 'No selected course matches your filters' : 'No course matches your search'}
            sub="Try a different word, such as Quran, Tajweed, Hadith, or Islamic Studies."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setActiveProgram('all');
                  setSelectedOnly(false);
                }}
              >
                Clear filters
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filtered.map((category) => {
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
                      <span className="mt-0.5 block truncate text-xs text-muted">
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

                {!isCollapsed && (
                  <div className="divide-y divide-line">
                    {category.courses.map((course) => {
                      const isSelected = selected.has(course.slug);
                      const isExpanded = expanded.has(course.slug);
                      return (
                        <div
                          key={course.slug}
                          className={`px-4 py-3 transition ${
                            isSelected ? 'bg-mint/30' : 'hover:bg-pale/40'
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
                                onClick={() => toggleExpanded(course.slug)}
                                aria-expanded={isExpanded}
                                className="flex min-w-0 flex-wrap items-center gap-2 text-left"
                              >
                                <b className="text-xs font-semibold text-ink hover:text-brand">
                                  {course.title}
                                </b>
                                <span className="text-[11px] text-muted">{course.tagline}</span>
                              </button>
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
          })}
        </div>
      )}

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
                <ExternalLink size={14} /> Open WhatsApp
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
                {Object.entries(TEMPLATES).map(([key, tpl]) => (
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

            <label className="block text-xs font-semibold text-ink">
              Opening Line (Optional)
              <input
                value={greeting}
                onChange={(e) => {
                  setGreeting(e.target.value);
                  setMessageDraft('');
                }}
                placeholder="Assalamu Alaikum! Here are the courses offered at SYB Hedayat Academy:"
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>

            <button
              type="button"
              role="switch"
              aria-checked={includeFeePlans}
              onClick={() => {
                setIncludeFeePlans((v) => !v);
                setMessageDraft('');
              }}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-pale/40 px-3 py-2.5 text-left transition hover:border-brand/30 hover:bg-pale"
            >
              <span>
                <b className="block text-xs font-semibold text-ink">Include monthly fee plans</b>
                <span className="text-[11px] text-muted">
                  Adds the standard 2–5 days per week fee list.
                </span>
              </span>
              <span
                className={`relative h-4 w-7 shrink-0 rounded-full transition ${
                  includeFeePlans ? 'bg-brand' : 'bg-line'
                }`}
              >
                <span
                  className={`absolute top-0.5 size-3 rounded-full bg-white shadow-xs transition-all ${
                    includeFeePlans ? 'left-3.5' : 'left-0.5'
                  }`}
                />
              </span>
            </button>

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
                rows={12}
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
