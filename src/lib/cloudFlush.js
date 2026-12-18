// Small, testable helpers for the last-chance cloud save and for deciding
// what to do when a save fails. Kept dependency-free so they can be unit
// tested with node.
import { deepEqual } from './syncMerge.js';

/**
 * Build a `fetch(..., { keepalive: true })` request that can survive a tab
 * close. It uses the same optimistic-concurrency filter as the normal save
 * (`updated_at = the version this tab last saw`), so a last-moment flush can
 * never overwrite changes another admin saved in the meantime.
 *
 * Returns null when the required pieces are missing (signed out, no base
 * version, no Supabase config) so the caller can fall back to the normal path.
 */
export function buildKeepaliveSave({
  supabaseUrl,
  anonKey,
  accessToken,
  updatedAt,
  payload,
  now = new Date().toISOString(),
}) {
  if (!supabaseUrl || !anonKey || !accessToken || !updatedAt || !payload) return null;
  return {
    url: `${supabaseUrl}/rest/v1/academy_state?id=eq.main&updated_at=eq.${encodeURIComponent(updatedAt)}`,
    method: 'PATCH',
    keepalive: true,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ payload, updated_at: now }),
  };
}

/**
 * After a failed save: roll back only when nothing newer happened locally.
 * If the admin made more changes while the save was in flight, rolling back
 * would silently throw those away too, so keep them and retry instead.
 *
 * Returns 'retry' (the caller retries without touching the view),
 * 'rollback' (safe to restore the verified database copy) or
 * 'keep-and-retry' (keep the newer local changes and retry).
 */
export function decideSaveFailure({ current, attempted, base, retry = false }) {
  if (retry) return 'retry';
  if (!base?.payload) return 'keep-and-retry';
  if (deepEqual(current, attempted)) return 'rollback';
  return 'keep-and-retry';
}
