import { onRequestPost as createMember } from './members.js';

export async function onRequestPost({ request, env }) {
  const clone = request.clone();
  let body = {};
  try {
    body = await clone.json();
  } catch {
    body = {};
  }
  const forwarded = new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify({ ...body, mode: body?.mode || 'invite' }),
  });
  return createMember({ request: forwarded, env });
}
