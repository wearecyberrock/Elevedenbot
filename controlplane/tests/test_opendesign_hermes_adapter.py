"""Owner-only Design must launch Hermes through the owner's managed profile."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
DEPLOY = ROOT / "webui/deployment/assimilis-opendesign"


class DesignHermesAdapterTests(unittest.TestCase):
    def load_adapter(self):
        path = DEPLOY / "hermes-owner.py"
        self.assertTrue(path.is_file(), "Design needs its own fixed owner-Hermes adapter")
        spec = importlib.util.spec_from_file_location("design_hermes_adapter", path)
        assert spec is not None and spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_fixed_owner_profile_not_design_service_home(self):
        adapter = self.load_adapter()
        original = {"HOME": "/var/lib/assimilis-opendesign", "PATH": "/usr/bin", "HERMES_HOME": "/wrong/profile", "HERMES_RUNTIME_DIR": "/wrong/runtime", "OD_PORT": "7457"}
        with patch.dict(adapter.os.environ, original, clear=True), patch.object(adapter.os, "execve") as execute:
            adapter.main(["acp", "--accept-hooks"])
            executable, argv, env = execute.call_args.args
            self.assertEqual(executable, "/root/.local/bin/hermes")
            self.assertEqual(argv, [executable, "acp", "--accept-hooks"])
            self.assertEqual(env["HERMES_HOME"], "/root/.hermes")
            self.assertNotIn("HERMES_RUNTIME_DIR", env)
            self.assertEqual(env["HOME"], original["HOME"])
            self.assertEqual(env["OD_PORT"], "7457")
            self.assertEqual(dict(adapter.os.environ), original)

    def test_arguments_preserved_without_shell_interpretation(self):
        adapter = self.load_adapter()
        args = ["chat", "-q", "spaces; $(not-a-command) 'quotes'", "--oneshot"]
        with patch.object(adapter.os, "execve") as execute:
            adapter.main(args)
        self.assertEqual(execute.call_args.args[1][1:], args)

    def test_service_uses_supported_hermes_bin_override_only(self):
        service = (DEPLOY / "assimilis-opendesign.service").read_text()
        self.assertIn("Environment=HERMES_BIN=/opt/assimilis/webui/deployment/assimilis-opendesign/hermes-owner.py", service)
        self.assertNotIn("Environment=HERMES_HOME=", service, "Other agents must not inherit a changed Hermes profile")
        self.assertIn("HOME=/var/lib/assimilis-opendesign", service)

    def test_adapter_is_executable_in_git_worktree(self):
        import os
        self.assertTrue(os.access(DEPLOY / "hermes-owner.py", os.X_OK))


if __name__ == "__main__":
    unittest.main()
