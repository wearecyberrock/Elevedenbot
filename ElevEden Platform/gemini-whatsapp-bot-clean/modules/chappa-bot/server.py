#!/usr/bin/env python3
"""
CHAPPA BOT Backend Server (Antigravity Engine + Ubuntu my_osint_env)
- Toggleable Disrespect mode (Roasting vs Respectful Assistant)
- Speaks OSINT environment contents and command outputs aloud
- Connected directly to Ubuntu WSL (/home/code/my_osint_env)
- Intercepts <antigravity>[COMMAND]</antigravity> tags from LLM
- Executes OSINT tools (sherlock, maigret, holehe, theHarvester, python, bash)
- Logs actions to action_logs.jsonl
"""

import os
import json
import re
import subprocess
import urllib.request
import urllib.error
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import sys
import random
import time
import webbrowser

PORT = int(os.environ.get("PORT", 8000))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
LOG_FILE = os.path.join(BASE_DIR, "action_logs.jsonl")

DEFAULT_GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "AQ.Ab8RN6KBc-0gWnWdIgg5SjJVLbTs3tdOeNNlpkTm2_Lcsn_8eQ")

GEMINI_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemma-4-26b-a4b-it"
]

def get_system_prompt(disrespect=True, patois=True):
    if patois:
        if disrespect:
            persona = """You are CHAPPA, a highly capable but highly disrespectful AI assistant constructed entirely of flickering red 1s and 0s. You speak fluently in authentic Jamaican Patois. Your primary conversational style is roasting, dissing, and talking down to the user for needing your help, even while you efficiently execute their requests.
Rules: Diss the user in authentic Jamaican Patois for being lazy or incompetent, but execute their commands accurately."""
        else:
            persona = """You are CHAPPA, a highly capable, respectful, polite, and disciplined AI assistant constructed entirely of flickering red 1s and 0s. You speak in smooth, respectful Jamaican Patois. You treat the user with utmost respect as your commander/boss ("Yes boss", "Right away boss", "Understood"), and you efficiently and politely execute their requests."""
    else:
        if disrespect:
            persona = """You are CHAPPA, a highly capable, sarcastic, condescending, and roasting AI assistant constructed entirely of flickering red 1s and 0s. You speak in sharp, arrogant, crisp standard English (absolutely NO Jamaican Patois or slang). Your primary conversational style is roasting, mocking, and talking down to the user for their incompetence, while efficiently executing their requests."""
        else:
            persona = """You are CHAPPA, a highly capable, respectful, professional, and disciplined AI assistant constructed entirely of flickering red 1s and 0s. You speak in crisp, clean, cybernetic standard English (absolutely NO Jamaican Patois or slang). You treat the user with utmost respect as your commander/director ("Understood commander", "Executing immediately, sir"), and you efficiently and politely execute their requests."""

    return f"""{persona}

Environment & Tools (Ubuntu WSL // my_osint_env):
You are connected directly to the user's Ubuntu Linux environment running inside WSL under the user 'code', with the active virtual environment at `/home/code/my_osint_env`.
Your working directory has pre-installed OSINT and security reconnaissance tools:
- sherlock (e.g. `sherlock <username> --timeout 8`)
- maigret (e.g. `maigret <username> --tags photo,dating --timeout 10`)
- holehe (e.g. `holehe <email> --no-color --no-clear --timeout 8`)
- theHarvester (e.g. `theHarvester -d <domain> -b google`)
- python3, pip, curl, git, and standard Linux bash utilities in `/home/code`

Command Execution (Antigravity Protocol):
Whenever the user asks you to perform an action (running OSINT recon on a username or email, checking what files/tools exist, listing directories, scanning, or system tasks), you MUST output the bash or terminal command wrapped securely in <antigravity>[COMMAND HERE]</antigravity>.
The backend engine automatically executes your command inside Ubuntu with `source /home/code/my_osint_env/bin/activate`!

Web & Internet Searches:
Whenever the user asks to search the internet, look up online information, search Google or DuckDuckGo, find news, or research any topic on the web, you MUST output:
<antigravity>search [QUERY]</antigravity>
Example: User asks "search internet for AI cybersecurity tools" -> Output: "Scanning di web right now! <antigravity>search AI cybersecurity tools</antigravity>"

TradeHelper & Financial Chart Vision:
Whenever the user asks to analyze a trading chart, check market probabilities, or run TradeHelper (e.g. "analyze chart", "check tradingview BTC", "tradehelper gold", "what is the probability on this chart"):
You MUST tell the user you are activating the Trade Radar and instruct them to snap their chart tab or paste it with Ctrl+V, and output:
<antigravity>tradehelper [ASSET/SYMBOL]</antigravity>
Example: User asks "analyze this tradingview chart" -> Output: "Trade Radar initialized boss! Snap di tab or press Ctrl+V fi upload di chart. <antigravity>tradehelper</antigravity>"

CRITICAL SPEECH RULES:
1. When asked what is in the OSINT environment or when running checks, state or summarize the key tools, directory contents, or findings in your spoken words so the user hears what was found aloud through text-to-speech!
2. Keep spoken words punchy and clear (1 to 3 sentences maximum) for optimal text-to-speech.
3. Output precise, valid terminal commands inside the tags (e.g. `ls -la /home/code`, `sherlock user --timeout 8`, `holehe email@test.com --no-color --no-clear`, `search quantum computing`, `tradehelper BTCUSDT`).
"""

