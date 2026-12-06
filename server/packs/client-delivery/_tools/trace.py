#!/usr/bin/env python3
"""Check an SRS against the Agentsar standard (_shared/srs-standard.md), and a test report against the SRS.

    python _tools/trace.py SRS.md                       check the SRS; writes check.md beside it
    python _tools/trace.py SRS.md --matrix              print the traceability matrix (for section 4.2)
    python _tools/trace.py SRS.md --report REPORT.md    check every test scenario passed; writes check.md beside REPORT

The SRS check: every feature names an existing use case and a priority, has a "shall" user requirement and at
least one SR, AC and TS; every AC names SRs of its own feature and every SR is covered by an AC; every TS names an
AC of its feature and every AC is covered by a TS; dependencies name real features; every use case is used by a
feature; IDs are unique; performance requirements carry numbers; no template {placeholders} are left.
check.md's first line is "pass" or "fail: <why>". Exit code 0 on pass, 1 on fail. Standard library only.
"""
import re
import sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HEAD = re.compile(r"^(#{2,6})\s+(.*)$")
UC_HEAD = re.compile(r"^(UC-\d{2,})\s*:\s*(.+)$")
F_HEAD = re.compile(r"^(F-\d{2,})\s*:\s*(.+)$")
ITEM = re.compile(r"^\s*[-*]\s+(SR|AC|TS)-(\d+)\s*(?:\[([^\]]*)\])?\s*:\s*(.*)$")
FIELD = re.compile(r"^\s*[-*]\s+(Use case|Depends on|Priority|User requirement|Rationale)\s*:\s*(.*)$", re.I)
PLACEHOLDER = re.compile(r"\{[^{}\n]{1,80}\}")


def parse(text):
    ucs, feats, errors = {}, {}, []
    perf, section, cur = [], None, None
    for n, line in enumerate(text.splitlines(), 1):
        h = HEAD.match(line)
        if h:
            title = h.group(2).strip()
            cur = None
            if UC_HEAD.match(title):
                uid, name = UC_HEAD.match(title).groups()
                if uid in ucs:
                    errors.append(f"{uid} is defined twice (line {n})")
                ucs[uid] = name
            elif F_HEAD.match(title):
                fid, name = F_HEAD.match(title).groups()
                if fid in feats:
                    errors.append(f"{fid} is defined twice (line {n})")
                cur = feats[fid] = {"name": name, "line": n, "uc": [], "deps": [], "priority": "", "user": "",
                                    "SR": {}, "AC": {}, "TS": {}}
            section = "perf" if re.match(r"3\.1\b|performance", title, re.I) else (
                None if len(h.group(1)) <= 3 else section)
            continue
        if section == "perf" and line.strip():
            perf.append(line)
        if cur is None:
            continue
        f = FIELD.match(line)
        if f:
            key, val = f.group(1).lower(), f.group(2).strip()
            if key == "use case":
                cur["uc"] = re.findall(r"UC-\d{2,}", val)
            elif key == "depends on":
                cur["deps"] = re.findall(r"F-\d{2,}", val)
            elif key == "priority":
                cur["priority"] = val
            elif key == "user requirement":
                cur["user"] = val
            continue
        m = ITEM.match(line)
        if m:
            kind, num, refs, body = m.group(1), int(m.group(2)), m.group(3) or "", m.group(4).strip()
            if num in cur[kind]:
                errors.append(f"{fid}/{kind}-{num} is defined twice (line {n})")
            cur[kind][num] = {"refs": [int(x) for x in re.findall(r"\d+", refs)], "text": body, "line": n,
                              "raw_refs": refs}
    return ucs, feats, perf, errors


