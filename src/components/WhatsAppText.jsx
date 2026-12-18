import React from 'react';
import { parseWhatsAppText } from '../lib/whatsappFormat.js';

/**
 * Renders a message with WhatsApp's formatting (*bold*, _italic_, ~strike~,
 * `code`) instead of showing the raw markers. Safe by construction: it only
 * creates React elements from parsed text, never HTML.
 */
export function WhatsAppText({ text, className = '' }) {
  const segments = parseWhatsAppText(text);
  if (!segments.length) return null;
  return (
    <span className={className}>
      {segments.map((segment, index) => {
        if (segment.mono) return <code key={index} className="rounded bg-black/5 px-1 font-mono text-[0.95em]">{segment.text}</code>;
        if (segment.bold) return <strong key={index} className="font-bold">{segment.text}</strong>;
        if (segment.italic) return <em key={index}>{segment.text}</em>;
        if (segment.strike) return <s key={index}>{segment.text}</s>;
        return <React.Fragment key={index}>{segment.text}</React.Fragment>;
      })}
    </span>
  );
}
