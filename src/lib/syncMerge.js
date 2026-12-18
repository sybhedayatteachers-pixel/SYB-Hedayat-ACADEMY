// Three-way merge for the shared academy_state document.
//
// The whole academy is stored as one JSON payload in Supabase. Two devices
// (office + home) can therefore hold different versions of the same document.
// Before this module existed, whichever device saved last silently replaced
// the other device's work, and signing in on a device with unsynced changes
// replaced them with the online copy.
//
// `mergeAcademyData(base, local, remote)` takes the payload both devices last
// agreed on (`base`), what this device has now (`local`) and what the shared
// database has now (`remote`), and returns a payload that keeps both sides:
// - a record changed on only one side takes that side's version;
// - a record changed on both sides is merged field by field;
// - records added on either side are all kept;
// - a deletion only wins when the other side did not also edit that record.
//
// Everything is pure and dependency-free so it can be unit-tested with node.

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const hasOwn = (obj, key) =>
  Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);

/** Structural equality for JSON values (objects, arrays, primitives). */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!hasOwn(b, key) || !deepEqual(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

// Stable identity for a record inside the academy arrays. Every record type
// uses one of these fields (id for students/sessions/tasks, slug for courses,
// email/key for settings-style rows); anything else falls back to its JSON.
const KEY_FIELDS = ['id', 'slug', 'email', 'key', 'user_id'];

export function recordKey(item) {
  if (isPlainObject(item)) {
    for (const field of KEY_FIELDS) {
      const value = item[field];
      if (value !== undefined && value !== null && value !== '') {
        return `${field}:${String(value)}`;
      }
    }
  }
  return `value:${JSON.stringify(item)}`;
}

function hasDuplicateKeys(list) {
  const seen = new Set();
  for (const item of list) {
    const key = recordKey(item);
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

function mergeValue(base, local, remote, hasBase) {
  if (deepEqual(local, remote)) return local;
  if (hasBase && deepEqual(local, base)) return remote; // only the other side changed
  if (hasBase && deepEqual(remote, base)) return local; // only this side changed
  if (Array.isArray(local) && Array.isArray(remote)) {
    return mergeArrays(hasBase && Array.isArray(base) ? base : [], local, remote);
  }
  if (isPlainObject(local) && isPlainObject(remote)) {
    return mergeObjects(hasBase && isPlainObject(base) ? base : {}, local, remote);
  }
  // Genuine conflict (both sides changed the same value differently, or no
  // common base exists): keep this device's value rather than losing its edit.
  return local;
}

function mergeArrays(base, local, remote) {
  // Arrays without a stable identity (plain strings, duplicate keys) cannot
  // be merged item by item; keep whichever side changed instead of mixing.
  if (hasDuplicateKeys(base) || hasDuplicateKeys(local) || hasDuplicateKeys(remote)) {
    return deepEqual(local, base) ? remote : local;
  }

  const baseMap = new Map(base.map((item) => [recordKey(item), item]));
  const localMap = new Map(local.map((item) => [recordKey(item), item]));
  const remoteMap = new Map(remote.map((item) => [recordKey(item), item]));

  const merged = [];
  const seen = new Set();

  // Remote order first, so the shared document keeps its shape.
  for (const remoteItem of remote) {
    const key = recordKey(remoteItem);
    seen.add(key);
    const hasBase = baseMap.has(key);
    const hasLocal = localMap.has(key);
    if (!hasLocal) {
      // Deleted on this device: honour it unless the other side also edited
      // the record (then keeping the remote edit avoids losing their work).
      if (!hasBase || !deepEqual(remoteItem, baseMap.get(key))) merged.push(remoteItem);
      continue;
    }
    merged.push(
      mergeValue(
        hasBase ? baseMap.get(key) : undefined,
        localMap.get(key),
        remoteItem,
        hasBase
      )
    );
  }

  // Local-only records: additions here, or records the other side deleted.
  for (const localItem of local) {
    const key = recordKey(localItem);
    if (seen.has(key)) continue;
    const hasBase = baseMap.has(key);
    if (hasBase && deepEqual(localItem, baseMap.get(key))) continue; // remote deletion wins
    merged.push(localItem);
  }

  return merged;
}

function mergeObjects(base, local, remote) {
  const merged = {};
  const keys = new Set([
    ...Object.keys(base || {}),
    ...Object.keys(local || {}),
    ...Object.keys(remote || {}),
  ]);

  for (const key of keys) {
    const inBase = hasOwn(base, key);
    const inLocal = hasOwn(local, key);
    const inRemote = hasOwn(remote, key);
    const baseValue = inBase ? base[key] : undefined;
    const localValue = inLocal ? local[key] : undefined;
    const remoteValue = inRemote ? remote[key] : undefined;

    // The schema version only ever moves forward.
    if (key === 'version' && typeof localValue === 'number' && typeof remoteValue === 'number') {
      merged[key] = Math.max(localValue, remoteValue);
      continue;
    }

    if (inLocal && !inRemote) {
      // Missing on the other side: a remote deletion unless this side edited it.
      if (inBase && deepEqual(localValue, baseValue)) continue;
      merged[key] = localValue;
      continue;
    }
    if (!inLocal && inRemote) {
      // Missing here: a local deletion unless the other side edited it.
      if (inBase && deepEqual(remoteValue, baseValue)) continue;
      merged[key] = remoteValue;
      continue;
    }
    if (!inLocal && !inRemote) continue;
    merged[key] = mergeValue(baseValue, localValue, remoteValue, inBase);
  }

  return merged;
}

// Attendance fields that a confirmation protects.
const REVIEWED_SESSION_FIELDS = [
  'studentMark',
  'teacherMark',
  'conducted',
  'reviewed',
  'date',
  'time',
  'end',
  'teacher',
  'student',
];

// A confirmed class must never be overwritten by a copy that simply did not
// know about the confirmation yet. An explicit reopen/edit (a change to these
// fields compared with the common base) is still allowed through.
function protectReviewedSessions(merged, base, local, remote) {
  if (!isPlainObject(merged) || !Array.isArray(merged.sessions)) return merged;
  const toMap = (list) =>
    new Map((Array.isArray(list) ? list : []).map((item) => [recordKey(item), item]));
  const baseMap = toMap(base?.sessions);
  const localMap = toMap(local?.sessions);
  const remoteMap = toMap(remote?.sessions);

  const sessionStamp = (item) => {
    const direct = Date.parse(item?.attendanceUpdatedAt || '');
    if (Number.isFinite(direct)) return direct;
    const log = Array.isArray(item?.attendanceLog) ? item.attendanceLog : [];
    const parsed = Date.parse(log[log.length - 1]?.at || '');
    return Number.isFinite(parsed) ? parsed : null;
  };
  const applySide = (target, side) => {
    for (const field of [...REVIEWED_SESSION_FIELDS, 'attendanceUpdatedAt']) {
      if (side?.[field] !== undefined) target[field] = side[field];
    }
    const logs = [...(side?.attendanceLog || [])];
    if (logs.length) target.attendanceLog = logs;
    return target;
  };

  const sessions = merged.sessions.map((session) => {
    const key = recordKey(session);
    const l = localMap.get(key);
    const r = remoteMap.get(key);
    const common = baseMap.get(key);
    const out = { ...session };

    // Both sides changed the same class: the newest per-record stamp wins
    // instead of "the side that merged last".
    if (l && r && common) {
      const changed = (side) =>
        REVIEWED_SESSION_FIELDS.some((field) => !deepEqual(side?.[field], common[field]));
      if (changed(l) && changed(r)) {
        const lStamp = sessionStamp(l);
        const rStamp = sessionStamp(r);
        if (lStamp != null && rStamp != null && lStamp !== rStamp) {
          return applySide(out, lStamp > rStamp ? l : r);
        }
      }
    }

    // A confirmed copy beats an unchanged unconfirmed one.
    const lReviewed = l?.reviewed === true;
    const rReviewed = r?.reviewed === true;
    if (lReviewed === rReviewed) return out;
    const reviewedSide = lReviewed ? l : r;
    const otherSide = lReviewed ? r : l;
    if (!reviewedSide) return out;
    const otherChanged =
      !common ||
      REVIEWED_SESSION_FIELDS.some((field) => !deepEqual(otherSide?.[field], common[field]));
    if (otherChanged) return out;
    return applySide(out, reviewedSide);
  });

  return { ...merged, sessions };
}

/**
 * Merge three versions of the academy payload.
 * Pass `base = null` when this device has never seen the shared copy.
 */
export function mergeAcademyData(base, local, remote) {
  if (deepEqual(local, remote)) return local;
  const merged = !base
    ? mergeValue(undefined, local, remote, false)
    : mergeValue(base, local, remote, true);
  return protectReviewedSessions(merged, base, local, remote);
}

/** Short human summary used when asking the admin which copy to keep. */
export function describeAcademyData(data) {
  if (!isPlainObject(data)) return 'no academy data';
  const count = (list) => (Array.isArray(list) ? list.length : 0);
  return `${count(data.students)} students, ${count(data.demos)} demos, ${count(data.sessions)} classes, ${count(data.tasks)} tasks`;
}

const COLLECTION_LABELS = {
  students: 'students',
  demos: 'demos',
  leads: 'leads',
  intake: 'intake rows',
  teachers: 'teachers',
  sessions: 'classes',
  slots: 'weekly classes',
  zoom: 'Zoom accounts',
  tasks: 'tasks',
  events: 'events',
  users: 'team members',
  courses: 'courses',
  agentChats: 'assistant chats',
  zoomMeetings: 'Zoom meetings',
  studentLinks: 'student links',
};

/**
 * Compare two payloads record by record so the admin can see which copy
 * actually holds their work before choosing one.
 */
export function summarizeDifference(local, remote) {
  const result = { localOnly: [], remoteOnly: [], changed: [] };
  if (!isPlainObject(local) || !isPlainObject(remote)) return result;
  for (const [key, label] of Object.entries(COLLECTION_LABELS)) {
    const localList = Array.isArray(local[key]) ? local[key] : [];
    const remoteList = Array.isArray(remote[key]) ? remote[key] : [];
    const localMap = new Map(localList.map((item) => [recordKey(item), item]));
    const remoteMap = new Map(remoteList.map((item) => [recordKey(item), item]));
    let onlyLocal = 0;
    let onlyRemote = 0;
    let changed = 0;
    for (const [itemKey, item] of localMap) {
      if (!remoteMap.has(itemKey)) onlyLocal += 1;
      else if (!deepEqual(item, remoteMap.get(itemKey))) changed += 1;
    }
    for (const itemKey of remoteMap.keys()) {
      if (!localMap.has(itemKey)) onlyRemote += 1;
    }
    if (onlyLocal) result.localOnly.push(`${onlyLocal} ${label}`);
    if (onlyRemote) result.remoteOnly.push(`${onlyRemote} ${label}`);
    if (changed) result.changed.push(`${changed} ${label}`);
  }
  return result;
}

