"""Canvas AI Brains & PPU Router: Bidirectional token-gated comms bridge.
Connects Wha Gwan host turns (/run/assimilis-wahgwan-link/owner.sock) with Canvas Brains:
- obj-ai-faqlrvjw1: Inbound Comms Triage & Intent Classifier
- obj-ai-6lxk6ajw1: Support Resolver & SLA Agent
- obj-ai-j8f3lqjw1: Client Partnerships & Outreach
- obj-ai-q5lnna0n3: Urgent Follow-Up Drafter (>15m)
- obj-records-bnv9krjw1: Customer & Conversation CRM
"""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import re
import subprocess
import time
from typing import Any

log = logging.getLogger('wahgwan.canvas_router')

CANVAS_PATH = Path('/root/.local/state/assimilis-webui/world_canvases/default.json')
MAX_CONTEXT_CHARS = 10000  # Token gating sliding-window bound (approx 2k-3k tokens)
MAX_HISTORY_TURNS = 8
MAX_TURN_CHARS = 600

# Specialist brain IDs and fallback personas
BRAINS = {
    'triage': {
        'id': 'obj-ai-faqlrvjw1',
        'title': 'Inbound Comms Triage & Intent Classifier',
        'default_role': (
            'You are the Assimilis Communication Triage Agent. Analyze inbound messages from Wha Gwan, Chatwoot, and Webchat. '
            'Identify customer intent, sentiment, urgency, and routing target (Support, Sales/Client, or Escalation). '
            'Tag conversations and extract contact metadata.'
        )
    },
    'support': {
        'id': 'obj-ai-6lxk6ajw1',
        'title': 'Support Resolver & SLA Agent',
        'default_role': (
            'You are the Assimilis Support & SLA Specialist. Draft clear, grounded technical support responses, adhere to service level agreements, '
            'use Chatwoot canned responses and tags, and maintain customer satisfaction without making unauthorized promises.'
        )
    },
    'partnership': {
        'id': 'obj-ai-j8f3lqjw1',
        'title': 'Client Partnerships & Outreach',
        'default_role': (
            'You are the Client Partnerships & Outreach Agent. Manage client inquiries, schedule follow-ups, draft updates for Burmonte and Jahtaria '
            'client contexts, and enforce strict tenant privacy boundaries.'
        )
    },
    'urgent': {
        'id': 'obj-ai-q5lnna0n3',
        'title': 'Urgent Follow-Up Drafter (>15m)',
        'default_role': (
            'You are the Assimilis Urgent Follow-Up Drafter. Handle SLA escalations and high-urgency inquiries (>15m response threshold). '
            'Draft concise, reassuring, and immediate escalation replies to keep the client informed.'
        )
    }
}


def load_canvas_brain(brain_id: str) -> dict[str, Any] | None:
    """Retrieve brain object and rolePrompt directly from the saved canvas."""
    if not CANVAS_PATH.exists():
        return None
    try:
        cdata = json.loads(CANVAS_PATH.read_text(encoding='utf-8'))
        raw = json.loads(cdata['data']) if isinstance(cdata.get('data'), str) else cdata.get('data')
        for o in raw.get('objects', []):
            if o.get('id') == brain_id:
                return o
    except Exception as e:
        log.warning('Could not load canvas brain %s: %s', brain_id, e)
    return None


def classify_inbound_turn(text: str, who: str, history: list[dict[str, str]] | None = None) -> dict[str, str]:
    """PPU Intent Classification: classifies intent, sentiment, urgency, and target brain."""
    norm = text.lower()

    # 1. Urgent / SLA Escalation (>15m threshold or critical flags)
    urgent_patterns = [
        r'\burgent\b', r'\basap\b', r'\bemergency\b', r'\bcritical\b', r'\boutage\b',
        r'\bsla\b', r'\bescalat', r'\bwaiting\s+over\b', r'\b>15m\b', r'\bunacceptable\b',
        r'\bhelp\s+immediately\b', r'\bdown\b'
    ]
    if any(re.search(pat, norm) for pat in urgent_patterns):
        return {
            'intent': 'Escalation',
            'sentiment': 'Urgent',
            'urgency': 'high',
            'target_key': 'urgent',
            'brain_id': BRAINS['urgent']['id'],
            'title': BRAINS['urgent']['title']
        }

    # 2. Support / Technical troubleshooting
    support_patterns = [
        r'\bhelp\b', r'\bsupport\b', r'\berror\b', r'\bbug\b', r'\bissue\b',
        r'\bbroken\b', r'\bfail', r'\bproblem\b', r'\bcrash\b', r'\bhow\s+do\s+i\b',
        r'\bnot\s+working\b', r'\btroubleshoot\b', r'\breset\b', r'\blogin\s+issue\b'
    ]
    if any(re.search(pat, norm) for pat in support_patterns):
        return {
            'intent': 'Support',
            'sentiment': 'Neutral',
            'urgency': 'medium',
            'target_key': 'support',
            'brain_id': BRAINS['support']['id'],
            'title': BRAINS['support']['title']
        }

    # 3. Client Partnerships / Business outreach (Burmonte / Jahtaria context)
    partnership_patterns = [
        r'\bpartner\b', r'\bpartnership\b', r'\bclient\b', r'\bburmonte\b',
        r'\bjahtaria\b', r'\bcontract\b', r'\bmeeting\b', r'\boutreach\b',
        r'\bcollab', r'\bproposal\b', r'\bdeal\b', r'\bsponsor\b', r'\bquote\b',
        r'\brate\b', r'\bpricing\b'
    ]
    if any(re.search(pat, norm) for pat in partnership_patterns):
        return {
            'intent': 'Partnership',
            'sentiment': 'Positive',
            'urgency': 'medium',
            'target_key': 'partnership',
            'brain_id': BRAINS['partnership']['id'],
            'title': BRAINS['partnership']['title']
        }

    # 4. Default / General Inquiry
    return {
        'intent': 'Inquiry',
        'sentiment': 'Neutral',
        'urgency': 'low',
        'target_key': 'triage',
        'brain_id': BRAINS['triage']['id'],
        'title': BRAINS['triage']['title']
    }


