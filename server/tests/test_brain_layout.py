"""DAOP Phase 7: the brain view's layout scales to thousands of memory dots.

The galaxy (sysmap) pushes every dot away from every other with a Coulomb force, k / (d^2 + 100) (AGENTS.md
section 4). Up to 1000 dots it still computes every pair, exactly as before (measured: that is faster there). Above that a Barnes-Hut quadtree groups
far dots, with the same force law. This test runs the World's own code in node: small galaxies are unchanged, large
ones stay within a few percent of the exact forces, and the step time is measured (docs/BRAIN-VIEW.md).
"""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / 'server' / 'static' / 'assimilis-notes.js'

SCRIPT = r"""
const src = require('fs').readFileSync(process.argv[1], 'utf8');
const start = src.indexOf('  // Repulsion between the dots: Coulomb');
const end = src.indexOf('  function sysmapStep(rt) {', start);
const { smRepel, SM_EXACT } = new Function(src.slice(start, end) + '\nreturn { smRepel, SM_EXACT };')();
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function galaxy(n) {                                 // dots spread on a disc at a steady density
  const R = 40 * Math.sqrt(n);
  return Array.from({ length: n }, () => { const r = R * Math.sqrt(rand()), t = rand() * 6.283; return { x: r * Math.cos(t), y: r * Math.sin(t), vx: 0, vy: 0 }; });
}
const copy = (N) => N.map((n) => ({ x: n.x, y: n.y, vx: 0, vy: 0 }));
function exact(N, k) {                               // the reference: every pair, as the galaxy did before
  for (let i = 0; i < N.length; i += 1) for (let j = i + 1; j < N.length; j += 1) {
    const p = N[i], q = N[j], dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2), f = k / (d2 + 100);
    p.vx += dx / d * f; p.vy += dy / d * f; q.vx -= dx / d * f; q.vy -= dy / d * f;
  }
}
const K = 30000, out = { exact_limit: SM_EXACT };
const small = galaxy(1000), a = copy(small), b = copy(small);
exact(a, K); smRepel(b, K);
out.small_max_diff = Math.max(...a.map((p, i) => Math.abs(p.vx - b[i].vx) + Math.abs(p.vy - b[i].vy)));
const big = galaxy(2000), ref = copy(big), bh = copy(big);
exact(ref, K); smRepel(bh, K);
const errs = ref.map((p, i) => Math.hypot(p.vx - bh[i].vx, p.vy - bh[i].vy) / (Math.hypot(p.vx, p.vy) || 1)).sort((x, y) => x - y);
out.err_median = errs[errs.length >> 1]; out.err_p95 = errs[Math.floor(errs.length * 0.95)];
out.err_mean = errs.reduce((s, e) => s + e, 0) / errs.length;
const meanF = ref.reduce((s, p) => s + Math.hypot(p.vx, p.vy), 0) / ref.length;      // inside the disc the pushes
out.err_vs_mean_force = ref.reduce((s, p, i) => s + Math.hypot(p.vx - bh[i].vx, p.vy - bh[i].vy), 0) / ref.length / meanF;  // nearly cancel
const time = (fn, N, runs) => { const t = []; for (let r = 0; r < runs; r += 1) { const c = copy(N); const s = process.hrtime.bigint(); fn(c, K); t.push(Number(process.hrtime.bigint() - s) / 1e6); } return t.sort((x, y) => x - y)[runs >> 1]; };
out.ms = {};
for (const n of [240, 500, 1000, 2000, 5000]) {
  const N = galaxy(n);
  out.ms[n] = { exact: +time(exact, N, n >= 5000 ? 3 : 7).toFixed(2), galaxy: +time(smRepel, N, 7).toFixed(2) };
}
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(shutil.which('node'), 'node is not installed')
class BrainLayoutTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run = subprocess.run(['node', '-e', SCRIPT, str(WORLD)], capture_output=True, text=True, timeout=180)
        if run.returncode:
            raise AssertionError(run.stderr)
        cls.out = json.loads(run.stdout.strip().splitlines()[-1])
        print('\nbrain layout:', json.dumps(cls.out))                   # the numbers docs/BRAIN-VIEW.md records

    def test_small_galaxies_are_computed_exactly_as_before(self):
        self.assertEqual(self.out['exact_limit'], 1000)
        self.assertLess(self.out['small_max_diff'], 1e-9)

    def test_large_galaxies_stay_close_to_the_exact_forces(self):
        self.assertLess(self.out['err_vs_mean_force'], 0.02)                 # measured 2026-11-16: about 1%
        self.assertLess(self.out['err_median'], 0.05)

    def test_the_quadtree_is_faster_where_it_is_used(self):
        for n in ('2000', '5000'):
            self.assertLess(self.out['ms'][n]['galaxy'], self.out['ms'][n]['exact'], n)

    def test_the_cap_is_the_measured_one_and_the_bench_still_fits_the_code(self):
        src = WORLD.read_text(encoding='utf-8')
        self.assertIn('const SM_MAX_LEAVES = 1000;', src)                    # docs/BRAIN-VIEW.md, slice 2
        bench = (ROOT / 'server' / 'tests' / 'brain_draw_bench.html').read_text(encoding='utf-8')
        for marker in ("  // ---- The System Map: the server, canvas and tools as one galaxy (was the System view) ----", "  function sysmapNeedsMotion(rt) {"):
            self.assertIn(marker, bench)
            self.assertIn(marker, src)                                       # the bench slices the real code

    def test_the_force_law_is_still_coulomb(self):
        src = WORLD.read_text(encoding='utf-8')
        block = src[src.index('  // Repulsion between the dots: Coulomb'):src.index('  function sysmapStep(rt) {')]
        self.assertIn('const f = k / (d2 + 100);', block)                     # every pair
        self.assertIn('f = (k * m) / (d2 + 100)', block)                      # a far group, the same law
        self.assertIn('smRepel(N, SM_K * a);', src)


if __name__ == '__main__':
    unittest.main()
