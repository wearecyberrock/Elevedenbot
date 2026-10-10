Write-Host "=== Clean reinstall with Puppeteer download ==="
$proj = "C:\Users\shaki\Desktop\dehGoverment AI\gemini-whatsapp-bot-clean"
Set-Location $proj

# Ensure no Node process is running
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Remove node_modules and lockfile
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item -Force .\package-lock.json -ErrorAction SilentlyContinue

# Clean npm cache
npm cache clean --force

# Use HTTPS registry and disable strict SSL (bypass certs)
npm config set registry https://registry.npmjs.org/
npm config set strict-ssl false

# Do NOT skip Puppeteer download – ensure Chrome will be fetched
Remove-Item Env:\PUPPETEER_SKIP_DOWNLOAD -ErrorAction SilentlyContinue
Remove-Item Env:\NODE_OPTIONS -ErrorAction SilentlyContinue

# Install all dependencies (including Puppeteer) with legacy peer deps
npm install --legacy-peer-deps | Tee-Object -FilePath .\install_browser.log

Write-Host "=== Reinstall with browser finished - check install_browser.log ==="
