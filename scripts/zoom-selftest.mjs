// Self-test for the Zoom integration (no Zoom credentials needed).
// Run: node scripts/zoom-selftest.mjs
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  createMeetingSdkSignature,
  handleZoomRequest,
  handleZoomWebhook,
} from '../functions/api/zoom.js';
import {
  applyZoomAttendance,
  buildZoomInviteText,
  participantsFromEvents,
  pktDateTimeToIso,
  reconcileZoomEvents,
} from '../src/lib/zoom.js';
import { describeAiAction, executeAiAction } from '../src/lib/aiEngine.js';

async function testBackendStatus() {
  const request = new Request('http://localhost/api/zoom?action=status');
  const res = await handleZoomRequest({ request, env: {}, pathname: '/api/zoom' });
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.configured, false);
  console.log('ok - backend status without credentials');
}

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function testWebhookValidation() {
  const secret = 'test-webhook-secret';
  const raw = JSON.stringify({
    event: 'endpoint.url_validation',
    payload: { plainToken: 'plain-token-123' },
    event_ts: 123,
  });
  const timestamp = '1700000000';
  const signature = `v0=${await hmacHex(secret, `v0:${timestamp}:${raw}`)}`;
  const request = new Request('http://localhost/api/zoom/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-zm-request-timestamp': timestamp,
      'x-zm-signature': signature,
    },
    body: raw,
  });
  const res = await handleZoomWebhook(request, { ZOOM_WEBHOOK_SECRET_TOKEN: secret });
  const json = await res.json();
  assert.equal(res.status, 200);
  assert.equal(json.plainToken, 'plain-token-123');
  assert.equal(json.encryptedToken, await hmacHex(secret, 'plain-token-123'));
  console.log('ok - webhook signature + URL validation');

  const bad = new Request('http://localhost/api/zoom/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-zm-request-timestamp': timestamp,
      'x-zm-signature': 'v0=wrong',
    },
    body: raw,
  });
  const badRes = await handleZoomWebhook(bad, { ZOOM_WEBHOOK_SECRET_TOKEN: secret });
  assert.equal(badRes.status, 401);
  console.log('ok - webhook rejects a bad signature');
}

function testClientHelpers() {
  assert.equal(pktDateTimeToIso('2026-12-12', '17:30'), '2026-12-12T12:30:00.000Z');
  const text = buildZoomInviteText({
    recipientName: 'Ali Khan',
    role: 'Student',
    topic: 'Class - Ali Khan',
    date: '2026-12-12',
    time: '17:30',
    joinUrl: 'https://zoom.us/j/123',
    password: 'abc',
    meetingId: '123',
  });
  assert.match(text, /Ali Khan/);
  assert.match(text, /https:\/\/zoom\.us\/j\/123/);
  assert.match(text, /17:30 PKT/);
  console.log('ok - invite text + PKT time conversion');
}

function testAttendanceReconcile() {
  const data = {
    version: 5,
    students: [
      { id: 'P1', name: 'Ali Khan', teacher: 'Ustad Bilal', zoom: 'ali@example.com', whatsapp: '03001234567' },
    ],
    teachers: [{ id: 'T1', name: 'Ustad Bilal', zoom: 'bilal@example.com' }],
    demos: [],
    sessions: [
      {
        id: 'S1',
        student: 'P1',
        name: 'Ali Khan',
        teacher: 'Ustad Bilal',
        date: '2026-12-12',
        time: '17:00',
        studentMark: '',
        teacherMark: '',
      },
    ],
    zoomMeetings: [
      {
        id: 'ZM-1',
        zoomId: '123456',
        kind: 'Class',
        studentId: 'P1',
        studentName: 'Ali Khan',
        teacher: 'Ustad Bilal',
        date: '2026-12-12',
        time: '17:00',
        duration: 30,
        attendanceApplied: false,
      },
    ],
  };

  const join = new Date(Date.now() - 40 * 60000).toISOString();
  const leave = new Date(Date.now() - 5 * 60000).toISOString();
  const rows = [
    {
      meeting_id: '123456',
      event: 'meeting.participant_joined',
      payload: {
        payload: {
          object: {
            participant: {
              id: 'u1',
              user_name: 'Ustad Bilal',
              email: 'bilal@example.com',
              join_time: join,
            },
          },
        },
      },
    },
    {
      meeting_id: '123456',
      event: 'meeting.participant_joined',
      payload: {
        payload: {
          object: {
            participant: {
              id: 'u2',
              user_name: 'Ali Khan',
              email: 'ali@example.com',
              join_time: join,
            },
          },
        },
      },
    },
    {
      meeting_id: '123456',
      event: 'meeting.participant_left',
      payload: {
        payload: {
          object: {
            participant: { id: 'u2', user_name: 'Ali Khan', leave_time: leave },
          },
        },
      },
    },
    {
      meeting_id: '123456',
      event: 'meeting.ended',
      payload: { payload: { object: { end_time: leave } } },
    },
  ];

  const parsed = participantsFromEvents(rows);
  assert.equal(parsed.participants.length, 2);
  const res = reconcileZoomEvents(data, rows);
  assert.equal(res.applied.length, 1, res.applied.join(' '));
  const session = res.data.sessions.find((s) => s.id === 'S1');
  assert.equal(session.studentMark, 'Present');
  assert.equal(session.teacherMark, 'Present');
  assert.equal(session.conducted, true);
  assert.equal(res.data.zoomMeetings[0].attendanceApplied, true);
  console.log('ok - auto attendance after both joined 5+ minutes');

  const waiting = applyZoomAttendance(data, data.zoomMeetings[0], parsed.participants.slice(0, 1));
  assert.equal(waiting.ok, false);
  console.log('ok - attendance waits when only one person joined');
}

