"""Read Deriv Bot (Blockly) XML files and describe what each bot does.

Bot files from the internet are untrusted input. This module only parses them:
it never runs, imports or fetches anything they mention. Files with a DOCTYPE or
ENTITY declaration are refused outright (no entity expansion).

For each bot it reports:

* market: the symbols and market it is set to trade;
* contract: the trade category, trade type and the contract(s) it buys;
* entry: the purchase conditions, decompiled to readable pseudocode;
* stake rule and recovery rule, classified as fixed, martingale (stake multiplied
  after a loss), additive loss recovery, or compounding after wins;
* red flags: remote code loaders, Telegram/web notifications, random entries,
  prompts for stakes at run time.

The decompiler is a readable rendering, not an interpreter. Strategy definitions
Quantgent can backtest are written by hand from these summaries (see
dbot_strategies.py) so nothing from a bot file is ever executed.
"""
from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET
from pathlib import Path

MAX_BYTES = 2_000_000
_CMP = {"EQ": "==", "NEQ": "!=", "LT": "<", "LTE": "<=", "GT": ">", "GTE": ">="}
_ARITH = {"ADD": "+", "MINUS": "-", "MULTIPLY": "*", "DIVIDE": "/", "POWER": "**"}
_NOISE = {"notify", "text_print", "btnotify", "text_statement", "notify_telegram", "text_append"}


class UnsafeXml(ValueError):
    pass


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _kids(el, name: str):
    return [c for c in el if _local(c.tag) == name]


def _named(el, kind: str, name: str):
    for c in el:
        if _local(c.tag) == kind and c.get("name") == name:
            return c
    return None


def _field(el, name: str) -> str | None:
    f = _named(el, "field", name)
    return (f.text or "").strip() if f is not None else None


def _inner(container):
    """The real block inside a <value>/<statement>/<next>, preferring a block over its shadow."""
    if container is None:
        return None
    blocks = _kids(container, "block") or _kids(container, "shadow")
    return blocks[0] if blocks else None


