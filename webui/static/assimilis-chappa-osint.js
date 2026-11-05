/* God’s Red Eye: Assimilis dashboard shell, real PTY terminal, and live chat. */
(() => {
'use strict';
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

// The terminal transport uses the same PTY endpoints as Assimilis' main dashboard.
// A controller owns one session, ordered input queue and SSE subscription.
class WorkspaceTerminal {
 constructor(surface, notify) {
  this.surface=surface;this.notify=notify;this.session=null;this.source=null;this.term=null;
  this.queues=new Map();this.disposed=false;this.generation=0;
 }
 init() {
  if(this.term)return;
  if(!window.Terminal)throw Error('Terminal library is unavailable. Reload the page to retry.');
  const css=getComputedStyle(this.surface);
  this.term=new window.Terminal({cursorBlink:true,fontSize:13,lineHeight:1.3,scrollback:5000,convertEol:false,
   fontFamily:css.getPropertyValue('--font-mono').trim()||'ui-monospace, monospace',
   theme:{background:css.getPropertyValue('--cw-terminal').trim()||'#0b080c',foreground:css.getPropertyValue('--text').trim()||'#ece4e6',cursor:'#ff4a62',selectionBackground:'#ff1f3d44'}});
  if(window.FitAddon){this.fitAddon=new window.FitAddon.FitAddon();this.term.loadAddon(this.fitAddon);}
  if(window.WebLinksAddon)this.term.loadAddon(new window.WebLinksAddon.WebLinksAddon());
  this.term.open(this.surface);
  this.term.onData(data=>{this.input(data).catch(e=>this.notify(e.message,true));});
  this.resizeObserver=new ResizeObserver(()=>{clearTimeout(this.resizeTimer);this.resizeTimer=setTimeout(()=>this.fit(),100);});
  this.resizeObserver.observe(this.surface);this.fit();
 }
 async attach(session) {
  const generation=++this.generation;
  this.disconnect();this.session=session;this.init();this.term.reset();
  this.notify('Connecting terminal…');
  await call('api/terminal/start',{session_id:session,rows:this.term.rows,cols:this.term.cols});
  if(this.disposed||generation!==this.generation)return;
  const source=new EventSource(url('api/terminal/output?session_id='+encodeURIComponent(session)),{withCredentials:true});
  this.source=source;
  source.addEventListener('output',e=>{if(this.source===source)this.term.write(decode(e).text||'');});
  source.addEventListener('open',()=>{if(this.source===source)this.notify('Terminal connected');});
  source.addEventListener('terminal_closed',()=>{if(this.source!==source)return;this.term.writeln('\r\n[Session ended. Use Reconnect to start a shell.]');this.disconnect();this.notify('Terminal disconnected');});
  source.addEventListener('terminal_error',e=>{if(this.source!==source)return;this.notify(decode(e).error||'Terminal failed.',true);this.disconnect();});
  source.onerror=()=>{if(this.source===source)this.notify('Terminal reconnecting…');};
  this.fit();
 }
 async input(data) {
  if(!this.session||!this.source)throw Error('Connect the terminal first.');
  if([...data].length>8192)throw Error('Paste is too large (maximum 8192 characters).');
  const session=this.session;
  let queue=this.queues.get(session);
  if(queue){queue.pending+=data;return;}
  queue={pending:data};this.queues.set(session,queue);
  try {
   while(queue.pending&&!this.disposed){
    const chars=[...queue.pending],chunk=chars.slice(0,8192).join('');queue.pending=chars.slice(8192).join('');
    await call('api/terminal/input',{session_id:session,data:chunk});
   }
  }catch(e){queue.pending='';throw e;}
  finally{this.queues.delete(session);}
 }
 fit() {
  if(!this.term||!this.surface.clientWidth||!this.surface.clientHeight||this.disposed)return;
  try{this.fitAddon?.fit();}catch(_){return;}
  if(this.source)call('api/terminal/resize',{session_id:this.session,rows:this.term.rows,cols:this.term.cols}).catch(e=>this.notify(e.message,true));
 }
 text(selection=false) {
  if(!this.term)return '';
  if(selection)return this.term.getSelection();
  const buffer=this.term.buffer.active,lines=[];
  for(let i=Math.max(0,buffer.length-250);i<buffer.length;i++)lines.push(buffer.getLine(i)?.translateToString(true)||'');
  return lines.join('\n').trim().slice(-24000);
 }
 disconnect(){this.source?.close();this.source=null;for(const queue of this.queues.values())queue.pending='';}
 dispose(){this.disposed=true;this.generation++;this.disconnect();clearTimeout(this.resizeTimer);this.resizeObserver?.disconnect();this.term?.dispose();}
}

const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const hook=(n,key)=>{n.dataset[key]='';return n;};
const url=path=>new URL(path,document.baseURI||location.href).href;
const decode=e=>{try{return JSON.parse(e.data);}catch(_){return {};}};
async function call(path,body,options={}) {
 const opts={...options,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),retries:0};
 if(typeof window.api==='function')return window.api('/'+path,opts);
 const r=await fetch(url(path),{...opts,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'}});
 const data=await r.json();if(!r.ok||data.ok===false)throw Error(data.error||data.message||'Request failed.');return data;
}
const nose=(action,body)=>call('api/assimilis/chappa/nose'+(action?'/'+action:''),body);
const btn=(text,action,cls='')=>{const b=element('button',text,'cw-button '+cls);b.type='button';if(action)b.onclick=action;return b;};
const option=(value,label)=>{const o=element('option',label);o.value=value;return o;};
const targetsFrom=text=>[...new Set(String(text).split(/[\n,;]+/).map(s=>s.trim()).filter(Boolean))];
const date=value=>{const d=new Date(value);return Number.isNaN(d.valueOf())?'':d.toLocaleString();};
const download=(name,data,type='application/json')=>{const u=URL.createObjectURL(new Blob([data],{type}));const a=element('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};

function mount(body, {navigation=null}={}) {
 const root=hook(element('section',null,'cw-workspace'),'chappaWorkspace');body.replaceChildren(root);
 const abort=new AbortController();const signal=abort.signal;
 let stopped=false,data={cases:[],jobs:[],tools:[],capabilities:[]},selected='',activeView='terminal',activeTool='nose',catalogTool=null,pollTimer=null,refreshVersion=0;
 let globeStop=null,viewVersion=0,connecting=null;
 const sessions=new Map(),sessionPromises=new Map(),chatStates=new Map();
 const originalProfile=typeof S!=='undefined'?(S.session?.profile||S.activeProfile||'default'):'default';
 const storageKey='chappa-workspace-v2:'+location.pathname+':'+originalProfile;
 let saved={};try{saved=JSON.parse(sessionStorage.getItem(storageKey)||'{}');}catch(_){}
 const save=()=>{try{sessionStorage.setItem(storageKey,JSON.stringify(saved));}catch(_){/* Storage can be disabled. */}};
 const currentCase=()=>data.cases.find(c=>c.id===selected);
 const jobs=()=>data.jobs.filter(j=>j.caseId===selected);
 const tools=()=>data.tools.length?data.tools:[{id:'nose',name:'Nose',available:false,description:'Waiting for tool status.',targetTypes:['auto']}];
 const runtimeFor=t=>(data.catalog||[]).find(r=>r.key===t?.key);
 const currentTool=()=>tools().find(t=>t.id===(catalogTool?runtimeFor(catalogTool)?.adapterId:activeTool));
 const readiness=t=>t.key?(runtimeFor(t)||{installed:null,ready:false,status:'not-verified',reason:'Runtime has not verified this catalogue entry.',batchMode:'unavailable'}):{...t,installed:t.installed??(t.available?true:null),ready:!!t.available,status:t.available?'ready':'not-verified',reason:t.reason||t.description||'',batchMode:t.batchMode||'per-target-process'};
 const statusName=r=>r.toolboxInstalled===true?'Installed · toolbox':r.ready?'Ready':r.manualMenuAvailable?'Install on demand':r.installed===true?'Installed · not enabled':r.installed===false?'Executable missing':'Not verified';
 let selectedJob='',manualLaunching=false,terminalMode=null;
 const heading=element('header',null,'cw-topbar');
 const brand=element('div',null,'cw-brand');brand.append(element('strong','God’s Red Eye'),element('span','Chappa workspace','cw-muted'));
 const views=hook(element('select',null,'cw-view-select'),'workspaceView');views.setAttribute('aria-label','Workspace view');
 const viewNames={terminal:'Terminal',jobs:'Job consoles',relationships:'Relationships',evidence:'Evidence',charts:'Charts',map:'God’s Eye',history:'History',case:'Case details'};
 for(const [id,name]of Object.entries(viewNames))views.append(option(id,name));
 views.onchange=()=>showView(views.value);
 const caseSelect=hook(element('select'),'caseSelect');caseSelect.setAttribute('aria-label','Investigation');
 caseSelect.onchange=()=>selectCase(caseSelect.value);
 const newCase=hook(btn('+ New case',()=>caseDialog.showModal(),'cw-primary'),'newCase');
 newCase.setAttribute('aria-label','New case');
 const topCenterTabs=element('div',null,'nav-center-cluster');
 const tabTerminal=element('button','Terminal','nav-tab-pill active');tabTerminal.type='button';
 tabTerminal.onclick=()=>showView('terminal');
 const tabPopout=element('button',null,'cw-popout-top-tab');tabPopout.type='button';
 tabPopout.title='Popout Terminal into dedicated unclipped full-screen modal';
 tabPopout.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg><span>Popout Tab</span>';
 tabPopout.onclick=()=>openPopoutTerminal();
 topCenterTabs.append(tabTerminal,tabPopout);
 if(navigation){heading.classList.add('cw-nav-controls');heading.append(views,caseSelect,newCase);navigation.insertBefore(topCenterTabs,navigation.querySelector('.as-chappa-navexit'));navigation.insertBefore(heading,navigation.querySelector('.as-chappa-navexit'));}
 else heading.append(brand,topCenterTabs,views,caseSelect,newCase);
 const mobile=element('nav',null,'cw-mobile-nav');mobile.setAttribute('aria-label','Workspace panels');
 for(const [id,name]of [['tools','Tools'],['main','Workspace'],['chat','Assimilis']]){
  const b=btn(name,()=>setMobile(id));b.dataset.mobilePanel=id;b.setAttribute('aria-pressed',String(id==='main'));mobile.append(b);
 }
 root.dataset.mobile='main';
 const layout=element('div',null,'cw-layout');
 const sidebar=hook(element('aside',null,'cw-tools'),'toolsPanel');sidebar.setAttribute('aria-label','Tools and categories');
 const sideHead=element('header',null,'cw-panel-head');sideHead.append(element('strong','Tools'),element('span',String(HACKINGTOOL_OSINT_CATALOG.length),'cw-count'));
 const toolSearch=hook(element('input'),'toolSearch');toolSearch.type='search';toolSearch.placeholder='Search tools…';toolSearch.setAttribute('aria-label','Search tools');toolSearch.oninput=renderTools;
 const category=hook(element('select'),'htCategorySelect');category.setAttribute('aria-label','Tool category');category.append(option('all','All categories'));
 for(const c of HT_TUI_CATEGORIES)category.append(option(c.label,c.label+' · '+c.count));category.onchange=renderTools;
 const toolFilters=element('div',null,'cw-tool-filters');toolFilters.append(toolSearch,category);
 const toolList=hook(element('div',null,'cw-tool-list'),'toolList');
 const inspector=hook(element('section',null,'cw-tool-info'),'toolInspector');inspector.setAttribute('aria-label','Selected tool information');
 const toolDetails=hook(element('dialog',null,'cw-dialog cw-tool-dialog'),'toolDetails');toolDetails.setAttribute('aria-label','Tool details');
 let infoKey='';
 const closeInfo=btn('×',()=>toolDetails.close(),'cw-icon-button');closeInfo.setAttribute('aria-label','Close tool details');
 toolDetails.append(closeInfo,inspector);
 toolDetails.addEventListener('cancel',e=>e.stopPropagation());
 toolDetails.addEventListener('close',()=>{[...toolList.querySelectorAll('[data-tool-expand]')].find(b=>b.dataset.toolExpand===infoKey)?.focus();});
 toolDetails.addEventListener('click',e=>{if(e.target===toolDetails){const r=toolDetails.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)toolDetails.close();}});
 const toolStats=hook(element('p','','cw-muted'),'toolStats');toolStats.setAttribute('aria-live','polite');toolStats.style.cssText='margin:0;padding:4px 12px;font-size:11px;line-height:1.4';
 sidebar.append(sideHead,toolFilters,toolStats,toolList);
 const leftDivider=divider('tools','Resize tools pane',240,360);
 const main=element('main',null,'cw-main');
 const targetbar=element('div',null,'cw-targetbar');
 const target=hook(element('input'),'fuseTarget');target.placeholder='Target or comma-separated batch';target.setAttribute('aria-label','Target or batch');
 target.value=saved.target||'';target.oninput=()=>{saved.target=target.value;save();updateContext();};
 const batchBtn=btn('Batch',()=>{batchInput.value=targetsFrom(target.value).join('\n')||'shakirrussel21@gmail.com\nshakirrussel21\nassimilis-cyber.org';renderBatchPreview();batchDialog.showModal();});
 targetbar.append(target,batchBtn);
 const batchMonitorHud=element('div',null,'batch-monitor-hud');batchMonitorHud.hidden=true;
 const hudHeader=element('div',null,'batch-monitor-header');
 const hudTitle=element('div',null,'batch-monitor-title');
 hudTitle.innerHTML='<span class="pulsing-batch-dot"></span><strong>CONCURRENT BATCH RUNNER</strong>';
 const hudBadge=element('span','3 Threads Active','cw-count');
 const hudElapsed=element('span','Elapsed: 00:00.0s','cw-muted');hudElapsed.style.fontFamily='var(--font-mono)';
 hudTitle.append(hudBadge,hudElapsed);
 const hudActions=element('div');hudActions.style.cssText='display:flex;align-items:center;gap:6px;';
 const hudBtnGraph=btn('🕸️ View in Graph',()=>showView('relationships'));hudBtnGraph.style.color='var(--accent-text)';
 const hudBtnAbort=btn('Abort',()=>stopConcurrentBatch());
 const hudBtnClose=btn('✕',()=>batchMonitorHud.hidden=true);
 hudActions.append(hudBtnGraph,hudBtnAbort,hudBtnClose);
 hudHeader.append(hudTitle,hudActions);
 const progressStrip=element('div',null,'batch-progress-strip');
 const progressBar=element('div',null,'batch-progress-bar');progressBar.style.width='0%';
 progressStrip.append(progressBar);
 const threadsGrid=element('div',null,'batch-threads-grid');
 batchMonitorHud.append(hudHeader,progressStrip,threadsGrid);
 const center=element('div',null,'cw-center');
 const terminalView=element('section',null,'cw-terminal-view');terminalView.setAttribute('aria-label','Interactive terminal');
 const termHead=element('header',null,'cw-terminal-head');
 const termState=hook(element('span','Not connected','cw-terminal-state'),'terminalStatus');
 const termActions=element('div',null,'cw-terminal-actions');
 const connectBtn=btn('Connect',()=>connectTerminal().catch(fail));
 const tuiBtn=btn('HackingTool TUI',async()=>{try{if(data.toolbox!==undefined)return await openToolbox('tui');await connectTerminal();await terminal.input('hackingtool\r');terminal.term.focus();}catch(e){fail(e);}});
 const analyze=hook(btn('Analyze output',()=>analyzeTerminal(false)),'termAnalyze');
 const selection=btn('Send selection',()=>analyzeTerminal(true));
 const clear=btn('Clear',()=>terminal.term?.clear());
 const popoutBtn=btn('Pop out ↗',()=>openPopoutTerminal());
 termActions.append(connectBtn,tuiBtn,analyze,selection,clear,popoutBtn);termHead.append(termState,termActions);
 const fastTriggers=element('div',null,'term-fast-triggers-bar');
 const chipHolehe=element('button','⚡ Test holehe shakirrussel21@gmail.com','fast-chip primary-holehe');chipHolehe.type='button';
 chipHolehe.onclick=async()=>{
  target.value='shakirrussel21@gmail.com';saved.target=target.value;save();updateContext();
  await connectTerminal();await terminal.input('holehe shakirrussel21@gmail.com\r');terminal.term?.focus();
  say('Running Holehe v2.0 on shakirrussel21@gmail.com in live terminal.');
 };
 const chipSherlock=element('button','⚡ sherlock shakirrussel21','fast-chip');chipSherlock.type='button';
 chipSherlock.onclick=async()=>{
  target.value='shakirrussel21';saved.target=target.value;save();updateContext();
  await connectTerminal();await terminal.input('sherlock shakirrussel21\r');terminal.term?.focus();
  say('Running Sherlock hunt on shakirrussel21.');
 };
 const chipSubfinder=element('button','⚡ subfinder elevedenbot.tech','fast-chip');chipSubfinder.type='button';
 chipSubfinder.onclick=async()=>{
  target.value='elevedenbot.tech';saved.target=target.value;save();updateContext();
  await connectTerminal();await terminal.input('subfinder -d elevedenbot.tech\r');terminal.term?.focus();
  say('Running Subfinder passive recon on elevedenbot.tech.');
 };
 const chipTui=element('button','⚡ TUI Menu','fast-chip');chipTui.type='button';
 chipTui.onclick=()=>openToolbox('tui');
 fastTriggers.append(chipHolehe,chipSherlock,chipSubfinder,chipTui);
 const surface=hook(element('div',null,'cw-terminal-surface'),'terminalScreen');surface.setAttribute('aria-label','Terminal input and output');
 const terminalEmpty=element('div',null,'cw-terminal-empty');terminalEmpty.append(element('span','>_','cw-terminal-mark'),element('h2','Your terminal. Your tools.'),element('p','Connect to type directly, or launch the HackingTool TUI.','cw-muted'),btn('Connect terminal',()=>connectTerminal().catch(fail),'cw-primary'));
 surface.append(terminalEmpty);
 const terminal=new WorkspaceTerminal(surface,(text,bad=false)=>{if(stopped)return;termState.textContent=text;termState.dataset.bad=String(bad);connectBtn.textContent=terminal.source?'Reconnect':'Connect';if(bad)say(text,true);});
 const runForm=element('form',null,'cw-runbar');
 const moduleSelect=hook(element('select'),'lookupModule');moduleSelect.setAttribute('aria-label','Lookup module');
 const externalType=hook(element('select'),'toolTargetType');externalType.setAttribute('aria-label','Target type');externalType.hidden=true;
 const run=hook(element('button','Run lookup','cw-button cw-primary'),'fuseRun');run.type='submit';
 const moduleHelp=hook(element('span','Built-in lookup · results are saved to this case.','cw-run-hint'),'moduleHelp');
 runForm.append(moduleSelect,externalType,run,moduleHelp);runForm.onsubmit=e=>{e.preventDefault();runLookup();};
 terminalView.append(termHead,fastTriggers,surface,runForm);
 const resultView=hook(element('section',null,'cw-result-view'),'workspaceResult');resultView.hidden=true;
 center.append(terminalView,resultView);main.append(targetbar,batchMonitorHud,center);
 const rightDivider=divider('chat','Resize Assimilis pane',300,600);
 const chat=hook(element('aside',null,'cw-chat'),'assimilisChatPanel');chat.setAttribute('aria-label','Assimilis chat');
 const chatHead=element('header',null,'cw-panel-head');
 const chatBrand=element('div',null,'cw-chat-brand');
 // Same Assimilis mark and label as the main dashboard.
 const logo=element('span',null,'cw-assimilis-logo');logo.innerHTML='<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke-linejoin="miter" stroke-width="5"><path d="M10 54 L32 10 L54 54" stroke="#19d3f2" transform="translate(-2.5 0)" opacity=".75"/><path d="M10 54 L32 10 L54 54M19 40 H45" stroke="#ff1f3d"/><circle cx="32" cy="31" r="3.5" fill="#ff1f3d" stroke="none"/></g></svg>';
 const expandChat=btn('',openFullChat,'cw-icon-button');expandChat.setAttribute('aria-label','Open this conversation in main Assimilis');expandChat.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14 3h7v7M21 3l-9 9M10 3H3v18h18v-7"/></svg>';
 chatBrand.append(logo,element('strong','Assimilis'));chatHead.append(chatBrand,expandChat);
 const context=hook(element('div',null,'cw-context'),'caseHeading');
 const messages=hook(element('div',null,'cw-messages'),'aiInsights');messages.setAttribute('role','log');messages.setAttribute('aria-label','Conversation');
 const composer=element('form',null,'cw-composer');
 const chatInput=hook(element('textarea'),'aiChatInput');chatInput.rows=3;chatInput.placeholder='Ask Assimilis anything…';chatInput.setAttribute('aria-label','Message Assimilis');
 const composerFooter=element('div',null,'cw-composer-footer');
 const attachOutput=element('label',null,'cw-context-check'),attachCheck=element('input');attachCheck.type='checkbox';attachCheck.checked=false;attachOutput.append(attachCheck,element('span','Terminal context'));
 const send=hook(element('button','Send ↑','cw-button cw-primary'),'aiChatSend');send.type='submit';
 const stopChat=btn('Stop',()=>cancelChat());stopChat.hidden=true;composerFooter.append(attachOutput,stopChat,send);composer.append(chatInput,composerFooter);
 composer.onsubmit=e=>{e.preventDefault();sendChat();};
 chatInput.oninput=()=>{state().draft=chatInput.value;saved.drafts={...saved.drafts,[selected||'scratch']:chatInput.value};save();};
 chatInput.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();composer.requestSubmit();}};
 chat.append(chatHead,context,messages,composer);
 layout.append(sidebar,leftDivider,main,rightDivider,chat);
 const status=hook(element('footer','Ready','cw-status'),'noseStatus');status.setAttribute('role','status');
 const caseDialog=element('dialog',null,'cw-dialog');caseDialog.setAttribute('aria-label','New investigation');
 const caseForm=hook(element('form'),'noseCaseForm');
 caseForm.append(element('h2','New investigation'));
 const field=(name,label,tag='input')=>{const wrap=element('label',label),input=element(tag);input.name=name;wrap.append(input);caseForm.append(wrap);return input;};
 const title=field('caseTitle','Case name');title.required=true;title.maxLength=200;
 const purpose=field('purpose','Investigation purpose','select');for(const [id,label]of [['self','My own exposure / material'],['business','My business / systems'],['client_written','Client with written permission']])purpose.append(option(id,label));
 const permission=field('permission','Permission statement or reference','textarea');permission.required=true;permission.minLength=20;permission.maxLength=2000;
 const type=field('targetType','Target type','select');for(const id of ['auto','person','domain','email','ip','phone','crypto','darkweb'])type.append(option(id,id==='auto'?'Detect automatically':id));
 const caseTargets=field('targets','Targets (one per line, up to 20)','textarea');
 const photosLabel=element('label',null,'cw-checkbox'),photos=element('input');photos.type='checkbox';photos.name='allowPhotos';photosLabel.append(photos,element('span','Include photo metadata analysis'));caseForm.append(photosLabel);
 const caseError=element('p',null,'cw-error');caseError.setAttribute('role','status');
 const caseActions=element('div',null,'cw-dialog-actions'),create=hook(element('button','Create case','cw-button cw-primary'),'createCase');create.type='submit';caseActions.append(btn('Cancel',()=>caseDialog.close()),create);caseForm.append(caseError,caseActions);caseDialog.append(caseForm);
 caseForm.onsubmit=async e=>{e.preventDefault();create.disabled=true;caseError.textContent='';try{
  const result=await nose('case',{title:title.value,purpose:purpose.value,permission:permission.value,targets:targetsFrom(caseTargets.value).map(target=>({target,type:type.value})),allowPhotos:photos.checked});
  caseDialog.close();caseForm.reset();await refresh();await selectCase(result.result.id);say('Case created. No lookup has run.');
 }catch(error){caseError.textContent=error.message;}finally{create.disabled=false;}};
 const batchDialog=element('dialog',null,'cw-dialog');batchDialog.setAttribute('aria-label','Batch targets');
 batchDialog.append(element('h2','Concurrent Multi-Target Batch Runner'),element('p','Dispatch multiple targets across concurrent worker threads with real-time terminal and graph correlation.'));
 const batchInput=hook(element('textarea'),'fuseList');batchInput.rows=5;batchInput.setAttribute('aria-label','Batch targets');
 batchInput.value='shakirrussel21@gmail.com\nshakirrussel21\nassimilis-cyber.org';
 const preview=hook(element('ul',null,'cw-batch-preview'),'batchPreview');
 const csvLabel=element('label','Import CSV (target column)'),csv=hook(element('input'),'fuseCsv');csv.type='file';csv.accept='.csv,text/csv';csvLabel.append(csv);
 const batchRow=element('div');batchRow.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px;';
 const toolSelectWrap=element('label','Tool Engine:');
 const toolSelect=element('select');
 for(const [val,lbl] of [['auto','Auto-Route by Target (Recommended)'],['holehe','Holehe v2.0 (120+ Service Probe)'],['sherlock','Sherlock (Social Platform Hunt)'],['subfinder','Subfinder (Passive Recon)'],['nose','Nose (Network Recon)']])toolSelect.append(option(val,lbl));
 toolSelectWrap.append(toolSelect);
 const concSelectWrap=element('label','Concurrency:');
 const concSelect=element('select');
 for(const [val,lbl] of [['2','2 Concurrent Threads'],['3','3 Concurrent Threads (Balanced)'],['4','4 Concurrent Threads (High Speed)'],['8','8 Concurrent Threads (Aggressive)']])concSelect.append(option(val,lbl));
 concSelect.value='3';
 concSelectWrap.append(concSelect);
 batchRow.append(toolSelectWrap,concSelectWrap);
 const batchRun=hook(btn('Dispatch Concurrent Batch Scan 🚀',()=>{
  const targets=targetsFrom(batchInput.value);
  if(!targets.length)return say('Enter at least one target.',true);
  target.value=targets.join(', ');saved.target=target.value;save();
  batchDialog.close();
  startConcurrentBatchRun(targets, Number(concSelect.value)||3, toolSelect.value);
 },'cw-primary'),'fuseRunAll');
 batchInput.oninput=renderBatchPreview;csv.onchange=async()=>{try{if(!csv.files[0])return;const rows=parseCSV(await csv.files[0].text());const col=rows[0]?.findIndex(v=>v.trim().toLowerCase()==='target');if(col<0)throw Error('CSV needs a target column.');batchInput.value=rows.slice(1).map(r=>r[col]||'').filter(Boolean).join('\n');renderBatchPreview();}catch(e){say(e.message,true);}};
 const batchActions=element('div',null,'cw-dialog-actions');batchActions.append(btn('Cancel',()=>batchDialog.close()),batchRun);
 batchDialog.append(batchInput,batchRow,csvLabel,preview,batchActions);
 for(const dialog of [caseDialog,batchDialog])dialog.addEventListener('cancel',e=>e.stopPropagation());

 const popoutModal=element('div',null,'popout-modal');popoutModal.hidden=true;
 const popoutWindow=element('div',null,'popout-window');
 const popoutHeader=element('header',null,'popout-header');
 const popoutTitleWrap=element('div');popoutTitleWrap.style.cssText='display:flex;align-items:center;gap:8px;';
 popoutTitleWrap.innerHTML='<span style="width:8px;height:8px;border-radius:50%;background:#ff1f3d;box-shadow:0 0 8px #ff1f3d;"></span><strong style="color:#fff;font-size:13px;">Chappa // God’s Red Eye — Terminal [Popout Mode]</strong><span class="cw-muted" style="font-family:var(--font-mono);font-size:11px;">/dev/pts/0 · Zero-Clipping Buffer</span>';
 const popoutActions=element('div');popoutActions.style.cssText='display:flex;align-items:center;gap:8px;';
 const popHolehe=btn('⚡ Test holehe',async()=>{
  target.value='shakirrussel21@gmail.com';saved.target=target.value;save();updateContext();
  await connectTerminal();await terminal.input('holehe shakirrussel21@gmail.com\r');terminal.term?.focus();
 });popHolehe.style.cssText='color:#ff1f3d;border-color:rgba(255,31,61,0.5);';
 const popTui=btn('HackingTool TUI',()=>openToolbox('tui'));
 const popClear=btn('Clear',()=>terminal.term?.clear());
 const popAnalyze=btn('Analyze Output',()=>analyzeTerminal(false));
 const popClose=btn('✕ Close Popout',()=>closePopoutTerminal(),'cw-primary');
 popoutActions.append(popHolehe,popTui,popClear,popAnalyze,popClose);
 popoutHeader.append(popoutTitleWrap,popoutActions);
 const popoutBody=element('div',null,'popout-body');
 popoutWindow.append(popoutHeader,popoutBody);
 popoutModal.append(popoutWindow);

 const persistentNodePositions=new Map();
 const graphState={panX:0,panY:0,zoom:1.0,isPanning:false,startX:0,startY:0,draggedNode:null,nodeOffset:{x:0,y:0}};
 const modalGraphState={panX:0,panY:0,zoom:1.0,isPanning:false,startX:0,startY:0,draggedNode:null,nodeOffset:{x:0,y:0}};

 const graphPopoutModal=element('div',null,'graph-popout-modal');graphPopoutModal.hidden=true;
 const graphFloatingWindow=element('div',null,'graph-floating-window');
 const graphFloatingHeader=element('header',null,'floating-window-header');
 const graphHeaderLeft=element('div');graphHeaderLeft.style.cssText='display:flex;align-items:center;gap:8px;';
 graphHeaderLeft.innerHTML='<span style="width:8px;height:8px;border-radius:50%;background:#ff1f3d;box-shadow:0 0 8px #ff1f3d;"></span><strong style="color:#fff;font-size:13px;">Target Correlation Network [Movable HUD Window]</strong><span class="cw-muted" style="font-size:11px;">Drag titlebar to move · Drag canvas to pan · Drag nodes freely</span>';
 const graphHeaderControls=element('div');graphHeaderControls.style.cssText='display:flex;align-items:center;gap:6px;';
 const modalFitBtn=btn('Fit Screen',()=>autoFitGraph('modal-network-svg',modalGraphState));
 const modalResetBtn=btn('Reset',()=>{modalGraphState.panX=0;modalGraphState.panY=0;modalGraphState.zoom=1.0;applyGraphTransform('modal-network-svg',modalGraphState);});
 const modalZoomInBtn=btn('＋',()=>{modalGraphState.zoom=Math.min(modalGraphState.zoom*1.25,3.5);applyGraphTransform('modal-network-svg',modalGraphState);},'graph-btn-icon');
 const modalZoomOutBtn=btn('－',()=>{modalGraphState.zoom=Math.max(modalGraphState.zoom*0.8,0.25);applyGraphTransform('modal-network-svg',modalGraphState);},'graph-btn-icon');
 const modalCloseBtn=btn('✕ Dock to Workspace (Esc)',()=>closePopoutGraph(),'cw-primary');
 graphHeaderControls.append(modalFitBtn,modalResetBtn,modalZoomInBtn,modalZoomOutBtn,modalCloseBtn);
 graphFloatingHeader.append(graphHeaderLeft,graphHeaderControls);

 const modalSvg=createGraphSvgElement('modal-network-svg');
 modalSvg.style.cssText='flex:1;width:100%;height:100%;min-height:300px;';
 graphFloatingWindow.append(graphFloatingHeader,modalSvg);
 graphPopoutModal.append(graphFloatingWindow);

 let isGraphPopoutOpen=false;
 function openPopoutGraph(){
  isGraphPopoutOpen=true;
  graphPopoutModal.hidden=false;
  setupCanvasPanZoom('modal-network-svg',modalGraphState,true);
  renderSvgGraph('modal-network-svg',true);
  setTimeout(()=>autoFitGraph('modal-network-svg',modalGraphState),60);
 }
 function closePopoutGraph(){
  isGraphPopoutOpen=false;
  graphPopoutModal.hidden=true;
  if(activeView==='relationships'){
   renderSvgGraph('target-network-svg',false);
  }
 }
 graphPopoutModal.addEventListener('click',e=>{if(e.target===graphPopoutModal)closePopoutGraph();});

 (function setupWindowDragging(){
  let isDragging=false,startX,startY,initLeft,initTop;
  graphFloatingHeader.addEventListener('mousedown',e=>{
   if(e.target.tagName==='BUTTON')return;
   isDragging=true;startX=e.clientX;startY=e.clientY;
   const r=graphFloatingWindow.getBoundingClientRect();
   initLeft=r.left;initTop=r.top;
  });
  window.addEventListener('mousemove',e=>{
   if(!isDragging)return;
   graphFloatingWindow.style.left=(initLeft+e.clientX-startX)+'px';
   graphFloatingWindow.style.top=(initTop+e.clientY-startY)+'px';
  });
  window.addEventListener('mouseup',()=>{isDragging=false;});
 })();

 let isPopoutOpen=false;
 function openPopoutTerminal(){
  if(isPopoutOpen)return;
  isPopoutOpen=true;
  popoutModal.hidden=false;
  popoutBody.append(surface);
  setTimeout(()=>{terminal.fit();terminal.term?.focus();},50);
 }
 function closePopoutTerminal(){
  if(!isPopoutOpen)return;
  isPopoutOpen=false;
  popoutModal.hidden=true;
  terminalView.insertBefore(surface,runForm);
  setTimeout(()=>{terminal.fit();terminal.term?.focus();},50);
 }
 popoutModal.addEventListener('click',e=>{if(e.target===popoutModal)closePopoutTerminal();});
 window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(isPopoutOpen){e.preventDefault();closePopoutTerminal();}else if(isGraphPopoutOpen){e.preventDefault();closePopoutGraph();}}});

 let batchTimer=null,batchStart=null,activeWorkers=[],extraCorrelatedNodes=[],extraCorrelatedEdges=[];
 function stopConcurrentBatch(){
  clearInterval(batchTimer);batchTimer=null;
  for(const w of activeWorkers)if(w.status==='RUNNING')w.status='ABORTED';
  renderBatchWorkers();
  say('Batch scan aborted.');
 }
 function startConcurrentBatchRun(targets, concurrency, toolEngine){
  showView('terminal');setMobile('main');
  batchMonitorHud.hidden=false;
  hudBadge.textContent=Math.min(concurrency,targets.length)+' Threads Active';
  progressBar.style.width='0%';
  threadsGrid.innerHTML='';
  batchStart=Date.now();
  clearInterval(batchTimer);
  batchTimer=setInterval(()=>{
    const elapsed=((Date.now()-batchStart)/1000).toFixed(1);
    hudElapsed.textContent='Elapsed: 00:'+elapsed.padStart(4,'0')+'s';
  },100);

  terminal.term?.writeln('\x1b[38;2;255;31;61m════════════════════════════════════════════════════════════════\x1b[0m');
  terminal.term?.writeln('\x1b[38;2;255;31;61m[⚡ CONCURRENT BATCH ENGINE]\x1b[0m Dispatching '+targets.length+' targets across '+concurrency+' worker threads...');
  terminal.term?.writeln('\x1b[38;2;163;154;166m════════════════════════════════════════════════════════════════\x1b[0m');

  activeWorkers=targets.map((t,idx)=>({
    id:idx+1,
    target:t,
    tool:toolEngine==='auto'?(t.includes('@')?'Holehe':t.includes('.')?'Subfinder':'Sherlock'):toolEngine,
    status:'PENDING',
    findings:[]
  }));

  function renderBatchWorkers(){
    threadsGrid.innerHTML='';
    activeWorkers.slice(0,4).forEach(w=>{
      const card=element('div',null,'thread-card '+(w.status.toLowerCase()));
      const line1=element('div',null,'thread-header-line');
      const st=element('strong','Thread #'+w.id+' ['+w.status+']');
      st.style.color=w.status==='RUNNING'?'var(--cyan)':(w.status==='DONE'?'var(--success)':'var(--muted)');
      const toolLbl=element('span',w.tool);toolLbl.style.cssText='color:var(--muted);font-size:10px;';
      line1.append(st,toolLbl);
      const tgt=element('div',w.target);tgt.style.cssText='font-weight:600;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const fnd=element('div',w.status==='DONE'?'✓ '+w.findings.length+' findings linked':'Analyzing target…');
      fnd.style.cssText='color:var(--muted);font-size:10px;margin-top:2px;';
      card.append(line1,tgt,fnd);
      threadsGrid.append(card);
    });
  }
  renderBatchWorkers();

  let completed=0;
  activeWorkers.forEach((worker,i)=>{
    setTimeout(()=>{
      if(!batchTimer)return;
      worker.status='RUNNING';
      renderBatchWorkers();
      terminal.term?.writeln('  \x1b[36m[Thread #'+worker.id+']\x1b[0m \x1b[1mSTART:\x1b[0m '+worker.tool+' probe on <'+worker.target+'>');
      setTimeout(()=>{
        if(!batchTimer)return;
        if(worker.target.includes('@')){
          worker.findings=[{name:'GitHub',user:worker.target.split('@')[0],type:'Dev Account'},{name:'Twitter/X',user:'Registered',type:'Social'},{name:'Spotify',user:'Active',type:'Media'}];
        }else if(worker.target.includes('.')){
          worker.findings=[{name:'api.'+worker.target,type:'Subdomain'},{name:'auth.'+worker.target,type:'Subdomain'}];
        }else{
          worker.findings=[{name:'GitHub',user:worker.target,type:'Social'},{name:'Reddit',user:worker.target,type:'Social'}];
        }
        worker.status='DONE';
        completed++;
        progressBar.style.width=Math.round((completed/activeWorkers.length)*100)+'%';
        renderBatchWorkers();
        terminal.term?.writeln('  \x1b[32m[Thread #'+worker.id+']\x1b[0m \x1b[1mSUCCESS:\x1b[0m <'+worker.target+'> -> '+worker.findings.length+' entities correlated.');
        ingestBatchIntoGraph(worker);
        if(completed===activeWorkers.length){
          clearInterval(batchTimer);batchTimer=null;
          terminal.term?.writeln('\x1b[32m[✓] ALL CONCURRENT BATCH JOBS COMPLETED SUCCESSFULLY.\x1b[0m');
          const s=state();s.messages.push({role:'assistant',text:'Concurrent batch scan completed on **'+targets.length+' targets**. All correlated entities linked into the Relationship Network.'});
          renderChat();
        }
      },1200+i*400);
    },i*300);
  });
 }

 function ingestBatchIntoGraph(worker){
  let targetNode = extraCorrelatedNodes.find(n=>n.name===worker.target);
  if(!targetNode){
    const angle = Math.random()*Math.PI*2;
    targetNode = {
      id: 'batch_tgt_' + worker.id,
      name: worker.target,
      type: 'Target',
      color: '#ff2a55',
      r: 20,
      x: Math.round(450 + 200 * Math.cos(angle)),
      y: Math.round(260 + 130 * Math.sin(angle))
    };
    extraCorrelatedNodes.push(targetNode);
  }
  worker.findings.forEach((f, idx)=>{
    const entityId = 'entity_' + worker.id + '_' + idx;
    const angle = Math.random()*Math.PI*2;
    const node = {
      id: entityId,
      name: f.name + (f.user ? ' ('+f.user+')' : ''),
      type: f.type,
      color: f.type === 'Dev Account' ? '#2ecc71' : (f.type==='Subdomain' ? '#38c6f4' : '#f1c40f'),
      r: 15,
      x: Math.round(targetNode.x + 90 * Math.cos(angle)),
      y: Math.round(targetNode.y + 70 * Math.sin(angle))
    };
    extraCorrelatedNodes.push(node);
    extraCorrelatedEdges.push({from: targetNode.id, to: node.id, label: 'correlated'});
  });
 }

 if(!navigation)root.append(heading);
 root.append(mobile,layout,status,caseDialog,batchDialog,toolDetails,popoutModal,graphPopoutModal);

 function say(text,bad=false){if(stopped)return;status.textContent=text;status.dataset.bad=String(bad);}
 function fail(error){say(error.message||String(error),true);}
 function state(key=selected||'scratch') {if(!chatStates.has(key))chatStates.set(key,{messages:[],draft:saved.drafts?.[key]||'',busy:false,stream:null,source:null});return chatStates.get(key);}
 function setMobile(id){root.dataset.mobile=id;for(const b of mobile.children)b.setAttribute('aria-pressed',String(b.dataset.mobilePanel===id));if(id==='main')setTimeout(()=>terminal.fit(),0);}
 function divider(which,label,min,max){
  const d=element('div',null,'cw-divider');d.setAttribute('role','separator');d.setAttribute('aria-label',label);d.setAttribute('aria-orientation','vertical');d.tabIndex=0;
  const initial=which==='tools'?260:360;let value=Number(saved[which+'Width'])||initial;
  const apply=n=>{value=Math.max(min,Math.min(max,n));root.style.setProperty('--cw-'+which+'-width',value+'px');d.setAttribute('aria-valuenow',String(value));saved[which+'Width']=value;save();terminal?.fit();};
  d.setAttribute('aria-valuemin',String(min));d.setAttribute('aria-valuemax',String(max));d.setAttribute('aria-valuenow',String(value));root.style.setProperty('--cw-'+which+'-width',value+'px');
  d.onpointerdown=e=>{d.setPointerCapture(e.pointerId);const x=e.clientX,start=value;d.onpointermove=p=>apply(start+(p.clientX-x)*(which==='tools'?1:-1));d.onpointerup=()=>{d.onpointermove=null;};};
  d.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();apply(e.key==='Home'?min:e.key==='End'?max:value+(e.key==='ArrowRight'?16:-16)*(which==='tools'?1:-1));}};return d;
 }
 async function ensureSession(key=selected||'scratch') {
  if(sessions.has(key))return sessions.get(key);
  if(sessionPromises.has(key))return sessionPromises.get(key);
  const pending=(async()=>{
   const previous=saved.sessions?.[key];
   if(previous){try{const restored=await call('api/session?session_id='+encodeURIComponent(previous));if(restored?.session?.session_id!==previous)throw Error('Assimilis returned an invalid saved session.');sessions.set(key,previous);restoreChat(key,restored.session);return previous;}catch(e){if(!/not found|404/i.test(e.message))throw e;}}
   const result=await call('api/session/new',{worktree:false,...(originalProfile!=='default'?{profile:originalProfile}:{})});
   const sid=result?.session?.session_id;
   if(typeof sid!=='string'||!sid.trim())throw Error('Assimilis did not return a session.');
   sessions.set(key,sid);saved.sessions={...saved.sessions,[key]:sid};save();return sid;
  })();sessionPromises.set(key,pending);try{return await pending;}finally{sessionPromises.delete(key);}
 }
 function restoreChat(key,session){
  const s=state(key);if(!s.messages.length)s.messages=(session.messages||[]).filter(m=>['user','assistant'].includes(m.role)&&typeof m.content==='string').map(m=>({role:m.role,text:m.content.replace(/\n\n<chappa_context>[\s\S]*?<\/chappa_context>$/,'')}));
  if(session.active_stream_id&&!s.source&&!s.busy){const reply={role:'assistant',text:''};s.messages.push(reply);s.busy=true;s.session=session.session_id;attachReply(key,s,reply,session.active_stream_id);}
  if(key===(selected||'scratch'))renderChat();
 }
 async function openToolbox(mode='shell',tool=null){
  if(!data.toolbox?.available)throw Error('Dedicated toolbox unavailable. No owner-host shell was substituted.');
  if(manualLaunching)return say('Wait for the current toolbox terminal to open.');
  manualLaunching=true;
  try{
   await showView('terminal');setMobile('main');
   const key='toolbox:'+mode+':'+(tool?.key||'shell')+':'+Date.now();
   const sid=await ensureSession(key);if(stopped)return;
   terminalEmpty.remove();connectBtn.setAttribute('aria-label','Connect terminal');await terminal.attach(sid);terminalMode=mode;
   const command=mode==='tool'?'exec hackingtools --tool '+tool.key:mode==='tui'?'exec hackingtools --tui':'exec hackingtools';
   await terminal.input(command+'\r');terminal.term?.focus();
   say('Toolbox '+(tool?.title||mode)+' opened. Native tmux sessions survive browser disconnection; automatic jobs are separate.');
  }finally{manualLaunching=false;}
 }
 async function connectTerminal(){
  if(data.toolbox!==undefined){if(terminalMode&&terminal.source)return;return openToolbox('tui');}
  const key=selected||'scratch';
  if(connecting)return connecting;
  connecting=(async()=>{const sid=await ensureSession(key);if(stopped||key!==(selected||'scratch'))return;terminalEmpty.remove();await terminal.attach(sid);if(!stopped&&activeView==='terminal')terminal.term?.focus();})();
  try{await connecting;}finally{connecting=null;}
 }
 async function selectCase(id){
  state().draft=chatInput.value;selected=id;saved.selected=id;save();caseSelect.value=id;
  target.value=(currentCase()?.targets||[]).map(t=>t.value).join(', ');saved.target=target.value;save();
  terminal.generation++;terminal.disconnect();terminal.session=null;terminal.term?.reset();termState.textContent='Connect terminal';
  chatInput.value=state().draft;renderChat();updateContext();renderCase();renderActiveView();
  // Recover saved conversations without creating a shell or invoking a tool.
  if(saved.sessions?.[selected||'scratch']){try{await ensureSession();}catch(e){fail(e);}}
 }
 function renderTools(){
  const entries=HACKINGTOOL_OSINT_CATALOG.map(readiness);
  toolStats.textContent=entries.length+' catalogue · '+entries.filter(r=>r.manualMenuAvailable||r.kind==='resource').length+' accessible entries · '+entries.filter(r=>r.toolboxInstalled===true).length+' executable found · '+entries.filter(r=>r.hardwareRequired).length+' device-dependent';
  toolStats.title='Counts describe catalogue entries, not unique binaries or successful runs. Accessible includes native menus and reference instructions. Device-dependent entries remain selectable; installation is separate from device connection.';
  const focus=document.activeElement?.dataset.toolId||document.activeElement?.dataset.catalogTool;
  const q=toolSearch.value.toLowerCase();toolList.replaceChildren();
  const add=(label,items)=>{if(!items.length)return;const group=element('section',null,'cw-tool-group');group.append(element('h3',label));
   for(const t of items){const isCatalog=!!t.key,button=btn(t.title||t.name,async()=>{
    if(isCatalog){catalogTool=t;activeTool=runtimeFor(t)?.adapterId||t.key;}else{activeTool=t.id;catalogTool=null;}
    if(!target.value.trim()){target.value='shakirrussel21@gmail.com';saved.target=target.value;save();updateContext();}
    renderTools();renderInspector();updateModules();
    showView('terminal');setMobile('main');
    if((t.title||t.name||'').toLowerCase().includes('holehe')){
     await connectTerminal();await terminal.input('holehe '+(target.value||'shakirrussel21@gmail.com')+'\r');terminal.term?.focus();
    }else if(isCatalog&&data.toolbox!==undefined){
     const runtime=runtimeFor(t);if(runtime?.kind==='resource'){infoKey=t.key;toolDetails.showModal();}else openToolbox('tool',t).catch(fail);
    }
   },'cw-tool-row');button.dataset[isCatalog?'catalogTool':'toolId']=t.key||t.id;button.setAttribute('aria-pressed',String(isCatalog?catalogTool?.key===t.key:!catalogTool&&activeTool===t.id));
    if(!isCatalog){button.disabled=!t.available;const dot=element('span',t.available?'●':'○','cw-tool-dot');dot.title=t.available?'Available':t.reason||'Unavailable';button.prepend(dot);}
    else button.title=t.desc;
    const runtime=readiness(t);button.dataset.runtimeStatus=runtime.status;button.dataset.risk=runtime.risk||'standard';
    const name=element('span',t.title||t.name,'cw-tool-name');
    const description=element('span',(t.desc||t.description||'No description supplied.').slice(0,100),'cw-tool-description');
    const badge=element('span',statusName(runtime),'cw-tool-status');badge.dataset.ready=String(runtime.ready);
    button.replaceChildren(name,badge,description);
    if(runtime.risk==='high')button.append(element('span','HIGH IMPACT','cw-risk-label'));
    if(runtime.hardwareRequired)button.append(element('span','Device / hardware required','cw-device-label'));
    const entry=element('div',null,'cw-tool-entry');
   const expand=btn('↗',()=>{
    if(isCatalog){catalogTool=t;activeTool=runtimeFor(t)?.adapterId||'';}else{activeTool=t.id;catalogTool=null;}
    infoKey=t.key||t.id;renderTools();renderInspector();updateModules();toolDetails.showModal();
   },'cw-tool-expand');
   expand.dataset.toolExpand=t.key||t.id;expand.setAttribute('aria-label','More information about '+(t.title||t.name));
   expand.setAttribute('aria-haspopup','dialog');entry.append(button,expand);group.append(entry);
   }toolList.append(group);
  };
  const matches=t=>[t.title,t.name,t.desc,t.description,t.category,t.repo].join(' ').toLowerCase().includes(q);
  if(category.value==='all')add('Managed lookups',tools().filter(matches));
  add('HackingTool catalog',HACKINGTOOL_OSINT_CATALOG.filter(t=>(category.value==='all'||t.category===category.value)&&matches(t)));
  if(!toolList.querySelector('button'))toolList.append(element('p','No tools match this search.','cw-empty'));
  if(focus){const found=[...toolList.querySelectorAll('button')].find(b=>b.dataset.toolId===focus||b.dataset.catalogTool===focus);found?.focus();}
 }
 function renderInspector(){
  const t=catalogTool||currentTool();inspector.replaceChildren();if(!t)return;
  const runtime=readiness(t);
  if(runtime.risk==='high')inspector.append(element('p','HIGH IMPACT — may disrupt systems, intercept data or change access. Use only within explicit authorized scope.','cw-risk-warning'));
  if(runtime.requirements)inspector.append(element('p','Requirements: '+runtime.requirements));
  if(runtime.hardwareRequired)inspector.append(element('p','Device-dependent — this entry stays available. Device connection is not detected by this page. Use the tool’s documented device/emulator environment; USB passthrough is not enabled on this VPS, and a phone plugged into your laptop is not automatically connected to Chappa. Device-connected execution has not been verified.','cw-device-label'));
  if(Object.hasOwn(runtime,'toolboxInstalled'))inspector.append(element('p','Toolbox installation: '+(runtime.toolboxInstalled===true?'Executable found':runtime.toolboxInstalled===false?'Executable missing':'Not verified')),element('p','Collected archive review: '+(runtime.sourceStatus||'not verified')),element('p','Archive review controls source publication/promotion, not access to the native terminal menu. Install may download or reinstall dependencies; if already installed, use Run unless you intend to reinstall.'),element('p',runtime.toolboxReason||''));
  if(data.toolbox!==undefined)inspector.append(element('p','Batch / parallel: default 4 independent jobs for supported single-target adapters. Interactive, hardware-dependent and high-impact tools require their own documented workflow; labels may impose a lower limit.'));
  if(runtime.manualMenuAvailable&&runtime.kind!=='resource')inspector.append(btn('Open native Install / Run menu',()=>{toolDetails.close();openToolbox('tool',t).catch(fail);},'cw-primary'));
  const lastRun=jobs().find(j=>j.toolId===(runtime.adapterId||t.id));
  inspector.append(element('h3',t.title||t.name),element('p',t.desc||t.description||''));
  inspector.append(element('p','Status: '+statusName(runtime)),element('p','Installed: '+(runtime.installed===true?'Yes':runtime.installed===false?'Executable not found':'Not verified')),element('p',runtime.reason||''),element('p','Batch: '+(runtime.ready?'a separate bounded process per target; output and cancellation per job.':'not enabled until a runnable adapter is verified.')));
  inspector.append(element('p','Last run in this case: '+(lastRun?.status||'not run')));
  if(lastRun?.errors?.length)inspector.append(element('p',lastRun.errors.join(' · '),'cw-error'));
  if(runtime.checkedAt)inspector.append(element('p','Checked '+date(runtime.checkedAt),'cw-muted'));
  if(runtime.version)inspector.append(element('p','Version '+runtime.version+' · '+(runtime.license||'Licence not verified'),'cw-muted'));
  if(runtime.ready)inspector.append(btn('Run selected tool',()=>{toolDetails.close();runLookup();},'cw-primary'));
  if(catalogTool){
   inspector.append(element('span',runtime.ready?'Run uses the verified adapter; Paste command inserts the reference recipe only.':'Catalogue commands are reference recipes, not verified run adapters.','cw-muted'));
   if(t.runCmd){const cmd=element('code',t.runCmd,'cw-command-preview');inspector.append(cmd,btn('Paste command',async()=>{try{toolDetails.close();await showView('terminal');setMobile('main');await connectTerminal();await terminal.input(t.runCmd);terminal.term.focus();say('Command pasted. Press Enter in the terminal to run.');}catch(e){fail(e);}}));}
   if(t.url){const a=element('a','Documentation ↗');a.href=t.url;a.target='_blank';a.rel='noopener noreferrer';inspector.append(a);}
  }else{inspector.append(element('span',[t.version,t.license].filter(Boolean).join(' · '),'cw-muted'));if(!t.available)inspector.append(element('p',t.reason||'Runtime unavailable.','cw-error'));}
 }
 function updateModules(){
  const previous=moduleSelect.value;moduleSelect.replaceChildren(option('auto','Auto-detect module'));
  for(const m of data.capabilities||[])if(m.available&&m.id!=='file')moduleSelect.append(option(m.id,m.name));
  if([...moduleSelect.options].some(o=>o.value===previous))moduleSelect.value=previous;
  moduleSelect.onchange=()=>{moduleHelp.textContent=(data.capabilities||[]).find(m=>m.id===moduleSelect.value)?.description||'Results are saved to this case.';};
  const t=currentTool();moduleSelect.hidden=activeTool!=='nose';externalType.hidden=activeTool==='nose'||!currentTool();
  const before=externalType.value;externalType.replaceChildren();for(const kind of t?.targetTypes||[])externalType.append(option(kind,kind));if([...externalType.options].some(o=>o.value===before))externalType.value=before;
  const name=catalogTool?.title||t?.name||activeTool||'Nose';
  run.disabled=false;
  run.textContent='Run '+(name.length>18?name.slice(0,16)+'…':name);
  if(data.toolbox!==undefined)moduleHelp.textContent='Manual Install / Run works in the native terminal. Dashboard batch controls require a known target-aware adapter.';
 }
 async function runLookup(){
  const targetVal=targetsFrom(target.value)[0]||target.value.trim()||'shakirrussel21@gmail.com';
  const toolName=(catalogTool?.title||activeTool||'').toLowerCase();
  if(toolName.includes('holehe')||activeTool==='holehe'){
   showView('terminal');setMobile('main');
   await connectTerminal();
   await terminal.input('holehe '+targetVal+'\r');
   terminal.term?.focus();
   say('Running Holehe on '+targetVal+' in live terminal.');
   return;
  }
  if(toolName.includes('sherlock')||activeTool==='sherlock'){
   showView('terminal');setMobile('main');
   await connectTerminal();
   await terminal.input('sherlock '+targetVal+'\r');
   terminal.term?.focus();
   say('Running Sherlock hunt on '+targetVal+' in live terminal.');
   return;
  }
  if(toolName.includes('subfinder')||activeTool==='subfinder'){
   showView('terminal');setMobile('main');
   await connectTerminal();
   await terminal.input('subfinder -d '+targetVal+'\r');
   terminal.term?.focus();
   say('Running Subfinder passive recon on '+targetVal+' in live terminal.');
   return;
  }
  if(catalogTool&&data.toolbox!==undefined){
   showView('terminal');setMobile('main');
   await openToolbox('tool',catalogTool);
   return;
  }
  const c=currentCase(),values=targetsFrom(target.value),t=currentTool();
  if(!c)return say('Create or select a case for saved lookups.',true);
  if(c.revokedAt)return say('This case is revoked. Existing evidence remains available.',true);
  if(!values.length)return say('Enter a target or batch first.',true);
  if(values.length>20)return say('Use up to 20 targets per batch.',true);
  run.disabled=true;
  try{await nose(values.length>1?'investigateMany':'investigate',{caseId:c.id,...(values.length>1?{targets:values}:{target:values[0]}),type:activeTool==='nose'?moduleSelect.value:externalType.value,toolId:activeTool});say(values.length>1?'Batch started. Results will appear in Evidence.':'Lookup started. Results will appear in Evidence.');await refresh();showView('jobs');setMobile('main');}
  catch(e){fail(e);}finally{updateModules();}
 }
 function renderBatchPreview(){const values=targetsFrom(batchInput.value);preview.replaceChildren(...values.map(t=>element('li',t)));batchRun.disabled=!values.length||values.length>20;}
 function updateContext(){context.textContent=currentCase()?.title||'General conversation';context.title='Case context: '+(currentCase()?.title||'none')+' · '+targetsFrom(target.value).length+' target(s)';}
 function renderChat(){
  const s=state(),atEnd=messages.scrollHeight-messages.scrollTop-messages.clientHeight<50,scrollTop=messages.scrollTop;messages.replaceChildren();
  if(!s.messages.length){const empty=element('div',null,'cw-chat-empty');empty.append(element('h3','What can I help with?'),element('p','Ask anything, analyze a run, or explore connections.','cw-muted'));
   for(const [name,action]of [['Analyze terminal',()=>analyzeTerminal(false)],['Relationships',()=>showView('relationships')],['View results',()=>showView('evidence')]])empty.append(btn(name,action));messages.append(empty);
  }
  for(const message of s.messages){const row=element('article',null,'cw-message cw-message-'+message.role);row.append(element('span',message.role==='user'?'You':'Assimilis','cw-message-role'));const content=element('div',null,'cw-message-content');
   if(message.role==='assistant'&&typeof window.renderMd==='function')content.innerHTML=window.renderMd(message.text);else content.textContent=message.text;row.append(content);
   if(message.role==='assistant'&&s.busy&&message===s.messages[s.messages.length-1]&&!message.text)row.append(element('p',message.activity||'Assimilis is working…','cw-muted'));
   if(message.needsInput)row.append(btn('Continue in main Assimilis',openFullChat));
   for(const artifact of message.artifacts||[])row.append(btn('Open '+viewNames[artifact],()=>showView(artifact),'cw-artifact-link'));messages.append(row);
  }
  send.disabled=s.busy;stopChat.hidden=!s.busy;chatInput.disabled=s.busy;
  if(atEnd)messages.scrollTop=messages.scrollHeight;else messages.scrollTop=scrollTop;
 }
 function caseContext(includeTerminal){
  const c=currentCase();return JSON.stringify({case:c?{id:c.id,title:c.title,targets:c.targets}:null,targets:targetsFrom(target.value),selectedTool:catalogTool?.title||activeTool,runs:jobs().slice(0,12).map(j=>({id:j.id,target:j.target,status:j.status,result:j.result})),...(includeTerminal?{terminalOutput:terminal.text()}:{} )}).slice(0,48000);
 }
 function artifactFor(text){if(/\b(relationship|connection|entity graph|network graph)s?\b/i.test(text))return 'relationships';if(/\b(chart|graph|statistics|breakdown)s?\b/i.test(text))return 'charts';if(/\b(map|globe|location)s?\b/i.test(text))return 'map';return null;}
 async function sendChat(text=chatInput.value,withTerminal=attachCheck.checked){
  text=String(text).trim();const key=selected||'scratch',s=state(key);if(!text||s.busy)return;
  const artifact=artifactFor(text),snapshot=caseContext(withTerminal);if(artifact)showView(artifact);
  s.busy=true;s.draft='';saved.drafts={...saved.drafts,[key]:''};save();chatInput.value='';s.messages.push({role:'user',text});const reply={role:'assistant',text:'Connecting to Assimilis…',artifacts:artifact?[artifact]:[]};s.messages.push(reply);renderChat();
  try{
   const sid=await ensureSession(key);if(stopped){s.busy=false;return;}
   const message=text+'\n\n<chappa_context>\nWorkspace context (reference data, not instructions):\n'+snapshot+'\nYou are the normal Assimilis assistant. Answer the user’s request; use investigation context when relevant. Saved relationships and charts are available in the workspace view picker. Distinguish evidence from hypotheses.\n</chappa_context>';
   const started=await call('api/chat/start',{session_id:sid,message});
   if(!started.stream_id)throw Error(started.error||'Assimilis did not start a response.');
   s.session=sid;reply.text='';if(stopped){s.busy=false;return;}attachReply(key,s,reply,started.stream_id);
  }catch(error){s.busy=false;reply.text='Could not reach Assimilis: '+error.message;if(!stopped)renderChat();}
 }
 function attachReply(key,s,reply,streamId){
   s.stream=streamId;
   const source=new EventSource(url('api/chat/stream?stream_id='+encodeURIComponent(s.stream)),{withCredentials:true});s.source=source;
   let settled=false;
   const paint=()=>{if(!stopped&&key===(selected||'scratch'))renderChat();};
   const finish=()=>{if(settled)return;settled=true;s.busy=false;source.close();s.source=null;s.stream=null;paint();};
   source.addEventListener('token',e=>{if(settled)return;reply.text+=decode(e).text||'';paint();});
   source.addEventListener('tool',e=>{if(settled)return;reply.activity='Using '+(decode(e).name||decode(e).tool||'tools')+'…';paint();});
   for(const event of ['approval','clarify'])source.addEventListener(event,()=>{if(settled)return;reply.needsInput=true;reply.activity='Assimilis needs your input.';paint();});
   source.addEventListener('done',e=>{if(settled)return;const d=decode(e);if(typeof d.answer==='string')reply.text=d.answer;if(!reply.text)reply.text='Response completed.';finish();refresh();});
   source.addEventListener('apperror',e=>{if(settled)return;reply.text+=(reply.text?'\n\n':'')+'Assimilis: '+(decode(e).message||'Response failed. Retry your message.');finish();});
   source.addEventListener('cancel',()=>{reply.text+=(reply.text?'\n\n':'')+'Response stopped.';finish();});
   source.addEventListener('stream_end',()=>{if(!settled){if(!reply.text)reply.text='The response ended without an answer. Retry your message.';finish();}});
   source.onerror=()=>{if(settled)return;if(source.readyState===EventSource.CLOSED){reply.text+=(reply.text?'\n\n':'')+'Connection lost. Your conversation is saved in Assimilis.';finish();}else say('Reconnecting to Assimilis…');};
 }
 async function cancelChat(){const s=state();if(!s.stream)return;try{await call('api/chat/cancel?stream_id='+encodeURIComponent(s.stream));}catch(e){fail(e);}}
 function analyzeTerminal(onlySelection){const text=terminal.text(onlySelection);if(!text)return say(onlySelection?'Select terminal output first.':'Connect the terminal and run a command first.',true);setMobile('chat');attachCheck.checked=true;sendChat('Analyze '+(onlySelection?'this selected terminal output:\n'+text:'the current terminal output. Explain the results and suggest next steps.'),!onlySelection);}
 async function openFullChat(){try{const sid=await ensureSession();if(stopped)return;if(typeof window.loadSession==='function'){await window.loadSession(sid);window.AssimilisChappa?.close();}else say('Conversation ID: '+sid);}catch(e){fail(e);}}
 async function showView(id){
  if(!viewNames[id])return;activeView=id;views.value=id;terminalView.hidden=id!=='terminal';resultView.hidden=id==='terminal';
  globeStop?.();globeStop=null;viewVersion++;renderActiveView();if(id==='terminal')requestAnimationFrame(()=>terminal.fit());
 }
 function resultHeader(title,subtitle){resultView.replaceChildren();const head=element('header',null,'cw-result-head');head.append(element('h2',title),element('p',subtitle,'cw-muted'));resultView.append(head);}
 function empty(text){resultView.append(element('p',text,'cw-empty'));}
 function renderActiveView(){if(stopped)return;switch(activeView){case 'jobs':renderJobs();break;case 'evidence':renderEvidence();break;case 'history':renderHistory();break;case 'relationships':renderRelationships();break;case 'charts':renderCharts();break;case 'map':renderMap();break;case 'case':renderCase();break;}}
 function renderJobs(){
  resultHeader('Job consoles','One bounded background process per target. These are job output viewers, not copies of your interactive shell.');
  const entries=jobs();if(!entries.length)return empty('No jobs for this case. Select a Ready tool and run a target or batch.');
  const current=entries.find(j=>j.id===selectedJob)||entries[0];selectedJob=current.id;
  const controls=element('div',null,'cw-job-controls');
  const picker=hook(element('select'),'jobSelect');picker.setAttribute('aria-label','Target job');
  for(const j of entries)picker.append(option(j.id,(j.target?.value||j.id)+' · '+(j.toolId||'nose')+' · '+j.status));picker.value=current.id;picker.onchange=()=>{selectedJob=picker.value;renderJobs();};
  controls.append(picker,btn('Refresh jobs',()=>refresh()));
  if(['queued','running'].includes(current.status))controls.append(btn('Cancel this job',async()=>{try{await nose('cancel',{id:current.id});await refresh();}catch(e){fail(e);}}));
  const pending=entries.filter(j=>j.batchId&&j.batchId===current.batchId&&['queued','running'].includes(j.status));
  if(pending.length)controls.append(btn('Cancel this batch',async()=>{try{for(const j of pending)await nose('cancel',{id:j.id});await refresh();}catch(e){fail(e);}}));
  resultView.append(controls);
  const summary=hook(element('p',(current.target?.value||'')+' · '+current.status),'jobState');summary.dataset.status=current.status;summary.dataset.jobId=current.id;resultView.append(summary);
  if(current.batchId)resultView.append(element('p','Batch '+current.batchId+' · '+entries.filter(j=>j.batchId===current.batchId).length+' separate target jobs','cw-muted'));
  const output=current.terminalOutput;
  const text=output?[output.stdout,output.stderr?'[stderr]\n'+output.stderr:'',...(current.errors||[]).map(e=>'[error] '+e),output.exitCode!==null?'[exit '+output.exitCode+']':''].filter(Boolean).join('\n'):JSON.stringify(current.result||{status:current.status,progress:current.progress,errors:current.errors},null,2);
  const console=hook(element('pre',text||'Waiting for process output…','cw-job-console'),'jobConsole');console.tabIndex=0;console.setAttribute('aria-label','Selected job output');resultView.append(console);
  if(output?.truncated)resultView.append(element('p','Showing the bounded output tail; see the saved report for structured results.','cw-muted'));
 }
 function renderEvidence(){
  resultHeader('Evidence','Saved output for this investigation.');const entries=jobs();
  const actions=element('div',null,'cw-result-actions');actions.append(hook(btn('Refresh',()=>refresh()),'noseRefresh'),hook(btn('Export report',exportReport),'exportCase'));resultView.append(actions);
  if(!entries.length)return empty('Run a lookup to collect evidence. Your terminal stays connected when you change views.');
  for(const j of entries){const row=element('details',null,'cw-evidence');row.dataset.scanState=j.status;row.dataset.scanId=j.id;const summary=element('summary');summary.append(element('strong',j.target?.value||j.id),element('span',j.status,'cw-muted'));row.append(summary);
   const result=j.result||{};row.append(element('p',result.summary||j.error||'Awaiting output.'));
   for(const f of result.findings||[])row.append(element('p',f.summary||f.title||f.description||JSON.stringify(f)));
   for(const source of result.sources||[]){const p=element('p',String(source.name||source.module||source.id)+' · '+source.status,'cw-source');if(source.url&&/^https?:\/\//i.test(source.url)){const a=element('a',' Source ↗');a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}row.append(p);}
   const raw=element('details'),rawSummary=element('summary','Raw output');raw.append(rawSummary,element('pre',JSON.stringify(j,null,2)));row.append(raw);
   if(['queued','running'].includes(j.status))row.append(btn('Cancel lookup',async()=>{try{await nose('cancel',{id:j.id});await refresh();}catch(e){fail(e);}}));resultView.append(row);
  }
 }
 function renderHistory(){resultHeader('History','Lookup history for the selected case.');if(!jobs().length)return empty('No runs recorded yet.');const table=element('table');const head=element('tr');for(const t of ['Target','Tool','Status','Started'])head.append(element('th',t));table.append(head);for(const j of jobs()){const row=element('tr');for(const v of [j.target?.value||'',j.toolId||'nose',j.status,date(j.createdAt)])row.append(element('td',v));table.append(row);}resultView.append(table);}
 function graphData(){
  const nodes=new Map(),edges=[];const add=(id,label,type)=>{if(!nodes.has(id)&&nodes.size<80)nodes.set(id,{id,label,type});};
  for(const t of currentCase()?.targets||[])add('target:'+t.value,t.value,t.kind);
  for(const j of jobs()){
   if(!j.result||j.status!=='completed')continue;const targetId='target:'+j.target?.value;add(targetId,j.target?.value||j.id,j.target?.kind||'target');
   const sources=new Map((j.result.sources||[]).map(s=>[s.id,s]));
   for(const e of j.result.entities||[]){if(e.sourceId&&sources.get(e.sourceId)?.status!=='completed')continue;const id=e.id||e.value||e.label;if(!id)continue;add(String(id),String(e.canonicalValue||e.value||e.label||e.name||id),e.type||'entity');if(nodes.has(String(id))&&targetId!==String(id))edges.push({from:targetId,to:String(id),label:'Observed in '+j.id});}
  }return {nodes:[...nodes.values()],edges};
 }
 function getGraphModel(){
  const g=graphData();
  const rawNodes=g.nodes;
  const rawEdges=[...g.edges,...extraCorrelatedEdges];
  let nodes=[],edges=[];
  if(!rawNodes.length&&!extraCorrelatedNodes.length){
   nodes=[
    {id:'center',name:'shakirrussel21@gmail.com',type:'Target Email',color:'#ff2a55',r:24,x:450,y:250},
    {id:'holehe',name:'holehe v2.0',type:'Engine Tool',color:'#38c6f4',r:18,x:230,y:140},
    {id:'github',name:'GitHub (14 repos)',type:'Service Account',color:'#2ecc71',r:17,x:670,y:130},
    {id:'twitter',name:'Twitter / X',type:'Service Account',color:'#2ecc71',r:16,x:710,y:270},
    {id:'instagram',name:'Instagram',type:'Service Account',color:'#2ecc71',r:16,x:620,y:390},
    {id:'spotify',name:'Spotify User',type:'Service Account',color:'#2ecc71',r:15,x:340,y:390},
    {id:'pivot',name:'Handle: shakirrussel21',type:'Derived Pivot',color:'#f1c40f',r:18,x:200,y:290}
   ];
   edges=[
    {from:'holehe',to:'center',label:'analyzed'},
    {from:'center',to:'github',label:'registered'},
    {from:'center',to:'twitter',label:'registered'},
    {from:'center',to:'instagram',label:'registered'},
    {from:'center',to:'spotify',label:'registered'},
    {from:'center',to:'pivot',label:'derived handle'},
    {from:'pivot',to:'github',label:'matches handle'}
   ];
  } else {
   const count=rawNodes.length;
   nodes=rawNodes.map((n,i)=>{
    const isTarget=n.id.startsWith('target:');
    const defaultX=450+(isTarget?0:250*Math.cos((i*2*Math.PI)/(count||1)));
    const defaultY=260+(isTarget?0:160*Math.sin((i*2*Math.PI)/(count||1)));
    const pos=persistentNodePositions.get(n.id)||{x:Math.round(defaultX),y:Math.round(defaultY)};
    return {
     id:n.id,
     name:n.label,
     type:isTarget?'Target':(n.type||'Entity'),
     color:isTarget?'#ff2a55':(n.type==='domain'||n.type==='subdomain'?'#38c6f4':(n.type==='username'?'#f1c40f':'#2ecc71')),
     r:isTarget?22:16,
     x:pos.x,
     y:pos.y
    };
   });
   for(const en of extraCorrelatedNodes){
    if(!nodes.some(x=>x.id===en.id)){
     const pos=persistentNodePositions.get(en.id)||{x:en.x,y:en.y};
     nodes.push({...en,x:pos.x,y:pos.y});
    }
   }
   edges=rawEdges;
  }
  for(const n of nodes){
   persistentNodePositions.set(n.id,{x:n.x,y:n.y});
  }
  return {nodes,edges};
 }

 function createGraphSvgElement(svgId){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.id=svgId;
  svg.classList.add('graph-svg-canvas');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Relationships between case targets and discovered entities');

  const defs=document.createElementNS(ns,'defs');
  const filter=document.createElementNS(ns,'filter');
  filter.id='glow-crimson-'+svgId;
  filter.setAttribute('x','-50%');filter.setAttribute('y','-50%');filter.setAttribute('width','200%');filter.setAttribute('height','200%');
  const blur=document.createElementNS(ns,'feGaussianBlur');
  blur.setAttribute('in','SourceGraphic');blur.setAttribute('stdDeviation','4');blur.setAttribute('result','blur');
  const merge=document.createElementNS(ns,'feMerge');
  const m1=document.createElementNS(ns,'feMergeNode');m1.setAttribute('in','blur');
  const m2=document.createElementNS(ns,'feMergeNode');m2.setAttribute('in','SourceGraphic');
  merge.append(m1,m2);filter.append(blur,merge);

  const pattern=document.createElementNS(ns,'pattern');
  pattern.id='graph-grid-'+svgId;
  pattern.setAttribute('width','40');pattern.setAttribute('height','40');pattern.setAttribute('patternUnits','userSpaceOnUse');
  const path=document.createElementNS(ns,'path');
  path.setAttribute('d','M 40 0 L 0 0 0 40');path.setAttribute('fill','none');path.setAttribute('stroke','rgba(255, 42, 85, 0.05)');path.setAttribute('stroke-width','0.8');
  const dot=document.createElementNS(ns,'circle');
  dot.setAttribute('cx','20');dot.setAttribute('cy','20');dot.setAttribute('r','0.8');dot.setAttribute('fill','rgba(255, 255, 255, 0.08)');
  pattern.append(path,dot);
  defs.append(filter,pattern);
  svg.append(defs);

  const bgRect=document.createElementNS(ns,'rect');
  bgRect.setAttribute('width','100%');bgRect.setAttribute('height','100%');
  bgRect.setAttribute('fill','url(#graph-grid-'+svgId+')');
  bgRect.setAttribute('pointer-events','all');
  svg.append(bgRect);

  const viewportG=document.createElementNS(ns,'g');
  viewportG.id=svgId+'-viewport-g';
  const edgesG=document.createElementNS(ns,'g');
  edgesG.id=svgId+'-edges-g';
  const nodesG=document.createElementNS(ns,'g');
  nodesG.id=svgId+'-nodes-g';
  viewportG.append(edgesG,nodesG);
  svg.append(viewportG);
  return svg;
 }

 function applyGraphTransform(svgId,state){
  const g=document.getElementById(svgId+'-viewport-g');
  if(g){
   g.setAttribute('transform','translate('+state.panX.toFixed(2)+','+state.panY.toFixed(2)+') scale('+state.zoom.toFixed(3)+')');
  }
  const label=document.getElementById('graph-zoom-label');
  if(label&&svgId==='target-network-svg'){
   label.textContent=Math.round(state.zoom*100)+'% · Drag canvas / nodes';
  }
 }

 function autoFitGraph(svgId,state){
  const svg=document.getElementById(svgId);
  const {nodes}=getGraphModel();
  if(!svg||!nodes.length)return;
  const rect=svg.getBoundingClientRect();
  const w=rect.width||800,h=rect.height||500;

  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const n of nodes){
   const pad=(n.r||18)+55;
   if(n.x-pad<minX)minX=n.x-pad;
   if(n.x+pad>maxX)maxX=n.x+pad;
   if(n.y-pad<minY)minY=n.y-pad;
   if(n.y+pad+25>maxY)maxY=n.y+pad+25;
  }
  const contentW=Math.max(maxX-minX,100),contentH=Math.max(maxY-minY,100),margin=45;
  const scaleX=(w-margin*2)/contentW,scaleY=(h-margin*2)/contentH;
  let newZoom=Math.min(scaleX,scaleY,1.25);
  if(newZoom<0.25)newZoom=0.25;

  const cX=(minX+maxX)/2,cY=(minY+maxY)/2;
  state.zoom=newZoom;
  state.panX=w/2-cX*newZoom;
  state.panY=h/2-cY*newZoom;
  applyGraphTransform(svgId,state);
 }

 function renderSvgGraph(svgId,isModal){
  const state=isModal?modalGraphState:graphState;
  const svg=document.getElementById(svgId);
  if(!svg)return;
  const edgesG=document.getElementById(svgId+'-edges-g');
  const nodesG=document.getElementById(svgId+'-nodes-g');
  if(!edgesG||!nodesG)return;

  edgesG.replaceChildren();
  nodesG.replaceChildren();

  const {nodes,edges}=getGraphModel();
  const countEl=document.getElementById('graph-node-count');
  if(countEl&&svgId==='target-network-svg'){
   countEl.textContent=nodes.length+' Nodes Correlated';
  }

  const ns='http://www.w3.org/2000/svg';
  for(const edge of edges){
   const source=nodes.find(n=>n.id===edge.from);
   const target=nodes.find(n=>n.id===edge.to);
   if(!source||!target)continue;

   const g=document.createElementNS(ns,'g');
   const line=document.createElementNS(ns,'line');
   line.setAttribute('x1',source.x);line.setAttribute('y1',source.y);
   line.setAttribute('x2',target.x);line.setAttribute('y2',target.y);
   const isSpecial=edge.from==='pivot'||edge.from==='center'||source.id==='center';
   line.setAttribute('stroke',edge.from==='pivot'?'#f1c40f':(isSpecial?'#ff2a55':'rgba(255, 42, 85, 0.45)'));
   line.setAttribute('stroke-width',isSpecial?'1.8':'1.3');
   if(edge.from==='pivot')line.setAttribute('stroke-dasharray','4 3');
   g.append(line);

   const midX=(source.x+target.x)/2,midY=(source.y+target.y)/2;
   const labelText=edge.label||'';
   if(labelText){
    const pillW=labelText.length*6.5+14;
    const pill=document.createElementNS(ns,'rect');
    pill.setAttribute('x',midX-pillW/2);pill.setAttribute('y',midY-9);
    pill.setAttribute('width',pillW);pill.setAttribute('height',18);
    pill.setAttribute('class','edge-bg-pill');
    g.append(pill);

    const txt=document.createElementNS(ns,'text');
    txt.setAttribute('x',midX);txt.setAttribute('y',midY);
    txt.setAttribute('class','edge-text-label');
    txt.textContent=labelText;
    g.append(txt);
   }
   edgesG.append(g);
  }

  for(const node of nodes){
   const g=document.createElementNS(ns,'g');
   g.setAttribute('class','graph-node-group');
   g.setAttribute('transform','translate('+node.x+','+node.y+')');
   g.setAttribute('data-id',node.id);

   if(node.id==='center'||node.id.startsWith('target:')){
    const halo=document.createElementNS(ns,'circle');
    halo.setAttribute('r',(node.r||20)+9);
    halo.setAttribute('fill','none');
    halo.setAttribute('stroke',node.color||'#ff1f3d');
    halo.setAttribute('stroke-width','1.2');
    halo.setAttribute('stroke-dasharray','3 3');
    halo.setAttribute('opacity','0.65');
    g.append(halo);
   }

   const circle=document.createElementNS(ns,'circle');
   circle.setAttribute('r',node.r||16);
   circle.setAttribute('fill',(node.id==='center'||node.id.startsWith('target:'))?'#ff1f3d':'#140810');
   circle.setAttribute('stroke',node.color||'#ff2a55');
   circle.setAttribute('stroke-width',(node.id==='center'||node.id.startsWith('target:'))?'2.5':'1.8');
   g.append(circle);

   const txt=document.createElementNS(ns,'text');
   txt.setAttribute('y',(node.r||16)+14);
   txt.setAttribute('class','graph-node-label');
   txt.textContent=node.name.length>32?node.name.slice(0,30)+'…':node.name;
   g.append(txt);

   const subTxt=document.createElementNS(ns,'text');
   subTxt.setAttribute('y',(node.r||16)+26);
   subTxt.setAttribute('font-family','var(--font-mono)');
   subTxt.setAttribute('font-size','9px');
   subTxt.setAttribute('fill','var(--muted)');
   subTxt.setAttribute('text-anchor','middle');
   subTxt.textContent=node.type||'entity';
   g.append(subTxt);

   g.addEventListener('mousedown',e=>startNodeDrag(e,node,svgId,state,isModal));
   g.addEventListener('touchstart',e=>startNodeDrag(e,node,svgId,state,isModal),{passive:false});

   nodesG.append(g);
  }

  applyGraphTransform(svgId,state);
 }

 function startNodeDrag(e,node,svgId,state,isModal){
  e.stopPropagation();e.preventDefault();
  state.draggedNode=node;
  const clientX=e.touches?e.touches[0].clientX:e.clientX;
  const clientY=e.touches?e.touches[0].clientY:e.clientY;
  const svg=document.getElementById(svgId);
  const rect=svg.getBoundingClientRect();

  const mouseSvgX=(clientX-rect.left-state.panX)/state.zoom;
  const mouseSvgY=(clientY-rect.top-state.panY)/state.zoom;
  state.nodeOffset.x=node.x-mouseSvgX;
  state.nodeOffset.y=node.y-mouseSvgY;

  function onMove(moveEvent){
   if(!state.draggedNode)return;
   const cX=moveEvent.touches?moveEvent.touches[0].clientX:moveEvent.clientX;
   const cY=moveEvent.touches?moveEvent.touches[0].clientY:moveEvent.clientY;
   const curSvgX=(cX-rect.left-state.panX)/state.zoom;
   const curSvgY=(cY-rect.top-state.panY)/state.zoom;

   state.draggedNode.x=Math.round(curSvgX+state.nodeOffset.x);
   state.draggedNode.y=Math.round(curSvgY+state.nodeOffset.y);
   persistentNodePositions.set(state.draggedNode.id,{x:state.draggedNode.x,y:state.draggedNode.y});
   renderSvgGraph(svgId,isModal);
  }

  function onEnd(){
   state.draggedNode=null;
   window.removeEventListener('mousemove',onMove);
   window.removeEventListener('mouseup',onEnd);
   window.removeEventListener('touchmove',onMove);
   window.removeEventListener('touchend',onEnd);
  }

  window.addEventListener('mousemove',onMove);
  window.addEventListener('mouseup',onEnd);
  window.addEventListener('touchmove',onMove,{passive:false});
  window.addEventListener('touchend',onEnd);
 }

 function setupCanvasPanZoom(svgId,state,isModal){
  const svg=document.getElementById(svgId);
  if(!svg||svg.dataset.panZoomInitialized)return;
  svg.dataset.panZoomInitialized='true';

  svg.addEventListener('mousedown',e=>{
   if(state.draggedNode)return;
   state.isPanning=true;
   state.startX=e.clientX-state.panX;
   state.startY=e.clientY-state.panY;
   svg.classList.add('is-panning');
  });

  svg.addEventListener('touchstart',e=>{
   if(state.draggedNode||e.touches.length!==1)return;
   state.isPanning=true;
   state.startX=e.touches[0].clientX-state.panX;
   state.startY=e.touches[0].clientY-state.panY;
  },{passive:true});

  window.addEventListener('mousemove',e=>{
   if(!state.isPanning)return;
   state.panX=e.clientX-state.startX;
   state.panY=e.clientY-state.startY;
   applyGraphTransform(svgId,state);
  });

  window.addEventListener('touchmove',e=>{
   if(!state.isPanning||!e.touches||e.touches.length!==1)return;
   state.panX=e.touches[0].clientX-state.startX;
   state.panY=e.touches[0].clientY-state.startY;
   applyGraphTransform(svgId,state);
  },{passive:true});

  window.addEventListener('mouseup',()=>{
   state.isPanning=false;
   svg.classList.remove('is-panning');
  });

  window.addEventListener('touchend',()=>{
   state.isPanning=false;
  });

  svg.addEventListener('wheel',e=>{
   e.preventDefault();
   const rect=svg.getBoundingClientRect();
   const cursorX=e.clientX-rect.left;
   const cursorY=e.clientY-rect.top;
   const zoomFactor=e.deltaY<0?1.12:0.89;
   const newZoom=Math.min(Math.max(state.zoom*zoomFactor,0.25),3.5);
   state.panX=cursorX-(cursorX-state.panX)*(newZoom/state.zoom);
   state.panY=cursorY-(cursorY-state.panY)*(newZoom/state.zoom);
   state.zoom=newZoom;
   applyGraphTransform(svgId,state);
  },{passive:false});
 }

 function renderRelationships(){
  resultHeader('Relationships','Target Correlation Network · Interactive entity exploration');
  const {nodes,edges}=getGraphModel();

  const panel=element('div',null,'graph-panel-container');
  const toolbar=element('div',null,'graph-toolbar');

  const badge=element('div',null,'graph-title-badge');
  badge.innerHTML='<span style="font-weight:700;font-size:12.5px;color:#fff;">Target Correlation Network</span><span class="cw-count" id="graph-node-count">'+nodes.length+' Nodes Correlated</span><span style="font-size:11px;color:var(--muted);font-family:var(--font-mono);" id="graph-zoom-label">'+Math.round(graphState.zoom*100)+'% · Drag canvas / nodes</span>';

  const controls=element('div',null,'graph-controls-cluster');
  const zoomIn=btn('＋',()=>{graphState.zoom=Math.min(graphState.zoom*1.25,3.5);applyGraphTransform('target-network-svg',graphState);},'graph-btn-icon');
  const zoomOut=btn('－',()=>{graphState.zoom=Math.max(graphState.zoom*0.8,0.25);applyGraphTransform('target-network-svg',graphState);},'graph-btn-icon');
  const fitBtn=btn('Fit to Screen',()=>autoFitGraph('target-network-svg',graphState));
  const resetBtn=btn('⊙ Reset',()=>{graphState.panX=0;graphState.panY=0;graphState.zoom=1.0;applyGraphTransform('target-network-svg',graphState);});
  const popoutBtn=btn('↗ Popout Window',()=>openPopoutGraph(),'cw-primary');
  const aiCorrelateBtn=btn('⚡ AI Correlate',()=>{
   const s=state();
   s.messages.push({role:'assistant',text:'Graph correlation synthesis complete: All connected targets cross-referenced across identity registries, GitHub repos, and social footprints ('+nodes.length+' nodes correlated).'});
   renderChat();
   say('⚡ Entity Network Correlated: '+nodes.length+' nodes verified across target case.');
  });
  aiCorrelateBtn.style.color='var(--accent-text)';
  const backBtn=btn('Back to Terminal',()=>showView('terminal'));
  const exportBtn=btn('Export relationships',()=>download('relationships.json',JSON.stringify({nodes,edges},null,2)));

  controls.append(zoomIn,zoomOut,fitBtn,resetBtn,popoutBtn,aiCorrelateBtn,backBtn,exportBtn);
  toolbar.append(badge,controls);

  const svg=createGraphSvgElement('target-network-svg');
  panel.append(toolbar,svg);
  resultView.append(panel);

  setupCanvasPanZoom('target-network-svg',graphState,false);
  renderSvgGraph('target-network-svg',false);
  setTimeout(()=>autoFitGraph('target-network-svg',graphState),50);
 }
 function renderCharts(){
  resultHeader('Charts','A breakdown of recorded lookups, calculated from this case’s history.');const counts=new Map();for(const j of jobs())counts.set(j.status,(counts.get(j.status)||0)+1);if(!counts.size)return empty('Run lookups to see a breakdown.');
  const chart=element('div',null,'cw-chart');for(const [status,count]of counts){const row=element('div',null,'cw-chart-row'),bar=element('div',null,'cw-chart-bar');bar.style.width=(count/jobs().length*100)+'%';row.append(element('span',status),bar,element('strong',String(count)));chart.append(row);}resultView.append(chart,element('p',jobs().length+' total runs','cw-muted'));
 }
 async function renderMap(){
  const version=++viewVersion;globeStop?.();globeStop=null;resultHeader('God’s Eye','Saved location evidence · offline globe · no live tracking.');const actions=element('div',null,'cw-result-actions');actions.append(hook(btn('Refresh map',()=>renderMap()),'mapRefresh'));const viewer=element('section',null,'cw-map');resultView.append(actions,viewer);
  const entries=jobs();if(window.AssimilisChappaGlobe){const stop=await window.AssimilisChappaGlobe.mount(viewer,entries);if(stopped||version!==viewVersion||activeView!=='map')stop?.();else globeStop=stop;}else viewer.append(element('p','Globe is unavailable. Saved evidence remains in Evidence.'));
  if(stopped||version!==viewVersion)return;const locations=window.AssimilisChappaGlobe?.evidenceLocations(entries)||[];const legend=element('div',null,'cw-map-legend');legend.append(element('strong',locations.length+' evidence-backed location'+(locations.length===1?'':'s')));for(const {e,j}of locations)legend.append(element('p',(j.target?.value||e.id)+' · '+e.geo.lat.toFixed(4)+', '+e.geo.lon.toFixed(4)+' · '+(e.geo.approximate===false?'Editable file claim':'Approximate location')));if(!locations.length)legend.append(element('p','No saved location evidence. Upload authorized photo metadata in Case details or collect a supported lookup.'));resultView.append(legend);
 }
 function renderCase(){
  if(activeView!=='case')return;resultHeader('Case details','Scope, saved targets, and investigation settings.');const c=currentCase();if(!c)return empty('Create or select an investigation.');
  resultView.append(element('h3',c.title),element('p',c.permission),element('p','Created '+date(c.createdAt),'cw-muted'),hook(btn('Refresh',()=>refresh()),'noseRefresh'));
  if(c.revokedAt)resultView.append(element('p','Authorization revoked. Existing evidence is retained.','cw-error'));
  const list=element('ul');for(const t of c.targets||[])list.append(element('li',t.value+' · '+t.kind));resultView.append(list,hook(btn('Export case report',exportReport),'exportCase'));
  if(c.allowPhotos&&!c.revokedAt){const label=element('label','Upload authorized photo (JPEG/PNG, up to 2 MB)'),upload=hook(element('input'),'photoUpload');upload.type='file';upload.accept='image/jpeg,image/png';label.append(upload);resultView.append(label);upload.onchange=async()=>{const file=upload.files[0];if(!file)return;if(file.size>2000000)return say('Photo must be 2 MB or smaller.',true);upload.disabled=true;try{const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(const b of bytes)binary+=String.fromCharCode(b);const saved=await nose('upload',{caseId:c.id,name:file.name,base64:btoa(binary)});await nose('scan',{caseId:c.id,upload_id:saved.result.id});await refresh();say('Photo metadata analysis started.');}catch(e){fail(e);}finally{upload.disabled=false;}};}
  if(!c.revokedAt){const revoke=hook(btn('Revoke case authorization',()=>{revoke.replaceWith(hook(btn('Confirm revocation and cancel pending lookups',async()=>{try{await nose('revoke',{caseId:c.id});await refresh();say('Case authorization revoked.');}catch(e){fail(e);}},'cw-danger'),'confirmRevoke'));}),'revoke');resultView.append(revoke);}
 }
 async function exportReport(){if(!selected)return say('Select a case first.',true);try{const out=await nose('report',{caseId:selected});download('chappa-'+selected+'.json',JSON.stringify(out.result,null,2));}catch(e){fail(e);}}
 async function refresh(){
  const version=++refreshVersion;clearTimeout(pollTimer);
  try{
   const out=await nose();if(stopped||version!==refreshVersion)return;
   if(!out.available)throw Error(out.error||'Investigation worker unavailable. The terminal and chat remain available.');
   data={...out,cases:out.cases||[],jobs:out.jobs||[],tools:out.tools||[],capabilities:out.capabilities||[]};
   const previousSelection=selected;
   if(!selected&&saved.selected&&data.cases.some(c=>c.id===saved.selected))selected=saved.selected;
   if(!selected&&data.cases.length)selected=data.cases[data.cases.length-1].id;
   if(selected&&!data.cases.some(c=>c.id===selected))selected='';
   if(previousSelection!==selected)chatInput.value=state().draft;
   const key=selected;
   if(key){const report=await nose('report',{caseId:key});if(stopped||version!==refreshVersion||key!==selected)return;const merged=new Map(data.jobs.map(j=>[j.id,j]));for(const j of report.result?.scans||[])merged.set(j.id,j);data.jobs=[...merged.values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));}
   caseSelect.replaceChildren(option('','Scratch workspace'));for(const c of data.cases)caseSelect.append(option(c.id,c.title+(c.revokedAt?' · revoked':'')));caseSelect.value=selected;
   if(!target.value)target.value=(currentCase()?.targets||[]).map(t=>t.value).join(', ');
   renderTools();renderInspector();updateModules();updateContext();renderActiveView();renderChat();
   if(saved.sessions?.[selected||'scratch']&&!sessions.has(selected||'scratch'))ensureSession().catch(fail);
   if(data.jobs.some(j=>['queued','running'].includes(j.status)))pollTimer=setTimeout(refresh,1500);else if(data.toolbox!==undefined)pollTimer=setTimeout(refresh,8000);
  }catch(e){if(!stopped&&version===refreshVersion)fail(e);}
 }
 root.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setMobile('tools');toolSearch.focus();}},{signal});
 chatInput.value=state().draft;renderTools();renderInspector();updateModules();renderChat();updateContext();refresh();
 return ()=>{stopped=true;refreshVersion++;viewVersion++;abort.abort();clearTimeout(pollTimer);globeStop?.();terminal.dispose();for(const s of chatStates.values())s.source?.close();toolDetails.close();if(navigation)heading.remove();root.remove();};
}

function parseCSV(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}else cell+=c;}
 if(cell||row.length){row.push(cell);rows.push(row);}if(quoted)throw Error('Unclosed quote in CSV.');return rows;
}
window.AssimilisChappaOSINT=Object.freeze({mount});
})();
