#!/bin/bash
# One-shot recovery: add swap, free the VM, rebuild and restart the WhatsApp bot.
echo "=== swap ==="
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile 2>/dev/null || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
free -h | head -3

echo "=== stop wa-web while building ==="
sudo systemctl stop wa-web.service 2>/dev/null || true
pkill -f "docker build" 2>/dev/null || true
sleep 2

echo "=== build bot ==="
cd /home/ubuntu/whatsapp-ai-bot || exit 1
sudo docker build -t whatsapp-ai-bot . || { echo "BUILD FAILED"; exit 1; }

echo "=== restart bot ==="
sudo docker rm -f whatsapp-ai-bot >/dev/null 2>&1 || true
sudo docker run -d --name whatsapp-ai-bot --restart unless-stopped --env-file ./.env -p 3000:3000 -v /home/ubuntu/whatsapp-ai-bot/auth_info_baileys:/app/auth_info_baileys -v /home/ubuntu/whatsapp-ai-bot/data:/app/data whatsapp-ai-bot >/dev/null
sleep 8
sudo docker ps --format 'table {{.Names}}\t{{.Status}}'

echo "=== chats ==="
curl -s -m 10 localhost:3000/api/chats | head -c 300
echo
echo "=== logs ==="
sudo docker logs --tail 10 whatsapp-ai-bot 2>&1

echo "=== restart wa-web ==="
sudo systemctl start wa-web.service 2>/dev/null || true
sleep 2
sudo systemctl is-active wa-web.service
free -h | head -3
uptime
