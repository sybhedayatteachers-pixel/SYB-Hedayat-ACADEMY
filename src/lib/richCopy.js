const escapeHtml = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function parseInlineTokens(text) {
  const tokens = [];
  const str = String(text || '');
  // Match code spans, links, bold, italic, strikethrough
  const regex = /(`[^`\n]+`)|(\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\))|(\*\*([^*\n]+)\*\*|__([^_\n]+)__)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(str)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: str.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      tokens.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2]) {
      tokens.push({ type: 'link', label: match[3], href: match[4] });
    } else if (match[5]) {
      tokens.push({ type: 'bold', children: parseInlineTokens(match[6] || match[7]) });
    } else if (match[8]) {
      tokens.push({ type: 'strike', children: parseInlineTokens(match[9]) });
    } else if (match[10]) {
      tokens.push({ type: 'italic', children: parseInlineTokens(match[11]) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < str.length) {
    tokens.push({ type: 'text', value: str.slice(lastIndex) });
  }
  return tokens;
}

const isTableDivider = (line) =>
  /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line) ||
  /^\s*\|\s*:?-{2,}:?\s*\|\s*$/.test(line);

const splitTableRow = (line) => {
  let trimmed = String(line || '').trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
};

export function parseMarkdownBlocks(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    const fence = trimmed.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || '';
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      i++;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (collect contiguous normal lines)
    const para = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^```/.test(curTrim) ||
        /^(#{1,4})\s+/.test(curTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        /^>/.test(curTrim) ||
        /^\s*[-*+]\s+/.test(cur) ||
        /^\s*\d+[.)]\s+/.test(cur) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        break;
      }
      para.push(curTrim);
      i++;
    }
    if (para.length) {
      blocks.push({ type: 'paragraph', text: para.join(' ') });
    } else {
      i++;
    }
  }

  return blocks;
}

function tokensToHtml(tokens) {
  return tokens
    .map((tk) => {
      if (tk.type === 'text') return escapeHtml(tk.value);
      if (tk.type === 'code') {
        return `<code style="background:#f8faf9;border:1px solid #e8edeb;border-radius:4px;padding:1px 5px;font-family:ui-monospace,monospace;font-size:0.9em;color:#174d3f;">${escapeHtml(tk.value)}</code>`;
      }
      if (tk.type === 'link') {
        return `<a href="${escapeHtml(tk.href)}" style="color:#236553;text-decoration:underline;">${escapeHtml(tk.label)}</a>`;
      }
      if (tk.type === 'bold') return `<strong>${tokensToHtml(tk.children)}</strong>`;
      if (tk.type === 'italic') return `<em>${tokensToHtml(tk.children)}</em>`;
      if (tk.type === 'strike') return `<s>${tokensToHtml(tk.children)}</s>`;
      return '';
    })
    .join('');
}

function tokensToPlain(tokens) {
  return tokens
    .map((tk) => {
      if (tk.type === 'text') return tk.value;
      if (tk.type === 'code') return tk.value;
      if (tk.type === 'link') return `${tk.label} (${tk.href})`;
      if (tk.type === 'bold' || tk.type === 'italic' || tk.type === 'strike') {
        return tokensToPlain(tk.children);
      }
      return '';
    })
    .join('');
}

