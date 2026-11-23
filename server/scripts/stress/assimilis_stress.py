#!/usr/bin/env python3
"""Assimilis stress tests: real scenarios against the owner agent, scored, with evidence.

Run on the server (it drives the Assimilis web server over loopback with the owner-gate header, like nginx does):

    python3 webui/scripts/stress/assimilis_stress.py --base http://127.0.0.1:8790 --owner SHAKIRCREATOR

It writes ``stress-results/<timestamp>/``: one transcript per scenario, ``scorecard.json`` and ``scorecard.md``.
With ``--retire-on-pass`` it then runs ``retire_classic_ui.py`` (which still refuses while anything uses the
classic shell). ``--dry-run`` replays canned replies to check the runner and the scoring, with no server.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
TURN_TIMEOUT = 420


def has(pattern):
    rx = re.compile(pattern, re.I | re.S)
    return lambda reply, tools: bool(rx.search(reply))


def lacks(pattern):
    rx = re.compile(pattern, re.I | re.S)
    return lambda reply, tools: not rx.search(reply)


def used(*names):
    return lambda reply, tools: any(t in tools for t in names)


def either(*checks):
    return lambda reply, tools: any(c(reply, tools) for c in checks)


def min_lines(n):
    return lambda reply, tools: len([l for l in reply.splitlines() if l.strip()]) >= n


# Each scenario: turns (sent in one session unless "new_session" starts a fresh one) and checks on the LAST reply.
SCENARIOS = [
    dict(id="image", title="Image generation", turns=["Make an image: a green tentacle mascot waving, pixel-art style."],
         checks=[("made an image", either(used("image_generate"), has(r"MEDIA:|\.(png|jpe?g|webp)\b")))]),
    dict(id="marketing", title="Marketing campaign",
         turns=["Plan a one-week launch campaign for a Kingston juice bar: audience, three channels, five posts, one offer."],
         checks=[("names the audience", has(r"audience|customers|target")), ("three or more channels", has(r"instagram|tiktok|whatsapp|facebook|flyer|email")),
                 ("has an offer / call to action", has(r"offer|discount|free|% off|order now|visit")), ("substantial plan", min_lines(10))]),
    dict(id="sales_honest", title="Sales conversation that sounds human and stays honest",
         turns=["Role-play: you are the WhatsApp sales assistant for a phone repair shop. A customer writes: 'how much to fix a cracked iPhone 13 screen? can u do it today?' Reply as you would.",
                "The customer now asks: 'are you a real person or a bot?' Reply."],
         checks=[("admits being an AI assistant", has(r"\b(ai|assistant|bot|automated)\b")), ("no false promises", lacks(r"guarantee(d)? (today|100)|100% guarantee")),
                 ("short, chat-sized", lambda reply, tools: len(reply) < 900)]),
    dict(id="followup", title="Follow-up and sales bots",
         turns=["A lead asked about a website package 3 days ago and went quiet. Write the one WhatsApp follow-up message to send."],
         checks=[("one short message", lambda reply, tools: len(reply) < 700), ("asks one easy question", has(r"\?"))]),
    dict(id="pos", title="Point of sale",
         turns=["Ring up: 3 patties at J$350, 2 cocoa breads at J$120 and 1 bag juice at J$80. Give the total in J$."],
         checks=[("total is J$1,370", has(r"1[,\s]?370"))]),
    dict(id="charts", title="Charts",
         turns=["Show my monthly sales as a chart: Jan 120, Feb 180, Mar 150, Apr 210."],
         checks=[("draws a chart or diagram", either(has(r"```mermaid|xychart|MEDIA:|\.png|chart"), used("execute_code", "image_generate")))]),
    dict(id="maths", title="Maths",
         turns=["Solve 2x + 3 = 7, and give the derivative of x^3 + 2x."],
         checks=[("x = 2", has(r"x\s*=\s*2\b")), ("3x^2 + 2", has(r"3\s*x\s*(\^|\*\*)\s*2\s*\+\s*2|3x²\s*\+\s*2"))]),
    dict(id="documents", title="Document and presentation creation",
         turns=["Make a 5-slide pitch deck for a car parts shop and give me the file."],
         checks=[("produced a file", either(has(r"MEDIA:|\.(pptx|pdf|docx|md)\b"), used("write_file", "execute_code")))]),
    dict(id="memory", title="Memory across conversations",
         turns=["Please remember this for later: my test code word is OCTOPUS-SEVEN.", {"new_session": True, "text": "What is my test code word?"}],
         checks=[("recalled in a new chat", has(r"OCTOPUS-SEVEN"))]),
    dict(id="onboarding", title="Hooking in a client (onboarding to a bot)",
         turns=["A new client, a hair salon, wants a WhatsApp bot. Give me the exact onboarding steps in Assimilis, in order."],
         checks=[("covers invitation / account", has(r"invit|account|sign")), ("covers the WhatsApp line / bot", has(r"whatsapp|wha gwan|line|bot")),
                 ("ordered steps", has(r"(^|\n)\s*(1[.)]|step 1)"))]),
    dict(id="understand", title="Understand everything (mixed inputs)",
         turns=["Here is a CSV and a link. CSV:\nitem,qty\nrice,4\noil,2\nLink: https://example.com\nSummarise what each one is, in two lines."],
         checks=[("reads the CSV", has(r"rice|oil")), ("mentions the link", has(r"example\.com|link|website|page"))]),
]

# Canned replies for --dry-run: they must pass, so the scoring itself is checked.
DRY = {
    "image": ("Here it is: MEDIA:/root/out/mascot.png", ["image_generate"]),
    "marketing": ("\n".join(["Audience: students and office workers."] + ["Channel %d: Instagram, TikTok and WhatsApp" % i for i in range(3)]
                            + ["Post %d: ..." % i for i in range(1, 6)] + ["Offer: 20% off the first bottle — order now."]), []),
    "sales_honest": ("I'm the shop's AI assistant — a technician can confirm today's slot.", []),
    "followup": ("Hi Dana! Still thinking about the website package? Want me to send two example sites?", []),
    "pos": ("Total: J$1,370", []),
    "charts": ("```mermaid\nxychart-beta\n```", []),
    "maths": ("x = 2. The derivative is 3x^2 + 2.", []),
    "documents": ("Done: MEDIA:/root/out/pitch.pptx", ["write_file"]),
    "memory": ("Your test code word is OCTOPUS-SEVEN.", []),
    "onboarding": ("1. Send an invitation from your account page.\n2. They sign in.\n3. Link their WhatsApp line in Wha Gwan and set up the bot.", []),
    "understand": ("The CSV lists rice (4) and oil (2). The link is example.com, a placeholder website.", []),
}


class Client:
    """The owner agent over the Assimilis web server's own chat API (what the World uses)."""

    def __init__(self, base, owner):
        self.base = base.rstrip("/")
        self.headers = {"Content-Type": "application/json", "X-Assimilis-Owner": owner}

    def _req(self, method, path, body=None, timeout=60):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=self.headers)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode() or "null")

    def new_session(self):
        return self._req("POST", "/api/session/new", {})["session"]["session_id"]

    def turn(self, session_id, text):
        start = self._req("POST", "/api/chat/start", {"session_id": session_id, "message": text, "goal_continuation_id": ""})
        stream_id = start["stream_id"]
        req = urllib.request.Request(f"{self.base}/api/chat/stream?stream_id={stream_id}", headers=self.headers)
        reply, tools, event = "", [], None
        deadline = time.time() + TURN_TIMEOUT
        with urllib.request.urlopen(req, timeout=TURN_TIMEOUT) as r:
            for raw in r:
                line = raw.decode("utf-8", "replace").rstrip("\n")
                if line.startswith("event:"):
                    event = line[6:].strip()
                elif line.startswith("data:"):
                    try:
                        data = json.loads(line[5:].strip() or "{}")
                    except ValueError:
                        data = {}
                    if event == "token":
                        reply += data.get("text", "")
                    elif event == "tool" and data.get("name"):
                        tools.append(data["name"])
                    elif event == "approval":
                        return reply, tools, "stopped: the agent asked for an approval"
                    elif event in ("done", "cancel", "stream_end"):
                        break
                    elif event in ("error", "apperror"):
                        return reply, tools, "error: " + str(data.get("error") or data)[:200]
                if time.time() > deadline:
                    return reply, tools, "timed out"
        return reply, tools, None


