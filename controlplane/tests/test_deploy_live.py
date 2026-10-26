"""Offline transaction tests: only disposable files and fake external commands.

Run: python3 -m unittest discover -s controlplane/tests -p test_deploy_live.py -v
No real git mutations, network requests, services, state stores or databases.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "deploy_live.sh"
FAKE = r'''import json, os, pathlib, sys, time
root = pathlib.Path(os.environ['DEPLOY_FIXTURE'])
name = pathlib.Path(sys.argv[0]).name
args = sys.argv[1:]
def event(value):
    with (root / 'events').open('a') as f: f.write(value + '\n')
def head(): return (root / 'head').read_text()
def fail(stage):
    event('test:' + stage)
    if stage == 'node':
        (root / 'tested').touch()
        if os.environ.get('MUTATE') == 'head': (root / 'head').write_text('other')
        if os.environ.get('MUTATE') == 'dirty': (root / 'dirty').touch()
        if os.environ.get('HOLD'):
            (root / 'ready').touch()
            while not (root / 'release').exists(): time.sleep(.01)
    sys.exit(7 if os.environ.get('FAIL_STAGE') == stage else 0)
if name == 'git':
    if args[:1] == ['-C']: args = args[2:]
    if args[0] == 'fetch':
        event('fetch')
        if os.environ.get('FAIL_GIT') == 'fetch': sys.exit(8)
    elif args[0] == 'status':
        if os.environ.get('FAIL_GIT') == 'status': sys.exit(8)
        if os.environ.get('FAIL_GIT') == 'post_status' and (root / 'tested').exists(): sys.exit(8)
        if (root / 'dirty').exists(): print(' M tracked')
    elif args[0] == 'rev-parse':
        if '--git-common-dir' in args: print(root / 'live' / '.git')
        elif args[-1] == 'HEAD': print(head())
        else: print('next')
    elif args[:2] == ['worktree', 'add']:
        tree = pathlib.Path(args[-2]); (tree / 'runtime').mkdir(parents=True, exist_ok=True)
        for n in ('test_first.py', 'test_second.py'): (tree / 'runtime' / n).touch()
        event('worktree:add')
    elif args[:2] == ['worktree', 'remove']: event('worktree:remove')
    elif args[0] == 'diff': print('controlplane/server.py')
    elif args[0] == 'checkout':
        event('checkout:' + args[-1])
        if os.environ.get('FAIL_CHECKOUT') == args[-1]: sys.exit(8)
        (root / 'head').write_text(args[-1])
    elif args[0] == 'switch':
        event('switch')
        if os.environ.get('FAIL_SWITCH') == head(): sys.exit(8)
    else: raise SystemExit('unexpected git: ' + repr(args))
elif name == 'python3':
    if args[:1] == ['-I'] and args[1].endswith('state_backup.py'):
        event('backup')
        if os.environ.get('FAIL_BACKUP'): sys.exit(8)
        os.makedirs(args[3])
        sys.exit(0)
    if '-s' in args:
        fail({'controlplane/tests': 'controlplane', 'organelle/hes/tests': 'hes'}.get(args[args.index('-s')+1], 'channel'))
    fail(pathlib.Path(args[0]).stem)
elif name == 'node': fail('node')
elif name == 'systemctl':
    event('restart:' + head())
    sys.exit(9 if os.environ.get('FAIL_RESTART') in (head(), 'all') else 0)
elif name == 'curl':
    event('health:' + head())
    if os.environ.get('FAIL_HEALTH') in (head(), 'all'): print('503', end='')
    else: print('401' if args[-1].endswith('/v1/login') else '200', end='')
    if os.environ.get('FAIL_CURL') == head(): sys.exit(28)
elif name == 'sleep': pass
elif name in ('cp', 'mkdir'):
    event('forbidden:' + name)
    raise SystemExit('fixture forbids state copies and external directory creation')
else: raise SystemExit('unexpected executable: ' + name)
'''


class DeployLiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="deploy-test-", dir=os.environ.get("TMPDIR"))
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.live = self.root / "live"
        (self.live / ".git").mkdir(parents=True)
        (self.live / "runtime").mkdir()
        (self.root / "head").write_text("prev")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        fake = self.bin / "fake"
        fake.write_text("#!" + sys.executable + "\n" + FAKE)
        fake.chmod(0o755)
        for name in ("git", "python3", "node", "systemctl", "curl", "sleep", "cp", "mkdir"):
            (self.bin / name).symlink_to(fake)
        self.env = dict(os.environ, PATH=str(self.bin) + os.pathsep + os.environ["PATH"],
                        DEPLOY_FIXTURE=str(self.root), ASSIMILIS_LIVE=str(self.live),
                        ASSIMILIS_STATE=str(self.root / "state"), ASSIMILIS_BACKUPS=str(self.root / "backups"),
                        ASSIMILIS_SCRATCH=str(self.root), TMPDIR=str(self.root))

    def run_deploy(self, *args, **env):
        return subprocess.run(["bash", str(SCRIPT), *args], env=dict(self.env, **env),
                              text=True, capture_output=True, timeout=15)

    def events(self):
        path = self.root / "events"
        return path.read_text().splitlines() if path.exists() else []

    def assert_no_deployment(self):
        self.assertFalse(any(e.startswith(("checkout:", "restart:", "health:")) for e in self.events()), self.events())
        self.assertEqual((self.root / "head").read_text(), "prev")

    def test_each_failed_test_stage_stops_check_gate(self):
        stages = ("controlplane", "channel", "hes", "test_first", "test_second", "node")
        for index, stage in enumerate(stages):
            with self.subTest(stage=stage):
                (self.root / "events").write_text("")
                result = self.run_deploy("--check", FAIL_STAGE=stage)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assert_no_deployment()
                self.assertEqual([e[5:] for e in self.events() if e.startswith("test:")], list(stages[:index+1]))

    def test_post_test_head_and_dirty_recheck(self):
        for args in (("--check",), ()):
            for mutation in ("head", "dirty"):
                with self.subTest(args=args, mutation=mutation):
                    (self.root / "head").write_text("prev")
                    (self.root / "dirty").unlink(missing_ok=True)
                    (self.root / "events").write_text("")
                    result = self.run_deploy(*args, MUTATE=mutation)
                    self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                    self.assertIn("changed during tests", result.stdout)
                    self.assertFalse(any(e.startswith(("checkout:", "restart:")) for e in self.events()))

    def test_concurrent_invocation_cannot_even_fetch(self):
        import time
        process = subprocess.Popen(["bash", str(SCRIPT), "--check"], env=dict(self.env, HOLD="1"),
                                   text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        try:
            deadline = time.monotonic() + 10
            while not (self.root / "ready").exists() and time.monotonic() < deadline:
                if process.poll() is not None: break
                time.sleep(.01)
            self.assertTrue((self.root / "ready").exists())
            before = self.events()
            result = self.run_deploy("--check")
            self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("another deployment", result.stdout)
            self.assertEqual(self.events(), before)
        finally:
            (self.root / "release").touch()
            output, errors = process.communicate(timeout=15)
        self.assertEqual(process.returncode, 0, output + errors)

    def test_restart_failure_rolls_back_previous_code(self):
        result = self.run_deploy(FAIL_RESTART="next")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / "head").read_text(), "prev", result.stdout + result.stderr)
        self.assertEqual([e for e in self.events() if e.startswith(("checkout:", "restart:", "health:"))],
                         ["checkout:next", "restart:next", "checkout:prev", "restart:prev"] + ["health:prev"] * 5)
        self.assertIn("code rolled back", result.stdout)
        self.assertIn("DB state was not restored", result.stdout)

    def test_health_failure_rolls_back_previous_code(self):
        result = self.run_deploy(FAIL_HEALTH="next")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / "head").read_text(), "prev", result.stdout + result.stderr)
        self.assertEqual([e for e in self.events() if e.startswith(("checkout:", "restart:"))],
                         ["checkout:next", "restart:next", "checkout:prev", "restart:prev"])
        self.assertIn("healthy again", result.stdout)
        self.assertIn("DB state was not restored", result.stdout)

    def test_health_check_uses_the_assimilis_login_not_the_retired_old_bot(self):
        self.run_deploy()
        script = Path(SCRIPT).read_text()
        self.assertIn('$ORIGIN/assimilis-api/v1/login', script)
        self.assertNotIn('"$ORIGIN/v1/login"', script)

    def test_success_deploys_pinned_target(self):
        result = self.run_deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((self.root / "head").read_text(), "next")
        self.assertEqual([e for e in self.events() if e.startswith(("checkout:", "restart:"))],
                         ["checkout:next", "restart:next"])
        self.assertIn("deployed next; healthy", result.stdout)

    def test_each_failed_test_stage_prevents_deployment(self):
        for stage in ("controlplane", "channel", "hes", "test_first", "test_second", "node"):
            with self.subTest(stage=stage):
                (self.root / "events").write_text("")
                result = self.run_deploy(FAIL_STAGE=stage)
                self.assertNotEqual(result.returncode, 0)
                self.assert_no_deployment()

    def test_status_command_failures_are_not_mistaken_for_clean_tree(self):
        for failure in ("status", "post_status", "fetch"):
            with self.subTest(failure=failure):
                (self.root / "tested").unlink(missing_ok=True)
                (self.root / "events").write_text("")
                result = self.run_deploy("--check", FAIL_GIT=failure)
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assert_no_deployment()

    def test_curl_transport_failure_with_200_output_is_not_healthy(self):
        result = self.run_deploy(FAIL_CURL="next")
        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual((self.root / "head").read_text(), "prev")
        self.assertIn("healthy again", result.stdout)

    def test_checkout_and_branch_switch_failures_roll_back(self):
        for variable in ("FAIL_CHECKOUT", "FAIL_SWITCH"):
            with self.subTest(variable=variable):
                (self.root / "head").write_text("prev")
                (self.root / "events").write_text("")
                result = self.run_deploy(**{variable: "next"})
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual((self.root / "head").read_text(), "prev")
                self.assertNotIn("restart:next", self.events())
                self.assertIn("restart:prev", self.events())

    def test_failed_rollback_checkout_requires_manual_recovery(self):
        result = self.run_deploy(FAIL_HEALTH="next", FAIL_CHECKOUT="prev")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / "head").read_text(), "next")
        self.assertIn("CODE ROLLBACK FAILED", result.stdout)
        self.assertNotIn("healthy again", result.stdout)

    def test_failed_rollback_restart_or_health_requires_manual_recovery(self):
        for failure in ({"FAIL_RESTART": "all"}, {"FAIL_HEALTH": "all"}):
            with self.subTest(failure=failure):
                (self.root / "head").write_text("prev")
                result = self.run_deploy(**failure)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual((self.root / "head").read_text(), "prev")
                self.assertIn("STILL UNHEALTHY", result.stdout)
                self.assertNotIn("healthy again", result.stdout)

    def test_check_only_with_state_runs_tests_but_does_not_deploy(self):
        (self.root / "state").mkdir()
        result = self.run_deploy("--check")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assert_no_deployment()
        self.assertEqual([e for e in self.events() if e.startswith("test:")],
                         ["test:controlplane", "test:channel", "test:hes", "test:test_first", "test:test_second", "test:node"])

    def test_initial_dirty_tree_stops_before_tests(self):
        (self.root / "dirty").touch()
        result = self.run_deploy()
        self.assertNotEqual(result.returncode, 0)
        self.assert_no_deployment()
        self.assertFalse(any(e.startswith("test:") for e in self.events()))

    def test_failed_gate_releases_lock_for_next_check(self):
        result = self.run_deploy("--check", FAIL_STAGE="controlplane")
        self.assertNotEqual(result.returncode, 0)
        result = self.run_deploy("--check")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assert_no_deployment()

    def test_failed_state_backup_prevents_deployment(self):
        result = self.run_deploy(FAIL_BACKUP="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("state backup failed", result.stdout)
        self.assert_no_deployment()

    def test_state_is_backed_up_before_checkout_without_cp(self):
        result = self.run_deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        events = [e for e in self.events() if e in ("backup", "checkout:next")]
        self.assertEqual(events, ["backup", "checkout:next"])
        self.assertFalse(any(e.startswith("forbidden:") for e in self.events()), self.events())
        [backup] = (self.root / "backups").iterdir()
        self.assertEqual((backup / "previous-commit").read_text().strip(), "prev")


if __name__ == "__main__":
    unittest.main()
