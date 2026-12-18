import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { FEE_PLAN_COUNTRIES, whatsappHref } from '../lib/constants.js';
import {
  LEAD_MESSAGE_SECTIONS,
  LEAD_MESSAGE_DEFAULT_INCLUDE,
  LEAD_MESSAGE_LANGUAGES,
  buildLeadMessageText,
  getNewLeads,
  leadSectionText,
  resolveLeadFeePlans,
} from '../lib/leadMessages.js';
import { Badge, Button, Card, CardHeader, CopyChip, PageHeader } from './ui.jsx';

const SECTION_ICONS = {
  greeting: MessageCircle,
  courses: BookOpen,
  demo: CalendarDays,
  payment: CreditCard,
};

const PRESETS = [
  {
    id: 'full',
    label: 'Full message with fees',
    include: { greeting: true, courses: true, demo: true, payment: true },
  },
  {
    id: 'intro',
    label: 'Intro without fees',
    include: { greeting: true, courses: true, demo: true, payment: false },
  },
  {
    id: 'greeting-courses',
    label: 'Greeting + courses only',
    include: { greeting: true, courses: true, demo: false, payment: false },
  },
  {
    id: 'fees',
    label: 'Fees only',
    include: { greeting: false, courses: false, demo: false, payment: true },
  },
];

function renderWhatsAppText(text) {
  return String(text || '')
    .split('\n')
    .map((line, lineIndex) => {
      const parts = [];
      const boldPattern = /\*([^*]+)\*/g;
      let last = 0;
      let match;
      let key = 0;
      while ((match = boldPattern.exec(line)) !== null) {
        if (match.index > last) parts.push(line.slice(last, match.index));
        parts.push(<strong key={`b${key++}`}>{match[1]}</strong>);
        last = match.index + match[0].length;
      }
      if (last < line.length) parts.push(line.slice(last));
      return (
        <span key={lineIndex} className="block min-h-[1em]">
          {parts.length ? parts : ''}
        </span>
      );
    });
}

