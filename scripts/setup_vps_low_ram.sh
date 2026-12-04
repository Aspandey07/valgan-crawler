#!/usr/bin/env bash
set -e

echo "=========================================================="
echo "🚀 TradeOS Executive Tender Platform - Ubuntu VPS Deployment"
echo "⚡ Optimization: High Performance & Minimal RAM Footprint"
echo "=========================================================="

# 1. System Update & Dependencies
apt-get update -y
apt-get install -y curl wget git build-essential htop ufw

# 2. Configure 2GB Swap Space to keep physical RAM 100% free
if [ ! -f /swapfile ]; then
    echo "⚙️ Creating 2GB Swapfile for low-RAM stability..."
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    sysctl vm.swappiness=10
    echo 'vm.swappiness=10' >> /etc/sysctl.conf
    echo "✅ Swap active (swappiness=10)."
else
    echo "ℹ️ Swapfile already exists."
fi

# 3. Install Node.js 20 LTS if missing
if ! command -v node &> /dev/null; then
    echo "📦 Installing Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
fi
echo "Node Version: $(node -v)"
echo "NPM Version: $(npm -v)"

# 4. Install PM2 Process Manager globally
if ! command -v pm2 &> /dev/null; then
    echo "📦 Installing PM2 process manager..."
    npm install -g pm2
fi

# 5. Project Directory Setup
APP_DIR="/var/www/tradeos"
mkdir -p "$APP_DIR"
cd "$APP_DIR"

# Link or copy existing tradeos2 crawlers & datasets if not present
if [ ! -d "$APP_DIR/tradeos2" ] && [ -d "/home/tradeos_runner/tradeos2" ]; then
    echo "⚡ Copying existing tradeos2 dataset from /home/tradeos_runner/tradeos2..."
    cp -r /home/tradeos_runner/tradeos2 "$APP_DIR/tradeos2"
fi

# Create nested compatibility symlink so both tradeos2/tradeos2 and tradeos2 paths work
if [ -d "$APP_DIR/tradeos2" ] && [ ! -d "$APP_DIR/tradeos2/tradeos2" ]; then
    mkdir -p "$APP_DIR/tradeos2/tradeos2"
    ln -s "$APP_DIR/tradeos2/php_crawler_module" "$APP_DIR/tradeos2/tradeos2/php_crawler_module" 2>/dev/null || true
fi

echo "📂 Installing npm production dependencies..."
npm install --omit=dev --no-audit --no-fund

# 6. Merge & Deduplicate existing tenders found on the VPS
echo "🔄 Scanning and merging all existing tender datasets on VPS..."
node scripts/merge_and_dedup_tenders.js

# 7. Configure Firewall (Port 5050 & 22)
ufw allow 22/tcp || true
ufw allow 5050/tcp || true
ufw --force enable || true

# 8. Start Service via PM2 with memory limit (Max 300MB per process)
echo "🚀 Starting TradeOS Engine under PM2 (Low-RAM mode)..."
pm2 delete tradeos 2>/dev/null || true

# Run with V8 max old space limit of 512MB to strictly cap RAM usage
NODE_OPTIONS="--max-old-space-size=512" pm2 start server.js --name "tradeos" \
    --max-memory-restart 350M \
    --time \
    --log /var/log/tradeos.log

pm2 save
pm2 startup systemd -u root --hp /root || true

echo "=========================================================="
echo "🎉 TradeOS Deployed Successfully!"
echo "🌐 Platform URL: http://$(curl -s ifconfig.me):5050"
echo "📊 Memory Status:"
free -h
echo "=========================================================="
