"use strict";
const assert = require("assert/strict");
const path = require("path");
const fs = require("fs");
const { ToolLoader } = require("../modules/chappa-bot/loader");
const { execFileSync } = require("child_process");

console.log("🧪 Testing Chappa Super OSINT & Defense Engine...\n");

// 1. Tool Loader Verification
console.log("1️⃣ Testing Tool Loader for new security & OSINT tools...");
const toolsDir = path.join(__dirname, "..", "modules", "chappa-bot", "tools");
const loader = new ToolLoader(toolsDir);
const tools = loader.loadAll();

const superOsint = loader.get("super_osint");
assert.ok(superOsint, "super_osint tool must be loaded");
assert.equal(superOsint.binary, "python3");
assert.equal(superOsint.category, "OSINT & Intelligence");
assert.ok(
  superOsint.commands.some((c) => c.id === "scan_auto"),
  "Must have scan_auto command",
);
assert.ok(
  superOsint.commands.some((c) => c.id === "scan_domain"),
  "Must have scan_domain command",
);

const defenseGuard = loader.get("defense_guard");
assert.ok(defenseGuard, "defense_guard tool must be loaded");
assert.equal(defenseGuard.category, "Cyber Defense & Auditing");

const nmapTool = loader.get("nmap");
assert.ok(nmapTool, "nmap tool must be loaded");

const exifTool = loader.get("exiftool");
assert.ok(exifTool, "exiftool tool must be loaded");

// Assert redundant tools are removed
const removedTools = [
  "sherlock",
  "maigret",
  "holehe",
  "theharvester",
  "hackingtool",
  "httpx",
];
for (const id of removedTools) {
  assert.equal(
    loader.get(id),
    undefined,
    `Redundant tool "${id}" must be removed`,
  );
}
assert.equal(tools.length, 17, "Total tools must be exactly 17 after cleanup");

console.log(
  "   ✅ Tool loader specifications verified! (Total tools: " +
    tools.length +
    ")\n",
);

