import React, { useEffect, useRef, useState } from 'react';
import ZoomMtgEmbedded from '@zoom/meetingsdk/embedded';
import {
  AlertTriangle,
  ExternalLink,
  LoaderCircle,
  ShieldCheck,
  UserRound,
  Video,
  X,
} from 'lucide-react';
import { fmtTime, prettyDate } from '../lib/constants.js';
import { getZoomMeetingSignature } from '../lib/zoom.js';
import { Badge, Button, useBodyScrollLock } from './ui.jsx';

const fieldCls =
  'h-9 w-full rounded-lg border border-white/15 bg-white/10 px-3 text-xs text-white outline-0 transition placeholder:text-white/40 focus:border-white/40 focus:ring-2 focus:ring-white/10';

/**
 * In-website Zoom meeting room (Zoom Meeting SDK - Component View).
 * Requires ZOOM_MEETING_SDK_KEY / ZOOM_MEETING_SDK_SECRET on the server.
 */
export function ZoomRoom({ meeting, member, onClose }) {
  const containerRef = useRef(null);
  const clientRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [role, setRole] = useState(0);
  const [displayName, setDisplayName] = useState(
    member?.name || member?.email || 'SYB Academy User'
  );
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  useBodyScrollLock(true);

  useEffect(() => {
    if (!started) return undefined;
    let cancelled = false;
    setPhase('joining');
    setError('');
    setWarning('');

    (async () => {
      try {
        if (!meeting?.zoomId) throw new Error('This meeting has no Zoom meeting number yet.');
        const auth = await getZoomMeetingSignature({
          meetingNumber: String(meeting.zoomId),
          role,
        });
        if (cancelled) return;
        if (auth.warning) setWarning(auth.warning);

        const client = ZoomMtgEmbedded.createClient();
        clientRef.current = client;
        await client.init({
          zoomAppRoot: containerRef.current,
          language: 'en-US',
          patchJsMedia: true,
        });
        if (cancelled) return;
        await client.join({
          signature: auth.signature,
          meetingNumber: String(meeting.zoomId),
          password: meeting.password || '',
          userName: displayName || 'SYB Academy User',
          userEmail: member?.email || '',
          ...(role === 1 && auth.zak ? { zak: auth.zak } : {}),
        });
        if (!cancelled) setPhase('joined');
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Could not join the Zoom meeting.');
          setPhase('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      const client = clientRef.current;
      clientRef.current = null;
      if (client) {
        try {
          client.leaveMeeting?.();
        } catch {
          // Ignore - the meeting may already be closed.
        }
        try {
          client.destroyClient?.();
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
    // The room joins once per start; closing the room remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#0b1220] text-white">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 sm:px-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Video size={15} className="text-[#8ee3c1]" />
            <h2 className="font-display text-sm font-bold">
              {meeting?.topic || 'Zoom meeting'}
            </h2>
            {meeting?.studentName && <Badge status="Class">{meeting.studentName}</Badge>}
          </div>
          <p className="mt-0.5 text-[11px] text-white/60">
            {meeting?.date ? prettyDate(meeting.date) : 'Today'}
            {meeting?.time ? ` · ${fmtTime(meeting.time)}` : ''}
            {meeting?.teacher ? ` · ${meeting.teacher}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {meeting?.joinUrl && (
            <a
              href={meeting.joinUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
            >
              <ExternalLink size={13} /> Open in Zoom
            </a>
          )}
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg border border-white/15 bg-white/5 text-white transition hover:bg-white/10"
            aria-label="Close meeting room"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {!started ? (
          <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center px-4 py-8">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#8ee3c1]">
                <ShieldCheck size={14} /> Join inside the academy website
              </div>
              <h3 className="mt-2 font-display text-lg font-extrabold">
                {meeting?.topic || 'Zoom meeting'}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Join the class with video, audio and in-meeting chat without leaving this website.
                Use “Start as host” only when you are the assigned teacher or the academy admin.
              </p>

              <div className="mt-5 space-y-3">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold text-white/70">
                    Your display name
                  </label>
                  <input
                    className={fieldCls}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Name shown in the meeting"
                  />
                </div>
                <div>
                  <span className="mb-1.5 block text-[11px] font-semibold text-white/70">
                    Join as
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {[
                      [0, 'Participant', 'Join the class as a student or guest'],
                      [1, 'Host', 'Start the meeting as the teacher or admin'],
                    ].map(([value, label, hint]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRole(value)}
                        className={`rounded-xl border px-3 py-2.5 text-left transition ${
                          role === value
                            ? 'border-[#8ee3c1] bg-[#8ee3c1]/10'
                            : 'border-white/15 bg-white/5 hover:border-white/30'
                        }`}
                      >
                        <b className="block text-xs text-white">{label}</b>
                        <span className="mt-0.5 block text-[11px] text-white/55">{hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  onClick={() => setStarted(true)}
                  disabled={!displayName.trim()}
                >
                  <Video size={15} /> {role === 1 ? 'Start meeting' : 'Join meeting'}
                </Button>
                <Button variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={onClose}>
                  Cancel
                </Button>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-white/40">
                If the meeting has not started yet, waiting-room rules still apply. If you are not
                the assigned teacher, join as a participant.
              </p>
            </div>
          </div>
        ) : (
          <div className="relative min-h-[70vh]">
            {(phase === 'joining' || phase === 'error') && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-[#0b1220] px-4">
                {phase === 'joining' ? (
                  <div className="text-center">
                    <LoaderCircle size={26} className="mx-auto animate-spin text-[#8ee3c1]" />
                    <p className="mt-2 text-xs text-white/70">Connecting to Zoom…</p>
                  </div>
                ) : (
                  <div className="max-w-md rounded-xl border border-red-400/25 bg-red-400/10 p-4 text-center">
                    <AlertTriangle size={22} className="mx-auto text-red-300" />
                    <p className="mt-2 text-sm font-semibold">Could not join the meeting</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/65">{error}</p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setStarted(false);
                          setPhase('idle');
                        }}
                      >
                        Try again
                      </Button>
                      {meeting?.joinUrl && (
                        <a
                          href={meeting.joinUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 px-2.5 text-xs font-semibold text-white"
                        >
                          <ExternalLink size={13} /> Open in Zoom
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            {warning && phase === 'joined' && (
              <div className="border-b border-amber-300/20 bg-amber-300/10 px-3 py-1.5 text-[11px] text-amber-100">
                {warning}
              </div>
            )}
            <div ref={containerRef} className="min-h-[70vh] w-full" />
          </div>
        )}
      </div>
    </div>
  );
}
