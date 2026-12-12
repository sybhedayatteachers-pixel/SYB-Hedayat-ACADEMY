import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const RANK: Record<string, number> = { Viewer: 0, Attendance: 1, Manager: 2, Admin: 3 };
const SUPPORTED_ROLES = ['Admin', 'Manager', 'Attendance', 'Viewer'];
const SUPPORTED_STATUSES = ['Active', 'Disabled', 'Invited'];

const ROLE_PRESETS: Record<string, Record<string, boolean>> = {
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function resolvePermissions(role: string, raw: unknown) {
  const safeRole = SUPPORTED_ROLES.includes(role) ? role : 'Viewer';
  const preset = ROLE_PRESETS[safeRole] || ROLE_PRESETS.Viewer;
  if (safeRole === 'Admin') return { ...ROLE_PRESETS.Admin };
  if (safeRole === 'Viewer') return { ...ROLE_PRESETS.Viewer };
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, boolean> = {};
  for (const key of Object.keys(ROLE_PRESETS.Admin)) {
    out[key] = typeof src[key] === 'boolean' ? (src[key] as boolean) : Boolean(preset[key]);
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }

  const supabaseUrl = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const supabaseAnonKey = String(Deno.env.get('SUPABASE_ANON_KEY') || '');
  const serviceRoleKey = String(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '');

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: 'Supabase runtime environment is incomplete.' }, 503);
  }

  const auth = req.headers.get('Authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return json({ error: 'Please sign in again to manage staff accounts.' }, 401);
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: supabaseAnonKey || serviceRoleKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!userRes.ok) {
    return json({ error: 'Please sign in again.' }, 401);
  }
  const actor = await userRes.json();

  const actorRes = await fetch(
    `${supabaseUrl}/rest/v1/academy_members?select=user_id,email,name,role,status&user_id=eq.${encodeURIComponent(actor.id)}`,
    { headers: adminHeaders }
  );
  const actorRows = await actorRes.json().catch(() => []);
  const actorMember = actorRows?.[0] || null;

  if (req.method === 'GET') {
    if (!actorMember || actorMember.status !== 'Active') {
      return json({ error: 'Only active team members can view the staff directory.' }, 403);
    }

    const membersRes = await fetch(
      `${supabaseUrl}/rest/v1/academy_members?select=user_id,email,name,role,status,permissions,created_at&order=created_at.asc`,
      { headers: adminHeaders }
    );
    if (!membersRes.ok) {
      return json({ error: 'Could not load staff directory.' }, membersRes.status);
    }
    const rows = await membersRes.json().catch(() => []);

    const authUsersById = new Map<string, any>();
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
        // non-fatal
      }
    }

    const members = (Array.isArray(rows) ? rows : []).map((row: any) => {
      const authUser = authUsersById.get(row.user_id);
      const appMeta = authUser?.app_metadata && typeof authUser.app_metadata === 'object' ? authUser.app_metadata : {};
      const userMeta = authUser?.user_metadata && typeof authUser.user_metadata === 'object' ? authUser.user_metadata : {};
      const effectiveRole = SUPPORTED_ROLES.includes(row.role) ? row.role : 'Viewer';
      const rawPerms =
        row.permissions && Object.keys(row.permissions).length
          ? row.permissions
          : appMeta.permissions || userMeta.permissions;
      const permissions = resolvePermissions(effectiveRole, rawPerms);
      const status =
        row.status === 'Active' && authUser && !authUser.email_confirmed_at && authUser.invited_at
          ? 'Invited'
          : row.status || 'Active';

      return {
        id: row.user_id,
        user_id: row.user_id,
        name: row.name || userMeta.display_name || row.email?.split('@')[0] || 'Staff member',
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

  if (req.method === 'POST') {
    if (!actorMember || actorMember.status !== 'Active' || actorMember.role !== 'Admin') {
      return json({ error: 'Only an active administrator can create staff accounts.' }, 403);
    }

    let body: any;
    try {
      body = await req.json();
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

    let createdUser: any;
    if (mode === 'password') {
      const createRes = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: { ...adminHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          app_metadata: { role, permissions },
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
      if (createdUser?.id) {
        await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(createdUser.id)}`, {
          method: 'PUT',
          headers: { ...adminHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_metadata: { role, permissions } }),
        }).catch(() => {});
      }
    }

    if (!createdUser?.id) {
      return json({ error: 'Account response did not include a user ID.' }, 500);
    }

    const memberRes = await fetch(`${supabaseUrl}/rest/v1/academy_members?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        ...adminHeaders,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        user_id: createdUser.id,
        email,
        name,
        role,
        status: 'Active',
        permissions,
      }),
    });
    if (!memberRes.ok) {
      const detail = await memberRes.json().catch(() => ({}));
      return json(
        { error: detail.message || 'Account was created, but saving the staff role failed.' },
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

  if (req.method === 'PATCH') {
    if (!actorMember || actorMember.status !== 'Active' || actorMember.role !== 'Admin') {
      return json({ error: 'Only an active administrator can update staff roles and permissions.' }, 403);
    }

    let body: any;
    try {
      body = await req.json();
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

    let existingUserMeta: Record<string, unknown> = {};
    let existingAppMeta: Record<string, unknown> = {};
    try {
      const existingAuthRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(targetId)}`, {
        headers: adminHeaders,
      });
      if (existingAuthRes.ok) {
        const existingAuth = await existingAuthRes.json().catch(() => ({}));
        existingUserMeta = existingAuth?.user_metadata || {};
        existingAppMeta = existingAuth?.app_metadata || {};
      }
    } catch {
      // ignore
    }

    const authPatch: Record<string, unknown> = {
      app_metadata: {
        ...existingAppMeta,
        role: nextRole,
        permissions,
      },
      user_metadata: {
        ...existingUserMeta,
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

    const memberPatchRes = await fetch(`${supabaseUrl}/rest/v1/academy_members?on_conflict=user_id`, {
      method: 'POST',
      headers: {
        ...adminHeaders,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify({
        user_id: targetId,
        email: targetMember.email,
        name: nextName,
        role: nextRole,
        status: nextStatus,
        permissions,
      }),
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

  if (req.method === 'DELETE') {
    if (!actorMember || actorMember.status !== 'Active' || !RANK[actorMember.role]) {
      return json({ error: 'You do not have permission to manage team access.' }, 403);
    }

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    const url = new URL(req.url);
    const targetId = String(body?.userId || url.searchParams.get('userId') || '').trim();
    if (!targetId) return json({ error: 'Choose a team member to remove.' }, 400);
    if (targetId === actor.id) return json({ error: 'You cannot remove your own account.' }, 403);

    const targetRes = await fetch(
      `${supabaseUrl}/rest/v1/academy_members?select=role,email&user_id=eq.${encodeURIComponent(targetId)}`,
      { headers: adminHeaders }
    );
    const targetRows = await targetRes.json().catch(() => []);
    const targetMember = targetRows?.[0];
    if (!targetRes.ok || !targetMember) return json({ error: 'Team member not found.' }, 404);

    if ((RANK[targetMember.role] || 0) >= (RANK[actorMember.role] || 0)) {
      return json(
        { error: 'You cannot remove an administrator or a member with equal or higher access.' },
        403
      );
    }

    const deleteRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(targetId)}`,
      { method: 'DELETE', headers: adminHeaders }
    );
    if (!deleteRes.ok && deleteRes.status !== 404) {
      const detail = await deleteRes.json().catch(() => ({}));
      return json(
        { error: detail.msg || detail.message || 'Could not remove this team member.' },
        deleteRes.status
      );
    }

    await fetch(
      `${supabaseUrl}/rest/v1/academy_members?user_id=eq.${encodeURIComponent(targetId)}`,
      { method: 'DELETE', headers: adminHeaders }
    ).catch(() => {});

    return json({ ok: true, userId: targetId, email: targetMember.email || '' });
  }

  return json({ error: 'Method not allowed.' }, 405);
});
