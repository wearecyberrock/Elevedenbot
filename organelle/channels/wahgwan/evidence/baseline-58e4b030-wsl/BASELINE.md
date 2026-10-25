# Baseline at 58e4b030 (WSL2 Ubuntu 24.04, Python 3.12.3, Node 18.19.1)

Unmodified source at 58e4b0307e94f1bb0f3e9f9dc78f9f375535e009, run with `run_baseline.sh` (copies the code into
the Linux filesystem, isolated venv, hard timeouts per suite). Run at 2026-10-25T13:34:43Z. Raw numbers are in
`summary.txt`. This is a developer-machine baseline: no VPS, no real accounts, no real provider. A passing
fixture is not proof of real delivery.

## Result
| Suite | Result |
|---|---|
| controlplane/tests | 68 tests, 1 error (VPS-only, see below) |
| organelle/channels/wahgwan/tests | 58 tests, OK |
| runtime: authority_ipc, broker_artifact, egress_broker, license_closure, reduced_dependencies, reduced_rootfs, tenant_worker, wheel_unpack | OK |
| runtime/test_wheel_plan | 3 errors: the test needs the `packaging` package. It was added to the script but has not been rerun |
| runtime/test_containment | 0 tests: it is a script for the VPS containment, not a unittest suite |
| node: wahgwan service.test.mjs | 2/2 pass |
| node: webui wahgwan hub/setup/owner-gate | 9/11 pass; 2 browser tests need Puppeteer at the VPS path `/opt/Elevedenbot/.../node_modules/puppeteer` |

## Environment requirements found
- **`TMPDIR` must be set.** It's unset in a fresh shell, and 64 tests failed with `KeyError: 'TMPDIR'` until it was set to
  `/tmp`. The VPS environment sets it.
- **Linux only.** On Windows, `fcntl` and `os.O_NOFOLLOW` don't exist, so most suites can't run there.
- **Run runtime tests from `runtime/`** (or use `discover -s runtime -t runtime`), so their sibling modules import.
- **Test-only Python packages:** cryptography, waitress, packaging.
- **VPS-only tests:**
  - `test_launcher_accounts` expects `/root/.local/bin/assimilis`.
  - The two browser tests expect the VPS Puppeteer path.

## Not done
- No R07 source was edited. R07 is still ACTIVE for VPS worker t_0bbcb2ef until Shakir confirms otherwise.
