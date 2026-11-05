'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Reconnect reuses one case session and closing Chappa detaches the output viewer',()=>fixture(async(page,{calls})=>{
 await page.getByRole('button',{name:'Connect terminal',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-terminal-status]').textContent==='Terminal connected');
 await page.getByRole('button',{name:'Reconnect',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-terminal-status]').textContent==='Terminal connected');
 const starts=calls.filter(c=>c.path==='/api/terminal/start');assert.equal(starts.length,2);assert.equal(starts[0].body.session_id,starts[1].body.session_id);assert.equal(calls.filter(c=>c.path==='/api/session/new').length,1);
 await page.getByRole('button',{name:'Exit Chappa mode',exact:true}).click();assert.equal(await page.locator('.cw-workspace').count(),0);
}));
test('Switching cases creates distinct PTYs and returning reconnects the previous session',()=>fixture(async(page,{calls,caseId,secondId})=>{
 const connect=async()=>{await page.getByRole('button',{name:/^(Connect|Reconnect)$/,exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-terminal-status]').textContent==='Terminal connected');};
 await connect();await page.selectOption('[data-case-select]',secondId);await connect();await page.selectOption('[data-case-select]',caseId);await connect();
 const starts=calls.filter(c=>c.path==='/api/terminal/start');assert.equal(starts.length,3);assert.notEqual(starts[0].body.session_id,starts[1].body.session_id);assert.equal(starts[0].body.session_id,starts[2].body.session_id);
},{secondCase:true}));
test('Chat drafts survive closing and reopening the Chappa workspace',()=>fixture(async page=>{
 await page.locator('[data-ai-chat-input]').fill('Saved investigation draft');await page.getByRole('button',{name:'Exit Chappa mode',exact:true}).click();
 await page.evaluate(()=>AssimilisChappa.open(document.querySelector('#open')));await page.waitForSelector('.as-chappa-ready');await page.click('[data-side=osint]');await page.waitForFunction(()=>document.querySelector('[data-case-select]')?.value);
 assert.equal(await page.locator('[data-ai-chat-input]').inputValue(),'Saved investigation draft');
}));
test('Reopening a running conversation attaches its existing stream without posting the prompt again',()=>fixture(async(page,{calls})=>{
 await page.locator('[data-ai-chat-input]').fill('Analyze my case');await page.locator('[data-ai-chat-send]').click();
 await page.waitForFunction(()=>document.querySelector('[data-ai-chat-send]').disabled);
 await page.waitForTimeout(100);await page.getByRole('button',{name:'Exit Chappa mode',exact:true}).click();
 await page.evaluate(()=>AssimilisChappa.open(document.querySelector('#open')));await page.waitForSelector('.as-chappa-ready');await page.click('[data-side=osint]');
 await page.waitForFunction(()=>document.querySelector('.cw-message-assistant')?.textContent.includes('Your saved evidence remains available.'));
 assert.equal(calls.filter(c=>c.path==='/api/chat/start').length,1);
},{chatDelay:1000}));
