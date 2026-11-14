// Renders build/icon.png (512px, for the installers): the Assimilis icon without the eye (the owner's choice for the
// app icon), the seven green arms on their hub, on the navy rounded square (AGENTS.md section 6). It is drawn from
// webui/static/brand/assimilis-logo-animated.svg at its first frame, with the eye and the pixels hidden.
//   node scripts/render-icon.js   (uses the Playwright + Chromium already on the machine)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SVG = path.resolve(__dirname, '..', '..', '..', 'webui', 'static', 'brand', 'assimilis-logo-animated.svg');

(async () => {
  const svg = fs.readFileSync(SVG, 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.setContent(`<html><body style="margin:0;background:transparent">
    <div style="width:512px;height:512px;border-radius:112px;background:#171b26;display:flex;align-items:center;justify-content:center;overflow:hidden">
      <div id="l" style="width:560px;height:560px;flex:none">${svg}</div></div>
    <style>#l svg{width:100%;height:100%;display:block} #l .vx,#l .eye-aura,#l .eye-core{display:none!important}
      #l *{animation-play-state:paused!important;animation-delay:0s!important}</style></body></html>`);
  await page.evaluate(() => { const s = document.querySelector('#l svg'); s.pauseAnimations(); s.setCurrentTime(0); });
  await page.screenshot({ path: path.resolve(__dirname, '..', 'build', 'icon.png'), omitBackground: true });
  await browser.close();
})();
