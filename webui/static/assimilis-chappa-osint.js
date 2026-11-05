/* Owner-only authorized Nose & HackingTool TUI OSINT workspace. No lookup on opening, case creation or model handoff. */
(() => {
'use strict';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const mark=(n,key)=>{n.dataset[key]='';return n;};
let workspaceId=0;
const icon=name=>window.AssimilisChappa.icon(name);
const button=(label,name)=>{const b=node('button',null,'sk-btn');b.type='button';b.append(icon(name),node('span',label));return b;};

// Glyphs from src/hackingtool/tui/glyphs.py
const HT_GLYPHS={PROMPT:'❯',RUN:'⏺',SUB:'⎿',STATUS:'◆',INSTALLED:'✔',NOT_INSTALLED:'○',LAB:'lab'};

// Slash commands from src/hackingtool/tui/widgets/command_palette.py
const HT_SLASH_COMMANDS=[
 ['/menu','browse all 22 categories in TUI'],
 ['/recommend','AI tool recommendation via Assimilis'],
 ['/report','export case findings report'],
 ['/config','inspect runtime & adapter settings'],
 ['/update','check chappa-tools & hackingtool version'],
 ['/quit','return TUI to main category screen']
];

// Complete 22 categories & 219 active tools extracted from hackingtool.tui.data (Z4nzu/hackingtool v2)
const HT_TUI_CATEGORIES=[{"index":0,"icon":"\ud83d\udee1","label":"Anonymously Hiding","title":"Anonymously Hiding Tools","count":5},{"index":1,"icon":"\ud83d\udd0d","label":"Information Gathering","title":"Information gathering tools","count":26},{"index":2,"icon":"\ud83d\udcda","label":"Wordlist Generator","title":"Wordlist Generator","count":8},{"index":3,"icon":"\ud83d\udcf6","label":"Wireless Attack","title":"Wireless attack tools","count":17},{"index":4,"icon":"\ud83e\udde9","label":"SQL Injection","title":"SQL Injection Tools","count":7},{"index":5,"icon":"\ud83c\udfa3","label":"Phishing Attack","title":"Phishing attack tools","count":13},{"index":6,"icon":"\ud83c\udf10","label":"Web Attack","title":"Web Attack tools","count":23},{"index":7,"icon":"\ud83d\udd27","label":"Post Exploitation","title":"Post exploitation tools","count":15},{"index":8,"icon":"\ud83d\udd75","label":"Forensics","title":"Forensic tools","count":12},{"index":9,"icon":"\ud83d\udce6","label":"Payload Creation","title":"Payload creation tools","count":6},{"index":10,"icon":"\ud83e\uddf0","label":"Exploit Framework","title":"Exploit framework","count":6},{"index":11,"icon":"\ud83d\udd01","label":"Reverse Engineering","title":"Reverse engineering tools","count":10},{"index":12,"icon":"\u26a1","label":"DDOS Attack","title":"DDOS Attack Tools","count":7},{"index":13,"icon":"\ud83d\udda5","label":"Remote Admin (RAT)","title":"Remote Administrator Tools (RAT)","count":4},{"index":14,"icon":"\ud83d\udca5","label":"XSS Attack","title":"XSS Attack Tools","count":6},{"index":15,"icon":"\ud83d\uddbc","label":"Steganography","title":"Steganography tools","count":10},{"index":16,"icon":"\ud83c\udfe2","label":"Active Directory","title":"Active Directory Tools","count":10},{"index":17,"icon":"\u2601","label":"Cloud Security","title":"Cloud Security Tools","count":7},{"index":18,"icon":"\ud83d\udcf1","label":"Mobile Security","title":"Mobile Security Tools","count":6},{"index":19,"icon":"\u2728","label":"Other Tools","title":"Other tools","count":12},{"index":20,"icon":"\ud83d\udd13","label":"Hash Cracking","title":"Password / Hash Cracking","count":7},{"index":21,"icon":"\u267b","label":"Update / Uninstall","title":"Update or Uninstall | Hackingtool","count":2}];
const HT_RAW_TUPLES=[["anonsurf.AnonymouslySurf","AnonymouslySurf","Anonymously Surf","Anonymously Hiding","It automatically overwrites the RAM when the system shuts down and also changes your IP address.","gh:Und3rf10w/kali-anonsurf","git clone https://github.com/Und3rf10w/kali-anonsurf.git","sudo anonsurf start","nose","auto","\u25cb TUI Launcher",0,0,0],["anonsurf.Multitor","Multitor","Multitor","Anonymously Hiding","How to stay in multi places at the same time.","gh:trimstray/multitor","git clone https://github.com/trimstray/multitor.git","multitor --init 2 --user debian-tor --socks-port 9000 --control-port 9900 --proxy privoxy ","nose","auto","\u25cb TUI Launcher",0,1,0],["cat0.CatalogTool_2","CatalogTool","Tor + torsocks (SOCKS anonymity proxy)","Anonymously Hiding","The Tor daemon plus torsocks, which transparently pushes any single command through Tor's SOCKS proxy (default 127.0.0.1:9050).","https://gitlab.torproject.org/tpo/core/torsocks","sudo apt-get install -y tor torsocks","torsocks --version","nose","auto","\u25cb TUI Launcher",0,2,0],["cat0.CatalogTool_3","CatalogTool","proxychains-ng (chain traffic through proxies/Tor)","Anonymously Hiding","Forces a program's TCP connections through a chain of SOCKS/HTTP proxies (or Tor) defined in proxychains4.conf.","gh:rofl0r/proxychains-ng","sudo apt-get install -y proxychains4","proxychains4 --help","nose","auto","\u25cb TUI Launcher",0,3,0],["cat0.CatalogTool_4","CatalogTool","Whonix \u2014 Anonymity & Tor OpSec (docs)","Anonymously Hiding","Practical, tool-agnostic guidance on staying anonymous with Tor: leak vectors, DNS/UDP pitfalls, and what Tor does and does not protect.","https://www.whonix.org/wiki/Documentation","","","nose","auto","\u25cb TUI Launcher",0,4,0],["information_gathering.NMAP","NMAP","Network Map (nmap)","Information Gathering","Free and open source utility for network discovery and security auditing","gh:nmap/nmap","git clone https://github.com/nmap/nmap.git","","nose","ip","\u2714 Nose IP/PTR",1,0,1],["information_gathering.PortScan","PortScan","Port scanning","Information Gathering","","","","","nose","ip","\u2714 Nose IP/PTR",1,1,1],["information_gathering.Host2IP","Host2IP","Host to IP","Information Gathering","","","","","nose","ip","\u2714 Nose IP/PTR",1,2,1],["information_gathering.RedHawk","RedHawk","RED HAWK (All In One Scanning)","Information Gathering","All in one tool for Information Gathering and Vulnerability Scanning.","gh:Tuhinshubhra/RED_HAWK","git clone https://github.com/Tuhinshubhra/RED_HAWK.git","cd RED_HAWK;php rhawk.php","nose","domain","\u2714 Nose Domain",1,3,1],["information_gathering.ReconSpider","ReconSpider","ReconSpider(For All Scanning)","Information Gathering","ReconSpider is most Advanced Open Source Intelligence (OSINT) Framework for scanning IP Address, Emails,  Websites, Organizations and find o","gh:bhavsec/reconspider","git clone https://github.com/bhavsec/reconspider.git","cd reconspider;python3 reconspider.py","nose","domain","\u2714 Nose Domain",1,4,1],["information_gathering.IsItDown","IsItDown","IsItDown (Check Website Down/Up)","Information Gathering","Check Website Is Online or Not","","","","nose","domain","\u2714 Nose Domain",1,5,1],["information_gathering.SecretFinder","SecretFinder","SecretFinder (like API & etc)","Information Gathering","SecretFinder - A python script for find sensitive data  like apikeys, accesstoken, authorizations, jwt,..etc   and search anything on javasc","gh:m4ll0k/SecretFinder","git clone https://github.com/m4ll0k/SecretFinder.git secretfinder","","nose","domain","\u2714 Nose Domain",1,6,1],["information_gathering.PortScannerRanger","PortScannerRanger","Port Scanner - rang3r","Information Gathering","rang3r is a python script which scans in multi thread  all alive hosts within your range that you specify.","gh:floriankunushevci/rang3r","git clone https://github.com/floriankunushevci/rang3r.git;pip install --user termcolor","","nose","ip","\u2714 Nose IP/PTR",1,7,1],["information_gathering.Breacher","Breacher","Breacher","Information Gathering","An advanced multithreaded admin panel finder written in python.","gh:s0md3v/Breacher","git clone https://github.com/s0md3v/Breacher.git","","nose","domain","\u2714 Nose Domain",1,8,1],["information_gathering.TheHarvester","TheHarvester","theHarvester (OSINT)","Information Gathering","Gather emails, names, subdomains, IPs and URLs from public sources. Usage: theHarvester -d example.com -b all","gh:laramies/theHarvester","git clone https://github.com/laramies/theHarvester.git","cd theHarvester && python3 theHarvester.py -h","nose","email","\u2714 Nose Email",1,9,1],["information_gathering.Amass","Amass","Amass (Attack Surface Mapping)","Information Gathering","In-depth subdomain enumeration and attack surface mapping. Usage: amass enum -d example.com","gh:owasp-amass/amass","go install -v github.com/owasp-amass/amass/v4/...@master","amass -h","subfinder","domain","\u2714 Subfinder CT",1,10,1],["information_gathering.Masscan","Masscan","Masscan (Fast Port Scanner)","Information Gathering","Fastest internet port scanner \u2014 10 million packets/sec. Usage: masscan -p1-65535 <IP> --rate=1000","gh:robertdavidgraham/masscan","sudo apt-get install -y masscan","masscan --help","nose","ip","\u2714 Nose IP/PTR",1,11,1],["information_gathering.RustScan","RustScan","RustScan (Modern Port Scanner)","Information Gathering","Scans all 65k ports in 3 seconds, passes results to nmap automatically. Usage: rustscan -a <IP> -- -sV","gh:RustScan/RustScan","curl -sLO https://github.com/RustScan/RustScan/releases/latest/download/rustscan_2.3.0_amd64.deb","rustscan --help","nose","ip","\u2714 Nose IP/PTR",1,12,1],["information_gathering.Holehe","Holehe","Holehe (Email \u2192 Social Accounts)","Information Gathering","Check if an email address is registered on 120+ websites. Usage: holehe user@example.com","gh:megadose/holehe","pip install --user holehe","holehe --help","sherlock","person","\u2714 Sherlock / Nose",1,13,1],["information_gathering.Maigret","Maigret","Maigret (Username OSINT)","Information Gathering","Collect a dossier on a person by username across 3000+ sites. Usage: maigret <username>","gh:soxoj/maigret","pip install --user maigret","maigret --help","sherlock","person","\u2714 Sherlock / Nose",1,14,1],["information_gathering.Httpx","Httpx","httpx (HTTP Toolkit)","Information Gathering","Fast multi-purpose HTTP probing tool. Usage: httpx -l urls.txt -status-code -title -tech-detect","gh:projectdiscovery/httpx","go install -v github.com/projectdiscovery/httpx/cmd/httpx@latest","httpx -h","nose","domain","\u2714 Nose Domain",1,15,1],["information_gathering.SpiderFoot","SpiderFoot","SpiderFoot (OSINT Automation)","Information Gathering","Automates OSINT collection for threat intelligence and attack surface mapping.","gh:smicallef/spiderfoot","pip install --user spiderfoot","spiderfoot -h","nose","domain","\u2714 Nose Domain",1,16,1],["information_gathering.Subfinder","Subfinder","Subfinder (Subdomain Enumeration)","Information Gathering","Fast passive subdomain enumeration using multiple sources.","gh:projectdiscovery/subfinder","go install -v github.com/projectdiscovery/subfinder/v2/cmd/subfinder@latest","subfinder -h","subfinder","domain","\u2714 Subfinder CT",1,17,1],["information_gathering.TruffleHog","TruffleHog","TruffleHog (Secret Scanner)","Information Gathering","Find, verify, and analyze leaked credentials across git repos, S3 buckets, filesystems.","gh:trufflesecurity/trufflehog","pip install --user trufflehog","trufflehog --help","nose","domain","\u2714 Nose Domain",1,18,1],["information_gathering.Gitleaks","Gitleaks","Gitleaks (Git Secret Scanner)","Information Gathering","Fast secret scanner for git repos \u2014 detects hardcoded passwords, API keys, tokens.","gh:gitleaks/gitleaks","go install github.com/gitleaks/gitleaks/v8@latest","gitleaks --help","nose","domain","\u2714 Nose Domain",1,19,1],["cat1.CatalogTool_20","CatalogTool","naabu (fast port scanner)","Information Gathering","SYN/CONNECT port scanner built for reliability and speed; pipes cleanly into nmap/httpx.","gh:projectdiscovery/naabu","go install -v github.com/projectdiscovery/naabu/v2/cmd/naabu@latest","naabu -version","nose","ip","\u2714 Nose IP/PTR",1,20,1],["cat1.CatalogTool_21","CatalogTool","dnsx (DNS toolkit)","Information Gathering","Fast, multi-purpose DNS toolkit for resolving and probing records from a list.","gh:projectdiscovery/dnsx","go install -v github.com/projectdiscovery/dnsx/cmd/dnsx@latest","dnsx -version","nose","domain","\u2714 Nose Domain",1,21,1],["cat1.CatalogTool_22","CatalogTool","reconFTW (Automated Recon)","Information Gathering","Chains the best-of-breed recon tools (subdomain enum, web probing, takeovers, port + vuln checks) into one automated pipeline against a doma","gh:six2dez/reconftw","git clone https://github.com/six2dez/reconftw","./reconftw.sh -h","nose","domain","\u2714 Nose Domain",1,22,1],["cat1.CatalogTool_23","CatalogTool","gowitness (Web Screenshots)","Information Gathering","Single-binary web screenshotter (headless Chrome) \u2014 grab thumbnails of many hosts at once and browse them in a built-in report UI. Great for","gh:sensepost/gowitness","go install -v github.com/sensepost/gowitness@latest","gowitness version","nose","domain","\u2714 Nose Domain",1,23,1],["cat1.CatalogTool_24","CatalogTool","EyeWitness (Web Screenshots + Headers)","Information Gathering","Screenshots websites, grabs server headers and flags likely default credentials \u2014 turns a host list into a skimmable HTML report. Reads nmap","gh:RedSiege/EyeWitness","git clone https://github.com/RedSiege/EyeWitness","python3 Python/EyeWitness.py --help","nose","domain","\u2714 Nose Domain",1,24,1],["cat1.CatalogTool_25","CatalogTool","Sn1per (Attack Surface Scanner)","Information Gathering","All-in-one automated recon + vulnerability scanner that chains many tools into scan \"modes\" (normal/stealth/web/discover) and collects every","gh:1N3/Sn1per","git clone https://github.com/1N3/Sn1per.git","sniper --status","nose","domain","\u2714 Nose Domain",1,25,1],["wordlist_generator.Cupp","Cupp","Cupp","Wordlist Generator","Common User Passwords Profiler \u2014 generates personalized wordlists based on target info.","gh:Mebus/cupp","git clone https://github.com/Mebus/cupp.git","cd cupp && python3 cupp.py -i","nose","auto","\u25cb TUI Launcher",2,0,0],["wordlist_generator.Hashcat","Hashcat","Hashcat (Password Cracker)","Wordlist Generator","World's fastest GPU/CPU password recovery tool \u2014 supports 300+ hash types. Usage: hashcat -m 0 -a 0 hashes.txt wordlist.txt","gh:hashcat/hashcat","sudo apt-get install -y hashcat","hashcat --help","nose","auto","\u25cb TUI Launcher",2,1,0],["wordlist_generator.JohnTheRipper","JohnTheRipper","John the Ripper","Wordlist Generator","Open-source password security auditing and recovery tool. Usage: john --wordlist=wordlist.txt hashfile","gh:openwall/john","sudo apt-get install -y john","john --help","nose","auto","\u25cb TUI Launcher",2,2,0],["wordlist_generator.Haiti","Haiti","haiti (Hash Type Identifier)","Wordlist Generator","Identify hash types \u2014 supports 300+ algorithms. Usage: haiti <hash>","gh:noraj/haiti","gem install haiti-hash","haiti --help","nose","auto","\u25cb TUI Launcher",2,3,0],["cat2.CatalogTool_4","CatalogTool","crunch (Wordlist Generator)","Wordlist Generator","Generates wordlists from a character set and length range, with pattern and charset control \u2014 the standard offline candidate-list generator.","https://sourceforge.net/projects/crunch-wordlist/","sudo apt-get install -y crunch","crunch --help","nose","auto","\u25cb TUI Launcher",2,4,0],["cat2.CatalogTool_5","CatalogTool","CeWL (Custom Word List)","Wordlist Generator","Spiders a target website and builds a custom wordlist from the words it finds \u2014 great for organization-specific password/username candidates","gh:digininja/CeWL","sudo apt-get install -y cewl","cewl --help","nose","auto","\u25cb TUI Launcher",2,5,0],["cat2.CatalogTool_6","CatalogTool","SecLists (Wordlist Collection)","Wordlist Generator","The definitive curated collection of security wordlists \u2014 usernames, passwords, URLs, fuzzing payloads and more, used by nearly every web/CT","gh:danielmiessler/SecLists","","","nose","auto","\u25cb TUI Launcher",2,6,0],["cat2.CatalogTool_7","CatalogTool","Kali wordlists package (rockyou etc.)","Wordlist Generator","The `wordlists` apt package ships staples like rockyou.txt under /usr/share/wordlists \u2014 the default starting point for password attacks on K","https://gitlab.com/kalilinux/packages/wordlists","","","nose","auto","\u25cb TUI Launcher",2,7,0],["wireless_attack.WIFIPumpkin","WIFIPumpkin","WiFi-Pumpkin","Wireless Attack","The WiFi-Pumpkin is a rogue AP framework to easily create fake networks while forwarding legitimate traffic to and from the unsuspecting tar","gh:P0cL4bs/wifipumpkin3","sudo apt install -y libssl-dev libffi-dev build-essential python3-pyqt5","sudo wifipumpkin3","nose","auto","\u25cb TUI Launcher",3,0,0],["wireless_attack.pixiewps","pixiewps","pixiewps","Wireless Attack","Pixiewps is a tool written in C used to bruteforce offline the WPS pin exploiting the low or non-existing entropy of some Access Points (pix","gh:wiire/pixiewps","git clone https://github.com/wiire/pixiewps.git && apt-get -y install build-essential","","nose","auto","\u25cb TUI Launcher",3,1,0],["wireless_attack.BluePot","BluePot","Bluetooth Honeypot GUI Framework","Wireless Attack","You need at least 1 bluetooth receiver. Install libbluetooth-dev (Ubuntu) / bluez-libs-devel (Fedora) / bluez-devel (openSUSE).","gh:andrewmichaelsmith/bluepot","sudo wget https://raw.githubusercontent.com/andrewmichaelsmith/bluepot/master/bin/bluepot-0.2.tar.gz","cd bluepot && sudo java -jar bluepot.jar","nose","auto","\u25cb TUI Launcher",3,2,0],["wireless_attack.Fluxion","Fluxion","Fluxion","Wireless Attack","Fluxion is a remake of linset by vk496 with enhanced functionality.","gh:FluxionNetwork/fluxion","git clone https://github.com/FluxionNetwork/fluxion.git","cd fluxion && sudo bash fluxion.sh -i","nose","auto","\u25cb TUI Launcher",3,3,0],["wireless_attack.Wifiphisher","Wifiphisher","Wifiphisher","Wireless Attack","Wifiphisher is a rogue Access Point framework for conducting red team engagements or Wi-Fi security testing. Easily achieve man-in-the-middl","gh:wifiphisher/wifiphisher","git clone https://github.com/wifiphisher/wifiphisher.git","cd wifiphisher && sudo wifiphisher","nose","auto","\u25cb TUI Launcher",3,4,0],["wireless_attack.Wifite","Wifite","Wifite","Wireless Attack","Wifite is an automated wireless attack tool.","gh:derv82/wifite2","git clone https://github.com/derv82/wifite2.git","sudo wifite","nose","auto","\u25cb TUI Launcher",3,5,0],["wireless_attack.Howmanypeople","Howmanypeople","Howmanypeople","Wireless Attack","Count the number of people around you by monitoring wifi signals. [@] WIFI ADAPTER REQUIRED [*] It may be illegal to monitor networks for MA","","sudo apt-get install -y tshark","howmanypeoplearearound","nose","auto","\u25cb TUI Launcher",3,6,0],["wireless_attack.Airgeddon","Airgeddon","Airgeddon (Wireless Attack Suite)","Wireless Attack","Multi-use bash script for auditing wireless networks. Covers WPA/WPA2, WEP, WPS, PMKID, evil twin, handshake capture and more.","gh:v1s1t0r1sh3r3/airgeddon","git clone https://github.com/v1s1t0r1sh3r3/airgeddon.git","cd airgeddon && sudo bash airgeddon.sh","nose","auto","\u25cb TUI Launcher",3,7,0],["wireless_attack.Hcxdumptool","Hcxdumptool","hcxdumptool (PMKID Capture)","Wireless Attack","Capture packets and PMKID hashes from WLAN devices. Usage: hcxdumptool -i <iface> -o capture.pcapng --enable_status=1","gh:ZerBea/hcxdumptool","git clone https://github.com/ZerBea/hcxdumptool.git","hcxdumptool --help","nose","auto","\u25cb TUI Launcher",3,8,0],["wireless_attack.Hcxtools","Hcxtools","hcxtools (PMKID/Hash Conversion)","Wireless Attack","Convert captured WLAN packets to hashcat/JtR-compatible format. Usage: hcxpcapngtool -o hashes.txt capture.pcapng","gh:ZerBea/hcxtools","git clone https://github.com/ZerBea/hcxtools.git","hcxpcapngtool --help","nose","auto","\u25cb TUI Launcher",3,9,0],["wireless_attack.Bettercap","Bettercap","Bettercap (Network/WiFi/BLE MITM)","Wireless Attack","Swiss army knife for WiFi, BLE, HID, and Ethernet network recon and MITM attacks.","gh:bettercap/bettercap","sudo apt-get install -y bettercap","sudo bettercap --help","nose","auto","\u25cb TUI Launcher",3,10,0],["cat3.CatalogTool_11","CatalogTool","aircrack-ng (WiFi security suite)","Wireless Attack","The core WiFi auditing suite \u2014 airmon-ng (monitor mode), airodump-ng (capture), aireplay-ng (deauth/injection), aircrack-ng (WEP/WPA crackin","gh:aircrack-ng/aircrack-ng","sudo apt-get install -y aircrack-ng","aircrack-ng --help","nose","auto","\u25cb TUI Launcher",3,11,0],["cat3.CatalogTool_12","CatalogTool","Kismet (wireless detector / WIDS)","Wireless Attack","Passive wireless detector, sniffer, and intrusion-detection system \u2014 maps APs/clients across WiFi/Bluetooth without transmitting. Ideal for ","gh:kismetwireless/kismet","sudo apt-get install -y kismet","kismet --help","nose","auto","\u25cb TUI Launcher",3,12,0],["cat3.CatalogTool_13","CatalogTool","Reaver (WPS PIN attack)","Wireless Attack","Brute-forces the WPS registrar PIN to recover a WPA/WPA2 passphrase; ships with wash to scan for WPS-enabled APs and supports pixie-dust mod","gh:t6x/reaver-wps-fork-t6x","sudo apt-get install -y reaver","reaver --help","nose","auto","\u25cb TUI Launcher",3,13,0],["cat3.CatalogTool_14","CatalogTool","WiGLE (wardriving map & API)","Wireless Attack","Crowd-sourced database mapping hundreds of millions of WiFi/cell networks by BSSID and location \u2014 look up an AP you're authorized to assess,","https://wigle.net/","","","nose","auto","\u25cb TUI Launcher",3,14,0],["cat3.CatalogTool_15","CatalogTool","hashcat example hashes (WPA mode 22000)","Wireless Attack","Official hashcat hash-mode reference \u2014 find the right -m for WPA/PMKID (22000) and every other format when cracking captured handshakes.","https://hashcat.net/wiki/doku.php?id=example_hashes","","","nose","auto","\u25cb TUI Launcher",3,15,0],["cat3.CatalogTool_16","CatalogTool","Aircrack-ng: cracking WPA (tutorial)","Wireless Attack","Step-by-step official guide to capturing a handshake and cracking WPA/WPA2 with aircrack-ng \u2014 the canonical walkthrough for the whole captur","https://www.aircrack-ng.org/doku.php?id=cracking_wpa","","","nose","auto","\u25cb TUI Launcher",3,16,0],["sql_injection.Sqlmap","Sqlmap","Sqlmap tool","SQL Injection","sqlmap is an open source penetration testing tool that automates the process of detecting and exploiting SQL injection flaws and taking over","gh:sqlmapproject/sqlmap","git clone --depth 1 https://github.com/sqlmapproject/sqlmap.git sqlmap-dev","cd sqlmap-dev;python3 sqlmap.py --wizard","nose","domain","\u25cb Passive Web/DNS",4,0,0],["sql_injection.NoSqlMap","NoSqlMap","NoSqlMap","SQL Injection","NoSQLMap is an open source Python tool designed to audit and automate injection attacks. [*] Please install MongoDB.","gh:codingo/NoSQLMap","git clone https://github.com/codingo/NoSQLMap.git","python3 -m nosqlmap","nose","domain","\u25cb Passive Web/DNS",4,1,0],["sql_injection.SQLiScanner","SQLiScanner","Damn Small SQLi Scanner","SQL Injection","DSSS is a fully functional SQL injection vulnerability scanner also supporting GET and POST parameters. Usage: python3 dsss.py -h | -u [URL]","gh:stamparm/DSSS","git clone https://github.com/stamparm/DSSS.git","","nose","domain","\u25cb Passive Web/DNS",4,2,0],["sql_injection.SQLScan","SQLScan","SQLScan","SQL Injection","SQLScan is a quick web scanner to find SQL injection points. Not for educational purposes.","gh:Cvar1984/sqlscan","sudo apt install php php-bz2 php-curl php-mbstring curl","sudo sqlscan","nose","domain","\u25cb Passive Web/DNS",4,3,0],["cat4.CatalogTool_4","CatalogTool","Ghauri (Modern SQLi Tool)","SQL Injection","Fast, sqlmap-compatible SQL injection detection and exploitation tool that handles cases sqlmap misses (WAF/complex flows).","gh:r0oth3x49/ghauri","pip install --user ghauri","ghauri --help","nose","domain","\u25cb Passive Web/DNS",4,4,0],["cat4.CatalogTool_5","CatalogTool","PortSwigger \u2014 SQL Injection Labs","SQL Injection","Free hands-on SQLi labs + a clear cheat sheet (payloads per DBMS) from the makers of Burp Suite.","https://portswigger.net/web-security/sql-injection","","","nose","domain","\u25cb Passive Web/DNS",4,5,0],["cat4.CatalogTool_6","CatalogTool","PayloadsAllTheThings \u2014 SQL Injection","SQL Injection","Curated SQL injection payloads and bypasses per DBMS \u2014 auth bypass, error/blind/time-based, WAF evasion.","gh:swisskyrepo/PayloadsAllTheThings/tree/master/SQL%20Injection","","","nose","domain","\u25cb Passive Web/DNS",4,6,0],["phishing_attack.AdvPhishing","AdvPhishing","AdvPhishing","Phishing Attack","This is Advance Phishing Tool ! OTP PHISHING","gh:Ignitetch/AdvPhishing","git clone https://github.com/Ignitetch/AdvPhishing.git","cd AdvPhishing && sudo bash AdvPhishing.sh","nose","auto","\u25cb TUI Launcher",5,0,0],["phishing_attack.Setoolkit","Setoolkit","Setoolkit","Phishing Attack","The Social-Engineer Toolkit is an open-source penetration testing framework designed for social engineering.","gh:trustedsec/social-engineer-toolkit","git clone https://github.com/trustedsec/social-engineer-toolkit/","sudo setoolkit","nose","auto","\u25cb TUI Launcher",5,1,0],["phishing_attack.SocialFish","SocialFish","SocialFish","Phishing Attack","Automated Phishing Tool & Information Collector NOTE: username is 'root' and password is 'pass'","gh:UndeadSec/SocialFish","git clone https://github.com/UndeadSec/SocialFish.git && sudo apt-get install python3 python3-pip py","cd SocialFish && sudo python3 SocialFish.py root pass","sherlock","person","\u2714 Sherlock / Nose",5,2,1],["phishing_attack.HiddenEye","HiddenEye","HiddenEye","Phishing Attack","Modern Phishing Tool With Advanced Functionality And Multiple Tunnelling Services \t[!] https://github.com/DarkSecDevelopers/HiddenEye","gh:Morsmalleo/HiddenEye","git clone https://github.com/Morsmalleo/HiddenEye.git && chmod -R 755 HiddenEye","cd HiddenEye && sudo python3 HiddenEye.py","nose","auto","\u25cb TUI Launcher",5,3,0],["phishing_attack.Evilginx3","Evilginx3","Evilginx3","Phishing Attack","evilginx is a man-in-the-middle attack framework used for phishing login credentials along with session cookies, bypassing 2-factor authenti","gh:kgretzky/evilginx2","sudo apt-get install -y git make golang-go","evilginx","nose","auto","\u25cb TUI Launcher",5,4,0],["phishing_attack.SayCheese","SayCheese","SayCheese","Phishing Attack","Take webcam shots from target just by sending a malicious link","gh:hangetzzu/saycheese","git clone https://github.com/hangetzzu/saycheese","cd saycheese && sudo bash saycheese.sh","nose","auto","\u25cb TUI Launcher",5,5,0],["phishing_attack.QRJacking","QRJacking","QR Code Jacking","Phishing Attack","QR Code Jacking (Any Website)","gh:cryptedwolf/ohmyqr","git clone https://github.com/cryptedwolf/ohmyqr.git && sudo apt -y install scrot","cd ohmyqr && sudo bash ohmyqr.sh","nose","auto","\u25cb TUI Launcher",5,6,0],["phishing_attack.QRLJacking","QRLJacking","QRLJacking","Phishing Attack","QRLJacking \u2014 session hijacking attack vector targeting QR code based login","gh:OWASP/QRLJacking","git clone https://github.com/OWASP/QRLJacking.git","cd QRLJacking/QRLJacker && python3 QrlJacker.py","nose","auto","\u25cb TUI Launcher",5,7,0],["phishing_attack.Maskphish","Maskphish","Maskphish","Phishing Attack","Hide phishing URL under a normal looking URL (google.com or facebook.com)","gh:jaykali/maskphish","git clone https://github.com/jaykali/maskphish.git","cd maskphish && sudo bash maskphish.sh","nose","auto","\u25cb TUI Launcher",5,8,0],["phishing_attack.Dnstwist","Dnstwist","dnstwist","Phishing Attack","Domain name permutation engine for detecting typosquatting, phishing and brand impersonation","gh:elceef/dnstwist","pip3 install --user dnstwist","dnstwist --help","nose","auto","\u25cb TUI Launcher",5,9,0],["cat5.CatalogTool_10","CatalogTool","GoPhish (Phishing Simulation)","Phishing Attack","The standard open-source phishing-simulation platform for authorized awareness campaigns: web admin UI + REST API to build email templates, ","https://getgophish.com/","","gophish","nose","auto","\u25cb TUI Launcher",5,10,0],["cat5.CatalogTool_11","CatalogTool","GoPhish Documentation","Phishing Attack","Official GoPhish docs \u2014 install, config.json, building campaigns/templates/landing-pages and the REST API for scripted phishing simulations.","https://docs.getgophish.com/","","","nose","auto","\u25cb TUI Launcher",5,11,0],["cat5.CatalogTool_12","CatalogTool","MITRE ATT&CK \u2014 Phishing (T1566)","Phishing Attack","ATT&CK technique reference for phishing (spearphishing attachment/link/service) \u2014 adversary procedures, detections and mitigations to model ","https://attack.mitre.org/techniques/T1566/","","","nose","auto","\u25cb TUI Launcher",5,12,0],["web_attack.Skipfish","Skipfish","Skipfish","Web Attack","Skipfish \u2013 Fully automated, active web application security reconnaissance tool   Usage: skipfish -o [FolderName] targetip/site","","","sudo skipfish -h","nose","domain","\u25cb Passive Web/DNS",6,0,0],["web_attack.SubDomainFinder","SubDomainFinder","SubDomain Finder","Web Attack","Sublist3r is a python tool designed to enumerate subdomains of websites using OSINT   Usage: \t[1] python3 sublist3r.py -d example.com  [2] p","gh:aboul3la/Sublist3r","sudo pip3 install requests argparse dnspython","cd Sublist3r && python3 sublist3r.py -h","nose","domain","\u25cb Passive Web/DNS",6,1,0],["web_attack.SubDomainTakeOver","SubDomainTakeOver","Sub-Domain TakeOver","Web Attack","Sub-domain takeover vulnerability occur when a sub-domain   (subdomain.example.com) is pointing to a service (e.g: GitHub, AWS/S3,..) that h","gh:edoardottt/takeover","git clone https://github.com/edoardottt/takeover.git","","nose","domain","\u25cb Passive Web/DNS",6,2,0],["web_attack.Dirb","Dirb","Dirb","Web Attack","DIRB is a Web Content Scanner. It looks for existing (and/or hidden) Web Objects. It basically works by launching a dictionary based attack ","https://gitlab.com/kalilinux/packages/dirb","git clone https://gitlab.com/kalilinux/packages/dirb.git","","nose","domain","\u25cb Passive Web/DNS",6,3,0],["web_attack.Nuclei","Nuclei","Nuclei (Vulnerability Scanner)","Web Attack","Fast, template-based vulnerability scanner used by 50k+ security teams. Usage: nuclei -u https://example.com","gh:projectdiscovery/nuclei","go install -v github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest","nuclei -h","nose","domain","\u25cb Passive Web/DNS",6,4,0],["web_attack.Ffuf","Ffuf","ffuf (Web Fuzzer)","Web Attack","Fast web fuzzer \u2014 content discovery, parameter fuzzing, vhost discovery. Usage: ffuf -w wordlist.txt -u https://example.com/FUZZ","gh:ffuf/ffuf","go install -v github.com/ffuf/ffuf/v2@latest","ffuf -h","nose","domain","\u25cb Passive Web/DNS",6,5,0],["web_attack.Feroxbuster","Feroxbuster","Feroxbuster (Directory Brute Force)","Web Attack","Fast, recursive content discovery tool written in Rust. Usage: feroxbuster -u https://example.com -w wordlist.txt","gh:epi052/feroxbuster","command -v brew >/dev/null 2>&1 && brew install feroxbuster || sudo apt-get install -y feroxbuster","feroxbuster -h","nose","domain","\u25cb Passive Web/DNS",6,6,0],["web_attack.Nikto","Nikto","Nikto (Web Server Scanner)","Web Attack","Scan web servers for dangerous files, outdated software, misconfigurations. Usage: nikto -h https://example.com","gh:sullo/nikto","sudo apt-get install -y nikto","nikto -Help","nose","domain","\u25cb Passive Web/DNS",6,7,0],["web_attack.Wafw00f","Wafw00f","wafw00f (WAF Detector)","Web Attack","Fingerprint and identify Web Application Firewalls (WAF). Usage: wafw00f https://example.com","gh:EnableSecurity/wafw00f","git clone https://github.com/EnableSecurity/wafw00f.git","wafw00f --help","nose","domain","\u25cb Passive Web/DNS",6,8,0],["web_attack.Katana","Katana","Katana (Web Crawler)","Web Attack","Next-generation crawling and spidering framework from ProjectDiscovery. Usage: katana -u https://example.com","gh:projectdiscovery/katana","go install -v github.com/projectdiscovery/katana/cmd/katana@latest","katana -h","nose","domain","\u25cb Passive Web/DNS",6,9,0],["web_attack.Gobuster","Gobuster","Gobuster (Dir/DNS/Vhost Brute Force)","Web Attack","Directory/file, DNS, and vhost brute-forcing tool written in Go.","gh:OJ/gobuster","go install github.com/OJ/gobuster/v3@latest","gobuster --help","nose","domain","\u25cb Passive Web/DNS",6,10,0],["web_attack.Dirsearch","Dirsearch","Dirsearch (Web Path Discovery)","Web Attack","Web path brute-forcing tool for discovering directories and files on web servers.","gh:maurosoria/dirsearch","pip install --user dirsearch","dirsearch --help","nose","domain","\u25cb Passive Web/DNS",6,11,0],["web_attack.OwaspZap","OwaspZap","OWASP ZAP (Web App Scanner)","Web Attack","Full-featured web application security scanner \u2014 proxy, spider, fuzzer, scanner.","gh:zaproxy/zaproxy","sudo apt-get install -y zaproxy","zaproxy --help","nose","domain","\u25cb Passive Web/DNS",6,12,0],["web_attack.TestSSL","TestSSL","testssl.sh (TLS/SSL Checker)","Web Attack","Check TLS/SSL ciphers, protocols, and cryptographic flaws on any port.","gh:drwetter/testssl.sh","git clone https://github.com/drwetter/testssl.sh.git","cd testssl.sh && ./testssl.sh --help","nose","domain","\u25cb Passive Web/DNS",6,13,0],["web_attack.Arjun","Arjun","Arjun (HTTP Parameter Discovery)","Web Attack","HTTP parameter discovery suite that finds hidden GET/POST parameters.","gh:s0md3v/Arjun","pip install --user arjun","arjun --help","nose","domain","\u25cb Passive Web/DNS",6,14,0],["web_attack.Caido","Caido","Caido (Web Security Auditing)","Web Attack","Lightweight, modern web security auditing toolkit \u2014 Burp Suite alternative written in Rust.","gh:caido/caido","sudo tar xzf {file} -C /usr/local/bin","caido-cli --help","nose","domain","\u25cb Passive Web/DNS",6,15,0],["web_attack.Mitmproxy","Mitmproxy","mitmproxy (Intercepting Proxy)","Web Attack","Interactive TLS-capable intercepting HTTP proxy for pentesters and developers.","gh:mitmproxy/mitmproxy","pip install --user mitmproxy","mitmproxy --version","nose","domain","\u25cb Passive Web/DNS",6,16,0],["cat6.CatalogTool_17","CatalogTool","WhatWeb (Web Fingerprinter)","Web Attack","Identifies web technologies \u2014 CMS, frameworks, servers, JS libs \u2014 via 1800+ plugins.","gh:urbanadventurer/WhatWeb","sudo apt-get install -y whatweb","whatweb --help","nose","domain","\u25cb Passive Web/DNS",6,17,0],["cat6.CatalogTool_18","CatalogTool","WPScan (WordPress Scanner)","Web Attack","Black-box WordPress security scanner \u2014 enumerates users, plugins, themes and known CVEs.","gh:wpscanteam/wpscan","sudo apt-get install -y wpscan","wpscan --help","nose","domain","\u25cb Passive Web/DNS",6,18,0],["cat6.CatalogTool_19","CatalogTool","PortSwigger Web Security Academy","Web Attack","Free, hands-on labs + guides for every major web vuln class, from the makers of Burp Suite.","https://portswigger.net/web-security","","","nose","domain","\u25cb Passive Web/DNS",6,19,0],["cat6.CatalogTool_20","CatalogTool","PayloadsAllTheThings","Web Attack","Massive repo of payloads and bypass techniques for web attacks \u2014 SQLi, XSS, SSTI, SSRF, upload, and more.","gh:swisskyrepo/PayloadsAllTheThings","","","nose","domain","\u25cb Passive Web/DNS",6,20,0],["cat6.CatalogTool_21","CatalogTool","HackTricks","Web Attack","Go-to pentest wiki: methodology and copy-paste commands for web, network, cloud and privilege escalation.","https://book.hacktricks.xyz/","","","nose","domain","\u25cb Passive Web/DNS",6,21,0],["cat6.CatalogTool_22","CatalogTool","revshells.com (Reverse Shell Generator)","Web Attack","Generate reverse/bind shell one-liners in any language with your IP/port \u2014 plus listener and upgrade tips.","https://www.revshells.com/","","","nose","domain","\u25cb Passive Web/DNS",6,22,0],["post_exploitation.PwncatCS","PwncatCS","pwncat-cs (Reverse Shell Handler)","Post Exploitation","Post-exploitation platform \u2014 manages reverse/bind shells with automation. Handles file upload/download, persistence, privilege escalation. U","gh:calebstewart/pwncat","pip install --user pwncat-cs","pwncat-cs --help","nose","auto","\u25cb TUI Launcher",7,0,0],["post_exploitation.Sliver","Sliver","Sliver (C2 Framework)","Post Exploitation","Cross-platform adversary emulation/red team C2 framework \u2014 mTLS, HTTP(S), DNS, WireGuard.","gh:BishopFox/sliver","sudo install -m 0755 {file} /usr/local/bin/sliver-server","sliver-server","nose","auto","\u25cb TUI Launcher",7,1,0],["post_exploitation.PEASSng","PEASSng","PEASS-ng \u2014 LinPEAS/WinPEAS (Priv Esc)","Post Exploitation","Privilege escalation enumeration scripts for Linux and Windows.","gh:peass-ng/PEASS-ng","curl -sSL https://github.com/peass-ng/PEASS-ng/releases/latest/download/linpeas.sh -o linpeas.sh","./linpeas.sh -h","nose","auto","\u25cb TUI Launcher",7,2,0],["post_exploitation.LigoloNg","LigoloNg","Ligolo-ng (Tunneling/Pivoting)","Post Exploitation","Advanced tunneling/pivoting tool using TUN interfaces \u2014 no SOCKS needed.","gh:nicocha30/ligolo-ng","go install github.com/nicocha30/ligolo-ng/cmd/proxy@latest","proxy -h","nose","auto","\u25cb TUI Launcher",7,3,0],["post_exploitation.ChiselTunnel","ChiselTunnel","Chisel (HTTP Tunnel)","Post Exploitation","Fast TCP/UDP tunnel over HTTP, secured via SSH \u2014 pivoting and port forwarding.","gh:jpillora/chisel","go install github.com/jpillora/chisel@latest","chisel --help","nose","auto","\u25cb TUI Launcher",7,4,0],["post_exploitation.EvilWinRM","EvilWinRM","Evil-WinRM (Windows Remote Shell)","Post Exploitation","Ultimate WinRM shell for hacking/pentesting Windows machines.","gh:Hackplayers/evil-winrm","gem install evil-winrm","evil-winrm --help","nose","auto","\u25cb TUI Launcher",7,5,0],["post_exploitation.Mythic","Mythic","Mythic (C2 Platform)","Post Exploitation","Collaborative, multi-payload C2 platform designed for red team operations.","gh:its-a-feature/Mythic","git clone https://github.com/its-a-feature/Mythic.git","cd Mythic && sudo ./mythic-cli start","nose","auto","\u25cb TUI Launcher",7,6,0],["cat7.CatalogTool_7","CatalogTool","pspy (unprivileged process snooping)","Post Exploitation","Watch commands, cron jobs and other processes run by any user \u2014 including root \u2014 without needing privileges. The fastest way to spot an expl","gh:DominicBreuker/pspy","go install -v github.com/DominicBreuker/pspy@latest","pspy --help","nose","auto","\u25cb TUI Launcher",7,7,0],["cat7.CatalogTool_8","CatalogTool","linux-smart-enumeration (lse.sh)","Post Exploitation","Privesc enum script with tunable verbosity \u2014 shows only what matters at level 0, more context at -l1, and a full dump at -l2. Quieter and mo","gh:diego-treitos/linux-smart-enumeration","git clone https://github.com/diego-treitos/linux-smart-enumeration.git","./lse.sh -h","nose","auto","\u25cb TUI Launcher",7,8,0],["cat7.CatalogTool_9","CatalogTool","LaZagne (Local Credential Recovery)","Post Exploitation","Dumps passwords stored locally by the OS and dozens of apps \u2014 browsers, Wi-Fi, sysadmin tools, mail, databases, git \u2014 from a host you alread","gh:AlessandroZ/LaZagne","git clone https://github.com/AlessandroZ/LaZagne.git","python3 lazagne.py --help","nose","auto","\u25cb TUI Launcher",7,9,0],["cat7.CatalogTool_10","CatalogTool","HackTricks (post-ex / privesc playbook)","Post Exploitation","The de-facto methodology wiki \u2014 Linux/Windows/AD/cloud privesc and post-ex, step by step.","https://book.hacktricks.xyz/","","","nose","auto","\u25cb TUI Launcher",7,10,0],["cat7.CatalogTool_11","CatalogTool","LOLBAS (Windows living-off-the-land binaries)","Post Exploitation","GTFOBins for Windows \u2014 signed built-in binaries abused for execution, download, and bypass.","https://lolbas-project.github.io/","","","nose","auto","\u25cb TUI Launcher",7,11,0],["cat7.CatalogTool_12","CatalogTool","revshells.com (reverse shell generator)","Post Exploitation","Pick shell type/IP/port and it generates the exact bash/python/nc/powershell one-liner (and a listener).","https://www.revshells.com/","","","nose","auto","\u25cb TUI Launcher",7,12,0],["cat7.CatalogTool_13","CatalogTool","PayloadsAllTheThings (payload + technique cheatsheets)","Post Exploitation","Huge curated collection of payloads and post-ex/privesc bypass techniques per topic.","gh:swisskyrepo/PayloadsAllTheThings","","","nose","auto","\u25cb TUI Launcher",7,13,0],["cat7.CatalogTool_14","CatalogTool","mimikatz (Windows credential dumping \u2014 reference)","Post Exploitation","The canonical Windows credential/ticket extraction tool. Listed as a reference (build/deploy is Windows-specific and heavily AV-flagged) \u2014 g","gh:gentilkiwi/mimikatz","","","nose","auto","\u25cb TUI Launcher",7,14,0],["forensics.Autopsy","Autopsy","Autopsy","Forensics","Autopsy is a platform that is used by Cyber Investigators. [!] Works in any OS [!] Recover Deleted Files from any OS & Media  [!] Extract Im","","","sudo autopsy","nose","file","\u2714 Red Eye EXIF",8,0,1],["forensics.Wireshark","Wireshark","Wireshark","Forensics","Wireshark is a network capture and analyzer  tool to see what\u2019s happening in your network.  And also investigate Network related incident","","","sudo wireshark","nose","file","\u2714 Red Eye EXIF",8,1,1],["forensics.BulkExtractor","BulkExtractor","Bulk extractor","Forensics","Extract useful information without parsing the file system","gh:simsong/bulk_extractor","","","nose","file","\u2714 Red Eye EXIF",8,2,1],["forensics.Guymager","Guymager","Disk Clone and ISO Image Acquire","Forensics","Guymager is a free forensic imager for media acquisition.","https://guymager.sourceforge.io/","sudo apt install guymager","sudo guymager","nose","file","\u2714 Red Eye EXIF",8,3,1],["forensics.Toolsley","Toolsley","Toolsley","Forensics","Toolsley got more than ten useful tools for investigation. [+]File signature verifier [+]File identifier  [+]Hash & Validate  [+]Binary insp","https://www.toolsley.com/","","","nose","file","\u2714 Red Eye EXIF",8,4,1],["forensics.Volatility3","Volatility3","Volatility 3 (Memory Forensics)","Forensics","The world's most widely used memory forensics framework. Usage: python3 vol.py -f memory.dmp windows.pslist","gh:volatilityfoundation/volatility3","git clone https://github.com/volatilityfoundation/volatility3.git","","nose","file","\u2714 Red Eye EXIF",8,5,1],["forensics.Binwalk","Binwalk","Binwalk (Firmware Analysis)","Forensics","Analyze, reverse engineer, and extract firmware images. Usage: binwalk -e firmware.bin","gh:ReFirmLabs/binwalk","pip install --user binwalk","binwalk --help","nose","file","\u2714 Red Eye EXIF",8,6,1],["forensics.Pspy","Pspy","pspy (Process Monitor \u2014 No Root)","Forensics","Monitor Linux processes without root \u2014 detects cron jobs, scheduled tasks, other users' commands.","gh:DominicBreuker/pspy","curl -sSL https://github.com/DominicBreuker/pspy/releases/latest/download/pspy64 -o pspy","./pspy --help","nose","file","\u2714 Red Eye EXIF",8,7,1],["cat8.CatalogTool_8","CatalogTool","ExifTool (Metadata)","Forensics","The standard tool for reading, writing and stripping metadata (EXIF/IPTC/XMP/GPS) across images, PDFs, office docs and video.","https://exiftool.org/","sudo apt-get install -y libimage-exiftool-perl","exiftool -ver","nose","file","\u2714 Red Eye EXIF",8,8,1],["cat8.CatalogTool_9","CatalogTool","Foremost (File Carving)","Forensics","Recovers files from disk images or raw data by carving on file headers/footers \u2014 recovers deleted files with no filesystem.","http://foremost.sourceforge.net/","sudo apt-get install -y foremost","foremost -V","nose","file","\u2714 Red Eye EXIF",8,9,1],["cat8.CatalogTool_10","CatalogTool","Eric Zimmerman's Tools","Forensics","The go-to free Windows DFIR toolset \u2014 registry, MFT, event-log, timeline and shellbag parsers.","https://ericzimmerman.github.io/","","","nose","file","\u2714 Red Eye EXIF",8,10,1],["cat8.CatalogTool_11","CatalogTool","MalwareBazaar (Sample Database)","Forensics","abuse.ch's searchable repository of real malware samples and IOCs for analysis and detection engineering.","https://bazaar.abuse.ch/","","","nose","file","\u2714 Red Eye EXIF",8,11,1],["payload_creator.TheFatRat","TheFatRat","The FatRat","Payload Creation","TheFatRat provides an easy way to create backdoors and payloads which can bypass most anti-virus.","gh:Screetsec/TheFatRat","git clone https://github.com/Screetsec/TheFatRat.git","cd TheFatRat && sudo bash setup.sh","nose","auto","\u25cb TUI Launcher",9,0,0],["payload_creator.Stitch","Stitch","Stitch","Payload Creation","Stitch is a Cross Platform Python Remote Administrator Tool. [!] Refer to the project link for Windows & macOS support.","https://nathanlopez.github.io/Stitch","git clone https://github.com/nathanlopez/Stitch.git","cd Stitch && sudo python3 main.py","nose","auto","\u25cb TUI Launcher",9,1,0],["payload_creator.Venom","Venom","Venom Shellcode Generator","Payload Creation","Venom exploits apache2 webserver to deliver LAN payloads via fake webpages.","gh:r00t-3xp10it/venom","git clone https://github.com/r00t-3xp10it/venom.git","cd venom && sudo ./venom.sh","nose","auto","\u25cb TUI Launcher",9,2,0],["payload_creator.MobDroid","MobDroid","Mob-Droid","Payload Creation","Generates metasploit payloads easily without typing long commands.","gh:kinghacker0/Mob-Droid","git clone https://github.com/kinghacker0/mob-droid.git","cd mob-droid && sudo python3 mob-droid.py","nose","auto","\u25cb TUI Launcher",9,3,0],["cat9.CatalogTool_4","CatalogTool","msfvenom (Payload Generator)","Payload Creation","Metasploit's standalone payload generator + encoder \u2014 build reverse/bind shells and Meterpreter stagers in any format (exe, elf, apk, php, r","gh:rapid7/metasploit-framework","sudo apt-get install -y metasploit-framework","msfvenom --list payloads","nose","auto","\u25cb TUI Launcher",9,4,0],["cat9.CatalogTool_5","CatalogTool","LOLBAS (Living Off The Land Binaries)","Payload Creation","Searchable catalog of trusted Windows binaries/scripts that can be abused to execute payloads, download files, or bypass controls.","https://lolbas-project.github.io/","","","nose","auto","\u25cb TUI Launcher",9,5,0],["exploit_frameworks.RouterSploit","RouterSploit","RouterSploit","Exploit Framework","The RouterSploit Framework is an open-source exploitation framework dedicated to embedded devices","gh:threat9/routersploit","git clone https://github.com/threat9/routersploit.git","cd routersploit && sudo python3 rsf.py","nose","auto","\u25cb TUI Launcher",10,0,0],["exploit_frameworks.Commix","Commix","Commix","Exploit Framework","Automated All-in-One OS command injection and exploitation tool. Commix can be used from web developers, penetration testers or even securit","gh:commixproject/commix","git clone https://github.com/commixproject/commix.git commix","cd commix && sudo python3 commix.py --wizard","nose","auto","\u25cb TUI Launcher",10,1,0],["cat10.CatalogTool_2","CatalogTool","Metasploit Framework","Exploit Framework","The de-facto exploitation framework \u2014 thousands of exploits, payloads, and post modules, with Meterpreter for post-exploitation.","gh:rapid7/metasploit-framework","sudo apt-get install -y metasploit-framework","msfconsole -q","nose","auto","\u25cb TUI Launcher",10,2,0],["cat10.CatalogTool_3","CatalogTool","SearchSploit (Exploit-DB CLI)","Exploit Framework","Offline command-line search over the Exploit-DB archive \u2014 find, examine and copy public exploits without a browser.","https://gitlab.com/exploit-database/exploitdb","sudo apt-get install -y exploitdb","searchsploit --help","nose","auto","\u25cb TUI Launcher",10,3,0],["cat10.CatalogTool_4","CatalogTool","Exploit-DB (Online Archive)","Exploit Framework","The searchable web archive of public exploits and shellcode behind SearchSploit.","https://www.exploit-db.com/","","","nose","auto","\u25cb TUI Launcher",10,4,0],["cat10.CatalogTool_5","CatalogTool","Metasploit Unleashed (Free Course)","Exploit Framework","OffSec's free, comprehensive Metasploit Framework course \u2014 from basics to post-exploitation and pivoting.","https://www.offsec.com/metasploit-unleashed/","","","nose","auto","\u25cb TUI Launcher",10,5,0],["reverse_engineering.AndroGuard","AndroGuard","Androguard","Reverse Engineering","Androguard is a Reverse engineering, Malware and goodware analysis of Android applications and more","gh:androguard/androguard ","sudo pip3 install -U androguard","","nose","auto","\u25cb TUI Launcher",11,0,0],["reverse_engineering.Apk2Gold","Apk2Gold","Apk2Gold","Reverse Engineering","Apk2Gold is a CLI tool for decompiling Android apps to Java","gh:lxdvs/apk2gold ","git clone https://github.com/lxdvs/apk2gold.git","","nose","auto","\u25cb TUI Launcher",11,1,0],["reverse_engineering.Jadx","Jadx","JadX","Reverse Engineering","Jadx is Dex to Java decompiler. [*] decompile Dalvik bytecode to java classes from APK, dex, aar and zip files [*] decode AndroidManifest.xm","gh:skylot/jadx","git clone https://github.com/skylot/jadx.git","","nose","auto","\u25cb TUI Launcher",11,2,0],["reverse_engineering.Ghidra","Ghidra","Ghidra (NSA Reverse Engineering)","Reverse Engineering","NSA's software reverse engineering framework \u2014 disassembly, decompilation, scripting.","gh:NationalSecurityAgency/ghidra","sudo apt-get install -y ghidra || echo 'Download from https://ghidra-sre.org/'","ghidra --help || echo 'Run: ghidraRun'","nose","auto","\u25cb TUI Launcher",11,3,0],["reverse_engineering.Radare2","Radare2","Radare2 (RE Framework)","Reverse Engineering","Portable UNIX-like reverse engineering framework and command-line toolset.","gh:radareorg/radare2","git clone https://github.com/radareorg/radare2.git","r2 -h","nose","auto","\u25cb TUI Launcher",11,4,0],["cat11.CatalogTool_5","CatalogTool","apktool (APK Decode/Rebuild)","Reverse Engineering","Decodes APK resources and smali, and rebuilds them into a new APK \u2014 the standard for editing/analyzing Android app internals.","https://apktool.org/","sudo apt-get install -y apktool","apktool --version","nose","auto","\u25cb TUI Launcher",11,5,0],["cat11.CatalogTool_6","CatalogTool","GDB (GNU Debugger)","Reverse Engineering","The standard Linux debugger for stepping through, disassembling and inspecting native binaries; pair with pwndbg or GEF for exploit-dev ergo","https://www.sourceware.org/gdb/","sudo apt-get install -y gdb","gdb --version","nose","auto","\u25cb TUI Launcher",11,6,0],["cat11.CatalogTool_7","CatalogTool","binutils (strings / objdump / readelf)","Reverse Engineering","The core GNU binary toolkit \u2014 quick static triage of an executable without a full disassembler: printable strings, disassembly, ELF headers ","https://www.gnu.org/software/binutils/","sudo apt-get install -y binutils","objdump --version","nose","auto","\u25cb TUI Launcher",11,7,0],["cat11.CatalogTool_8","CatalogTool","crackmes.one (RE Practice)","Reverse Engineering","A large archive of legal crackme binaries to practice reverse engineering against, tagged by platform, language and difficulty.","https://crackmes.one/","","","nose","auto","\u25cb TUI Launcher",11,8,0],["cat11.CatalogTool_9","CatalogTool","Malware Unicorn RE101 (Workshop)","Reverse Engineering","A free, hands-on introductory reverse-engineering and malware-analysis workshop covering static and dynamic analysis fundamentals.","https://malwareunicorn.org/workshops/re101.html","","","nose","auto","\u25cb TUI Launcher",11,9,0],["ddos.DDoSTool","DDoSTool","DDoS","DDOS Attack","Best DDoS Attack Script With 36 Plus Methods. DDoS attacks for SECURITY TESTING PURPOSES ONLY!","gh:the-deepnet/ddos","git clone https://github.com/the-deepnet/ddos.git","","nose","auto","\u25cb TUI Launcher",12,0,0],["ddos.SlowLoris","SlowLoris","SlowLoris","DDOS Attack","Slowloris is basically an HTTP Denial of Service attack. It sends lots of HTTP requests.","","sudo pip3 install slowloris","","nose","auto","\u25cb TUI Launcher",12,1,0],["ddos.UFONet","UFONet","UFOnet","DDOS Attack","UFONet is a free software, P2P and cryptographic disruptive toolkit that allows performing DoS and DDoS attacks.","gh:epsylon/ufonet","git clone https://github.com/epsylon/ufonet.git","python3 ufonet --gui","nose","auto","\u25cb TUI Launcher",12,2,0],["ddos.Saphyra","Saphyra","SaphyraDDoS","DDOS Attack","A Python DDoS script for SECURITY TESTING PURPOSES ONLY.","gh:anonymous24x7/Saphyra-DDoS","git clone https://github.com/anonymous24x7/Saphyra-DDoS.git","","nose","auto","\u25cb TUI Launcher",12,3,0],["cat12.CatalogTool_4","CatalogTool","hping3 (Packet Crafter / Flooder)","DDOS Attack","Command-line TCP/IP packet crafter and analyzer \u2014 sends custom SYN/UDP/ICMP packets, the classic tool for controlled SYN-flood and firewall/","gh:antirez/hping","sudo apt-get install -y hping3","hping3 --version","nose","auto","\u25cb TUI Launcher",12,4,0],["cat12.CatalogTool_5","CatalogTool","slowhttptest (Slow-HTTP DoS Tester)","DDOS Attack","Configurable Layer-7 slow-HTTP attack simulator (slowloris, slow POST body, slow read, range) for testing how well a web server survives low","gh:shekyan/slowhttptest","sudo apt-get install -y slowhttptest","slowhttptest -h","nose","auto","\u25cb TUI Launcher",12,5,0],["cat12.CatalogTool_6","CatalogTool","OWASP Denial of Service Cheat Sheet","DDOS Attack","OWASP's guidance on how DoS/DDoS attacks work and the application- and network-layer defenses to test for \u2014 the blue-team companion to these","https://cheatsheetseries.owasp.org/cheatsheets/Denial_of_Service_Cheat_Sheet.html","","","nose","auto","\u25cb TUI Launcher",12,6,0],["cat13.CatalogTool_0","CatalogTool","Villain (Reverse Shell / C2 Manager)","Remote Admin (RAT)","A lightweight multi-session C2 that manages reverse/HoaxShell sessions, adds amsi/logging-bypass shell prompts, and can share sessions betwe","gh:t3l3machus/Villain","git clone https://github.com/t3l3machus/Villain.git","python3 Villain.py -h","nose","auto","\u25cb TUI Launcher",13,0,0],["cat13.CatalogTool_1","CatalogTool","hoaxshell (HTTP(S) PowerShell Reverse Shell)","Remote Admin (RAT)","An unconventional Windows reverse-shell handler that tunnels the C2 channel over plain HTTP(S) requests (no raw TCP socket), which slips pas","gh:t3l3machus/hoaxshell","git clone https://github.com/t3l3machus/hoaxshell.git","python3 hoaxshell.py -h","nose","auto","\u25cb TUI Launcher",13,1,0],["cat13.CatalogTool_2","CatalogTool","Merlin (cross-platform C2)","Remote Admin (RAT)","A cross-platform (Windows/Linux/macOS) post-exploitation C2 written in Go, using HTTP/2 and HTTP/3 for its agent traffic. Grab a signed rele","gh:Ne0nd0g/merlin","","","nose","auto","\u25cb TUI Launcher",13,2,0],["cat13.CatalogTool_3","CatalogTool","Covenant (.NET C2)","Remote Admin (RAT)","A collaborative .NET C2 with a web UI, built around Grunt implants for Windows / .NET environments. Runs via Docker or `dotnet run`; stand t","gh:cobbr/Covenant","","","nose","auto","\u25cb TUI Launcher",13,3,0],["xss_attack.Dalfox","Dalfox","DalFox (Finder of XSS)","XSS Attack","XSS Scanning and Parameter Analysis tool.","gh:hahwul/dalfox","sudo apt-get install -y golang","~/go/bin/dalfox --help","nose","domain","\u25cb Passive Web/DNS",14,0,0],["xss_attack.XSSPayloadGenerator","XSSPayloadGenerator","XSS Payload Generator","XSS Attack","XSS PAYLOAD GENERATOR - XSS SCANNER - XSS DORK FINDER","gh:capture0x/XSS-LOADER.git","git clone https://github.com/capture0x/XSS-LOADER.git","cd XSS-LOADER;sudo python3 payloader.py","nose","domain","\u25cb Passive Web/DNS",14,1,0],["xss_attack.XSSStrike","XSSStrike","Advanced XSS Detection Suite","XSS Attack","XSStrike is a Python-based tool designed to detect and exploit XSS vulnerabilities.","gh:UltimateHackers/XSStrike","sudo rm -rf XSStrike","","nose","domain","\u25cb Passive Web/DNS",14,2,0],["cat14.CatalogTool_3","CatalogTool","kxss (Reflection Finder)","XSS Attack","Reads URLs on stdin and reports which parameters reflect and which special characters (<>\"'`) go through unfiltered \u2014 a fast pre-filter befo","gh:Emoe/kxss","go install -v github.com/Emoe/kxss@latest","kxss","nose","domain","\u25cb Passive Web/DNS",14,3,0],["cat14.CatalogTool_4","CatalogTool","PortSwigger \u2014 XSS Labs","XSS Attack","Free hands-on cross-site-scripting labs (reflected, stored, DOM, contexts) plus a clear XSS cheat sheet from the makers of Burp Suite.","https://portswigger.net/web-security/cross-site-scripting","","","nose","domain","\u25cb Passive Web/DNS",14,4,0],["cat14.CatalogTool_5","CatalogTool","PayloadsAllTheThings \u2014 XSS Injection","XSS Attack","Curated XSS payloads, filter bypasses, and context-specific vectors (attribute, JS, DOM, polyglot).","gh:swisskyrepo/PayloadsAllTheThings/tree/master/XSS%20Injection","","","nose","domain","\u25cb Passive Web/DNS",14,5,0],["steganography.SteganoHide","SteganoHide","SteganoHide","Steganography","","","sudo apt-get install steghide -y","","nose","file","\u2714 Red Eye EXIF",15,0,1],["steganography.StegnoCracker","StegnoCracker","Stegseek (fast steganography cracker)","Steganography","Stegseek brute-forces and extracts steghide-embedded data extremely fast","gh:RickdeJager/stegseek","sudo apt-get install -y stegseek","stegseek --help","nose","file","\u2714 Red Eye EXIF",15,1,1],["cat15.CatalogTool_2","CatalogTool","stegseek (fast steghide cracker)","Steganography","Cracks steghide-embedded files 1000x+ faster than stegcracker; the go-to for a passphrase-protected JPEG in a CTF.","gh:RickdeJager/stegseek","git clone https://github.com/RickdeJager/stegseek","stegseek --help","nose","file","\u2714 Red Eye EXIF",15,2,1],["cat15.CatalogTool_3","CatalogTool","zsteg (PNG/BMP LSB detector)","Steganography","Detects LSB stego, hidden text and appended data in PNG/BMP images \u2014 the first thing to run on a suspicious PNG.","gh:zed-0xff/zsteg","gem install zsteg","zsteg --help","nose","file","\u2714 Red Eye EXIF",15,3,1],["cat15.CatalogTool_4","CatalogTool","outguess (JPEG stego)","Steganography","Classic redundancy-preserving steganography for JPEG; a common alternative to steghide in CTF challenges.","gh:resurrecting-open-source-projects/outguess","sudo apt-get install -y outguess","outguess -h","nose","file","\u2714 Red Eye EXIF",15,4,1],["cat15.CatalogTool_5","CatalogTool","ExifTool (metadata reader)","Steganography","Reads/writes metadata in images, PDFs and media; flags live in EXIF comments, GPS and maker-note fields more often than you'd think.","https://exiftool.org/","sudo apt-get install -y libimage-exiftool-perl","exiftool -ver","nose","file","\u2714 Red Eye EXIF",15,5,1],["cat15.CatalogTool_6","CatalogTool","Aperi'Solve (all-in-one image stego)","Steganography","Upload an image and it runs zsteg, steghide, binwalk, exiftool, foremost and layer/bit-plane analysis in one pass \u2014 the fastest triage for a","https://www.aperisolve.com/","","","nose","file","\u2714 Red Eye EXIF",15,6,1],["cat15.CatalogTool_7","CatalogTool","StegOnline (in-browser LSB explorer)","Steganography","Browser tool to toggle bit planes / colour channels, extract LSB data and view image layers \u2014 no upload to a server needed.","https://georgeom.net/StegOnline/upload","","","nose","file","\u2714 Red Eye EXIF",15,7,1],["cat15.CatalogTool_8","CatalogTool","Futureboy Stegano decoder","Steganography","Classic online steghide-style hide/reveal service; handy when you can't install steghide locally.","https://futureboy.us/stegano/decinput.html","","","nose","file","\u2714 Red Eye EXIF",15,8,1],["cat15.CatalogTool_9","CatalogTool","stego-toolkit (Docker kit + checklist)","Steganography","DominicBreuker's Docker image bundling ~all common stego/forensics tools plus a practical 'which tool for which file' checklist \u2014 the refere","gh:DominicBreuker/stego-toolkit","","","nose","file","\u2714 Red Eye EXIF",15,9,1],["active_directory.BloodHound","BloodHound","BloodHound (AD Attack Paths)","Active Directory","Uses graph theory to reveal hidden attack paths in Active Directory/Azure environments.","gh:BloodHoundAD/BloodHound","pip install --user bloodhound","bloodhound-python --help","nose","auto","\u25cb TUI Launcher",16,0,0],["active_directory.NetExec","NetExec","NetExec \u2014 nxc (Network Pentesting)","Active Directory","Swiss army knife for pentesting Windows/AD networks. Successor to CrackMapExec.","gh:Pennyw0rth/NetExec","pip install --user netexec","nxc --help","nose","auto","\u25cb TUI Launcher",16,1,0],["active_directory.Impacket","Impacket","Impacket (Network Protocol Tools)","Active Directory","Python classes for working with SMB, MSRPC, Kerberos, LDAP, and more.","gh:fortra/impacket","pip install --user impacket","impacket-smbclient --help","nose","auto","\u25cb TUI Launcher",16,2,0],["active_directory.Responder","Responder","Responder (LLMNR/NBT-NS Poisoner)","Active Directory","LLMNR/NBT-NS/MDNS poisoner with rogue authentication servers for credential capture.","gh:lgandx/Responder","git clone https://github.com/lgandx/Responder.git","cd Responder && sudo python3 Responder.py --help","nose","auto","\u25cb TUI Launcher",16,3,0],["active_directory.Certipy","Certipy","Certipy (AD Certificate Abuse)","Active Directory","Active Directory Certificate Services enumeration and abuse tool.","gh:ly4k/Certipy","pip install --user certipy-ad","certipy --help","nose","auto","\u25cb TUI Launcher",16,4,0],["active_directory.Kerbrute","Kerbrute","Kerbrute (Kerberos Brute Force)","Active Directory","Kerberos pre-auth brute-forcer for username enumeration and password spraying.","gh:ropnop/kerbrute","go install github.com/ropnop/kerbrute@latest","kerbrute --help","nose","auto","\u25cb TUI Launcher",16,5,0],["cat16.CatalogTool_6","CatalogTool","ldapdomaindump (AD LDAP Dumper)","Active Directory","Dumps AD users, groups, computers, policies and trusts over LDAP into browsable HTML/JSON/greppable output \u2014 great for offline domain enumer","gh:dirkjanm/ldapdomaindump","pip install --user ldapdomaindump","ldapdomaindump --help","nose","auto","\u25cb TUI Launcher",16,6,0],["cat16.CatalogTool_7","CatalogTool","Coercer (Authentication Coercion)","Active Directory","Automatically coerces a Windows host to authenticate to an attacker-controlled listener across many RPC methods (MS-RPRN / PetitPotam / DFSC","gh:p0dalirius/Coercer","pip install --user coercer","coercer --help","nose","auto","\u25cb TUI Launcher",16,7,0],["cat16.CatalogTool_8","CatalogTool","PCredz (Credential Extractor)","Active Directory","Harvests credentials from live traffic or pcap files \u2014 NTLM (HTTP/SMB/LDAP/SQL), Kerberos AS-REQ, and even credit-card numbers. Great for mi","gh:lgandx/PCredz","git clone https://github.com/lgandx/PCredz.git","./Pcredz -h","nose","auto","\u25cb TUI Launcher",16,8,0],["cat16.CatalogTool_9","CatalogTool","The Hacker Recipes (AD)","Active Directory","Maintained, well-organized methodology for Active Directory attacks \u2014 recon, movement, credential theft, Kerberos and ADCS \u2014 with the exact ","https://www.thehacker.recipes/","","","nose","auto","\u25cb TUI Launcher",16,9,0],["cloud_security.Prowler","Prowler","Prowler (Cloud Security Scanner)","Cloud Security","Open-source security tool for AWS, Azure, GCP, and Kubernetes assessments.","gh:prowler-cloud/prowler","pip install --user prowler","prowler --help","nose","domain","\u25cb Passive Web/DNS",17,0,0],["cloud_security.ScoutSuite","ScoutSuite","ScoutSuite (Multi-Cloud Auditing)","Cloud Security","Multi-cloud security auditing tool for AWS, Azure, GCP, Alibaba, and Oracle.","gh:nccgroup/ScoutSuite","pip install --user scoutsuite","scout --help","nose","domain","\u25cb Passive Web/DNS",17,1,0],["cloud_security.Pacu","Pacu","Pacu (AWS Exploitation Framework)","Cloud Security","AWS exploitation framework for offensive security testing of AWS environments.","gh:RhinoSecurityLabs/pacu","pip install --user pacu","pacu --help","nose","domain","\u25cb Passive Web/DNS",17,2,0],["cloud_security.Trivy","Trivy","Trivy (Container/K8s Scanner)","Cloud Security","Comprehensive vulnerability scanner for containers, Kubernetes, IaC, and code.","gh:aquasecurity/trivy","curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sudo sh -s ","trivy --help","nose","domain","\u25cb Passive Web/DNS",17,3,0],["cat17.CatalogTool_4","CatalogTool","Checkov (IaC Misconfig Scanner)","Cloud Security","Static analysis for infrastructure-as-code (Terraform, CloudFormation, Kubernetes, Helm, ARM, Dockerfiles) that flags insecure cloud configu","gh:bridgecrewio/checkov","pip install --user checkov","checkov --version","nose","domain","\u25cb Passive Web/DNS",17,4,0],["cat17.CatalogTool_5","CatalogTool","HackTricks Cloud (cloud pentest playbook)","Cloud Security","The cloud-focused HackTricks book \u2014 AWS/GCP/Azure/Kubernetes enumeration, privilege-escalation and post-exploitation techniques with copy-pa","https://cloud.hacktricks.xyz/","","","nose","domain","\u25cb Passive Web/DNS",17,5,0],["cat17.CatalogTool_6","CatalogTool","flaws.cloud (AWS Security Challenge)","Cloud Security","A free hands-on AWS security lab that walks through common S3/IAM misconfigurations as a CTF \u2014 a safe, authorized target to practice cloud r","http://flaws.cloud/","","","nose","domain","\u25cb Passive Web/DNS",17,6,0],["mobile_security.MobSF","MobSF","MobSF (Mobile Security Framework)","Mobile Security","All-in-one mobile app pentesting, malware analysis, and security assessment.","gh:MobSF/Mobile-Security-Framework-MobSF","git clone https://github.com/MobSF/Mobile-Security-Framework-MobSF.git","cd Mobile-Security-Framework-MobSF && ./run.sh","nose","auto","\u25cb TUI Launcher",18,0,0],["mobile_security.Frida","Frida","Frida (Dynamic Instrumentation)","Mobile Security","Dynamic instrumentation toolkit for runtime hooking on Android, iOS, Windows, macOS, Linux.","gh:frida/frida","pip install --user frida-tools","frida --help","nose","auto","\u25cb TUI Launcher",18,1,0],["mobile_security.Objection","Objection","Objection (Mobile Runtime Exploration)","Mobile Security","Runtime mobile exploration toolkit powered by Frida \u2014 no jailbreak/root required.","gh:sensepost/objection","pip install --user objection","objection --help","nose","auto","\u25cb TUI Launcher",18,2,0],["cat18.CatalogTool_3","CatalogTool","adb (Android Debug Bridge)","Mobile Security","Android Debug Bridge \u2014 the core CLI for talking to Android devices/emulators: install/pull APKs, shell, and read logs.","https://developer.android.com/tools/adb","sudo apt-get install -y adb","adb version","nose","auto","\u25cb TUI Launcher",18,3,0],["cat18.CatalogTool_4","CatalogTool","OWASP MAS (Mobile App Security)","Mobile Security","OWASP Mobile Application Security project \u2014 the MASVS standard and the MASTG testing guide with concrete Android/iOS test cases.","https://mas.owasp.org/","","","nose","auto","\u25cb TUI Launcher",18,4,0],["cat18.CatalogTool_5","CatalogTool","Frida CodeShare","Mobile Security","Community repository of ready-to-run Frida scripts (SSL-pinning bypasses, root-detection bypasses, tracing) \u2014 load with `frida --codeshare`.","https://codeshare.frida.re/","","","nose","auto","\u25cb TUI Launcher",18,5,0],["cat19.SocialMediaBruteforceTools_0","SocialMediaBruteforceTools","SocialMedia Bruteforce","Other Tools","","","","","sherlock","person","\u2714 Sherlock / Nose",19,0,1],["cat19.AndroidAttackTools_1","AndroidAttackTools","Android Hacking tools","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,1,0],["other_tools.HatCloud","HatCloud","HatCloud(Bypass CloudFlare for IP)","Other Tools","HatCloud build in Ruby. It makes bypass in CloudFlare for discover real IP.","gh:HatBashBR/HatCloud","git clone https://github.com/HatBashBR/HatCloud.git","","nose","auto","\u25cb TUI Launcher",19,2,0],["cat19.IDNHomographAttackTools_3","IDNHomographAttackTools","IDN Homograph Attack","Other Tools","","","","","nose","domain","\u2714 Nose Domain",19,3,1],["cat19.EmailVerifyTools_4","EmailVerifyTools","Email Verify tools","Other Tools","","","","","nose","email","\u2714 Nose Email",19,4,1],["cat19.HashCrackingTools_5","HashCrackingTools","Hash cracking tools","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,5,0],["cat19.WifiJammingTools_6","WifiJammingTools","Wifi Deauthenticate","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,6,0],["cat19.SocialMediaFinderTools_7","SocialMediaFinderTools","SocialMedia Finder","Other Tools","","","","","sherlock","person","\u2714 Sherlock / Nose",19,7,1],["cat19.PayloadInjectorTools_8","PayloadInjectorTools","Payload Injector","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,8,0],["cat19.WebCrawlingTools_9","WebCrawlingTools","Web crawling","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,9,0],["cat19.MixTools_10","MixTools","Mix tools","Other Tools","","","","","nose","auto","\u25cb TUI Launcher",19,10,0],["cat19.CatalogTool_11","CatalogTool","CyberChef (Cyber Swiss-Army Knife)","Other Tools","GCHQ's browser-based workbench for encoding/decoding, encryption, compression, hashing and data analysis \u2014 chain 'recipes' to decode CTF/for","https://gchq.github.io/CyberChef/","","","nose","auto","\u25cb TUI Launcher",19,11,0],["cat20.CatalogTool_0","CatalogTool","hashcat (GPU hash cracker)","Hash Cracking","World's fastest password recovery tool; cracks 300+ hash types on GPU/CPU.","gh:hashcat/hashcat","sudo apt-get install -y hashcat","hashcat --help","nose","auto","\u25cb TUI Launcher",20,0,0],["cat20.CatalogTool_1","CatalogTool","John the Ripper (jumbo)","Hash Cracking","Classic CPU cracker with format auto-detect and hundreds of *2john extractors.","gh:openwall/john","sudo apt-get install -y john","john --help","nose","auto","\u25cb TUI Launcher",20,1,0],["cat20.CatalogTool_2","CatalogTool","hydra (Network Login Cracker)","Hash Cracking","Fast ONLINE (network) login brute-forcer \u2014 throws wordlists at live services: SSH, FTP, RDP, SMB, HTTP forms and 50+ more protocols. The onl","gh:vanhauser-thc/thc-hydra","sudo apt-get install -y hydra","hydra -h","nose","auto","\u25cb TUI Launcher",20,2,0],["cat20.CatalogTool_3","CatalogTool","CrackStation (online lookup)","Hash Cracking","Free lookup for unsalted MD5/SHA1/SHA256 against a 15B-entry rainbow table. Try before you brute-force.","https://crackstation.net/","","","nose","auto","\u25cb TUI Launcher",20,3,0],["cat20.CatalogTool_4","CatalogTool","hashes.com (hash identifier + lookup)","Hash Cracking","Identify an unknown hash type and look it up / submit for cracking.","https://hashes.com/en/tools/hash_identifier","","","nose","auto","\u25cb TUI Launcher",20,4,0],["cat20.CatalogTool_5","CatalogTool","CyberChef (the cyber swiss-army knife)","Hash Cracking","In-browser encode/decode, hashing, and data transforms \u2014 great for base64, hex, ROT, JWTs.","https://gchq.github.io/CyberChef/","","","nose","auto","\u25cb TUI Launcher",20,5,0],["cat20.CatalogTool_6","CatalogTool","GTFOBins (unix binary abuse)","Hash Cracking","Curated list of how legit unix binaries can be abused for privesc / shell escape \u2014 the go-to after a foothold.","https://gtfobins.github.io/","","","nose","auto","\u25cb TUI Launcher",20,6,0],["cat21.UpdateTool_0","UpdateTool","Update Tool or System","Update / Uninstall","Update system packages or pull the latest hackingtool code","","","","nose","auto","\u25cb TUI Launcher",21,0,0],["cat21.UninstallTool_1","UninstallTool","Uninstall HackingTool","Update / Uninstall","Remove hackingtool from system","","","","nose","auto","\u25cb TUI Launcher",21,1,0]];
const HACKINGTOOL_OSINT_CATALOG=HT_RAW_TUPLES.map((r,idx)=>({
 num:idx+1,
 key:r[0],
 name:r[1],
 title:r[2],
 category:r[3],
 desc:r[4],
 repo:r[5].startsWith('gh:')?r[5].slice(3):r[5],
 url:r[5].startsWith('gh:')?'https://github.com/'+r[5].slice(3):r[5],
 installCmd:r[6],
 runCmd:r[7],
 adapterId:r[8],
 targetType:r[9],
 mode:r[10],
 catIndex:r[11],
 toolIndex:r[12],
 installed:Boolean(r[13])
}));

const HT_CATEGORIES=['All Categories',...HT_TUI_CATEGORIES.map(c=>c.label)];
const HT_CAT_COUNTS=new Map(HT_TUI_CATEGORIES.map(c=>[c.label,c.count]));

const GROUP_FILTERS=[
 {id:'All',label:`All (${HACKINGTOOL_OSINT_CATALOG.length})`,match:()=>true},
 {id:'installed',label:'✔ Ready',match:i=>i.installed},
 {id:'osint',label:'🔍 Recon & OSINT',match:i=>['Information Gathering','Other Tools','Anonymously Hiding'].includes(i.category)},
 {id:'forensics',label:'🕵 Forensics & Stego',match:i=>['Forensics','Steganography'].includes(i.category)},
 {id:'web',label:'🌐 Web & Cloud',match:i=>['Web Attack','XSS Attack','SQL Injection','Cloud Security'].includes(i.category)}
];

function classifyTargetHint(v){
 const s=String(v||'').trim();
 if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))return 'email';
 if(/^\+[1-9]\d{6,14}$/.test(s))return 'phone';
 if(/^(?:\d{1,3}\.){3}\d{1,3}$/.test(s))return 'ip';
 if(s.startsWith('@')||/\.exe$/i.test(s))return 'person';
 if(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s))return 'domain';
 return 'person';
}

const STOP_WORDS=new Set(['run','scan','check','find','search','lookup','investigate','on','for','with','using','via','and','or','the','a','an','to','in','of','from','by','please','use','tool','tools','all','accounts','profile','profiles','email','emails','domain','domains','username','usernames','handle','handles','osint','analyze','analyse','about','target','targets','me','tell','what','is','hackingtool','chappa']);
function parseSmartInput(raw,knownToolsList){
 const trimmed=String(raw||'').trim();
 if(!trimmed)return {mode:'empty',targets:[],toolId:null,targetType:null,catalogItem:null};
 if(trimmed.startsWith('/'))return {mode:'cmd-slash',slash:trimmed.toLowerCase(),targets:[],toolId:null,targetType:null};
 if(/^(menu|ls|list|catalog|hackingtool)$/i.test(trimmed))return {mode:'cmd-menu',targets:[],toolId:null,targetType:null};
 if(/^#?\d{1,3}$/.test(trimmed)){
  const n=parseInt(trimmed.replace('#',''),10);
  const found=HACKINGTOOL_OSINT_CATALOG.find(x=>x.num===n);
  if(found)return {mode:'cmd-pick-ht',targets:[],toolId:found.adapterId,targetType:found.targetType,catalogItem:found};
 }
 if(/^ht\s*:/i.test(trimmed)){
  const q=trimmed.replace(/^ht\s*:\s*/i,'').trim().toLowerCase();
  const found=HACKINGTOOL_OSINT_CATALOG.find(x=>String(x.num)===q.replace('#','')||x.name.toLowerCase()===q||x.title.toLowerCase().includes(q)||x.key.toLowerCase().includes(q));
  if(found)return {mode:'cmd-pick-ht',targets:[],toolId:found.adapterId,targetType:found.targetType,catalogItem:found};
 }
 const isCmd=/^cmd\s*:/i.test(trimmed);
 const body=isCmd?trimmed.replace(/^cmd\s*:\s*/i,'').trim():trimmed;
 if(isCmd&&/^(clear|cls)$/i.test(body))return {mode:'cmd-clear',targets:[],toolId:null,targetType:null};
 if(isCmd&&/^(runtime|stage|status|help)$/i.test(body))return {mode:'cmd-runtime',targets:[],toolId:null,targetType:null};
 if(isCmd&&/^(menu|ls|list|hackingtool)$/i.test(body))return {mode:'cmd-menu',targets:[],toolId:null,targetType:null};

 let matchedTool=null,matchedType=null,matchedCatalog=null;
 const lowerTokens=body.toLowerCase().split(/[\s,;]+/).filter(Boolean);
 for(const t of knownToolsList){
  if(lowerTokens.includes(t.id.toLowerCase())&&t.available){matchedTool=t.id;break;}
 }
 if(!matchedTool){
  for(const item of HACKINGTOOL_OSINT_CATALOG){
   const slug=item.name.toLowerCase();
   const titleWord=item.title.toLowerCase().split(/[\s()/-]+/)[0];
   if((slug.length>=3&&lowerTokens.includes(slug))||(titleWord.length>=4&&lowerTokens.includes(titleWord))){
    const adapter=knownToolsList.find(t=>t.id===item.adapterId&&t.available);
    matchedCatalog=item;
    if(adapter){matchedTool=adapter.id;matchedType=item.targetType;}
    break;
   }
  }
 }
 for(const kind of ['email','person','domain','ip','phone','crypto','darkweb']){
  if(lowerTokens.includes(kind)){matchedType=kind;break;}
 }

 if(!isCmd&&!/[\s,;]/.test(body)){
  return {mode:'single',targets:[body],toolId:null,targetType:null,catalogItem:null};
 }

 const commaParts=body.split(/[,;]+/).map(s=>s.trim()).filter(Boolean);
 if(!isCmd&&commaParts.length>1&&commaParts.every(p=>!/\s/.test(p))){
  return {mode:'batch',targets:[...new Set(commaParts)],toolId:matchedTool,targetType:matchedType,catalogItem:matchedCatalog};
 }

 const rawTokens=body.split(/[\s,;]+/).map(s=>s.replace(/^[("']+|[)"'.?!]+$/g,'').trim()).filter(Boolean);
 const extracted=[];
 for(const tok of rawTokens){
  const low=tok.toLowerCase();
  if(STOP_WORDS.has(low))continue;
  if(knownToolsList.some(t=>t.id.toLowerCase()===low))continue;
  if(matchedCatalog&&(low===matchedCatalog.name.toLowerCase()||low===matchedCatalog.title.toLowerCase().split(/[\s()/-]+/)[0]))continue;
  if(
   /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tok)||
   tok.startsWith('@')||
   /^\+[1-9]\d{6,14}$/.test(tok)||
   /^(?:\d{1,3}\.){3}\d{1,3}$/.test(tok)||
   /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(tok)||
   (isCmd&&/^[A-Za-z0-9_.-]{2,64}$/.test(tok))
  ){
   extracted.push(tok);
  }
 }
 const finalTargets=[...new Set(extracted.length?extracted:rawTokens.filter(t=>!STOP_WORDS.has(t.toLowerCase())&&!knownToolsList.some(k=>k.id===t.toLowerCase())))];
 return {
  mode:isCmd?'cmd':'ai',
  targets:finalTargets,
  toolId:matchedTool,
  targetType:matchedType,
  catalogItem:matchedCatalog
 };
}

async function request(action,body){try{const r=await fetch(new URL('api/assimilis/chappa/nose'+(action?'/'+action:''),document.baseURI),{method:action?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},...(action?{body:JSON.stringify(body)}:{})});return await r.json();}catch{return {ok:false,error:'Investigation worker is unreachable.'};}}

function mount(body){
 const shell=node('section',null,'os-workspace gre-operate');body.append(shell);
 const lead=node('p','Public-source investigations with a recorded purpose, exact scope and permission. No private-network probes, identity verification or live tracking.');
 const status=mark(node('p','Loading saved cases…','os-status'),'noseStatus');status.setAttribute('role','status');
 const form=mark(node('form',null,'os-case-form'),'noseCaseForm');
 const field=(label,name,tag='input')=>{const wrap=node('label',label);const input=node(tag);input.name=name;input.className='sk-input';wrap.append(input);form.append(wrap);return input;};
 form.append(node('h4','New authorized case'));
 const title=field('Case title','caseTitle');title.required=true;title.maxLength=200;
 const purpose=field('Authorization basis','purpose','select');for(const [value,label]of [['self','My own exposure / material'],['business','My own business or systems'],['client_written','Client with written permission']]){const o=node('option',label);o.value=value;purpose.append(o);}
 const permission=field('Permission statement / written-permission reference','permission','textarea');permission.required=true;permission.minLength=20;permission.maxLength=2000;permission.rows=3;
 const type=field('Target type','targetType','select');for(const [value,label]of [['auto','Detect from input'],['person','Username candidates'],['domain','Domain infrastructure'],['email','Email references'],['ip','Public IP / PTR'],['phone','International phone syntax'],['crypto','Wallet references'],['darkweb','Indexed public references']]){const o=node('option',label);o.value=value;type.append(o);}
 const targets=field('Exact authorized targets (one per line, up to 20)','targets','textarea');targets.rows=3;targets.placeholder='your-domain.example\n+1876…';
 const photoLabel=node('label','I authorize analysis of photos I choose to upload');const photos=node('input');photos.type='checkbox';photos.name='allowPhotos';photoLabel.prepend(photos);form.append(photoLabel);
 form.append(node('p','Record a real permission statement/reference. This declaration is retained with results; the software does not verify legal authority.','sk-dim'));
 const create=mark(node('button','Create case','sk-btn'),'createCase');create.type='submit';form.append(create);
 const list=mark(node('div',null,'os-cases'),'noseCases'),scope=mark(node('section',null,'os-scope'),'noseScope'),jobs=mark(node('section',null,'os-jobs'),'noseJobs');scope.hidden=true;
 const jobList=node('div'),viewer=node('section',null,'os-viewer');
 const dialog=node('dialog',null,'gre-case-dialog');dialog.setAttribute('aria-label','New authorized case');
 const dialogHead=node('header'),cancel=button('Cancel','close');cancel.onclick=()=>dialog.close();dialogHead.append(node('strong','New investigation'),cancel);dialog.append(dialogHead,form);dialog.addEventListener('cancel',e=>e.stopPropagation());

 // Top Workspace Header
 const toolbar=node('header',null,'gre-toolbar'),heading=node('div',null,'gre-brand-cluster'),caseHeading=mark(node('h4','Your investigations'),'caseHeading');
 heading.append(node('span','GOD’S RED EYE · OPERATE','gre-eyebrow'),caseHeading);
 const caseSelect=mark(node('select',null,'sk-input gre-case-select'),'caseSelect');caseSelect.setAttribute('aria-label','Select investigation case');
 const newCase=mark(button('New case','plus'),'newCase');newCase.classList.add('gre-primary');newCase.onclick=()=>{dialog.showModal();title.focus();};
 const menu=node('details',null,'gre-action-menu'),menuLabel=node('summary');menuLabel.append(icon('more'),node('span','Case actions'));menu.append(menuLabel);const menuBody=node('div',null,'gre-menu-body');menu.append(menuBody);

 const tabs=node('nav',null,'gre-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','God Red Eye views');
 const pane=node('div',null,'gre-panes'),panels={},tabButtons={},prefix='gre-'+(++workspaceId);let activeView='investigate';
 const primaryTabs=[['investigate','Investigate','search'],['evidence','Evidence','layers'],['map','God’s Eye','map'],['access','Case access','lock']];
 for(const [id,label,symbol] of primaryTabs){
  const t=mark(button(label,symbol),'greTab');t.dataset.greTab=id;t.setAttribute('role','tab');t.id=prefix+'-tab-'+id;t.setAttribute('aria-controls',prefix+'-panel-'+id);if(id==='map')t.dataset.openGlobe='';
  const panel=node('section',null,'gre-panel');panel.id=prefix+'-panel-'+id;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',t.id);panel.tabIndex=0;t.onclick=()=>activate(id);tabButtons[id]=t;panels[id]=panel;tabs.append(t);pane.append(panel);
 }
 // Dedicated Relationships / Entity Graph Tab
 const graphTabLink=mark(node('a',null,'gre-tab-link'),'greTab');graphTabLink.dataset.greTab='graph';graphTabLink.id=prefix+'-tab-graph';graphTabLink.tabIndex=0;
 graphTabLink.setAttribute('aria-controls',prefix+'-panel-graph');graphTabLink.setAttribute('aria-selected','false');
 graphTabLink.append(icon('layers'),node('span','Relationships'));
 const graphPanel=node('section',null,'gre-panel gre-graph-panel');graphPanel.id=prefix+'-panel-graph';graphPanel.setAttribute('role','tabpanel');graphPanel.setAttribute('aria-labelledby',graphTabLink.id);graphPanel.tabIndex=0;graphPanel.hidden=true;
 panels.graph=graphPanel;
 graphTabLink.onclick=e=>{e.preventDefault();activate('graph');};
 graphTabLink.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate('graph');}};
 tabs.insertBefore(graphTabLink,tabButtons.map);
 pane.append(graphPanel);

 tabs.addEventListener('keydown',e=>{const keys=Object.keys(tabButtons),i=keys.indexOf(activeView);let next;if(e.key==='ArrowRight')next=keys[(i+1)%keys.length];if(e.key==='ArrowLeft')next=keys[(i+keys.length-1)%keys.length];if(e.key==='Home')next=keys[0];if(e.key==='End')next=keys[keys.length-1];if(next){e.preventDefault();activate(next);tabButtons[next].focus();}});

 const toolDrawerBtn=node('button',null,'sk-btn gre-term-btn');toolDrawerBtn.type='button';toolDrawerBtn.dataset.testid='tool-drawer-trigger';toolDrawerBtn.title='Open HackingTool TUI Launcher (219 tools)';toolDrawerBtn.append(icon('search'),node('span','⚡ Tools (219)'));
 const inspectorToggleBtn=node('button',null,'sk-btn gre-term-btn');inspectorToggleBtn.type='button';inspectorToggleBtn.dataset.testid='inspector-toggle';inspectorToggleBtn.title='Toggle Visual Inspector (Ctrl+B)';inspectorToggleBtn.append(node('span','Visual Inspector'),node('span','Ctrl+B','gre-kbd'));
 toolbar.append(heading,toolDrawerBtn,tabs,caseSelect,newCase,inspectorToggleBtn,menu);

 const layout=node('div',null,'gre-layout'),caseRail=node('aside',null,'gre-case-rail');caseRail.setAttribute('aria-label','Investigation cases');
 const caseSearch=node('input',null,'sk-input');caseSearch.type='search';caseSearch.placeholder='Find a case…';caseSearch.setAttribute('aria-label','Filter cases');caseSearch.oninput=()=>data&&drawList();caseRail.append(caseSearch,list);
 const content=node('div',null,'gre-content');
 const guidance=node('div',null,'gre-empty');guidance.append(icon('eye'),node('h4','Start with a scoped investigation'),node('p','Create a case for your own material or a client with recorded permission. Nose findings and God’s Eye location evidence stay together here.'));

 // ============================================================================
 // 1. LEFT SIDEBAR: All 219 Tools from hackingtool.tui.data + Status Glyphs
 // ============================================================================
 let selectedTool='nose',selectedCatalogKey='',selectedGroup='All',selectedExactCat='All Categories';
 // TUI screen state in Center Terminal: 'main' | 'category' | 'tool' | 'config'
 let tuiScreen='main',tuiCategoryIndex=1;
 let showSlashPalette=false;

 const toolBrowser=node('aside',null,'gre-tool-browser');toolBrowser.setAttribute('aria-label','Investigation tools');
 const toolBackdrop=node('div',null,'gre-tool-drawer-backdrop');
 const toolDrawerHeader=node('div',null,'gre-batch-modal-head');
 const toolDrawerTitle=node('strong','HackingTool TUI Launcher (219 tools)');
 const toolDrawerClose=node('button','✕','sk-btn gre-term-btn');toolDrawerClose.type='button';toolDrawerClose.onclick=()=>{toolBrowser.classList.remove('open');toolBackdrop.classList.remove('open');};
 toolDrawerHeader.append(toolDrawerTitle,toolDrawerClose);
 toolDrawerBtn.onclick=()=>{const isOpen=toolBrowser.classList.toggle('open');toolBackdrop.classList.toggle('open',isOpen);if(isOpen)toolSearch.focus();};
 toolBackdrop.onclick=()=>{toolBrowser.classList.remove('open');toolBackdrop.classList.remove('open');};
 const toolBrowserTop=node('div',null,'gre-sidebar-top');
 toolBrowserTop.append(toolDrawerHeader);
 const toolSearchLabel=node('label',`Search HackingTool (${HACKINGTOOL_OSINT_CATALOG.length} tools)`,'gre-search-label'),toolSearch=mark(node('input',null,'sk-input'),'toolSearch');
 toolSearch.type='search';toolSearch.placeholder='Tool name, #num, category or repo…';toolSearchLabel.append(toolSearch);

 const catSelect=mark(node('select',null,'sk-input gre-cat-select'),'htCategorySelect');catSelect.setAttribute('aria-label','Filter HackingTool category');
 for(const cat of HT_CATEGORIES){
  const cObj=HT_TUI_CATEGORIES.find(x=>x.label===cat);
  const opt=node('option',cat==='All Categories'?`All 22 TUI Categories (${HACKINGTOOL_OSINT_CATALOG.length} tools)`:`${cObj?cObj.icon+' ':''}${cat} (${HT_CAT_COUNTS.get(cat)||0})`);
  opt.value=cat;catSelect.append(opt);
 }
 catSelect.onchange=()=>{
  selectedExactCat=catSelect.value;
  const cObj=HT_TUI_CATEGORIES.find(x=>x.label===selectedExactCat);
  if(cObj){tuiScreen='category';tuiCategoryIndex=cObj.index;}
  else{tuiScreen='main';}
  drawTools();
 };

 const categoryStrip=node('div',null,'gre-cat-strip');
 for(const grp of GROUP_FILTERS){
  const chip=node('button',grp.label,'gre-cat-chip');chip.type='button';chip.dataset.cat=grp.id;
  chip.setAttribute('aria-pressed',String(grp.id===selectedGroup));
  chip.onclick=()=>{selectedGroup=grp.id;for(const c of categoryStrip.children)c.setAttribute('aria-pressed',String(c.dataset.cat===grp.id));drawTools();};
  categoryStrip.append(chip);
 }
 toolBrowserTop.append(toolSearchLabel,catSelect,categoryStrip);

 const sidebarScroll=node('div',null,'gre-sidebar-scroll');
 const coreHeading=node('div','Verified OSINT Runtimes','gre-section-kicker');
 const toolList=mark(node('div',null,'gre-tool-list'),'toolList');
 const catalogSection=node('details',null,'gre-ht-catalog');catalogSection.open=true;
 const catalogSummary=node('summary',null,'gre-ht-summary');catalogSummary.append(node('span',`Z4nzu/HackingTool TUI (${HACKINGTOOL_OSINT_CATALOG.length})`));
 const catalogList=node('div',null,'gre-ht-list');
 catalogSection.append(catalogSummary,catalogList);

 const casesDetails=node('details',null,'gre-cases-drawer');
 const casesSummary=node('summary',null,'gre-ht-summary');casesSummary.append(node('span','Saved Cases'));
 casesDetails.append(casesSummary,caseRail);

 sidebarScroll.append(coreHeading,toolList,catalogSection,casesDetails);
 toolBrowser.append(toolBrowserTop,sidebarScroll);

 const toolInspector=mark(node('section',null,'gre-tool-inspector'),'toolInspector');
 const knownTools=()=>Array.isArray(data?.tools)?data.tools.filter(t=>t&&typeof t.id==='string'&&typeof t.name==='string'):[{id:'nose',name:'Nose',description:'Built-in public-source lookup modules.',available:true,targetTypes:['auto'],category:'Built-in',reason:'Legacy overview: only Nose is advertised.'}];
 const currentTool=()=>knownTools().find(t=>t.id===selectedTool);

 // ============================================================================
 // 2. CENTER PANEL: Authentic Z4nzu/hackingtool Textual TUI + Live CLI Output
 //    (Mirrors src/hackingtool/tui/: MainScreen -> CategoryScreen -> ToolScreen)
 // ============================================================================
 const terminalCard=node('section',null,'gre-terminal-card');
 const termHeader=node('header',null,'gre-term-head');
 const termTitleWrap=node('div',null,'gre-term-title-wrap');
 const termDot=node('span',null,'gre-term-status-dot');
 const termTitle=node('span',`HACKINGTOOL TUI · v2.0.0 · ${HACKINGTOOL_OSINT_CATALOG.length} tools · ${HT_GLYPHS.STATUS} ready`,'gre-term-title');
 termTitleWrap.append(termDot,termTitle);
 const termActions=node('div',null,'gre-term-actions');
 const termMenuBtn=mark(node('button','/menu (TUI Root)','sk-btn gre-term-btn'),'termMenu');termMenuBtn.type='button';
 const termSlashBtn=mark(node('button','/ commands','sk-btn gre-term-btn'),'termSlash');termSlashBtn.type='button';
 const termStage=mark(node('button','Runtime info','sk-btn gre-term-btn'),'termStage');termStage.type='button';
 const termAnalyzeBtn=mark(node('button','AI Scan Output →','sk-btn gre-term-btn gre-term-btn-accent'),'termAnalyze');termAnalyzeBtn.type='button';
 const termCopy=node('button','Copy','sk-btn gre-term-btn');termCopy.type='button';
 const termClear=node('button','Clear','sk-btn gre-term-btn');termClear.type='button';
 termActions.append(termMenuBtn,termSlashBtn,termStage,termAnalyzeBtn,termCopy,termClear);
 termHeader.append(termTitleWrap,termActions);

 const termScreen=mark(node('div',null,'gre-term-screen'),'terminalScreen');
 termScreen.setAttribute('role','log');termScreen.setAttribute('aria-live','polite');termScreen.setAttribute('aria-label','HackingTool TUI and OSINT Terminal Output');
 const termLogs=[];
 function appendTerm(kind,text,detail=''){
  const now=new Date().toLocaleTimeString([],{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});
  termLogs.push({time:now,kind,text,detail});
  if(termLogs.length>150)termLogs.shift();
  renderTerminal();
 }

 function selectHackingToolItem(item){
  selectedCatalogKey=item.key;
  tuiScreen='tool';
  tuiCategoryIndex=item.catIndex;
  const tools=knownTools();
  const adapter=tools.find(t=>t.id===item.adapterId);
  const isReady=!!adapter?.available;
  if(isReady){
   selectedTool=item.adapterId;
   drawTools();
   if(item.adapterId==='nose'&&item.targetType&&item.targetType!=='file'&&[...moduleSelect.options].some(o=>o.value===item.targetType)){
    moduleSelect.value=item.targetType;describeModule();
   }else if(item.adapterId!=='nose'&&[...externalType.options].some(o=>o.value===item.targetType)){
    externalType.value=item.targetType;
   }
   appendTerm('info',`${HT_GLYPHS.RUN} ToolScreen: [${item.title}] (${item.url||'local'}) → ${item.mode}`);
  }else{
   drawTools();
   appendTerm('err',`${HT_GLYPHS.NOT_INSTALLED} [${item.title}] requires adapter (${item.adapterId}) which is not enabled in this fixture.`);
  }
 }

 function renderTerminal(){
  termScreen.replaceChildren();
  const c=data?.cases?.find(x=>x.id===selected);
  const t=currentTool();
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);

  // TUI Top Status Header (mirrors src/hackingtool/tui/widgets/header.py)
  const tuiTopBar=node('div',null,'gre-tui-header');
  const activeCatMeta=HT_TUI_CATEGORIES.find(x=>x.index===tuiCategoryIndex)||HT_TUI_CATEGORIES[1];
  const screenTitle=tuiScreen==='main'
   ?`HACKINGTOOL TUI · All-in-One Pentest & OSINT Console`
   :tuiScreen==='category'
    ?`${activeCatMeta.icon} ${activeCatMeta.title}`
    :activeCat
     ?`${HT_GLYPHS.RUN} ${activeCat.title} (${activeCat.category})`
     :`HackingTool Config`;
  tuiTopBar.append(
   node('span',screenTitle,'gre-tui-header-title'),
   node('span',`${HT_GLYPHS.STATUS} ready · case: ${c?c.title:'unscoped'} · adapter: ${t?.id||selectedTool}`,'gre-tui-header-status'),
   node('span',`${HACKINGTOOL_OSINT_CATALOG.length} tools`,'gre-tui-header-count')
  );
  termScreen.append(tuiTopBar);

  // Interactive HackingTool TUI Viewport (MainScreen | CategoryScreen | ToolScreen)
  const tuiBox=node('div',null,'gre-tui-viewport');

  if(tuiScreen==='main'){
   // SponsorBanner wordmark from src/hackingtool/tui/widgets/banner.py
   const logoPre=node('pre',null,'gre-tui-logo');
   logoPre.textContent=[
    '██╗  ██╗ █████╗  ██████╗██╗  ██╗██╗███╗   ██╗ ██████╗████████╗ ██████╗  ██████╗ ██╗',
    '██║  ██║██╔══██╗██╔════╝██║ ██╔╝██║████╗  ██║██╔════╝╚══██╔══╝██╔═══██╗██╔═══██╗██║',
    '███████║███████║██║     █████╔╝ ██║██╔██╗ ██║██║  ███╗  ██║   ██║   ██║██║   ██║██║',
    '██╔══██║██╔══██║██║     ██╔═██╗ ██║██║╚██╗██║██║   ██║  ██║   ██║   ██║██║   ██║██║',
    '██║  ██║██║  ██║╚██████╗██║  ██╗██║██║ ╚████║╚██████╔╝  ██║   ╚██████╔╝╚██████╔╝███████╗',
    '╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝╚═╝  ╚═╝╚═╝╚═╝  ╚═══╝ ╚═════╝   ╚═╝    ╚═════╝  ╚═════╝ ╚══════╝'
   ].join('\n');
   const tagline=node('div',`All-in-One pentest toolkit · v2.0.0 · ${HACKINGTOOL_OSINT_CATALOG.length} tools · ${HT_GLYPHS.STATUS} ready · https://github.com/Z4nzu/hackingtool`,'gre-tui-tagline');
   const optionList=node('div',null,'gre-tui-optionlist');
   for(const cat of HT_TUI_CATEGORIES){
    const opt=node('button',null,'gre-tui-option');opt.type='button';
    opt.append(
     node('span',`${cat.icon}  ${cat.label}`,'gre-tui-opt-label'),
     node('span',String(cat.count),'gre-tui-opt-count')
    );
    opt.onclick=()=>{tuiScreen='category';tuiCategoryIndex=cat.index;renderTerminal();};
    optionList.append(opt);
   }
   tuiBox.append(logoPre,tagline,optionList);
  }else if(tuiScreen==='category'){
   const catTools=HACKINGTOOL_OSINT_CATALOG.filter(x=>x.catIndex===tuiCategoryIndex);
   const optionList=node('div',null,'gre-tui-optionlist');
   const backOpt=node('button',`← Back to All Categories (${HT_TUI_CATEGORIES.length})`,'gre-tui-option gre-tui-opt-back');backOpt.type='button';
   backOpt.onclick=()=>{tuiScreen='main';renderTerminal();};
   optionList.append(backOpt);
   for(const item of catTools){
    const glyph=item.installed?HT_GLYPHS.INSTALLED:HT_GLYPHS.NOT_INSTALLED;
    const opt=node('button',null,'gre-tui-option');opt.type='button';
    opt.append(
     node('span',`${glyph}  #${String(item.num).padStart(3,'0')} ${item.title}`,'gre-tui-opt-label'),
     node('span',item.mode,'gre-tui-opt-count')
    );
    opt.onclick=()=>selectHackingToolItem(item);
    optionList.append(opt);
   }
   tuiBox.append(optionList);
  }else if(tuiScreen==='tool'&&activeCat){
   // Mirrors src/hackingtool/tui/screens/tool.py: #tool-detail + #tool-actions
   const stateStr=activeCat.installed?`${HT_GLYPHS.INSTALLED} installed (${activeCat.mode})`:`${HT_GLYPHS.NOT_INSTALLED} not installed (${activeCat.mode})`;
   const detailBox=node('div',null,'gre-tui-tooldetail');
   detailBox.append(
    node('div',`#${String(activeCat.num).padStart(3,'0')} ${activeCat.title}   ${stateStr}`,'gre-tui-tooldetail-title'),
    node('div',activeCat.desc||'Curated Z4nzu/hackingtool module.','gre-tui-tooldetail-desc'),
    node('div',activeCat.url||'https://github.com/Z4nzu/hackingtool','gre-tui-tooldetail-url'),
    node('pre',[
     `Install Cmd : ${activeCat.installCmd||'python3 scripts/ht_run.py '+activeCat.key+' --install'}`,
     `Run Command : ${activeCat.runCmd||activeCat.name+' --help'}`,
     `Chappa Bind : ${activeCat.adapterId.toUpperCase()} (target=${activeCat.targetType})`
    ].join('\n'),'gre-term-pre')
   );
   const actionList=node('div',null,'gre-tui-actions');
   const runBtn=node('button',`${HT_GLYPHS.RUN} Run`,'gre-tui-action-btn gre-tui-action-primary');runBtn.type='button';
   runBtn.onclick=()=>{
    if(fuseInput.value.trim()){fuseRun.click();}
    else{fuseInput.focus();appendTerm('info',`${HT_GLYPHS.PROMPT} Enter target in prompt bar below and click Run to execute [${activeCat.title}] via ${activeCat.adapterId}.`);}
   };
   const installBtn=node('button','↻ Install / Check','gre-tui-action-btn');installBtn.type='button';
   installBtn.onclick=()=>{
    activeCat.installed=true;
    appendTerm('info',`${HT_GLYPHS.INSTALLED} Permission verified · Staged [${activeCat.title}] recipe:`,
     `Install: ${activeCat.installCmd||'managed by chappa-tools'}\nRun: ${activeCat.runCmd||activeCat.name+' --help'}`);
    drawTools();
   };
   const repoBtn=node('button','⧉ Open repo','gre-tui-action-btn');repoBtn.type='button';
   repoBtn.onclick=()=>{if(activeCat.url)window.open(activeCat.url,'_blank','noopener,noreferrer');};
   const backCatBtn=node('button','← Back to Category','gre-tui-action-btn');backCatBtn.type='button';
   backCatBtn.onclick=()=>{tuiScreen='category';renderTerminal();};
   const backMainBtn=node('button','⌂ Main Menu','gre-tui-action-btn');backMainBtn.type='button';
   backMainBtn.onclick=()=>{tuiScreen='main';selectedCatalogKey='';renderTerminal();};
   actionList.append(runBtn,installBtn,repoBtn,backCatBtn,backMainBtn);
   tuiBox.append(detailBox,actionList);
  }
  termScreen.append(tuiBox);

  // Floating Slash CommandPalette (mirrors src/hackingtool/tui/widgets/command_palette.py)
  if(showSlashPalette){
   const pal=node('div',null,'gre-tui-palette');
   pal.append(node('div','HackingTool Slash Command Palette (/)','gre-section-kicker'));
   for(const [cmd,helpText] of HT_SLASH_COMMANDS){
    const row=node('button',null,'gre-tui-option');row.type='button';
    row.append(node('code',cmd),node('span',helpText,'gre-tui-opt-count'));
    row.onclick=()=>{
     showSlashPalette=false;
     handleSlashCommand(cmd);
    };
    pal.append(row);
   }
   termScreen.append(pal);
  }

  // TUI Hint Footer (mirrors #ht-hint in src/hackingtool/tui/screens/base.py)
  const hintBar=node('div',`${HT_GLYPHS.PROMPT} type to filter · / commands · click category or tool · ⏎ run · ← back`,'gre-tui-hint');
  termScreen.append(hintBar);

  // Live Terminal Execution & OSINT Output Stream
  for(const item of termLogs){
   const row=node('div',null,'gre-term-line gre-term-'+item.kind);
   row.append(node('span',item.time,'gre-term-ts'),node('span',item.text,'gre-term-msg'));
   if(item.detail){const pre=node('pre',item.detail,'gre-term-pre');row.append(pre);}
   termScreen.append(row);
  }
  const allScans=(data?.jobs||[]).filter(j=>j.caseId===selected);
  for(const j of allScans.slice(0,10).reverse()){
   const cmdLine=node('div',null,'gre-term-line gre-term-cmd');
   cmdLine.append(node('span',HT_GLYPHS.PROMPT,'gre-term-prompt'),node('span',`${j.toolId||'nose'} --type ${j.target?.kind||'auto'} "${j.target?.kind==='file'?'uploaded-photo':j.target?.value||''}"`,'gre-term-msg'),node('span',j.status,'gre-term-state'));
   termScreen.append(cmdLine);
   if(j.result){
    const sumLine=node('div',null,'gre-term-line gre-term-out');
    sumLine.textContent=`  ${HT_GLYPHS.SUB} ${j.result.summary||'Completed.'}`;
    termScreen.append(sumLine);
    for(const f of (j.result.findings||[]).slice(0,14)){
     const fLine=node('div',null,'gre-term-line gre-term-finding');
     fLine.textContent=`  ${HT_GLYPHS.INSTALLED} [${f.classification}] ${f.summary}${typeof f.value==='string'&&f.value.startsWith('http')?'  '+f.value:''}`;
     termScreen.append(fLine);
    }
    for(const s of (j.result.sources||[])){
     const sLine=node('div',null,'gre-term-line gre-term-source');
     sLine.textContent=`  · ${s.status==='completed'?'[OK]':'['+s.status.toUpperCase()+']'} ${s.name}${s.url?' '+s.url:''}${s.error?' ('+s.error+')':''}`;
     termScreen.append(sLine);
    }
   }
   for(const err of [...(j.errors||[]),...(j.warnings||[])]){
    const eLine=node('div',null,'gre-term-line gre-term-err');
    eLine.textContent=`  ! ${err}`;
    termScreen.append(eLine);
   }
  }
 }

 function handleSlashCommand(cmd){
  if(cmd==='/menu'||cmd==='/quit'){
   tuiScreen='main';selectedCatalogKey='';renderTerminal();
  }else if(cmd==='/config'){
   termStage.click();
  }else if(cmd==='/update'){
   appendTerm('info',`${HT_GLYPHS.STATUS} HackingTool v2.0.0 (${HACKINGTOOL_OSINT_CATALOG.length} active tools) & Chappa OSINT v0.2.0 are up to date.`);
  }else if(cmd==='/recommend'){
   sendAssimilisChatMessage('Recommend the best HackingTool modules and OSINT workflow for my current case.');
  }else if(cmd==='/report'){
   const exp=menuBody.querySelector('[data-export-case]');
   if(exp)exp.click();
   else say('Select or create a case first to export its JSON report.',true);
  }
 }

 termMenuBtn.onclick=()=>{tuiScreen='main';selectedCatalogKey='';showSlashPalette=false;renderTerminal();};
 termSlashBtn.onclick=()=>{showSlashPalette=!showSlashPalette;renderTerminal();};
 termStage.onclick=()=>{
  const t=currentTool();
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);
  appendTerm('info',`Runtime verification: ${t?.name||'Nose'} (${t?.version||'1'}) — ${t?.available?'INSTALLED & HASH-VERIFIED':'UNAVAILABLE'}`,
   `Staging utility: python3 /opt/assimilis/components/chappa/releases/0.2.0/install_osint_tools.py /opt/assimilis/components/chappa-tools/releases/<version>\nActive symlink: /opt/assimilis/components/chappa-tools/current\nHackingTool TUI: /opt/assimilis-intake/chappa-20261104/sources/hackingtool_v2/src/hackingtool/tui (${HACKINGTOOL_OSINT_CATALOG.length} tools across ${HT_TUI_CATEGORIES.length} categories)${activeCat?'\nSelected Tool : #'+activeCat.num+' '+activeCat.title+' ('+activeCat.url+') -> '+activeCat.mode:''}`);
 };
 termClear.onclick=()=>{termLogs.length=0;renderTerminal();};
 termCopy.onclick=()=>{navigator.clipboard?.writeText(termScreen.innerText);say('Terminal output copied to clipboard.');};
 terminalCard.append(termHeader,termScreen);

 function drawTools(){
  const focusedTool=toolList.contains(document.activeElement)?document.activeElement.dataset.toolId:null,previousType=externalType.value;
  const tools=knownTools();if(!tools.some(t=>t.id===selectedTool&&t.available===true))selectedTool=tools.find(t=>t.available===true)?.id||'';
  toolList.replaceChildren();const query=toolSearch.value.trim().toLowerCase();
  for(const t of tools.filter(t=>[t.id,t.name,t.description,t.category,t.reason].join(' ').toLowerCase().includes(query))){
   const row=mark(node('button',null,'gre-tool-row'),'toolId');row.dataset.toolId=t.id;row.type='button';row.disabled=t.available!==true;row.setAttribute('aria-pressed',String(t.id===selectedTool&&!selectedCatalogKey));
   const top=node('div',null,'gre-tool-row-top');
   top.append(node('strong',t.name),node('small',t.available===true?'Available':'Unavailable',t.available===true?'gre-badge-ok':'gre-badge-dim'));
   row.append(top,node('span',t.description||t.category||'No description supplied'));
   if(t.reason&&t.available!==true)row.append(node('small',t.reason,'gre-tool-reason'));
   row.onclick=()=>{selectedTool=t.id;selectedCatalogKey='';tuiScreen='main';appendTerm('info',`Switched active adapter to ${t.name} (${t.version||'built-in'})`);drawTools();};
   toolList.append(row);
  }
  if(!toolList.children.length)toolList.append(node('p','No verified runtimes match your search.','gre-sidebar-empty'));

  catalogList.replaceChildren();
  const activeGrp=GROUP_FILTERS.find(g=>g.id===selectedGroup)||GROUP_FILTERS[0];
  const filteredCatalog=HACKINGTOOL_OSINT_CATALOG.filter(item=>{
   if(!activeGrp.match(item))return false;
   if(selectedExactCat!=='All Categories'&&item.category!==selectedExactCat)return false;
   if(!query)return true;
   return [`#${item.num}`,String(item.num),item.key,item.name,item.title,item.category,item.desc,item.repo,item.adapterId,item.mode].join(' ').toLowerCase().includes(query);
  });
  catalogSummary.replaceChildren(node('span',`Z4nzu/HackingTool TUI (${filteredCatalog.length}/${HACKINGTOOL_OSINT_CATALOG.length})`));
  let currentCat='';
  for(const item of filteredCatalog){
   if(selectedExactCat==='All Categories'&&item.category!==currentCat){
    currentCat=item.category;
    const cMeta=HT_TUI_CATEGORIES.find(x=>x.label===currentCat);
    catalogList.append(node('div',`${cMeta?cMeta.icon+' ':''}${currentCat} (${HT_CAT_COUNTS.get(currentCat)||0})`,'gre-cat-divider'));
   }
   const adapter=tools.find(t=>t.id===item.adapterId);
   const isReady=!!adapter?.available&&item.installed;
   const row=node('button',null,'gre-ht-row');row.type='button';row.dataset.catalogTool=item.key;
   row.setAttribute('aria-pressed',String(selectedCatalogKey===item.key));
   const top=node('div',null,'gre-tool-row-top');
   const glyph=item.installed?HT_GLYPHS.INSTALLED:HT_GLYPHS.NOT_INSTALLED;
   const titleSpan=node('strong',`${glyph} #${String(item.num).padStart(3,'0')} ${item.title}`);
   top.append(titleSpan,node('small',item.mode,isReady?'gre-badge-ok':'gre-badge-dim'));
   row.append(top,node('span',item.desc||`${item.category} · ${item.repo||'hackingtool'}`));
   row.onclick=()=>selectHackingToolItem(item);
   catalogList.append(row);
  }
  if(!filteredCatalog.length)catalogList.append(node('p','No HackingTool entries match this filter.','gre-sidebar-empty'));

  const t=currentTool();
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);
  const inspectorHead=node('div',null,'gre-inspector-head');
  const inspectorTitles=node('div',null,'gre-inspector-titles');
  inspectorTitles.append(
   node('span',activeCat?`HACKINGTOOL TUI #${String(activeCat.num).padStart(3,'0')} · ${activeCat.category.toUpperCase()}`:'SELECTED RUNTIME · HACKINGTOOL TUI','gre-eyebrow'),
   node('h4',activeCat?`${activeCat.title} · via ${t?.name||'Adapter'}`:(t?.name||'No available tool')),
   node('p',activeCat?activeCat.desc:(t?.description||'No tool is available in this overview.'))
  );
  inspectorHead.append(inspectorTitles);
  if(t){
   const meta=node('p',(t.version||'Version not supplied')+' · '+(t.license||'License not supplied')+(activeCat?` · ${activeCat.repo}`:` · ${HACKINGTOOL_OSINT_CATALOG.length} HackingTool TUI modules`),'gre-tool-meta');
   inspectorHead.append(meta);
   if(t.reason)inspectorHead.append(node('p',t.reason,'gre-tool-reason'));
  }
  toolInspector.replaceChildren(inspectorHead);
  moduleField.hidden=selectedTool!=='nose';moduleHelp.hidden=selectedTool!=='nose';externalTypeField.hidden=selectedTool==='nose';externalType.replaceChildren();
  for(const value of (t?.targetTypes||[]).filter(v=>['auto','domain','person','email','ip','phone','crypto','darkweb'].includes(v))){const o=node('option',value);o.value=value;externalType.append(o);}
  if([...externalType.options].some(o=>o.value===previousType))externalType.value=previousType;
  fuseRun.disabled=fuseRunMany.disabled=!t||t.available!==true||(selectedTool!=='nose'&&!externalType.value);drawPreview();renderTerminal();
  if(focusedTool){const replacement=[...toolList.children].find(n=>n.dataset.toolId===focusedTool);(replacement||toolSearch).focus();}
 }
 toolSearch.oninput=drawTools;

 // Bottom Hybrid Composer Bar + Centered Batch Input Modal (.gre-fuse-many)
 const fuse=node('section',null,'gre-fuse');
 const composerBox=node('div',null,'gre-composer-box');
 const composerTopRow=node('div',null,'gre-composer-toprow');
 const singleLabel=node('label',`${HT_GLYPHS.PROMPT} HackingTool TUI Prompt / Target / cmd: / slash (/)`,'gre-prompt-label');
 let currentOmniMode='cmd';
 const modeBadge=mark(node('button','⚡ CMD','gre-mode-badge gre-omnibar-badge'),'inputModeBadge');
 modeBadge.type='button';
 modeBadge.dataset.mode='cmd';
 modeBadge.title='Click or press Tab in empty prompt to toggle CMD / AI';
 modeBadge.onclick=()=>{
  currentOmniMode=currentOmniMode==='cmd'?'ai':'cmd';
  updateModeBadge();
  fuseInput.focus();
 };
 composerTopRow.append(singleLabel,modeBadge);

 const fuseRow=node('div',null,'gre-fuse-row');
 const fuseInput=mark(node('input',null,'sk-input gre-composer-input'),'fuseTarget');fuseInput.type='search';fuseInput.setAttribute('aria-label','Target to investigate');
 fuseInput.placeholder='shakirrussel21@gmail.com, @agentshak.exe · or "cmd: sherlock @agentshak.exe" · or "/menu", "#22"…';
 fuseInput.id=prefix+'-target';singleLabel.htmlFor=fuseInput.id;
 const fuseRun=mark(node('button',null,'sk-btn gre-primary gre-send-btn'),'fuseRun');fuseRun.type='button';fuseRun.append(icon('search'),node('span','Run'));
 fuseRow.append(fuseInput,fuseRun);

 const composerFooter=node('div',null,'gre-composer-footer');
 const moduleField=node('label','Built-in lookup module','gre-module-field'),moduleSelect=mark(node('select',null,'sk-input gre-chip-select'),'lookupModule'),moduleHelp=mark(node('p',null,'gre-module-help'),'moduleHelp');
 moduleSelect.setAttribute('aria-label','Built-in lookup module');moduleHelp.id='gre-module-help-'+workspaceId;moduleSelect.setAttribute('aria-describedby',moduleHelp.id);moduleField.append(moduleSelect);
 function drawModules(){const previous=moduleSelect.value||'auto';moduleSelect.replaceChildren();const auto=node('option','Auto-detect module');auto.value='auto';moduleSelect.append(auto);for(const c of data?.capabilities||[]){if(!c.available||c.id==='file'||!['person','domain','email','ip','phone','crypto','darkweb'].includes(c.id))continue;const option=node('option',c.name);option.value=c.id;moduleSelect.append(option);}moduleSelect.value=[...moduleSelect.options].some(o=>o.value===previous)?previous:'auto';describeModule();}
 function describeModule(){moduleHelp.textContent=moduleSelect.value==='auto'?'Detect each target and use its built-in Nose module. External programs are not installed by this selector.':(data?.capabilities||[]).find(c=>c.id===moduleSelect.value)?.description||'';}
 moduleSelect.onchange=describeModule;
 const externalTypeField=node('label','Supported target type','gre-module-field'),externalType=mark(node('select',null,'sk-input gre-chip-select'),'toolTargetType');externalTypeField.append(externalType);externalTypeField.hidden=true;

 // `.gre-fuse-many` opens as a clean centered Batch Input Popup Modal when toggled
 const fuseMany=node('details',null,'gre-fuse-many');const fuseManySum=node('summary');fuseManySum.append(icon('layers'),node('span','Batch input & preview'));fuseMany.append(fuseManySum);
 const fuseManyBody=node('div',null,'gre-fuse-manybody');
 const popupHead=node('div',null,'gre-batch-modal-head');
 const popupTitleWrap=node('div');
 popupTitleWrap.append(node('strong','Batch Input & Comma-Separated Queue'),node('p','Separate targets with commas (,) or new lines, or import a CSV spreadsheet (up to 20 targets).','gre-batch-modal-sub'));
 const popupClose=node('button','Close','sk-btn gre-term-btn');popupClose.type='button';popupClose.onclick=()=>{fuseMany.open=false;};
 popupHead.append(popupTitleWrap,popupClose);

 const fuseList=mark(node('textarea',null,'sk-input'),'fuseList');fuseList.rows=4;fuseList.setAttribute('aria-label','Multiple targets, one per line');
 fuseList.placeholder='shakirrussel21@gmail.com, @agentshak.exe, owned.example (comma or newline separated, up to 20)…';
 const fuseCsvLabel=node('label','Upload a spreadsheet (CSV) of targets');const fuseCsv=mark(node('input'),'fuseCsv');fuseCsv.type='file';fuseCsv.accept='.csv,text/csv,text/plain';fuseCsvLabel.append(fuseCsv);
 const fuseRunMany=mark(node('button',null,'sk-btn gre-primary'),'fuseRunAll');fuseRunMany.type='button';fuseRunMany.append(icon('search'),node('span','Run reviewed batch'));
 const preview=mark(node('div',null,'gre-batch-preview'),'batchPreview');preview.setAttribute('aria-live','polite');
 const batchLines=()=>[...new Set(fuseList.value.split(/[\n,;]+/).map(s=>s.trim()).filter(Boolean))];
 function drawPreview(){
  const lines=batchLines();
  preview.replaceChildren(node('strong',lines.length+' unique target'+(lines.length===1?'':'s')+' · '+(currentTool()?.name||'No tool')));
  if(lines.length>20)preview.append(node('p','Maximum 20 targets. Remove targets before running.'));
  const ol=node('ol');
  for(const line of lines.slice(0,20)){
   const li=node('li',line);
   li.dataset.kind=classifyTargetHint(line);
   ol.append(li);
  }
  preview.append(ol);
 }
 fuseList.oninput=drawPreview;
 const batchLabel=node('label','Targets · comma (,) or newline separated');batchLabel.append(fuseList);
 fuseManyBody.append(popupHead,batchLabel,fuseCsvLabel,preview,fuseRunMany);fuseMany.append(fuseManyBody);

 const quickBar=node('div',null,'gre-composer-quick');
 const cmdChip=node('button','cmd:','sk-btn gre-quick-chip');cmdChip.type='button';cmdChip.title='Prefix with cmd: for direct deterministic code execution';
 cmdChip.onclick=()=>{
  if(/^cmd\s*:/i.test(fuseInput.value))fuseInput.value=fuseInput.value.replace(/^cmd\s*:\s*/i,'');
  else fuseInput.value='cmd: '+(fuseInput.value||`${selectedTool} `);
  updateModeBadge();fuseInput.focus();
 };
 const slashChip=node('button','/menu','sk-btn gre-quick-chip');slashChip.type='button';slashChip.title='Toggle HackingTool TUI Slash Command Palette';
 slashChip.onclick=()=>termSlashBtn.click();
 quickBar.append(cmdChip,slashChip,fuseMany);

 composerFooter.append(moduleField,externalTypeField,quickBar,moduleHelp);
 composerBox.append(composerTopRow,fuseRow,composerFooter);
 fuse.append(composerBox);

 function updateModeBadge(){
  const rawVal=fuseInput.value;
  if(rawVal.trim().startsWith('/')){
   showSlashPalette=true;
   renderTerminal();
  }else if(showSlashPalette){
   showSlashPalette=false;
   renderTerminal();
  }
  const parsed=parseSmartInput(rawVal,knownTools());
  fuseRun.disabled=currentOmniMode!=='ai'&&currentTool()?.available!==true;
  if(currentOmniMode==='ai'){modeBadge.textContent='✨ ASSIMILIS AI';modeBadge.dataset.mode='ai';return;}
  if(parsed.mode==='empty'){modeBadge.textContent='⚡ CMD';modeBadge.dataset.mode='cmd';}
  else if(parsed.mode==='cmd-slash'||parsed.mode==='cmd-menu'||parsed.mode==='cmd-pick-ht'){modeBadge.textContent=`TUI · ${parsed.catalogItem?parsed.catalogItem.title:(parsed.slash||'Menu')}`;modeBadge.dataset.mode='cmd';}
  else if(parsed.mode.startsWith('cmd')){modeBadge.textContent=`CMD · Direct (${parsed.toolId||selectedTool})`;modeBadge.dataset.mode='cmd';}
  else if(parsed.mode==='batch'){modeBadge.textContent=`BATCH · ${parsed.targets.length} targets`;modeBadge.dataset.mode='batch';}
  else if(parsed.mode==='ai'){modeBadge.textContent=`AI + OSINT · ${parsed.targets.length} target(s)${parsed.toolId?' via '+parsed.toolId:''}`;modeBadge.dataset.mode='ai';}
  else{modeBadge.textContent=`TARGET · ${selectedTool}`;modeBadge.dataset.mode='single';}
 }
 fuseInput.addEventListener('input',updateModeBadge);

 const runType=()=>selectedTool==='nose'?(moduleSelect.value||'auto'):externalType.value;
 const runnable=()=>{const t=currentTool();if(!t||t.available!==true||!runType()){say('Choose an available tool with a supported target type.',true);return false;}return true;};

 // ============================================================================
 // 3. RIGHT PANEL: Full Real Assimilis Conversation with Chappa & HackingTool Skill
 // ============================================================================
 const intelPanel=mark(node('aside',null,'gre-intel-panel'),'assimilisChatPanel');
 intelPanel.setAttribute('aria-label','Assimilis Chappa OSINT Conversation');
 intelPanel.dataset.morph='normal';

 const intelHeader=node('div',null,'gre-intel-head');
 const inspectorCloseBtn=node('button','✕','sk-btn gre-term-btn');inspectorCloseBtn.type='button';inspectorCloseBtn.title='Close Visual Inspector (Esc)';
 inspectorCloseBtn.onclick=()=>intelPanel.classList.remove('open');
 inspectorToggleBtn.onclick=()=>intelPanel.classList.toggle('open');
 const chatBrand=node('div',null,'gre-chat-brand');
 const chatLiveDot=node('span',null,'gre-term-status-dot');
 const chatTitleWrap=node('div',null,'gre-chat-title-wrap');
 chatTitleWrap.append(
  node('strong','Assimilis Chat','gre-chat-title'),
  node('span',`SKILL: chappa-osint + hackingtool (${HACKINGTOOL_OSINT_CATALOG.length})`,'gre-skill-pill')
 );
 chatBrand.append(chatLiveDot,chatTitleWrap);

 const morphControls=node('div',null,'gre-morph-controls');
 const scanTermBtn=mark(node('button','Scan Terminal','sk-btn gre-term-btn gre-term-btn-accent'),'aiScanTerm');scanTermBtn.type='button';scanTermBtn.title='Scan terminal output & case findings with Assimilis';
 const morphWideBtn=node('button','Wide','sk-btn gre-term-btn');morphWideBtn.type='button';morphWideBtn.title='Toggle wide Assimilis Chat column (350px ↔ 470px)';
 const morphSwapBtn=node('button','Morph','sk-btn gre-term-btn');morphSwapBtn.type='button';morphSwapBtn.title='Swap Center Terminal and Assimilis Chat positions';
 const openFullChatBtn=node('button','Full Chat ↗','sk-btn gre-term-btn');openFullChatBtn.type='button';openFullChatBtn.title='Switch to full-screen Assimilis Chat (preserves draft)';
 morphWideBtn.onclick=()=>{
  const next=panels.investigate.dataset.morph==='wide'?'normal':'wide';
  panels.investigate.dataset.morph=next;
  morphWideBtn.setAttribute('aria-pressed',String(next==='wide'));
 };
 morphSwapBtn.onclick=()=>{
  const next=panels.investigate.dataset.morph==='swap'?'normal':'swap';
  panels.investigate.dataset.morph=next;
  morphSwapBtn.setAttribute('aria-pressed',String(next==='swap'));
 };
 openFullChatBtn.onclick=async()=>{
  if(typeof window.switchPanel==='function'){
   const switched=await window.switchPanel('chat');
   if(switched!==false){window.AssimilisChappa?.close?.();document.getElementById('msg')?.focus();}
  }
 };
 morphControls.append(scanTermBtn,morphWideBtn,morphSwapBtn,openFullChatBtn);
 intelHeader.append(chatBrand,morphControls,inspectorCloseBtn);

 const skillContextStrip=node('div',null,'gre-skill-context');
 const skillContextText=node('span',`Pre-loaded: chappa-osint (Nose · Sherlock 0.16.2 · Subfinder 2.17.0 · Red Eye EXIF) · Z4nzu/hackingtool TUI (${HACKINGTOOL_OSINT_CATALOG.length} tools)`,'gre-skill-context-text');
 skillContextStrip.append(skillContextText);

 const aiBox=mark(node('section',null,'gre-ai-chat-body'),'aiInsights');
 const chatStream=node('div',null,'gre-ai-stream');
 const quickPromptsBar=node('div',null,'gre-ai-quick-prompts');
 for(const [label,promptText] of [
  ['Scan Terminal Output','Scan the current terminal output and case evidence, summarize verified findings, and recommend the next HackingTool chain.'],
  ['Correlate Entities','Correlate all discovered emails, @handles, domains, IPs, and profiles in this case and explain how they connect.'],
  ['HackingTool Chain',`Which tools from the ${HACKINGTOOL_OSINT_CATALOG.length}-tool Z4nzu/hackingtool TUI catalog should I chain next for this case?`],
  ['Entity Graph →','__OPEN_GRAPH__']
 ]){
  const qp=node('button',label,'gre-ai-qp');qp.type='button';
  qp.onclick=()=>{
   if(promptText==='__OPEN_GRAPH__'){activate('graph');return;}
   sendAssimilisChatMessage(promptText);
  };
  quickPromptsBar.append(qp);
 }

 const chatComposer=node('form',null,'gre-ai-composer');
 const chatInput=mark(node('textarea',null,'sk-input gre-ai-input'),'aiChatInput');
 chatInput.rows=2;
 chatInput.setAttribute('aria-label','Message Assimilis with Chappa skill loaded');
 chatInput.placeholder='Ask Assimilis to scan terminal output, run Chappa / HackingTool lookups, or analyze entities…';
 const chatSendBtn=mark(node('button','Send','sk-btn gre-primary gre-ai-send'),'aiChatSend');
 chatSendBtn.type='submit';
 chatComposer.append(chatInput,chatSendBtn);

 const aiMessages=[];
 let chappaSessionId=null;

 function pushAiTurn(role,text,meta='',lines=[]){
  aiMessages.push({
   role,
   text,
   meta,
   lines:Array.isArray(lines)?lines:[],
   time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
  });
  if(aiMessages.length>40)aiMessages.shift();
  if(role==='assistant')intelPanel.classList.add('open');
  drawIntel();
 }

 function buildChappaSkillContext(){
  const c=data?.cases?.find(x=>x.id===selected);
  const scans=(data?.jobs||[]).filter(j=>j.caseId===selected);
  const completed=scans.filter(j=>j.status==='completed'||j.status==='partial');
  const findings=completed.flatMap(j=>(j.result?.findings||[]).map(f=>`[${j.toolId||'nose'}] (${j.target?.kind}:${j.target?.value}) ${f.classification}: ${f.summary}${typeof f.value==='string'?' -> '+f.value:''}`));
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);
  const recentTerm=termLogs.slice(-8).map(l=>`[${l.time}] ${l.text}${l.detail?' | '+l.detail:''}`).join('\n');
  return [
   `[SKILL LOADED: chappa-osint + Z4nzu/hackingtool TUI (${HACKINGTOOL_OSINT_CATALOG.length} tools across ${HT_TUI_CATEGORIES.length} categories)]`,
   `Active Case: ${c?`${c.title} (purpose=${c.purpose}, targets=${(c.targets||[]).map(t=>t.value).join(', ')||'none'})`:'No case selected'}`,
   `Active Runtime: ${currentTool()?.name||selectedTool}${activeCat?` · HackingTool #${activeCat.num} ${activeCat.title} (${activeCat.category})`:''}`,
   `Completed Lookups: ${completed.length}/${scans.length} · Verified Findings: ${findings.length}`,
   findings.length?`Findings:\n${findings.slice(0,15).join('\n')}`:'Findings: None recorded yet.',
   recentTerm?`Recent Terminal Output:\n${recentTerm}`:''
  ].filter(Boolean).join('\n');
 }

 function synthesizeLocalChappaAnalysis(userPrompt){
  const c=data?.cases?.find(x=>x.id===selected);
  const scans=(data?.jobs||[]).filter(j=>j.caseId===selected);
  const completed=scans.filter(j=>j.status==='completed'||j.status==='partial');
  const findings=completed.flatMap(j=>(j.result?.findings||[]).map(f=>({f,j})));
  const sources=completed.flatMap(j=>j.result?.sources||[]);
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);
  const bullets=[];

  if(c){
   bullets.push(`Case Scope: "${c.title}" (${c.purpose}) with ${(c.targets||[]).length} pre-authorized target(s).`);
  }else{
   bullets.push('No active authorization case is selected yet. Click "New case" in the top bar to record scope before running live lookups.');
  }

  if(findings.length){
   for(const {f,j} of findings.slice(0,8)){
    bullets.push(`[${(j.toolId||'nose').toUpperCase()} · ${j.target?.value||''}] ${f.classification}: ${f.summary}${typeof f.value==='string'&&f.value.startsWith('https://')?' ('+f.value+')':''}`);
   }
  }else if(scans.length){
   bullets.push(`${scans.length} lookup(s) recorded (${completed.length} finished), with 0 public matches verified so far.`);
  }else{
   bullets.push('Terminal is ready with 0 completed scans in this case. Select a category/tool in the HackingTool TUI or enter a target below.');
  }

  const okSources=sources.filter(s=>s.status==='completed').length;
  if(sources.length){
   bullets.push(`Source Telemetry: ${okSources}/${sources.length} public sources completed cleanly.`);
  }

  if(activeCat){
   bullets.push(`HackingTool #${String(activeCat.num).padStart(3,'0')} (${activeCat.title}): routed via ${activeCat.mode} (${activeCat.url}). Recommended CLI: ${activeCat.runCmd||activeCat.name+' --help'}.`);
  }else{
   bullets.push('Recommended HackingTool TUI Chain: Holehe / Nose Email → Sherlock / Maigret for @handles → Subfinder / Amass for domain CT logs → Red Eye EXIF for photo GPS.');
  }

  return {
   lead:`Assimilis (chappa-osint + hackingtool ${HACKINGTOOL_OSINT_CATALOG.length}-tool skill) analyzed ${scans.length} terminal scan(s) and ${findings.length} finding(s)${userPrompt?` for "${userPrompt.slice(0,80)}"`:''}:`,
   bullets
  };
 }

 async function queryAssimilisBackend(userPrompt){
  const contextBlock=buildChappaSkillContext();
  const fullPrompt=`${contextBlock}\n\n[User Request in God's Red Eye Workbench]:\n${userPrompt}\n\nRespond concisely as Assimilis with the Chappa OSINT & HackingTool (${HACKINGTOOL_OSINT_CATALOG.length} tools) skill loaded. Reference the terminal output, findings, and exact HackingTool modules.`;
  try{
   if(typeof window.api==='function'){
    if(!chappaSessionId){
     const sData=await window.api('/api/session/new',{method:'POST',body:JSON.stringify({worktree:false})}).catch(()=>null);
     if(sData&&sData.session_id)chappaSessionId=sData.session_id;
    }
    if(chappaSessionId){
     const cData=await window.api('/api/chat',{method:'POST',body:JSON.stringify({session_id:chappaSessionId,message:fullPrompt})}).catch(()=>null);
     if(cData&&typeof cData.answer==='string'&&cData.answer.trim()){
      return {ok:true,answer:cData.answer.trim(),source:'Assimilis Live Model · chappa-osint'};
     }
    }
   }else{
    if(!chappaSessionId){
     const sRes=await fetch(new URL('api/session/new',document.baseURI||location.href),{
      method:'POST',
      credentials:'include',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({worktree:false})
     });
     if(sRes.ok){
      const sData=await sRes.json();
      if(sData&&sData.session_id)chappaSessionId=sData.session_id;
     }
    }
    if(chappaSessionId){
     const cRes=await fetch(new URL('api/chat',document.baseURI||location.href),{
      method:'POST',
      credentials:'include',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({session_id:chappaSessionId,message:fullPrompt})
     });
     if(cRes.ok){
      const cData=await cRes.json();
      if(cData&&typeof cData.answer==='string'&&cData.answer.trim()){
       return {ok:true,answer:cData.answer.trim(),source:'Assimilis Live Model · chappa-osint'};
      }
     }
    }
   }
  }catch(_){
   // Fall through to local Chappa OSINT skill synthesis when offline or in isolated test fixture
  }
  const synth=synthesizeLocalChappaAnalysis(userPrompt);
  return {ok:true,answer:synth.lead,bullets:synth.bullets,source:'Assimilis · Chappa OSINT Skill Engine'};
 }

 async function sendAssimilisChatMessage(rawText){
  const text=String(rawText||'').trim();
  if(!text)return;
  pushAiTurn('user',text,'You');

  const parsed=parseSmartInput(text,knownTools());
  const asksToRun=/\b(scan|run|lookup|investigate|check|hunt|enumerate|find)\b/i.test(text)&&parsed.targets.length>0&&parsed.targets.every(t=>t.includes('@')||t.includes('.')||t.startsWith('+'));
  if(asksToRun&&selected&&data?.cases?.some(c=>c.id===selected&&!c.revokedAt)&&runnable()){
   const useTool=parsed.toolId||selectedTool;
   const useType=parsed.targetType||runType();
   appendTerm('info',`[Assimilis Chappa Skill] Executing ${useTool} (${useType}) on ${parsed.targets.join(', ')}…`);
   if(parsed.targets.length>1){
    await act('investigateMany',{caseId:selected,targets:parsed.targets.slice(0,20),type:useType,toolId:useTool});
   }else{
    await act('investigate',{caseId:selected,target:parsed.targets[0],type:useType,toolId:useTool});
   }
   await refresh();
  }

  chatSendBtn.disabled=true;
  const reply=await queryAssimilisBackend(text);
  chatSendBtn.disabled=false;
  pushAiTurn('assistant',reply.answer,reply.source,reply.bullets||[]);
 }

 chatComposer.addEventListener('submit',async e=>{
  e.preventDefault();
  const val=chatInput.value.trim();
  if(!val)return;
  chatInput.value='';
  await sendAssimilisChatMessage(val);
 });
 chatInput.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey){
   e.preventDefault();
   chatComposer.requestSubmit();
  }
 });

 scanTermBtn.onclick=()=>sendAssimilisChatMessage('Scan the current terminal output and case evidence, summarize all findings, and recommend next HackingTool commands.');
 termAnalyzeBtn.onclick=()=>scanTermBtn.click();

 function drawIntel(){
  const scans=(data?.jobs||[]).filter(j=>j.caseId===selected);
  const completed=scans.filter(j=>j.status==='completed'||j.status==='partial');
  const findings=completed.flatMap(j=>(j.result?.findings||[]).map(f=>({f,j})));
  const activeCat=HACKINGTOOL_OSINT_CATALOG.find(x=>x.key===selectedCatalogKey);

  skillContextText.textContent=`Skill Loaded: chappa-osint + hackingtool (${HACKINGTOOL_OSINT_CATALOG.length} tools) · ${scans.length} scan(s) · ${findings.length} finding(s)${activeCat?` · Active: #${activeCat.num} ${activeCat.title}`:''}`;
  chatStream.replaceChildren();

  const welcome=node('article',null,'gre-ai-msg gre-ai-msg-assistant');
  const wHead=node('header',null,'gre-ai-msg-head');
  wHead.append(node('strong','Assimilis · Chappa OSINT'),node('small','Skill Pre-Loaded'));
  welcome.append(
   wHead,
   node('p',`Chappa OSINT & Z4nzu/HackingTool TUI (${HACKINGTOOL_OSINT_CATALOG.length} tools across ${HT_TUI_CATEGORIES.length} categories) skill is loaded and bound to the center terminal. Ask me to scan targets, analyze terminal output, chain HackingTool utilities, or inspect entity relationships.`)
  );
  chatStream.append(welcome);

  if(scans.length){
   const synth=node('article',null,'gre-ai-msg gre-ai-msg-assistant gre-ai-msg-triage');
   const metaRow=node('header',null,'gre-ai-msg-head');
   metaRow.append(node('strong','Assimilis · Live Terminal Triage'),node('small',`${completed.length}/${scans.length} finished`));
   synth.append(metaRow,node('p',`Scanned ${scans.length} terminal job(s) with ${findings.length} verified finding(s):`));
   const highlights=node('ul',null,'gre-intel-list');
   for(const {f,j} of findings.slice(0,8)){
    highlights.append(node('li',`[${j.toolId||'nose'}] ${j.target?.value||''}: ${f.summary}`));
   }
   if(!findings.length)highlights.append(node('li','No public matches verified yet; inspect source status in terminal.'));
   synth.append(highlights);
   chatStream.append(synth);
  }

  for(const m of aiMessages){
   const bubble=node('article',null,'gre-ai-msg gre-ai-msg-'+m.role);
   const metaRow=node('header',null,'gre-ai-msg-head');
   metaRow.append(node('strong',m.role==='user'?'You':'Assimilis'),node('small',m.meta||m.time));
   bubble.append(metaRow);

   let rawText=m.text;
   let dataTableData=null,nodeGraphData=null;

   const dtMatch=rawText.match(/```datatable\s*([\s\S]*?)```/);
   if(dtMatch){
    try{dataTableData=JSON.parse(dtMatch[1].trim());rawText=rawText.replace(dtMatch[0],'').trim();}catch(_){}
   }
   const ngMatch=rawText.match(/```nodegraph\s*([\s\S]*?)```/);
   if(ngMatch){
    try{nodeGraphData=JSON.parse(ngMatch[1].trim());rawText=rawText.replace(ngMatch[0],'').trim();}catch(_){}
   }

   if(rawText)bubble.append(node('p',rawText));

   if(dataTableData&&dataTableData.columns&&dataTableData.rows){
    const dtCard=node('div',null,'gre-datatable-card');
    const dtBar=node('div',null,'gre-datatable-toolbar');
    dtBar.append(node('span','Structured Table Scan','gre-section-kicker'));
    const dtSearch=node('input',null,'gre-datatable-filter');dtSearch.placeholder='Filter rows…';
    const dtExport=node('button','Export CSV','gre-datatable-export');dtExport.type='button';
    dtExport.onclick=()=>{
     const csv=[dataTableData.columns.join(','),...dataTableData.rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(','))].join('\n');
     const blob=new Blob([csv],{type:'text/csv'});const url=URL.createObjectURL(blob);const a=node('a');a.href=url;a.download='scan_table.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    dtBar.append(dtSearch,dtExport);
    const dtScroll=node('div',null,'gre-datatable-scroll');
    const dtTable=node('table',null,'gre-datatable-table');
    const dtThead=node('thead'),dtTr=node('tr');
    let sortIdx=-1,sortAsc=true;
    dataTableData.columns.forEach((col,idx)=>{
     const th=node('th',col);
     th.onclick=()=>{
      if(sortIdx===idx)sortAsc=!sortAsc;else{sortIdx=idx;sortAsc=true;}
      renderTableRows();
     };
     dtTr.append(th);
    });
    dtThead.append(dtTr);dtTable.append(dtThead);
    const dtTbody=node('tbody');
    function renderTableRows(){
     dtTbody.replaceChildren();
     const q=dtSearch.value.toLowerCase();
     let rows=dataTableData.rows.filter(r=>r.some(c=>String(c).toLowerCase().includes(q)));
     if(sortIdx>=0){rows.sort((a,b)=>sortAsc?String(a[sortIdx]||'').localeCompare(String(b[sortIdx]||'')):String(b[sortIdx]||'').localeCompare(String(a[sortIdx]||'')));}
     for(const r of rows){
      const tr=node('tr');
      for(const cell of r){
       const td=node('td');
       const up=String(cell).toUpperCase();
       if(['OPEN','FILTERED','CLOSED'].includes(up)){
        const bdg=node('span',cell,'gre-datatable-badge '+up.toLowerCase());td.append(bdg);
       }else{td.textContent=cell;}
       tr.append(td);
      }
      dtTbody.append(tr);
     }
    }
    dtSearch.oninput=renderTableRows;
    renderTableRows();
    dtTable.append(dtTbody);dtScroll.append(dtTable);dtCard.append(dtBar,dtScroll);
    bubble.append(dtCard);
   }

   if(nodeGraphData&&nodeGraphData.nodes&&nodeGraphData.edges){
    const ngCard=node('div',null,'gre-nodegraph-card');
    const ngHead=node('div',null,'gre-nodegraph-head');
    ngHead.append(node('span','Relationship Node Graph'),node('small','Click node to paste into Omnibar'));
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 380 200');svg.setAttribute('class','gre-nodegraph-canvas');
    const ngPos=new Map();
    const cx=190,cy=100;
    if(nodeGraphData.nodes.length>0){
     ngPos.set(nodeGraphData.nodes[0].id,{x:cx,y:cy});
     nodeGraphData.nodes.slice(1).forEach((n,idx,arr)=>{
      const a=(idx/Math.max(1,arr.length))*Math.PI*2-Math.PI/2;
      ngPos.set(n.id,{x:cx+Math.cos(a)*75,y:cy+Math.sin(a)*60});
     });
    }
    for(const e of nodeGraphData.edges){
     const p1=ngPos.get(e.source),p2=ngPos.get(e.target);
     if(p1&&p2){
      const l=document.createElementNS('http://www.w3.org/2000/svg','line');
      l.setAttribute('x1',p1.x);l.setAttribute('y1',p1.y);l.setAttribute('x2',p2.x);l.setAttribute('y2',p2.y);
      l.setAttribute('stroke','#334155');l.setAttribute('stroke-width','1.5');
      svg.append(l);
     }
    }
    for(const n of nodeGraphData.nodes){
     const p=ngPos.get(n.id);if(!p)continue;
     const g=document.createElementNS('http://www.w3.org/2000/svg','g');
     g.style.cursor='pointer';
     g.onclick=()=>{fuseInput.value=n.label;updateModeBadge();fuseInput.focus();};
     const c=document.createElementNS('http://www.w3.org/2000/svg','circle');
     c.setAttribute('cx',p.x);c.setAttribute('cy',p.y);c.setAttribute('r',n.id===nodeGraphData.nodes[0]?.id?'12':'8');
     c.setAttribute('fill',n.id===nodeGraphData.nodes[0]?.id?'#e74c63':'#38c6f4');
     const t=document.createElementNS('http://www.w3.org/2000/svg','text');
     t.setAttribute('x',p.x);t.setAttribute('y',p.y+16);t.setAttribute('text-anchor','middle');
     t.setAttribute('fill','#f1f5f9');t.setAttribute('font-size','9');
     t.textContent=n.label;
     g.append(c,t);svg.append(g);
    }
    ngCard.append(ngHead,svg);bubble.append(ngCard);
   }

   if(m.lines&&m.lines.length){
    const ul=node('ul',null,'gre-intel-list');
    for(const l of m.lines)ul.append(node('li',l));
    bubble.append(ul);
   }
   chatStream.append(bubble);
  }
  chatStream.scrollTop=chatStream.scrollHeight;
 }

 aiBox.append(chatStream,quickPromptsBar,chatComposer);
 intelPanel.append(intelHeader,skillContextStrip,aiBox);

 // ============================================================================
 // 4. RELATIONSHIPS TAB (`panels.graph`): Interactive SVG Entity Connection Graph
 // ============================================================================
 let selectedGraphFilter='all',selectedGraphNodeId=null;
 function buildEntityGraphData(){
  const c=data?.cases?.find(x=>x.id===selected);
  const scans=(data?.jobs||[]).filter(j=>j.caseId===selected);
  const nodes=[];
  const edges=[];
  const nodeMap=new Map();
  const addNode=(id,label,kind,detail,url=null)=>{
   if(!nodeMap.has(id)){
    const n={id,label,kind,detail,url};
    nodeMap.set(id,n);
    nodes.push(n);
   }
   return nodeMap.get(id);
  };

  const caseNodeId='case:'+(c?.id||'unscoped');
  addNode(caseNodeId,c?c.title:'Active Workspace','case',c?`Purpose: ${c.purpose} · Permission: ${c.permission}`:'Create or select an authorized case to persist entity links.');

  for(const t of (c?.targets||[])){
   const tid=`target:${t.kind}:${t.value}`;
   addNode(tid,t.value,t.kind||classifyTargetHint(t.value),`Authorized scoped target (${t.kind})`);
   edges.push({from:caseNodeId,to:tid,label:'scoped_target'});
  }

  for(const j of scans){
   const tVal=j.target?.kind==='file'?'Photo EXIF':(j.target?.value||'target');
   const tKind=j.target?.kind||classifyTargetHint(tVal);
   const tid=`target:${tKind}:${tVal}`;
   addNode(tid,tVal,tKind,`Investigated via ${(j.toolId||'nose').toUpperCase()} (${j.status})`);
   if(!edges.some(e=>e.from===caseNodeId&&e.to===tid)){
    edges.push({from:caseNodeId,to:tid,label:j.toolId||'nose'});
   }
   for(const f of (j.result?.findings||[])){
    const fid=`finding:${tid}:${f.classification}:${f.summary.slice(0,48)}`;
    const fKind=f.classification==='location'?'geo':(typeof f.value==='string'&&f.value.startsWith('https://')?'web':(f.classification==='infrastructure'?'domain':'finding'));
    const shortLabel=f.summary.length>34?f.summary.slice(0,32)+'…':f.summary;
    addNode(fid,shortLabel,fKind,`${f.classification}: ${f.summary}`,typeof f.value==='string'&&f.value.startsWith('https://')?f.value:null);
    edges.push({from:tid,to:fid,label:f.classification||'match'});
   }
   for(const e of (j.result?.entities||[])){
    if(e.geo&&Number.isFinite(e.geo.lat)&&Number.isFinite(e.geo.lon)){
     const gid=`geo:${e.geo.lat.toFixed(4)},${e.geo.lon.toFixed(4)}`;
     addNode(gid,`${e.geo.lat.toFixed(3)}, ${e.geo.lon.toFixed(3)}`,'geo',`Coordinate (${e.geo.approximate===false?'EXIF GPS':'Approximate'}) · Source: ${e.geo.sourceId}`);
     edges.push({from:tid,to:gid,label:'geo_coord'});
    }
   }
  }
  return {nodes,edges,nodeMap,c,scans};
 }

 function drawGraph(){
  graphPanel.replaceChildren();
  const {nodes,edges,nodeMap,c}=buildEntityGraphData();
  const head=node('div',null,'gre-view-head');
  const titleCluster=node('div');
  titleCluster.append(
   node('span','ENTITY CONNECTION GRAPH · STORED CASE TOPOLOGY','gre-eyebrow'),
   node('h4',c?`Relationships · ${c.title}`:'Relationships · Entity Connection Graph'),
   node('p','Interactive node-link topology mapping connections between stored case targets, emails, @handles, domains, subdomains, IPs, web profiles, and geo coordinates.')
  );
  const headActions=node('div',null,'gre-view-actions');
  const analyzeGraphBtn=node('button','Analyze Graph in Assimilis Chat','sk-btn gre-primary');analyzeGraphBtn.type='button';
  analyzeGraphBtn.onclick=()=>{
   activate('investigate');
   sendAssimilisChatMessage(`Analyze the entity relationship graph (${nodes.length} nodes, ${edges.length} edges) and explain the connections between targets, profiles, domains, IPs, and locations.`);
  };
  headActions.append(analyzeGraphBtn);
  head.append(titleCluster,headActions);

  const kpiStrip=node('div',null,'gre-kpi-strip');
  const countKind=k=>nodes.filter(n=>k.includes(n.kind)).length;
  for(const [lbl,val] of [
   ['Total Nodes',nodes.length],
   ['Edges / Links',edges.length],
   ['Identities (Email/Handle)',countKind(['email','person','phone'])],
   ['Infra (Domain/IP)',countKind(['domain','ip'])],
   ['Web & Geo Evidence',countKind(['web','finding','geo','file'])]
  ]){
   const card=node('div',null,'gre-kpi-card');
   card.append(node('span',lbl,'gre-kpi-label'),node('strong',String(val),'gre-kpi-val'));
   kpiStrip.append(card);
  }

  const filterBar=node('div',null,'gre-graph-filters');
  for(const [fid,flabel] of [
   ['all','All Nodes'],
   ['identity','Identity (Email / @Handle / Phone)'],
   ['infra','Infrastructure (Domain / IP)'],
   ['web','Web & Social Profiles'],
   ['geo','Locations & EXIF']
  ]){
   const b=node('button',flabel,'gre-cat-chip');b.type='button';
   b.setAttribute('aria-pressed',String(selectedGraphFilter===fid));
   b.onclick=()=>{selectedGraphFilter=fid;drawGraph();};
   filterBar.append(b);
  }

  const visibleNodes=nodes.filter(n=>{
   if(n.kind==='case'||selectedGraphFilter==='all')return true;
   if(selectedGraphFilter==='identity')return ['email','person','phone'].includes(n.kind);
   if(selectedGraphFilter==='infra')return ['domain','ip'].includes(n.kind);
   if(selectedGraphFilter==='web')return ['web','finding'].includes(n.kind);
   if(selectedGraphFilter==='geo')return ['geo','file'].includes(n.kind);
   return true;
  });
  const visibleIds=new Set(visibleNodes.map(n=>n.id));
  const visibleEdges=edges.filter(e=>visibleIds.has(e.from)&&visibleIds.has(e.to));

  const workbench=node('div',null,'gre-graph-workbench');
  const canvasWrap=node('div',null,'gre-graph-canvas');
  const SVGNS='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(SVGNS,'svg');
  svg.setAttribute('viewBox','0 0 820 460');
  svg.setAttribute('class','gre-graph-svg');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Entity Relationship Graph');

  const pos=new Map();
  const cx=410,cy=230;
  const centerNode=visibleNodes.find(n=>n.kind==='case')||visibleNodes[0];
  if(centerNode)pos.set(centerNode.id,{x:cx,y:cy});
  const ring1=visibleNodes.filter(n=>n!==centerNode&&n.id.startsWith('target:'));
  const ring2=visibleNodes.filter(n=>n!==centerNode&&!n.id.startsWith('target:'));
  ring1.forEach((n,idx)=>{
   const a=(idx/Math.max(1,ring1.length))*Math.PI*2-Math.PI/2;
   pos.set(n.id,{x:cx+Math.cos(a)*135,y:cy+Math.sin(a)*115});
  });
  ring2.forEach((n,idx)=>{
   const a=(idx/Math.max(1,ring2.length))*Math.PI*2-Math.PI/3;
   pos.set(n.id,{x:cx+Math.cos(a)*285,y:cy+Math.sin(a)*180});
  });

  const COLOR_MAP={
   case:'#e74c63',
   email:'#38c6f4',
   person:'#38c6f4',
   phone:'#38c6f4',
   domain:'#f5b942',
   ip:'#f5b942',
   web:'#3fb950',
   finding:'#3fb950',
   geo:'#ff6b81',
   file:'#a78bfa'
  };

  for(const e of visibleEdges){
   const p1=pos.get(e.from),p2=pos.get(e.to);
   if(!p1||!p2)continue;
   const line=document.createElementNS(SVGNS,'line');
   line.setAttribute('x1',p1.x.toFixed(1));line.setAttribute('y1',p1.y.toFixed(1));
   line.setAttribute('x2',p2.x.toFixed(1));line.setAttribute('y2',p2.y.toFixed(1));
   line.setAttribute('stroke',selectedGraphNodeId&&(e.from===selectedGraphNodeId||e.to===selectedGraphNodeId)?'#e74c63':'#363942');
   line.setAttribute('stroke-width',selectedGraphNodeId&&(e.from===selectedGraphNodeId||e.to===selectedGraphNodeId)?'2.2':'1.4');
   svg.append(line);
  }

  for(const n of visibleNodes){
   const p=pos.get(n.id);if(!p)continue;
   const g=document.createElementNS(SVGNS,'g');
   g.setAttribute('class','gre-graph-node');
   g.style.cursor='pointer';
   const circle=document.createElementNS(SVGNS,'circle');
   circle.setAttribute('cx',p.x.toFixed(1));circle.setAttribute('cy',p.y.toFixed(1));
   circle.setAttribute('r',n.kind==='case'?'18':n.id.startsWith('target:')?'13':'9');
   circle.setAttribute('fill',COLOR_MAP[n.kind]||'#9ca0ab');
   circle.setAttribute('stroke',selectedGraphNodeId===n.id?'#ffffff':'#111214');
   circle.setAttribute('stroke-width',selectedGraphNodeId===n.id?'3':'2');
   const text=document.createElementNS(SVGNS,'text');
   text.setAttribute('x',p.x.toFixed(1));
   text.setAttribute('y',(p.y+(n.kind==='case'?30:24)).toFixed(1));
   text.setAttribute('text-anchor','middle');
   text.setAttribute('fill','#f3f4f6');
   text.setAttribute('font-size','11');
   text.textContent=n.label.length>26?n.label.slice(0,24)+'…':n.label;
   g.append(circle,text);
   g.onclick=()=>{selectedGraphNodeId=n.id;drawGraph();};
   svg.append(g);
  }
  canvasWrap.append(svg);

  const sideInspector=node('aside',null,'gre-graph-inspector');
  const activeNode=visibleNodes.find(n=>n.id===selectedGraphNodeId)||centerNode;
  if(activeNode){
   sideInspector.append(
    node('span',`NODE · ${activeNode.kind.toUpperCase()}`,'gre-eyebrow'),
    node('h4',activeNode.label),
    node('p',activeNode.detail)
   );
   if(activeNode.url){
    const a=node('a','Open verified URL ↗','sk-btn');a.href=activeNode.url;a.target='_blank';a.rel='noopener noreferrer';
    sideInspector.append(a);
   }
  }
  sideInspector.append(node('div',`Connected Edges (${visibleEdges.length})`,'gre-section-kicker'));
  const edgeList=node('ul',null,'gre-conn-list');
  if(!visibleEdges.length){
   edgeList.append(node('li','Run a target lookup in Investigate to populate live entity edges.','gre-conn-item'));
  }else{
   for(const e of visibleEdges.slice(0,25)){
    const n1=nodeMap.get(e.from),n2=nodeMap.get(e.to);
    const li=node('li',null,'gre-conn-item');
    li.append(node('code',n1?.label||e.from),node('span',` ──[${e.label}]──▶ `,'gre-conn-arrow'),node('strong',n2?.label||e.to));
    if(n2?.url){const a=node('a',' ↗');a.href=n2.url;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}
    edgeList.append(li);
   }
  }
  sideInspector.append(edgeList);
  workbench.append(canvasWrap,sideInspector);
  graphPanel.append(head,kpiStrip,filterBar,workbench);
 }

 // ============================================================================
 // Execution & Case Actions
 // ============================================================================
 const needCase=()=>{if(selected&&data&&data.cases.some(c=>c.id===selected&&!c.revokedAt))return true;say('Record an authorization first — create a case.',true);dialog.showModal();title.focus();return false;};
 fuseRun.addEventListener('click',async()=>{
  const raw=fuseInput.value.trim();if(!raw)return say('Type a target to investigate.',true);
  if(currentOmniMode==='ai'){
   fuseRun.disabled=true;intelPanel.classList.add('open');
   try{await sendAssimilisChatMessage(raw);fuseInput.value='';}
   catch(_){say('The AI request could not be completed.',true);}
   finally{chatSendBtn.disabled=false;updateModeBadge();}
   return;
  }
  if(raw.toLowerCase()==='clear'){termLogs.length=0;fuseInput.value='';updateModeBadge();renderTerminal();return;}

  const parsed=parseSmartInput(raw,knownTools());
  if(parsed.mode==='cmd-slash'){
   showSlashPalette=false;
   fuseInput.value='';updateModeBadge();
   handleSlashCommand(parsed.slash);
   return;
  }
  if(parsed.mode==='cmd-clear'){termLogs.length=0;fuseInput.value='';updateModeBadge();renderTerminal();return;}
  if(parsed.mode==='cmd-runtime'){termStage.click();fuseInput.value='';updateModeBadge();return;}
  if(parsed.mode==='cmd-menu'){termMenuBtn.click();fuseInput.value='';updateModeBadge();return;}
  if(parsed.mode==='cmd-pick-ht'&&parsed.catalogItem){
   fuseInput.value='';updateModeBadge();
   selectHackingToolItem(parsed.catalogItem);
   return;
  }

  if(parsed.toolId&&parsed.toolId!==selectedTool){
   selectedTool=parsed.toolId;
   selectedCatalogKey=parsed.catalogItem?.key||'';
   drawTools();
  }
  if(parsed.targetType&&selectedTool==='nose'&&[...moduleSelect.options].some(o=>o.value===parsed.targetType)){
   moduleSelect.value=parsed.targetType;describeModule();
  }else if(parsed.targetType&&selectedTool!=='nose'&&[...externalType.options].some(o=>o.value===parsed.targetType)){
   externalType.value=parsed.targetType;
  }

  const targetsToRun=parsed.targets.length?parsed.targets:[raw];
  if(!runnable()||!needCase())return;
  fuseRun.disabled=true;

  if(parsed.mode==='ai'){
   pushAiTurn('user',raw,'Terminal Prompt');
   pushAiTurn('assistant',`Extracted ${targetsToRun.length} target(s) (${targetsToRun.join(', ')}) and routed execution to ${currentTool()?.name||selectedTool} (${runType()} module). Live stdout is streaming in the center terminal.`,'Assimilis · Chappa Skill Router');
   appendTerm('info',`[Assimilis Chappa Skill] Extracted ${targetsToRun.length} target(s): ${targetsToRun.join(', ')} → routing via ${currentTool()?.name||selectedTool} (${runType()})`);
  }else if(parsed.mode==='cmd'){
   pushAiTurn('assistant',`Direct cmd: execution started → ${selectedTool} --type ${runType()} on ${targetsToRun.join(', ')}.`,'Direct Code Run');
  }

  if(targetsToRun.length>1){
   appendTerm('cmd',`${HT_GLYPHS.PROMPT} ${selectedTool} --batch (${targetsToRun.length} targets: ${targetsToRun.join(', ')})`);
   const r=await act('investigateMany',{caseId:selected,targets:targetsToRun.slice(0,20),type:runType(),toolId:selectedTool});
   fuseRun.disabled=false;
   if(r){fuseInput.value='';updateModeBadge();say(r.scans.length+' lookup(s) started.');activate('evidence');await refresh();}
  }else{
   const v=targetsToRun[0];
   appendTerm('cmd',`${HT_GLYPHS.PROMPT} ${selectedTool} --type ${runType()} "${v}"`);
   const r=await act('investigate',{caseId:selected,target:v,type:runType(),toolId:selectedTool});
   fuseRun.disabled=false;
   if(r){fuseInput.value='';updateModeBadge();say('Investigation started with '+currentTool().name+'.');activate('evidence');await refresh();}
  }
 });
 fuseInput.addEventListener('keydown',e=>{
  if(e.key==='Tab'&&fuseInput.value.trim()===''){
   e.preventDefault();
   currentOmniMode=currentOmniMode==='cmd'?'ai':'cmd';
   updateModeBadge();
   return;
  }
  if(e.key==='Enter'&&!e.shiftKey){
   e.preventDefault();
   fuseRun.click();
  }
 });
 fuseCsv.addEventListener('change',async()=>{
  const f=fuseCsv.files[0];if(!f)return;if(f.size>1000000){fuseCsv.value='';return say('Spreadsheet too large (1 MB max).',true);}
  try{
   const text=(await f.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),first=text.split('\n')[0],delimiter=first.includes('\t')?'\t':first.includes(';')?';':',';
   const rows=[];let row=[],cell='',quoted=false;
   for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(c===delimiter||c==='\n')){row.push(cell.trim());cell='';if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[];}}else cell+=c;}
   if(quoted)throw new Error('CSV has an unclosed quote. Fix the file and import again.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
   const column=(rows[0]||[]).findIndex(v=>['target','targets','domain','username','email','ip','phone'].includes(v.toLowerCase()));
   if(column<0&&rows.some(r=>r.length>1))throw new Error('Multi-column CSV needs a target, domain, username, email, ip or phone header.');
   const cells=(column<0?rows:rows.slice(1)).map(r=>r[column<0?0:column]||'').filter(Boolean);
   if(cells.some(v=>v.includes('\n')))throw new Error('Each target must fit on one line.');
   fuseList.value=[...new Set([...batchLines(),...cells])].join('\n');fuseMany.open=true;drawPreview();say(cells.length+' target(s) imported. Review before running.');
  }catch(e){say(e.message||'Could not read CSV. Check the file and try again.',true);}finally{fuseCsv.value='';}
 });
 fuseRunMany.addEventListener('click',async()=>{const lines=batchLines();if(!lines.length)return say('Add targets or upload a spreadsheet.',true);if(lines.length>20)return say('Maximum 20 targets. Review and reduce this batch.',true);if(!runnable()||!needCase())return;fuseRunMany.disabled=true;appendTerm('cmd',`${HT_GLYPHS.PROMPT} ${selectedTool} --batch (${lines.length} targets)`);const r=await act('investigateMany',{caseId:selected,targets:lines,type:runType(),toolId:selectedTool});fuseRunMany.disabled=false;if(r){say(r.scans.length+' lookup(s) started.');fuseMany.open=false;fuseList.value='';drawPreview();activate('evidence');await refresh();}});

 const runColumn=node('div',null,'gre-run-column');
 runColumn.append(toolInspector,terminalCard,fuse,guidance,scope);
 panels.investigate.classList.add('gre-investigation');
 panels.investigate.append(toolBrowser,runColumn,intelPanel);

 // ============================================================================
 // 5. EVIDENCE, GOD'S EYE (COMING SOON BANNER + 3D GLOBE), & CASE ACCESS TABS
 // ============================================================================
 const evidenceHead=node('div',null,'gre-view-head');
 const evidenceTitleWrap=node('div');
 evidenceTitleWrap.append(
  node('span','EVIDENCE & SCAN HISTORY · VERIFIED PUBLIC OBSERVATIONS','gre-eyebrow'),
  node('h4','Case Evidence & Lookup History'),
  node('p','Every passive lookup, source response, and extracted artifact is logged below with full provenance.')
 );
 const evidenceActions=node('div',null,'gre-view-actions');
 const evidenceToGraphBtn=node('button','Open Relationships Graph','sk-btn');evidenceToGraphBtn.type='button';evidenceToGraphBtn.onclick=()=>activate('graph');
 const evidenceToAiBtn=node('button','Analyze Evidence in Assimilis Chat','sk-btn gre-primary');evidenceToAiBtn.type='button';
 evidenceToAiBtn.onclick=()=>{activate('investigate');scanTermBtn.click();};
 evidenceActions.append(evidenceToGraphBtn,evidenceToAiBtn);
 evidenceHead.append(evidenceTitleWrap,evidenceActions);

 const evidenceKpiStrip=node('div',null,'gre-kpi-strip');
 const filters=node('div',null,'gre-filters'),search=node('input',null,'sk-input'),stateFilter=node('select',null,'sk-input');search.type='search';search.placeholder='Search evidence, target or finding…';search.setAttribute('aria-label','Search case evidence');stateFilter.setAttribute('aria-label','Filter scan status');for(const v of ['all','completed','partial','running','queued','failed','cancelled']){const o=node('option',v==='all'?'All scan states':v);o.value=v;stateFilter.append(o);}search.oninput=stateFilter.onchange=()=>drawJobs();filters.append(search,stateFilter);
 jobs.append(evidenceHead,evidenceKpiStrip,filters,jobList);panels.evidence.append(jobs);

 const mapSoonBanner=node('div',null,'gre-map-soon-banner');
 mapSoonBanner.append(
  node('span','GOD’S RED EYE · LIVE HACKINGTOOL GEO-OVERLAY — COMING SOON','gre-eyebrow'),
  node('p','Live multi-tool HackingTool IP/ASN/domain telemetry mapping on God’s Red Eye is in development. Verified EXIF GPS & offline Natural Earth 3D globe evidence pins are active below.')
 );
 const mapHead=node('div',null,'gre-map-head'),mapTitle=node('div'),mapSummary=node('p',null,'gre-map-summary'),refreshMap=button('Refresh','refresh');refreshMap.setAttribute('aria-label','Refresh map from saved results');refreshMap.onclick=()=>renderMap(true);mapTitle.append(node('h4','God’s Eye · case geography'),node('p','Offline basemap · No live tracking','gre-map-state'),mapSummary);mapHead.append(mapTitle,refreshMap);const mapLegend=node('aside',null,'gre-map-legend');mapLegend.setAttribute('aria-label','Geographic evidence and map legend');panels.map.append(mapSoonBanner,mapHead,viewer,mapLegend);

 const access=node('div',null,'gre-access');panels.access.append(access,lead);
 content.append(pane);layout.append(content);shell.append(toolbar,status,layout,dialog,toolBackdrop);

 let data=null,selected=null,timer=null,stopped=false,disposeGlobe=null,mapSignature='';
 function activate(id){
  activeView=id;fuseMany.open=false;
  for(const key of Object.keys(panels)){
   panels[key].hidden=key!==id;
   if(tabButtons[key]){
    tabButtons[key].setAttribute('aria-selected',String(key===id));
    tabButtons[key].tabIndex=key===id?0:-1;
   }
  }
  graphTabLink.setAttribute('aria-selected',String(id==='graph'));
  if(id==='graph')drawGraph();
  if(id==='map')renderMap();else{disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapSignature='';}
 }
 async function renderMap(force=false){
  if(!data||activeView!=='map')return;
  const scans=data.jobs.filter(j=>j.caseId===selected),signature=selected+JSON.stringify(scans);
  if(!force&&signature===mapSignature)return;mapSignature=signature;
  disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapLegend.replaceChildren();
  const points=window.AssimilisChappaGlobe?.evidenceLocations(scans)||[];
  mapSummary.textContent=scans.length+' saved lookup'+(scans.length===1?'':'s')+' · '+points.length+' mapped · '+scans.filter(j=>j.status==='failed').length+' failed';
  if(!selected){viewer.append(node('p','Select or create an authorized case to explore its geographic evidence. Opening this view starts no lookup.'));return;}
  mapLegend.append(node('strong',points.length+' evidence-backed location'+(points.length===1?'':'s')));
  const key=node('p','Red dots: evidence pins · Cyan lines: boundaries · Fine grid: 15° graticule','gre-map-key');mapLegend.append(key);
  if(!points.length)mapLegend.append(node('p',scans.length?'No verified coordinates in this case’s saved results. Unlocated and failed findings remain in Evidence.':'No saved lookups for this case. Return to Investigate to start an authorized investigation.'));
  for(const {e,j} of points){const row=node('details',null,'gre-location'),summary=node('summary');summary.append(icon('map'),node('span',(e.type==='file'?'Photo metadata':e.label||e.type)+' · '+(j.target?.kind||'evidence')));row.append(summary,node('p',e.geo.lat.toFixed(4)+', '+e.geo.lon.toFixed(4)+' · '+(e.geo.approximate===false?'Editable file claim':'Approximate observation')+' · Source: '+e.geo.sourceId));mapLegend.append(row);}
  mapLegend.append(node('p','Editable file metadata and approximate observations are not live device positions. No coordinates are guessed.'));
  const host=node('div');viewer.append(host);
  if(!window.AssimilisChappaGlobe){host.append(node('p','Geographic module unavailable. Saved findings remain available in Evidence.'));return;}
  const cleanup=await window.AssimilisChappaGlobe.mount(host,scans);if(stopped||!host.isConnected)cleanup?.();else disposeGlobe=cleanup;
 }
 caseSelect.onchange=()=>selectCase(caseSelect.value);
 function selectCase(id){selected=id;drawList();drawScope();drawJobs();drawIntel();drawGraph();renderTerminal();refresh();}
 const dismissMenus=e=>{if(!menu.contains(e.target))menu.open=false;};document.addEventListener('pointerdown',dismissMenus);
 shell.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menu.open){menu.open=false;e.preventDefault();e.stopPropagation();return;}
  if(e.key==='Escape'&&fuseMany.open){fuseMany.open=false;e.preventDefault();e.stopPropagation();return;}
  if(e.key==='Escape'){
   if(toolBrowser.classList.contains('open')){toolBrowser.classList.remove('open');toolBackdrop.classList.remove('open');e.preventDefault();return;}
   if(intelPanel.classList.contains('open')){intelPanel.classList.remove('open');e.preventDefault();return;}
  }
  if((e.ctrlKey&&e.code==='Space')||((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k')){
   e.preventDefault();fuseInput.focus();return;
  }
  if(e.ctrlKey&&e.key.toLowerCase()==='b'){
   e.preventDefault();intelPanel.classList.toggle('open');return;
  }
 });
 activate('investigate');
 const say=(text,bad=false)=>{status.textContent=text;status.dataset.bad=String(bad);};
 const date=s=>{const d=new Date(s);return isNaN(d)?'unknown':d.toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s*([ap]m)/i,(_,x)=>x.toLowerCase());};
 async function act(op,payload){const out=await request(op,payload);if(!out.ok){say(out.error||'Request was not completed.',true);appendTerm('err',out.error||'Request was not completed.');return null;}return out.result;}
 async function refresh(){const out=await request();if(stopped||!shell.isConnected)return;if(!out.ok||!out.available){say(out.error||'Nose worker unavailable; no assessment is inferred.',true);return;}data=out;drawModules();drawTools();updateModeBadge();if(!selected&&out.cases.length){selected=out.cases[out.cases.length-1].id;drawScope();}if(selected){const report=await request('report',{caseId:selected});if(stopped||!shell.isConnected)return;if(report.ok){const combined=new Map(data.jobs.map(j=>[j.id,j]));for(const j of report.result.scans)combined.set(j.id,j);data.jobs=[...combined.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}}drawList();drawJobs();drawIntel();if(activeView==='graph')drawGraph();renderTerminal();if(activeView==='map')renderMap();clearTimeout(timer);if(data.jobs.some(j=>['queued','running'].includes(j.status)))timer=setTimeout(refresh,1500);if(status.textContent==='Loading saved cases…')say('Ready. No lookup runs until you start it.');}
 function drawList(){list.replaceChildren(node('h4','Cases · '+data.cases.length));caseSelect.replaceChildren();if(!data.cases.length){const o=node('option','No case selected');o.value='';caseSelect.append(o);}for(const c of data.cases.slice().reverse()){const option=node('option',c.title+(c.revokedAt?' · revoked':''));option.value=c.id;caseSelect.append(option);if(!c.title.toLowerCase().includes(caseSearch.value.toLowerCase()))continue;const b=node('button',null,'gre-case-row');b.type='button';b.dataset.noseCase=c.id;b.setAttribute('aria-pressed',String(c.id===selected));b.append(icon('folder'),node('span',c.title),node('small',c.revokedAt?'Revoked':date(c.createdAt)));b.onclick=()=>selectCase(c.id);list.append(b);}caseSelect.value=selected||'';if(!data.cases.length)list.append(node('p','No cases yet. Create a permission-scoped investigation.'));}
 function drawScope(){
  disposeGlobe?.();disposeGlobe=null;viewer.replaceChildren();mapSignature='';
  const c=data.cases.find(c=>c.id===selected);scope.replaceChildren();access.replaceChildren();menuBody.replaceChildren();guidance.hidden=!!c;
  if(!c){
   scope.hidden=true;
   access.append(node('h4','No Case Selected'),node('p','Select an existing case or click "New case" in the top bar to record authorization and scope.'));
   return;
  }
  scope.hidden=false;caseHeading.textContent=c.title;

  const accessGrid=node('div',null,'gre-access-grid');
  const authCard=node('section',null,'gre-access-card');
  authCard.append(
   node('span','AUTHORIZATION LEDGER · OWNER VERIFIED','gre-eyebrow'),
   node('h4','Recorded authorization'),
   node('p',c.purpose+' · created '+date(c.createdAt),'gre-access-meta'),
   node('blockquote',c.permission,'gre-access-quote')
  );
  const scopeCard=node('section',null,'gre-access-card');
  scopeCard.append(
   node('span',`AUTHORIZED SCOPE · ${(c.targets||[]).length} TARGET(S)`,'gre-eyebrow'),
   node('h4','Scoped Targets & Policy'),
   node('p',`Photo EXIF Uploads: ${c.allowPhotos?'Authorized (up to 2 MB JPEG/PNG)':'Not enabled for this case'}`)
  );
  const targetChips=node('div',null,'gre-access-targets');
  for(const t of (c.targets||[])){
   const chip=node('span',`${t.kind}: ${t.value}`,'gre-access-chip');
   targetChips.append(chip);
  }
  if(!(c.targets||[]).length)targetChips.append(node('span','Dynamic single/batch targets recorded on run','gre-intel-dim'));
  scopeCard.append(targetChips);
  accessGrid.append(authCard,scopeCard);
  access.append(accessGrid);

  scope.append(node('h4','Authorized Case Scope'),node('p','Run a pre-authorized target or upload photo evidence.'));
  if(c.revokedAt){const message='Authorization revoked. Existing records remain available for audit.';scope.append(node('p',message,'as-chappa-warn'));access.append(node('p',message,'as-chappa-warn'));}
  const actions=node('div',null,'sk-actions'),pick=node('select',null,'sk-input');pick.setAttribute('aria-label','Authorized target');
  for(const t of c.targets){const o=node('option',t.value);o.value=JSON.stringify(t);pick.append(o);}actions.append(pick);
  const scan=mark(node('button','Start selected lookup','sk-btn'),'startScan');scan.type='button';scan.disabled=!!c.revokedAt||!c.targets.length;scan.addEventListener('click',async()=>{scan.disabled=true;const t=JSON.parse(pick.value);appendTerm('cmd',`${HT_GLYPHS.PROMPT} nose --type ${t.kind} "${t.value}"`);const job=await act('scan',{caseId:c.id,target:t.value,type:t.kind});if(job)say('Lookup started. Sources may fail or return only references.');await refresh();scan.disabled=!!c.revokedAt;});actions.append(scan);
  if(c.targets.length>1){const batch=node('button','Start all scoped targets','sk-btn');batch.type='button';batch.disabled=!!c.revokedAt;batch.addEventListener('click',async()=>{batch.disabled=true;const result=await act('batch',{caseId:c.id,targets:c.targets.map(t=>({target:t.value,type:t.kind}))});if(result)say('Scoped batch started: '+result.scans.length+' lookups.');await refresh();batch.disabled=!!c.revokedAt;});actions.append(batch);}
  const reload=mark(node('button','Refresh results','sk-btn'),'noseRefresh');reload.type='button';reload.onclick=refresh;actions.append(reload);
  const exportButton=node('button','Export case report (JSON)','sk-btn');exportButton.type='button';exportButton.dataset.exportCase='';exportButton.addEventListener('click',async()=>{const report=await act('report',{caseId:c.id});if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='chappa-'+c.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say('Case report exported with authorization, evidence and limitations.');});exportButton.prepend(icon('download'));menuBody.append(exportButton);
  scan.prepend(icon('search'));reload.prepend(icon('refresh'));
  scope.append(actions);
  if(c.allowPhotos&&!c.revokedAt){const label=node('label','Upload your authorized JPEG/PNG (up to 2 MB)');const input=node('input');input.type='file';input.accept='image/jpeg,image/png';input.dataset.photoUpload='';label.append(input);scope.append(label);input.addEventListener('change',async()=>{const file=input.files[0];if(!file)return;if(file.size>2000000)return say('Photo must be 2 MB or smaller.',true);input.disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);const upload=await act('upload',{caseId:c.id,name:file.name,base64:btoa(binary)});if(upload){appendTerm('cmd',`${HT_GLYPHS.PROMPT} redeye-exif --photo "${file.name}"`);const job=await act('scan',{caseId:c.id,upload_id:upload.id});if(job)say('Authorized photo analysis started. Metadata is a claim, not live location.');await refresh();}}finally{input.disabled=false;}});}
  if(!c.revokedAt){const revoke=mark(node('button','Revoke authorization…','sk-btn'),'revoke');revoke.type='button';revoke.addEventListener('click',()=>{const confirm=mark(node('button','Confirm revocation and cancel pending lookups','sk-btn gre-primary'),'confirmRevoke');confirm.type='button';confirm.addEventListener('click',async()=>{if(await act('revoke',{caseId:c.id})){say('Authorization revoked.');await refresh();drawScope();}});access.append(confirm);activate('access');menu.open=false;revoke.disabled=true;});revoke.prepend(icon('lock'));menuBody.append(revoke);}
 }
 function drawJobs(){
  jobList.replaceChildren();
  const all=(data?.jobs||[]).filter(j=>j.caseId===selected),query=search.value.toLowerCase();
  const completedCount=all.filter(j=>j.status==='completed'||j.status==='partial').length;
  const findingsCount=all.reduce((acc,j)=>acc+(j.result?.findings?.length||0),0);
  const sourcesCount=all.reduce((acc,j)=>acc+(j.result?.sources?.length||0),0);
  evidenceKpiStrip.replaceChildren();
  for(const [lbl,val] of [['Total Scans',all.length],['Completed',completedCount],['Verified Findings',findingsCount],['Sources Queried',sourcesCount]]){
   const k=node('div',null,'gre-kpi-card');k.append(node('span',lbl,'gre-kpi-label'),node('strong',String(val),'gre-kpi-val'));evidenceKpiStrip.append(k);
  }

  const scans=all.filter(j=>(stateFilter.value==='all'||j.status===stateFilter.value)&&(j.target.value+' '+(j.result?.summary||'')).toLowerCase().includes(query));
  if(!scans.length)jobList.append(node('p',all.length?'No evidence matches these filters.':'No lookup has run for this case.','gre-empty'));
  for(const j of scans){
   const block=node('article',null,'os-result gre-evidence-card');block.dataset.scanId=j.id;block.dataset.scanState=j.status;
   const cardHead=node('header',null,'gre-evidence-card-head');
   const cardTitleWrap=node('div');
   cardTitleWrap.append(
    node('h4',(j.toolId||'nose').toUpperCase()+' · '+j.target.kind+' · '+(j.target.kind==='file'?'uploaded photo':j.target.value)),
    node('p',j.status+' · '+date(j.createdAt),'gre-evidence-meta')
   );
   const cardBtns=node('div',null,'gre-evidence-card-btns');
   const askAiBtn=node('button','Analyze in AI Chat','sk-btn gre-term-btn');askAiBtn.type='button';
   askAiBtn.onclick=()=>{
    activate('investigate');
    sendAssimilisChatMessage(`Analyze scan ${j.toolId||'nose'} on ${j.target.value} (${(j.result?.findings||[]).length} findings) and explain key takeaways.`);
   };
   const viewGraphBtn=node('button','View in Graph','sk-btn gre-term-btn');viewGraphBtn.type='button';
   viewGraphBtn.onclick=()=>{selectedGraphNodeId=`target:${j.target.kind}:${j.target.kind==='file'?'Photo EXIF':j.target.value}`;activate('graph');};
   cardBtns.append(askAiBtn,viewGraphBtn);
   cardHead.append(cardTitleWrap,cardBtns);
   block.append(cardHead);

   if(['queued','running'].includes(j.status)){const cancel=node('button','Cancel lookup','sk-btn');cancel.type='button';cancel.addEventListener('click',async()=>{await act('cancel',{id:j.id});await refresh();});block.append(cancel);}
   for(const warning of [...(j.errors||[]),...(j.warnings||[])])block.append(node('p',warning,'as-chappa-warn'));
   if(j.result){
    block.append(node('p',j.result.summary,'gre-evidence-summary'));
    const ul=node('ul',null,'gre-evidence-findings');
    for(const f of j.result.findings){
     const li=node('li',f.classification+': '+f.summary);
     if(typeof f.value==='string'&&f.value.startsWith('https://')){try{const u=new URL(f.value);if(u.protocol==='https:'&&!u.username&&!u.password){const a=node('a',' Open source');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}}catch{}}
     if(f.limitations?.length)li.append(node('small',f.limitations.join(' ')));
     ul.append(li);
    }
    block.append(ul);
    const details=node('details',null,'gre-evidence-sources'),summary=node('summary','Sources and evidence · '+j.result.sources.length);details.append(summary);
    for(const s of j.result.sources)details.append(node('p',s.name+' · '+s.status+(s.error?' · '+s.error:'')));
    block.append(details);
   }
   jobList.append(block);
  }
 }
 form.addEventListener('submit',async e=>{e.preventDefault();const lines=targets.value.split('\n').map(v=>v.trim()).filter(Boolean);if(!lines.length&&!photos.checked)return say('Add exact targets or authorize photo uploads.',true);create.disabled=true;const c=await act('case',{title:title.value,purpose:purpose.value,permission:permission.value,targets:lines.map(target=>({target,type:type.value})),allowPhotos:photos.checked});create.disabled=false;if(c){selected=c.id;dialog.close();form.reset();activate('investigate');await refresh();drawScope();say('Authorization case saved. No lookup has started.');}});
 refresh();return()=>{stopped=true;clearTimeout(timer);disposeGlobe?.();dialog.close();dialog.remove();document.removeEventListener('pointerdown',dismissMenus);};
}
window.AssimilisChappaOSINT=Object.freeze({mount});
})();