def check_srs(text):
    ucs, feats, perf, errors = parse(text)
    if not ucs:
        errors.append("no use cases found (headings like '#### UC-01: Name')")
    if not feats:
        errors.append("no features found (headings like '#### F-01: Name')")
    used = set()
    for fid, f in sorted(feats.items()):
        if not f["uc"]:
            errors.append(f"{fid} names no use case")
        for u in f["uc"]:
            used.add(u)
            if u not in ucs:
                errors.append(f"{fid} names {u}, which is not defined")
        for d in f["deps"]:
            if d not in feats:
                errors.append(f"{fid} depends on {d}, which is not defined")
            elif d == fid:
                errors.append(f"{fid} depends on itself")
        if f["priority"].lower() not in ("high", "medium", "low"):
            errors.append(f"{fid} priority must be High, Medium or Low (got {f['priority']!r})")
        if "shall" not in f["user"].lower() and "should" not in f["user"].lower():
            errors.append(f"{fid} user requirement must say 'shall' or 'should'")
        for kind in ("SR", "AC", "TS"):
            if not f[kind]:
                errors.append(f"{fid} has no {kind}")
        for n, sr in f["SR"].items():
            if not re.search(r"\b(shall|should)\b", sr["text"], re.I):
                errors.append(f"{fid}/SR-{n} must say 'shall' or 'should'")
        covered_sr, covered_ac = set(), set()
        for n, ac in f["AC"].items():
            if not ac["refs"] or "SR" not in ac["raw_refs"]:
                errors.append(f"{fid}/AC-{n} names no SR (write AC-{n} [SR-1]: ...)")
            for r in ac["refs"]:
                if r not in f["SR"]:
                    errors.append(f"{fid}/AC-{n} names SR-{r}, which {fid} does not have")
                covered_sr.add(r)
        for n, ts in f["TS"].items():
            if not ts["refs"] or "AC" not in ts["raw_refs"]:
                errors.append(f"{fid}/TS-{n} names no AC (write TS-{n} [AC-1]: ...)")
            for r in ts["refs"]:
                if r not in f["AC"]:
                    errors.append(f"{fid}/TS-{n} names AC-{r}, which {fid} does not have")
                covered_ac.add(r)
        for n in f["SR"]:
            if n not in covered_sr:
                errors.append(f"{fid}/SR-{n} is not proved by any acceptance criterion")
        for n in f["AC"]:
            if n not in covered_ac:
                errors.append(f"{fid}/AC-{n} has no test scenario")
    for u in sorted(set(ucs) - used):
        errors.append(f"{u} ({ucs[u]}) is not used by any feature")
    if not any(re.search(r"\d", line) for line in perf):
        errors.append("3.1 Performance has no measurable numbers")
    for p in sorted(set(PLACEHOLDER.findall(text)))[:10]:
        errors.append(f"template placeholder left: {p}")
    return ucs, feats, errors


def matrix(ucs, feats):
    rows = ["| Use case | Feature | Priority | System requirements | Acceptance criteria → SR | Test scenarios → AC |",
            "|---|---|---|---|---|---|"]
    for fid, f in sorted(feats.items()):
        sr = ", ".join(f"SR-{n}" for n in sorted(f["SR"]))
        ac = "; ".join(f"AC-{n} → " + ", ".join(f"SR-{r}" for r in a["refs"]) for n, a in sorted(f["AC"].items()))
        ts = "; ".join(f"TS-{n} → " + ", ".join(f"AC-{r}" for r in t["refs"]) for n, t in sorted(f["TS"].items()))
        rows.append(f"| {', '.join(f['uc'])} | {fid} {f['name']} | {f['priority']} | {sr} | {ac} | {ts} |")
    return "\n".join(rows)


def check_report(feats, report_text):
    errors, seen = [], {}
    for line in report_text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 3 or not re.fullmatch(r"F-\d{2,}", cells[0]):
            continue
        m = re.fullmatch(r"TS-(\d+)", cells[1])
        if not m:
            errors.append(f"report row for {cells[0]} has no test id: {line.strip()}")
            continue
        key = (cells[0], int(m.group(1)))
        if cells[0] not in feats or key[1] not in feats[cells[0]]["TS"]:
            errors.append(f"report names {cells[0]}/TS-{key[1]}, which the SRS does not have")
        seen[key] = cells[2].lower()
    for fid, f in sorted(feats.items()):
        for n in sorted(f["TS"]):
            result = seen.get((fid, n))
            if result is None:
                errors.append(f"{fid}/TS-{n} is not in the report")
            elif result != "pass":
                errors.append(f"{fid}/TS-{n} is {result!r}, not pass")
    return errors


def write_check(folder, errors, what):
    first = "pass" if not errors else f"fail: {len(errors)} problem(s) in the {what}"
    body = [first, ""] + [f"- {e}" for e in errors]
    (folder / "check.md").write_text("\n".join(body) + "\n", encoding="utf-8")


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    srs = Path(args[0])
    if not srs.is_file():
        sys.exit(f"No such file: {srs}")
    ucs, feats, errors = check_srs(srs.read_text(encoding="utf-8"))
    if "--matrix" in args:
        print(matrix(ucs, feats))
        return 1 if errors else 0
    if "--report" in args:
        i = args.index("--report")
        if i + 1 >= len(args) or not Path(args[i + 1]).is_file():
            sys.exit("--report needs the test report file")
        report = Path(args[i + 1])
        errors = [f"SRS: {e}" for e in errors] + check_report(feats, report.read_text(encoding="utf-8"))
        write_check(report.parent, errors, "test report")
        where = report.parent / "check.md"
    else:
        write_check(srs.parent, errors, "SRS")
        where = srs.parent / "check.md"
    tests = sum(len(f["TS"]) for f in feats.values())
    print(f"{len(ucs)} use cases, {len(feats)} features, {tests} test scenarios.")
    print("pass" if not errors else "fail:\n" + "\n".join(f"  - {e}" for e in errors))
    print(f"Wrote {where}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
