// Carmic clips in a real browser: one long video in, draft shorts out (webui/api/world_clips.py).
// Run against a started Assimilis server, with a real talking video (a minute or more, with speech):
//   BASE=http://127.0.0.1:8790 VIDEO=/path/to/talk.mp4 node tests/browser_carmic_clips_e2e.mjs [screenshot dir]
// Checks: the navbar's Carmic tab opens Carmic with its Editor and Clips tabs; the Clips screen says what this
// machine can do; a video uploads and is cut into clips; each clip plays in the browser at 1080x1920 with sound; a
// title edit saves and survives a reload; a clip goes into the Vault with a note and onto the canvas as a video
// object; a clip is cut by hand and cut again with new times; the same drafts show in the Carmic object on the canvas; deleting works; no page errors and no failed calls; phone width fits.
// What it needs on the machine is what the feature needs: ffmpeg, and for the full run faster-whisper and MediaPipe
// (ASSIMILIS_CLIPS_PYTHON, ASSIMILIS_CLIPS_FACE_MODEL). Without them the screen says so and STRICT=0 accepts that.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const B = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const VIDEO = process.env.VIDEO || '';
const SHOTS = process.argv[2] || '/tmp';
const STRICT = process.env.STRICT !== '0';
const WAIT = Number(process.env.WAIT_MS || 600000);
let failed = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed += 1; };

if (!VIDEO || !existsSync(VIDEO)) { console.log('FAIL set VIDEO to a real talking video file'); process.exit(1); }

// CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome
// (Playwright's own Chromium may not decode AAC sound, and the sound check then reports that).
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  // Every failed call and console error is counted, except these, which are printed instead of hidden:
  //  * calls the World itself makes that a bare local server has nothing behind: the control plane (/assimilis-api/,
  //    a separate service on the real server) and the skills list (needs the Hermes agent installed);
  //  * the editor asking for the Design Library's index when the Library is still empty (the file API answers 404
  //    for a file that is not there; the editor then says "Library empty");
  //  * the server's report-only security policy noting that a page was framed (it blocks nothing).
  //  * the editor's fence refusing the editor of an object the server's copy replaced (see the pageerror handler).
  // None of them is a Carmic clips call. OTHER_CALLS=1 counts them all.
  const ALL = process.env.OTHER_CALLS === '1';
  const errs = [], bad = [], other = new Set();
  const note = (line, url) => {
    const here = /^\/assimilis-api\/|^\/api\/skills$/.test(url.pathname)
      || (url.pathname === '/api/file' && url.searchParams.get('path') === '.assimilis-library/index.json');
    if (here && !ALL) other.add(line); else bad.push(line);
  };
  const watch = (pg) => {
    pg.on('pageerror', (e) => {
      // A browser that has never opened the Carmic tab makes its Carmic object, then takes the server's copy of that
      // tab's canvas and drops its own. If the dropped object's editor had already started, the editor's own fence
      // refuses it once ("Editor lease revoked"): that is the fence working, and the kept object starts a new editor
      // (checked below). Printed, not counted.
      if (!ALL && /^Editor lease revoked|^Workspace session changed/.test(e.message)) other.add("pageerror: a dropped object's editor was fenced off");
      else errs.push(e.message);
    });
    pg.on('dialog', (d) => d.accept());
    pg.on('console', (m) => {
      if (m.type() !== 'error' || /^Failed to load resource/.test(m.text())) return;
      if (!ALL && /report-only Content Security Policy/.test(m.text())) other.add('console: report-only policy noted a framed page');
      else errs.push('console: ' + m.text());
    });
    pg.on('response', (r) => { const u = new URL(r.url()); if (r.status() >= 400) note(r.status() + ' ' + r.request().method() + ' ' + u.pathname, u); });
    pg.on('requestfailed', (r) => { const why = (r.failure() || {}).errorText || '', u = new URL(r.url()); if (!/ERR_ABORTED/.test(why)) note('failed ' + r.method() + ' ' + u.pathname + ' ' + why, u); });
  };
  watch(p);

  // 1. The navbar tab.
  await p.goto(B + '/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(2000);
  const tabs = await p.evaluate(() => window.AssimilisShell && window.AssimilisShell.tabs());
  ok(Array.isArray(tabs) && tabs.includes('carmic'), 'the navbar has a Carmic tab');
  // Open a tab the way a person would: the bar's tab, or, while the bar is hidden, the drop-down behind the handle.
  const openTab = async (id) => {
    if (await p.$eval('#asBar', (x) => getComputedStyle(x).display !== 'none')) return p.click('#as-tab-' + id);
    if (await p.$eval('#asDropMenu', (m) => m.hidden)) await p.click('#asDropHandle');
    return p.click('.as-drop-item[data-tab="' + id + '"]');
  };
  await openTab('carmic');
  const frameOf = async () => {
    for (let i = 0; i < 60; i += 1) {
      const f = p.frames().find((x) => x.url().includes('solo=carmic'));
      if (f) return f;
      await p.waitForTimeout(250);
    }
    return null;
  };
  let f = await frameOf();
  ok(!!f, 'the Carmic tab frames a World that shows only Carmic');
  await f.waitForSelector('.carmic-tabs', { timeout: 30000 });
  ok(await f.locator('.carmic-tabs [role="tab"]').count() === 2, 'Carmic has two tabs: Editor and Clips');

  await f.waitForSelector('iframe[id^="carmic-frame-"]', { timeout: 60000 });
  ok(true, 'the Editor tab still opens the editor in its workspace session');

  // 2. The Clips screen and what this machine can do.
  await f.click('.carmic-tabs >> text=Clips');
  await f.waitForSelector('.cc-tool', { timeout: 30000 });
  const tools = await f.$$eval('.cc-tool', (els) => els.map((e) => [e.querySelector('b').textContent, e.classList.contains('ok'), e.querySelector('span').textContent]));
  console.log('     this machine: ' + tools.map((t) => t[0] + (t[1] ? ' yes' : ' NO (' + t[2] + ')')).join('; '));
  ok(tools.length === 5, 'five tool lines say what this machine can do');
  const has = Object.fromEntries(tools.map((t) => [t[0], t[1]]));
  if (STRICT) ok(has['Cutting'] && has['Word times'] && has['Face following'] && has['Burned-in captions'], 'cutting, word times, face following and captions are all here (STRICT=0 to accept less)');
  ok((await f.locator('.cc-hint').innerText()).includes('nothing is posted'), 'the screen says clips stay drafts and nothing is posted');

  // 3. Upload a long video and make clips.
  const before = await f.locator('.cc-job').count();
  await f.setInputFiles('input[id^="cc-file-"]', VIDEO);
  await f.selectOption('select[id^="cc-count-"]', '3');
  await f.selectOption('select[id^="cc-length-"]', 'short');
  await f.click('.cc-new >> text=Make clips');
  await f.waitForFunction((n) => document.querySelectorAll('.cc-job').length === n + 1, before, { timeout: 120000 });
  ok(true, 'the video uploaded in pieces and shows in the list');
  await f.waitForSelector('.cc-step.working, .cc-step.done', { timeout: 60000 });
  await p.screenshot({ path: SHOTS + '/carmic-clips-working.png' });
  await f.waitForFunction(() => {
    const steps = [...document.querySelectorAll('.cc-step')];
    return steps.length === 5 && !document.querySelector('.cc-jobhead button.o-btn:not(.danger)')?.textContent.includes('Stop')
      && steps.every((s) => /done|failed|skipped|stopped/.test(s.className));
  }, null, { timeout: WAIT });
  const steps = await f.$$eval('.cc-step', (els) => els.map((e) => [e.querySelector('b').textContent, e.className.replace('cc-step ', ''), (e.querySelector('span') || {}).textContent || '']));
  for (const s of steps) console.log('     ' + s[1].padEnd(8) + s[0] + ': ' + s[2]);
  if (STRICT) ok(steps.every((s) => s[1] === 'done'), 'all five steps finished');
  else ok(steps.every((s) => s[1] === 'done' || s[2].length > 8), 'every step either finished or says plainly why it did not');
  const cards = await f.locator('.cc-card').count();
  ok(cards >= 1 || !STRICT, 'clips were made: ' + cards);

  if (cards) {
    // 4. Each clip really plays: the browser decodes it at 1080x1920, with sound, for the length the card says.
    const played = await f.evaluate(async () => {
      const out = [];
      for (const v of document.querySelectorAll('.cc-card video')) {
        v.preload = 'auto'; v.muted = true;
        await new Promise((res) => { if (v.readyState >= 2) return res(); v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', res, { once: true }); v.load(); setTimeout(res, 20000); });
        try { await v.play(); await new Promise((r) => setTimeout(r, 700)); v.pause(); } catch (_) {}
        const c = document.createElement('canvas'); c.width = 54; c.height = 96;
        const g = c.getContext('2d'); g.drawImage(v, 0, 0, 54, 96);
        const px = g.getImageData(0, 0, 54, 96).data; let sum = 0, min = 255, max = 0;
        for (let i = 0; i < px.length; i += 4) { const y = px[i] + px[i + 1] + px[i + 2]; sum += y; min = Math.min(min, y); max = Math.max(max, y); }
        out.push({ w: v.videoWidth, h: v.videoHeight, d: v.duration, t: v.currentTime, err: v.error ? v.error.message : '', spread: max - min,
          audio: (v.webkitAudioDecodedByteCount || 0) > 0 || (v.mozHasAudio === true) || (v.audioTracks ? v.audioTracks.length > 0 : null) });
      }
      return out;
    });
    console.log('     decoded: ' + played.map((v) => v.w + 'x' + v.h + ' ' + (v.d || 0).toFixed(1) + 's').join(', '));
    ok(played.every((v) => v.w === 1080 && v.h === 1920 && !v.err), 'every clip decodes in the browser at 1080x1920');
    ok(played.every((v) => v.d >= 10 && v.d <= 95), 'every clip lasts 10 to 95 seconds');
    ok(played.every((v) => v.t > 0.2 && v.spread > 60), 'every clip plays, and its frames are a real picture (not one flat colour)');
    ok(played.every((v) => v.audio !== false), 'every clip has sound the browser decodes');
    const first = f.locator('.cc-card').first();
    const tagText = await first.locator('.cc-tags').innerText();
    console.log('     first clip: ' + tagText.replace(/\n/g, ', '));
    if (STRICT) ok(/follows the face/.test(tagText) && /captions burned in/.test(tagText), 'the first clip follows the face and has captions burned in');
    ok(await first.locator('.cc-part').count() >= 5, 'the card shows the score and its parts');
    const srtHref = await first.locator('a:has-text("Captions")').getAttribute('href').catch(() => null);
    if (srtHref) {
      const srt = await f.evaluate(async (u) => (await fetch(u)).text(), srtHref);
      ok(/^1\n00:00:0\d,\d{3} --> /.test(srt), 'the .srt has word-timed lines');
    } else ok(!STRICT, 'the first clip has an .srt');
    const dl = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), first.locator('a:has-text("Download MP4")').click()]).then((x) => x[0]).catch(() => null);
    ok(!!dl && /\.mp4$/.test(dl.suggestedFilename()), 'Download MP4 gives a file: ' + (dl ? dl.suggestedFilename() : 'none'));
    await p.screenshot({ path: SHOTS + '/carmic-clips-done.png', fullPage: false });

    // 5. Edit a title and save it.
    const TITLE = 'Edited in the browser ' + Date.now();
    await first.locator('input[id^="cc-title-"]').fill(TITLE);
    await first.locator('textarea[id^="cc-desc-"]').fill('A draft description, typed by hand.');
    await first.locator('.cc-actions .o-btn.go').click();
    await f.waitForFunction(() => document.querySelector('.cc-card .cc-field em')?.textContent === 'edited by you', null, { timeout: 15000 });
    ok(true, 'Save keeps the title and marks it as edited by you');

    // 6. Reload: the tab, the video and the edit are still there.
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForTimeout(1500);
    if (!(await p.evaluate(() => window.AssimilisShell.current() === 'carmic'))) await openTab('carmic');
    f = await frameOf();
    await f.waitForSelector('.cc-card', { timeout: 30000 });
    ok(await f.locator('.cc-card input[id^="cc-title-"]').first().inputValue() === TITLE, 'after a reload the Clips tab opens again with the saved title');
    ok(await f.locator('.cc-card').count() === cards, 'after a reload the same clips are there: ' + cards);
    ok(await f.locator('select[id^="cc-count-"]').inputValue() === '3' && await f.locator('select[id^="cc-length-"]').inputValue() === 'short', "after a reload the form shows this video's own settings");
    ok(await f.locator('iframe[id^="carmic-frame-"]').count() === 0, 'the editor is not started while only Clips is open');
    await f.click('.carmic-tabs >> text=Editor');
    await f.waitForSelector('iframe[id^="carmic-frame-"]', { timeout: 60000 });
    await f.click('.carmic-tabs >> text=Clips');
    ok(await f.locator('iframe[id^="carmic-frame-"]').count() === 1 && await f.locator('.cc-card').count() === cards, 'switching tabs keeps both the editor and the clips in place');

    // 6b. Into the Vault, and onto the canvas (a navbar tab hands the clip to the Canvas tab; it never writes it itself).
    const firstCard = f.locator('.cc-card').first();
    await firstCard.locator('.cc-actions >> text=Save to Vault').click();
    await f.waitForSelector('.cc-card .cc-kept', { timeout: 30000 });
    const keptLine = await firstCard.locator('.cc-kept').innerText();
    ok(keptLine.startsWith('In the Vault: Clips/Edited in the browser'), 'Save to Vault says where the note is: ' + keptLine);
    ok(await firstCard.locator('.cc-actions >> text=Save to Vault').count() === 0, 'a clip in the Vault does not offer to be saved twice');
    const note = await f.evaluate(async (path) => {
      const token = ((await (await fetch('/', { credentials: 'include', cache: 'no-store' })).text()).match(/csrfToken\s*:\s*"([^"]*)"/) || [])[1] || '';
      const r = await fetch('/api/world/vault', { method: 'POST', credentials: 'include', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { 'X-Hermes-CSRF-Token': token } : {}), body: JSON.stringify({ op: 'read', path }) });
      return r.ok ? (await r.json()).content : 'HTTP ' + r.status;
    }, keptLine.replace('In the Vault: ', ''));
    ok(/!\[\[.+\.mp4\]\]/.test(note) && note.includes('Status: draft. Not posted anywhere.') && note.includes('## What is said'), 'the note in the Vault embeds the clip and says it is a draft');
    await firstCard.locator('.cc-actions >> text=Put on canvas').click();
    // After the reload only the Carmic tab is loaded, so the clip waits in the inbox until the Canvas tab opens.
    await openTab('canvas');
    let canvasFrame = null;
    for (let i = 0; i < 80 && !canvasFrame; i += 1) {
      canvasFrame = p.frames().find((x) => /^https?:/.test(x.url()) && /\/world$/.test(new URL(x.url()).pathname) && !x.url().includes('solo=')) || null;
      if (!canvasFrame) await p.waitForTimeout(250);
    }
    ok(!!canvasFrame, 'the Canvas tab opens');
    if (canvasFrame) {
      await canvasFrame.waitForFunction((title) => window.AssimilisWorld.getState().objects.some((x) => x.type === 'video' && x.title === title.slice(0, 80)), TITLE, { timeout: 30000 }).catch(() => {});
      const placed = await canvasFrame.evaluate(async (title) => {
        const o = window.AssimilisWorld.getState().objects.find((x) => x.type === 'video' && x.title === title.slice(0, 80));
        if (!o) return { found: false, relative: false, w: 0, h: 0 };
        const v = document.querySelector('#body-' + o.id + ' video');
        if (v) await new Promise((res) => { if (v.readyState >= 1) return res(); v.addEventListener('loadedmetadata', res, { once: true }); v.addEventListener('error', res, { once: true }); v.load(); setTimeout(res, 15000); });
        return { found: true, id: o.id, relative: /^api\/world\/carmic\/clips\/file\//.test(o.videoUrl), w: v ? v.videoWidth : 0, h: v ? v.videoHeight : 0 };
      }, TITLE);
      ok(placed.found && placed.relative, 'the clip is a video object on the main canvas, with the saved title');
      ok(placed.w === 1080 && placed.h === 1920, 'the canvas object plays the clip: ' + placed.w + 'x' + placed.h);
      ok(await f.evaluate(() => !window.AssimilisWorld.getState().objects.some((x) => x.type === 'video')), "the Carmic tab's own World did not get the object");
    }
    await openTab('carmic');
    await f.waitForSelector('.cc-card', { timeout: 15000 });

    // 7. Cut a clip by hand, then cut it again with new times.
    await f.fill('input[id^="cc-add-a-"]', '0:04');
    await f.fill('input[id^="cc-add-b-"]', '0:12');
    await f.click('.cc-add >> text=Add clip');
    await f.waitForFunction((n) => document.querySelectorAll('.cc-card').length === n + 1 && document.querySelectorAll('.cc-card video').length === n + 1, cards, { timeout: 180000 });
    const hand = f.locator('.cc-card').last();
    ok((await hand.locator('.cc-score').innerText()) === 'By hand', 'a clip cut by hand appears, marked as not scored');
    ok(/8\.\d s/.test(await hand.locator('.cc-tags').innerText()), 'the hand-cut clip lasts the 8 seconds asked for');
    await hand.locator('input[id^="cc-b-"]').fill('15');
    await hand.locator('.cc-actions .o-btn.go').click();
    await f.waitForFunction(() => /11\.\d s/.test([...document.querySelectorAll('.cc-card')].pop().querySelector('.cc-tags')?.textContent || ''), null, { timeout: 180000 });
    ok(true, 'changing its end time cuts it again: now 11 seconds');

    // 8. The same drafts in the Carmic object on the canvas.
    const c = await ctx.newPage();
    watch(c);
    await c.goto(B + '/world', { waitUntil: 'networkidle' });
    await c.waitForTimeout(3000);
    const objId = await c.evaluate(() => {
      const st = window.AssimilisWorld.getState ? window.AssimilisWorld.getState() : null;
      const have = st && st.objects && st.objects.find((o) => o.type === 'app' && o.appId === 'carmic');
      const o = have || window.AssimilisWorld.spawnApp('carmic');
      return o && o.id;
    });
    ok(!!objId, 'the canvas has a Carmic object');
    ok((await c.locator('#body-' + objId + ' .app-does').innerText()).includes('Long video to short clips'), "the object's card lists long video to short clips");
    await c.evaluate((id) => window.AssimilisWorld.openApp(id), objId);
    await c.waitForSelector('.carmic-tabs', { timeout: 20000 });
    if (await c.locator('.carmic-clips[hidden]').count()) await c.click('.carmic-tabs >> text=Clips');
    await c.waitForSelector('.cc-card', { timeout: 30000 });
    ok(await c.locator('.cc-card input[id^="cc-title-"]').first().inputValue() === TITLE, 'the canvas object shows the same drafts, with the saved title');
    const beforeVideos = await c.evaluate(() => window.AssimilisWorld.getState().objects.filter((x) => x.type === 'video').length);
    await c.locator('.cc-card').nth(1).locator('.cc-actions >> text=Put on canvas').click();
    await c.waitForFunction((n) => window.AssimilisWorld.getState().objects.filter((x) => x.type === 'video').length === n + 1, beforeVideos, { timeout: 10000 });
    ok(true, 'from the canvas object, Put on canvas adds the video object at once');
    await c.screenshot({ path: SHOTS + '/carmic-clips-canvas.png' });
    // Leave the canvas as it was: take away the video objects this run put there (their clips are deleted below),
    // in this page and in the navbar's Canvas tab, which holds its own copy of the canvas.
    const sweep = () => {
      const st = window.AssimilisWorld.getState();
      for (const o of st.objects.filter((x) => x.type === 'video' && /^api\/world\/carmic\/clips\/file\//.test(x.videoUrl || ''))) window.AssimilisWorld.deleteObject(o.id);
    };
    await c.evaluate(sweep);
    await c.waitForTimeout(1500);
    await c.close();
    const tabCanvas = p.frames().find((x) => /^https?:/.test(x.url()) && /\/world$/.test(new URL(x.url()).pathname) && !x.url().includes('solo='));
    if (tabCanvas) { await tabCanvas.evaluate(sweep); await p.waitForTimeout(6000); }   // long enough for the canvas to save

    // 9. Delete a clip, then the video.
    await f.locator('.cc-card').last().locator('.cc-actions >> text=Delete').click();
    await f.waitForFunction((n) => document.querySelectorAll('.cc-card').length === n, cards, { timeout: 15000 });
    ok(true, 'deleting a clip removes it');
  }

  if (cards) {
    // 9b. Another shape, and looking for something: the moments are found again, square, about a word the video says.
    const word = ((await f.locator('.cc-card textarea[id^="cc-desc-"]').nth(1).inputValue()).match(/[A-Za-z]{6,}/g) || ['because'])
      .sort((a, b) => b.length - a.length)[0].toLowerCase();
    await f.selectOption('select[id^="cc-shape-"]', '1:1');
    await f.fill('input[id^="cc-focus-"]', word);
    await f.click('.cc-jobhead >> text=Find moments again');
    await f.waitForSelector('.cc-step.working', { timeout: 30000 }).catch(() => {});
    await f.waitForFunction(() => {
      const steps = [...document.querySelectorAll('.cc-step')];
      return steps.length === 5 && steps.every((x) => /done|failed|skipped|stopped/.test(x.className)) && !document.querySelector('.cc-card .cc-wait')
        && !!document.querySelector('.cc-jobhead')?.textContent.includes('Find moments again');
    }, null, { timeout: WAIT });
    const momentsNote = await f.locator('.cc-step').nth(1).locator('span').innerText();
    console.log('     looked for "' + word + '": ' + momentsNote);
    const about = (momentsNote.match(/: (\d+) of \d+ are about it/) || [])[1];
    ok(momentsNote.includes('Looking for "' + word + '"') && Number(about) >= 1, 'looking for a word the video says finds moments about it');
    ok(await f.locator('.cc-card .cc-part[title^="Focus"]').count() >= 1, 'the cards show a Focus part in the score');
    const square = await f.evaluate(async () => {
      const out = [];
      for (const v of document.querySelectorAll('.cc-card video')) {
        v.preload = 'auto';
        await new Promise((res) => { if (v.readyState >= 1) return res(); v.addEventListener('loadedmetadata', res, { once: true }); v.addEventListener('error', res, { once: true }); v.load(); setTimeout(res, 20000); });
        out.push(v.videoWidth + 'x' + v.videoHeight);
      }
      return out;
    });
    console.log('     decoded after the change of shape: ' + square.join(', '));
    ok(square.length >= 1 && square.every((x) => x === '1080x1080'), 'every clip is now square: 1080x1080');
    await p.screenshot({ path: SHOTS + '/carmic-clips-square.png' });
  }

  // 10. Phone width.
  await p.setViewportSize({ width: 390, height: 800 });
  await p.waitForTimeout(800);
  f = await frameOf();
  ok(await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone width: no sideways scroll');
  await p.screenshot({ path: SHOTS + '/carmic-clips-phone.png' });
  await p.setViewportSize({ width: 1440, height: 900 });

  if (process.env.KEEP !== '1') {
    const n = await f.locator('.cc-job').count();
    await f.click('.cc-jobhead >> text=Delete video');
    await f.waitForFunction((k) => document.querySelectorAll('.cc-job').length === k - 1, n, { timeout: 15000 });
    ok(true, 'deleting the video removes it and its clips from the server');
  }
  ok(!errs.length, 'no page or console errors ' + errs.slice(0, 4).join(' | '));
  ok(!bad.length, 'no failed calls (no 4xx or 5xx) ' + bad.slice(0, 6).join(' | '));
  if (other.size) console.log('     not counted (see the top of this file for why): ' + [...other].join(' | '));
} finally {
  await b.close();
}
process.exit(failed ? 1 : 0);