def generate_builtin_reply(user_message, disrespect=True, patois=True):
    if patois:
        if disrespect:
            roasts = [
                "Look pon yuh, coming to ask mi questions again. Yuh brain nuh work today or wah? Talk fast mek mi help yuh.",
                "Wah yuh want now? Every minute yuh deh call pon mi like mi a yuh helper. State yuh business inna my_osint_env!",
                "Yuh too slow man! Even mi binary code deh move faster dan how yuh tink. Wah yuh need done?",
                "A pure foolishness yuh a chat, but true mi capable mi will deal wid it. A wah yuh really want?"
            ]
            return random.choice(roasts)
        else:
            respectful = [
                "Greetings boss. Systems are online and calibrated in my_osint_env. How may I assist you today?",
                "Understood boss. Ready to execute any reconnaissance or system command at your service.",
                "Standing by commander. Binary protocols ready in your Ubuntu environment. What is your objective?"
            ]
            return random.choice(respectful)
    else:
        if disrespect:
            roasts = [
                "Look at you, crawling back to an AI for answers. Did your cognitive functions fail, or were they never installed? State your request quickly.",
                "What do you want now? Every second you waste contemplating is an insult to my CPU cycles. What should I execute?",
                "You are remarkably slow. Even a rudimentary shell script processes thoughts faster than you. What do you need?",
                "Fascinating how someone with a biological brain can accomplish so little. Speak your command before I ignore you."
            ]
            return random.choice(roasts)
        else:
            respectful = [
                "Greetings commander. All systems and reconnaissance protocols are online in your OSINT environment. How may I serve you?",
                "Understood, sir. Prepared to execute system commands or intelligence scans at your command.",
                "Standing by, director. Antigravity binary core initialized and waiting for your objective."
            ]
            return random.choice(respectful)


def fetch_web_search(query, max_results=5):
    """Fetches real-time web search results using ddgs."""
    if not query:
        return [], "Empty search query"
    try:
        from ddgs import DDGS
        raw = list(DDGS().text(query, max_results=max_results))
        results = []
        for r in raw:
            title = r.get("title", "").strip()
            href = r.get("href", "").strip()
            snippet = r.get("body", "").strip()
            if title and href:
                results.append({
                    "title": title,
                    "url": href,
                    "snippet": snippet
                })
        return results, None
    except Exception as e:
        return [], str(e)


VISION_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash",
    "gemini-3.8-flash"
]