class Decompiler:
    def __init__(self):
        self.flags: set[str] = set()

    # expressions ---------------------------------------------------------
    def expr(self, b) -> str:
        if b is None:
            return "?"
        t = b.get("type")
        v = lambda n: self.expr(_inner(_named(b, "value", n)))
        f = lambda n: _field(b, n)
        if t in ("math_number", "math_number_positive"):
            return f("NUM") or "0"
        if t == "text":
            return repr(f("TEXT") or "")
        if t == "variables_get":
            return f("VAR") or "?"
        if t == "logic_boolean":
            return (f("BOOL") or "").lower()
        if t == "logic_null":
            return "null"
        if t == "logic_compare":
            return f"({v('A')} {_CMP.get(f('OP'), f('OP'))} {v('B')})"
        if t == "logic_operation":
            return f"({v('A')} {(f('OP') or '').lower()} {v('B')})"
        if t == "logic_negate":
            return f"not {v('BOOL')}"
        if t == "logic_ternary":
            return f"({v('THEN')} if {v('IF')} else {v('ELSE')})"
        if t == "math_arithmetic":
            return f"({v('A')} {_ARITH.get(f('OP'), f('OP'))} {v('B')})"
        if t in ("math_single", "math_round", "math_trig"):
            return f"{(f('OP') or '').lower()}({v('NUM')})"
        if t == "math_modulo":
            return f"({v('DIVIDEND')} % {v('DIVISOR')})"
        if t == "math_number_property":
            return f"is_{(f('PROPERTY') or '').lower()}({v('NUMBER_TO_CHECK')})"
        if t in ("math_random_int", "math_random_float"):
            self.flags.add("random entry or stake")
            return f"random({v('FROM')}, {v('TO')})"
        if t == "math_on_list":
            return f"{(f('OP') or '').lower()}({v('LIST')})"
        if t == "math_constant":
            return f("CONSTANT") or "?"
        if t == "contract_check_result":
            return f"result == {(f('CHECK_RESULT') or '').lower()}"
        if t == "check_direction":
            return f"direction == {(f('CHECK_DIRECTION') or '').lower()}"
        if t == "is_candle_black":
            return f"candle_is_red({v('OHLCOBJ')})"
        if t in ("read_ohlc", "read_ohlc_obj"):
            return f"candle({(f('OHLCFIELD_LIST') or '').lower()}, index={v('CANDLEINDEX')}, tf={f('CANDLEINTERVAL_LIST')})"
        if t in ("ohlc_values", "ohlc_values_in_list"):
            return f"candle_values({(f('OHLCFIELD_LIST') or '').lower()}, tf={f('CANDLEINTERVAL_LIST')})"
        if t in ("ohlc", "get_ohlc"):
            return f"candles(tf={f('CANDLEINTERVAL_LIST')})"
        if t == "procedures_callreturn":
            m = _kids(b, "mutation")
            name = m[0].get("name") if m else "?"
            args = [self.expr(_inner(a)) for a in b if _local(a.tag) == "value"]
            return f"{name}({', '.join(args)})"
        if t == "lists_getIndex":
            return f"{v('VALUE')}[{(f('WHERE') or '').lower()} {v('AT')}]".replace(" ?]", "]")
        if t == "lists_getSublist":
            return f"{v('LIST')}[{(f('WHERE1') or '').lower()} {v('AT1')} : {(f('WHERE2') or '').lower()} {v('AT2')}]"
        if t == "lists_length":
            return f"len({v('VALUE')})"
        if t == "lists_create_with":
            return "[" + ", ".join(self.expr(_inner(a)) for a in b if _local(a.tag) == "value") + "]"
        if t == "text_join":
            return "join(" + ", ".join(self.expr(_inner(a)) for a in b if _local(a.tag) == "value") + ")"
        if t == "read_details":
            return f"contract_detail({f('DETAIL_INDEX')})"
        if t == "text_prompt_ext":
            self.flags.add("asks the user for values at run time")
            return f"prompt({v('TEXT')})"
        if t in ("last_digit", "tick", "ticks", "lastDigitList", "total_profit", "balance", "total_runs",
                 "sell_price", "payout", "ask_price", "epoch", "tick_string", "check_sell"):
            return t + "()"
        # indicators and anything else: name(inputs, fields)
        parts = [f"{_field_name(x)}={(x.text or '').strip()}" for x in _kids(b, "field")]
        parts += [f"{x.get('name').lower()}={self.expr(_inner(x))}" for x in _kids(b, "value")]
        return f"{t}({', '.join(parts)})"

    # statements ----------------------------------------------------------
    def stmts(self, b, depth: int = 0) -> list[str]:
        out: list[str] = []
        pad = "  " * depth
        while b is not None:
            t = b.get("type")
            v = lambda n: self.expr(_inner(_named(b, "value", n)))
            body = lambda n, d=depth + 1: self.stmts(_inner(_named(b, "statement", n)), d)
            if t in _NOISE:
                if t in ("notify_telegram", "btnotify"):
                    self.flags.add("sends messages to Telegram or a web hook")
            elif t == "variables_set":
                out.append(f"{pad}{_field(b, 'VAR')} = {v('VALUE')}")
            elif t == "math_change":
                out.append(f"{pad}{_field(b, 'VAR')} += {v('DELTA')}")
            elif t == "controls_if":
                m = _kids(b, "mutation")
                n_elif = int(m[0].get("elseif", 0)) if m else 0
                has_else = bool(m and m[0].get("else"))
                for i in range(n_elif + 1):
                    out.append(f"{pad}{'if' if i == 0 else 'elif'} {v(f'IF{i}')}:")
                    out += body(f"DO{i}") or [pad + "  pass"]
                if has_else:
                    out.append(f"{pad}else:")
                    out += body("ELSE") or [pad + "  pass"]
            elif t in ("purchase", "apollo_purchase"):
                out.append(f"{pad}BUY {_field(b, 'PURCHASE_LIST')}")
            elif t == "trade_again":
                out.append(f"{pad}trade_again()")
            elif t == "sell_at_market":
                out.append(f"{pad}sell_at_market()")
            elif t in ("controls_whileUntil",):
                out.append(f"{pad}{(_field(b, 'MODE') or 'while').lower()} {v('BOOL')}:")
                out += body("DO")
            elif t in ("controls_for", "controls_forEach", "controls_repeat_ext", "controls_repeat"):
                out.append(f"{pad}loop {t}({_field(b, 'VAR') or v('TIMES')}):")
                out += body("DO")
            elif t == "controls_flow_statements":
                out.append(f"{pad}{(_field(b, 'FLOW') or '').lower()}")
            elif t == "procedures_callnoreturn":
                m = _kids(b, "mutation")
                out.append(f"{pad}{m[0].get('name') if m else '?'}()")
            elif t == "timeout":
                out.append(f"{pad}after {v('SECONDS')} s:")
                out += body("TIMEOUTSTACK")
            elif t == "loader":
                out.append(f"{pad}LOAD_REMOTE_CODE({_field(b, 'URL')})")
            elif t == "tick_analysis":
                out.append(f"{pad}on_every_tick:")
                out += body("TICKANALYSIS_STACK")
            else:
                stmts = [s for s in b if _local(s.tag) == "statement"]
                out.append(f"{pad}{self.expr(b)}")
                for s in stmts:
                    out += self.stmts(_inner(s), depth + 1)
            b = _inner(_kids(b, "next")[0]) if _kids(b, "next") else None
        return out


