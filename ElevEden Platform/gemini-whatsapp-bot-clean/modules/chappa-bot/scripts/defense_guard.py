#!/usr/bin/env python3
"""
Chappa Host Defense & Perimeter Security Guard
Automated vulnerability auditing, attack surface inspection, and brute-force tracking.
"""

import sys
import os
import re
import json
import socket
import subprocess
import argparse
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

def audit_host():
    report = {
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "system": {
            "os": run_cmd("uname -srmo 2>/dev/null || ver"),
            "uptime": run_cmd("uptime -p 2>/dev/null || echo 'N/A'"),
            "hostname": socket.gethostname()
        },
        "firewall": {
            "ufw_status": run_cmd("ufw status 2>/dev/null || echo 'UFW not installed / unprivileged'"),
            "status": "active" if "Status: active" in run_cmd("ufw status 2>/dev/null") else "inactive_or_unprivileged"
        },
        "network_listeners": [],
        "brute_force_attacks": {
            "failed_attempts": 0,
            "top_attacker_ips": []
        },
        "security_score": 100,
        "recommendations": []
    }

    # Audit listening ports via ss or netstat
    net_output = run_cmd("ss -tulpn 2>/dev/null || netstat -tuln 2>/dev/null")
    listening_ports = set()
    for line in net_output.split("\n"):
        match = re.search(r":([0-9]{2,5})\b", line)
        if match:
            try:
                p = int(match.group(1))
                if p not in listening_ports and p < 65535:
                    listening_ports.add(p)
                    # Check if listening on 0.0.0.0 (public)
                    is_public = "0.0.0.0" in line or "*:" in line or "[::]" in line
                    report["network_listeners"].append({"port": p, "public": is_public, "raw": line.strip()})
            except ValueError:
                pass

    # Security risk rules
    risky_exposed_ports = {
        21: ("FTP", "Critical", "Unencrypted FTP server exposed to internet"),
        23: ("Telnet", "Critical", "Cleartext Telnet protocol active"),
        3306: ("MySQL", "High", "MySQL database listening publicly"),
        5432: ("PostgreSQL", "High", "PostgreSQL database listening publicly"),
        6379: ("Redis", "Critical", "Redis open without perimeter isolation"),
        27017: ("MongoDB", "High", "MongoDB database listening publicly")
    }

    for item in report["network_listeners"]:
        p = item["port"]
        if item["public"] and p in risky_exposed_ports:
            svc, severity, desc = risky_exposed_ports[p]
            report["security_score"] -= 15
            report["recommendations"].append(f"[{severity}] Port {p} ({svc}): {desc}. Bind to 127.0.0.1 or block via UFW.")

    # Parse auth.log / secure for SSH brute force attempts (if Linux)
    auth_log = "/var/log/auth.log"
    if os.path.exists(auth_log):
        try:
            with open(auth_log, "r", errors="ignore") as f:
                logs = f.read()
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
        except Exception:
            pass

    report["security_score"] = max(10, min(100, report["security_score"]))
    return report

def render_cli(report):
    print(f"{CYAN}{BOLD}")
    print("==================================================================")
    print("         🛡️  CHAPPA HOST DEFENSE & PERIMETER AUDITOR             ")
    print("  Attack Surface • Sockets • SSH Brute Force • Firewall Status   ")
    print("==================================================================")
    print(f"{RESET}")

    score = report["security_score"]
    score_color = GREEN if score >= 85 else (YELLOW if score >= 65 else RED)
    print(f"{BOLD}Host:{RESET} {report['system']['hostname']} | {BOLD}OS:{RESET} {report['system']['os']}")
    print(f"{BOLD}Defense Health Score:{RESET} {score_color}{BOLD}{score} / 100{RESET}\n")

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
    else:
        print(f"  {GREEN}✔ No aggressive brute force spikes detected in current log.{RESET}")

    print(f"\n{BOLD}[+] Hardening & Defense Recommendations:{RESET}")
    if report["recommendations"]:
        for rec in report["recommendations"]:
            print(f"  {YELLOW}⚠{RESET} {rec}")
    else:
        print(f"  {GREEN}✔ Excellent! No critical open database or insecure services exposed.{RESET}")

    print(f"\n{GRAY}Defense audit completed at {report['timestamp']}.{RESET}\n")

def main():
    parser = argparse.ArgumentParser(description="Chappa Defense Guard")
    parser.add_argument("--json", action="store_true", help="Output pure JSON format")
    args = parser.parse_args()

    report = audit_host()
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        render_cli(report)

if __name__ == "__main__":
    main()
