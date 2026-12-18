// Zoom integration backend for Cloudflare Pages Functions / Worker.
// Uses Zoom Server-to-Server OAuth (account_credentials) - Zoom no longer
// supports signing in to the API with an email/password.
//
// Required secrets (Cloudflare dashboard or .env.local for local dev):
//   ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET
// Optional:
//   ZOOM_USER_ID (default "me"), ZOOM_WEBHOOK_SECRET_TOKEN
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//     (used to store credentials entered in the app and Zoom webhook events)

const ZOOM_OAUTH_URL = 'https://zoom.us/oauth/token';
const ZOOM_API_BASE = 'https://api.zoom.us/v2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

class ZoomError extends Error {
  constructor(message, status = 502, code = '') {
    super(message);
    this.name = 'ZoomError';
    this.status = status;
    this.code = code;
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(err) {
  const status = err?.status && err.status >= 400 ? err.status : 502;
  return jsonResponse(
    {
      ok: false,
      error: err?.message || 'Zoom request failed.',
      ...(err?.code ? { code: err.code } : {}),
    },
    status
  );
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

const clean = (value) => String(value ?? '').trim();

function supabaseBase(env) {
  return clean(env.SUPABASE_URL || env.VITE_SUPABASE_URL).replace(/\/+$/, '');
}

function serviceHeaders(env, extra = {}) {
  const key = clean(env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function readStoredSettings(env) {
  const base = supabaseBase(env);
  if (!base || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) return null;
  try {
    const res = await fetch(
      `${base}/rest/v1/zoom_settings?id=eq.main&select=account_id,client_id,client_secret,user_id`,
      { headers: serviceHeaders(env) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return null;
    return {
      accountId: clean(row.account_id),
      clientId: clean(row.client_id),
      clientSecret: clean(row.client_secret),
      userId: clean(row.user_id),
    };
  } catch {
    return null;
  }
}

async function resolveSettings(env) {
  const stored = await readStoredSettings(env);
  const accountId = stored?.accountId || clean(env.ZOOM_ACCOUNT_ID);
  const clientId = stored?.clientId || clean(env.ZOOM_CLIENT_ID);
  const clientSecret = stored?.clientSecret || clean(env.ZOOM_CLIENT_SECRET);
  const userId = stored?.userId || clean(env.ZOOM_USER_ID) || 'me';
  return {
    accountId,
    clientId,
    clientSecret,
    userId,
    source: stored?.accountId && stored?.clientId && stored?.clientSecret
      ? 'app'
      : accountId && clientId && clientSecret
        ? 'environment'
        : 'none',
  };
}

function hasCredentials(settings) {
  return Boolean(settings?.accountId && settings?.clientId && settings?.clientSecret);
}

let tokenCache = { key: '', token: '', expiresAt: 0 };

async function getAccessToken(settings) {
  if (!hasCredentials(settings)) {
    throw new ZoomError(
      'Zoom is not connected yet. Open Zoom Meetings and connect your Zoom admin account.',
      503
    );
  }
  const cacheKey = `${settings.accountId}:${settings.clientId}`;
  if (tokenCache.key === cacheKey && tokenCache.token && Date.now() < tokenCache.expiresAt - 60_000) {
    return tokenCache.token;
  }

  const basic = btoa(`${settings.clientId}:${settings.clientSecret}`);
  const url = `${ZOOM_OAUTH_URL}?grant_type=account_credentials&account_id=${encodeURIComponent(
    settings.accountId
  )}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
  } catch {
    throw new ZoomError('Could not reach Zoom. Check the internet connection and try again.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.access_token) {
    throw new ZoomError(
      body?.reason ||
        body?.error_description ||
        'Zoom rejected these credentials. Check the Account ID, Client ID, and Client Secret.',
      502,
      body?.error || ''
    );
  }

  tokenCache = {
    key: cacheKey,
    token: body.access_token,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
  return body.access_token;
}

async function zoomApi(env, path, { method = 'GET', body } = {}) {
  const settings = await resolveSettings(env);
  const token = await getAccessToken(settings);
  let res;
  try {
    res = await fetch(`${ZOOM_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ZoomError('Could not reach Zoom. Check the internet connection and try again.');
  }

  if (res.status === 204) return { ok: true, status: 204, data: null };

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text ? { message: text } : null;
  }

  if (!res.ok) {
    const message =
      data?.message ||
      (res.status === 401
        ? 'Zoom sign-in expired. Reconnect the Zoom account.'
        : `Zoom request failed (${res.status}).`);
    throw new ZoomError(message, res.status === 401 || res.status === 403 ? 502 : res.status, data?.code);
  }
  return { ok: true, status: res.status, data };
}

async function requireAdmin(request, env) {
  const base = supabaseBase(env);
  const anon = clean(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY);
  if (!base || !anon || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) {
    return {
      ok: false,
      status: 503,
      error: 'Sign-in is not configured on this deployment, so Zoom cannot be connected from the app. Ask your administrator to add the Zoom keys.',
    };
  }
  const header = request.headers.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in as an academy Admin to connect Zoom.' };
  }

  const userRes = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: anon, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Your sign-in expired. Sign in again to connect Zoom.' };
  }
  const user = await userRes.json().catch(() => null);
  if (!user?.id) {
    return { ok: false, status: 401, error: 'Your sign-in expired. Sign in again to connect Zoom.' };
  }

  const memberRes = await fetch(
    `${base}/rest/v1/academy_members?user_id=eq.${encodeURIComponent(
      user.id
    )}&select=role,status`,
    { headers: serviceHeaders(env) }
  );
  const rows = memberRes.ok ? await memberRes.json().catch(() => []) : [];
  const member = Array.isArray(rows) ? rows[0] : null;
  const active = !member?.status || /active/i.test(member.status);
  if (!member || !/admin/i.test(member.role || '') || !active) {
    return { ok: false, status: 403, error: 'Only an active academy Admin can connect or disconnect Zoom.' };
  }
  return { ok: true, user };
}

// Verify the caller is a signed-in, active team member whose role may use
// Zoom meeting actions (Admin/Manager, or a custom teachers permission).
// Returns { ok, status, error } like requireAdmin. GET/read actions stay
// open only because the app only calls them after sign-in; every POST
// mutation goes through this gate.
async function requireZoomUser(request, env) {
  const base = supabaseBase(env);
  const anon = clean(env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY);
  if (!base || !anon || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) {
    return {
      ok: false,
      status: 503,
      error: 'Sign-in is not configured on this deployment. Ask your administrator to add the academy keys.',
    };
  }
  const header = request.headers.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in to use Zoom meetings.' };
  }
  const userRes = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: anon, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: 'Your sign-in expired. Sign in again to use Zoom meetings.' };
  }
  const user = await userRes.json().catch(() => null);
  if (!user?.id) {
    return { ok: false, status: 401, error: 'Your sign-in expired. Sign in again to use Zoom meetings.' };
  }
  const memberRes = await fetch(
    `${base}/rest/v1/academy_members?user_id=eq.${encodeURIComponent(
      user.id
    )}&select=role,status,permissions`,
    { headers: serviceHeaders(env) }
  );
  const rows = memberRes.ok ? await memberRes.json().catch(() => []) : [];
  const member = Array.isArray(rows) ? rows[0] : null;
  const active = !member?.status || /active/i.test(member.status);
  if (!member || !active) {
    return { ok: false, status: 403, error: 'Your account cannot use Zoom meetings. Ask an Admin for access.' };
  }
  const role = String(member.role || '');
  const perms = member.permissions && typeof member.permissions === 'object' ? member.permissions : {};
  const hasTeachers = perms.teachers === true;
  if (!['Admin', 'Manager'].includes(role) && !hasTeachers) {
    return {
      ok: false,
      status: 403,
      error: 'Your account access does not include Zoom meetings. Ask an Admin to update your permissions.',
    };
  }
  return { ok: true, user, member };
}

async function saveStoredSettings(env, values) {
  const base = supabaseBase(env);
  if (!base || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) {
    return {
      ok: false,
      error: 'This deployment cannot store Zoom credentials. Add them as Cloudflare secrets instead.',
    };
  }
  const res = await fetch(`${base}/rest/v1/zoom_settings?on_conflict=id`, {
    method: 'POST',
    headers: serviceHeaders(env, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify([
      {
        id: 'main',
        account_id: values.accountId,
        client_id: values.clientId,
        client_secret: values.clientSecret,
        user_id: values.userId || 'me',
        updated_at: new Date().toISOString(),
      },
    ]),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    return {
      ok: false,
      error:
        'Could not save Zoom credentials. Make sure the Zoom database tables are installed. ' +
        (text ? `(${text.slice(0, 160)})` : ''),
    };
  }
  return { ok: true };
}

async function deleteStoredSettings(env) {
  const base = supabaseBase(env);
  if (!base || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) return;
  try {
    await fetch(`${base}/rest/v1/zoom_settings?id=eq.main`, {
      method: 'DELETE',
      headers: serviceHeaders(env),
    });
  } catch {
    // Ignore - environment credentials may still be in use.
  }
}

function publicMeeting(m) {
  if (!m) return null;
  return {
    zoomId: m.id != null ? String(m.id) : '',
    uuid: m.uuid || '',
    topic: m.topic || '',
    joinUrl: m.join_url || '',
    startUrl: m.start_url || '',
    password: m.password || '',
    startTime: m.start_time || '',
    duration: m.duration || 0,
    timezone: m.timezone || '',
    status: m.status || '',
    createdAt: m.created_at || '',
  };
}

async function getStatus(env) {
  const settings = await resolveSettings(env);
  const configured = hasCredentials(settings);
  const base = {
    ok: true,
    configured,
    source: settings.source,
    userId: settings.userId,
    webhookConfigured: Boolean(clean(env.ZOOM_WEBHOOK_SECRET_TOKEN)),
    meetingSdkConfigured: Boolean(
      clean(env.ZOOM_MEETING_SDK_KEY) && clean(env.ZOOM_MEETING_SDK_SECRET)
    ),
    canStoreCredentials: Boolean(
      supabaseBase(env) && clean(env.SUPABASE_SERVICE_ROLE_KEY)
    ),
  };
  if (!configured) return base;
  try {
    const me = await zoomApi(env, `/users/${encodeURIComponent(settings.userId)}`);
    return {
      ...base,
      reachable: true,
      account: {
        id: me.data?.id || '',
        email: me.data?.email || '',
        name:
          me.data?.display_name ||
          [me.data?.first_name, me.data?.last_name].filter(Boolean).join(' ') ||
          '',
        type: me.data?.type || '',
        timezone: me.data?.timezone || '',
      },
    };
  } catch (err) {
    return { ...base, reachable: false, error: err?.message || 'Zoom is not reachable.' };
  }
}

async function handleConnect(request, env, body = null) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, error: auth.error }, auth.status);