def _field_name(x) -> str:
    return (x.get("name") or "").lower().replace("_list", "")


def load(path: str | Path) -> ET.Element:
    raw = Path(path).read_bytes()
    if len(raw) > MAX_BYTES:
        raise UnsafeXml("file too large")
    if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise UnsafeXml("DOCTYPE/ENTITY declarations are refused")
    return ET.fromstring(raw)


def _blocks(root, type_name: str):
    return [b for b in root.iter() if _local(b.tag) in ("block", "shadow") and b.get("type") == type_name]


def _root_stack(root, type_name: str, statement: str) -> list:
    return [_inner(_named(b, "statement", statement)) for b in _blocks(root, type_name)]


def describe(path: str | Path) -> dict:
    root = load(path)
    d = Decompiler()
    fields = {}
    for b in root.iter():
        if _local(b.tag) == "field" and b.get("name") in (
                "MARKET_LIST", "SUBMARKET_LIST", "SYMBOL_LIST", "TRADETYPECAT_LIST", "TRADETYPE_LIST",
                "TYPE_LIST", "CANDLEINTERVAL_LIST", "DURATIONTYPE_LIST", "PURCHASE_LIST"):
            fields.setdefault(b.get("name"), [])
            val = (b.text or "").strip()
            if val and val not in fields[b.get("name")]:
                fields[b.get("name")].append(val)
    procs = {}
    for t in ("procedures_defnoreturn", "procedures_defreturn"):
        for b in _blocks(root, t):
            body = d.stmts(_inner(_named(b, "statement", "STACK")), 1)
            ret = _named(b, "value", "RETURN")
            if ret is not None:
                body.append(f"  return {d.expr(_inner(ret))}")
            procs[_field(b, "NAME") or "?"] = body
    init = sum((d.stmts(s) for s in _root_stack(root, "trade", "INITIALIZATION") +
                _root_stack(root, "trade_definition", "INITIALIZATION")), [])
    options = []
    for b in root.iter():                      # tradeOptions, trade_definition_tradeoptions, market...
        if _local(b.tag) == "block" and _named(b, "value", "AMOUNT") is not None:
            for x in _kids(b, "value"):
                options.append(f"{x.get('name').lower()} = {d.expr(_inner(x))}")
    before = sum((d.stmts(s) for s in _root_stack(root, "before_purchase", "BEFOREPURCHASE_STACK")), [])
    during = sum((d.stmts(s) for s in _root_stack(root, "during_purchase", "DURING_PURCHASE_STACK")), [])
    after = sum((d.stmts(s) for s in _root_stack(root, "after_purchase", "AFTERPURCHASE_STACK")), [])
    ticks = sum((d.stmts(_inner(_named(b, "statement", "TICKANALYSIS_STACK"))) for b in _blocks(root, "tick_analysis")), [])
    remote = sorted({(_field(b, "URL") or "").strip() for b in _blocks(root, "loader")
                     if re.match(r"https?://", (_field(b, "URL") or "").strip())})
    if remote:
        d.flags.add("loads remote bot code from a URL")
    names = {(v.text or "").strip() for v in root.iter() if _local(v.tag) == "variable"}
    for ln in init + before + during + after + sum(procs.values(), []):   # older files omit <variables>
        m = _ASSIGN.match(ln.strip())
        if m and not m.group("lhs").startswith(("if ", "elif ")):
            names.add(m.group("lhs"))
    variables = sorted((n for n in names if n), key=len, reverse=True)
    amount = next((o.split(" = ", 1)[1] for o in options if o.startswith("amount = ")), "")
    recovery = classify_recovery(amount, after + during, procs, variables)
    text = "\n".join(before + after + sum(procs.values(), []))
    return dict(
        file=str(path), name=Path(path).stem,
        logic_hash=hashlib.sha256((text + "|".join(options)).encode()).hexdigest()[:16],
        market=fields.get("MARKET_LIST", []), symbols=fields.get("SYMBOL_LIST", []),
        trade_category=fields.get("TRADETYPECAT_LIST", []), trade_type=fields.get("TRADETYPE_LIST", []),
        contracts=fields.get("PURCHASE_LIST", []), candle_interval=fields.get("CANDLEINTERVAL_LIST", []),
        duration_unit=fields.get("DURATIONTYPE_LIST", []),
        options=options, stake_expression=amount, init=init, entry=before, during=during, tick_analysis=ticks,
        after=after, procedures=procs, recovery=recovery, flags=sorted(d.flags), remote_code=remote,
    )


