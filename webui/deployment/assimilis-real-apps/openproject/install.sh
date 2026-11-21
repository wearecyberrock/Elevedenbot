#!/usr/bin/env bash
# Installs the real OpenProject (GPL-3.0) natively from its official package, no Docker (owner, 2026-11-21: "use the
# actual GUI"). Its own program: no OpenProject code is copied into Assimilis. Run as root on the VPS (Ubuntu 24.04).
# OpenProject then answers on 127.0.0.1:6000 under /openproject; nginx-openproject.conf puts it at
# https://elevedenbot.tech/openproject/, behind the owner gate. NOT tested in the build session (its installer could
# not run there); follow its output.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}

curl -fsSL https://dl.packager.io/srv/opf/openproject/key | gpg --dearmor > /etc/apt/trusted.gpg.d/packager-io.gpg
curl -fsSL -o /etc/apt/sources.list.d/openproject.list https://dl.packager.io/srv/opf/openproject/stable/15/installer/ubuntu/24.04.repo
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y openproject

# Non-interactive answers for its own installer: its own PostgreSQL and memcached; no web server of its own (Assimilis's
# nginx is in front); served under /openproject on this host, over HTTPS.
install -d /etc/openproject
cat > /etc/openproject/installer.dat <<DAT
openproject/edition default
postgres/autoinstall install
postgres/db_host 127.0.0.1
server/autoinstall skip
server/hostname ${HOST}
server/server_path_prefix /openproject
server/ssl yes
repositories/svn-install skip
repositories/git-install skip
smtp/autoinstall skip
memcached/autoinstall install
openproject/default_language en
DAT
openproject configure
openproject config:set OPENPROJECT_HTTPS=true OPENPROJECT_HOST__NAME="${HOST}" OPENPROJECT_RAILS__RELATIVE__URL__ROOT=/openproject
systemctl restart openproject

echo "Installed OpenProject. Add nginx-openproject.conf to the main site (see README.md), then open the Projects tab."
echo "First sign-in: admin / admin; OpenProject asks for a new password at once."
