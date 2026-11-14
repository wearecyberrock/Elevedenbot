import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classify, digestFolder, reportMd } from '../lib/digest.mjs';
import { privateAddress, assertPublicUrl, brandFromCss, structureFromHtml, rebuild, copySite } from '../lib/sitecopy.mjs';

const fx = (p) => new URL('../fixtures/' + p, import.meta.url).pathname;

test('classifies every kind of target', () => {
  assert.equal(classify('https://github.com/wearecyberrock/Roamies'), 'git');
  assert.equal(classify('https://example.com/page'), 'website');
  assert.equal(classify('npm:left-pad'), 'npm');
  assert.equal(classify('pypi:requests'), 'pypi');
  assert.equal(classify(fx('mcp-tool')), 'folder');
  assert.equal(classify(fx('page.html')), 'binary');
  assert.throws(() => classify('not a thing'), /Unknown target/);
});

test('triage, deconstruct and adapter plan for an MCP tool; nothing is run', () => {
  const r = digestFolder(fx('mcp-tool'), { name: 'demo' });
  assert.equal(r.licence.spdx, 'MIT');
  assert.equal(r.licence.verdict, 'ok');
  assert.ok(r.deconstruct.sockets.includes('Tool (MCP server)'));
  assert.match(r.adapter.contract, /MCP server/);
  assert.deepEqual(r.blockers, []);
  assert.match(r.pin, /^content:[0-9a-f]{16}$/);
  const md = reportMd(r);
  assert.match(md, /## Quarantine \(next\)\n1\. /);
  assert.match(md, /owner step/i);
});

test('no licence blocks at triage', () => {
  const r = digestFolder(fx('no-licence'), { name: 'nolic' });
  assert.equal(r.licence.verdict, 'block');
  assert.equal(r.stage, 'blocked at triage');
  assert.match(r.blockers[0], /Licence/);
});

test('website copy refuses private and non-web addresses before any request', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(privateAddress(ip), ip);
  assert.equal(privateAddress('93.184.216.34'), false);
  await assert.rejects(() => assertPublicUrl('file:///etc/passwd'), /Only http/);
  await assert.rejects(() => assertPublicUrl('http://127.0.0.1:8790/'), /Private/);
  await assert.rejects(() => assertPublicUrl('http://user:pw@example.com/'), /credentials/);
  await assert.rejects(() => assertPublicUrl('http://internal.test/', async () => [{ address: '10.0.0.8' }]), /Private/);
});

test('captures brand and structure, and rebuilds with placeholder copy only', () => {
  const html = fs.readFileSync(fx('page.html'), 'utf8');
  const s = structureFromHtml(html, 'https://sunny.example/');
  assert.equal(s.title, 'Sunny Bakery');
  assert.deepEqual(s.nav, ['Home', 'Menu', 'Contact']);
  assert.ok(s.sections.some((x) => x.kind === 'section' && x.images === 3));
  assert.deepEqual(s.sheets, ['https://sunny.example/site.css', 'https://fonts.googleapis.com/css2?family=Poppins']);
  const b = brandFromCss(s.inlineCss + ' .x{color:#e4572e} h1{font-size:44px}');
  assert.equal(b.colors[0].value, '#e4572e');
  assert.equal(b.fonts[0].family, 'Poppins');
  assert.equal(b.cssVariables['--brand'], '#E4572E');
  const page = rebuild(b, s);
  assert.match(page, /--brand:#e4572e/);
  for (const copied of ['Bread baked at dawn', 'secret family recipe', 'Sunny Bakery', 'a.jpg', 'Sourdough']) assert.ok(!page.includes(copied), copied);
  assert.match(page, /\[Your headline\]/);
});

test('full copy run with a stub network', async () => {
  const html = fs.readFileSync(fx('page.html'), 'utf8');
  const fetchImpl = async (u) => ({ ok: true, status: 200, headers: new Map(), text: async () => (String(u).endsWith('.css') ? '.card{border-radius:16px;box-shadow:0 2px 8px rgba(0,0,0,.2)}' : html) });
  const r = await copySite('http://93.184.216.34/', { fetchImpl });
  assert.equal(r.stylesheets.length, 1);
  assert.ok(r.brand.radii.includes('16px') || r.brand.radii.includes('10px'));
  assert.match(r.designMd, /no text or images were copied/);
});

test('licence gate: strong copyleft (AGPL) is never copied into Assimilis; clean-room advice instead', () => {
  const r = digestFolder(fx('agpl-app'), { name: 'agpl' });
  assert.match(r.licence.spdx, /AGPL/);
  assert.equal(r.licence.verdict, 'block');
  assert.match(r.licence.why, /Clean-room it/);
  assert.equal(r.stage, 'blocked at triage');
});