  const payload = body || (await readJson(request));
  const accountId = clean(payload.accountId);
  const clientId = clean(payload.clientId);
  const clientSecret = clean(payload.clientSecret);
  const userId = clean(payload.userId) || 'me';
  if (!accountId || !clientId || !clientSecret) {
    return jsonResponse(
      { ok: false, error: 'Account ID, Client ID, and Client Secret are required.' },
      400
    );
  }

  const settings = { accountId, clientId, clientSecret, userId, source: 'app' };
  try {
    await getAccessToken(settings);
    const me = await zoomApi(env, `/users/${encodeURIComponent(userId)}`);
    const saved = await saveStoredSettings(env, settings);
    if (!saved.ok) return jsonResponse({ ok: false, error: saved.error }, 503);
    return jsonResponse({
      ok: true,
      configured: true,
      source: 'app',
      account: {
        email: me.data?.email || '',
        name: me.data?.display_name || '',
        timezone: me.data?.timezone || '',
      },
      message: 'Zoom connected successfully.',
    });
  } catch (err) {
    return errorResponse(err);
  }
}

async function handleDisconnect(request, env) {
  const auth = await requireAdmin(request, env);
  if (!auth.ok) return jsonResponse({ ok: false, error: auth.error }, auth.status);
  await deleteStoredSettings(env);
  tokenCache = { key: '', token: '', expiresAt: 0 };
  const status = await getStatus(env);
  return jsonResponse({
    ...status,
    ok: true,
    message: status.configured
      ? 'App credentials removed. Zoom is still configured by the server environment.'
      : 'Zoom disconnected.',
  });
}

