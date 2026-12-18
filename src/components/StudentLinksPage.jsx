import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gamepad2,
  LayoutGrid,
  Link2,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { normalize } from '../lib/constants.js';
import {
  STUDENT_LINK_CATEGORIES,
  buildStudentLinkShareText,
  getEffectiveStudentLinks,
} from '../lib/studentLinks.js';
import { usePermissions } from '../lib/permissions.js';
import { Badge, Button, Card, CardHeader, CopyChip, EmptyState, FormSection, PageHeader, StatCard } from './ui.jsx';

const EMPTY_FORM = { title: '', url: '', category: 'Games', notes: '' };

export function StudentLinksPage({ data, onNotify, askPrompt, onUpsertLink, onDeleteLink }) {
  const { canEdit, can } = usePermissions();
  const canManageLinks = Boolean(canEdit && can('attendance'));

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const links = useMemo(() => getEffectiveStudentLinks(data), [data]);
  const categories = useMemo(() => {
    const counts = new Map();
    for (const link of links) counts.set(link.category, (counts.get(link.category) || 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [links]);
  const gamesCount = links.filter((link) => normalize(link.category) === normalize('Games')).length;
  const hasSavedList = Array.isArray(data?.studentLinks);

  const visibleLinks = useMemo(() => {
    const q = normalize(query);
    return links.filter((link) => {
      if (categoryFilter !== 'All' && link.category !== categoryFilter) return false;
      if (!q) return true;
      return [link.title, link.url, link.category, link.notes]
        .filter(Boolean)
        .some((value) => normalize(value).includes(q));
    });
  }, [links, query, categoryFilter]);

  const hasLinkFilters = Boolean(query.trim() || categoryFilter !== 'All');
  const clearLinkFilters = () => {
    setQuery('');
    setCategoryFilter('All');
  };

  const copyText = async (text, key, toastLabel) => {
    const value = String(text || '').trim();
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedKey(key);
      onNotify?.(toastLabel);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      onNotify?.('Could not copy automatically — please copy the link shown on the card.');
    }
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId('');
    setFormError('');
  };

  const startEdit = (link) => {
    setEditingId(link.id);
    setForm({
      title: link.title || '',
      url: link.url || '',
      category: link.category || 'Games',
      notes: link.notes || '',
    });
    setFormError('');
    setConfirmDeleteId('');
  };

  const submitForm = (e) => {
    e.preventDefault();
    if (!canManageLinks) {
      onNotify?.('Only team members with Attendance & Timetable access can add or edit links.');
      return;
    }
    const res = onUpsertLink?.({ ...form, _existingId: editingId || undefined });
    if (res?.ok) {
      resetForm();
    } else if (res?.error) {
      setFormError(res.error);
    }
  };

  const openWhatsApp = (link) => {
    const text = buildStudentLinkShareText(link);
    if (!text) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FOR STUDENTS · GAMES & PRACTICE LINKS"
        title="Student Links"
        sub="Save the game and practice links you send to students, then copy the link or open WhatsApp with the message ready to paste."
        primaryAction={
          askPrompt ? (
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  'Show me our saved student game and practice links, and prepare the right link to send to a student who needs practice.'
                )
              }
            >
              <Sparkles size={14} /> Ask SYB Agent
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Saved links" value={links.length} delta={hasSavedList ? 'Your saved list — shared on every device' : 'Starter links until you save your own list'} icon={Link2} tint="mint" />
        <StatCard label="Game links" value={gamesCount} delta="Links under the Games group" icon={Gamepad2} tint="gold" />
        <StatCard label="Groups" value={categories.length} delta="Practice, quiz, reading and more" icon={LayoutGrid} tint="blue" />
      </div>

      {canManageLinks ? (
        <Card>
          <CardHeader
            title={editingId ? 'Edit this link' : 'Add a new link'}
            sub="Paste any game or practice link — Wordwall or anywhere else. Students get it exactly as saved here."
            action={
              editingId ? (
                <Button size="sm" variant="ghost" onClick={resetForm}>
                  <X size={13} /> Cancel edit
                </Button>
              ) : null
            }
          />
          <form onSubmit={submitForm} className="space-y-3.5 p-4 sm:p-5">
            <FormSection
              title="Link details"
              desc="Title, group and the game link students will receive."
              tone="brand"
              icon={Link2}
            >
              <label className="block text-xs font-semibold text-ink">
                Title students will recognize
                <input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Arabic Letters Game"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>
              <label className="block text-xs font-semibold text-ink">
                Group
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                >
                  {STUDENT_LINK_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                  {!STUDENT_LINK_CATEGORIES.includes(form.category) && form.category && (
                    <option value={form.category}>{form.category}</option>
                  )}
                </select>
              </label>

              <label className="block text-xs font-semibold text-ink sm:col-span-2">
                Link
                <input
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://wordwall.net/resource/…"
                  inputMode="url"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 font-mono text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
                <span className="mt-1 block text-[11px] font-normal leading-snug text-muted">
                  Paste the full game link. If you forget https:// it is added for you.
                </span>
              </label>
            </FormSection>

            <FormSection title="Notes" desc="Optional reminder for the team." tone="slate" icon={Pencil}>
              <label className="block text-xs font-semibold text-ink sm:col-span-2">
                Notes (optional)
                <input
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. For Noorani Qaida students, homework practice"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>
            </FormSection>

            {formError && (
              <p role="alert" className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-xs leading-relaxed text-danger">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="submit" variant="primary">
                {editingId ? <Check size={14} /> : <Plus size={14} />}
                {editingId ? 'Save changes' : 'Add link'}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <p className="rounded-2xl border border-line bg-white px-4 py-3.5 text-xs leading-relaxed text-muted">
          You can copy and share every link below. Only team members with <b className="text-ink">Attendance &amp; Timetable</b> access can add, edit, or remove links — ask an Admin if a link needs changing.
        </p>
      )}

      <div className="space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="order-last relative block w-full min-w-0 text-xs font-semibold text-ink sm:ml-auto sm:w-64">
            <span className="sr-only">Search saved links</span>
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title or link…"
              className="h-9 w-full rounded-lg border border-line bg-white pl-9 pr-8 text-xs text-ink outline-0 focus:border-brand-2 focus:ring-2 focus:ring-mint"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-pale hover:text-ink"
              >
                <X size={13} />
              </button>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Filter by group">
            {['All', ...categories.map(([name]) => name)].map((name) => {
              const active = categoryFilter === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(name)}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-left text-xs font-semibold transition ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                  }`}
                >
                  {name}
                  <span className={active ? 'text-mint' : 'text-muted'}>
                    {name === 'All' ? links.length : categories.find(([n]) => n === name)?.[1] || 0}
                  </span>
                </button>
              );
            })}
          </div>
          {hasLinkFilters && (
            <Button size="sm" variant="secondary" onClick={clearLinkFilters}>
              <X size={13} /> Clear filters
            </Button>
          )}
        </div>

        {links.length === 0 ? (
          <Card>
            <EmptyState
              icon={Link2}
              title="No links saved yet"
              sub="Add your first game or practice link above, then copy it here whenever a student needs it."
            />
          </Card>
        ) : visibleLinks.length === 0 ? (
          <Card>
            <EmptyState
              icon={Search}
              title="No links match"
              sub="Nothing saved matches this search or group. Try a different title, or clear the search."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setCategoryFilter('All');
                  }}
                >
                  <X size={13} /> Clear search
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {visibleLinks.map((link) => {
              const shareText = buildStudentLinkShareText(link);
              const confirmingDelete = confirmDeleteId === link.id;
              return (
                <Card key={link.id} className="flex flex-col">
                  <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint text-brand">
                          <Gamepad2 size={18} />
                        </span>
                        <div className="min-w-0">
                          <b className="block break-words font-display text-sm font-bold text-ink">{link.title}</b>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge status="Active">{link.category}</Badge>
                            {link.isDefault && <Badge status="">Starter link</Badge>}
                          </span>
                        </div>
                      </div>
                      {canManageLinks && !confirmingDelete && (
                        <span className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(link)}
                            aria-label={`Edit ${link.title}`}
                            title="Edit link"
                            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-brand"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(link.id)}
                            aria-label={`Remove ${link.title}`}
                            title="Remove link"
                            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-line bg-pale/60 px-3 py-2.5 text-xs text-ink">
                      <CopyChip value={link.url} className="w-full" />
                    </div>

                    {link.notes && (
                      <p className="break-words text-xs leading-relaxed text-muted">{link.notes}</p>
                    )}

                    {confirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger/10 px-3 py-2.5">
                        <span className="min-w-0 flex-1 break-words text-xs font-semibold text-danger">
                          Remove “{link.title}”? Students will no longer see it here.
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              onDeleteLink?.(link.id);
                              setConfirmDeleteId('');
                            }}
                          >
                            <Trash2 size={12} /> Remove
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => setConfirmDeleteId('')}>
                            Cancel
                          </Button>
                        </span>
                      </div>
                    ) : (
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant={copiedKey === `link-${link.id}` ? 'soft' : 'primary'}
                          onClick={() => copyText(link.url, `link-${link.id}`, `"${link.title}" link copied — ready to send`)}
                        >
                          {copiedKey === `link-${link.id}` ? <Check size={13} /> : <Copy size={13} />}
                          {copiedKey === `link-${link.id}` ? 'Copied' : 'Copy link'}
                        </Button>
                        <Button
                          size="sm"
                          variant={copiedKey === `msg-${link.id}` ? 'soft' : 'secondary'}
                          onClick={() => copyText(shareText, `msg-${link.id}`, `"${link.title}" message copied — ready to paste`)}
                        >
                          {copiedKey === `msg-${link.id}` ? <Check size={13} /> : <Copy size={13} />}
                          {copiedKey === `msg-${link.id}` ? 'Copied' : 'Copy message'}
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openWhatsApp(link)}>
                          <MessageCircle size={13} /> WhatsApp
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => window.open(link.url, '_blank', 'noopener')}>
                          <ExternalLink size={13} /> Open
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        <p className="break-words text-[11px] leading-relaxed text-muted">
          Links saved here are shared with the whole academy team on every device. Send the link to a student on WhatsApp, or copy it into any chat.
        </p>
      </div>
    </div>
  );
}
