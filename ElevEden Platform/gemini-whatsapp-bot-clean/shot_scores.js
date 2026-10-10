// End-to-end: asks the live server to score every existing chat, then screenshots the Learning tab.
const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await p.setViewport({ width: 1400, height: 1100 });
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 3000));
  const ids = await p.evaluate(() => { const ids = Object.keys(histories); ids.forEach(id => socket.emit('judge_chat', id)); return ids; });
  console.log('asked server to score', ids.length, 'chats');
  await new Promise(r => setTimeout(r, 15000));
  await p.evaluate(() => { socket.emit('get_scores'); showTab('learning'); });
  await new Promise(r => setTimeout(r, 2000));
  const sub = await p.$eval('#scoresSub', e => e.textContent);
  const prov = await p.$eval('#scoresProvider', e => e.textContent);
  console.log('scores header:', sub);
  console.log('provider line:', prov);
  await p.screenshot({ path: process.argv[2] + '_learning.png', fullPage: true });
  console.log(errs.join('\n') || 'NO JS ERRORS');
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