_ASSIGN = re.compile(r"^(?P<lhs>.+?) (?P<plus>\+)?= (?P<rhs>.+)$")
# Named money-management templates (Deriv's own examples ship these as procedures).
_RECOVERY_NAMES = (("reverse_martingale", "compounding after wins"), ("reverse martingale", "compounding after wins"),
                   ("reverse_dalembert", "compounding after wins"), ("reverse dalembert", "compounding after wins"),
                   ("reverse d'alembert", "compounding after wins"),
                   ("martingale", "martingale"), ("marting", "martingale"), ("mattingale", "martingale"),
                   ("dalembert", "additive loss recovery"), ("d'alembert", "additive loss recovery"),
                   ("labouchere", "additive loss recovery"), ("fibonacci", "additive loss recovery"),
                   ("oscar", "compounding after wins"), ("1_3_2_6", "compounding after wins"),
                   ("1-3-2-6", "compounding after wins"), ("1326", "compounding after wins"))
_LOSS_AMOUNT = re.compile(r"contract_detail\(4\)|profit|loss", re.I)
RISK_ORDER = ("martingale", "additive loss recovery", "compounding after wins", "fixed")


def _names_in(expr: str, variables: list[str]) -> set[str]:
    found, rest = set(), expr
    for v in variables:                       # longest first, so "stake 2" wins over "stake"
        pat = r"(?<![\w:])" + re.escape(v) + r"(?![\w:])"
        if re.search(pat, rest):
            found.add(v)
            rest = re.sub(pat, " ", rest)
    return found


def _calls_in(expr: str, procs: dict) -> set[str]:
    return {p for p in procs if p + "(" in expr}


def _ladder(rhs: str) -> list[float] | None:
    """A literal stake list like '0.35,0.70,1.40,...' that grows step by step (a martingale ladder)."""
    for m in re.finditer(r"\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){2,}", rhs):
        nums = [float(x) for x in m.group(0).split(",")]
        if len(nums) >= 3 and nums[0] > 0 and all(b > a for a, b in zip(nums, nums[1:])) and nums[-1] / nums[0] >= 3:
            return nums
    return None


def _label(cond: str) -> str:
    low = cond.lower()
    if "loss" in low or "lose" in low or "lost" in low:
        return "win" if "not " in low else "loss"
    if "win" in low:
        return "loss" if ("not " in low or "== false" in low) else "win"
    return "other"