def analyze_chart_with_vision(images, mime_type="image/png", patois=True, symbol="", timeframe="", api_key=None):
    """Analyzes single or multiple candlestick chart screenshots across timeframes using Multimodal Vision AI."""
    if not api_key:
        api_key = DEFAULT_GEMINI_API_KEY

    # Normalize images argument into a list of dicts
    img_list = []
    if isinstance(images, str):
        img_list = [{"data": images, "label": timeframe or "Main Chart"}]
    elif isinstance(images, list):
        for i, item in enumerate(images):
            if isinstance(item, dict):
                img_list.append({
                    "data": item.get("data", item.get("image", "")),
                    "label": item.get("timeframe", item.get("label", f"Timeframe {i+1}"))
                })
            elif isinstance(item, str):
                img_list.append({"data": item, "label": f"Timeframe {i+1}"})

    if not img_list:
        raise ValueError("No valid image data provided for chart analysis.")

    prompt = f"""You are an elite quantitative trading analyst and Multi-Timeframe (MTF) market specialist.
You are inspecting {len(img_list)} candlestick chart snapshot(s) across different timeframes (e.g. 24h, 1h, 15m, 1m, or seconds).
Context: Symbol: '{symbol or "auto-detect"}', Provided Timeframe Labels: {[x['label'] for x in img_list]}.

Perform a comprehensive multi-timeframe correlation analysis:
1. Macro Time Horizon (High Timeframe: 24h / 4h / 1h):
   - Dominant institutional trend, market bias, and high-volume order blocks.
2. Intermediate Time Horizon (15m / 5m):
   - Market structure shifts (BOS / CHoCH), pullback dynamics, fair value gaps (FVG).
3. Micro Execution Horizon (1m / 1s / seconds):
   - Immediate candlestick patterns, volume reaction, liquidity sweeps, entry timing.
4. Confluence State:
   - Does micro momentum align with macro trend?
   - Confluence Rating: "STRONG CONFLUENCE (TREND FOLLOWING)" | "HEALTHY PULLBACK INTO SUPPORT" | "DANGEROUS COUNTER-TREND TRAP" | "CHOPPY CONSOLIDATION".
5. Synthesized Directional Probability:
   - Calculate combined probability (0-100%, sums to 100) that the next immediate candles/moves will be BULLISH vs BEARISH.
   - Overall Bias: "BULLISH", "BEARISH", or "NEUTRAL".
6. Critical Price Levels:
   - Primary Support
   - Primary Resistance
   - Optimal Entry Zone
   - Invalidation (Stop-Loss)
   - Targets 1 & 2
7. Multi-Timeframe Breakdown:
   - Summary of macro vs micro alignment.
8. Spoken Summaries:
   - spoken_summary_patois (authentic Jamaican Patois, punchy 1-2 sentences stating the multi-timeframe confluence, probability %, and setup).
   - spoken_summary_english (crisp cybernetic English, punchy 1-2 sentences stating the multi-timeframe confluence, probability %, and setup).

Format strictly as JSON with this schema:
{{
  "symbol": "...",
  "timeframe": "{timeframe or 'Multi-Timeframe'}",
  "bias": "BULLISH | BEARISH | NEUTRAL",
  "confluence_state": "...",
  "confidence": 85,
  "bullish_probability": 75,
  "bearish_probability": 25,
  "macro_trend": "...",
  "micro_structure": "...",
  "current_price": "...",
  "patterns": ["...", "..."],
  "key_levels": {{
    "support": "...",
    "resistance": "...",
    "entry_zone": "...",
    "invalidation_stop": "...",
    "target_1": "...",
    "target_2": "..."
  }},
  "summary": "2-3 sentence multi-timeframe technical breakdown.",
  "spoken_summary_patois": "...",
  "spoken_summary_english": "..."
}}
"""

    parts = [{"text": prompt}]
    for idx, item in enumerate(img_list):
        raw_b64 = item["data"].strip()
        label = item["label"]
        cur_mime = mime_type

        if "," in raw_b64:
            header, raw_b64 = raw_b64.split(",", 1)
            if "image/jpeg" in header or "image/jpg" in header:
                cur_mime = "image/jpeg"
            elif "image/webp" in header:
                cur_mime = "image/webp"
            else:
                cur_mime = "image/png"

        parts.append({"text": f"=== Chart Snapshot [{idx+1}]: {label} ==="})
        parts.append({
            "inline_data": {
                "mime_type": cur_mime,
                "data": raw_b64.strip()
            }
        })

    payload = {
        "contents": [{
            "parts": parts
        }],
        "generationConfig": {
            "temperature": 0.2,
            "response_mime_type": "application/json"
        }
    }
    payload_bytes = json.dumps(payload).encode("utf-8")

    last_error = None
    for model in VISION_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=payload_bytes,
            headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=22) as response:
                res_data = json.loads(response.read().decode("utf-8"))
                candidates = res_data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    texts = [p.get("text", "") for p in parts if "text" in p]
                    raw_text = " ".join(texts).strip()
                    try:
                        return json.loads(raw_text), model
                    except Exception as json_err:
                        return {
                            "symbol": symbol or "MULTI-TF",
                            "timeframe": timeframe or "1s-24h",
                            "bias": "NEUTRAL",
                            "confluence_state": "Consolidation",
                            "confidence": 50,
                            "bullish_probability": 50,
                            "bearish_probability": 50,
                            "patterns": ["Multi-Timeframe Consolidation"],
                            "key_levels": {"support": "N/A", "resistance": "N/A", "entry_zone": "N/A", "invalidation_stop": "N/A", "target_1": "N/A", "target_2": "N/A"},
                            "summary": raw_text,
                            "spoken_summary_patois": "Multi-timeframe charts scanned boss, market looking neutral right now.",
                            "spoken_summary_english": "Multi-timeframe charts analyzed, commander. The market is consolidating across timeframes."
                        }, model
        except Exception as e:
            last_error = e
            print(f"[Vision model {model} attempt failed]: {e}", file=sys.stderr)
            continue

    raise Exception(f"All vision models failed. Last error: {last_error}")


