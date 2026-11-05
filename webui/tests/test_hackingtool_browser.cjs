'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('HackingTool button launches the installed isolated upstream TUI over the production PTY',()=>fixture(async(page,{calls})=>{
 await page.getByRole('button',{name:'HackingTool TUI',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.xterm-screen')?.textContent.includes('Information Gathering'),{timeout:30000});
 assert.equal(calls.filter(c=>c.path==='/api/terminal/start').length,1);
 assert.ok(calls.some(c=>c.path==='/api/terminal/input'&&c.body.data==='hackingtool\r'));
 await page.screenshot({path:process.env.TMPDIR+'/chappa-hackingtool-running.png'});
 await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type('/quit');await page.waitForTimeout(350);await page.keyboard.press('Enter');await page.waitForTimeout(500);
 await page.keyboard.type("printf 'HACKINGTOOL_%s\\n' RETURNED");await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.xterm-screen').textContent.includes('HACKINGTOOL_RETURNED'));
}));
