"""Security pass (2026-11-16): a value inside an inline handler's quoted string can't end the string.

The World writes handlers such as onclick="AssimilisWorld.spawnPlugin('${...}')". The browser decodes the attribute's
HTML before it runs the JavaScript, so escHtml() alone let a quote in the value end the string and run code (a file
named  x')-alert(1)-('.png  in the image preview, for example). encodeURIComponent() leaves the quote alone too.
Every quoted handler value now goes through jsStr(), which escapes for JavaScript and then for HTML.
"""
import json
import re
import shutil
import subprocess
import unittest
import urllib.parse
from pathlib import Path

from tests.js_source_extract import extract_function

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / 'static' / 'assimilis-notes.js').read_text(encoding='utf-8')
HANDLER = re.compile(r'on[a-z]+="[^"]*"')
QUOTED = re.compile(r"'\$\{((?:[^{}]|\{[^{}]*\})*)\}'")


class HandlerStringSourceTests(unittest.TestCase):
    def test_every_quoted_handler_value_goes_through_jsstr(self):
        bad = []
        for i, line in enumerate(JS.splitlines(), 1):
            for span in HANDLER.findall(line):
                for expr in QUOTED.findall(span):
                    if not expr.strip().startswith('jsStr('):
                        bad.append((i, expr))
        self.assertEqual(bad, [], 'wrap these in jsStr(): ' + repr(bad[:10]))
        self.assertGreater(JS.count("'${jsStr("), 300)

    def test_eschtml_also_escapes_the_single_quote(self):
        body = extract_function(JS, 'escHtml')
        self.assertIn(".replace(/'/g, '&#39;')", body)


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class HandlerStringRoundTripTests(unittest.TestCase):
    """Builds each handler the way the World does, decodes it the way the browser does, then runs it."""

    PAYLOADS = ["x')-alert(1)-('", "a\\'b", '"><img src=x onerror=alert(1)>', "back\\slash", "line\nbreak",
                "sep arator", "%27already%20encoded", "plain-id_123", ""]

    def run_node(self, payloads):
        script = '\n'.join([
            extract_function(JS, 'escHtml'),
            extract_function(JS, 'jsStr'),
            # The browser's attribute decoding, for the five entities escHtml writes.
            "const decode = (s) => s.replace(/&quot;/g, '\"').replace(/&#39;/g, \"'\").replace(/&lt;/g, '<')"
            ".replace(/&gt;/g, '>').replace(/&amp;/g, '&');",
            'const out = [];',
            'for (const p of JSON.parse(process.argv[1])) {',
            "  const attr = `fn('${jsStr(p)}')`;",
            '  const calls = []; let ran = false;',
            '  try { new Function("fn", "alert", decode(attr))((v) => calls.push(v), () => { ran = true; }); }',
            '  catch (e) { calls.push("ERROR " + e.message); }',
            '  out.push({ calls, ran, raw: attr.includes(\'"\') || attr.includes("<") });',
            '}',
            'process.stdout.write(JSON.stringify(out));',
        ])
        res = subprocess.run(['node', '-e', script, json.dumps(payloads)], capture_output=True, text=True, timeout=30)
        self.assertEqual(res.returncode, 0, res.stderr)
        return json.loads(res.stdout)

    def test_the_handler_gets_the_value_back_and_nothing_else_runs(self):
        for payload, r in zip(self.PAYLOADS, self.run_node(self.PAYLOADS)):
            self.assertEqual(r['calls'], [payload], payload)
            self.assertFalse(r['ran'], payload)
            self.assertFalse(r['raw'], payload)      # no bare " or < left to end the attribute or start a tag

    def test_encoded_ids_still_decode_to_the_original(self):
        # The handlers that pass encodeURIComponent(x) decode it again; jsStr keeps that working.
        payload = "conv'id(1)"
        r = self.run_node([urllib.parse.quote(payload, safe="-_.!~*'()")])[0]   # what encodeURIComponent gives
        self.assertEqual(urllib.parse.unquote(r['calls'][0]), payload)


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class BrainGroupColourTests(unittest.TestCase):
    """A World group's colour reaches a style attribute in the brain view, so only a real colour is used."""

    def test_only_real_colours_are_used(self):
        safe = re.search(r'^  const SM_SAFE_COLOR = .*$', JS, re.M).group(0)
        script = '\n'.join([safe, 'const SM_GROUP_COLORS = { world: "#5fb08f" };', extract_function(JS, 'smColor'),
                            'process.stdout.write(JSON.stringify(JSON.parse(process.argv[1]).map((c) => smColor({ color: c, group: "world" }))));'])
        tries = ['#3d8c6e', 'rgba(61, 140, 110, 0.5)', 'red;background:url(//x)', '"><b>', None]
        res = subprocess.run(['node', '-e', script, json.dumps(tries)], capture_output=True, text=True, timeout=30)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual(json.loads(res.stdout), ['#3d8c6e', 'rgba(61, 140, 110, 0.5)', '#5fb08f', '#5fb08f', '#5fb08f'])
        self.assertIn('style="background:${escHtml(smColor(n))}"', JS)


if __name__ == '__main__':
    unittest.main()