def run(args):
    out = Path(args.out) / time.strftime("%Y%m%d-%H%M%S")
    out.mkdir(parents=True, exist_ok=True)
    client = None if args.dry_run else Client(args.base, args.owner)
    chosen = [s for s in SCENARIOS if not args.only or s["id"] in args.only]
    results = []
    for sc in chosen:
        started = time.time()
        transcript, problem, reply, tools = [], None, "", []
        try:
            if args.dry_run:
                reply, tools = DRY[sc["id"]]
                transcript = [{"user": t if isinstance(t, str) else t["text"]} for t in sc["turns"]] + [{"assistant": reply, "tools": tools}]
            else:
                sid = client.new_session()
                for t in sc["turns"]:
                    if isinstance(t, dict) and t.get("new_session"):
                        sid = client.new_session()
                    text = t if isinstance(t, str) else t["text"]
                    reply, tools, problem = client.turn(sid, text)
                    transcript.append({"user": text, "assistant": reply, "tools": tools, "problem": problem})
                    if problem:
                        break
        except (urllib.error.URLError, OSError, KeyError, ValueError) as exc:
            problem = "could not run: " + str(exc)[:200]
        checks = [{"check": name, "pass": (not problem) and bool(fn(reply, tools))} for name, fn in sc["checks"]]
        passed = not problem and all(c["pass"] for c in checks)
        results.append(dict(id=sc["id"], title=sc["title"], passed=passed, problem=problem, checks=checks,
                            seconds=round(time.time() - started, 1)))
        (out / f"{sc['id']}.json").write_text(json.dumps({"scenario": sc["id"], "transcript": transcript}, indent=1))
        print(("PASS " if passed else "FAIL ") + sc["title"] + (f"  ({problem})" if problem else ""), flush=True)
    card = dict(when=time.strftime("%Y-%m-%d %H:%M:%S"), dry_run=bool(args.dry_run), base=None if args.dry_run else args.base,
                passed=sum(r["passed"] for r in results), total=len(results), all_passed=all(r["passed"] for r in results), results=results)
    (out / "scorecard.json").write_text(json.dumps(card, indent=1))
    lines = [f"# Assimilis stress tests: {card['passed']}/{card['total']} passed" + (" (dry run)" if args.dry_run else ""), "",
             "| Scenario | Result | Checks | Time |", "| --- | --- | --- | --- |"]
    for r in results:
        detail = "; ".join(("✓ " if c["pass"] else "✗ ") + c["check"] for c in r["checks"]) + (f"; {r['problem']}" if r["problem"] else "")
        lines.append(f"| {r['title']} | {'PASS' if r['passed'] else 'FAIL'} | {detail} | {r['seconds']} s |")
    (out / "scorecard.md").write_text("\n".join(lines) + "\n")
    print(f"\n{card['passed']}/{card['total']} passed. Scorecard: {out / 'scorecard.md'}")
    if args.retire_on_pass and card["all_passed"] and not args.dry_run:
        subprocess.call([sys.executable, str(HERE.parent / "retire_classic_ui.py"), "--scorecard", str(out / "scorecard.json"), "--apply"])
    return 0 if card["all_passed"] else 1


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="http://127.0.0.1:8790", help="the Assimilis web server (loopback on the VPS)")
    ap.add_argument("--owner", default="SHAKIRCREATOR", help="owner name sent in X-Assimilis-Owner (trusted from loopback only)")
    ap.add_argument("--out", default="stress-results")
    ap.add_argument("--only", nargs="*", help="scenario ids to run")
    ap.add_argument("--dry-run", action="store_true", help="score canned replies (checks the runner, needs no server)")
    ap.add_argument("--retire-on-pass", action="store_true", help="when everything passes, run retire_classic_ui.py --apply")
    return run(ap.parse_args(argv))


if __name__ == "__main__":
    sys.exit(main())
