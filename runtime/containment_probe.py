"""Offline containment/dependency probe, NOT an inference worker."""
import hashlib
import importlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys


def main():
    request = json.load(sys.stdin)
    result = {"uid": os.getuid(), "home": os.environ.get("HERMES_HOME")}
    checks = {"nonroot": os.getuid() != 0}
    for name, target in [("engine_readonly", "/engine/.assimilis-write-probe"),
                         ("python_readonly", "/python/.assimilis-write-probe")]:
        try:
            Path(target).write_text("unexpected")
            checks[name] = False
        except OSError:
            checks[name] = True
    home = Path(os.environ["HERMES_HOME"])
    home.mkdir(parents=True, exist_ok=True)
    marker = home / "tenant-marker"
    checks["fresh_state"] = not marker.exists()
    marker.write_text(request["tenant"])
    checks["state_writable"] = marker.read_text() == request["tenant"]
    checks["owner_home_absent"] = not Path("/root/.hermes").exists()
    checks["live_engine_absent"] = not Path("/opt/Elevedenbot").exists()
    checks["docker_socket_absent"] = not Path("/var/run/docker.sock").exists()
    status = Path("/proc/self/status").read_text()
    checks["no_capabilities"] = "CapEff:\t0000000000000000" in status
    checks["no_new_privileges"] = "NoNewPrivs:\t1" in status
    interfaces = sorted(p.name for p in Path("/sys/class/net").iterdir())
    checks["only_loopback"] = interfaces == ["lo"]
    for name, address in [("owner_port_unreachable", ("127.0.0.1", 8790)),
                          ("external_unreachable", ("1.1.1.1", 443))]:
        try:
            with socket.create_connection(address, timeout=0.5):
                checks[name] = False
        except OSError:
            checks[name] = True
    source = Path("/engine/run_agent.py").read_bytes()
    result["engine_run_agent_sha256"] = hashlib.sha256(source).hexdigest()
    checks["pinned_entrypoint"] = result["engine_run_agent_sha256"] == request["entrypoint_sha256"]
    # Fixture only: credentials enter on stdin, then only a child env mapping;
    # never mutate parent/global env or write a credential file.
    old = os.environ.get("OPENAI_API_KEY")
    child_env = dict(os.environ, OPENAI_API_KEY=request["fixture_key"])
    child = subprocess.run([sys.executable, "-c", "import os; print(bool(os.getenv('OPENAI_API_KEY')))"] ,
                           env=child_env, capture_output=True, text=True, check=True)
    checks["child_key_injected"] = child.stdout.strip() == "True"
    checks["parent_env_unchanged"] = os.environ.get("OPENAI_API_KEY") == old
    sys.path.insert(0, "/engine")
    try:
        importlib.import_module("run_agent")
        result["engine_import"] = "ok"
    except Exception as exc:
        result["engine_import"] = {"type": type(exc).__name__, "message": str(exc)}
    result["checks"] = checks
    result["containment_passed"] = all(checks.values())
    print(json.dumps(result, sort_keys=True))
    return 0 if result["containment_passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