def classify_recovery(amount: str, after: list[str], procs: dict, variables: list[str]) -> dict:
    """What happens to the stake after a contract settles.

    The stake's inputs are traced from the trade options' amount: the variables in it,
    the procedures it calls (and what they return), and the variables those are built
    from. Every later assignment to one of those inputs is then classified by the
    branch it sits in (after a win or after a loss):

    * martingale: multiplied after a loss, or read from a growing stake ladder by a
      loss counter;
    * additive loss recovery: increased by a fixed step after a loss (d'Alembert);
    * compounding after wins: increased after a win (reverse martingale, Oscar's grind);
    * fixed: none of the above.
    """
    all_lines = after + sum(procs.values(), [])
    deps: set[str] = set()
    procs_used: set[str] = set()
    frontier = [amount]
    for _ in range(8):                                       # bounded closure
        nxt = []
        for e in frontier:
            for p in _calls_in(e, procs) - procs_used:
                procs_used.add(p)
                nxt += [ln.strip()[7:] for ln in procs[p] if ln.strip().startswith("return ")]
            for v in _names_in(e, variables) - deps:
                deps.add(v)
                for ln in all_lines:
                    m = _ASSIGN.match(ln.strip())
                    if m and m.group("lhs") == v:
                        nxt.append(m.group("rhs"))
        if not nxt:
            break
        frontier = nxt
    evidence, kinds = [], set()
    index_exprs = [amount] + [ln for p in procs_used for ln in procs[p]]
    named = " ".join([amount] + sorted(procs_used)).lower()
    for key, kind in _RECOVERY_NAMES:
        if key in named:
            kinds.add(kind)
            evidence.append(f"stake comes from the '{key}' money-management template")
            break
    for ln in all_lines:
        m = _ASSIGN.match(ln.strip())
        lad = _ladder(m.group("rhs")) if m and m.group("lhs") in deps else None
        if lad:
            kinds.add("martingale")
            evidence.append(f"stake ladder {lad[:4]}... (x{lad[-1] / lad[0]:.0f} over {len(lad)} steps)")
            break
    for body in [after] + list(procs.values()):
        branch: list[tuple[int, str]] = []
        for ln in body:
            ind = len(ln) - len(ln.lstrip())
            s = ln.strip()
            is_else = s.startswith(("elif ", "else"))
            while branch and (branch[-1][0] > ind or (branch[-1][0] == ind and not is_else)):
                branch.pop()
            if s.startswith(("if ", "elif ", "else")):
                if is_else:
                    prev = branch.pop()[1] if branch and branch[-1][0] == ind else "other"
                    label = {"win": "loss", "loss": "win"}.get(prev, "other") if s.startswith("else") else _label(s)
                else:
                    label = _label(s)
                branch.append((ind, label))
                continue
            m = _ASSIGN.match(s)
            if not m or m.group("lhs") not in deps:
                continue
            lhs, plus, rhs = m.group("lhs"), m.group("plus"), m.group("rhs")
            where = {x for _, x in branch}
            grows = (plus is not None and not rhs.lstrip("(").startswith(("-", "neg("))) or \
                ("*" in rhs and lhs in rhs) or ("*" in rhs and "loss" in where) or \
                (re.search(r"\+", rhs) is not None and lhs in rhs)
            if not grows:
                continue
            if "win" in where and "loss" not in where:
                kinds.add("compounding after wins")
            elif "*" in rhs or _LOSS_AMOUNT.search(rhs):
                kinds.add("martingale")            # multiplied, or the lost amount added back on
            elif any(re.search(r"\[from_\w+ " + re.escape(lhs) + r"\]", e) for e in index_exprs):
                kinds.add("martingale")            # a loss counter steps through a stake ladder
                s = f"{s}  (index into a stake list)"
            else:
                kinds.add("additive loss recovery")
            evidence.append(s[:120])
    kind = next(k for k in RISK_ORDER if k in kinds or k == "fixed")
    return dict(kind=kind, stake_inputs=sorted(deps)[:12], evidence=evidence[:6])


_MARKET_DATA = re.compile(r"\btick\(\)|ticks\(\)|candle|last_digit|lastDigitList|\b(?:rsi|rsia|sma|smaa|ema|emaa|bb|bba|macda|"
                          r"ohlc|get_ohlc|tick_string)\(|epoch\(\)|direction ==|stat\(", re.I)
