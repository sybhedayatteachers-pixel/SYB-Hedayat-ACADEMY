const RANK = { Viewer: 0, Attendance: 1, Manager: 2, Admin: 3 };
const SUPPORTED_ROLES = ['Admin', 'Manager', 'Attendance', 'Viewer'];
const SUPPORTED_STATUSES = ['Active', 'Disabled', 'Invited'];

const ROLE_PRESETS = {
  Admin: {
    attendance: true,
    admissions: true,
    students: true,
    teachers: true,
    finance: true,
    messaging: true,
    deleteRecords: true,
    manageBackups: true,
  },
  Manager: {
    attendance: true,
    admissions: true,
    students: true,
    teachers: true,
    finance: true,
    messaging: true,
    deleteRecords: false,
    manageBackups: false,
  },
  Attendance: {
    attendance: true,
    admissions: false,
    students: false,
    teachers: false,
    finance: false,
    messaging: true,
    deleteRecords: false,
    manageBackups: false,
  },
  Viewer: {
    attendance: false,
    admissions: false,
    students: false,
    teachers: false,
    finance: false,
    messaging: false,
    deleteRecords: false,
    manageBackups: false,
  },
};

function resolvePermissions(role, raw) {
  const safeRole = SUPPORTED_ROLES.includes(role) ? role : 'Viewer';
  const preset = ROLE_PRESETS[safeRole] || ROLE_PRESETS.Viewer;
  if (safeRole === 'Admin') return { ...ROLE_PRESETS.Admin };
  if (safeRole === 'Viewer') return { ...ROLE_PRESETS.Viewer };
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of Object.keys(ROLE_PRESETS.Admin)) {
    out[key] = typeof src[key] === 'boolean' ? src[key] : Boolean(preset[key]);
  }
  return out;
}

const json = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

function resolveSupabaseEnv(env = {}) {
  const supabaseUrl = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseAnonKey = String(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { supabaseUrl, supabaseAnonKey, serviceRoleKey };
}

async function authenticateCaller(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  const { supabaseUrl, supabaseAnonKey, serviceRoleKey } = resolveSupabaseEnv(env);

  if (!token) {
    return { error: json({ error: 'Please sign in again to manage staff accounts.' }, 401) };
  }
  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return {
      error: json(
        {
          error:
            'Staff account service needs SUPABASE_SERVICE_ROLE_KEY in your server environment (or in .env.local when running locally).',
        },
        503
      ),
    };
  }

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${token}` },
  });
  if (!userResponse.ok) {
    return { error: json({ error: 'Please sign in again.' }, 401) };
  }
  const actor = await userResponse.json();

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  const actorResponse = await fetch(
    `${supabaseUrl}/rest/v1/academy_members?select=user_id,email,name,role,status&user_id=eq.${encodeURIComponent(actor.id)}`,
    { headers: adminHeaders }
  );
  const actorRows = await actorResponse.json().catch(() => []);
  const actorMember = actorRows?.[0] || null;

  return { actor, actorMember, adminHeaders, supabaseUrl };
}

async function upsertMemberRow(supabaseUrl, adminHeaders, row) {
  const payload = {
    user_id: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status || 'Active',
  };
  let res = await fetch(`${supabaseUrl}/rest/v1/academy_members?on_conflict=user_id`, {
    method: 'POST',
    headers: {
      ...adminHeaders,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    },
    body: JSON.stringify(payload),
  });

  // Compatibility fallback if existing DB check constraint only allows Admin/Manager/Attendance
  if (!res.ok && row.role === 'Viewer') {
    res = await fetch(`${supabaseUrl}/rest/v1/academy_members?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        ...adminHeaders,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({ ...payload, role: 'Attendance' }),
    });
  }
  return res;
}