// 2. Offline scanner contracts: no live source, port probe or host audit runs.
const osintScript = path.join(
  __dirname,
  "..",
  "modules",
  "chappa-bot",
  "scripts",
  "super_osint.py",
);
const defenseScript = path.join(
  __dirname,
  "..",
  "modules",
  "chappa-bot",
  "scripts",
  "defense_guard.py",
);
assert.ok(fs.existsSync(osintScript));
assert.ok(fs.existsSync(defenseScript));
assert(
  superOsint.commands.every(
    (c) => c.args_template.includes("--json") && c.output_parser === "json",
  ),
);
const pyCmd = process.platform === "win32" ? "py" : "python3";
const pyArgs = process.platform === "win32" ? ["-3"] : [];
const program = String.raw`
import sys, json, io, tempfile, os, importlib.util
from unittest.mock import patch, mock_open
from contextlib import redirect_stdout
spec = importlib.util.spec_from_file_location("nose_fixture", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.http_get = lambda *args, **kwargs: None
class Response:
    status = 200
    headers = {"Server": "fixture"}
    def __enter__(self): return self
    def __exit__(self, *args): pass
with patch.object(module.socket, "gethostbyname", return_value="203.0.113.10"), patch.object(module.socket, "socket", side_effect=AssertionError("No port probe allowed")), patch.object(module.urllib.request, "urlopen", return_value=Response()):
    email = module.scan_email("fixture@example.com")
    assert email["domain_address"] == "203.0.113.10"
    assert "mx_host" not in email and email["mx_records"] == []
    domain = module.scan_domain("example.com")
    assert domain["open_common_ports"] == [] and domain["active_probes"] is False
module.http_get = lambda *args, **kwargs: {"status": "success", "lat": 0, "lon": 0}
with patch.object(module.socket, "gethostbyaddr", return_value=("fixture.example", [], [])):
    ip = module.scan_ip("203.0.113.10")
    assert ip["geo"]["lat"] == 0 and "gods_eye_view_url" not in ip
    assert "threat_intel" not in ip
wallet = module.scan_crypto("0x" + "0" * 40)
assert wallet["balance"] is None and "valid_format" not in wallet
with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as f:
    f.write(b"Adobe fixture ASCII camera signature")
    name = f.name
try:
    file_result = module.scan_file(name)
    assert "gps" not in file_result and "metadata" in file_result
finally:
    os.unlink(name)
with patch.object(sys, "argv", ["nose", "+18765550123", "--type", "phone", "--json"]), patch.object(module, "scan_person", side_effect=AssertionError("Phone must not scan usernames")):
    output = io.StringIO()
    with redirect_stdout(output):
        exit_code = module.main()
    phone = json.loads(output.getvalue())
    assert exit_code == 2 and phone["unsupported"] is True and phone["type"] == "phone"
# Exercise defense parsing entirely from fixture command/log inputs.
spec = importlib.util.spec_from_file_location("defense_fixture", sys.argv[2])
defense = importlib.util.module_from_spec(spec)
spec.loader.exec_module(defense)
# Every host subprocess and file read is stubbed: never audit the test machine.
from types import SimpleNamespace
with patch.object(defense.subprocess, "run", return_value=SimpleNamespace(returncode=1, stdout="", stderr="ERROR: You need to be root")), patch.object(defense, "run_cmd", return_value=""), patch.object(defense.os.path, "exists", return_value=False), patch("builtins.open", side_effect=PermissionError("fixture denied")), patch.object(defense.socket, "gethostname", return_value="fixture-host"):
    report = defense.audit_host()
    assert isinstance(report["security_score"], (int, float))
    assert isinstance(report["network_listeners"], list)
    assert report["firewall"]["status"] == "unknown", report["firewall"]
    assert report["brute_force_attacks"]["status"] == "unknown"
    assert report["brute_force_attacks"]["failed_attempts"] is None
    assert report["coverage"]["firewall"]["available"] is False
    assert report["coverage"]["ssh_auth"]["available"] is False
    assert set(report["unavailable"]) == {"firewall", "ssh_auth"}
    assert report["status"] == "unknown" and report["scan_complete"] is False
    assert report["score_scope"] == "observed_checks_only"
    assert any("firewall" in warning.lower() for warning in report["warnings"])
    assert any("SSH/auth" in warning for warning in report["warnings"])
    assert len(report["recommendations"]) >= 2
    output = io.StringIO()
    with redirect_stdout(output):
        defense.render_cli(report)
    rendered = output.getvalue()
    assert "UNKNOWN" in rendered and "observed checks only" in rendered
    assert "No aggressive brute force" not in rendered and "Excellent!" not in rendered
with patch.object(defense.subprocess, "run", return_value=SimpleNamespace(returncode=1, stdout="", stderr="denied")), patch.object(defense, "run_cmd", return_value="inactive"), patch.object(defense.os.path, "exists", return_value=False), patch("builtins.open", side_effect=FileNotFoundError("fixture missing")):
    assert defense.audit_host()["firewall"]["fail2ban"] == "inactive_or_uninstalled"
# Known-inactive UFW is a finding, not an unavailable probe or proof that
# alternative firewall implementations are absent.
with patch.object(defense.subprocess, "run", return_value=SimpleNamespace(returncode=0, stdout="Status: inactive\n", stderr="")) as ufw_probe, patch.object(defense, "run_cmd", return_value=""), patch.object(defense.os.path, "exists", return_value=False), patch("builtins.open", mock_open(read_data="")):
    report = defense.audit_host()
    assert report["firewall"]["status"] == "inactive"
    assert report["coverage"]["firewall"]["available"] is True
    assert report["coverage"]["ssh_auth"]["available"] is True
    assert report["brute_force_attacks"]["failed_attempts"] == 0
    assert report["unavailable"] == [] and report["scan_complete"] is True
    assert report["status"] == "observed", "Never assert that the host is protected"
    assert any("UFW" in rec and "inactive" in rec for rec in report["recommendations"])
    assert ufw_probe.call_count == 1
    assert ufw_probe.call_args.args[0] == ["ufw", "status"]
    assert not ufw_probe.call_args.kwargs.get("shell", False)
    assert ufw_probe.call_args.kwargs["timeout"] == 10
# A successful, active probe plus readable fixture log preserves numeric risk
# scoring, listener deductions, and actual failed-password counts.
auth_fixture = "Failed password for fixture from 203.0.113.10 port 22 ssh2\n" * 51
def fixture_command(cmd):
    return "tcp LISTEN 0 128 0.0.0.0:6379 0.0.0.0:*" if cmd.startswith("ss ") else ""
with patch.object(defense.subprocess, "run", return_value=SimpleNamespace(returncode=0, stdout="Status: active\n", stderr="")), patch.object(defense, "run_cmd", side_effect=fixture_command), patch.object(defense.os.path, "exists", return_value=False), patch("builtins.open", mock_open(read_data=auth_fixture)):
    report = defense.audit_host()
    assert report["firewall"]["status"] == "active"
    assert report["brute_force_attacks"]["status"] == "observed"
    assert report["brute_force_attacks"]["failed_attempts"] == 51
    assert report["brute_force_attacks"]["top_attacker_ips"] == [{"ip": "203.0.113.10", "count": 51}]
    assert report["security_score"] == 75
    assert report["warnings"] == []
# Missing commands, timeout, malformed success, and a failing command that
# prints "active" must never be accepted as observed firewall state.
for probe_result in (FileNotFoundError("fixture"), defense.subprocess.TimeoutExpired("ufw", 10), SimpleNamespace(returncode=0, stdout="unexpected", stderr=""), SimpleNamespace(returncode=1, stdout="Status: active", stderr="permission denied")):
    probe_options = {"side_effect": probe_result} if isinstance(probe_result, Exception) else {"return_value": probe_result}
    with patch.object(defense.subprocess, "run", **probe_options), patch.object(defense, "run_cmd", return_value=""), patch.object(defense.os.path, "exists", return_value=False), patch("builtins.open", side_effect=FileNotFoundError("fixture")), patch.object(sys, "argv", ["defense_guard", "--json"]):
        output = io.StringIO()
        with redirect_stdout(output):
            defense.main()
        report = json.loads(output.getvalue())
        assert report["firewall"]["status"] == "unknown"
        assert report["coverage"]["firewall"]["reason"] is not None
        assert report["coverage"]["ssh_auth"]["reason"] == "not_found"
        assert report["brute_force_attacks"]["failed_attempts"] is None
        assert report["status"] == "unknown" and report["scan_complete"] is False
        assert isinstance(report["security_score"], (int, float))
listeners = defense.parse_listeners("tcp LISTEN 0 128 127.0.0.1:6379 0.0.0.0:*\ntcp LISTEN 0 128 0.0.0.0:6379 0.0.0.0:*\ntcp LISTEN 0 128 [::]:8642 [::]:*\ntcp LISTEN 0 128 [2001:1234::1]:65535 [::]:*")
assert [(item["port"], item["public"]) for item in listeners] == [(6379, False), (6379, True), (8642, True), (65535, True)]
print(json.dumps({"offline": True, "phoneExit": exit_code, "domain": domain["target"]}))
`;
const result = JSON.parse(
  execFileSync(pyCmd, [...pyArgs, "-c", program, osintScript, defenseScript], {
    encoding: "utf8",
    timeout: 10000,
  }),
);
assert.equal(result.offline, true);
assert.equal(result.phoneExit, 2);
assert.equal(result.domain, "example.com");
console.log(
  "PASS Nose/Defense offline contracts: JSON tool output, explicit passive scope, honest MX/crypto/file/IP capabilities, unsupported phone and fixture-only host parsing.",
);
