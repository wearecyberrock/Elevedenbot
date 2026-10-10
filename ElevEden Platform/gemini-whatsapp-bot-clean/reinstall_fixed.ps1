Write-Host "=== Starting clean reinstall (SSL bypass) ==="
$proj = "C:\Users\shaki\Desktop\dehGoverment AI\gemini-whatsapp-bot-clean"
Set-Location $proj

# Remove any existing node_modules and lockfile – ignore errors
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue

# Clean npm cache
npm cache clean --force

# Use HTTPS registry and relax SSL verification (bypass cert issues)
npm config set registry https://registry.npmjs.org/
npm config set strict-ssl false

# Skip heavy optional downloads (puppeteer, etc.)
$env:PUPPETEER_SKIP_DOWNLOAD = "true"
$env:NODE_OPTIONS = "--use-system-ca"

# Install dependencies, log output
npm install --legacy-peer-deps | Tee-Object -FilePath .\install_fixed.log

Write-Host "=== Reinstall finished – see install_fixed.log ==="
