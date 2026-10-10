const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await p.setViewport({ width: 1400, height: 1000 });
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2', timeout: 20000 });
  await new Promise(r => setTimeout(r, 2500));
  const out = process.argv[2] || 'shot';
  const tabs = await p.$$eval('.tabs [data-tab]', els => els.map(e => e.dataset.tab));
  if (!tabs.length) { await p.screenshot({ path: out + '_page.png', fullPage: true }); }
  for (const t of tabs) {
    await p.click(`.tabs [data-tab="${t}"]`);
    await new Promise(r => setTimeout(r, 900));
    await p.screenshot({ path: `${out}_${t}.png`, fullPage: true });
  }
  console.log('tabs:', tabs.join(', '));
  console.log('title:', await p.title());
  console.log(errs.join('\n') || 'NO JS ERRORS');
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
