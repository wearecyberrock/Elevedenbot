'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await page.setContent('<form id="prompt"><textarea></textarea><button type="submit">Send</button></form>');
    await page.evaluate(() => {
      window.responses = [];
      window.requests = [];
      window.fetch = async (url, init) => {
        if (url !== '/api/eden/chat') return {ok:false,json:async()=>({})};
        window.requests.push(JSON.parse(init.body));
        const response = window.responses.shift();
        return {ok:response.ok,json:async()=>response.data};
      };
      window.EdenCore = {create: () => ({setState() {}, pulse() {}})};
    });
    await page.addScriptTag({path:path.join(__dirname,'../public/eden/console.js')});
    for (const response of [
      {ok:false,data:{error:'Hermes API returned no text',model:'none'}},
      {ok:true,data:{model:'none'}},
      {ok:true,data:{reply:'   ',model:'none'}},
      {ok:true,data:null}
    ]) {
      await page.evaluate(response => window.responses.push(response), response);
      const result = await page.evaluate(() => EdenConsole.handle('Explain this deployment failure?'));
      assert.equal(result.tone, 'error', 'failed/malformed response must be a system error, not AI');
      assert.doesNotMatch(result.text, /undefined|\[Model: none\]/);
      assert.match(result.text, /Hermes API returned no text|valid reply|could not complete/i);
    }
    await page.evaluate(() => window.responses.push({ok:true,data:{reply:'A valid answer',model:'verified-model'}}));
    const valid = await page.evaluate(() => EdenConsole.handle('Explain this deployment failure?'));
    assert.equal(valid.tone,'ai');
    assert.match(valid.text,/A valid answer\n\n\[Model: verified-model\]/);
    const previous = await page.evaluate(() => window.requests.at(-1).history);
    assert.deepEqual(previous, [], 'failed responses must not enter AI conversation history');
    await page.evaluate(() => window.responses.push({ok:true,data:{reply:'Next answer',model:'verified-model'}}));
    await page.evaluate(() => EdenConsole.handle('Explain the next step?'));
    const next = await page.evaluate(() => window.requests.at(-1).history);
    assert.deepEqual(next.map(m=>m.role),['user','assistant']);
    assert.equal(next[1].content,'A valid answer');
    console.log('PASS: HTTP503 error, missing/blank/null reply remain system errors; no undefined/model-none or failed assistant history; valid reply/model/history preserved.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
