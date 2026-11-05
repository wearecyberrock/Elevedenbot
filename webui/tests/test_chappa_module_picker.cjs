'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Tool search and categories filter the full catalog without starting a lookup',()=>fixture(async(page,{calls})=>{
 await page.locator('[data-tool-search]').fill('subfinder');assert.equal(await page.locator('[data-catalog-tool]').count(),1);assert.equal(await page.locator('[data-tool-id=subfinder]').count(),1);
 await page.locator('[data-tool-search]').fill('');await page.selectOption('[data-ht-category-select]','Information Gathering');assert.ok(await page.locator('[data-catalog-tool]').count()>0);
 assert.equal(calls.filter(c=>/\/(investigate|investigateMany|scan)$/.test(c.path)).length,0);
}));
test('A catalog entry shows its own command and does not pretend a Nose adapter is that tool',()=>fixture(async(page,{calls})=>{
 await page.locator('[data-catalog-tool="information_gathering.Subfinder"]').click();assert.match(await page.locator('[data-tool-inspector]').innerText(),/Subfinder/);assert.match(await page.locator('[data-tool-inspector]').innerText(),/availability checked in terminal/);
 assert.equal(await page.locator('[data-fuse-run]').isDisabled(),true);assert.equal(calls.filter(c=>c.path==='/api/terminal/input').length,0);
 await page.getByRole('button',{name:'Paste command',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[data-nose-status]').textContent.includes('Command pasted'));
 const writes=calls.filter(c=>c.path==='/api/terminal/input');assert.ok(writes.length);assert.equal(writes.some(c=>c.body.data.includes('\r')||c.body.data.includes('\n')),false,'pasting a recipe never executes it');
}));
test('Keyboard tool selection retains focus, supported target type and explicit module',()=>fixture(async page=>{
 await page.locator('[data-tool-id=subfinder]').focus();await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.dataset.toolId),'subfinder');
 await page.selectOption('[data-tool-target-type]','domain');await page.locator('[data-tool-search]').fill('discovery');assert.equal(await page.locator('[data-tool-target-type]').inputValue(),'domain');
 await page.locator('[data-tool-search]').fill('');await page.locator('[data-tool-id=nose]').click();await page.selectOption('[data-lookup-module]','email');await page.locator('[data-tool-search]').fill('references');assert.equal(await page.locator('[data-lookup-module]').inputValue(),'email');
}));
test('Batch preview rejects empty and oversized batches before execution',()=>fixture(async(page,{calls})=>{
 await page.locator('[data-fuse-target]').fill('');await page.getByRole('button',{name:'Batch',exact:true}).click();assert.equal(await page.locator('[data-fuse-run-all]').isDisabled(),true);
 await page.locator('[data-fuse-list]').fill(Array.from({length:21},(_,i)=>'target'+i+'.example').join('\n'));assert.equal(await page.locator('[data-fuse-run-all]').isDisabled(),true);
 assert.equal(calls.filter(c=>c.path.endsWith('/investigateMany')).length,0);
}));
