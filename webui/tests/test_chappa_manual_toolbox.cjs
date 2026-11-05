'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Tool popups distinguish toolbox installs, source packages, hardware and high-impact tools',()=>fixture(async page=>{
 await page.locator('[data-tool-expand="information_gathering.Masscan"]').click();const popup=page.locator('[data-tool-details]');
 assert.match(await popup.innerText(),/HIGH IMPACT/);assert.match(await popup.innerText(),/Toolbox installation/);assert.match(await popup.innerText(),/Collected archive review/);assert.match(await popup.innerText(),/not access to the native terminal menu/);assert.match(await popup.innerText(),/4.*parallel|parallel.*4/is);
 assert.match(await page.locator('[data-tool-stats]').innerText(),/219 catalogue.*accessible entries.*executable found.*device-dependent/);
 await page.keyboard.press('Escape');await page.locator('[data-tool-expand="mobile_security.Frida"]').click();assert.match(await popup.innerText(),/phone|device|emulator/i);assert.match(await popup.innerText(),/this entry stays available/);assert.equal(await page.locator('[data-catalog-tool="mobile_security.Frida"]').isEnabled(),true);assert.equal(await popup.getByRole('button',{name:'Open native Install / Run menu'}).isEnabled(),true);
},{toolbox:true}));
test('Sidebar opens a real native menu in a new PTY inside the toolbox; shell accepts manual typing', {skip:process.env.CHAPPA_TOOLBOX_LIVE!=='1'},()=>fixture(async(page,{calls})=>{
 await page.locator('[data-catalog-tool="information_gathering.Subfinder"]').click();
 await page.waitForFunction(()=>document.querySelector('.xterm-screen')?.textContent.includes('Options'),{timeout:30000});
 assert.ok(calls.some(c=>c.path==='/api/terminal/input'&&c.body.data==='exec hackingtools --tool information_gathering.Subfinder\r'));
 await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type('99');await page.keyboard.press('Enter');await page.waitForTimeout(300);
 await page.getByRole('button',{name:'Connect terminal',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.xterm-screen').textContent.includes('[toolbox]'));
 await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type("printf 'BROWSER_%s\\n' TOOLBOX");await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.xterm-screen').textContent.includes('BROWSER_TOOLBOX'));
 await page.screenshot({path:process.env.TMPDIR+'/chappa-manual-toolbox.png'});
 await page.keyboard.type('exit');await page.keyboard.press('Enter');
},{toolbox:true}));
