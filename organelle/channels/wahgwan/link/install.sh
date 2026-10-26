#!/usr/bin/env bash
# Install or update the Wha Gwan link service. Idempotent; run as root after deploying.
#   organelle/channels/wahgwan/link/install.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
prefix=/opt/assimilis-wahgwan-link

id -u assimilis-link >/dev/null 2>&1 || useradd --system --home-dir /var/lib/assimilis-wahgwan-link --shell /usr/sbin/nologin assimilis-link

# Dependencies from the pinned lockfile; no install scripts, no browser download (system Chrome is used).
install -d -m 755 "$prefix"
if ! cmp -s "$here/package-lock.json" "$prefix/package-lock.json"; then
  cp "$here/package.json" "$here/package-lock.json" "$prefix/"
  (cd "$prefix" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
fi
chown -R root:root "$prefix"

# Hermes agent core for client AI turns: the pinned release with its hash-locked dependencies.
repo=$(cd "$here/../../../.." && pwd)
venv=/opt/assimilis-wahgwan-hermes
stamp="$(sha256sum "$repo/runtime/core-requirements.txt" | cut -c1-16)-anthropic-0.87.0"
if [ "$(cat "$venv/.stamp" 2>/dev/null)" != "$stamp" ]; then
  rm -rf "$venv.new"
  "$repo/runtime/hermes-release/pm-runtime/bin/python3" -m venv "$venv.new"
  "$venv.new/bin/python" -m pip install -q --disable-pip-version-check --require-hashes --no-deps -r "$repo/runtime/core-requirements.txt"
  "$venv.new/bin/python" -m pip install -q --disable-pip-version-check anthropic==0.87.0
  echo "$stamp" > "$venv.new/.stamp"
  rm -rf "$venv" && mv "$venv.new" "$venv"
fi
chown -R root:root "$venv"

install -m 644 "$here/deploy/assimilis-wahgwan-link.service" /etc/systemd/system/assimilis-wahgwan-link.service
install -m 644 "$here/deploy/assimilis-owner-agent.service" /etc/systemd/system/assimilis-owner-agent.service
install -m 644 "$here/deploy/assimilis-parallel.service" /etc/systemd/system/assimilis-parallel.service
# Document, spreadsheet and slide libraries for the agents' skills (Assimilis runtime).
"$venv/bin/python" -m pip install -q --disable-pip-version-check python-docx openpyxl python-pptx pypdf reportlab >/dev/null
# Hermes optional tools for client agents, at the versions Hermes pins: MCP, web search backends,
# image/video generation, voices, YouTube transcripts, plus the AgentMail SDK. A constraints file
# from the current environment keeps everything already installed exactly as it is.
"$venv/bin/python" -m pip freeze --exclude-editable > /tmp/assimilis-constraints.txt
"$venv/bin/python" -m pip install -q --disable-pip-version-check -c /tmp/assimilis-constraints.txt \
  mcp==2.0.0 httpx2==2.12.0 starlette==1.3.1 exa-py==2.10.2 firecrawl-py==4.17.0 parallel-web==0.4.2 ddgs==9.16.0 \
  fal-client==0.13.1 edge-tts==7.2.7 elevenlabs==1.59.0 youtube-transcript-api==1.2.4 agentmail==2.0.18 >/dev/null
rm -f /tmp/assimilis-constraints.txt
# Command-line tools skills call (read-only inside the sandboxes): AgentMail CLI, MCP helper.
install -d -m 755 /opt/assimilis-tools/node
npm install -g --silent --no-fund --no-audit --prefix /opt/assimilis-tools/node agentmail-cli@1.9.0 mcporter@0.14.3 >/dev/null
# Google Workspace skill (Gmail, Calendar, Drive, Docs, Sheets, Slides): the versions Hermes pins.
"$venv/bin/python" -m pip install -q --disable-pip-version-check google-api-python-client==2.194.0 google-auth==2.55.1 \
  google-auth-oauthlib==1.3.1 google-auth-httplib2==0.3.1 >/dev/null
install -d -m 755 /etc/systemd/system/assimilis-accounts.service.d
{ cat "$here/deploy/accounts-link.conf"; echo "Environment=ASSIMILIS_WAHGWAN_LINK_UID=$(id -u assimilis-link)"; } > /etc/systemd/system/assimilis-accounts.service.d/wahgwan-link.conf
chmod 644 /etc/systemd/system/assimilis-accounts.service.d/wahgwan-link.conf
# The owner agents' send tool (root only; it talks to the bridge's private spool).
printf '#!/bin/sh\nexec /usr/bin/python3 -I %s/controlplane/assimilis_send.py "$@"\n' "$repo" > /usr/local/bin/assimilis-send
chmod 700 /usr/local/bin/assimilis-send
# The owner agents' HES tool (same spool; the accounts service decides what it may do).
printf '#!/bin/sh\nexec /usr/bin/python3 -I %s/controlplane/assimilis_hes.py "$@"\n' "$repo" > /usr/local/bin/assimilis-hes
chmod 700 /usr/local/bin/assimilis-hes
systemctl daemon-reload
systemctl restart assimilis-accounts
systemctl enable --now assimilis-wahgwan-link assimilis-owner-agent assimilis-parallel
systemctl restart assimilis-wahgwan-link assimilis-owner-agent assimilis-parallel
echo "link service installed: systemctl status assimilis-wahgwan-link"