async function forwardToEdgeFunction(request, env) {
  const { supabaseUrl, supabaseAnonKey } = resolveSupabaseEnv(env);
  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ error: 'Member service is not configured.' }, 503);
  }
  const reqUrl = new URL(request.url);
  const targetUrl = `${supabaseUrl}/functions/v1/staff-members${reqUrl.search || ''}`;
  const method = (request.method || 'GET').toUpperCase();
  const body = ['GET', 'HEAD'].includes(method) ? undefined : await request.text();
  const upstream = await fetch(targetUrl, {
    method,
    headers: {
      'Content-Type': request.headers.get('Content-Type') || 'application/json',
      apikey: supabaseAnonKey,
      ...(request.headers.get('Authorization')
        ? { Authorization: request.headers.get('Authorization') }
        : {}),
    },
    body,
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store',
    },
  });
}

export async function handleMembersRequest({ request, env }) {
  const { serviceRoleKey } = resolveSupabaseEnv(env);
  if (!serviceRoleKey) {
    return forwardToEdgeFunction(request, env);
  }
  const method = (request.method || 'GET').toUpperCase();
  if (method === 'GET') return onRequestGet({ request, env });
  if (method === 'POST') return onRequestPost({ request, env });
  if (method === 'PATCH') return onRequestPatch({ request, env });
  if (method === 'DELETE') return onRequestDelete({ request, env });
  return json({ error: 'Method not allowed.' }, 405);
}

export async function onRequestGet({ request, env }) {
  const ctx = await authenticateCaller(request, env);
  if (ctx.error) return ctx.error;
  const { actorMember, adminHeaders, supabaseUrl } = ctx;

  if (!actorMember || actorMember.status !== 'Active') {
    return json({ error: 'Only active team members can view the staff directory.' }, 403);
  }

  const membersRes = await fetch(
    `${supabaseUrl}/rest/v1/academy_members?select=user_id,email,name,role,status,created_at&order=created_at.asc`,
    { headers: adminHeaders }
  );
  if (!membersRes.ok) {
    return json({ error: 'Could not load staff directory.' }, membersRes.status);
  }
  const rows = await membersRes.json().catch(() => []);

  let authUsersById = new Map();
  if (actorMember.role === 'Admin') {
    try {
      const authRes = await fetch(`${supabaseUrl}/auth/v1/admin/users?page=1&per_page=200`, {
        headers: adminHeaders,
      });
      if (authRes.ok) {
        const authJson = await authRes.json().catch(() => ({}));
        for (const u of authJson?.users || []) {
          if (u?.id) authUsersById.set(u.id, u);
        }
      }
    } catch {
      // Non-fatal: fall back to academy_members rows
    }
  }

  const members = (Array.isArray(rows) ? rows : []).map((row) => {
    const authUser = authUsersById.get(row.user_id);
    const meta = authUser?.user_metadata && typeof authUser.user_metadata === 'object' ? authUser.user_metadata : {};
    const effectiveRole =
      row.role === 'Attendance' && meta.role === 'Viewer'
        ? 'Viewer'
        : SUPPORTED_ROLES.includes(row.role)
          ? row.role
          : 'Viewer';
    const permissions = resolvePermissions(effectiveRole, meta.permissions);
    const status =
      row.status === 'Active' && authUser && !authUser.email_confirmed_at && authUser.invited_at
        ? 'Invited'
        : row.status || 'Active';

    return {
      id: row.user_id,
      user_id: row.user_id,
      name: row.name || meta.display_name || row.email?.split('@')[0] || 'Staff member',
      email: row.email || authUser?.email || '',
      role: effectiveRole,
      status,
      permissions,
      createdAt: row.created_at || authUser?.created_at || '',
      lastSignInAt: authUser?.last_sign_in_at || '',
      emailConfirmed: Boolean(authUser?.email_confirmed_at),
    };
  });

  return json({ members });
}

