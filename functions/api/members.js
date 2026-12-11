const RANK = { Attendance: 1, Manager: 2, Admin: 3 };

export async function onRequestDelete({ request, env }) {
  const json = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Member service is not configured.' }, 503);
  }

  const userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
  });
  if (!userResponse.ok) return json({ error: 'Please sign in again.' }, 401);
  const actor = await userResponse.json();

  const adminHeaders = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  };
  const actorResponse = await fetch(
    `${env.SUPABASE_URL}/rest/v1/academy_members?select=role,status&user_id=eq.${encodeURIComponent(actor.id)}`,
    { headers: adminHeaders }
  );
  const actorRows = await actorResponse.json();
  const actorMember = actorRows?.[0];
  if (!actorResponse.ok || !actorMember || actorMember.status !== 'Active' || !RANK[actorMember.role]) {
    return json({ error: 'You do not have permission to manage team access.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const targetId = String(body?.userId || '').trim();
  if (!targetId) return json({ error: 'Choose a team member to remove.' }, 400);
  if (targetId === actor.id) return json({ error: 'You cannot remove your own account.' }, 403);

  const targetResponse = await fetch(
    `${env.SUPABASE_URL}/rest/v1/academy_members?select=role,email&user_id=eq.${encodeURIComponent(targetId)}`,
    { headers: adminHeaders }
  );
  const targetRows = await targetResponse.json();
  const targetMember = targetRows?.[0];
  if (!targetResponse.ok || !targetMember) return json({ error: 'Team member not found.' }, 404);

  if ((RANK[targetMember.role] || 0) >= (RANK[actorMember.role] || 0)) {
    return json(
      { error: 'You cannot remove an administrator or a member with equal or higher access.' },
      403
    );
  }

  const deleteResponse = await fetch(
    `${env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
    { method: 'DELETE', headers: adminHeaders }
  );
  if (!deleteResponse.ok) {
    const detail = await deleteResponse.json().catch(() => ({}));
    return json(
      { error: detail.msg || detail.message || 'Could not remove this team member.' },
      deleteResponse.status
    );
  }

  return json({ ok: true, userId: targetId, email: targetMember.email || '' });
}
