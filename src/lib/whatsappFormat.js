// Parses WhatsApp's own text formatting so the Inbox shows messages the way
// they look on the phone: *bold*, _italic_, ~strikethrough~ and `monospace`.
// Returns plain segments; the UI renders them as React elements (never HTML),
// so a message can never inject markup.
//
// A marker only counts when it follows WhatsApp's rules: it is not glued to a
// word before it, the text inside is not empty and does not start/end with a
// space, and the closing marker is not glued to a word after it.

const STYLE_BY_MARKER = {
  '*': 'bold',
  _: 'italic',
  '~': 'strike',
  '`': 'mono',
};

function isWordChar(ch) {
  return /[A-Za-z0-9\u0600-\u06FF]/.test(ch || '');
}

/**
 * @param {string} input
 * @returns {Array<{ text: string, bold?: boolean, italic?: boolean, strike?: boolean, mono?: boolean }>}
 */
export function parseWhatsAppText(input) {
  const text = String(input ?? '');
  const segments = [];
  let plain = '';

  const flushPlain = () => {
    if (plain) {
      segments.push({ text: plain });
      plain = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    const marker = text[i];
    const style = STYLE_BY_MARKER[marker];
    const before = i === 0 ? '' : text[i - 1];

    if (!style || isWordChar(before)) {
      plain += marker;
      i += 1;
      continue;
    }

    let close = -1;
    for (let j = i + 1; j < text.length; j += 1) {
      if (text[j] !== marker) continue;
      const inner = text.slice(i + 1, j);
      const after = j + 1 < text.length ? text[j + 1] : '';
      if (!inner.trim()) continue;
      if (/^\s|\s$/.test(inner)) continue;
      if (isWordChar(after)) continue;
      close = j;
      break;
    }

    if (close === -1) {
      plain += marker;
      i += 1;
      continue;
    }

    flushPlain();
    segments.push({ text: text.slice(i + 1, close), [style]: true });
    i = close + 1;
  }

  flushPlain();
  return segments;
}
