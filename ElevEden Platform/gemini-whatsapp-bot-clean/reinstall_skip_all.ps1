Write-Host "=== Full reinstall (skip optional scripts) ==="
$proj = "C:\Users\shaki\Desktop\dehGoverment AI\gemini-whatsapp-bot-clean"
Set-Location $proj

# Stop any node processes
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Remove existing node_modules and lockfile
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue

# Clean npm cache
npm cache clean --force

# Set env to skip puppeteer download and ignore install scripts
$env:PUPPETEER_SKIP_DOWNLOAD = "true"
# Using --ignore-scripts to avoid post‑install actions (Chrome download)
npm install --legacy-peer-deps --ignore-scripts | Tee-Object -FilePath .\install_skip.log

Write-Host "=== Reinstall done - inspect install_skip.log ==="