function buildMeetingPayload(input = {}) {
  const topic = clean(input.topic) || 'SYB Hedayat Academy Meeting';
  const duration = Math.min(Math.max(Number(input.duration) || 30, 5), 600);
  const startTime = clean(input.startTime);
  const timezone = clean(input.timezone) || 'Asia/Karachi';
  const payload = {
    topic,
    type: 2,
    duration,
    timezone,
    agenda: clean(input.agenda) || 'SYB Hedayat Academy',
    settings: {
      host_video: true,
      participant_video: true,
      join_before_host: false,
      waiting_room: true,
      mute_upon_entry: true,
      auto_recording: 'none',
      approval_type: 2,
      registrants_email_notification: true,
      meeting_authentication: false,
      ...(input.settings && typeof input.settings === 'object' ? input.settings : {}),
    },
  };
  if (startTime) payload.start_time = startTime;
  return payload;
}

async function handleCreateMeeting(request, env, body = null) {
  const payloadInput = body || (await readJson(request));
  const settings = await resolveSettings(env);
  const payload = buildMeetingPayload(payloadInput);
  const res = await zoomApi(env, `/users/${encodeURIComponent(settings.userId)}/meetings`, {
    method: 'POST',
    body: payload,
  });
  const meeting = publicMeeting(res.data);

  const warnings = [];
  const registrants = Array.isArray(payloadInput.registrants) ? payloadInput.registrants : [];
  for (const person of registrants) {
    const email = clean(person?.email);
    if (!email || !email.includes('@')) continue;
    try {
      await zoomApi(env, `/meetings/${encodeURIComponent(meeting.zoomId)}/registrants`, {
        method: 'POST',
        body: {
          email,
          first_name: clean(person.firstName) || clean(person.name) || 'Guest',
          last_name: clean(person.lastName) || '',
        },
      });
    } catch (err) {
      warnings.push(`Could not add ${email} as a Zoom registrant: ${err?.message || 'unknown error'}`);
    }
  }

  return jsonResponse({ ok: true, meeting, warnings });
}

