import { WEEKDAYS, timeParts } from './constants.js';

export const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
export const PAYMENT_RANK = { due: 0, pending: 1, paid: 2, free: 3 };
export const TASK_STATUS_RANK = { 'to do': 0, 'in progress': 1, waiting: 2, done: 3 };
export const WEEKDAY_RANK = Object.fromEntries(
  WEEKDAYS.map((day, idx) => [day.toLowerCase(), idx])
);

/**
 * Returns true when a sort value should be treated as blank/missing
 * so empty entries always sort after populated entries.
 */
export function isEmptySortVal(v) {
  if (v === null || v === undefined) return true;
  if (typeof v === 'number') return Number.isNaN(v);
  if (typeof v === 'boolean') return false;
  return String(v).trim() === '';
}

/**
 * Parses numeric values such as "PKR 12,000", "85%", or plain numbers.
 */
export function parseNumberValue(v) {
  if (isEmptySortVal(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Converts a 24-hour or clock time string into minutes since midnight.
 */
export function parseTimeMinutes(v) {
  if (isEmptySortVal(v)) return null;
  const p = timeParts(v);
  return p ? p.h * 60 + p.m : null;
}

/**
 * Parses a date string (preferring YYYY-MM-DD at midday) into epoch ms.
 */
export function parseDateMs(v) {
  if (isEmptySortVal(v)) return null;
  const s = String(v).trim();
  if (!s) return null;
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(s)
    ? Date.parse(`${s}T12:00:00`)
    : Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

function normalizeTypedValue(v, type) {
  if (isEmptySortVal(v)) return null;
  switch (type) {
    case 'number':
      return parseNumberValue(v);
    case 'date':
      return parseDateMs(v);
    case 'time':
      return parseTimeMinutes(v);
    case 'boolean':
      return Boolean(v);
    case 'weekday':
    case 'priority':
    case 'payment':
    case 'taskStatus':
    case 'text':
    default:
      return String(v).trim();
  }
}

function compareRankOrText(aStr, bStr, rankMap) {
  const ra = rankMap[aStr.toLowerCase()];
  const rb = rankMap[bStr.toLowerCase()];
  if (ra !== undefined && rb !== undefined) return ra - rb;
  if (ra !== undefined) return -1;
  if (rb !== undefined) return 1;
  return aStr.localeCompare(bStr, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Compares two values according to type and direction, always pushing empty values last.
 */
export function compareValues(a, b, type = 'text', dir = 'asc') {
  const na = normalizeTypedValue(a, type);
  const nb = normalizeTypedValue(b, type);
  const aEmpty = na === null;
  const bEmpty = nb === null;

  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;

  let cmp = 0;
  switch (type) {
    case 'number':
    case 'date':
    case 'time':
      cmp = na - nb;
      break;
    case 'boolean':
      cmp = Number(na) - Number(nb);
      break;
    case 'weekday':
      cmp = compareRankOrText(na, nb, WEEKDAY_RANK);
      break;
    case 'priority':
      cmp = compareRankOrText(na, nb, PRIORITY_RANK);
      break;
    case 'payment':
      cmp = compareRankOrText(na, nb, PAYMENT_RANK);
      break;
    case 'taskStatus':
      cmp = compareRankOrText(na, nb, TASK_STATUS_RANK);
      break;
    case 'text':
    default:
      cmp = na.localeCompare(nb, undefined, { numeric: true, sensitivity: 'base' });
      break;
  }

  if (cmp === 0) return 0;
  return dir === 'desc' ? -cmp : cmp;
}

/**
 * Returns a sorted copy of items using the active sortConfig and descriptor list.
 */
export function sortItems(items, sortConfig, descriptors) {
  if (!Array.isArray(items)) return [];
  const copy = [...items];
  if (!sortConfig?.key || !Array.isArray(descriptors)) return copy;

  const desc = descriptors.find((d) => d.key === sortConfig.key);
  if (!desc || typeof desc.getValue !== 'function') return copy;

  const primaryDir = sortConfig.dir === 'desc' ? 'desc' : 'asc';
  const primaryType = desc.type || 'text';
  const tieBreakers = Array.isArray(desc.tieBreakers) ? desc.tieBreakers : [];

  return copy.sort((a, b) => {
    let cmp = compareValues(desc.getValue(a), desc.getValue(b), primaryType, primaryDir);
    if (cmp !== 0) return cmp;

    for (const tb of tieBreakers) {
      if (typeof tb?.getValue !== 'function') continue;
      cmp = compareValues(
        tb.getValue(a),
        tb.getValue(b),
        tb.type || 'text',
        tb.dir || primaryDir
      );
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
}

/**
 * Toggles sort direction when clicking the active column, or selects a new column.
 */
export function toggleSortState(prev, key, defaultDir = 'asc') {
  if (prev?.key === key) {
    return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { key, dir: defaultDir };
}
