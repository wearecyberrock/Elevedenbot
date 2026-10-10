// Waits for WhatsApp ready, then triggers the media self-test via the dashboard socket.
const puppeteer = require('puppeteer');
(async () => {
  const b = await puppeteer.launch({ headless: 'new', executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const p = await b.newPage();
  await p.goto('http://localhost:3000', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));
  await p.evaluate(() => socket.emit('media_selftest'));
  console.log('self-test triggered');
  await new Promise(r => setTimeout(r, 3000));
  await b.close();
})();
