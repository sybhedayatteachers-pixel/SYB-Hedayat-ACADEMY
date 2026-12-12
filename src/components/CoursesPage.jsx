import React, { useMemo, useState } from 'react';
import {
  BookOpenText,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  MessageSquareText,
  Minus,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  SYB_COURSE_CATEGORIES,
  SYB_COURSE_COUNT,
  buildCourseShareText,
  buildCoursesText,
} from '../lib/courses.js';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from './ui.jsx';

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-brand/30 hover:bg-pale"
    >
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
      {label}
    </button>
  );
}

export function CoursesPage({ onNotify }) {
  const [query, setQuery] = useState('');
  const [activeProgram, setActiveProgram] = useState('all');
  const [expanded, setExpanded] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Set());
  const [includeDetails, setIncludeDetails] = useState(true);
  const [includeProgram, setIncludeProgram] = useState(true);
  const [greeting, setGreeting] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SYB_COURSE_CATEGORIES.filter(
      (category) => activeProgram === 'all' || category.id === activeProgram
    )
      .map((category) => {
        if (!q) return category;
        const categoryMatch =
          category.name.toLowerCase().includes(q) || category.badge.toLowerCase().includes(q);
        const courses = categoryMatch
          ? category.courses
          : category.courses.filter(
              (course) =>
                course.title.toLowerCase().includes(q) ||
                course.tagline.toLowerCase().includes(q) ||
                (course.short || '').toLowerCase().includes(q)
            );
        return courses.length ? { ...category, courses } : null;
      })
      .filter(Boolean);
  }, [query, activeProgram]);

  const selectedCourses = useMemo(() => {
    const list = [];
    for (const category of SYB_COURSE_CATEGORIES) {
      for (const course of category.courses) {
        if (selected.has(course.slug)) list.push({ ...course, program: category.name });
      }
    }
    return list;
  }, [selected]);

  const generatedMessage = useMemo(
    () =>
      buildCourseShareText({
        courses: selectedCourses,
        includeDetails,
        includeProgram,
        greeting: greeting.trim(),
      }),
    [selectedCourses, includeDetails, includeProgram, greeting]
  );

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

  const toggleExpanded = (slug) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const clearSelection = () => {
    setSelected(new Set());
    setMessageDraft('');
  };

  const visibleCount = filtered.reduce((total, category) => total + category.courses.length, 0);

  return (
    <div className="space-y-5 pb-16 lg:pb-10">
      <PageHeader
        eyebrow="ACADEMY OFFERINGS"
        title="Courses"
        sub={`All ${SYB_COURSE_COUNT} courses offered by SYB Hedayat, grouped by program. Select courses to build a ready-to-send WhatsApp message.`}
        action={
          <Button
            variant="secondary"
            onClick={() => copyText(buildCoursesText(), 'all', 'Full course list copied')}
          >
            {copiedKey === 'all' ? <Check size={14} /> : <Copy size={14} />}
            {copiedKey === 'all' ? 'Copied!' : 'Copy Full List'}
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Share Courses on WhatsApp"
          sub="Pick courses below, then copy the ready message."
          action={
            selected.size > 0 ? (
              <>
                <Badge status="Active">{selected.size} selected</Badge>
                <Button size="sm" variant="ghost" onClick={clearSelection}>
                  <X size={13} /> Clear
                </Button>
              </>
            ) : null
          }
        />
        <div className="space-y-3 p-4">
          {selected.size === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-line bg-pale/40 px-3 py-4 text-xs text-muted">
              <MessageSquareText size={15} className="shrink-0 text-brand-2" />
              Tick any course below to build a shareable message with its details.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Toggle
                  checked={includeDetails}
                  onChange={(v) => {
                    setIncludeDetails(v);
                    setMessageDraft('');
                  }}
                  label="Include details"
                />
                <Toggle
                  checked={includeProgram}
                  onChange={(v) => {
                    setIncludeProgram(v);
                    setMessageDraft('');
                  }}
                  label="Group by program"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedCourses.map((course) => (
                  <span
                    key={course.slug}
                    className="inline-flex items-center gap-1 rounded-full border border-brand/15 bg-mint px-2.5 py-1 text-[11px] font-semibold text-brand"
                  >
                    {course.title}
                    <button
                      type="button"
                      onClick={() => toggleCourse(course.slug)}
                      className="grid size-4 place-items-center rounded-full text-brand/70 transition hover:bg-white hover:text-brand"
                      aria-label={`Remove ${course.title}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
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

              <label className="block text-xs font-semibold text-ink">
                <span className="flex items-center justify-between">
                  <span>Message Preview (editable)</span>
                  {messageDraft && (
                    <button
                      type="button"
                      onClick={() => setMessageDraft('')}
                      className="text-[11px] font-semibold text-brand-2 hover:underline"
                    >
                      Reset to generated
                    </button>
                  )}
                </span>
                <textarea
                  rows={7}
                  value={shareText}
                  onChange={(e) => setMessageDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-line bg-pale/50 p-3 font-sans text-xs leading-relaxed text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                  <Sparkles size={13} className="text-brand-2" /> Plain text, no links.
                </span>
                <Button
                  variant="primary"
                  onClick={() => copyText(shareText, 'share', 'Course message copied')}
                >
                  {copiedKey === 'share' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === 'share' ? 'Copied!' : 'Copy Message'}
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card>
        <div className="space-y-3 p-4">
          <label className="relative block">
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
            title="No course matches your search"
            sub="Try a different word, such as Quran, Tajweed, Hadith, or Islamic Studies."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setActiveProgram('all');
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
            return (
              <Card key={category.id}>
                <CardHeader
                  title={category.name}
                  sub={category.badge}
                  action={
                    <>
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => toggleProgram(category)}
                      >
                        {allSelected ? (
                          <CheckSquare size={13} />
                        ) : someSelected ? (
                          <Minus size={13} />
                        ) : (
                          <Square size={13} />
                        )}
                        {allSelected ? 'Unselect program' : 'Select program'}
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
                    </>
                  }
                />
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
                            <div className="flex flex-wrap items-center gap-2">
                              <b className="text-xs font-semibold text-ink">{course.title}</b>
                              <span className="text-[11px] text-muted">{course.tagline}</span>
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
              </Card>
            );
          })}
        </div>
      )}
      {selected.size > 0 && (
        <div className="fixed bottom-[4.5rem] left-1/2 z-[70] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg lg:bottom-5">
          <Badge status="Active">{selected.size} selected</Badge>
          <Button
            size="sm"
            variant="primary"
            onClick={() => copyText(shareText, 'share-float', 'Course message copied')}
          >
            {copiedKey === 'share-float' ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === 'share-float' ? 'Copied!' : 'Copy Message'}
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
    </div>
  );
}
