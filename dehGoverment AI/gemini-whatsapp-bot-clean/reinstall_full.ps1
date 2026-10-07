Write-Host "=== Starting full clean & install (SSL bypass) ==="
$proj = "C:\Users\shaki\Desktop\dehGoverment AI\gemini-whatsapp-bot-clean"
Set-Location $proj
# Remove any existing node_modules and lockfile
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue
# Clean npm cache
npm cache clean --force
# Configure npm to ignore SSL and use plain http registry
npm config set strict-ssl false
npm config set registry http://registry.npmjs.org/
# Set env vars to skip heavy optional downloads
$env:PUPPETEER_SKIP_DOWNLOAD = "true"
$env:NODE_OPTIONS = "--use-system-ca"
# Install all dependencies
npm install --legacy-peer-deps | Tee-Object -FilePath .\install_full.log
Write-Host "=== Install finished – see install_full.log ==="
