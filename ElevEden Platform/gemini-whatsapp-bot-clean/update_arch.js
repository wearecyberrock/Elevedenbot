const fs = require('fs');
const file = 'knowledge/system_architecture.md';
let content = fs.readFileSync(file, 'utf8');

// Update section 5 packages to the new official tiers first
content = content.replace(
  'Blueprint Foundation ($15,000 JMD / $100 USD), Blueprint Pro ($45,000 JMD / $300 USD), Blueprint Elite ($90,000 JMD / $600 USD)',
  'Blueprint Starter ($40,000 JMD), Blueprint Pro ($60,000 JMD / $350 USD), Blueprint Elite ($90,000 JMD / $560 USD)'
);

const cloudSection = `
## 6. PRODUCTION CLOUD ROADMAP & 24/7 VPS ARCHITECTURE (PHASE 4 & 5)
- **Source Control & CI/CD:** GitHub repository \`wearecyberrock/dehgoverment-AI.\` with GitHub Actions for automated linting, test simulation checks, and SSH deployment.
- **Runtime Environment:** Linux Ubuntu VPS (Recommended: Oracle Cloud Always-Free ARM Ampere with up to 4 OCPUs / 24GB RAM, or Hetzner/DigitalOcean with minimum 2GB swap space to sustain Chromium headless browser processes).
- **Process Manager:** PM2 with \`ecosystem.config.js\` configuring \`index.js\` as the primary daemon with auto-restart, memory caps, and zero-downtime log rotation.
- **Reverse Proxy & Domain:** Cloudflare for edge DNS, SSL/TLS encryption, and DDoS mitigation routing traffic to the internal Express dashboard port 3000.
- **Chromium Linux Dependencies:** Mandatory apt packages required for headless Puppeteer: \`libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2\`.
- **Session Preservation Rule:** GitHub Actions pull and deploy scripts must strictly exclude \`.wwebjs_auth/\`, \`.wwebjs_cache/\`, and \`.env\` to maintain persistent WhatsApp pairing across deployments.
`;

if (!content.includes('PRODUCTION CLOUD ROADMAP')) {
  content += '\n' + cloudSection.trim() + '\n';
  fs.writeFileSync(file, content);
  console.log("Appended Phase 4/5 Cloud Architecture to system_architecture.md");
} else {
  console.log("Cloud Architecture already exists in file.");
}
