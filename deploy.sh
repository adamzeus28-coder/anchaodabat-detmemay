#!/bin/bash
set -e

echo "════════════════════════════════════════"
echo "  ZEUSS BACCARAT - DEPLOY SCRIPT"
echo "════════════════════════════════════════"

# 1. Cài dependencies
echo ""
echo "[1/4] Cài đặt dependencies..."
npm install

# 2. Login Cloudflare
echo ""
echo "[2/4] Đăng nhập Cloudflare..."
npx wrangler login

# 3. Deploy Worker
echo ""
echo "[3/4] Deploy Worker..."
DEPLOY_OUT=$(npx wrangler deploy 2>&1)
echo "$DEPLOY_OUT"

# Lấy URL Worker
WORKER_URL=$(echo "$DEPLOY_OUT" | grep -oE 'https://[a-zA-Z0-9._-]+\.workers\.dev' | head -1)
if [ -z "$WORKER_URL" ]; then
    echo "❌ Không lấy được URL Worker!"
    exit 1
fi

echo ""
echo "✅ Worker URL: $WORKER_URL"

# 4. Cập nhật URL vào index.html
echo ""
echo "[4/4] Cập nhật URL Worker vào index.html..."
if [ -f index.html ]; then
    sed -i "s|https://zeuss-baccarat-proxy.YOUR-SUBDOMAIN.workers.dev|$WORKER_URL|g" index.html
    echo "✅ Đã cập nhật URL vào index.html"
else
    echo "⚠️  Không tìm thấy index.html"
fi

echo ""
echo "════════════════════════════════════════"
echo "  DEPLOY HOÀN TẤT!"
echo "════════════════════════════════════════"
echo ""
echo "Chạy tiếp:"
echo "  Terminal 1: npm run serve"
echo "  Terminal 2: cloudflared tunnel --url http://localhost:8080"
echo ""
echo "Hoặc kiểm tra Worker:"
echo "  curl $WORKER_URL/health"
echo ""
