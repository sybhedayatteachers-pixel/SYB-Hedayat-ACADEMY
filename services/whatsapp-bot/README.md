# WhatsApp AI Bot (SYB Hedayat Academy)

This folder contains the **separate WhatsApp bot service**. It runs on the Oracle VM (24/7) and is **not** deployed on Cloudflare Pages.

## Why separate
Cloudflare Pages hosts the website (static + Pages Functions). WhatsApp (Baileys) needs a persistent Node process + WebSocket + session files, so it runs on the Oracle VM.

## What it does now
- WhatsApp QR login + session persistence
- AI auto-replies (ZenMux free models)
- Web dashboard/API (`/api/status`, `/api/events`, `/api/logout`, `/api/send`)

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
