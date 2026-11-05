'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
const screenshot=async(page,name)=>{if(process.env.CHAPPA_SCREENSHOTS)await page.screenshot({path:process.env.CHAPPA_SCREENSHOTS+'/'+name+'.png'});};
test('Desktop keeps all three panes visible and terminal takes most space, with no viewport overflow',()=>fixture(async(page,{calls})=>{
 for(const selector of ['.cw-tools','.cw-main','.cw-chat'])assert.ok(await page.locator(selector).isVisible());
 const boxes=await Promise.all(['.cw-tools','.cw-main','.cw-chat'].map(s=>page.locator(s).boundingBox()));assert.ok(boxes[1].width>boxes[0].width&&boxes[1].width>boxes[2].width);
 const terminal=await page.locator('[data-terminal-screen]').boundingBox();assert.ok(terminal.height>400);
 assert.equal(await page.locator('.cw-workspace').evaluate(e=>e.scrollWidth<=e.clientWidth&&e.scrollHeight<=e.clientHeight),true);
 assert.equal(calls.filter(c=>/\/(investigate|investigateMany|scan|batch|start)$/.test(c.path)&&c.method==='POST').length,0);
 assert.equal(await page.locator('[data-catalog-tool]').count(),219);
 await screenshot(page,'desktop-empty');
}));
test('Real production PTY accepts direct input, terminal editing and resize; changing views preserves the shell',()=>fixture(async(page,{calls})=>{
 await page.getByRole('button',{name:'Connect terminal',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-terminal-status]').textContent==='Terminal connected');
 await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type("printf 'PTY_%s\\n' VERIFIED");await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.xterm-screen').textContent.includes('PTY_VERIFIED'));
 await page.keyboard.type("export CHAPPA_TEST_VALUE=retained");await page.keyboard.press('Enter');
 await page.selectOption('[data-workspace-view]','relationships');assert.ok(await page.locator('.cw-relationship-web').isVisible());assert.ok(await page.locator('.cw-chat').isVisible());
 await screenshot(page,'desktop-relationships');
 await page.selectOption('[data-workspace-view]','terminal');await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type('echo "STILL_$CHAPPA_TEST_VALUE"');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.xterm-screen').textContent.includes('STILL_retained'));
 assert.equal(calls.filter(c=>c.path==='/api/terminal/start').length,1);
 await page.setViewportSize({width:1280,height:900});await page.waitForTimeout(200);assert.ok(calls.some(c=>c.path==='/api/terminal/resize'));
 await screenshot(page,'desktop-terminal');
}));
test('Normal chat streams through Assimilis and opens relationship view with case context',()=>fixture(async(page,{calls})=>{
 await page.locator('[data-ai-chat-input]').fill('Build relationships from this investigation');await page.locator('[data-ai-chat-send]').click();
 await page.waitForFunction(()=>document.querySelector('.cw-message-assistant')?.textContent.includes('Your saved evidence remains available.'));
 assert.equal(await page.locator('[data-workspace-view]').inputValue(),'relationships');assert.ok(await page.getByRole('button',{name:'Open Relationships',exact:true}).isVisible());
 const sent=calls.find(c=>c.path==='/api/chat/start');assert.match(sent.body.message,/Owned infrastructure/);assert.match(sent.body.message,/fixture-run/);assert.equal(calls.some(c=>c.path==='/api/chat'),false);
 await screenshot(page,'desktop-chat');
}));
test('Provider errors remain errors and keep the user request visible',()=>fixture(async page=>{
 await page.locator('[data-ai-chat-input]').fill('What does this result mean?');await page.locator('[data-ai-chat-send]').click();await page.waitForFunction(()=>document.querySelector('.cw-message-assistant')?.textContent.includes('Synthetic provider unavailable'));
 assert.ok(await page.locator('.cw-message-user').isVisible());assert.equal(await page.locator('[data-ai-chat-send]').isEnabled(),true);
},{chatFailure:true}));
test('Managed tool selection, explicit module and CSV batches use the correct backend contracts',()=>fixture(async(page,{calls,caseId})=>{
 await page.selectOption('[data-lookup-module]','email');await page.locator('[data-fuse-target]').fill('fixture@example.org');await page.locator('[data-fuse-run]').click();
 await page.waitForTimeout(100);assert.deepEqual(calls.find(c=>c.path.endsWith('/investigate')).body,{caseId,target:'fixture@example.org',type:'email',toolId:'nose'});
 assert.equal(await page.locator('[data-tool-id=sherlock]').isDisabled(),true);
 await page.locator('[data-tool-expand=subfinder]').click();assert.match(await page.locator('[data-tool-inspector]').innerText(),/fixture.*MIT/s);await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Batch',exact:true}).click();await page.locator('[data-fuse-csv]').setInputFiles({name:'targets.csv',mimeType:'text/csv',buffer:Buffer.from('target,notes\nalpha.example,"owned, fixture"\nbeta.example,test\nalpha.example,duplicate')});
 await page.waitForFunction(()=>document.querySelector('[data-fuse-list]').value.includes('alpha.example'));
 assert.equal(await page.locator('[data-batch-preview] li').count(),2);await page.locator('[data-fuse-run-all]').click();await page.waitForTimeout(100);
 assert.deepEqual(calls.find(c=>c.path.endsWith('/investigateMany')).body,{caseId,targets:['alpha.example','beta.example'],type:'domain',toolId:'subfinder'});
}));
test('Phone panels fit and retain chat drafts and workspace view when switching',()=>fixture(async(page)=>{
 await page.locator('[data-mobile-panel=tools]').click();await page.locator('[data-tool-search]').fill('subfinder');assert.ok(await page.locator('[data-tool-id=subfinder]').isVisible());
 await page.locator('[data-mobile-panel=chat]').click();await page.locator('[data-ai-chat-input]').fill('Keep this draft');
 await page.locator('[data-mobile-panel=main]').click();await page.selectOption('[data-workspace-view]','charts');assert.ok(await page.locator('.cw-chart').isVisible());
 await page.locator('[data-mobile-panel=chat]').click();assert.equal(await page.locator('[data-ai-chat-input]').inputValue(),'Keep this draft');
 assert.equal(await page.locator('.cw-workspace').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1),true);await screenshot(page,'phone-chat');
 await page.locator('[data-mobile-panel=main]').click();await screenshot(page,'phone-workspace');
},{width:390,height:844}));
test('Narrow desktop and light theme fit three visible panes',()=>fixture(async(page)=>{
 assert.ok(await page.locator('.cw-chat').isVisible());assert.ok(await page.locator('.cw-tools').isVisible());
 assert.equal(await page.locator('.cw-workspace').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);await screenshot(page,'narrow-light');
},{width:1024,height:768,light:true}));
test('Case changes isolate chat drafts, target context and terminal sessions',()=>fixture(async(page,{caseId,secondId,calls})=>{
 await page.locator('[data-ai-chat-input]').fill('First case draft');await page.selectOption('[data-case-select]',secondId);assert.equal(await page.locator('[data-ai-chat-input]').inputValue(),'');assert.equal(await page.locator('[data-fuse-target]').inputValue(),'fixture_user');
 await page.locator('[data-ai-chat-input]').fill('Second case draft');await page.selectOption('[data-case-select]',caseId);assert.equal(await page.locator('[data-ai-chat-input]').inputValue(),'First case draft');
 assert.equal(calls.filter(c=>c.path==='/api/terminal/input').length,0);
},{secondCase:true}));