export function LeadMessagesPage({ data, onNotify, askPrompt, go }) {
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [nameOverride, setNameOverride] = useState(null);
  const [include, setInclude] = useState({ ...LEAD_MESSAGE_DEFAULT_INCLUDE });
  const [language, setLanguage] = useState('en');
  const [feeCountry, setFeeCountry] = useState('auto');
  const [messageDraft, setMessageDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [previewTab, setPreviewTab] = useState('preview');

  const newLeads = useMemo(() => getNewLeads(data), [data]);
  const allLeads = useMemo(() => {
    const leads = [...(data?.leads || [])];
    const order = (lead) => (!lead.status || lead.status === 'New' ? 0 : 1);
    return leads.sort(
      (a, b) =>
        order(a) - order(b) ||
        String(b.created || '').localeCompare(String(a.created || '')) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [data?.leads]);

  const selectedLead = useMemo(
    () => allLeads.find((lead) => lead.id === selectedLeadId) || null,
    [allLeads, selectedLeadId]
  );
  const leadPhone = String(selectedLead?.whatsapp || selectedLead?.contact || '').trim();
  const effectiveName = nameOverride !== null ? nameOverride : selectedLead?.name || '';
  const includedCount = LEAD_MESSAGE_SECTIONS.filter((s) => include[s.key]).length;
  const leadCountry = String(selectedLead?.country || '').trim();
  const effectiveCountry = feeCountry === 'auto' ? leadCountry : feeCountry;
  const feePlanSource = useMemo(
    () => resolveLeadFeePlans({ country: effectiveCountry }),
    [effectiveCountry]
  );

  const builtMessage = useMemo(
    () => buildLeadMessageText({ name: effectiveName, include, language, country: effectiveCountry }),
    [effectiveName, include, language, effectiveCountry]
  );

  useEffect(() => {
    setMessageDraft(builtMessage);
  }, [builtMessage]);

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
      onNotify?.('Could not copy automatically — please copy from the text box.');
    }
  };

  const toggleSection = (key) => {
    setInclude((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const useOnlySection = (key) => {
    setInclude({
      greeting: key === 'greeting',
      courses: key === 'courses',
      demo: key === 'demo',
      payment: key === 'payment',
    });
    onNotify?.(`${LEAD_MESSAGE_SECTIONS.find((s) => s.key === key)?.label} will be sent on its own`);
  };

  const openWhatsApp = () => {
    const text = messageDraft.trim();
    if (!text) return;
    const direct = leadPhone ? whatsappHref(leadPhone, text) : '';
    const url = direct || `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="NEW LEADS · WHATSAPP COPY-PASTE"
        title="Lead Messages"
        sub="For every new lead: pick the lead, tick the parts to include, then copy one ready message — or copy any single part on its own."
        primaryAction={
          askPrompt ? (
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  'Prepare the WhatsApp intro message for my new leads waiting for a first message, and tell me which leads still need one.'
                )
              }
            >
              <Sparkles size={14} /> Ask SYB Agent
            </Button>
          ) : null
        }
      />

      {/* Step 1: pick the lead */}
      <Card>
        <CardHeader
          title="1 · Pick the lead"
          sub="New leads waiting for a first message are listed here. Picking one fills in their name and WhatsApp number — or skip this and copy a general message."
          action={
            go ? (
              <Button size="sm" variant="secondary" onClick={() => go('Leads')}>
                <UserPlus size={13} /> Open Leads
              </Button>
            ) : null
          }
        />
        <div className="space-y-4 p-4 sm:p-5">
          {newLeads.length > 0 ? (
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
                Waiting for a first message ({newLeads.length})
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {newLeads.map((lead) => {
                  const active = selectedLeadId === lead.id;
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedLeadId(active ? '' : lead.id);
                        setNameOverride(null);
                      }}
                      className={`inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-left text-xs font-semibold transition ${
                        active
                          ? 'border-brand bg-mint text-brand'
                          : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                      }`}
                    >
                      <span className="min-w-0 break-words">{lead.name}</span>
                      {lead.whatsapp || lead.contact ? (
                        <span className={active ? 'text-brand' : 'text-muted'}>
                          <MessageCircle size={12} />
                        </span>
                      ) : (
                        <Badge status="Pending">No number</Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-line bg-pale/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
              No new leads are waiting right now. You can still copy the general message below, or pick any lead from the list.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-ink">
              Any lead
              <span className="relative mt-1.5 block">
                <select
                  value={selectedLeadId}
                  onChange={(e) => {
                    setSelectedLeadId(e.target.value);
                    setNameOverride(null);
                  }}
                  className="h-9 w-full appearance-none rounded-lg border border-line bg-pale/50 px-3 pr-9 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                >
                  <option value="">No lead selected — general message</option>
                  {allLeads.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.name}
                      {lead.status ? ` · ${lead.status}` : ''}
                      {lead.course ? ` · ${lead.course}` : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
                />
              </span>
            </label>

            <label className="block text-xs font-semibold text-ink">
              Name in the greeting (optional)
              <input
                value={effectiveName}
                onChange={(e) => setNameOverride(e.target.value)}
                placeholder={
                  selectedLead?.name ? selectedLead.name : 'Leave blank for a general greeting'
                }
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
              <span className="mt-1 block text-[11px] font-normal leading-snug text-muted">
                Follows the picked lead automatically — type here only to change it.
              </span>
            </label>
          </div>

          {selectedLead && (
            <div className="flex flex-col gap-3 rounded-xl border border-brand/15 bg-mint/50 p-3.5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="min-w-0 break-words font-display text-sm font-bold text-ink">
                    {selectedLead.name}
                  </b>
                  {selectedLead.status && <Badge status={selectedLead.status}>{selectedLead.status}</Badge>}
                </div>
                <p className="break-words text-xs leading-relaxed text-muted">
                  {[selectedLead.course, selectedLead.source, selectedLead.country, selectedLead.age ? `Age ${selectedLead.age}` : '']
                    .filter(Boolean)
                    .join(' · ') || 'No course or source saved yet.'}
                </p>
                {leadPhone ? (
                  <p className="text-xs text-muted">
                    WhatsApp: <CopyChip value={leadPhone} />
                  </p>
                ) : (
                  <p className="text-xs leading-relaxed text-danger">
                    No WhatsApp number saved for {selectedLead.name} yet — add it in Leads, or copy the message and paste it yourself.
                  </p>
                )}
              </div>
              {go && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="shrink-0 self-start"
                  onClick={() => go('Leads', { selected: selectedLead })}
                >
                  Open lead
                </Button>
              )}
            </div>
          )}

          {allLeads.length === 0 && (
            <p className="text-xs leading-relaxed text-muted">
              There are no leads saved yet. Add new inquiries in <span className="font-semibold text-ink">Leads</span> and they will appear here.
            </p>
          )}
        </div>
      </Card>

      {/* Step 2: choose the parts */}
      <Card>
        <CardHeader
          title="2 · What to include"
          sub="Tick what this lead should receive. The message below updates instantly — every ticked part is copied together in one paste."
          action={<Badge status={includedCount ? 'Active' : 'Pending'}>{`${includedCount} of ${LEAD_MESSAGE_SECTIONS.length} included`}</Badge>}
        />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-muted">Message language</span>
            <div
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-pale p-1"
              role="radiogroup"
              aria-label="Language of the WhatsApp message"
            >
              {LEAD_MESSAGE_LANGUAGES.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={language === option.key}
                  onClick={() => setLanguage(option.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    language === option.key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  {option.label}
                  {option.native && option.native !== option.label && (
                    <span className="ml-1.5 font-normal">{option.native}</span>
                  )}
                </button>
              ))}
            </div>
            <span className="text-[11px] leading-relaxed text-muted">
              Only the message text changes language — the page stays in English.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-muted">Fee plans for</span>
            <select
              value={feeCountry}
              onChange={(e) => setFeeCountry(e.target.value)}
              aria-label="Country whose monthly fee plans are in the message"
              className="h-9 max-w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
            >
              <option value="auto">
                Follow the lead{leadCountry ? ` (${leadCountry})` : ' (Pakistan by default)'}
              </option>
              {FEE_PLAN_COUNTRIES.map((entry) => (
                <option key={entry.currency} value={entry.country}>
                  {entry.country} ({entry.currency})
                </option>
              ))}
            </select>
            <span className="text-[11px] leading-relaxed text-muted">
              {feePlanSource.currency === 'PKR'
                ? 'The PKR monthly plans are shown.'
                : `The ${feePlanSource.country} plans in ${feePlanSource.currency} are shown.`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-muted">Quick presets</span>
            {PRESETS.map((preset) => {
              const activePreset =
                LEAD_MESSAGE_SECTIONS.every((s) => Boolean(preset.include[s.key]) === Boolean(include[s.key]));
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={activePreset}
                  onClick={() => setInclude({ ...preset.include })}
                  className={`inline-flex max-w-full items-center rounded-full border px-3 py-1.5 text-left text-xs font-semibold transition ${
                    activePreset
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {LEAD_MESSAGE_SECTIONS.map((section) => {
              const checked = Boolean(include[section.key]);
              const Icon = SECTION_ICONS[section.key];
              return (
                <label
                  key={section.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition focus-within:ring-2 focus-within:ring-brand-2 ${
                    checked
                      ? 'border-brand bg-mint/60'
                      : 'border-line bg-pale/50 hover:border-brand/30 hover:bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() => toggleSection(section.key)}
                    aria-label={`Include ${section.label} in the message`}
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border transition ${
                      checked
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-white text-transparent'
                    }`}
                  >
                    <Check size={15} strokeWidth={3} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      {Icon && <Icon size={15} className={checked ? 'text-brand' : 'text-muted'} />}
                      <b className="break-words font-display text-sm font-bold text-ink">{section.title}</b>
                      <Badge status={checked ? 'Active' : ''}>{checked ? 'Included' : 'Off'}</Badge>
                    </span>
                    <span className="mt-1 block break-words text-xs leading-relaxed text-muted">
                      {section.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Step 3: ready message */}
      <Card>
        <CardHeader
          title="3 · Your ready message"
          sub="Copy this whole message in one paste, open it straight in WhatsApp, or edit the words first — copying gives exactly what you see here."
        />
        <div className="space-y-4 p-4 sm:p-5">
          {!builtMessage && (
            <p className="rounded-xl border border-gold/30 bg-[#f8f1e5] px-3.5 py-3 text-xs leading-relaxed text-ink">
              Nothing is ticked yet. Tick at least one part in step 2 — for example <b>Greeting</b> — and your message will appear here.
            </p>
          )}

          {builtMessage && (
            <div className="rounded-2xl border border-line bg-mint/40 p-3 sm:p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-brand">
                  <MessageCircle size={13} /> WhatsApp preview
                </span>
                <span className="text-[11px] text-muted">Bold in the preview is sent as WhatsApp bold.</span>
              </div>
              <div className="rounded-2xl rounded-tr-md border border-line bg-white p-4 shadow-xs">
                <div
                  dir={language === 'ur' ? 'rtl' : 'ltr'}
                  className="whitespace-pre-wrap break-words text-xs leading-relaxed text-ink sm:text-[13px]"
                >
                  {renderWhatsAppText(messageDraft)}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-pale p-1" role="tablist" aria-label="Message view">
                {[
                  ['preview', 'Preview'],
                  ['edit', 'Edit text'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="tab"
                    aria-selected={previewTab === value}
                    onClick={() => setPreviewTab(value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      previewTab === value ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMessageDraft(builtMessage)}
                disabled={!builtMessage || messageDraft === builtMessage}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand-2 hover:underline disabled:opacity-45"
              >
                <RotateCcw size={12} /> Reset to template
              </button>
            </div>

            {previewTab === 'edit' ? (
              <textarea
                rows={12}
                dir={language === 'ur' ? 'rtl' : 'ltr'}
                value={messageDraft}
                onChange={(e) => setMessageDraft(e.target.value)}
                aria-label="Edit the WhatsApp message before copying"
                className="mt-2 w-full rounded-xl border border-line bg-pale/50 p-3.5 font-sans text-xs leading-relaxed text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint sm:text-[13px]"
              />
            ) : (
              <p className="mt-2 break-words text-[11px] leading-relaxed text-muted">
                Switch to <b className="text-ink">Edit text</b> if you want to change any wording for this lead. Ticks in step 2 rebuild the template text.
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Button variant="secondary" size="lg" disabled={!messageDraft.trim()} onClick={openWhatsApp}>
              <ExternalLink size={16} />
              {leadPhone ? `Open WhatsApp for ${selectedLead?.name || 'this lead'}` : 'Open WhatsApp'}
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={!messageDraft.trim()}
              onClick={() => copyText(messageDraft, 'full-message', 'Full WhatsApp message copied — ready to paste')}
            >
              {copiedKey === 'full-message' ? <Check size={16} /> : <Copy size={16} />}
              {copiedKey === 'full-message' ? 'Copied!' : 'Copy full message'}
            </Button>
          </div>
          {selectedLead && !leadPhone && (
            <p className="break-words text-right text-[11px] leading-relaxed text-muted">
              {selectedLead.name} has no WhatsApp number saved, so WhatsApp will open with the message ready to paste into the right chat.
            </p>
          )}
        </div>
      </Card>

      {/* Copy a single part */}
      <div className="space-y-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-extrabold tracking-tight text-ink">Copy one part at a time</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Send it in pieces instead? Copy any single part exactly as written — fee plans and course info are ready on their own too.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {LEAD_MESSAGE_SECTIONS.map((section) => {
            const Icon = SECTION_ICONS[section.key];
            const text = leadSectionText(section.key, {
              name: effectiveName,
              language,
              country: effectiveCountry,
            });
            const checked = Boolean(include[section.key]);
            return (
              <Card key={section.key} className="flex flex-col">
                <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${checked ? 'bg-mint text-brand' : 'bg-pale text-muted'}`}>
                      {Icon && <Icon size={16} />}
                    </span>
                    <div className="min-w-0">
                      <b className="block break-words font-display text-sm font-bold text-ink">{section.title}</b>
                      <span className="block break-words text-[11px] text-muted">
                        {checked ? 'Included in the full message' : 'Not in the full message right now'}
                      </span>
                    </div>
                  </div>
                  <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => useOnlySection(section.key)}
                      className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand"
                    >
                      Use only this
                    </button>
                    <Button
                      size="sm"
                      variant={copiedKey === `section-${section.key}` ? 'soft' : 'secondary'}
                      onClick={() =>
                        copyText(text, `section-${section.key}`, `${section.label} copied — ready to paste`)
                      }
                    >
                      {copiedKey === `section-${section.key}` ? <Check size={13} /> : <Copy size={13} />}
                      {copiedKey === `section-${section.key}` ? 'Copied' : 'Copy'}
                    </Button>
                  </span>
                </div>
                <div className="min-w-0 flex-1 px-4 py-3.5 sm:px-5">
                  <div
                    dir={language === 'ur' ? 'rtl' : 'ltr'}
                    className="whitespace-pre-wrap break-words rounded-xl border border-line bg-pale/60 p-3.5 text-xs leading-relaxed text-ink"
                  >
                    {renderWhatsAppText(text)}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
        <p className="break-words text-[11px] leading-relaxed text-muted">
          Fee plans here are the same monthly plans shown on <b className="text-ink">Payment Details</b> — changing a plan there updates this message too.
        </p>
      </div>
    </div>
  );
}