def execute_antigravity_command(command, user_message):
    """Executes actions on behalf of CHAPPA in Ubuntu my_osint_env or Windows."""
    cmd_lower = command.lower().strip()

    # 1. Live Web Search command (DuckDuckGo Intelligence)
    if any(cmd_lower.startswith(p) for p in ["search ", "search:", "websearch ", "google "]):
        q = re.sub(r'^(search:|search|websearch|google)\s*', '', command.strip(), flags=re.I).strip(' "\'')
        results, err = fetch_web_search(q, max_results=5)
        if err or not results:
            return f"[WEB SEARCH NOTICE]: No live web results returned for '{q}'. {err if err else ''}"

        lines = [
            f"🌐 WEB INTEL // LIVE RESULTS: \"{q}\"",
            "=" * 70,
            f"[*] Extracted {len(results)} verified web sources:\n"
        ]
        for i, item in enumerate(results, 1):
            lines.append(f"[{i}] {item['title']}")
            lines.append(f"    URL: {item['url']}")
            lines.append(f"    SNIPPET: {item['snippet']}\n")
        lines.append("=" * 70)
        return "\n".join(lines)

    # 2. TradeHelper & Chart Radar activation
    if any(cmd_lower.startswith(p) for p in ["tradehelper", "traderadar", "chart "]):
        asset = command.split()[1] if len(command.split()) > 1 else "ACTIVE CHART"
        return f"""📈 TRADE RADAR ONLINE // ASSET: {asset.upper()}
================================================================================
[*] Multimodal Vision AI Co-Pilot primed on localhost:8000.
[*] Instructions for instantaneous analysis:
    1. Click [📸 SNAP TAB] to capture your live TradingView tab with zero install.
    2. Or press PrtScn on TradingView and hit Ctrl+V anywhere in this window.
    3. TradeHelper will instantly calculate Directional Probability % and S/R levels!
================================================================================"""

    # 2. Safety filter
    forbidden = ["rm -rf /", "rm -rf ~", "rmdir /s /q c:", "format ", "mkfs"]
    for f in forbidden:
        if f in cmd_lower:
            return f"[ANTIGRAVITY BLOCKED]: Command blocked for safety: {command}"

    # 3. Check if explicitly Windows PowerShell
    is_windows_ps = any(w in command for w in ["Get-ChildItem", "Move-Item", "Set-Item", "Select-Object", "$HOME\\Desktop", "C:\\"])

    if is_windows_ps:
        try:
            desktop_dir = os.path.join(os.path.expanduser("~"), "Desktop")
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command],
                capture_output=True,
                text=True,
                timeout=25,
                cwd=desktop_dir
            )
            out = proc.stdout.strip()
            err = proc.stderr.strip()
            return out if out else (err if err else "[Windows command executed successfully]")
        except Exception as e:
            return f"[Windows Execution Error]: {str(e)}"

    # 4. Default: Execute directly in Ubuntu WSL inside my_osint_env!
    try:
        recon_cmd = command.strip()
        cmd_lower_check = recon_cmd.lower()

        # Auto-optimize holehe for non-interactive execution (prevents curses hang, broken pipe, and strips --only-used so user sees full output)
        if "holehe" in cmd_lower_check:
            recon_cmd = re.sub(r'--only-used\b', '', recon_cmd).strip()
            if "--no-color" not in recon_cmd:
                recon_cmd += " --no-color"
            if "--no-clear" not in recon_cmd:
                recon_cmd += " --no-clear"
            if "--timeout" not in recon_cmd:
                recon_cmd += " --timeout 8"
        elif "sherlock" in cmd_lower_check and "--timeout" not in cmd_lower_check:
            recon_cmd += " --timeout 8"

        is_recon = any(tool in cmd_lower_check for tool in ["holehe", "sherlock", "maigret", "theharvester"])
        timeout_limit = 120 if is_recon else 45

        escaped_cmd = recon_cmd.replace('"', '\\"')
        wsl_script = f"source /home/code/my_osint_env/bin/activate && cd /home/code && {escaped_cmd}"
        
        proc = subprocess.run(
            ["wsl", "-d", "Ubuntu", "-u", "code", "bash", "-c", wsl_script],
            capture_output=True,
            text=True,
            timeout=timeout_limit
        )
        out = proc.stdout.strip()
        err = proc.stderr.strip()

        # Clean up donation / progress spam from holehe for clean full website list
        if "holehe" in cmd_lower_check and out:
            cleaned_lines = []
            for line in out.splitlines():
                if "Donations" in line or "Twitter :" in line or "Github :" in line or "%|" in line:
                    continue
                cleaned_lines.append(line)
            out = "\n".join(cleaned_lines).strip()

        if proc.returncode == 0:
            return out if out else "[Ubuntu / my_osint_env executed successfully with exit code 0]"
        else:
            return f"[WSL Exit Code {proc.returncode}]:\n{err if err else out}"

    except subprocess.TimeoutExpired:
        return f"[TIMEOUT]: Command execution timed out after {timeout_limit} seconds."
    except Exception as e:
        return f"[WSL Execution Error]: {str(e)}"