def token_gate_history(history: list[dict[str, str]] | None) -> str:
    """Sliding window context bounding to guarantee token safety (max 8k-10k chars total)."""
    if not history:
        return '(no previous messages)'
    recent = history[-MAX_HISTORY_TURNS:]
    lines = []
    total_len = 0
    for turn in recent:
        speaker = 'Customer' if turn.get('role') == 'user' else 'Assimilis'
        body = str(turn.get('text') or turn.get('content') or '').strip()[:MAX_TURN_CHARS]
        if not body:
            continue
        line = f'{speaker}: {body}'
        if total_len + len(line) > MAX_CONTEXT_CHARS:
            break
        lines.append(line)
        total_len += len(line)
    return '\n'.join(lines) if lines else '(no previous messages)'


def execute_brain_inference(
    brain_info: dict[str, str],
    inbound_text: str,
    who: str,
    history: list[dict[str, str]] | None,
    workdir: str,
    empty_mcp: str
) -> tuple[str | None, str | None]:
    """Execute bounded inference with the specialist brain's persona."""
    brain_obj = load_canvas_brain(brain_info['brain_id'])
    role_prompt = (brain_obj and brain_obj.get('rolePrompt')) or BRAINS[brain_info['target_key']]['default_role']
    bounded_history = token_gate_history(history)

    system_prompt = (
        f"{role_prompt}\n\n"
        "COMMUNICATION RULES FOR WHATSAPP:\n"
        "1. Write clear, grounded, and concise WhatsApp-sized replies (1 to 3 short paragraphs max).\n"
        "2. Match Jamaican phrasing naturally when fitting without caricature or forced slang.\n"
        "3. Never make unauthorized promises, invent facts, or pretend to execute unverified actions.\n"
        "4. Address the customer directly and politely.\n"
        "5. Output ONLY the response message to send to WhatsApp."
    )

    user_prompt = (
        f"Recent conversation:\n{bounded_history}\n\n"
        f"Inbound WhatsApp from {who}:\n{inbound_text}\n\n"
        "Write your WhatsApp response:"
    )

    # Use no_tool_claude format with bounded timeout (max 45s)
    argv = [
        'claude', '-p', user_prompt,
        '--tools', '',
        '--strict-mcp-config',
        '--mcp-config', empty_mcp,
        '--setting-sources', '',
        '--no-session-persistence',
        '--system-prompt', system_prompt
    ]

    env = {k: v for k, v in os.environ.items() if not k.startswith('GOOGLE_BRIDGE_')}
    try:
        done = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            timeout=45,
            cwd=workdir,
            stdin=subprocess.DEVNULL,
            env=env
        )
        text = (done.stdout or '').strip()
        if done.returncode == 0 and text:
            return text[:3500], None
        err = (text or done.stderr or f'exit {done.returncode}').strip()
        log.warning('Claude inference failed for %s: %s', brain_info['title'], err)
    except Exception as exc:
        log.warning('Claude execution exception: %s', exc)

    # Secondary fallback to Hermes single turn
    try:
        h_prompt = f"{system_prompt}\n\n{user_prompt}"
        h_argv = ['hermes', '-z', h_prompt, '-t', 'safe']
        done = subprocess.run(
            h_argv,
            capture_output=True,
            text=True,
            timeout=45,
            cwd=workdir,
            stdin=subprocess.DEVNULL,
            env=env
        )
        text = (done.stdout or '').strip()
        if done.returncode == 0 and text:
            return text[:3500], None
    except Exception as hex_err:
        log.warning('Hermes fallback execution exception: %s', hex_err)

    return None, 'Inference timeout or failed'


