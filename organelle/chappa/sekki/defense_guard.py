#!/usr/bin/env python3
"""
Assimilis Sekki — Host Defense, Perimeter & Integrity Guard (Chappa, Blue side)
Automated vulnerability auditing, attack surface inspection, brute-force tracking,
secret/file integrity verification, and KVM2 resource shield. Read-only: it never changes the host.

Moved into Assimilis on 2026-11-03 from ElevEden's modules/chappa-bot/scripts/defense_guard.py
(commit 16c36be2), so the Sekki check no longer depends on the old Eden app folder. Run from the
repository to inspect (its git secret-hygiene check reads the current directory).
"""

import sys
import os
import re
import json
import socket
import subprocess
import argparse
import ipaddress
from datetime import datetime

# ANSI Colors
BOLD = "\033[1m"
GREEN = "\033[92m"
CYAN = "\033[96m"
YELLOW = "\033[93m"
RED = "\033[91m"
GRAY = "\033[90m"
RESET = "\033[0m"

def run_cmd(cmd):
    try:
        res = subprocess.run(cmd, shell=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10)
        return res.stdout.strip()
    except Exception as e:
        return f"Error: {e}"

def check_integrity():
    checks = {
        "env_file_present": os.path.exists(".env"),
        "env_git_tracked": False,
        "baselines_present": os.path.exists(os.path.join("knowledge", "baselines")),
        "issues": []
    }
    # Any tracked env file (anywhere in the repo), plus the known customer-data files.
    tracked = run_cmd("git ls-files -- .env ':(glob)**/*.env' config/gemini-fallback.env contacts.json chat_memory.json 2>/dev/null")
    if tracked and not tracked.startswith("Error:"):
        checks["env_git_tracked"] = True
        checks["issues"].append(f"[Critical] Secret or customer file tracked by git: {tracked}")
    return checks

def check_resources():
    mem_raw = run_cmd("free -m 2>/dev/null")
    load_raw = run_cmd("cat /proc/loadavg 2>/dev/null")
    res = {
        "load_avg": load_raw.split()[0] if load_raw and not load_raw.startswith("Error:") else "N/A",
        "memory_mb": {},
        "warnings": []
    }
    if mem_raw and "Mem:" in mem_raw:
        for line in mem_raw.split("\n"):
            if line.startswith("Mem:"):
                parts = line.split()
                if len(parts) >= 7:
                    total, used, avail = int(parts[1]), int(parts[2]), int(parts[6])
                    res["memory_mb"] = {"total": total, "used": used, "available": avail}
                    if total > 0 and (avail / total) < 0.12:
                        res["warnings"].append(f"[Warning] Low available RAM on server: {avail}MB free of {total}MB.")
    return res

def parse_listeners(output):
    listeners = []
    seen = set()
    for line in output.splitlines():
        endpoint = next((part for part in line.split() if re.search(r":\d+$", part)), None)
        if endpoint is None:
            continue
        address, port_text = endpoint.rsplit(":", 1)
        port = int(port_text)
        if not 1 <= port <= 65535:
            continue
        address = address.strip("[]")
        try:
            public = address == "*" or not ipaddress.ip_address(address).is_loopback
        except ValueError:
            continue
        key = (address, port)
        if key in seen:
            continue
        seen.add(key)
        listeners.append({"port": port, "public": public, "raw": line.strip()})
    return listeners