IN_SCOPE = {"risefall", "risefallequals", "callput"}


def market_signal(desc: dict) -> bool:
    """Does the entry read the market (ticks, candles, digits, indicators, the clock)?"""
    text = "\n".join(desc["entry"] + desc["tick_analysis"])
    used = [p for p in desc["procedures"] if p + "(" in text]
    text += "\n" + "\n".join(sum((desc["procedures"][p] for p in used), []))
    return bool(_MARKET_DATA.search(text))


def verdict(desc: dict) -> dict:
    """Is the entry usable for the plan (Rise/Fall on Volatility 10/25), and is the recovery rejected?"""
    reasons = []
    rec = desc["recovery"]["kind"]
    recovery_rejected = rec in ("martingale", "additive loss recovery")
    if recovery_rejected:
        reasons.append(f"recovery rejected: {rec} raises the stake after losses, which the plan forbids")
    elif rec == "compounding after wins":
        reasons.append("stake rule not used: it grows the stake after wins; the plan's fractional stake replaces it")
    if desc.get("remote_code"):
        reasons.append("downloads and runs code from " + ", ".join(desc["remote_code"]) +
                       " at start-up: never load this file; only the rule visible in the file was studied")
    if "random entry or stake" in desc["flags"]:
        reasons.append("uses random numbers")
    usable = True
    types = set(desc["trade_type"]) or set(desc["trade_category"])
    if not desc["trade_category"] and not desc["contracts"]:
        usable = False
        reasons.append("not a bot: a template or helper-block library with no trade definition")
    elif "digits" in desc["trade_category"] or any(c.startswith("DIGIT") for c in desc["contracts"]):
        usable = False
        reasons.append("digit contract: outside the plan's Rise/Fall scope; every digit contract has a negative "
                       "expected value at its true probability (see SYNTHETIC_REPORT.md)")
    elif "higherlower" in types:
        usable = False
        reasons.append("Higher/Lower with a barrier offset: a different contract from Rise/Fall, not tested")
    elif not (types & IN_SCOPE):
        usable = False
        reasons.append(f"contract type {', '.join(sorted(types))}: outside the plan's Rise/Fall scope")
    elif not desc["entry"] and not desc["tick_analysis"]:
        usable = False
        reasons.append("no entry condition: it buys every time")
    elif not market_signal(desc):
        usable = False
        reasons.append("its signal comes from code downloaded at run time, so it cannot be assessed" if desc.get("remote_code")
                       else "no market signal: the direction comes only from the bot's own state (e.g. flip after a loss)")
    return dict(entry_usable=usable, recovery_rejected=recovery_rejected, reasons=reasons)


_INPUT_KINDS = (("ticks", r"\btick\(\)|ticks\(\)|tick_string"), ("candles", r"candle|ohlc"),
                ("last digit", r"last_digit|lastDigitList|is_even|is_odd|digit"),
                ("indicators", r"\b(?:rsi|rsia|sma|smaa|ema|emaa|bb|bba|macda)\("), ("clock", r"epoch\(\)"),
                ("tick direction", r"direction =="), ("random", r"random\("))


def entry_inputs(desc: dict) -> list[str]:
    """What the entry decision reads (a summary, so no third-party code is reproduced)."""
    text = "\n".join(desc["entry"] + desc["tick_analysis"])
    used = [p for p in desc["procedures"] if p + "(" in text]
    text += "\n" + "\n".join(sum((desc["procedures"][p] for p in used), []))
    kinds = [k for k, pat in _INPUT_KINDS if re.search(pat, text, re.I)]
    return kinds or (["bot state only"] if (desc["entry"] or desc["tick_analysis"]) else ["none"])


# -- export: a plain JSON block tree that Quantgent's interpreter (modules/quantgent/xmlBot.js) runs ------
SUPPORTED_CONTRACTS = {"CALL", "PUT", "CALLE", "PUTE", "DIGITEVEN", "DIGITODD", "DIGITOVER", "DIGITUNDER",
                       "DIGITMATCH", "DIGITDIFF"}


