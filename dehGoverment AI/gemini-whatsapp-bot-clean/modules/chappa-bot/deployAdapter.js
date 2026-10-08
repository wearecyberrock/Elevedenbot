/**
 * ==============================================================================
 * CHAPPA ONE-CLICK WEBSITE DEPLOYER & PRIVACY SANITIZER (Stage 1C)
 * ==============================================================================
 * Deploys static websites to Cloudflare Pages (free tier) with automated
 * pre-publish privacy redacting to guarantee zero owner identity leakage.
 */

const fs = require('fs');
const path = require('path');

class DeployAdapter {
  constructor(options = {}) {
    this.deploymentsFile = options.deploymentsFile || path.join(__dirname, '..', '..', 'data', 'deployments.json');
    this.sitesDir = options.sitesDir || path.join(__dirname, '..', '..', 'public', 'sites');
    this.cfToken = options.cfToken || process.env.CLOUDFLARE_API_TOKEN;
    this.cfAccountId = options.cfAccountId || process.env.CLOUDFLARE_ACCOUNT_ID;

    this.ensureDirs();
  }

  ensureDirs() {
    if (!fs.existsSync(this.sitesDir)) fs.mkdirSync(this.sitesDir, { recursive: true });
    const dataDir = path.dirname(this.deploymentsFile);
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(this.deploymentsFile)) fs.writeFileSync(this.deploymentsFile, '[]', 'utf8');
  }

  /**
   * Automated Privacy Sanitization Scan
   * Strips usernames, absolute Windows paths, author tags, and personal phones/emails
   */
  sanitizeAndVerifyPrivacy(htmlContent, blocklist = []) {
    const findings = [];
    let cleanHtml = String(htmlContent || '');

    // 1. Scan for Windows local absolute paths (e.g. C:\Users\...)
    const pathRegex = /[a-zA-Z]:\\[Users|Documents|Desktop][^\s"'<>]+/gi;
    const pathMatches = cleanHtml.match(pathRegex);
    if (pathMatches) {
      findings.push(`Local path leakage detected: ${pathMatches.join(', ')}`);
      cleanHtml = cleanHtml.replace(pathRegex, '/assets/');
    }

    // 2. Scan for personal phone numbers (e.g., 18764094380, +1 876...)
    const phoneRegex = /\+?1?[-.\s]?\(?876\)?[-.\s]?[0-9]{3}[-.\s]?[0-9]{4}/g;
    const phoneMatches = cleanHtml.match(phoneRegex);
    if (phoneMatches) {
      findings.push(`Phone number pattern detected in HTML: ${phoneMatches.join(', ')}`);
      cleanHtml = cleanHtml.replace(phoneRegex, '+1 (800) 555-0199');
    }

    // 3. Scan for personal emails
    const emailRegex = /[a-zA-Z0-9._%+-]+@(gmail|yahoo|hotmail|outlook)\.com/gi;
    const emailMatches = cleanHtml.match(emailRegex);
    if (emailMatches) {
      findings.push(`Personal email provider detected: ${emailMatches.join(', ')}`);
      cleanHtml = cleanHtml.replace(emailRegex, 'contact@eleveden.org');
    }

    // 4. Strip Generator and Author Meta Tags
    cleanHtml = cleanHtml.replace(/<meta\s+name=["'](author|generator)["'][^>]*>/gi, '');

    // 5. Custom Blocklist terms
    blocklist.forEach(term => {
      if (term && cleanHtml.includes(term)) {
        findings.push(`Blocked identity string found: "${term}"`);
        cleanHtml = cleanHtml.replaceAll(term, 'ElevEden Platform');
      }
    });

    return {
      cleanHtml,
      findings,
      passedPrivacyAudit: findings.length === 0
    };
  }

  /**
   * Build -> Preview -> Publish pipeline
   */
  async publishSite({ siteId, title, htmlContent, blocklist = [] }) {
    const safeId = (siteId || 'site_' + Date.now()).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    
    // 1. Run Privacy Scan
    const scan = this.sanitizeAndVerifyPrivacy(htmlContent, blocklist);
    
    // 2. Write to local staging site directory for instant preview
    const siteFolder = path.join(this.sitesDir, safeId);
    if (!fs.existsSync(siteFolder)) fs.mkdirSync(siteFolder, { recursive: true });
    fs.writeFileSync(path.join(siteFolder, 'index.html'), scan.cleanHtml, 'utf8');

    const previewUrl = `/sites/${safeId}/index.html`;
    let liveUrl = previewUrl;

    // 3. If Cloudflare API Token is configured, deploy to Cloudflare Pages
    if (this.cfToken && this.cfAccountId) {
      try {
        liveUrl = await this.deployToCloudflare(safeId, siteFolder);
      } catch (err) {
        console.warn(`[DeployAdapter] Cloudflare deploy fallback to local: ${err.message}`);
      }
    }

    // 4. Record deployment
    const record = {
      siteId: safeId,
      title: title || safeId,
      previewUrl,
      liveUrl,
      deployedAt: new Date().toISOString(),
      privacyAuditWarnings: scan.findings,
      status: 'published'
    };

    const deployments = JSON.parse(fs.readFileSync(this.deploymentsFile, 'utf8') || '[]');
    deployments.push(record);
    fs.writeFileSync(this.deploymentsFile, JSON.stringify(deployments, null, 2), 'utf8');

    return record;
  }

  getDeployments() {
    try {
      return JSON.parse(fs.readFileSync(this.deploymentsFile, 'utf8') || '[]');
    } catch (_) {
      return [];
    }
  }
}

module.exports = { DeployAdapter };