export function markdownToHtml(md) {
  const blocks = parseMarkdownBlocks(md);
  const parts = blocks.map((b) => {
    if (b.type === 'heading') {
      const size = b.level === 1 ? '18px' : b.level === 2 ? '16px' : '14px';
      const tag = b.level <= 2 ? 'h2' : 'h3';
      return `<${tag} style="margin:12px 0 6px;font-size:${size};font-weight:700;color:#1c2723;">${tokensToHtml(parseInlineTokens(b.text))}</${tag}>`;
    }
    if (b.type === 'paragraph') {
      return `<p style="margin:0 0 8px;line-height:1.6;color:#1c2723;">${tokensToHtml(parseInlineTokens(b.text))}</p>`;
    }
    if (b.type === 'list') {
      const tag = b.ordered ? 'ol' : 'ul';
      const items = b.items
        .map((it) => `<li style="margin:3px 0;">${tokensToHtml(parseInlineTokens(it))}</li>`)
        .join('');
      return `<${tag} style="margin:6px 0 10px;padding-left:20px;color:#1c2723;">${items}</${tag}>`;
    }
    if (b.type === 'blockquote') {
      return `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #236553;background:#f8faf9;color:#4a5852;">${tokensToHtml(parseInlineTokens(b.text))}</blockquote>`;
    }
    if (b.type === 'hr') {
      return '<hr style="border:none;border-top:1px solid #e8edeb;margin:12px 0;" />';
    }
    if (b.type === 'code') {
      return `<pre style="margin:8px 0;padding:10px 12px;background:#f8faf9;border:1px solid #e8edeb;border-radius:8px;font-family:ui-monospace,monospace;font-size:12px;overflow-x:auto;"><code>${escapeHtml(b.code)}</code></pre>`;
    }
    if (b.type === 'table') {
      const ths = b.headers
        .map(
          (h) =>
            `<th style="text-align:left;padding:8px 10px;background:#e7f2ed;color:#174d3f;border:1px solid #dce6e1;font-weight:600;font-size:12px;">${tokensToHtml(parseInlineTokens(h))}</th>`
        )
        .join('');
      const trs = b.rows
        .map(
          (row) =>
            `<tr>${b.headers
              .map(
                (_, ci) =>
                  `<td style="padding:7px 10px;border:1px solid #e8edeb;color:#1c2723;font-size:12px;">${tokensToHtml(parseInlineTokens(row[ci] || ''))}</td>`
              )
              .join('')}</tr>`
        )
        .join('');
      return `<table style="border-collapse:collapse;margin:8px 0 12px;width:100%;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
    }
    return '';
  });

  return `<div style="font-family:'DM Sans',Arial,sans-serif;font-size:14px;color:#1c2723;">${parts.join('')}</div>`;
}

export function markdownToPlainText(md) {
  const blocks = parseMarkdownBlocks(md);
  return blocks
    .map((b) => {
      if (b.type === 'heading') return tokensToPlain(parseInlineTokens(b.text)).toUpperCase();
      if (b.type === 'paragraph') return tokensToPlain(parseInlineTokens(b.text));
      if (b.type === 'list') {
        return b.items
          .map((it, idx) => `${b.ordered ? `${idx + 1}.` : '•'} ${tokensToPlain(parseInlineTokens(it))}`)
          .join('\n');
      }
      if (b.type === 'blockquote') return `"${tokensToPlain(parseInlineTokens(b.text))}"`;
      if (b.type === 'hr') return '---';
      if (b.type === 'code') return b.code;
      if (b.type === 'table') {
        const headerLine = b.headers.map((h) => tokensToPlain(parseInlineTokens(h))).join('\t');
        const bodyLines = b.rows.map((r) =>
          b.headers.map((_, ci) => tokensToPlain(parseInlineTokens(r[ci] || ''))).join('\t')
        );
        return [headerLine, ...bodyLines].join('\n');
      }
      return '';
    })
    .filter(Boolean)
    .join('\n\n');
}

export async function copyFormattedContent({ html, plain }) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const box = document.createElement('div');
      box.contentEditable = 'true';
      box.style.position = 'fixed';
      box.style.left = '-9999px';
      box.innerHTML = html;
      document.body.appendChild(box);
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const ok = document.execCommand('copy');
      sel.removeAllRanges();
      document.body.removeChild(box);
      if (ok) return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(plain);
    return true;
  }
  return false;
}

export async function copyRichResponse(md) {
  return copyFormattedContent({
    html: markdownToHtml(md),
    plain: markdownToPlainText(md),
  });
}
