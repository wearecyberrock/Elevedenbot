"""Research runner: fetch data, then write the plain-English reports.

  python -B research.py fetch      # network: Deriv public candles and ticks into data/ (no login)
  python -B research.py bots DIR... # read Deriv Bot XML files (read only, never run) -> reports/BOTS_REPORT.md
  python -B research.py gold       # walk-forward on data/frxXAUUSD_*.csv.gz -> reports/GOLD_REPORT.md
  python -B research.py gold --from-json   # rewrite GOLD_REPORT.md from reports/gold.json without re-running
  python -B research.py synthetic  # entry rules on data/R_*_ticks.csv.gz -> reports/SYNTHETIC_REPORT.md

Everything after `fetch` runs offline from the recorded files, deterministically.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
REPORTS = HERE / "reports"


def _utc(t: int) -> str:
    return datetime.fromtimestamp(t, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _ci(pair, fmt="{:+.3f}"):
    return f"{fmt.format(pair[0])} to {fmt.format(pair[1])}"


# -- fetch -------------------------------------------------------------------
def cmd_fetch(args) -> None:
    import deriv_ws
    import history_store as hs
    store = hs.Store(DATA / "history.sqlite")
    now = int(time.time())
    with deriv_ws.PublicSocket() as s:
        for g in (3600, 14400):
            r = hs.backfill(store, s.candles, "frxXAUUSD", g, start=now - 3 * 365 * 86400, end=now, pause=2)
            print(f"frxXAUUSD {g}s: {r['span'][2]} candles {_utc(r['span'][0])} .. {_utc(r['span'][1])}")
            store.export_csv("frxXAUUSD", g, DATA / f"frxXAUUSD_{g}.csv.gz", now=now)
        for sym in ("R_10", "R_25"):
            r = hs.backfill_ticks(store, s.ticks, sym, total=args.ticks, pause=3)
            hs.write_ticks_csv(store.load_ticks(sym), DATA / f"{sym}_ticks.csv.gz")
            print(f"{sym}: {r['ticks']} ticks")


# -- bots ----------------------------------------------------------------------
REPO_LICENCES = {
    "free-dbots": ("wearecyberrock/Free-Dbots (fork of DerivBots/Free-Dbots)", "no licence file: all rights reserved by default"),
    "deriv-bots-xml": ("wearecyberrock/Deriv-Bots-XML", "MIT, Copyright (c) 2023 Lewisluseka"),
    "ddbot": ("wearecyberrock/DDBOt", "MIT, Copyright (c) 2024 deriv.com"),
}


def cmd_bots(args) -> None:
    import dbot_xml as dx
    import dbot_strategies as ds
    by_source = {}
    for s in ds.STRATEGIES:
        for src in s.sources:
            m = re.match(r"^(.*?\.xml)", src, re.I)
            if m:
                by_source[os.path.basename(m.group(1)).lower()] = s.key
    rows, seen = [], {}
    for root in args.dirs:
        for f in sorted(glob.glob(os.path.join(root, "**", "*"), recursive=True)):
            if not f.lower().endswith(".xml"):
                continue
            rel = os.path.relpath(f, os.path.dirname(os.path.abspath(root)))
            repo = rel.split(os.sep)[0]
            try:
                d = dx.describe(f)
            except Exception as e:                      # refused or malformed: report, never run
                rows.append(dict(repo=repo, file=rel, error=str(e)))
                continue
            v = dx.verdict(d)
            dup = seen.get(d["logic_hash"])
            seen.setdefault(d["logic_hash"], rel)
            tested = by_source.get(os.path.basename(f).lower()) if v["entry_usable"] else None
            rows.append(dict(repo=repo, file=rel, symbols=d["symbols"], trade_type=d["trade_type"] or d["trade_category"],
                             contracts=d["contracts"], inputs=dx.entry_inputs(d), recovery=d["recovery"]["kind"],
                             recovery_evidence=d["recovery"]["evidence"][:2], flags=d["flags"], remote=d["remote_code"],
                             usable=v["entry_usable"], recovery_rejected=v["recovery_rejected"], reasons=v["reasons"],
                             tested_as=tested, duplicate_of=dup))
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "bots.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
    write_bots_report(rows)
    print(f"{len(rows)} bot files -> {REPORTS / 'BOTS_REPORT.md'}")


def _cell(x) -> str:
    return str(x).replace("|", "/").replace("\n", " ")


def cmd_bots_export(args) -> None:
    """Write the runnable, non-risky bots as JSON block trees for Quantgent (bots/library/*.json + manifest)."""
    import hashlib
    import dbot_xml as dx
    out = Path(args.out)
    (out / "library").mkdir(parents=True, exist_ok=True)
    manifest, seen = [], set()
    for root in args.dirs:
        for f in sorted(glob.glob(os.path.join(root, "**", "*"), recursive=True)):
            if not f.lower().endswith(".xml"):
                continue
            rel = os.path.relpath(f, os.path.dirname(os.path.abspath(root)))
            try:
                d = dx.describe(f)
            except Exception as e:
                manifest.append(dict(file=rel, runnable=False, why=f"refused: {e}"))
                continue
            ok, why = dx.runnable(d)
            item = dict(file=rel, repo=rel.split(os.sep)[0], name=d["name"][:80], symbols=d["symbols"], contracts=d["contracts"],
                        trade_type=d["trade_type"] or d["trade_category"], recovery=d["recovery"]["kind"], runnable=ok, why=why)
            if ok:
                if d["logic_hash"] in seen:
                    item.update(runnable=False, why="exact duplicate of another bot")
                else:
                    seen.add(d["logic_hash"])
                    bot_id = "xml_" + hashlib.sha256(rel.encode()).hexdigest()[:10]
                    tree = dx.export(f)
                    (out / "library" / f"{bot_id}.json").write_text(json.dumps(tree, separators=(",", ":")))
                    item["id"] = bot_id
            manifest.append(item)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False))
    print(f"{sum(1 for m in manifest if m.get('runnable'))} runnable of {len(manifest)} -> {out}")


def write_bots_report(rows: list[dict]) -> None:
    ok = [r for r in rows if "error" not in r]
    n = len(ok)
    count = lambda pred: sum(1 for r in ok if pred(r))
    mart = count(lambda r: r["recovery"] == "martingale")
    add = count(lambda r: r["recovery"] == "additive loss recovery")
    comp = count(lambda r: r["recovery"] == "compounding after wins")
    fixed = count(lambda r: r["recovery"] == "fixed")
    usable = [r for r in ok if r["usable"]]
    tested = [r for r in usable if r["tested_as"]]
    L = ["# Deriv bot repositories: what each bot does, and what was kept",
         "",
         "Generated by `research.py bots`. The bot files were parsed as untrusted data: nothing in them was run,",
         "imported or fetched, and no bot code is reproduced here or in the strategies. Each usable entry rule",
         "was rewritten from scratch as a plain description and a pure Python function (`dbot_strategies.py`).",
         "",
         "## Licences",
         "",
         "| Repository | Licence | What was taken |",
         "|---|---|---|"]
    for key, (name, lic) in REPO_LICENCES.items():
        L.append(f"| {name} | {lic} | Facts about behaviour only (market, contract, entry idea, stake rule). No code or files copied. |")
    L += ["",
          "The MIT notices are kept in `NOTICE.md` because the strategy descriptions are derived from those files.",
          "",
          "## Summary",
          "",
          f"* **{n} bot files** read ({len(set(r['duplicate_of'] or r['file'] for r in ok))} distinct after removing exact duplicates).",
          f"* **Stake and recovery:**",
          f"  * {mart} use **martingale**: the stake is multiplied after a loss, the lost amount is added back,",
          f"    or a growing stake ladder is stepped by a loss counter;",
          f"  * {add} use **additive loss recovery** (d'Alembert-style steps after a loss);",
          f"  * {comp} **compound after wins** (reverse martingale, Oscar's grind, 1-3-2-6);",
          f"  * {fixed} keep a **fixed** stake.",
          f"* **Every martingale and loss-recovery rule is rejected.** The plan forbids raising the stake after losses:",
          "  in a zero-edge game it does not change the expected loss per unit staked, it only concentrates the",
          "  risk into rare, account-ending losing streaks. Stakes for every kept rule come from",
          "  `synthetic_risk.stake_for()` (0.25-0.5% of the balance, cut in drawdown).",
          f"* **{len(usable)} files have a usable Rise/Fall entry rule** that reads the market;",
          f"  {len(tested)} of them map to the {len(set(r['tested_as'] for r in tested))} strategies backtested in SYNTHETIC_REPORT.md.",
          f"* **{count(lambda r: bool(r['remote']))} files download code from a URL** when loaded (GitHub gists; one points at a Telegram page).",
          "  Never load them into Deriv Bot: what runs is not what is in the file.",
          f"* **{count(lambda r: 'sends messages to Telegram or a web hook' in r['flags'])} files send messages to Telegram** or a web hook.",
          "",
          "## Usable entry rules",
          "",
          "| Bot | Market | Contract | Entry reads | Stake rule (rejected?) | Tested as |",
          "|---|---|---|---|---|---|"]
    for r in usable:
        L.append(f"| {_cell(r['file'])} | {_cell(', '.join(r['symbols']))} | {_cell(', '.join(r['contracts']))} | "
                 f"{_cell(', '.join(r['inputs']))} | {r['recovery']}{' (rejected)' if r['recovery_rejected'] else ''} | "
                 f"{r['tested_as'] or 'not tested this round'} |")
    L += ["",
          "## Every bot file",
          "",
          "| Repository | File | Market | Contract | Entry reads | Stake and recovery | Verdict |",
          "|---|---|---|---|---|---|---|"]
    for r in rows:
        if "error" in r:
            L.append(f"| {r['repo']} | {_cell(r['file'])} | | | | | refused: {_cell(r['error'])} |")
            continue
        verdict = ("usable entry" if r["usable"] else "not used") + ("; " + "; ".join(r["reasons"]) if r["reasons"] else "")
        if r["duplicate_of"]:
            verdict += f"; same logic as {r['duplicate_of']}"
        L.append(f"| {r['repo']} | {_cell(os.path.basename(r['file']))} | {_cell(', '.join(r['symbols']) or '-')} | "
                 f"{_cell(', '.join(r['trade_type']) or '-')} {_cell('/'.join(r['contracts']))} | {_cell(', '.join(r['inputs']))} | "
                 f"{r['recovery']} | {_cell(verdict)} |")
    (REPORTS / "BOTS_REPORT.md").write_text("\n".join(L) + "\n")


# -- synthetic ---------------------------------------------------------------
def cmd_synthetic(args) -> None:
    import dbot_strategies as ds
    import history_store as hs
    import synthetic_risk as sr
    pay = json.loads((DATA / "payouts.json").read_text())
    out = dict(payouts=pay, symbols={})
    for sym in ("R_10", "R_25"):
        ticks = hs.read_ticks_csv(DATA / f"{sym}_ticks.csv.gz")
        t, p = [a for a, _ in ticks], [b for _, b in ticks]
        ratio = pay["payout"][sym]["CALL"] / pay["stake"] - 1
        rows = [ds.evaluate(p, t, s, payout_ratio=ratio, start_balance=args.balance, paths=args.paths) for s in ds.STRATEGIES]
        adj = ds.holm({r["key"]: r["p_value_vs_breakeven"] for r in rows})
        for r in rows:
            r["p_holm"] = adj[r["key"]]
        base = next(r for r in rows if r["key"] == "always_call")
        null_p = 0.5 * (1 - base["ties"] / base["contracts"])
        nulls = {}
        for bal in (args.balance, 100.0):
            sim = sr.simulate(start_balance=bal, win_prob=null_p, payout_ratio=ratio, base_fraction=0.005,
                              sessions=100, paths=args.paths, seed=7)
            nulls[str(bal)] = dict(start=bal, ruin=sim.ruin_probability, median=sim.median_final,
                                   worst5=sim.worst_5pct_final, best5=sim.best_5pct_final, stopped=sim.stopped,
                                   per_session=sim.mean_contracts_per_session)
        out["symbols"][sym] = dict(ticks=len(p), first=_utc(t[0]), last=_utc(t[-1]), payout_ratio=ratio,
                                   breakeven=1 / (1 + ratio), null_win_prob=null_p,
                                   null_ev=sr.expected_value(null_p, ratio), null_sim=nulls, strategies=rows)
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "synthetic.json").write_text(json.dumps(out, indent=1, default=str))
    write_synthetic_report(out, args.balance)
    print(f"-> {REPORTS / 'SYNTHETIC_REPORT.md'}")


def write_synthetic_report(out: dict, balance: float) -> None:
    pay = out["payouts"]
    L = ["# Synthetic indices: the bots' entry rules, tested honestly",
         "",
         "Generated by `research.py synthetic` from recorded Deriv public ticks (`data/R_*_ticks.csv.gz`) and live",
         "proposal payouts (`data/payouts.json`, no login and no purchase).",
         "",
         "**How it was tested.** Each rule decides at a tick, using only earlier ticks. The contract's entry spot is the",
         "next tick and its exit is `duration` ticks later. Rise wins only if the exit is strictly higher; a tie loses,",
         "as Deriv's contract text says. One contract at a time. Win rates carry 95% Wilson intervals. The p-value",
         "is a one-sided binomial test against the break-even win rate. With 21 rules on two indices some will look",
         "good by luck, so p-values are Holm-adjusted. Stakes and session stops come from",
         f"`synthetic_risk.simulate()`: 0.5% of a ${balance:.0f} balance with the platform minimum of $0.35, stop at",
         "+3% or -2% a session or 4 losses in a row, at most 60 contracts, rest one session after a loss-limit stop,",
         "100 sessions, ruin = balance below half the start.",
         ""]
    for sym, s in out["symbols"].items():
        L += [f"## {sym} ({'Volatility 10' if sym == 'R_10' else 'Volatility 25'} Index)",
              "",
              f"{s['ticks']:,} ticks, {s['first']} to {s['last']} (Deriv's public feed keeps about 24 hours of ticks).",
              f"Rise/Fall pays {s['payout_ratio']:.3f} per unit staked, so **break-even needs a {s['breakeven']:.2%} win rate**.",
              f"With no edge, the win rate is 50% less half the ties: {s['null_win_prob']:.2%}, an expected",
              f"**{s['null_ev']:+.2%} per unit staked**.",
              "",
              "| Rule | Hold (ticks) | Contracts | Win rate (95% CI) | First / second half | EV per $1 (95% CI) | p (Holm) | Ruin | Median | Worst 5% |",
              "|---|---|---|---|---|---|---|---|---|---|"]
        for r in s["strategies"]:
            sim = r.get("simulation", {})
            L.append(f"| {r['key']} | {r['duration']} | {r['contracts']:,} | {r['win_rate']:.1%} ({r['win_rate_ci'][0]:.1%}-{r['win_rate_ci'][1]:.1%}) | "
                     f"{r['first_half']:.1%} / {r['second_half']:.1%} | {r['ev_per_unit']:+.3f} ({r['ev_per_unit_ci'][0]:+.3f} to {r['ev_per_unit_ci'][1]:+.3f}) | "
                     f"{r['p_holm']:.2f} | {sim.get('ruin_probability', 0):.1%} | ${sim.get('median_final', 0):.2f} | ${sim.get('worst_5pct_final', 0):.2f} |")
        best = min(r["p_holm"] for r in s["strategies"])
        L += ["",
              f"Smallest Holm-adjusted p-value: **{best:.2f}**. "
              + ("No rule shows evidence of beating break-even." if best > 0.05 else "Check the rule above before believing it."),
              "The simulation columns use each rule's measured win rate. Where that rate is above break-even, the",
              "interval still includes losing rates, and the other index or the other half of the day usually",
              "disagrees, so those rows are luck, not an edge.",
              "",
              "**The honest planning case (no edge):**",
              ""]
        for k, n in s["null_sim"].items():
            stops = ", ".join(f"{v:,} {k.replace('_', ' ')}" for k, v in n["stopped"].items() if v)
            L.append(f"* ${n['start']:.0f} start: risk of ruin {n['ruin']:.1%}, median after 100 sessions ${n['median']:.2f}, "
                     f"worst 5% ${n['worst5']:.2f}, best 5% ${n['best5']:.2f}; {n['per_session']} contracts a session "
                     f"(how sessions ended, over all paths: {stops}).")
        L.append("")
    pr = pay["payout"]["R_10"]
    st = pay["stake"]
    digits = [("Digit Differs (any digit)", 0.9, pr["DIGITDIFF"]), ("Digit Matches", 0.1, pr["DIGITMATCH"]),
              ("Digit Over 2", 0.7, pr["DIGITOVER_2"]), ("Digit Over 3", 0.6, pr["DIGITOVER_3"]),
              ("Digit Under 7", 0.7, pr["DIGITUNDER_7"]), ("Even / Odd", 0.5, pr["DIGITEVEN"])]
    L += ["## Digit contracts (traded by many of the bots)",
          "",
          "Last digits of a synthetic index are uniform, so the true win probability of each digit contract is known.",
          "At Deriv's payouts every one loses on average; no entry rule changes a uniform digit's odds.",
          "",
          "| Contract | True win probability | Payout per $10 | EV per $1 staked |",
          "|---|---|---|---|"]
    for name, p, payout in digits:
        ratio = payout / st - 1
        L.append(f"| {name} | {p:.0%} | ${payout:.2f} | {p * ratio - (1 - p):+.3f} |")
    L += ["",
          "## What this means",
          "",
          f"* **The stake floor matters more than the rule.** Deriv's minimum stake is $0.35, which is {0.35 / balance:.2%} of a",
          f"  ${balance:.0f} balance, above the plan's 0.25-0.5%. Staying at 0.5% needs at least $70 (0.25%: $140).",
          "* **Rise/Fall Equal paid the same as Rise/Fall** in the recorded proposals, and a tie wins on it, so where both",
          "  are offered at the same payout Rise/Fall Equal is the better contract (by roughly the tie rate).",
          "* The bots' martingale recoveries were not simulated as a strategy because the plan forbids them. With no edge",
          "  they keep the same negative expectation per unit staked but turn it into rare total losses.",
          ""]
    (REPORTS / "SYNTHETIC_REPORT.md").write_text("\n".join(L) + "\n")


# -- gold --------------------------------------------------------------------
def cmd_gold(args) -> None:
    if args.from_json:
        write_gold_report(json.loads((REPORTS / "gold.json").read_text()))
        return
    import features as ft
    import history_store as hs
    import walkforward as wf
    out = dict(timeframes={})
    variants = [("primary", {}), ("stricter confluence (min_conf=3)", dict(min_conf=3)),
                ("closer target (rr=1.5)", dict(rr=1.5)), ("wider stop (stop_atr=1.0)", dict(stop_atr=1.0))]
    if args.quick:
        variants = variants[:1]
    for g, name, hold in ((3600, "H1", 24), (14400, "H4", 12)):
        cs = hs.read_csv(DATA / f"frxXAUUSD_{g}.csv.gz")
        rep = hs.gap_report(cs, g)
        fs = ft.build(cs)
        last = {k: v for k, v in fs[-1].items() if k not in ("support", "resistance")}
        tf = dict(bars=len(cs), first=_utc(cs[0]["t"]), last=_utc(cs[-1]["t"]), gaps=rep["by_kind"],
                  unexpected=rep["unexpected"], latest=last, runs={})
        for label, over in variants:
            sp = wf.SetupParams(max_hold=hold, **over)
            r = wf.evaluate(cs, setup=sp)
            tf["runs"][label] = dict(params=sp.__dict__, candidates=r["candidates"], warmup=r["warmup"],
                                     test_bars=r["test_bars"], in_sample=r["in_sample"],
                                     **{k: dict(summary=r[k]["summary"], folds=r[k]["folds"])
                                        for k in ("matched", "matched_2x", "every", "every_2x")},
                                     gates_matched=r["gates_matched"], gates_every=r["gates_every"])
            print(name, label, r["matched"]["summary"].get("n"), r["gates_matched"]["passed"])
        out["timeframes"][name] = tf
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "gold.json").write_text(json.dumps(out, indent=1, default=str))
    write_gold_report(out)
    print(f"-> {REPORTS / 'GOLD_REPORT.md'}")


def _srow(label: str, s: dict) -> str:
    if not s.get("n"):
        return f"| {label} | 0 | - | - | - | - | - | - |"
    q = {float(k): v for k, v in s["r_quantiles"].items()}
    return (f"| {label} | {s['n']} | {s['win_rate']:.1%} ({s['win_rate_ci'][0]:.0%}-{s['win_rate_ci'][1]:.0%}) | "
            f"{s['expectancy']:+.3f}R ({_ci(s['expectancy_ci'])}) | {s['profit_factor']:.2f} | {s['max_drawdown_r']:.1f}R | "
            f"{q[0.05]:+.2f} / {q[0.5]:+.2f} / {q[0.95]:+.2f} | {s['total_r']:+.1f}R |")


def write_gold_report(out: dict) -> None:
    L = ["# Gold (frxXAUUSD): history, features, history matching and walk-forward",
         "",
         "Generated by `research.py gold` from Deriv public candles (`data/frxXAUUSD_*.csv.gz`). Pure code, no",
         "look-ahead: features at a bar use only closed bars; a past setup enters the history library only after its",
         "exit; entries fill at the next bar's open; a bar that touches both stop and target counts as a stop; costs",
         "are 0.60 USD per ounce round trip (spread + slippage), and every run is repeated at 2x costs.",
         "",
         "**Setup tested (zone bounce):** at a bar's close, price within 1 ATR of a support zone (long) or resistance",
         "zone (short) with a confluence score of at least 2 of 5. Stop 0.5 ATR beyond the zone, target 2R, time exit",
         "after 24 H1 bars or 12 H4 bars.",
         "",
         "**History matching:** for each candidate, the 40 most similar resolved past setups on the same side",
         "(Mahalanobis distance over 11 side-mirrored features) must number at least 30, and the lower end of their",
         "95% bootstrap interval for expectancy must be above 0R, or the trade is skipped.",
         "",
         "**Walk-forward:** the first 40% of bars is warm-up; the rest is six consecutive out-of-sample test windows.",
         "**Promotion gates:** at least 30 out-of-sample trades; expectancy 95% CI above zero; profit factor >= 1.2;",
         "max drawdown <= 10R; at least 60% of active folds flat or positive; still positive at 2x costs.",
         ""]
    for name, tf in out["timeframes"].items():
        lt = tf["latest"]
        L += [f"## {name}",
              "",
              f"{tf['bars']:,} candles, {tf['first']} to {tf['last']}. Deriv's public feed keeps about one year.",
              f"Gaps: {tf['gaps']}. "
              + ("No unexplained gaps." if not tf["unexpected"] else f"{len(tf['unexpected'])} unexplained gaps (listed in gold.json)."),
              "",
              f"Latest bar: close {lt['close']:.2f}, ATR {lt['atr']:.2f}, Yang-Zhang volatility {lt['yang_zhang']:.4f} per bar "
              f"(Parkinson {lt['parkinson']:.4f}, Garman-Klass {lt['garman_klass']:.4f}, realised {lt['rv']:.4f}), "
              f"regime **{lt['regime']}** ({lt['vol_pct']:.0%} percentile), skew {lt['skew']:+.2f}, excess kurtosis {lt['kurt']:+.2f}, "
              f"confluence long {lt['conf_long']}/5, short {lt['conf_short']}/5.",
              ""]
        for label, r in tf["runs"].items():
            L += [f"### {label}" + ("" if label == "primary" else " (exploratory: one of several variants, read with care)"),
                  "",
                  f"{r['candidates']:,} candidate setups; warm-up {r['warmup']} bars; test windows of {r['test_bars']} bars.",
                  "",
                  "| Run | Trades | Win rate (95% CI) | Expectancy (95% CI) | Profit factor | Max DD | R at 5% / 50% / 95% | Total |",
                  "|---|---|---|---|---|---|---|---|",
                  _srow("in-sample, every setup (warm-up only)", r["in_sample"]),
                  _srow("out-of-sample, history-matched", r["matched"]["summary"]),
                  _srow("out-of-sample, history-matched, 2x costs", r["matched_2x"]["summary"]),
                  _srow("out-of-sample, every setup", r["every"]["summary"]),
                  _srow("out-of-sample, every setup, 2x costs", r["every_2x"]["summary"]),
                  "",
                  "Trades per fold (matched): " + ", ".join(str(f["n"]) for f in r["matched"]["folds"]) + ".",
                  "",
                  ("**Gates: PASSED.**" if r["gates_matched"]["passed"] else "**Gates: not passed.** " + "; ".join(r["gates_matched"]["reasons"]) + "."),
                  ""]
    passed = [(n, l) for n, tf in out["timeframes"].items() for l, r in tf["runs"].items() if r["gates_matched"]["passed"]]
    L += ["## Conclusion",
          "",
          ("Setups that passed every gate: " + ", ".join(f"{n} {l}" for n, l in passed) + ". They still need the demo run."
           if passed else
           "**No gold setup passed the gates.** One year of data is short: every interval is wide, so this is \"no evidence"
           " of an edge\", not proof that none exists. At the owner's request Quantgent trades gold on the DEMO account"
           " (Multipliers with a stop-loss on every position) to collect broker evidence; real-money gold stays locked"
           " until a setup passes these gates and the demo run, and the owner approves it."),
          ""]
    (REPORTS / "GOLD_REPORT.md").write_text("\n".join(L) + "\n")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--ticks", type=int, default=150000)
    b = sub.add_parser("bots")
    b.add_argument("dirs", nargs="+")
    be = sub.add_parser("bots-export")
    be.add_argument("dirs", nargs="+")
    be.add_argument("--out", default=str(HERE.parent / "bots"))
    g = sub.add_parser("gold")
    g.add_argument("--quick", action="store_true", help="primary configuration only")
    g.add_argument("--from-json", action="store_true", help="rewrite the report from reports/gold.json")
    s = sub.add_parser("synthetic")
    s.add_argument("--balance", type=float, default=20.0)
    s.add_argument("--paths", type=int, default=2000)
    a = ap.parse_args(argv)
    dict(fetch=cmd_fetch, bots=cmd_bots, gold=cmd_gold, synthetic=cmd_synthetic)[a.cmd](a) if a.cmd != "bots-export" else cmd_bots_export(a)


if __name__ == "__main__":
    main()
