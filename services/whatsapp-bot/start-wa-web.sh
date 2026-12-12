#!/bin/bash
# SYB Hedayat - real WhatsApp Web inside Chrome on Oracle VM, exposed over noVNC.
set -u
export DISPLAY=:99
pkill -f 'Xvfb :99' >/dev/null 2>&1 || true
pkill -f 'x11vnc' >/dev/null 2>&1 || true
pkill -f 'websockify.*6080' >/dev/null 2>&1 || true
pkill -f 'wa-web-chrome' >/dev/null 2>&1 || true
sleep 1
Xvfb :99 -screen 0 1360x820x24 -nolisten tcp >/tmp/wa-xvfb.log 2>&1 &
sleep 1
fluxbox >/tmp/wa-fluxbox.log 2>&1 &
google-chrome --no-sandbox --disable-dev-shm-usage --disable-gpu --disable-software-rasterizer --disable-extensions --no-first-run --no-default-browser-check --user-data-dir=/home/ubuntu/.wa-web-chrome --window-size=1340,780 --window-position=0,0 --app=https://web.whatsapp.com >/tmp/wa-chrome.log 2>&1 &
sleep 6
x11vnc -display :99 -forever -nopw -listen 0.0.0.0 -rfbport 5900 -shared -bg -o /tmp/wa-x11vnc.log
websockify --web=/usr/share/novnc 0.0.0.0:6080 127.0.0.1:5900 >/tmp/wa-websockify.log 2>&1 &
echo "WhatsApp Web noVNC ready on port 6080"
