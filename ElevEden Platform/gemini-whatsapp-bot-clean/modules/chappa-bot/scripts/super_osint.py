#!/usr/bin/env python3
"""Nose investigation scanner (compatible Super OSINT engine).
Returns observations, candidate HTTP profile links and search references.
Phone providers, MX validation, threat reputation, blockchain balances and
GPS/complete EXIF extraction are unavailable; no identity is verified.
"""

import sys
import os
import re
import json
import socket
import argparse
import ipaddress
import threading
import hashlib
from datetime import datetime
import urllib.request
import urllib.parse
import urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"

SOURCE_EVENTS = []
EMIT_PROGRESS = False
PROGRESS_LOCK = threading.Lock()

def source_event(module, name, status, url=None, error=None):
    entry = {"module": module, "name": name, "status": status,
             "observedAt": datetime.utcnow().isoformat() + "Z"}
    if url:
        entry["url"] = url
    if error:
        entry["error"] = str(error)[:400]
    SOURCE_EVENTS.append(entry)
    if EMIT_PROGRESS:
        with PROGRESS_LOCK:
            print("NOSE_PROGRESS " + json.dumps(entry), file=sys.stderr, flush=True)

# ANSI Colors
BOLD = "\033[1m"
GREEN = "\033[92m"
CYAN = "\033[96m"
YELLOW = "\033[93m"
RED = "\033[91m"
GRAY = "\033[90m"
RESET = "\033[0m"

def http_get(url, headers=None, timeout=6, json_decode=False):
    h = {"User-Agent": USER_AGENT}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            content = resp.read(2 * 1024 * 1024 + 1)
            if len(content) > 2 * 1024 * 1024:
                raise ValueError("Source response exceeded 2 MB")
            content = content.decode("utf-8", errors="replace")
            decoded = json.loads(content) if json_decode else content
            source_event("http", urllib.parse.urlparse(url).hostname or "HTTP source", "completed", url)
            return decoded
    except Exception as e:
        source_event("http", urllib.parse.urlparse(url).hostname or "HTTP source", "failed", url, e)
        return None

