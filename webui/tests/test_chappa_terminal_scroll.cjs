'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{fixture}=require('./chappa_workspace_fixture.cjs');
test('Terminal fits all cells inside its padded surface and wheel scrolls real PTY history',()=>fixture(async(page)=>{
 await page.evaluate(()=>{const Native=window.Terminal;window.Terminal=class extends Native{constructor(opts){super(opts);window.testTerminal=this;}};});
 await page.getByRole('button',{name:'Connect terminal',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-terminal-status]').textContent==='Terminal connected');
 await page.waitForTimeout(400);
 const geometry=await page.evaluate(()=>{const host=document.querySelector('[data-terminal-screen]'),screen=host.querySelector('.xterm-screen'),h=host.getBoundingClientRect(),s=screen.getBoundingClientRect(),css=getComputedStyle(host);return {host:{left:h.left,right:h.right,top:h.top,bottom:h.bottom},screen:{left:s.left,right:s.right,top:s.top,bottom:s.bottom},padBottom:parseFloat(css.paddingBottom),rows:window.testTerminal.rows,cols:window.testTerminal.cols};});
 assert.ok(geometry.screen.bottom<=geometry.host.bottom-geometry.padBottom+1,JSON.stringify(geometry));
 assert.ok(geometry.screen.right<=geometry.host.right+1,JSON.stringify(geometry));
 await page.locator('.xterm-helper-textarea').focus();await page.keyboard.type("for i in $(seq 1 150); do printf 'SCROLL_ROW_%s\\n' \"$i\"; done");await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.testTerminal.buffer.active.baseY>100);
 const before=await page.evaluate(()=>window.testTerminal.buffer.active.viewportY);
 await page.locator('.xterm-screen').hover();await page.mouse.wheel(0,-600);await page.waitForTimeout(200);
 assert.ok(await page.evaluate(()=>window.testTerminal.buffer.active.viewportY)<before,'wheel must reveal earlier PTY output');
}));
