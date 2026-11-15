// Tools for the laptop's own brain: requests are parsed strictly; pages, files and commands are guarded.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const t = require('../lib/tools');

test('one tool request per answer, checked', () => {
  assert.deepEqual(t.extractTool('<desktop_tool>{"tool":"search","q":" best phones "}</desktop_tool>'), { tool: 'search', q: 'best phones' });
  assert.equal(t.extractTool('just words'), null);
  assert.match(t.extractTool('<desktop_tool>{"tool":"format_disk"}</desktop_tool>').error, /Unknown tool/);
  assert.match(t.extractTool('<desktop_tool>{bad</desktop_tool>').error, /not valid JSON/);
  assert.deepEqual(t.extractTool('<desktop_tool>{"tool":"list"}</desktop_tool>'), { tool: 'list', path: '~' });
});

test('pages: public web only', () => {
  assert.equal(t.pageUrl('example.com/a').toString(), 'https://example.com/a');
  assert.equal(t.pageUrl('file:///etc/passwd'), null);
  assert.equal(t.pageUrl('http://localhost:8080'), null);
  assert.equal(t.pageUrl('https://user:pw@example.com'), null);
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) assert.ok(t.isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.ok(!t.isPrivateIp(ip), ip);
});

test('files: inside the home folder, never secrets or browser data', () => {
  const home = path.resolve('/home/me');
  assert.equal(t.homePath('~/Documents/a.txt', home).path, path.join(home, 'Documents', 'a.txt'));
  assert.ok(t.homePath('~/../other', home).error);
  assert.ok(t.homePath('/etc/passwd', home).error);
  for (const p of ['~/.ssh/id_rsa', '~/.aws/credentials', '~/project/.env', '~/x/.env.local', '~/AppData/Local/Google/Chrome/User Data/Default/Login Data', '~/.bash_history', '~/vault.kdbx', '~/certs/server.pem'])
    assert.ok(t.homePath(p, home).error, p);
});

test('commands: the plainly destructive ones are refused outright (the rest are shown for approval)', () => {
  for (const c of ['rm -rf /', 'rm -rf ~', 'format c:', 'mkfs.ext4 /dev/sda', 'reg delete HKLM\\Software', 'shutdown /s', 'dd if=/dev/zero of=/dev/sda']) assert.ok(t.runRefusal(c), c);
  for (const c of ['dir', 'ls -la', 'git status', 'python --version']) assert.equal(t.runRefusal(c), '', c);
});

test('page text and search results are read safely', () => {
  assert.equal(t.htmlToText('<script>evil()</script><p>Hello &amp; welcome</p><style>x{}</style>'), 'Hello & welcome');
  assert.equal(t.htmlToText('they&#x27;re 1280&#215;720'), "they're 1280×720");
  const html = '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fphones&amp;rut=x">Best <b>phones</b></a><a class="result__snippet" href="#">Cheap and good.</a>';
  assert.deepEqual(t.parseSearch(html), [{ title: 'Best phones', url: 'https://example.com/phones', snippet: 'Cheap and good.' }]);
});