function base64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createMeetingSdkSignature(env, meetingNumber, role) {
  const sdkKey = clean(env.ZOOM_MEETING_SDK_KEY);
  const sdkSecret = clean(env.ZOOM_MEETING_SDK_SECRET);
  if (!sdkKey || !sdkSecret) {
    throw new ZoomError(
      'In-website meetings are not set up yet. Add the Meeting SDK Key and Secret in the server settings.',
      503
    );
  }
  const mn = String(meetingNumber || '').replace(/\D/g, '');
  if (!mn) throw new ZoomError('A Zoom meeting number is required.', 400);

  const iat = Math.floor(Date.now() / 1000) - 30;
  const exp = iat + 60 * 60 * 2;
  const encoder = new TextEncoder();
  const header = base64Url(
    encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  );
  const payload = base64Url(
    encoder.encode(
      JSON.stringify({
        appKey: sdkKey,
        sdkKey,
        mn,
        role: Number(role) === 1 ? 1 : 0,
        iat,
        exp,
        tokenExp: exp,
      })
    )
  );
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(sdkSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

async function handleMeetingSignature(env, body = {}) {
  const role = Number(body.role) === 1 ? 1 : 0;
  const signature = await createMeetingSdkSignature(env, body.meetingNumber, role);
  let zak = '';
  let warning = '';
  if (role === 1) {
    try {
      const settings = await resolveSettings(env);
      const res = await zoomApi(env, `/users/${encodeURIComponent(settings.userId)}/token?type=zak`);
      zak = res.data?.token || '';
      if (!zak) warning = 'Zoom did not return a host token. Join as a participant instead.';
    } catch (err) {
      warning = `Could not get the host token: ${err?.message || 'unknown error'}. Join as a participant instead.`;
    }
  }
  return jsonResponse({
    ok: true,
    signature,
    sdkKey: clean(env.ZOOM_MEETING_SDK_KEY),
    role,
    zak,
    warning,
  });
}

async function handleZoomRequest({ request, env = {}, pathname = '/api/zoom' }) {
  try {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (/\/webhook\/?$/.test(pathname) || pathname.endsWith('/zoom-webhook')) {
      if (request.method !== 'POST') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
      }
      return await handleZoomWebhook(request, env);
    }

    const url = new URL(request.url);
    if (request.method === 'GET') {
      const action = clean(url.searchParams.get('action')) || 'status';
      const meetingId = clean(url.searchParams.get('meetingId'));

      if (action === 'status') return jsonResponse(await getStatus(env));
      if (action === 'users') {
        const res = await zoomApi(env, '/users?page_size=300');
        return jsonResponse({ ok: true, users: res.data?.users || [] });
      }
      if (action === 'meeting') {
        if (!meetingId) return jsonResponse({ ok: false, error: 'meetingId is required.' }, 400);
        const res = await zoomApi(env, `/meetings/${encodeURIComponent(meetingId)}`);
        return jsonResponse({ ok: true, meeting: publicMeeting(res.data) });
      }
      if (action === 'participants') {
        if (!meetingId) return jsonResponse({ ok: false, error: 'meetingId is required.' }, 400);
        const res = await zoomApi(
          env,
          `/report/meetings/${encodeURIComponent(meetingId)}/participants?page_size=300`
        );
        return jsonResponse({ ok: true, participants: res.data?.participants || [] });
      }
      if (action === 'past_meetings') {
        const res = await zoomApi(env, '/users/me/meetings?type=previous&page_size=60');
        return jsonResponse({ ok: true, meetings: (res.data?.meetings || []).map(publicMeeting) });
      }
      return jsonResponse({ ok: false, error: `Unknown Zoom action "${action}".` }, 400);
    }

    if (request.method === 'POST') {
      const body = await readJson(request);
      const action = clean(body.action);
      if (action === 'connect') return await handleConnect(request, env, body);
      if (action === 'disconnect') return await handleDisconnect(request, env);
      // Every other Zoom mutation requires a signed-in member with Zoom
      // (Teachers & Zoom) access — verified server-side from the token.
      const zoomAuth = await requireZoomUser(request, env);
      if (!zoomAuth.ok) return jsonResponse({ ok: false, error: zoomAuth.error }, zoomAuth.status);
      if (action === 'create_meeting') return await handleCreateMeeting(request, env, body);
      if (action === 'meeting_signature') return await handleMeetingSignature(env, body);
      if (action === 'update_meeting') {
        if (!body.meetingId) return jsonResponse({ ok: false, error: 'meetingId is required.' }, 400);
        await zoomApi(env, `/meetings/${encodeURIComponent(body.meetingId)}`, {
          method: 'PATCH',
          body: buildMeetingPayload(body),
        });
        return jsonResponse({ ok: true, message: 'Zoom meeting updated.' });
      }
      if (action === 'delete_meeting') {
        if (!body.meetingId) return jsonResponse({ ok: false, error: 'meetingId is required.' }, 400);
        const meetingPath = `/meetings/${encodeURIComponent(body.meetingId)}`;
        try {
          await zoomApi(env, meetingPath, { method: 'DELETE' });
        } catch (err) {
          // Zoom refuses to delete a meeting that is still in progress. End it
          // first, then delete, so admins can always clean up a meeting.
          if (String(err?.code) !== '3002') throw err;
          await zoomApi(env, `${meetingPath}/status`, { method: 'PUT', body: { action: 'end' } });
          await zoomApi(env, meetingPath, { method: 'DELETE' });
        }
        return jsonResponse({ ok: true, message: 'Zoom meeting deleted.' });
      }
      if (action === 'add_registrants') {
        if (!body.meetingId) return jsonResponse({ ok: false, error: 'meetingId is required.' }, 400);
        const added = [];
        for (const person of body.registrants || []) {
          const email = clean(person?.email);
          if (!email) continue;
          const res = await zoomApi(
            env,
            `/meetings/${encodeURIComponent(body.meetingId)}/registrants`,
            {
              method: 'POST',
              body: {
                email,
                first_name: clean(person.firstName) || clean(person.name) || 'Guest',
                last_name: clean(person.lastName) || '',
              },
            }
          );
          added.push({ email, registrantId: res.data?.registrant_id || '' });
        }
        return jsonResponse({ ok: true, added });
      }
      return jsonResponse({ ok: false, error: `Unknown Zoom action "${action}".` }, 400);
    }

    return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405);
  } catch (err) {
    return errorResponse(err);
  }
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function storeZoomEvent(env, body) {
  const base = supabaseBase(env);
  if (!base || !clean(env.SUPABASE_SERVICE_ROLE_KEY)) return false;
  const object = body?.payload?.object || {};
  try {
    const res = await fetch(`${base}/rest/v1/zoom_events`, {
      method: 'POST',
      headers: serviceHeaders(env, { Prefer: 'return=minimal' }),
      body: JSON.stringify({
        meeting_id: String(object.id || ''),
        event: String(body.event || ''),
        event_ts: Number(body.event_ts) || null,
        payload: body,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function handleZoomWebhook(request, env) {
  const secret = clean(env.ZOOM_WEBHOOK_SECRET_TOKEN);
  if (!secret) {
    return jsonResponse(
      { ok: false, error: 'Zoom webhook is not configured. Add the Secret Token in Cloudflare.' },
      503
    );
  }

  const raw = await request.text();
  const timestamp = request.headers.get('x-zm-request-timestamp') || '';
  const signature = request.headers.get('x-zm-signature') || '';
  const expected = `v0=${await hmacHex(secret, `v0:${timestamp}:${raw}`)}`;
  if (!signature || signature !== expected) {
    return jsonResponse({ ok: false, error: 'Invalid Zoom webhook signature.' }, 401);
  }

  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body.' }, 400);
  }

  if (body.event === 'endpoint.url_validation') {
    const plainToken = clean(body.payload?.plainToken);
    const encryptedToken = await hmacHex(secret, plainToken);
    return jsonResponse({ plainToken, encryptedToken });
  }

  await storeZoomEvent(env, body);
  return jsonResponse({ ok: true });
}

// Cloudflare Pages Functions compatibility.
export const onRequestGet = (ctx) => handleZoomRequest(ctx);
export const onRequestPost = (ctx) => handleZoomRequest(ctx);
export const onRequestOptions = () => new Response(null, { status: 204, headers: CORS_HEADERS });

export { createMeetingSdkSignature, handleZoomRequest, handleZoomWebhook };