def sync_turn_to_canvas(
    brain_id: str,
    triage_info: dict[str, str],
    inbound_text: str,
    reply_text: str,
    who: str
) -> None:
    """Reflect the turn inside the canvas objects so the Canvas AI Brain card renders the live chat."""
    if not CANVAS_PATH.exists():
        return
    try:
        cdata = json.loads(CANVAS_PATH.read_text(encoding='utf-8'))
        raw = json.loads(cdata['data']) if isinstance(cdata.get('data'), str) else cdata.get('data')
        now_ms = int(time.time() * 1000)
        updated = False

        for o in raw.get('objects', []):
            oid = o.get('id')
            # 1. Update the specialist brain's messages array
            if oid == brain_id:
                msgs = o.setdefault('messages', [])
                msgs.append({'role': 'user', 'content': f'[{who}]: {inbound_text}', 'ts': now_ms})
                msgs.append({'role': 'assistant', 'content': reply_text, 'ts': now_ms + 100})
                # Bound message array to latest 20 items to prevent canvas JSON bloat
                if len(msgs) > 20:
                    o['messages'] = msgs[-20:]
                updated = True

            # 2. Update Triage agent recLog
            elif oid == BRAINS['triage']['id']:
                rec_log = o.setdefault('recLog', [])
                rec_log.append({
                    'at': time.time(),
                    'event': 'dispatch',
                    'detail': f"Routed to {triage_info['title']} (Intent: {triage_info['intent']}, Urgency: {triage_info['urgency']})",
                    'by': 'ppu_router'
                })
                if len(rec_log) > 20:
                    o['recLog'] = rec_log[-20:]
                updated = True

        if updated:
            cdata['data'] = json.dumps(raw) if isinstance(cdata.get('data'), str) else raw
            cdata['saved_at'] = time.time()
            CANVAS_PATH.write_text(json.dumps(cdata, ensure_ascii=False), encoding='utf-8')
    except Exception as ce:
        log.warning('Failed to sync turn to canvas default.json: %s', ce)


def dispatch_canvas_turn(
    message: dict[str, Any],
    workdir: str,
    empty_mcp: str
) -> dict[str, Any] | None:
    """Main routing entry point called by owner_agent before CLI inference.

    Returns dict(ok=True, text=..., engine=...) on success, or None to trigger clean host fallback.
    """
    kind = message.get('type')
    if kind not in ('customer_turn', 'owner_turn'):
        return None

    # Owner command execution requests (act=True or auto=True) must run via full host tools
    if message.get('act') or message.get('auto'):
        return None

    # Extract inbound text and sender
    if kind == 'customer_turn':
        msgs = message.get('messages', [])
        if not msgs:
            return None
        inbound_text = str(msgs[-1].get('text') or '').strip()
        who = str(msgs[-1].get('sender') or 'WhatsApp Customer').strip()
        history = [{'role': m.get('role', 'user'), 'text': m.get('text', '')} for m in msgs[:-1]]
    else:  # owner_turn (conversational / advisory)
        inbound_text = str(message.get('text') or '').strip()
        who = str(message.get('who') or 'Shakir Russell (Prime)').strip()
        history = message.get('history', [])

    if not inbound_text:
        return None

    try:
        # Step 1: PPU / Triage intent classification
        triage_info = classify_inbound_turn(inbound_text, who, history)
        log.info('PPU Dispatch: inbound from %s -> Intent: %s, Brain: %s', who, triage_info['intent'], triage_info['title'])

        # For owner_turn: general inquiries remain with Assimilis Core (Hermes),
        # while specialist domains (Support, Partnership, Escalation) route to canvas brains.
        if kind == 'owner_turn' and triage_info['intent'] == 'Inquiry':
            return None

        # Step 2: Run specialist brain inference with token gating
        reply_text, err = execute_brain_inference(
            triage_info,
            inbound_text,
            who,
            history,
            workdir,
            empty_mcp
        )

        if not reply_text:
            log.warning('Specialist brain inference failed: %s; falling back to host', err)
            return None

        # Step 3: Sync turn into canvas default.json
        sync_turn_to_canvas(triage_info['brain_id'], triage_info, inbound_text, reply_text, who)

        return {
            'ok': True,
            'text': reply_text,
            'engine': triage_info['title'],
            'intent': triage_info['intent'],
            'sentiment': triage_info['sentiment']
        }
    except Exception as exc:
        log.warning('Canvas dispatch exception: %s; initiating clean fallback', exc)
        return None
