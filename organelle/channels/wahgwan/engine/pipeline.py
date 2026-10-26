"""Wha Gwan message pipeline: one verified inbound message -> one decision.

Stages run in a fixed order and each either decides or passes the turn on.
Everything the stages read (identity, bot, flags, counters) is resolved on
the server by the caller from canonical state; the message text and display
names are never trusted for authority. The decision is carried out elsewhere:
replies still go through the outbox, approval and the last-mile recheck.
"""
from dataclasses import dataclass, field
import re
from typing import Optional

from . import commands

RATE_LIMIT = 8          # inbound messages per conversation per minute before the bot goes quiet
STRIKES = 3             # rate-limit hits in an hour before the chat is quieted and the owner alerted
OWNER_MARK = 'Assimilis · '
OWNER_ERROR = 'Assimilis error: '
OWNER_WAKE = re.compile(r'(?is)^\s*(?:hey|yow|yo|ok|okay|hello|hi)[\s,]+eden(?=$|[\s,.:;!-])[\s,.:;!-]*(.*)$')


@dataclass(frozen=True)
class Turn:
    channel: str
    account_id: str
    conversation_id: str
    sender: str                 # provider-verified address
    text: str
    provider_message_id: str
    forwarded: bool = False
    from_self: bool = False     # the linked line's own outgoing message


@dataclass(frozen=True)
class Context:
    bot: Optional[dict]
    identity: Optional[dict]    # canonical account mapped from a verified number, or None
    account_scope_kind: str     # 'business' or 'personal'
    account_tenant: Optional[str]
    account_owner_id: Optional[str]
    quiet: bool = False
    ignored: bool = False
    handoff_active: bool = False
    own_provider_ids: frozenset = field(default_factory=frozenset)
    has_byok_key: bool = False
    recent_inbound: int = 0
    strikes: int = 0
    assigned_handoff: bool = False
    owner_agents: bool = False  # this line belongs to a creator or admin


@dataclass(frozen=True)
class Decision:
    action: str
    reason: str = ''
    text: Optional[str] = None
    reply: Optional[str] = None
    runtime: Optional[str] = None
    alert: Optional[str] = None
    command: Optional[dict] = None


def echo_guard(turn, ctx):
    if turn.from_self or turn.provider_message_id in ctx.own_provider_ids:
        return Decision('drop', 'echo of our own send')
    if turn.text.startswith((OWNER_MARK, OWNER_ERROR)):
        return Decision('drop', 'echo marker')
    return None


def own_line(ctx):
    identity = ctx.identity or {}
    return ctx.account_scope_kind == 'personal' and ctx.account_owner_id == identity.get('id')


def command_stage(turn, ctx):
    level = commands.tier(ctx.identity)
    parsed = commands.parse(turn.text)
    if level is None or parsed is None or turn.forwarded:
        return None
    name, argument = parsed
    if name == 'yes':
        return Decision('confirm', 'confirmation', text=argument) if level in ('creator', 'developer') and own_line(ctx) else None
    if name == 'unknown':
        return Decision('command_unknown', 'unknown command', reply='Unknown command. Send cmd: help.')
    if name == 'system':
        if level == 'admin':
            return Decision('command_denied', 'tier', reply=commands.SYSTEM_DENIED)
        if level not in ('creator', 'developer'):
            return Decision('command_denied', 'tier', reply=commands.DENIED)
        if not own_line(ctx):
            return Decision('command_denied', 'own line only', reply=commands.OWN_LINE_ONLY)
        return Decision('confirm_required', 'system request', text=argument, runtime='assimilis')
    identity = ctx.identity
    own_business = ctx.account_scope_kind == 'business' and identity.get('tenant_id') == ctx.account_tenant
    if not commands.authorized(level, name, own_business=own_business, assigned=own_business and ctx.assigned_handoff):
        return Decision('command_denied', 'tier', reply=commands.DENIED)
    return Decision('command', 'command', command=dict(name=name, argument=argument, tier=level, user_id=identity['id']))


def owner_stage(turn, ctx):
    level = commands.tier(ctx.identity)
    wake = OWNER_WAKE.match(turn.text)
    # "hey Eden" is the owner's door only on their own line; elsewhere it is plain text.
    if level not in ('creator', 'developer', 'admin') or not wake or turn.forwarded or not own_line(ctx):
        return None
    request = wake[1].strip() or 'Status report, please.'
    if level == 'admin':
        if commands.is_system_request(request):
            return Decision('command_denied', 'tier', reply=commands.SYSTEM_DENIED)
        return Decision('command', 'help', command=dict(name='help', argument='', tier=level, user_id=ctx.identity['id']))
    if commands.is_system_request(request):
        return Decision('confirm_required', 'system request', text=request, runtime='assimilis')
    return Decision('owner_turn', 'owner request', text=request, runtime='assimilis')


def quiet_stage(turn, ctx):
    if ctx.ignored:
        return Decision('drop', 'ignored chat')
    if ctx.quiet:
        return Decision('drop', 'quiet chat')
    return None


def bot_stage(turn, ctx):
    if not ctx.bot:
        return Decision('drop', 'no bot on this line')
    if ctx.bot.get('enabled') is not True:
        return Decision('drop', 'bot switched off')
    return None


def wake_stage(turn, ctx):
    word = (ctx.bot or {}).get('wake_word')
    if not word:
        return None
    match = re.match(r'(?is)^\s*' + re.escape(word.strip()) + r'(?=$|[\s,.:;!?-])[\s,.:;!?-]*(.*)$', turn.text)
    if not match:
        return Decision('drop', 'no wake word')
    return Decision('continue', 'woken', text=match[1].strip())


def rate_stage(turn, ctx):
    if ctx.recent_inbound >= RATE_LIMIT:
        if ctx.strikes + 1 >= STRIKES:
            return Decision('quiet_and_alert', 'strikes', alert='owner')
        return Decision('drop', 'rate_limited')
    return None


def handoff_stage(turn, ctx):
    return Decision('handoff', 'a person is handling this chat') if ctx.handoff_active else None


def runtime_stage(turn, ctx):
    # A client's bot answers only with that client's own key; never the owner's.
    # Only a creator or admin line may fall back to that owner's own agents.
    if not ctx.owner_agents and (not ctx.bot.get('provider') or not ctx.has_byok_key):
        return Decision('not_configured', 'no client key', alert='owner')
    return Decision('ai_turn', 'client bot', runtime='client_byok')


STAGES = (echo_guard, command_stage, owner_stage, quiet_stage, bot_stage, wake_stage, rate_stage, handoff_stage, runtime_stage)


def run(turn, ctx):
    text = turn.text
    for stage in STAGES:
        decision = stage(turn, ctx)
        if decision is None:
            continue
        if decision.action == 'continue':
            text = decision.text
            continue
        if decision.action == 'ai_turn':
            return Decision('ai_turn', decision.reason, text=text, runtime=decision.runtime)
        return decision
    raise AssertionError('runtime stage always decides')


def owner_reply(result):
    """First line says which engine and model really answered, or plainly that it failed."""
    if not result.get('ok'):
        reason = re.sub(r'\s+', ' ', str(result.get('error') or 'no reply')).strip()
        if len(reason) > 160:
            reason = reason[:157] + '...'
        return OWNER_ERROR + reason
    provider, model = result.get('provider'), result.get('model')
    label = provider + '/' + model if isinstance(provider, str) and provider and isinstance(model, str) and model else 'model not reported'
    return OWNER_MARK + label + '\n' + str(result.get('text') or '')