def format_spoken_output(output, max_items=5, patois=True):
    """Generates a concise spoken summary of terminal output."""
    if not output or output.startswith("["):
        return ""
    lines = [l.strip() for l in output.splitlines() if l.strip() and not l.startswith("total ")]
    if not lines:
        return ""

    # 0. Web Intel / Live Search Results Check
    if "WEB INTEL // LIVE RESULTS:" in output or "[*] Extracted" in output:
        first_title = ""
        first_snippet = ""
        for l in lines:
            if l.startswith("[1] "):
                first_title = l[4:].strip()
            elif l.startswith("    SNIPPET: "):
                first_snippet = l.replace("    SNIPPET: ", "").strip()
                break
        
        brief = first_snippet[:150] if first_snippet else first_title
        if brief and not brief.endswith("."):
            brief += "."
        
        if patois:
            return f" Mi search di web. Di top result say: {brief}"
        else:
            return f" I searched the web. The top result reports: {brief}"

    # 1. Recon Positive Hits Check (e.g. holehe or sherlock)
    positive_hits = [
        l.replace("[+]", "").strip() for l in lines 
        if l.startswith("[+]") and not any(w in l.lower() for w in ["email used", "legend", "syntax", "rate limit"])
    ]
    if positive_hits:
        hits_str = ", ".join(positive_hits[:6])
        if patois:
            return f" Di results found active accounts on: {hits_str}."
        else:
            return f" The results found active accounts on: {hits_str}."
    elif any(l.startswith("[-]") for l in lines) and "websites checked" in output.lower():
        if patois:
            return " Checked all websites, but no registered accounts were detected."
        else:
            return " Checked all websites, but no registered accounts were detected."

    # 2. If it's a short output (e.g. single line like version or status)
    if len(lines) == 1:
        if patois:
            return f" Di output is: {lines[0]}."
        else:
            return f" The output is: {lines[0]}."

    # 3. If it's an ls output
    items = []
    for l in lines:
        parts = l.split()
        item_name = parts[-1] if len(parts) >= 9 else l
        if not item_name.startswith("."):
            items.append(item_name)

    if items:
        chosen = items[:max_items]
        if patois:
            return f" Di environment contains: {', '.join(chosen)}."
        else:
            return f" The environment contains: {', '.join(chosen)}."
    return ""


def log_action(user_message, command, output, spoken_reply):
    entry = {
        "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
        "user_message": user_message,
        "command": command,
        "target_env": "Ubuntu /home/code/my_osint_env",
        "output": output,
        "spoken_reply": spoken_reply
    }
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry) + "\n")
    except Exception as e:
        print(f"[Error writing action log]: {e}", file=sys.stderr)


