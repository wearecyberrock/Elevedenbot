/**
 * Browser contract test for P023/T045: Unname WebUI
 * Verifies brand heading (unname agent), submark (eden), Wahgwan Bot first after Chat,
 * absence of Chappa/Quantgent navigation, accessible Advanced reveal (keyboard/click),
 * auth/error visibility, touch targets >= 44px, desktop/mobile responsive bounded chat & composer,
 * and reduced-motion compliance.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('/opt/unname-agent-production/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');

const REPO_ROOT = path.resolve(__dirname, '..');
const STATIC_DIR = path.join(REPO_ROOT, 'static');
const TMP_DIR = path.join(REPO_ROOT, '.trial-tmp');

if (!fs.existsSync(TMP_DIR)) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2'
  };
  return types[ext] || 'application/octet-stream';
}

function createFixtureServer() {
  return http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, 'http://localhost');
    let pathname = parsedUrl.pathname;

    // Handle root / index.html
    if (pathname === '/' || pathname === '/index.html') {
      const indexPath = path.join(STATIC_DIR, 'index.html');
      let html = fs.readFileSync(indexPath, 'utf8');
      // Optional reconstruction of the original missing-entrypoint defect for
      // before screenshots; never rewrites candidate files on disk.
      if (process.env.UNNAME_BEFORE_REPAIR === '1') {
        html = html.replace(/<script src="static\/unname\.js[^>]*><\/script>/, '');
      }
      // Replace template placeholders as Python server would
      html = html.replace(/__WEBUI_VERSION__/g, 'unname-1.0.0-p023')
                 .replace(/__MAX_UPLOAD_BYTES__/g, '20971520')
                 .replace(/__CSRF_TOKEN_JSON__/g, JSON.stringify('fixture-csrf-token'))
                 .replace(/__CSP_IMG_EXTRA_JSON__/g, '""');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    // Static assets
    if (pathname.startsWith('/static/')) {
      const rel = pathname.slice('/static/'.length);
      const filePath = path.join(STATIC_DIR, rel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.writeHead(200, { 'Content-Type': getContentType(filePath) });
        return res.end(fs.readFileSync(filePath));
      }
    }

    // Mock /api fixture responses
    if (pathname.startsWith('/api/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (pathname === '/api/profile/active') {
        return res.end(JSON.stringify({ active_profile: 'default', name: 'default' }));
      }
      if (pathname === '/api/settings') {
        return res.end(JSON.stringify({
          bot_name: 'unname agent',
          theme: 'dark',
          skin: 'graphite',
          default_model: 'gemini-1.5-flash',
          default_model_provider: 'google'
        }));
      }
      if (pathname === '/api/sessions') {
        return res.end(JSON.stringify({ sessions: [] }));
      }
      if (pathname === '/api/config') {
        return res.end(JSON.stringify({ ok: true, version: 'unname-1.0.0-p023' }));
      }
      if (pathname === '/api/models') {
        return res.end(JSON.stringify({ models: [{ id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' }] }));
      }
      if (pathname === '/api/workspaces') {
        return res.end(JSON.stringify({ workspaces: [{ id: 'default', name: 'Default' }] }));
      }
      if (pathname === '/api/system/health') {
        return res.end(JSON.stringify({ status: 'ok' }));
      }
      if (pathname === '/api/updates/check') {
        return res.end(JSON.stringify({ webui: { behind: 0 }, agent: { behind: 0 } }));
      }
      return res.end(JSON.stringify({ ok: true }));
    }

    // Fallback for static root files like manifest.json, sw.js
    const candidatePath = path.join(STATIC_DIR, pathname.slice(1));
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      res.writeHead(200, { 'Content-Type': getContentType(candidatePath) });
      return res.end(fs.readFileSync(candidatePath));
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found: ' + pathname);
  });
}

async function runTests() {
  const server = createFixtureServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[TEST] Fixture server running at ${baseUrl}`);

  const failures = [];
  const passes = [];

  function assert(condition, message) {
    if (condition) {
      passes.push(message);
      console.log(`  ✓ PASS: ${message}`);
    } else {
      failures.push(message);
      console.log(`  ✗ FAIL: ${message}`);
    }
  }

  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: '/usr/bin/google-chrome-stable',
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
    });

    const page = await browser.newPage();
    // This is a static-source fixture, never a production login/provider probe.
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('console', msg => { if (msg.text().startsWith('Long transcript metrics')) console.log(msg.text()); });
    await page.setRequestInterception(true);
    page.on('request', req => {
      if (req.url().startsWith(baseUrl + '/') || req.url().startsWith('data:')) req.continue();
      else req.abort();
    });
    await page.setViewport({ width: 1440, height: 900 });

    console.log('\n--- 1. Desktop Layout (1440x900) & Brand Verification ---');
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    // Save desktop screenshot
    const isRedRun = process.env.UNNAME_BEFORE_REPAIR === '1';
    const desktopPng = isRedRun ? 'before_desktop.png' : 'after_desktop.png';
    await page.screenshot({ path: path.join(TMP_DIR, desktopPng) });

    // 1. Title and brand heading
    const title = await page.title();
    assert(title.toLowerCase().includes('unname agent'), `Page title contains "unname agent" (actual: "${title}")`);

    const titlebarTitle = await page.$eval('#appTitlebarTitle', el => el.textContent.trim()).catch(() => '');
    assert(titlebarTitle.toLowerCase() === 'unname agent', `Titlebar title is exactly "unname agent" (actual: "${titlebarTitle}")`);

    const submark = await page.$eval('#unnameSubmark, .app-titlebar-submark, #appTitlebarSub', el => {
      const visible = window.getComputedStyle(el).display !== 'none' && !el.hidden;
      return { text: el.textContent.trim(), visible };
    }).catch(() => ({ text: '', visible: false }));
    assert(submark.text.toLowerCase().includes('eden') && submark.visible,
      `Small secondary submark "eden" is present and visible (actual: "${submark.text}", visible: ${submark.visible})`);

    // 2. Wahgwan Bot first TOOL after Chat
    const wahgwanTool = await page.evaluate(() => {
      // Look for Wahgwan in rail or primary navigation
      const chatRail = document.querySelector('.rail [data-panel="chat"]');
      if (!chatRail) return null;
      let next = chatRail.nextElementSibling;
      // skip whitespace or non-element nodes
      while (next && next.nodeType !== 1) next = next.nextSibling;
      if (!next) return null;
      return {
        tag: next.tagName.toLowerCase(),
        id: next.id,
        href: next.getAttribute('href') || (next.dataset && next.dataset.href) || '',
        text: next.textContent.trim(),
        ariaLabel: next.getAttribute('aria-label') || '',
        tooltip: next.getAttribute('data-tooltip') || ''
      };
    });

    assert(wahgwanTool !== null, 'Found tool element immediately following Chat in rail navigation');
    if (wahgwanTool) {
      assert(
        wahgwanTool.href === '/studio' || wahgwanTool.href.endsWith('/studio'),
        `Wahgwan tool links to same-origin /studio (actual: "${wahgwanTool.href}")`
      );
      assert(
        wahgwanTool.ariaLabel.toLowerCase().includes('wahgwan') ||
        wahgwanTool.tooltip.toLowerCase().includes('wahgwan') ||
        wahgwanTool.text.toLowerCase().includes('wahgwan'),
        `Wahgwan tool clearly labeled "Wahgwan Bot" (label: "${wahgwanTool.ariaLabel}", tooltip: "${wahgwanTool.tooltip}")`
      );
    }

    // Check clear way back to the main agent
    const returnToAgentCheck = await page.evaluate(() => {
      const returnEl = document.querySelector('[data-return-agent], .return-to-agent, #btnReturnToAgent, .tool-return-bar, [data-back-agent]');
      return !!returnEl;
    });
    assert(returnToAgentCheck, 'Provides a clear way back to the main agent (return link/button present)');

    // 3. Absence of Chappa and Quantgent from visible navigation
    const forbiddenNav = await page.evaluate(() => {
      const navElements = Array.from(document.querySelectorAll('.rail, .sidebar-nav'));
      const found = [];
      navElements.forEach(container => {
        const text = container.textContent.toLowerCase();
        if (text.includes('chappa')) found.push('chappa text in nav');
        if (text.includes('quantgent')) found.push('quantgent text in nav');
        if (container.querySelector('[data-panel*="chappa"], [data-tool*="chappa"], [href*="chappa"]')) {
          found.push('chappa selector in nav');
        }
        if (container.querySelector('[data-panel*="quantgent"], [data-tool*="quantgent"], [href*="quantgent"]')) {
          found.push('quantgent selector in nav');
        }
      });
      return found;
    });
    assert(forbiddenNav.length === 0, `Chappa and Quantgent are absent from visible navigation (found: ${JSON.stringify(forbiddenNav)})`);

    // 4. Advanced controls & collapsing
    console.log('\n--- 2. Advanced Controls & Keyboard Accessibility ---');
    const advancedToggle = await page.$('.advanced-toggle, [data-advanced-toggle], #railAdvancedToggle, #sidebarAdvancedToggle');
    assert(advancedToggle !== null, 'Accessible Advanced controls toggle exists');

    const initialCollapsed = await page.evaluate(() => {
      const tasksBtn = document.querySelector('.rail [data-panel="tasks"], .sidebar-nav [data-panel="tasks"]');
      if (!tasksBtn) return false;
      const style = window.getComputedStyle(tasksBtn);
      return style.display === 'none' || tasksBtn.offsetParent === null;
    });
    assert(initialCollapsed, 'Less-used section (tasks) is collapsed by default');

    // Reveal via keyboard focus and Enter key
    if (advancedToggle) {
      await advancedToggle.focus();
      await page.keyboard.press('Enter');
      await new Promise(r => setTimeout(r, 200));

      const revealedAfterKeyboard = await page.evaluate(() => {
        const tasksBtn = document.querySelector('.rail [data-panel="tasks"], .sidebar-nav [data-panel="tasks"]');
        if (!tasksBtn) return false;
        const style = window.getComputedStyle(tasksBtn);
        return style.display !== 'none' && tasksBtn.offsetParent !== null;
      });
      assert(revealedAfterKeyboard, 'Pressing Enter on Advanced toggle reveals collapsed items');

      // Native functions/panels retained
      const nativePanelsRetained = await page.evaluate(() => {
        const ids = ['panelTasks', 'panelKanban', 'panelSkills', 'panelMemory', 'panelSettings'];
        return ids.every(id => !!document.getElementById(id));
      });
      assert(nativePanelsRetained, 'Native panel IDs and functions are retained in DOM under Advanced');
    }

    // 5. Auth / Error visibility
    console.log('\n--- 3. Safety, Auth, and Error Visibility ---');
    const authErrorSafety = await page.evaluate(() => {
      // Check that existing auth warnings, reconnect banner, offline banner are not forced display:none
      const banners = [
        document.getElementById('reconnectBanner'),
        document.getElementById('offlineBanner'),
        document.getElementById('updateBanner')
      ].filter(Boolean);

      // Check if any stylesheet has a blanket display:none on auth or errors
      const testDiv = document.createElement('div');
      testDiv.className = 'auth-error-notice';
      document.body.appendChild(testDiv);
      const computed = window.getComputedStyle(testDiv);
      const forcedHidden = computed.display === 'none';
      testDiv.remove();
      return !forcedHidden;
    });
    assert(authErrorSafety, 'Auth errors and safety notices are not suppressed with display:none');

    // 6. Touch targets & Bounded chat/composer
    console.log('\n--- 4. Touch Targets & Bounded Layout (Mobile & Desktop) ---');
    const touchTargetPass = await page.evaluate(() => {
      // Measure primary navigation buttons and inputs
      const elements = Array.from(document.querySelectorAll('.rail-btn, .sidebar-nav .nav-tab, #btnNewChat'));
      let under44 = 0;
      elements.forEach(el => {
        const rect = el.getBoundingClientRect();
        // check only visible elements
        if (rect.width > 0 && rect.height > 0) {
          if (rect.width < 43.5 || rect.height < 43.5) {
            under44++;
          }
        }
      });
      return { total: elements.length, under44 };
    });
    assert(touchTargetPass.under44 === 0, `All navigation targets >= 44px (under 44px count: ${touchTargetPass.under44})`);

    // Mobile viewports: 390x844 and 320x568
    await page.setViewport({ width: 390, height: 844, isMobile: true });
    await new Promise(r => setTimeout(r, 400));
    const mobilePng = isRedRun ? 'before_mobile.png' : 'after_mobile.png';
    await page.screenshot({ path: path.join(TMP_DIR, mobilePng) });

    const mobileBounded = await page.evaluate(() => {
      const composer = document.querySelector('.composer, .composer-wrap, #composer');
      const messages = document.querySelector('.messages, #messages');
      if (!composer || !messages) return false;
      const compRect = composer.getBoundingClientRect();
      const inView = compRect.bottom <= window.innerHeight + 10 && compRect.top > 0;
      const docNoHorizScroll = document.documentElement.scrollWidth <= window.innerWidth + 1;
      return inView && docNoHorizScroll;
    });
    assert(mobileBounded, 'Mobile 390px viewport has bounded chat and reachable composer without horizontal scroll');

    // 320px extreme width
    await page.setViewport({ width: 320, height: 568, isMobile: true });
    await new Promise(r => setTimeout(r, 300));
    const mobile320Bounded = await page.evaluate(() => {
      return document.documentElement.scrollWidth <= window.innerWidth + 1;
    });
    assert(mobile320Bounded, 'Mobile 320px viewport fits cleanly without horizontal overflow');

    // 7. Palette & Reduced Motion
    console.log('\n--- 5. Palette & Reduced Motion ---');
    await page.setViewport({ width: 1440, height: 900 });
    const paletteCheck = await page.evaluate(() => {
      const rootStyle = window.getComputedStyle(document.documentElement);
      const bg = rootStyle.getPropertyValue('--bg').trim().toLowerCase();
      const text = rootStyle.getPropertyValue('--text').trim().toLowerCase();
      const muted = rootStyle.getPropertyValue('--muted').trim().toLowerCase();
      const accent = rootStyle.getPropertyValue('--accent').trim().toLowerCase();
      const border = rootStyle.getPropertyValue('--border').trim().toLowerCase();

      return {
        bg, text, muted, accent, border,
        hasGraphite: bg === '#11161d' || bg.includes('17, 22, 29'),
        hasCyan: accent === '#60d5df' || accent.includes('96, 213, 223'),
        hasMuted: muted === '#9caec1' || muted.includes('156, 174, 193'),
        hasText: text === '#d8e0ea' || text.includes('216, 224, 234'),
        hasBorder: border === '#3d4a59' || border.includes('61, 74, 89')
      };
    });

    assert(
      paletteCheck.hasGraphite && paletteCheck.hasCyan && paletteCheck.hasMuted,
      `Palette matches graphite (#11161d), cyan (#60d5df), muted (#9caec1) (bg: ${paletteCheck.bg}, accent: ${paletteCheck.accent})`
    );

    // Emulate reduced motion
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const reducedMotionOk = await page.evaluate(() => {
      const rootStyle = window.getComputedStyle(document.body);
      const transition = rootStyle.transitionDuration;
      // create a dummy element to test transition duration
      const d = document.createElement('div');
      d.className = 'rail-btn';
      document.body.appendChild(d);
      const s = window.getComputedStyle(d);
      const duration = parseFloat(s.transitionDuration) || 0;
      d.remove();
      return duration <= 0.01;
    });
    assert(reducedMotionOk, 'prefers-reduced-motion: reduce disables or zeroes out transition durations');

    console.log('\n--- 6. Native navigation and draft regressions ---');
    await page.evaluate(() => { S.session = { id: 'fixture-only', title: 'Saved fixture conversation' }; syncAppTitlebar(); });
    await new Promise(r => setTimeout(r, 30));
    assert(await page.$eval('#appTitlebarTitle', el => el.textContent) === 'Saved fixture conversation', 'Native saved session title is not overwritten by branding');
    await page.evaluate(() => { S.session = null; syncAppTitlebar(); });
    await new Promise(r => setTimeout(r, 30));
    assert(await page.$eval('#appTitlebarTitle', el => el.textContent) === 'unname agent', 'Empty conversation returns to product heading');

    // Changing isMobile causes Chromium to reload; establish state afresh.
    await page.click('.rail .advanced-toggle');
    assert(await page.$eval('.rail', el => el.dataset.advancedOpen) === 'true', 'Advanced starts expanded for the Space-collapse check');
    await page.focus('.rail .advanced-toggle');
    await page.keyboard.press('Space');
    assert(await page.$eval('.rail', el => el.dataset.advancedOpen) === 'false', 'Space collapses Advanced once (no duplicate native key activation)');
    await page.click('.rail .advanced-toggle');
    assert(await page.$eval('.rail', el => el.dataset.advancedOpen) === 'true', 'Physical pointer reveals Advanced');
    await page.click('.rail .advanced-toggle');
    await page.evaluate(() => switchPanel('tasks'));
    assert(await page.$eval('.rail', el => el.dataset.advancedOpen) === 'true', 'Programmatic native panel opening reveals its Advanced navigation');
    await page.evaluate(() => switchPanel('chat'));

    const textarea = await page.$('textarea');
    await textarea.type('Unsent fixture draft');
    const popupPromise = new Promise(resolve => page.once('popup', resolve));
    await page.click('.rail a.tool-link');
    const popup = await popupPromise;
    await popup.waitForFunction(() => location.pathname === '/studio');
    assert(new URL(popup.url()).origin === baseUrl, 'Physical Wahgwan click opens same-origin existing management route');
    await popup.close();
    assert(await page.$eval('textarea', el => el.value) === 'Unsent fixture draft', 'Returning from tool leaves original agent draft intact');
    assert(page.url() === baseUrl + '/', 'Tool navigation retains original agent tab and session');

    for (const width of [768, 390, 320]) {
      await page.setViewport({ width, height: width === 320 ? 568 : 844 });
      await page.evaluate(() => document.getElementById('btnHamburger').click());
      const drawer = await page.evaluate(() => {
        const nav = document.querySelector('.sidebar-nav');
        const tool = nav.querySelector('a.tool-link');
        const toggle = nav.querySelector('.advanced-toggle');
        return { tool: tool && tool.getAttribute('href'), toggle: !!toggle, open: document.querySelector('.sidebar').classList.contains('mobile-open') };
      });
      assert(drawer.tool === '/studio' && drawer.toggle, `Sidebar mirrors Wahgwan and Advanced at ${width}px`);
      await page.evaluate(() => { if (typeof dismissMobileSidebar === 'function') dismissMobileSidebar(); });
      assert(await page.evaluate(() => {
        const c = document.querySelector('.composer, .composer-wrap, #composer').getBoundingClientRect();
        return c.height > 0 && c.bottom <= innerHeight + 10 && document.documentElement.scrollWidth <= innerWidth + 1;
      }), `Composer remains reachable after drawer dismissal at ${width}px`);
    }
    assert(pageErrors.length === 0, `No uncaught browser runtime errors (${JSON.stringify(pageErrors)})`);
    assert(await page.$eval('.messages', el => getComputedStyle(el).overscrollBehaviorY) === 'none', 'Product stylesheet preserves native transcript elastic-overscroll suppression');
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewport({ width, height: width === 320 ? 568 : 900 });
      await new Promise(r => setTimeout(r, 150));
      await page.evaluate(() => {
        const messages = document.querySelector('.messages');
        messages.replaceChildren();
        for (let i = 0; i < 100; i++) {
          const row = document.createElement('p');
          row.textContent = 'Synthetic layout-only transcript row ' + i;
          row.style.padding = '20px';
          messages.appendChild(row);
        }
        messages.scrollTop = 100;
      });
      assert(await page.evaluate(() => {
        const m = document.querySelector('.messages');
        // Geometry-only probe: native follow is independently covered by the
        // existing scroll suites; do not mistake its pinned tail for overflow.
        m.scrollTop = 100;
        const c = document.querySelector('.composer, .composer-wrap, #composer').getBoundingClientRect();
        const ok = m.scrollHeight > m.clientHeight && m.scrollTop === 100 && c.height > 0 && c.bottom <= innerHeight + 10;
        if (!ok) console.log('Long transcript metrics', JSON.stringify({ scrollHeight: m.scrollHeight, clientHeight: m.clientHeight, scrollTop: m.scrollTop, composerHeight: c.height, composerBottom: c.bottom, viewport: innerHeight }));
        return ok;
      }), `Long fixture transcript scrolls internally with reachable composer at ${width}px`);
      await page.screenshot({ path: path.join(TMP_DIR, `long_transcript_${width}.png`) });
    }


  } catch (err) {
    console.error('[TEST ERROR]', err);
    failures.push(`Execution exception: ${err.message}`);
  } finally {
    if (browser) await browser.close();
    server.close();
  }

  console.log('\n========================================');
  console.log(`TEST SUMMARY: ${passes.length} passed, ${failures.length} failed`);
  console.log('========================================');

  const report = {
    timestamp: new Date().toISOString(),
    passes: passes.length,
    failures: failures.length,
    passedItems: passes,
    failedItems: failures
  };

  const outputLog = JSON.stringify(report, null, 2);
  if (failures.length > 0) {
    fs.writeFileSync(path.join(TMP_DIR, 'red_output.txt'), outputLog);
    console.log(`[TEST] RED output saved to ${path.join(TMP_DIR, 'red_output.txt')}`);
    process.exitCode = 1;
  } else {
    fs.writeFileSync(path.join(TMP_DIR, 'green_output.txt'), outputLog);
    console.log(`[TEST] GREEN output saved to ${path.join(TMP_DIR, 'green_output.txt')}`);
    process.exitCode = 0;
  }
}

runTests();
