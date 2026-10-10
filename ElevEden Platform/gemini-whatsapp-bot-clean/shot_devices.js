const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.setViewport({ width: 1400, height: 1000 });
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2500));
  await p.click('.tabs [data-tab="settings"]');
  await new Promise(r => setTimeout(r, 800));
  const info = await p.$$eval('#cmdList .device-btn', els => els.map(e => ({ text: e.innerText, disabled: e.disabled })));
  console.log(JSON.stringify(info));
  await p.$eval('#cmdList', e => { e.scrollTop = e.scrollHeight; e.lastElementChild && e.lastElementChild.scrollIntoView(); });
  await new Promise(r => setTimeout(r, 500));
  const el = await p.$('#cmdList');
  await el.screenshot({ path: process.argv[2] });
  await b.close();
})();
