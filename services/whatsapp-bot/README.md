# WhatsApp AI Bot (SYB Hedayat Academy)

This folder contains the **separate WhatsApp bot service**. It runs on the Oracle VM (24/7) and is **not** deployed on Cloudflare Pages.

## Why separate
Cloudflare Pages hosts the website (static + Pages Functions). WhatsApp (Baileys) needs a persistent Node process + WebSocket + session files, so it runs on the Oracle VM.

## What it does now
- WhatsApp QR login + session persistence
- AI auto-replies (ZenMux free models) in English, Roman Urdu or Urdu, matching the sender
- Reads the old messages of the same chat before replying, and knows who is writing
  (enrolled student, demo student, lead, teacher, staff or a brand-new lead) from the
  academy records, replying to each one differently
- New leads get the full intro (academy, courses, free first demo, fee plans); teachers
  looking for a job are told classes are for students and asked to share a CV
- Books free demos (name, course, date, PKT time), saves them to Supabase and alerts the
  admin numbers on WhatsApp; conflicts or unclear dates are flagged to the admin
- A shared message queue answers every incoming message - a burst of 100 messages is
  processed one by one, in order per chat, and nothing is dropped
- Never shares internal numbers (student/teacher counts, fees paid by others)
- Web dashboard/API (`/api/status`, `/api/events`, `/api/logout`, `/api/send`)

## Dashboard (the bot's own web page)
- Tabs: **Overview** (QR login, health, message queue, team takeover, bot details),
  **Messages** (search + direction/chat filters, manual send), **Demo bookings**,
  **Logs** (level filter, search, copy, download) and **Settings**.
- Light and dark theme, live updates, and a clear empty/error state for every card.
- **Team takeover**: replying by hand from the website Inbox pauses the bot in that
  chat for 30 minutes (a chat can also be paused/resumed from the dashboard), so the
  bot never answers over a person.
- **Runtime settings** from the dashboard: admin alert numbers and the reply delay
  (saved in `DATA_DIR/runtime-settings.json`; the `.env` values stay the fallback).
- Optional protection: set `BOT_DASHBOARD_TOKEN` to require an access token on the
  dashboard API (the website sends `VITE_WHATSAPP_BOT_TOKEN` when configured).
- Optional working hours (`BUSINESS_HOURS_START` / `BUSINESS_HOURS_END`, PKT): outside
  them the bot still replies but tells the person the team confirms details in hours.

## Tests
```bash
cd services/whatsapp-bot
npm test
```

## Local run
```bash
cd services/whatsapp-bot
npm install
cp .env.example .env   # fill keys
npm start
```

## Oracle VM (already deployed)
- Host: `ubuntu@140.245.2.93`
- Path: `~/whatsapp-ai-bot`
- Container: `whatsapp-ai-bot` (port 3000)
- Volume: `~/whatsapp-ai-bot/auth_info_baileys:/app/auth_info_baileys`

Update code on server (manual, safe):
```bash
# from your PC
scp -i <key> -r services/whatsapp-bot/* ubuntu@140.245.2.93:~/whatsapp-ai-bot/
ssh -i <key> ubuntu@140.245.2.93 "cd ~/whatsapp-ai-bot && sudo docker build -t whatsapp-ai-bot . && sudo docker rm -f whatsapp-ai-bot || true && sudo docker run -d --name whatsapp-ai-bot --restart unless-stopped -p 3000:3000 -v ~/whatsapp-ai-bot/auth_info_baileys:/app/auth_info_baileys whatsapp-ai-bot"
```

## Website integration
- The SYB Desk website shows this bot under **WhatsApp Bot** (sidebar).
- In dev: Vite proxies `/api/whatsapp/*` -> `http://140.245.2.93:3000/*`.
- In prod (Cloudflare): `worker/index.js` proxies `/api/whatsapp/*` to `WHATSAPP_BOT_URL` (env/var). Set `WHATSAPP_BOT_URL` in Cloudflare if the IP changes.

## Next (to implement)
- SYB business prompt (academy tone) + lead capture
- Demo booking flow + write to Supabase (or call website API)
- Admin WhatsApp alerts on new demo/lead
- Zoom install reminder + class reminders (scheduled)
- Voice-note + image understanding (model/tooling upgrade)
