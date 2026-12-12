import React, { useMemo, useState } from 'react';
import { BookOpenText, Check, Copy, Search, Sparkles } from 'lucide-react';
import { SYB_COURSE_CATEGORIES, SYB_COURSE_COUNT, buildCoursesText } from '../lib/courses.js';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from './ui.jsx';

export function CoursesPage({ onNotify }) {
  const [query, setQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SYB_COURSE_CATEGORIES;
    return SYB_COURSE_CATEGORIES.map((category) => {
      const categoryMatch =
        category.name.toLowerCase().includes(q) || category.badge.toLowerCase().includes(q);
      const courses = categoryMatch
        ? category.courses
        : category.courses.filter(
            (course) =>
              course.title.toLowerCase().includes(q) || course.tagline.toLowerCase().includes(q)
          );
      return courses.length ? { ...category, courses } : null;
    }).filter(Boolean);
  }, [query]);

  const copyText = async (text, key, toastLabel) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.(toastLabel);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      onNotify?.('Could not copy automatically — please select and copy the text manually.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ACADEMY OFFERINGS"
        title="Courses"
        sub={`All ${SYB_COURSE_COUNT} courses currently offered by SYB Hedayat, grouped by program. Copy any course or the full list to share with a student.`}
        action={
          <Button
            variant="primary"
            onClick={() => copyText(buildCoursesText(), 'all', 'Full course list copied')}
          >
            {copiedKey === 'all' ? <Check size={14} /> : <Copy size={14} />}
            {copiedKey === 'all' ? 'Copied!' : 'Copy Full List'}
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-2 p-4">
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
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <Sparkles size={13} className="text-brand-2" />
            {filtered.reduce((total, category) => total + category.courses.length, 0)} of{' '}
            {SYB_COURSE_COUNT} courses shown
          </span>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpenText}
            title="No course matches your search"
            sub="Try a different word, such as Quran, Tajweed, Hadith, or Islamic Studies."
            action={
              <Button variant="secondary" onClick={() => setQuery('')}>
                Clear search
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filtered.map((category) => (
            <Card key={category.id} className="flex flex-col">
              <CardHeader
                title={category.name}
                sub={category.badge}
                action={<Badge status="Active">{category.courses.length} courses</Badge>}
              />
              <div className="flex flex-1 flex-col gap-2 p-4">
                {category.courses.map((course) => (
                  <div
                    key={course.slug}
                    className="flex items-start justify-between gap-3 rounded-xl border border-line bg-pale/40 px-3 py-2.5 transition hover:border-brand/30 hover:bg-white"
                  >
                    <div className="min-w-0">
                      <b className="block text-xs font-semibold text-ink">{course.title}</b>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                        {course.tagline}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `${course.title} — ${course.tagline}`,
                          course.slug,
                          `${course.title} copied`
                        )
                      }
                      className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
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
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
