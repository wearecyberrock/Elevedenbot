const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const p = await b.newPage();
  await p.setViewport({ width: 1400, height: 1000 });
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2500));
  await p.click('.tabs [data-tab=settings]');
  await new Promise(r => setTimeout(r, 800));
  const el = await p.$('.panel.usage');
  await el.screenshot({ path: process.argv[2] });
  const kpi = await p.$('#kpiCost');
  await kpi.screenshot({ path: process.argv[2].replace('.png', '_kpi.png') });
  await b.close();
})();
