#!/usr/bin/env bash
# Cloud Environment Setup Script for ElevEden / Burmonte Bot
# Pre-installs all Linux Chromium & Puppeteer libraries needed for headless operation

set -e

echo "============================================================"
echo " ElevEden Cloud Environment Setup (Linux / Docker / VPS)    "
echo "============================================================"

if command -v apt-get >/dev/null 2>&1; then
  echo "--> Detected Debian/Ubuntu environment. Installing browser libraries..."
  sudo apt-get update -y || apt-get update -y
  sudo apt-get install -y \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libc6 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libexpat1 \
    libfontconfig1 \
    libgbm1 \
    libgcc1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libstdc++6 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    lsb-release \
    wget \
    xdg-utils \
    chromium-browser || sudo apt-get install -y chromium || true

  echo "--> System dependencies successfully installed!"
else
  echo "--> Non-apt environment detected. Ensure Chromium or Google Chrome is installed."
fi

# Detect Chromium path
if [ -f "/usr/bin/chromium-browser" ]; then
  export PUPPETEER_EXECUTABLE_PATH="/usr/bin/chromium-browser"
elif [ -f "/usr/bin/chromium" ]; then
  export PUPPETEER_EXECUTABLE_PATH="/usr/bin/chromium"
elif [ -f "/usr/bin/google-chrome-stable" ]; then
  export PUPPETEER_EXECUTABLE_PATH="/usr/bin/google-chrome-stable"
fi

echo "--> PUPPETEER_EXECUTABLE_PATH is set to: ${PUPPETEER_EXECUTABLE_PATH:-bundled}"
echo "============================================================"
echo " Cloud environment ready. You can now start the bot:        "
echo "   npm start                                               "
echo "   npm run pair <phone_number>                             "
echo "============================================================"