def audit_host():
    # A failed probe is not evidence of an inactive (or active) firewall.
    ufw_status = "unknown"
    ufw_output = "Unavailable"
    ufw_reason = "command_failed"
    try:
        probe = subprocess.run(["ufw", "status"], stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, text=True, timeout=10)
        if probe.returncode == 0:
            ufw_output = probe.stdout.strip()
            match = re.search(r"^Status: (active|inactive)\s*$", ufw_output, re.MULTILINE)
            if match:
                ufw_status = match.group(1)
                ufw_reason = None
            else:
                ufw_reason = "unrecognized_output"
    except (OSError, subprocess.SubprocessError):
        ufw_reason = "command_unavailable"

    report = {
        "engine": "Sekki Defense Guard",
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "system": {
            "os": run_cmd("uname -srmo 2>/dev/null || ver"),
            "uptime": run_cmd("uptime -p 2>/dev/null || echo 'N/A'"),
            "hostname": socket.gethostname()
        },
        "firewall": {
            "ufw_status": ufw_output,
            "status": ufw_status,
            "fail2ban": "active" if run_cmd("systemctl is-active fail2ban 2>/dev/null").strip() == "active" else "inactive_or_uninstalled"
        },
        "network_listeners": [],
        "brute_force_attacks": {
            "status": "unknown",
            "failed_attempts": None,
            "top_attacker_ips": []
        },
        "integrity": check_integrity(),
        "resources": check_resources(),
        "security_score": 100,
        "score_scope": "observed_checks_only",
        "status": "unknown",
        "scan_complete": False,
        "coverage_scope": "UFW status and /var/log/auth.log readability only; not a host protection assessment",
        "coverage": {
            "firewall": {"available": ufw_status != "unknown", "status": ufw_status,
                         "source": "ufw status", "reason": ufw_reason},
            "ssh_auth": {"available": False, "status": "unknown",
                         "source": "/var/log/auth.log", "reason": "unavailable"}
        },
        "unavailable": [],
        "warnings": [],
        "recommendations": []
    }

    # Audit listening ports via ss or netstat
    net_output = run_cmd("ss -tulpn 2>/dev/null || netstat -tuln 2>/dev/null")
    report["network_listeners"] = parse_listeners(net_output)

    # Security risk rules
    risky_exposed_ports = {
        21: ("FTP", "Critical", "Unencrypted FTP server exposed to internet"),
        23: ("Telnet", "Critical", "Cleartext Telnet protocol active"),
        3306: ("MySQL", "High", "MySQL database listening publicly"),
        5432: ("PostgreSQL", "High", "PostgreSQL database listening publicly"),
        6379: ("Redis", "Critical", "Redis open without perimeter isolation"),
        27017: ("MongoDB", "High", "MongoDB database listening publicly"),
        8642: ("Hermes-API", "Critical", "Hermes API port exposed publicly; must bind to 127.0.0.1 only")
    }

    for item in report["network_listeners"]:
        p = item["port"]
        if item["public"] and p in risky_exposed_ports:
            svc, severity, desc = risky_exposed_ports[p]
            report["security_score"] -= 15
            report["recommendations"].append(f"[{severity}] Port {p} ({svc}): {desc}. Bind to 127.0.0.1 or block via UFW.")

    for issue in report["integrity"].get("issues", []):
        report["security_score"] -= 25
        report["recommendations"].append(issue)

    for warn in report["resources"].get("warnings", []):
        report["security_score"] -= 5
        report["recommendations"].append(warn)

    # Inspect only this log; journald, rotated logs and other auth sources are
    # not covered. Readability does not establish complete SSH telemetry.
    auth_log = "/var/log/auth.log"
    try:
        with open(auth_log, "r", errors="ignore") as f:
            logs = f.read()
        report["coverage"]["ssh_auth"].update(available=True, status="observed", reason=None)
        report["brute_force_attacks"]["status"] = "observed"
        failed = re.findall(r"Failed password for .* from ([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)", logs)
        report["brute_force_attacks"]["failed_attempts"] = len(failed)
        ip_counts = {}
        for ip in failed:
            ip_counts[ip] = ip_counts.get(ip, 0) + 1
        sorted_ips = sorted(ip_counts.items(), key=lambda x: x[1], reverse=True)[:10]
        report["brute_force_attacks"]["top_attacker_ips"] = [{"ip": ip, "count": cnt} for ip, cnt in sorted_ips]
        if len(failed) > 50:
            report["security_score"] -= 10
            report["recommendations"].append(f"[Warning] High SSH brute force volume: {len(failed)} failed attempts. Consider enabling fail2ban and key-only auth.")
    except OSError as error:
        report["coverage"]["ssh_auth"]["reason"] = (
            "permission_denied" if isinstance(error, PermissionError) else
            "not_found" if isinstance(error, FileNotFoundError) else "read_failed"
        )

    if ufw_status == "inactive":
        report["recommendations"].append(
            "[Warning] UFW reports inactive. Have an authorized operator review perimeter policy; "
            "other firewall implementations and upstream controls were not assessed."
        )

    for name, label in (("firewall", "firewall (UFW)"), ("ssh_auth", "SSH/auth")):
        if not report["coverage"][name]["available"]:
            report["unavailable"].append(name)
            warning = (f"[Coverage warning] {label} telemetry unavailable; status unknown. "
                       "Have an authorized operator verify this read-only check; "
                       "the observed-check score does not establish host protection.")
            report["warnings"].append(warning)
            report["recommendations"].append(warning)
    report["scan_complete"] = not report["unavailable"]
    report["status"] = "observed" if report["scan_complete"] else "unknown"

    report["security_score"] = max(10, min(100, report["security_score"]))
    return report

