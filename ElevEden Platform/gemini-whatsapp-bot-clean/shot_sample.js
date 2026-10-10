// Renders sample handoffs + a receipt client-side only (no server writes) to verify the queue & receipt card.
const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox'] });
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
  await p.setViewport({ width: 1400, height: 1000 });
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await p.evaluate(() => {
    socket.disconnect(); // freeze state so the server doesn't overwrite the sample data
    histories['15550001111@c.us'] = [
      { role: 'user', parts: [{ text: 'Hi I want to join Blueprint Pro' }] },
      { role: 'model', parts: [{ text: 'Great! Blueprint Pro is JMD $45,000.' }] },
      { role: 'user', time: Date.now(), parts: [{ text: '[Payment receipt] Amount: JMD 45000', image: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#eee"/><text x="20" y="65" font-size="16">NCB receipt</text></svg>'), receipt: { amount: 45000, currency: 'JMD', bank: 'NCB', date: '2026-10-06', reference_last4: '4821', verdict: null } }] }
    ];
    histories['15550002222@c.us'] = [{ role: 'user', parts: [{ text: 'This is a scam, I want a refund now' }] }];
    humanHandoffs['15550001111@c.us'] = { time: Date.now() - 3 * 60000, reason: 'Payment Receipt' };
    humanHandoffs['15550002222@c.us'] = { time: Date.now() - 14 * 60000, reason: 'Customer Distressed / Things Going South' };
    showTab('live'); renderQueue();
  });
  const out = process.argv[2];
  await p.screenshot({ path: out + '_queue.png' });
  await p.evaluate(() => { selected = '15550001111@c.us'; showTab('chats'); renderPeople(); renderThread(true); });
  await new Promise(r => setTimeout(r, 500));
  await p.screenshot({ path: out + '_receipt.png' });
  console.log('title:', await p.title());
  console.log(errs.join('\n') || 'NO JS ERRORS');
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