export async function onRequestPost({ request, env }) {
  const ctx = await authenticateCaller(request, env);
  if (ctx.error) return ctx.error;
  const { actorMember, adminHeaders, supabaseUrl } = ctx;

  if (!actorMember || actorMember.status !== 'Active' || actorMember.role !== 'Admin') {
    return json({ error: 'Only an active administrator can create staff accounts.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const email = String(body?.email || '').trim().toLowerCase();
  const name = String(body?.name || '').trim();
  const role = String(body?.role || 'Manager').trim();
  const mode = body?.mode === 'invite' ? 'invite' : 'password';
  const password = String(body?.password || '');

  if (!email || !email.includes('@') || !name) {
    return json({ error: 'Provide a full name and valid email address.' }, 400);
  }
  if (!SUPPORTED_ROLES.includes(role)) {
    return json({ error: 'Choose a valid staff role.' }, 400);
  }
  if (mode === 'password' && password.length < 6) {
    return json({ error: 'Password must be at least 6 characters long.' }, 400);
  }

  const permissions = resolvePermissions(role, body?.permissions);

  let createdUser;
  if (mode === 'password') {
    const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: name, role, permissions },
      }),
    });
    const created = await createRes.json().catch(() => ({}));
    if (!createRes.ok) {
      return json(
        { error: created.msg || created.message || created.error_description || 'Could not create this staff account.' },
        createRes.status
      );
    }
    createdUser = created.user || created;
  } else {
    const inviteRes = await fetch(`${supabaseUrl}/auth/v1/invite`, {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        data: { display_name: name, role, permissions },
      }),
    });
    const invited = await inviteRes.json().catch(() => ({}));
    if (!inviteRes.ok) {
      return json(
        { error: invited.msg || invited.message || 'Could not send invitation email.' },
        inviteRes.status
      );
    }
    createdUser = invited.user || invited;
  }

  if (!createdUser?.id) {
    return json({ error: 'Account response did not include a user ID.' }, 500);
  }

  const memberRes = await upsertMemberRow(supabaseUrl, adminHeaders, {
    user_id: createdUser.id,
    email,
    name,
    role,
    status: 'Active',
  });
  if (!memberRes.ok) {
    const detail = await memberRes.json().catch(() => ({}));
    return json(
      {
        error:
          detail.message ||
          'Account was created, but saving the staff role failed. Check academy_members permissions.',
      },
      500
    );
  }

  return json(
    {
      id: createdUser.id,
      user_id: createdUser.id,
      email,
      name,
      role,
      status: mode === 'invite' ? 'Invited' : 'Active',
      permissions,
      emailConfirmed: mode === 'password',
    },
    201
  );
}