def detect_target_type(target):
    t = target.strip()
    if os.path.isfile(t):
        return "file"
    if re.match(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$", t):
        return "email"
    if re.match(r"^\+?[0-9]{7,15}$", t):
        return "phone"
    try:
        ipaddress.ip_address(t)
        return "ip"
    except ValueError:
        pass
    if re.match(r"^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,39}$", t):
        return "crypto_btc"
    if re.match(r"^0x[a-fA-F0-9]{40}$", t):
        return "crypto_eth"
    if re.match(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$", t) and len(t) >= 32:
        return "crypto_sol"
    if "." in t and not " " in t and not t.startswith("@"):
        return "domain"
    return "person"

# -------------------------------------------------------------
# 1. Identity & Username OSINT
# -------------------------------------------------------------
PLATFORMS = [
    ("GitHub", "https://github.com/{}", 200),
    ("Twitter/X", "https://x.com/{}", 200),
    ("Instagram", "https://www.instagram.com/{}/", 200),
    ("Reddit", "https://www.reddit.com/user/{}/about.json", 200),
    ("TikTok", "https://www.tiktok.com/@{}", 200),
    ("Pinterest", "https://www.pinterest.com/{}/", 200),
    ("Telegram", "https://t.me/{}", 200),
    ("YouTube", "https://www.youtube.com/@{}", 200),
    ("Medium", "https://medium.com/@{}", 200),
    ("GitLab", "https://gitlab.com/{}", 200),
    ("HackerNews", "https://news.ycombinator.com/user?id={}", 200),
    ("Keybase", "https://keybase.io/{}", 200),
    ("Steam", "https://steamcommunity.com/id/{}", 200),
    ("Spotify", "https://open.spotify.com/user/{}", 200),
    ("SoundCloud", "https://soundcloud.com/{}", 200),
    ("Dev.to", "https://dev.to/{}", 200),
    ("Twitch", "https://www.twitch.tv/{}", 200),
    ("Vimeo", "https://vimeo.com/{}", 200),
    ("Disqus", "https://disqus.com/by/{}/", 200),
    ("Pastebin", "https://pastebin.com/u/{}", 200),
    ("Replit", "https://replit.com/@{}", 200),
    ("DockerHub", "https://hub.docker.com/v2/users/{}/", 200),
]

def check_platform(name, url_template, expected_status, username):
    url = url_template.format(urllib.parse.quote(username))
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            source_event("profiles", name, "completed", url)
            if resp.status == expected_status:
                return {"platform": name, "url": url, "found": True}
    except urllib.error.HTTPError as e:
        source_event("profiles", name, "completed" if e.code == 404 else "failed", url, None if e.code == 404 else "HTTP " + str(e.code))
        if e.code == expected_status:
            return {"platform": name, "url": url, "found": True}
    except Exception as e:
        source_event("profiles", name, "failed", url, e)
    return {"platform": name, "url": url, "found": False}

def scan_person(username):
    results = {"target": username, "type": "person", "profiles_found": [], "total_checked": len(PLATFORMS), "limitations": ["HTTP responses identify candidate links, not verified accounts or people."]}
    with ThreadPoolExecutor(max_workers=10) as executor:
        futures = [executor.submit(check_platform, name, url, status, username) for name, url, status in PLATFORMS]
        for f in as_completed(futures):
            res = f.result()
            if res["found"]:
                results["profiles_found"].append({"platform": res["platform"], "url": res["url"]})
    results["profiles_found"].sort(key=lambda x: x["platform"])
    return results

# -------------------------------------------------------------
# 2. Email & Google OSINT
# -------------------------------------------------------------
def scan_email(email):
    email = email.strip().lower()
    user, domain = email.split("@", 1) if "@" in email else (email, "")
    results = {
        "target": email,
        "type": "email",
        "username": user,
        "domain": domain,
        "gravatar": None,
        "mx_records": [],
        "google_dorks": [
            f"https://www.google.com/search?q={urllib.parse.quote('\"' + email + '\"')}",
            f"https://www.google.com/search?q={urllib.parse.quote('site:instagram.com OR site:linkedin.com \"' + email + '\"')}",
        ],
        "registered_sites_hint": []
    }

    # Gravatar OSINT
    md5_hash = hashlib.md5(email.encode("utf-8")).hexdigest()
    gravatar_url = f"https://en.gravatar.com/{md5_hash}.json"
    grav_data = http_get(gravatar_url, json_decode=True)
    if grav_data and "entry" in grav_data and len(grav_data["entry"]) > 0:
        entry = grav_data["entry"][0]
        results["gravatar"] = {
            "displayName": entry.get("displayName"),
            "preferredUsername": entry.get("preferredUsername"),
            "profileUrl": entry.get("profileUrl"),
            "thumbnailUrl": entry.get("thumbnailUrl"),
            "aboutMe": entry.get("aboutMe"),
            "currentLocation": entry.get("currentLocation")
        }

    # Domain A lookup is not an MX lookup.
    try:
        results["domain_address"] = socket.gethostbyname(domain)
        source_event("dns", "Domain A lookup", "completed")
    except Exception as e:
        results["domain_address"] = None
        source_event("dns", "Domain A lookup", "failed", error=e)

    results["limitations"] = ["MX records and mailbox ownership are not checked.", "Search links are references, not findings."]
    source_event("mx", "MX lookup", "unavailable", error="No MX resolver configured")
    return results

# -------------------------------------------------------------
# 3. Domain & Infrastructure OSINT
# -------------------------------------------------------------
def scan_domain(domain, active_probes=False):
    domain = domain.strip().lower().replace("https://", "").replace("http://", "").split("/")[0]
    results = {
        "target": domain,
        "type": "domain",
        "dns": {},
        "subdomains": [],
        "http_headers": {},
        "open_common_ports": [],
        "active_probes": active_probes
    }

    # IP resolution
    try:
        ip = socket.gethostbyname(domain)
        results["dns"]["A"] = ip
        source_event("dns", "Domain A lookup", "completed")
    except Exception as e:
        results["dns"]["A"] = None
        source_event("dns", "Domain A lookup", "failed", error=e)

    # Subdomain discovery via Certificate Transparency (crt.sh)
    crt_url = f"https://crt.sh/?q=%25.{domain}&output=json"
    crt_data = http_get(crt_url, timeout=8, json_decode=True)
    if isinstance(crt_data, list):
        subs = set()
        for item in crt_data:
            name_val = item.get("name_value", "")
            for sub in name_val.split("\n"):
                sub = sub.strip().lower()
                if sub and not "*" in sub and sub.endswith("." + domain):
                    subs.add(sub)
        results["subdomains"] = sorted(list(subs))[:50]

    # HTTP Header inspection
    try:
        req = urllib.request.Request(f"https://{domain}", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=5) as resp:
            source_event("headers", "HTTPS response headers", "completed", f"https://{domain}")
            results["http_headers"] = {
                "server": resp.headers.get("Server", "Hidden"),
                "strict_transport_security": resp.headers.get("Strict-Transport-Security", "Missing"),
                "content_security_policy": "Present" if resp.headers.get("Content-Security-Policy") else "Missing",
                "x_frame_options": resp.headers.get("X-Frame-Options", "Missing")
            }
    except Exception as e:
        source_event("headers", "HTTPS response headers", "failed", f"https://{domain}", e)
        results["http_headers"]["error"] = "HTTPS connection failed or blocked"

    # Port probe on standard web/admin ports
    ports_to_check = [80, 443, 22, 21, 8080, 8443, 3306] if active_probes else []
    if not active_probes:
        source_event("ports", "TCP port probes", "unavailable", error="Not requested; enable active probes explicitly")
    for p in ports_to_check:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(1.0)
        try:
            if s.connect_ex((domain, p)) == 0:
                results["open_common_ports"].append(p)
        except Exception:
            pass
        finally:
            s.close()
    if active_probes:
        source_event("ports", "TCP port probes", "completed")

    return results

# -------------------------------------------------------------
# 4. IP Intelligence & Threat Reputation
# -------------------------------------------------------------
def scan_ip(ip):
    ip = ip.strip()
    results = {
        "target": ip,
        "type": "ip",
        "reverse_dns": None,
        "geo": {},
        "limitations": ["IP locations are approximate network estimates, not a person location.", "Threat reputation is unavailable."]
    }
    try:
        results["reverse_dns"] = socket.gethostbyaddr(ip)[0]
        source_event("ptr", "Reverse DNS", "completed")
    except Exception as e:
        results["reverse_dns"] = None
        source_event("ptr", "Reverse DNS", "failed", error=e)

    # Free IP Geo API (ip-api.com)
    geo_data = http_get(f"http://ip-api.com/json/{ip}?fields=status,message,country,countryCode,regionName,city,zip,lat,lon,timezone,isp,org,as", json_decode=True)
    if geo_data and geo_data.get("status") == "success":
        results["geo"] = geo_data
        if "lat" in geo_data and "lon" in geo_data:
            results["google_maps_url"] = f"https://www.google.com/maps?q={geo_data['lat']},{geo_data['lon']}"

    if geo_data and geo_data.get("status") != "success":
        source_event("geo", "IP geolocation", "failed", error=geo_data.get("message", "Provider did not return a location"))
    source_event("threat", "Threat reputation", "unavailable", error="No threat provider configured")
    return results

# -------------------------------------------------------------
# 5. File & Image EXIF Forensics
# -------------------------------------------------------------
def scan_file(filepath):
    results = {"target": filepath, "type": "file", "size_bytes": 0, "metadata": {}, "limitations": ["ASCII signatures only; no EXIF GPS or complete metadata parsing."]}
    if not os.path.isfile(filepath):
        results["error"] = "File not found"
        return results

    results["size_bytes"] = os.path.getsize(filepath)
    results["extension"] = os.path.splitext(filepath)[1].lower()

    # ASCII signature search; this does not parse EXIF or GPS metadata.
    try:
        with open(filepath, "rb") as f:
            data = f.read(1024 * 1024) # Read first 1MB
        # Search for ASCII strings inside image
        strings = re.findall(b"[A-Za-z0-9_ -]{5,50}", data)
        interesting = []
        for s in strings:
            decoded = s.decode("ascii", errors="ignore")
            if any(k in decoded.lower() for k in ["canon", "nikon", "sony", "apple", "iphone", "samsung", "adobe", "photoshop", "gimp", "fuji", "dji"]):
                interesting.append(decoded)
        results["metadata"]["camera_or_software_signatures"] = list(set(interesting))[:10]
        source_event("file", "Local file signatures", "completed")
    except Exception as e:
        results["metadata"]["read_error"] = str(e)
        source_event("file", "Local file signatures", "failed", error=e)

    return results

# -------------------------------------------------------------
# 6. Crypto Blockchain OSINT
# -------------------------------------------------------------
def scan_crypto(addr):
    addr = addr.strip()
    coin = "BTC" if addr.startswith(("1", "3", "bc1")) else ("ETH" if addr.startswith("0x") else "SOL")
    results = {
        "target": addr,
        "type": "crypto",
        "network": coin,
        "explorer_url": f"https://blockchair.com/search?q={addr}",
        "balance": None,
        "limitations": ["Network is a format guess; no checksum, balance or transaction verification."]
    }
    source_event("crypto", "Blockchain provider", "unavailable", error="Explorer references only; no provider configured")
    return results

# -------------------------------------------------------------
# 7. Dark Web & Threat Monitor
# -------------------------------------------------------------
def scan_darkweb(keyword):
    results = {
        "target": keyword,
        "type": "darkweb_search",
        "ahmia_onion_search": f"https://ahmia.fi/search/?q={urllib.parse.quote(keyword)}",
        "ransomwatch_feed": "https://ransomwatch.telemetry.ltd/",
        "findings": [],
        "limitations": ["Indexed onion strings and search references are not verified incidents or breaches."]
    }
    # Query Ahmia Tor Search Index (clearnet mirror API)
    url = f"https://ahmia.fi/search/?q={urllib.parse.quote(keyword)}"
    html = http_get(url, timeout=8)
    if html:
        # Extract .onion links from Ahmia
        onions = re.findall(r"([a-z2-7]{16,56}\.onion)", html)
        results["findings"] = list(set(onions))[:15]
    return results

# -------------------------------------------------------------
# Console Terminal Output Formatter
# -------------------------------------------------------------
def print_banner():
    print(f"{CYAN}{BOLD}")
    print("==================================================================")
    print("      🌐 CHAPPA SUPER OSINT UNIVERSAL INTELLIGENCE ENGINE        ")
    print("  Identity • Domain • Infrastructure • Crypto • Forensics • Dark  ")
    print("==================================================================")
    print(f"{RESET}")


# -------------------------------------------------------------
# 8. Phone Intelligence & Telecom Plan
# -------------------------------------------------------------
def scan_phone(phone_input):
    raw = phone_input.strip()
    digits = re.sub(r"[^\d]", "", raw)
    if not digits:
        return {"target": raw, "type": "phone", "error": "Invalid phone number: no digits found."}
    
    normalized = "+" + digits
    country = "Unknown"
    country_code = ""
    national_number = digits
    carrier_hint = None
    city = None
    geo = None

    if digits.startswith("1") and len(digits) == 11:
        country_code = "+1"
        area_code = digits[1:4]
        national_number = digits[1:]
        exchange = digits[4:7]
        if area_code in ("876", "658"):
            country = "Jamaica"
            city = "Kingston / St. Andrew, Jamaica"
            geo = {"lat": 17.9714, "lon": -76.7931, "city": "Kingston", "country": "Jamaica"}
            flow_digicel_prefixes = {"329", "890", "891", "892", "893", "894", "895", "896", "897", "898", "899", "312", "313", "314", "315", "316", "317", "318", "319", "320", "321", "322", "323", "324", "325", "326", "327", "328"}
            if exchange in flow_digicel_prefixes:
                carrier_hint = "FLOW / Digicel Mobile (Jamaica)"
            else:
                carrier_hint = "Jamaican Telecommunications Network"
        else:
            country = "United States / Canada / NANP"
            geo = {"lat": 37.0902, "lon": -95.7129, "country": "United States"}
    elif digits.startswith("876") and len(digits) == 10:
        country = "Jamaica"
        country_code = "+1"
        normalized = "+1" + digits
        area_code = "876"
        national_number = digits
        city = "Kingston / St. Andrew, Jamaica"
        geo = {"lat": 17.9714, "lon": -76.7931, "city": "Kingston", "country": "Jamaica"}
        carrier_hint = "FLOW / Digicel Mobile (Jamaica)"
    elif digits.startswith("44"):
        country = "United Kingdom"
        country_code = "+44"
        geo = {"lat": 51.5074, "lon": -0.1278, "city": "London", "country": "United Kingdom"}

    wa_digits = digits if not (digits.startswith("876") and len(digits) == 10) else ("1" + digits)
    wa_url = "https://wa.me/" + wa_digits
    search_url = "https://www.google.com/search?q=%22" + normalized + "%22"

    source_event("phone", "National numbering plan & telecom prefix", "completed")
    source_event("phone", "WhatsApp direct messaging endpoint", "completed", wa_url)
    source_event("phone", "Public search references", "completed", search_url)

    return {
        "target": raw,
        "type": "phone",
        "normalized": normalized,
        "country": country,
        "country_code": country_code,
        "national_number": national_number,
        "carrier_hint": carrier_hint,
        "geo": geo,
        "whatsapp_url": wa_url,
        "search_references": [search_url],
        "limitations": [
            "Telecom plan and geographic location are approximate estimates based on country and area code prefixes.",
            "Subscriber name, live GPS pinging and active SIM identity are restricted and not verified."
        ]
    }

def render_cli(data):
    print_banner()
    t_type = data.get("type", "unknown")
    target = data.get("target", "N/A")
    print(f"{BOLD}Target:{RESET} {GREEN}{target}{RESET} | {BOLD}Type:{RESET} {YELLOW}{t_type.upper()}{RESET}\n")

    if t_type == "person":
        found = data.get("profiles_found", [])
        print(f"{BOLD}[+] Social & Digital Footprint ({len(found)} candidate profile links):{RESET}")
        for p in found:
            print(f"  {GREEN}✔{RESET} {BOLD}{p['platform']:<14}{RESET} -> {CYAN}{p['url']}{RESET}")
        if not found:
            print(f"  {GRAY}No candidate links returned; inspect source statuses before drawing conclusions.{RESET}")

    elif t_type == "email":
        print(f"{BOLD}[+] Email Profile Analysis:{RESET}")
        print(f"  {BOLD}Username:{RESET} {data.get('username')}")
        print(f"  {BOLD}Domain:{RESET}   {data.get('domain')} (Domain A address: {data.get('domain_address')})")
        grav = data.get("gravatar")
        if grav:
            print(f"\n{BOLD}[+] Gravatar Identity Profile Found:{RESET}")
            print(f"  {GREEN}Name:{RESET}     {grav.get('displayName')}")
            print(f"  {GREEN}Location:{RESET} {grav.get('currentLocation') or 'Not listed'}")
            print(f"  {GREEN}Avatar:{RESET}   {grav.get('thumbnailUrl')}")
            print(f"  {GREEN}Profile:{RESET}  {grav.get('profileUrl')}")
        else:
            print(f"  {GRAY}Gravatar profile not registered.{RESET}")

    elif t_type == "domain":
        print(f"{BOLD}[+] Infrastructure & Security Posture:{RESET}")
        print(f"  {BOLD}Resolved IP (A):{RESET} {data.get('dns', {}).get('A')}")
        ports = data.get("open_common_ports", [])
        print(f"  {BOLD}Open Ports:{RESET}      {GREEN}{', '.join(map(str, ports)) if ports else 'No standard open ports'}{RESET}")
        headers = data.get("http_headers", {})
        print(f"  {BOLD}Web Server:{RESET}      {headers.get('server', 'Hidden')}")
        print(f"  {BOLD}HSTS Security:{RESET}   {headers.get('strict_transport_security')}")
        subs = data.get("subdomains", [])
        print(f"\n{BOLD}[+] Certificate Transparency Subdomains ({len(subs)} discovered):{RESET}")
        for s in subs[:15]:
            print(f"  {CYAN}• {s}{RESET}")
        if len(subs) > 15:
            print(f"  {GRAY}... and {len(subs) - 15} more subdomains found.{RESET}")

    elif t_type == "ip":
        geo = data.get("geo", {})
        print(f"{BOLD}[+] Geolocation & Network Telemetry:{RESET}")
        print(f"  {BOLD}Reverse DNS:{RESET} {data.get('reverse_dns')}")
        print(f"  {BOLD}Country:{RESET}     {geo.get('country')} ({geo.get('countryCode')})")
        print(f"  {BOLD}City/Region:{RESET} {geo.get('city')}, {geo.get('regionName')}")
        print(f"  {BOLD}ISP / ASN:{RESET}   {geo.get('isp')} / {geo.get('as')}")
        if "lat" in geo:
            print(f"  {BOLD}Coordinates:{RESET} {GREEN}{geo.get('lat')}, {geo.get('lon')}{RESET}")
            print(f"  {BOLD}God's Eye Link:{RESET} {CYAN}{data.get('gods_eye_view_url')}{RESET}")

    elif t_type == "darkweb_search":
        print(f"{BOLD}[+] Tor Dark Web Mentions:{RESET}")
        findings = data.get("findings", [])
        for o in findings:
            print(f"  {YELLOW}🧅 http://{o}{RESET}")
        if not findings:
            print(f"  {GRAY}No immediate clearnet-indexed onion matches found.{RESET}")
        print(f"\n{BOLD}Live Ahmia Query:{RESET} {CYAN}{data.get('ahmia_onion_search')}{RESET}")

    elif t_type == "crypto":
        print(f"{BOLD}[+] Cryptocurrency Wallet Audit:{RESET}")
        print(f"  {BOLD}Network:{RESET}  {GREEN}{data.get('network')}{RESET}")
        print(f"  {BOLD}Explorer:{RESET} {CYAN}{data.get('explorer_url')}{RESET}")

    print(f"\n{GRAY}Scan completed at {datetime.utcnow().isoformat()}Z by Chappa Engine.{RESET}\n")

def main():
    parser = argparse.ArgumentParser(description="Nose investigation scanner")
    parser.add_argument("target", help="Target (username, email, domain, IP, crypto address, or file)")
    parser.add_argument("--type", choices=["auto", "person", "email", "domain", "ip", "crypto", "file", "darkweb", "phone"], default="auto", help="Explicit target type")
    parser.add_argument("--progress", action="store_true", help="Emit source progress events on stderr")
    parser.add_argument("--active-probes", action="store_true", help="Explicitly enable domain TCP port probes")
    parser.add_argument("--json", action="store_true", help="Output pure JSON format")

    args = parser.parse_args()
    global EMIT_PROGRESS
    EMIT_PROGRESS = args.progress
    target_type = args.type if args.type != "auto" else detect_target_type(args.target)

    if target_type == "person":
        data = scan_person(args.target)
    elif target_type == "email":
        data = scan_email(args.target)
    elif target_type == "domain":
        data = scan_domain(args.target, args.active_probes)
    elif target_type == "ip":
        data = scan_ip(args.target)
    elif target_type.startswith("crypto"):
        data = scan_crypto(args.target)
    elif target_type == "file":
        data = scan_file(args.target)
    elif target_type == "darkweb":
        data = scan_darkweb(args.target)
    elif target_type == "phone":
        data = scan_phone(args.target)
        data["unsupported"] = True
    else:
        data = {"target": args.target, "type": target_type, "error": "Unsupported target type", "unsupported": True}

    data["schema_version"] = 1
    data["observed_at"] = datetime.utcnow().isoformat() + "Z"
    data["sources"] = SOURCE_EVENTS
    if args.json:
        print(json.dumps(data, indent=2))
    else:
        render_cli(data)
    if data.get("error") or data.get("unsupported"):
        return 2
    failed = any(s["status"] == "failed" for s in SOURCE_EVENTS)
    return 3 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
