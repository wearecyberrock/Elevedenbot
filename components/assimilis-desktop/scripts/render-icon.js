// Renders build/icon.png (512px, for the installers) from the live logo: the seven green arms and the magenta eye
// on the navy rounded square (AGENTS.md section 6). Run again only if the logo changes:
//   node scripts/render-icon.js   (uses the Playwright + Chromium already on the machine)
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, reducedMotion: 'reduce' });
  await page.setContent('<html><body style="margin:0;background:transparent"><div style="width:512px;height:512px;border-radius:112px;background:#171b26;position:relative;overflow:hidden"><div id="l" style="position:absolute;left:-94px;top:-94px;width:700px;height:700px"></div></div></body></html>');
  await page.addScriptTag({ path: path.resolve(__dirname, '..', '..', '..', 'webui', 'static', 'brand', 'assimilis-logo-live.js') });
  await page.evaluate(() => window.AssimilisLogo.mount(document.getElementById('l'), { firstDispersionAt: 999, isVisible: () => true }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.resolve(__dirname, '..', 'build', 'icon.png'), omitBackground: true });
  await browser.close();
})();
