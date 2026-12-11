import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { parseInlineTokens, parseMarkdownBlocks } from '../lib/richCopy.js';

function InlineNodes({ tokens }) {
  return tokens.map((tk, idx) => {
    if (tk.type === 'text') return <React.Fragment key={idx}>{tk.value}</React.Fragment>;
    if (tk.type === 'code') {
      return (
        <code
          key={idx}
          className="rounded border border-line bg-pale px-1.5 py-0.5 font-mono text-[12px] text-brand"
        >
          {tk.value}
        </code>
      );
    }
    if (tk.type === 'link') {
      return (
        <a
          key={idx}
          href={tk.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-brand-2 underline decoration-brand-2/40 underline-offset-2 hover:text-brand"
        >
          {tk.label}
        </a>
      );
    }
    if (tk.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-ink">
          <InlineNodes tokens={tk.children} />
        </strong>
      );
    }
    if (tk.type === 'italic') {
      return (
        <em key={idx} className="italic">
          <InlineNodes tokens={tk.children} />
        </em>
      );
    }
    if (tk.type === 'strike') {
      return (
        <s key={idx} className="text-muted line-through">
          <InlineNodes tokens={tk.children} />
        </s>
      );
    }
    return null;
  });
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-line bg-pale">
      <div className="flex items-center justify-between border-b border-line bg-white px-3 py-1.5 text-[11px] font-medium text-muted">
        <span className="uppercase tracking-wider">{lang || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-muted transition hover:bg-pale hover:text-ink"
        >
          {copied ? <Check size={12} className="text-brand" /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function FormattedMessage({ content, streaming = false }) {
  const blocks = parseMarkdownBlocks(content);

  if (!blocks.length && !streaming) return null;

  return (
    <div className="min-w-0 space-y-2.5 break-words text-[13.5px] leading-relaxed text-ink">
      {blocks.map((b, idx) => {
        if (b.type === 'heading') {
          const cls =
            b.level === 1
              ? 'font-display text-[17px] font-bold tracking-tight text-ink pt-1'
              : b.level === 2
                ? 'font-display text-[15px] font-bold tracking-tight text-ink pt-1'
                : 'font-display text-[13.5px] font-bold text-brand pt-0.5';
          return (
            <div key={idx} className={cls}>
              <InlineNodes tokens={parseInlineTokens(b.text)} />
            </div>
          );
        }

        if (b.type === 'paragraph') {
          return (
            <p key={idx} className="leading-relaxed text-ink">
              <InlineNodes tokens={parseInlineTokens(b.text)} />
            </p>
          );
        }

        if (b.type === 'list') {
          if (b.ordered) {
            return (
              <ol key={idx} className="list-decimal space-y-1.5 pl-5 text-ink marker:font-semibold marker:text-brand-2">
                {b.items.map((item, i) => (
                  <li key={i} className="pl-1">
                    <InlineNodes tokens={parseInlineTokens(item)} />
                  </li>
                ))}
              </ol>
            );
          }
          return (
            <ul key={idx} className="list-disc space-y-1.5 pl-5 text-ink marker:text-brand-2">
              {b.items.map((item, i) => (
                <li key={i} className="pl-1">
                  <InlineNodes tokens={parseInlineTokens(item)} />
                </li>
              ))}
            </ul>
          );
        }

        if (b.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className="rounded-r-lg border-l-2 border-brand-2 bg-pale px-3 py-2 text-[13px] text-ink/90"
            >
              <InlineNodes tokens={parseInlineTokens(b.text)} />
            </blockquote>
          );
        }

        if (b.type === 'hr') {
          return <hr key={idx} className="border-t border-line" />;
        }

        if (b.type === 'code') {
          return <CodeBlock key={idx} lang={b.lang} code={b.code} />;
        }

        if (b.type === 'table') {
          return (
            <div key={idx} className="my-2 overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line bg-mint/55 text-brand">
                    {b.headers.map((h, hi) => (
                      <th key={hi} className="whitespace-nowrap px-3 py-2 font-semibold">
                        <InlineNodes tokens={parseInlineTokens(h)} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {b.rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-pale/70">
                      {b.headers.map((_, ci) => (
                        <td key={ci} className="px-3 py-2 text-ink">
                          <InlineNodes tokens={parseInlineTokens(row[ci] || '—')} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return null;
      })}
      {streaming && (
        <span className="inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-brand-2 align-middle" />
      )}
    </div>
  );
}