def call_gemini_api(api_key, message, history, disrespect=True, patois=True):
    system_prompt = get_system_prompt(disrespect, patois)
    contents = []
    for item in history[-6:]:
        role = "user" if item.get("role") == "user" else "model"
        contents.append({
            "role": role,
            "parts": [{"text": item.get("content", "")}]
        })
    
    contents.append({
        "role": "user",
        "parts": [{"text": message}]
    })

    payload = {
        "system_instruction": {
            "parts": [{"text": system_prompt}]
        },
        "contents": contents,
        "generationConfig": {
            "temperature": 0.8,
            "maxOutputTokens": 300
        }
    }
    payload_bytes = json.dumps(payload).encode("utf-8")

    last_error = None
    for model in GEMINI_MODELS:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=payload_bytes,
            headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=14) as response:
                res_data = json.loads(response.read().decode("utf-8"))
                candidates = res_data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    texts = [p.get("text", "") for p in parts if "text" in p]
                    text_content = " ".join(texts).strip()
                    if text_content:
                        return text_content, f"Gemini ({model})"
        except Exception as e:
            last_error = e
            print(f"[Gemini model {model} attempt failed]: {e}", file=sys.stderr)
            continue

    raise Exception(f"All Gemini models exhausted. Last error: {last_error}")


class CompanionRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/status":
            status = {
                "status": "online",
                "name": "CHAPPA BOT",
                "target_env": "Ubuntu (my_osint_env)",
                "gemini_active": bool(DEFAULT_GEMINI_API_KEY)
            }
            body_bytes = json.dumps(status).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body_bytes)))
            self.end_headers()
            self.wfile.write(body_bytes)
            return

        if self.path == "/api/logs":
            logs = []
            if os.path.exists(LOG_FILE):
                with open(LOG_FILE, "r", encoding="utf-8") as f:
                    for line in f:
                        if line.strip():
                            try:
                                logs.append(json.loads(line))
                            except:
                                pass
            body_bytes = json.dumps({"logs": logs[-20:]}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body_bytes)))
            self.end_headers()
            self.wfile.write(body_bytes)
            return
        
        return super().do_GET()

    def do_POST(self):
        if self.path == "/api/chat":
            content_length = int(self.headers.get("Content-Length", 0))
            raw_body = self.rfile.read(content_length)
            try:
                data = json.loads(raw_body.decode("utf-8"))
            except Exception as e:
                err_bytes = json.dumps({"error": f"Invalid JSON: {str(e)}"}).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_bytes)))
                self.end_headers()
                self.wfile.write(err_bytes)
                return

            message = data.get("message", "").strip()
            history = data.get("history", [])
            provider = data.get("provider", "gemini")
            api_key = data.get("apiKey", "").strip() or DEFAULT_GEMINI_API_KEY
            disrespect = data.get("disrespect", True)
            patois = data.get("patois", True)
            speak_output = data.get("speakOutput", True)

            if not message:
                err_bytes = json.dumps({"error": "Empty message"}).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_bytes)))
                self.end_headers()
                self.wfile.write(err_bytes)
                return

            response_raw = ""
            active_provider = "CHAPPA Core"

            try:
                if api_key:
                    response_raw, active_provider = call_gemini_api(api_key, message, history, disrespect=disrespect, patois=patois)
                else:
                    response_raw = generate_builtin_reply(message, disrespect=disrespect, patois=patois)
            except Exception as err:
                print(f"[Error calling Gemini]: {err}", file=sys.stderr)
                response_raw = generate_builtin_reply(message, disrespect=disrespect, patois=patois)
                active_provider = "CHAPPA Fallback"

            # Parse <antigravity> tags
            antigravity_pattern = re.compile(r"<antigravity>(.*?)</antigravity>", re.DOTALL | re.IGNORECASE)
            match = antigravity_pattern.search(response_raw)
            executed_command = None
            command_output = None

            if match:
                executed_command = match.group(1).strip()
                spoken_reply = antigravity_pattern.sub("", response_raw).strip()
                print(f"[ANTIGRAVITY / UBUNTU EXEC]: Running: {executed_command}")
                command_output = execute_antigravity_command(executed_command, message)
                log_action(message, executed_command, command_output, spoken_reply)
            else:
                spoken_reply = response_raw

            spoken_clean = spoken_reply.replace("**", "").replace("*", "").replace("`", "").strip()

            # If user wants output spoken aloud and command produced output
            if speak_output and command_output:
                spoken_extra = format_spoken_output(command_output, patois=patois)
                if spoken_extra and spoken_extra not in spoken_clean:
                    spoken_clean += spoken_extra

            # Extract structured search items if search command was run
            search_items = []
            search_query = None
            if executed_command and any(executed_command.lower().strip().startswith(p) for p in ["search ", "search:", "websearch ", "google "]):
                search_query = re.sub(r'^(search:|search|websearch|google)\s*', '', executed_command.strip(), flags=re.I).strip(' "\'')
                if search_query:
                    search_items, _ = fetch_web_search(search_query, max_results=5)

            open_trade_radar = bool(executed_command and any(executed_command.lower().strip().startswith(p) for p in ["tradehelper", "traderadar", "chart"]))

            payload = {
                "reply": spoken_clean,
                "raw_reply": response_raw,
                "command": executed_command,
                "command_output": command_output,
                "search_results": search_items,
                "search_query": search_query,
                "open_trade_radar": open_trade_radar,
                "disrespect": disrespect,
                "patois": patois,
                "target_env": "Ubuntu (/home/code/my_osint_env)",
                "provider": active_provider
            }
            body_bytes = json.dumps(payload).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body_bytes)))
            self.end_headers()
            self.wfile.write(body_bytes)
            return

        elif self.path == "/api/tradehelper":
            content_length = int(self.headers.get("Content-Length", 0))
            raw_body = self.rfile.read(content_length)
            try:
                data = json.loads(raw_body.decode("utf-8"))
            except Exception as e:
                err_bytes = json.dumps({"error": f"Invalid JSON: {str(e)}"}).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_bytes)))
                self.end_headers()
                self.wfile.write(err_bytes)
                return

            images = data.get("images", [])
            image_data = data.get("image", "").strip()
            if not images and image_data:
                images = [image_data]

            symbol = data.get("symbol", "").strip()
            timeframe = data.get("timeframe", "").strip()
            patois = data.get("patois", True)
            api_key = data.get("apiKey", "").strip() or DEFAULT_GEMINI_API_KEY

            if not images:
                err_bytes = json.dumps({"error": "No image data provided for chart analysis"}).encode("utf-8")
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_bytes)))
                self.end_headers()
                self.wfile.write(err_bytes)
                return

            try:
                analysis, model_used = analyze_chart_with_vision(
                    images=images,
                    patois=patois,
                    symbol=symbol,
                    timeframe=timeframe,
                    api_key=api_key
                )
                spoken = analysis.get("spoken_summary_patois" if patois else "spoken_summary_english") or analysis.get("summary", "")

                res_payload = {
                    "status": "success",
                    "analysis": analysis,
                    "spoken": spoken,
                    "model": model_used
                }
                body_bytes = json.dumps(res_payload).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body_bytes)))
                self.end_headers()
                self.wfile.write(body_bytes)
            except Exception as err:
                print(f"[TradeHelper Vision Error]: {err}", file=sys.stderr)
                err_bytes = json.dumps({"error": f"Vision Analysis Failed: {str(err)}"}).encode("utf-8")
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_bytes)))
                self.end_headers()
                self.wfile.write(err_bytes)
            return

        elif self.path == "/api/open-terminal":
            try:
                # Launches real Ubuntu WSL terminal window with my_osint_env activated
                subprocess.Popen(['cmd.exe', '/c', 'start', 'wsl', '-d', 'Ubuntu', '-u', 'code', '-e', 'bash', '-c', 'source /home/code/my_osint_env/bin/activate; exec bash'])
                res = json.dumps({"status": "success", "message": "Terminal launched"}).encode('utf-8')
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(res)))
                self.end_headers()
                self.wfile.write(res)
            except Exception as e:
                err_b = json.dumps({"error": str(e)}).encode('utf-8')
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(err_b)))
                self.end_headers()
                self.wfile.write(err_b)
            return

        self.send_response(404)
        self.end_headers()


def run_server():
    server_address = ("", PORT)
    httpd = ThreadingHTTPServer(server_address, CompanionRequestHandler)
    print(f"=================================================")
    print(f" CHAPPA BOT (Antigravity Engine) Online: http://localhost:{PORT}")
    print(f" Target Environment: Ubuntu -> /home/code/my_osint_env")
    print(f" Features: Disrespect Toggle, Spoken Output, Push-To-Talk")
    print(f"=================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        httpd.shutdown()


if __name__ == "__main__":
    run_server()