def _tree(b) -> dict | None:
    if b is None:
        return None
    node: dict = {"t": b.get("type")}
    fields = {x.get("name"): (x.text or "").strip() for x in _kids(b, "field")}
    if fields:
        node["f"] = fields
    vals = {x.get("name"): _tree(_inner(x)) for x in _kids(b, "value")}
    if vals:
        node["v"] = vals
    stm = {x.get("name"): _tree(_inner(x)) for x in _kids(b, "statement")}
    if stm:
        node["s"] = stm
    m = _kids(b, "mutation")
    if m:
        node["m"] = {k: v for k, v in m[0].attrib.items()}
        args = [a.get("name") for a in m[0] if _local(a.tag) == "arg"]
        if args:
            node["m"]["args"] = args
    nxt = _kids(b, "next")
    if nxt:
        node["n"] = _tree(_inner(nxt[0]))
    return node


def export(path) -> dict:
    """Everything the interpreter needs: init, trade options, tick analysis, before/after purchase, procedures."""
    root = load(path)
    tops = {t: _blocks(root, t) for t in ("trade", "trade_definition", "before_purchase", "after_purchase", "tick_analysis",
                                          "procedures_defnoreturn", "procedures_defreturn")}
    init = [_tree(_inner(_named(b, "statement", "INITIALIZATION"))) for b in tops["trade"] + tops["trade_definition"]]
    options = {}
    for b in root.iter():
        if _local(b.tag) == "block" and _named(b, "value", "AMOUNT") is not None:
            for x in _kids(b, "value"):
                if x.get("name") != "AMOUNT":                   # the bot's stake is never used
                    options[x.get("name")] = _tree(_inner(x))
            for x in _kids(b, "field"):
                options["field:" + x.get("name")] = (x.text or "").strip()
    procs = {}
    for b in tops["procedures_defnoreturn"] + tops["procedures_defreturn"]:
        m = _kids(b, "mutation")
        procs[_field(b, "NAME") or "?"] = {"args": [a.get("name") for a in m[0] if _local(a.tag) == "arg"] if m else [],
                                          "body": _tree(_inner(_named(b, "statement", "STACK"))),
                                          "ret": _tree(_inner(_named(b, "value", "RETURN")))}
    fields = {}
    for b in root.iter():
        if _local(b.tag) == "field" and b.get("name") in ("SYMBOL_LIST", "TRADETYPECAT_LIST", "TRADETYPE_LIST",
                                                           "CANDLEINTERVAL_LIST", "DURATIONTYPE_LIST", "PURCHASE_LIST"):
            fields.setdefault(b.get("name"), [])
            v = (b.text or "").strip()
            if v and v not in fields[b.get("name")]:
                fields[b.get("name")].append(v)
    return {"init": [x for x in init if x], "options": options,
            "tick": [_tree(_inner(_named(b, "statement", "TICKANALYSIS_STACK"))) for b in tops["tick_analysis"]],
            "before": [_tree(_inner(_named(b, "statement", "BEFOREPURCHASE_STACK"))) for b in tops["before_purchase"]],
            "after": [_tree(_inner(_named(b, "statement", "AFTERPURCHASE_STACK"))) for b in tops["after_purchase"]],
            "procedures": procs, "fields": fields}


def runnable(desc: dict) -> tuple[bool, str]:
    """May Quantgent run this bot's own logic? Risky files never; only contracts Quantgent can buy."""
    if desc.get("remote_code"):
        return False, "downloads code from a URL at start-up (risky)"
    if "sends messages to Telegram or a web hook" in desc["flags"]:
        return False, "sends data to Telegram or a web hook (risky)"
    if not desc["trade_category"] and not desc["contracts"]:
        return False, "not a bot (template or helper library)"
    if not desc["contracts"] or not set(desc["contracts"]) <= SUPPORTED_CONTRACTS:
        return False, "contract type not supported by Quantgent: " + ", ".join(desc["contracts"] or desc["trade_category"])
    if "higherlower" in set(desc["trade_type"]):
        return False, "Higher/Lower with barrier offsets is not supported yet"
    if not desc["entry"] and not desc["tick_analysis"]:
        return False, "no entry logic"
    return True, "runs on synthetic indices with Quantgent's risk-engine stakes (its own stake and recovery are ignored)"
