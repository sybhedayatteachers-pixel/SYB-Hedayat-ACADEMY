import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Landmark,
  MessageSquareText,
  QrCode,
  Sparkles,
  UserRound,
  Wallet,
} from 'lucide-react';
import {
  ACADEMY_FEE_PLANS,
  ACADEMY_PAYMENT_DETAILS,
  PAYMENT_CURRENCIES,
  buildPaymentShareText,
  getRecordCurrency,
  normalize,
  parseMoneyAmount,
  whatsappHref,
} from '../lib/constants.js';
import { Badge, Button, Card, CardHeader, FormSection, PageHeader } from './ui.jsx';

export function PaymentDetailsPage({ data, onNotify, askPrompt }) {
  const [studentName, setStudentName] = useState('');
  const [shareMode, setShareMode] = useState('both'); // 'both' | 'plans' | 'account'
  const [selectedPlan, setSelectedPlan] = useState('all'); // 'all' | '2 days a week' ...
  const [customFee, setCustomFee] = useState('');
  const [shareCurrency, setShareCurrency] = useState('PKR');
  const [shareFxRate, setShareFxRate] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const personOptions = useMemo(() => {
    const map = new Map();
    for (const s of data?.students || []) {
      if (s.name) {
        map.set(normalize(s.name), { name: s.name, plan: s.plan || '', fee: s.fee || '', currency: getRecordCurrency(s), fxRateToPKR: s.fxRateToPKR || '', phone: s.whatsapp || s.contact || '', kind: 'Student' });
      }
    }
    for (const d of data?.demos || []) {
      if (d.name && !map.has(normalize(d.name))) {
        map.set(normalize(d.name), { name: d.name, plan: d.plan || '', fee: d.fee || '', currency: getRecordCurrency(d), fxRateToPKR: d.fxRateToPKR || '', phone: d.whatsapp || d.contact || '', kind: 'Demo' });
      }
    }
    for (const l of data?.leads || []) {
      if (l.name && !map.has(normalize(l.name))) {
        map.set(normalize(l.name), { name: l.name, plan: '', fee: '', phone: l.whatsapp || l.contact || '', kind: 'Lead' });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [data?.students, data?.demos, data?.leads]);

  const generatedMessage = useMemo(
    () =>
      buildPaymentShareText({
        studentName,
        plan: selectedPlan === 'all' ? '' : selectedPlan,
        fee: customFee,
        currency: shareCurrency,
        fxRateToPKR: shareFxRate,
        includePlans: shareMode !== 'account',
        includeAccount: shareMode !== 'plans',
      }),
    [studentName, shareMode, selectedPlan, customFee, shareCurrency, shareFxRate]
  );

  useEffect(() => {
    setMessageDraft(generatedMessage);
  }, [generatedMessage]);

  const copyText = async (text, key, toastLabel) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.(toastLabel);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    } catch {
      onNotify?.('Could not copy automatically — please copy from the text box.');
    }
  };

  const handlePersonChange = (val) => {
    setStudentName(val);
    const matched = personOptions.find((p) => normalize(p.name) === normalize(val));
    if (matched) {
      const matchedCurrency = matched.currency || 'PKR';
      setShareCurrency(matchedCurrency);
      setShareFxRate(matched.fxRateToPKR || '');
      const planMatch = ACADEMY_FEE_PLANS.find(
        (fp) => normalize(fp.label) === normalize(matched.plan) || String(matched.plan || '').includes(String(fp.daysPerWeek))
      );
      if (planMatch) {
        setSelectedPlan(planMatch.label);
        setCustomFee(matched.fee || (matchedCurrency === 'PKR' ? planMatch.fee : ''));
      } else if (matched.fee) {
        setCustomFee(matched.fee);
      }
    }
  };

  const downloadQr = () => {
    const a = document.createElement('a');
    a.href = ACADEMY_PAYMENT_DETAILS.qrImagePath;
    a.download = 'SYB-HBL-Payment-QR.png';
    a.click();
    onNotify?.('QR code image downloaded');
  };

  const copyQrImage = async () => {
    try {
      const res = await fetch(ACADEMY_PAYMENT_DETAILS.qrImagePath);
      const blob = await res.blob();
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new window.ClipboardItem({ [blob.type || 'image/png']: blob })]);
        setCopiedKey('qr-img');
        onNotify?.('QR code image copied — ready to paste');
        setTimeout(() => setCopiedKey((prev) => (prev === 'qr-img' ? '' : prev)), 1800);
        return;
      }
    } catch {
      // Fallback to download below
    }
    downloadQr();
  };

  const accountDetailsText = [
    `Bank: ${ACADEMY_PAYMENT_DETAILS.bankName}`,
    `Account Title: ${ACADEMY_PAYMENT_DETAILS.accountTitle}`,
    `Account Number: ${ACADEMY_PAYMENT_DETAILS.accountNumber}`,
    `IBAN: ${ACADEMY_PAYMENT_DETAILS.iban}`,
    `Branch: ${ACADEMY_PAYMENT_DETAILS.branch}`,
  ].join('\n');

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="FEES & BANK ACCOUNT"
        title="Payment Details"
        sub="Monthly fee plans, HBL QR code, bank account details, and quick plain-text copy-paste messages for students."
        primaryAction={
          askPrompt ? (
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  'List enrolled students with pending or due fees in a table and prepare polite plain-text WhatsApp payment reminders with our fee plans.'
                )
              }
            >
              <Sparkles size={14} /> Ask SYB Agent
            </Button>
          ) : null
        }
      />

      {/* Monthly Fee Plans */}
      <Card>
        <CardHeader
          title="Standard Monthly Fee Plans"
          sub="Select any plan below to prefill the Quick Share message, or copy all plans at once."
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                copyText(
                  buildPaymentShareText({ includePlans: true, includeAccount: false }),
                  'all-plans',
                  'All monthly fee plans copied'
                )
              }
            >
              {copiedKey === 'all-plans' ? <Check size={13} /> : <Copy size={13} />}
              {copiedKey === 'all-plans' ? 'Copied' : 'Copy All Fee Plans'}
            </Button>
          }
        />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {ACADEMY_FEE_PLANS.map((p) => {
            const active = selectedPlan === p.label;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setSelectedPlan(p.label);
                  setCustomFee(p.fee);
                  setShareMode('both');
                }}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                  active
                    ? 'border-brand bg-mint/60 shadow-xs'
                    : 'border-line bg-pale/50 hover:border-brand/30 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted">
                    {p.daysPerWeek} Days / Week
                  </span>
                  {active && <Badge status="Active">Selected</Badge>}
                </div>
                <b className="mt-2 font-display text-xl font-extrabold text-brand">
                  {p.formatted}
                </b>
                <span className="mt-1 text-[11px] text-muted">{p.label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* HBL Bank Account & QR Code */}
        <Card className="flex flex-col">
          <CardHeader
            title="HBL Bank Account & QR Code"
            sub="Share QR code or copy individual bank details."
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => copyText(accountDetailsText, 'acct-all', 'Bank account details copied')}
              >
                {copiedKey === 'acct-all' ? <Check size={13} /> : <Copy size={13} />}
                {copiedKey === 'acct-all' ? 'Copied' : 'Copy Account Details'}
              </Button>
            }
          />

          <div className="flex flex-1 flex-col gap-4 p-4 sm:flex-row sm:items-start">
            <div className="flex shrink-0 flex-col items-center rounded-2xl border border-line bg-pale/60 p-3.5">
              <div className="overflow-hidden rounded-xl border border-line bg-white p-2 shadow-xs">
                <img
                  src={ACADEMY_PAYMENT_DETAILS.qrImagePath}
                  alt="HBL Payment QR Code — Shaheryaar"
                  className="size-44 object-contain"
                />
              </div>
              <b className="mt-2.5 font-display text-sm font-bold text-ink">
                {ACADEMY_PAYMENT_DETAILS.accountTitle}
              </b>
              <span className="text-[11px] font-medium text-muted">
                {ACADEMY_PAYMENT_DETAILS.bankName}
              </span>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                <Button size="sm" variant="soft" onClick={copyQrImage}>
                  {copiedKey === 'qr-img' ? <Check size={12} /> : <QrCode size={12} />}
                  {copiedKey === 'qr-img' ? 'Copied QR' : 'Copy QR'}
                </Button>
                <Button size="sm" variant="secondary" onClick={downloadQr}>
                  <Download size={12} /> Download
                </Button>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              {[
                ['bank', 'Bank', ACADEMY_PAYMENT_DETAILS.bankName],
                ['title', 'Account Title', ACADEMY_PAYMENT_DETAILS.accountTitle],
                ['accno', 'Account Number', ACADEMY_PAYMENT_DETAILS.accountNumber],
                ['iban', 'IBAN', ACADEMY_PAYMENT_DETAILS.iban],
                ['branch', 'Branch', ACADEMY_PAYMENT_DETAILS.branch],
              ].map(([key, label, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-pale/50 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                      {label}
                    </span>
                    <b className="mt-0.5 block break-all font-mono text-xs font-semibold text-ink">
                      {value}
                    </b>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(value, key, `${label} copied`)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                    aria-label={`Copy ${label}`}
                    title={`Copy ${label}`}
                  >
                    {copiedKey === key ? <Check size={14} className="text-brand" /> : <Copy size={14} />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Quick Share (Plain Copy-Paste Message) */}
        <Card className="flex flex-col">
          <CardHeader
            title="Quick Share (Copy & Paste Message)"
            sub="Generates plain text (no link) ready to paste on WhatsApp or SMS."
          />
          <div className="flex flex-1 flex-col gap-3.5 p-4">
            <FormSection
              title="Message setup"
              desc="Who the message is for and what it should contain."
              tone="brand"
              icon={UserRound}
            >
              <label className="block text-xs font-semibold text-ink">
                Student / Parent Name (Optional)
                <input
                  list="quick-share-people"
                  value={studentName}
                  onChange={(e) => handlePersonChange(e.target.value)}
                  placeholder="Type or pick student…"
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
                <datalist id="quick-share-people">
                  {personOptions.map((p) => (
                    <option key={p.name} value={p.name} />
                  ))}
                </datalist>
              </label>

              <label className="block text-xs font-semibold text-ink">
                Include in Message
                <select
                  value={shareMode}
                  onChange={(e) => setShareMode(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                >
                  <option value="both">Fee + Account Details</option>
                  <option value="plans">Fee Plans Only</option>
                  <option value="account">Account Details Only</option>
                </select>
              </label>
            </FormSection>

            {shareMode !== 'account' && (
              <FormSection
                title="Fee in this message"
                desc="Plan, monthly fee and currency shown to the parent."
                tone="amber"
                icon={Wallet}
              >
              <div className="space-y-2 sm:col-span-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block text-xs font-semibold text-ink">
                    Plan
                    <select
                      value={selectedPlan}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedPlan(val);
                        const matched = ACADEMY_FEE_PLANS.find((p) => p.label === val);
                        setCustomFee(matched && shareCurrency === 'PKR' ? matched.fee : '');
                      }}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                    >
                      <option value="all">All 4 Monthly Fee Plans</option>
                      {ACADEMY_FEE_PLANS.map((p) => (
                        <option key={p.label} value={p.label}>
                          {p.label} ({p.formatted})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs font-semibold text-ink">
                    Monthly Fee ({shareCurrency})
                    <input
                      value={customFee}
                      onChange={(e) => setCustomFee(e.target.value)}
                      onBlur={(e) => {
                        const parsed = parseMoneyAmount(e.target.value);
                        if (parsed.currency && parsed.numeric != null) {
                          setCustomFee(parsed.amount);
                          setShareCurrency(parsed.currency);
                        }
                      }}
                      placeholder={selectedPlan === 'all' ? 'All plans shown' : shareCurrency === 'GBP' ? 'e.g. 30' : 'e.g. 4000'}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                    />
                  </label>

                  <label className="block text-xs font-semibold text-ink">
                    Fee Currency
                    <select
                      value={shareCurrency}
                      onChange={(e) => {
                        const code = e.target.value;
                        setShareCurrency(code);
                        if (code !== 'PKR' && ACADEMY_FEE_PLANS.some((p) => p.fee === String(customFee || '').trim())) {
                          setCustomFee('');
                        }
                      }}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                    >
                      {PAYMENT_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} — {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {shareCurrency !== 'PKR' && (
                  <p className="text-[11px] leading-relaxed text-muted">
                    The standard plans above are in PKR — the fee in this message is the agreed amount in {shareCurrency}.
                    Type the fee like “£{customFee || '30'}” and the currency is picked automatically.
                  </p>
                )}
              </div>
              </FormSection>
            )}

            <FormSection
              title="Preview & send"
              desc="Edit the plain text, then copy it or open WhatsApp."
              tone="emerald"
              icon={MessageSquareText}
            >
            <label className="flex flex-1 flex-col text-xs font-semibold text-ink sm:col-span-2">
              <span className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquareText size={13} className="text-brand" /> Ready-to-Send Plain Text
                </span>
                <button
                  type="button"
                  onClick={() => setMessageDraft(generatedMessage)}
                  className="text-[11px] font-semibold text-brand-2 hover:underline"
                >
                  Reset text
                </button>
              </span>
              <textarea
                rows={9}
                value={messageDraft}
                onChange={(e) => setMessageDraft(e.target.value)}
                className="mt-1.5 w-full flex-1 rounded-xl border border-line bg-pale/50 p-3 font-sans text-xs leading-relaxed text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <Landmark size={13} className="text-brand-2" /> Plain text only — no link generated.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  disabled={!messageDraft}
                  onClick={() => {
                    const matched = personOptions.find((p) => normalize(p.name) === normalize(studentName));
                    const direct = matched?.phone ? whatsappHref(matched.phone, messageDraft) : '';
                    const url = direct || `https://wa.me/?text=${encodeURIComponent(messageDraft)}`;
                    window.open(url, '_blank', 'noopener');
                  }}
                >
                  <ExternalLink size={14} /> Open WhatsApp
                </Button>
                <Button
                  variant="primary"
                  onClick={() =>
                    copyText(messageDraft, 'quick-share', 'Payment message copied — ready to paste')
                  }
                >
                  {copiedKey === 'quick-share' ? <Check size={14} /> : <Copy size={14} />}
                  {copiedKey === 'quick-share' ? 'Copied!' : 'Copy Message'}
                </Button>
              </div>
            </div>
            </FormSection>
          </div>
        </Card>
      </div>
    </div>
  );
}
