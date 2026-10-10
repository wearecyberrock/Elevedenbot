Write-Host "=== Starting clean reinstall (full) ==="
$proj = "C:\Users\shaki\Desktop\dehGoverment AI\gemini-whatsapp-bot-clean"
Set-Location $proj

# Remove node_modules and lockfile
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue

# Clean npm cache
npm cache clean --force

# Use HTTPS registry and disable strict SSL (bypass certs)
npm config set registry https://registry.npmjs.org/
npm config set strict-ssl false

# Environment flags to avoid heavyweight downloads
$env:PUPPETEER_SKIP_DOWNLOAD = "true"
$env:NODE_OPTIONS = "--use-system-ca"

# Install all deps, capture full log
npm install --legacy-peer-deps | Tee-Object -FilePath .\install_full.log

Write-Host "=== Reinstall complete - see install_full.log ==="