def render_cli(report):
    print(f"{CYAN}{BOLD}")
    print("==================================================================")
    print("     🛡️  CHAPPA SEKKI — HOST DEFENSE & PERIMETER AUDITOR          ")
    print("  Attack Surface • Sockets • SSH Intrusion • Integrity • KVM2     ")
    print("==================================================================")
    print(f"{RESET}")

    score = report["security_score"]
    score_color = GREEN if score >= 85 else (YELLOW if score >= 65 else RED)
    print(f"{BOLD}Host:{RESET} {report['system']['hostname']} | {BOLD}OS:{RESET} {report['system']['os']}")
    print(f"{BOLD}Sekki Defense Score (observed checks only):{RESET} {score_color}{BOLD}{score} / 100{RESET}")
    print(f"{YELLOW}Assessment: {report['status'].upper()}; score does not establish host protection.{RESET}")
    print(f"Coverage: {report['coverage_scope']}")
    print(f"Firewall (UFW): {report['firewall']['status']}\n")

    print(f"{BOLD}[+] Active Listening Sockets:{RESET}")
    for item in report["network_listeners"][:10]:
        pub_tag = f"{RED}[PUBLIC]{RESET}" if item["public"] else f"{GREEN}[LOCAL]{RESET}"
        print(f"  {pub_tag} Port {BOLD}{item['port']}{RESET}")

    bf = report["brute_force_attacks"]
    print(f"\n{BOLD}[+] SSH Intrusion & Brute Force Telemetry:{RESET}")
    print(f"  Total Failed Passwords Logged: {YELLOW}{bf['failed_attempts']}{RESET}")
    if bf["top_attacker_ips"]:
        print(f"  Top Attacker IPs (Ban Candidates):")
        for atk in bf["top_attacker_ips"]:
            print(f"    {RED}✖{RESET} {BOLD}{atk['ip']:<16}{RESET} ({atk['count']} attempts) -> {CYAN}ufw insert 1 deny from {atk['ip']}{RESET}")
    elif bf["status"] == "unknown":
        print(f"  {YELLOW}UNKNOWN: SSH/auth telemetry unavailable; attacks cannot be assessed.{RESET}")
    else:
        print("  No matching failed-password entries in the inspected log; not proof of no attacks.")

    integ = report.get("integrity", {})
    print(f"\n{BOLD}[+] Sekki Secret & Baseline Integrity:{RESET}")
    print(f"  Git Secret Hygiene: {RED + 'EXPOSED' + RESET if integ.get('env_git_tracked') else GREEN + 'CLEAN (untracked)' + RESET}")
    print(f"  Playbook Baselines: {GREEN + 'PRESENT' + RESET if integ.get('baselines_present') else YELLOW + 'MISSING' + RESET}")

    print(f"\n{BOLD}[+] Hardening & Defense Recommendations:{RESET}")
    if report["recommendations"]:
        for rec in report["recommendations"]:
            print(f"  {YELLOW}⚠{RESET} {rec}")
    else:
        print("  No findings in observed checks; this is not proof of host protection.")

    print(f"\n{GRAY}Sekki defense audit completed at {report['timestamp']}.{RESET}\n")

def main():
    parser = argparse.ArgumentParser(description="Chappa Sekki Defense Guard")
    parser.add_argument("--mode", choices=["audit", "bruteforce", "integrity", "resources"], default="audit", help="Sekki defense check mode")
    parser.add_argument("--json", action="store_true", help="Output pure JSON format")
    args = parser.parse_args()

    report = audit_host()
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        render_cli(report)

if __name__ == "__main__":
    main()