export async function onRequestPatch({ request, env }) {
  const ctx = await authenticateCaller(request, env);
  if (ctx.error) return ctx.error;
  const { actor, actorMember, adminHeaders, supabaseUrl } = ctx;

  if (!actorMember || actorMember.status !== 'Active' || actorMember.role !== 'Admin') {
    return json({ error: 'Only an active administrator can update staff roles and permissions.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const targetId = String(body?.userId || body?.id || '').trim();
  if (!targetId) return json({ error: 'Choose a staff member to update.' }, 400);

  const targetRes = await fetch(
    `${supabaseUrl}/rest/v1/academy_members?select=user_id,email,name,role,status&user_id=eq.${encodeURIComponent(targetId)}`,
    { headers: adminHeaders }
  );
  const targetRows = await targetRes.json().catch(() => []);
  const targetMember = targetRows?.[0];
  if (!targetRes.ok || !targetMember) {
    return json({ error: 'Staff member not found.' }, 404);
  }

  const nextName = String(body?.name ?? targetMember.name ?? '').trim();
  const nextRole = String(body?.role ?? targetMember.role ?? 'Manager').trim();
  const nextStatus = String(body?.status ?? targetMember.status ?? 'Active').trim();
  const newPassword = body?.password ? String(body.password) : '';

  if (!nextName) return json({ error: 'Name is required.' }, 400);
  if (!SUPPORTED_ROLES.includes(nextRole)) return json({ error: 'Choose a valid role.' }, 400);
  if (!SUPPORTED_STATUSES.includes(nextStatus)) return json({ error: 'Choose a valid status.' }, 400);
  if (newPassword && newPassword.length < 6) {
    return json({ error: 'New password must be at least 6 characters.' }, 400);
  }

  if (targetId === actor.id && (nextRole !== targetMember.role || nextStatus !== targetMember.status)) {
    return json({ error: 'You cannot change your own administrator role or disable your own account.' }, 403);
  }
  if (targetId !== actor.id && (RANK[targetMember.role] || 0) >= (RANK[actorMember.role] || 0)) {
    return json({ error: 'You cannot change access for another administrator.' }, 403);
  }

  const permissions = resolvePermissions(nextRole, body?.permissions);

  let existingMeta = {};
  try {
    const existingAuthRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(targetId)}`, {
      headers: adminHeaders,
    });
    if (existingAuthRes.ok) {
      const existingAuth = await existingAuthRes.json().catch(() => ({}));
      existingMeta = existingAuth?.user_metadata || {};
    }
  } catch {
    // ignore
  }

  const authPatch = {
    user_metadata: {
      ...existingMeta,
      display_name: nextName,
      role: nextRole,
      permissions,
    },
    ban_duration: nextStatus === 'Disabled' ? '876000h' : 'none',
  };
  if (newPassword) authPatch.password = newPassword;

  const authUpdateRes = await fetch(
    `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
    {
      method: 'PUT',
      headers: { ...adminHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(authPatch),
    }
  );
  if (!authUpdateRes.ok) {
    const detail = await authUpdateRes.json().catch(() => ({}));
    return json(
      { error: detail.msg || detail.message || 'Could not update staff account.' },
      authUpdateRes.status
    );
  }

  const memberPatchRes = await upsertMemberRow(supabaseUrl, adminHeaders, {
    user_id: targetId,
    email: targetMember.email,
    name: nextName,
    role: nextRole,
    status: nextStatus,
  });
  if (!memberPatchRes.ok) {
    return json({ error: 'Could not save staff role in academy_members.' }, 500);
  }

  return json({
    id: targetId,
    user_id: targetId,
    email: targetMember.email,
    name: nextName,
    role: nextRole,
    status: nextStatus,
    permissions,
  });
}

export async function onRequestDelete({ request, env }) {
  const ctx = await authenticateCaller(request, env);
  if (ctx.error) return ctx.error;
  const { actor, actorMember, adminHeaders, supabaseUrl } = ctx;

  if (!actorMember || actorMember.status !== 'Active' || !RANK[actorMember.role]) {
    return json({ error: 'You do not have permission to manage team access.' }, 403);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const url = new URL(request.url);
  const targetId = String(body?.userId || url.searchParams.get('userId') || '').trim();
  if (!targetId) return json({ error: 'Choose a team member to remove.' }, 400);
  if (targetId === actor.id) return json({ error: 'You cannot remove your own account.' }, 403);

  const targetResponse = await fetch(
    `${supabaseUrl}/rest/v1/academy_members?select=role,email&user_id=eq.${encodeURIComponent(targetId)}`,
    { headers: adminHeaders }
  );
  const targetRows = await targetResponse.json().catch(() => []);
  const targetMember = targetRows?.[0];
  if (!targetResponse.ok || !targetMember) return json({ error: 'Team member not found.' }, 404);

  if ((RANK[targetMember.role] || 0) >= (RANK[actorMember.role] || 0)) {
    return json(
      { error: 'You cannot remove an administrator or a member with equal or higher access.' },
      403
    );
  }

  const deleteResponse = await fetch(
    `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
    { method: 'DELETE', headers: adminHeaders }
  );
  if (!deleteResponse.ok && deleteResponse.status !== 404) {
    const detail = await deleteResponse.json().catch(() => ({}));
    return json(
      { error: detail.msg || detail.message || 'Could not remove this team member.' },
      deleteResponse.status
    );
  }

  await fetch(
    `${supabaseUrl}/rest/v1/academy_members?user_id=eq.${encodeURIComponent(targetId)}`,
    { method: 'DELETE', headers: adminHeaders }
  ).catch(() => {});

  return json({ ok: true, userId: targetId, email: targetMember.email || '' });
}
