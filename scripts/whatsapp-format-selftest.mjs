// Self-test for WhatsApp message formatting in the Inbox (no credentials needed).
// Run: node scripts/whatsapp-format-selftest.mjs
import assert from 'node:assert/strict';
import { parseWhatsAppText } from '../src/lib/whatsappFormat.js';

let checks = 0;
const check = (name, fn) => {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
};

check('plain text stays one segment', () => {
  assert.deepEqual(parseWhatsAppText('Hello there'), [{ text: 'Hello there' }]);
});

check('bold with single asterisks', () => {
  assert.deepEqual(parseWhatsAppText('Thank you for contacting *SYB Hedayat Academy*.'), [
    { text: 'Thank you for contacting ' },
    { text: 'SYB Hedayat Academy', bold: true },
    { text: '.' },
  ]);
});

check('italic, strikethrough and monospace', () => {
  assert.deepEqual(parseWhatsAppText('_italic_ ~gone~ `code`'), [
    { text: 'italic', italic: true },
    { text: ' ' },
    { text: 'gone', strike: true },
    { text: ' ' },
    { text: 'code', mono: true },
  ]);
});

check('underscores inside a word are not italic', () => {
  assert.deepEqual(parseWhatsAppText('user_name_here'), [{ text: 'user_name_here' }]);
});

check('unclosed marker stays literal', () => {
  assert.deepEqual(parseWhatsAppText('*not closed'), [{ text: '*not closed' }]);
});

check('marker content starting or ending with a space stays literal', () => {
  assert.deepEqual(parseWhatsAppText('* spaced *'), [{ text: '* spaced *' }]);
});

check('newlines are preserved inside formatted text', () => {
  assert.deepEqual(parseWhatsAppText('*Line one\nLine two*'), [{ text: 'Line one\nLine two', bold: true }]);
});

check('empty input returns no segments', () => {
  assert.deepEqual(parseWhatsAppText(''), []);
});

check('a real bot intro keeps its bold and line breaks', () => {
  const intro = 'Assalamu Alaikum!\n\nThis is *SYB Hedayat Quran Academy*.\nWe provide online Quran classes and the first demo is *free*.';
  const segments = parseWhatsAppText(intro);
  assert.equal(segments.filter((s) => s.bold).length, 2);
  assert.match(segments.map((s) => s.text).join(''), /\n\n/);
});

console.log(`\nAll ${checks} WhatsApp formatting checks passed.`);