function testAgentActions() {
  const data = {
    version: 5,
    demos: [
      { id: 'D1', name: 'Hira Ahmed', date: '2026-12-12', time: '17:00', teacher: 'Ustad Bilal' },
    ],
    students: [],
    teachers: [{ id: 'T1', name: 'Ustad Bilal', zoom: 'bilal@example.com' }],
    zoomMeetings: [],
    sessions: [],
  };
  const action = {
    action: 'create_zoom_meeting',
    kind: 'Demo',
    demoId: 'D1',
    teacher: 'Ustad Bilal',
    date: '2026-12-12',
    time: '17:00',
    duration: 30,
    sendLinks: true,
  };
  const description = describeAiAction(action, data).join(' ');
  assert.match(description, /Hira Ahmed/);
  assert.match(description, /Ustad Bilal/);
  const res = executeAiAction(action, data);
  assert.equal(res.ok, true, res.summary);
  assert.equal(res.sideEffects[0].type, 'create_zoom_meeting');
  assert.equal(res.sideEffects[0].payload.demoId, 'D1');

  const withMeeting = {
    ...data,
    zoomMeetings: [
      {
        id: 'ZM-1',
        zoomId: '123456',
        topic: 'Demo Class - Hira Ahmed',
        kind: 'Demo',
        demoId: 'D1',
        studentName: 'Hira Ahmed',
        teacher: 'Ustad Bilal',
        joinUrl: 'https://zoom.us/j/123456',
        date: '2026-12-12',
        time: '17:00',
      },
    ],
  };
  const updated = executeAiAction(
    { action: 'update_zoom_meeting', meetingId: 'ZM-1', patch: { time: '18:00' } },
    withMeeting
  );
  assert.equal(updated.ok, true, updated.summary);
  assert.equal(updated.sideEffect.type, 'update_zoom_meeting');
  const deleted = executeAiAction({ action: 'delete_zoom_meeting', meetingId: 'ZM-1' }, withMeeting);
  assert.equal(deleted.ok, true, deleted.summary);
  assert.equal(deleted.sideEffect.type, 'delete_zoom_meeting');
  console.log('ok - agent create/update/delete Zoom actions + descriptions');
}

async function testMeetingSdkSignature() {
  const env = { ZOOM_MEETING_SDK_KEY: 'test-sdk-key', ZOOM_MEETING_SDK_SECRET: 'test-sdk-secret' };
  const signature = await createMeetingSdkSignature(env, '123 456 789', 0);
  const [header, payload, sig] = signature.split('.');
  assert.equal(signature.split('.').length, 3);
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  assert.equal(decoded.mn, '123456789');
  assert.equal(decoded.role, 0);
  assert.equal(decoded.sdkKey, 'test-sdk-key');
  assert.equal(
    sig,
    createHmac('sha256', 'test-sdk-secret').update(`${header}.${payload}`).digest('base64url')
  );
  await assert.rejects(() => createMeetingSdkSignature({}, '123', 0));
  console.log('ok - Meeting SDK JWT signature');
}

await testBackendStatus();
await testWebhookValidation();
await testMeetingSdkSignature();
testClientHelpers();
testAttendanceReconcile();
testAgentActions();
console.log('\nAll Zoom self-tests passed.');
