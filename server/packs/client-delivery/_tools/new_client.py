#!/usr/bin/env python3
"""Start a new client: copy the client template into clients/<slug>.

    python _tools/new_client.py <slug> "<Client name>"

slug: lowercase letters, numbers and hyphens (e.g. karmanjahni). Refuses to overwrite an existing client.
Sets the client's name, start date and status (intake), makes each stage's output/ folder and
01_intake/input/, then rebuilds clients/_index.md. Standard library only.
"""
import datetime
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    slug, name = sys.argv[1].strip(), sys.argv[2].strip()
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug) or len(slug) > 60:
        sys.exit(f"Bad slug {slug!r}: use lowercase letters, numbers and single hyphens.")
    if not name or any(c in name for c in '\n"\\'):
        sys.exit("Give the client's name in quotes, without double quotes or backslashes inside it.")
    dest = ROOT / "clients" / slug
    if dest.exists():
        sys.exit(f"clients/{slug} already exists: nothing changed.")
    shutil.copytree(ROOT / "_templates" / "client", dest)
    ctx = dest / "CONTEXT.md"
    text = ctx.read_text(encoding="utf-8")
    text = text.replace("{Client name}", name)
    text = text.replace('started: "{YYYY-MM-DD}"', f'started: "{datetime.date.today().isoformat()}"')
    text = re.sub(r"^status: \w+$", "status: intake", text, count=1, flags=re.M)
    ctx.write_text(text, encoding="utf-8")
    for stage in sorted(p for p in dest.iterdir() if p.is_dir()):
        (stage / "output").mkdir(exist_ok=True)
    (dest / "01_intake" / "input").mkdir(exist_ok=True)
    subprocess.run([sys.executable, "-I", str(ROOT / "_tools" / "index.py"), "clients"], cwd=ROOT, check=False)
    print(f"Started clients/{slug}. Next: put the call notes or transcript in clients/{slug}/01_intake/input/,")
    print(f"fill the description line in clients/{slug}/CONTEXT.md, then follow clients/{slug}/01_intake/CONTEXT.md.")


if __name__ == "__main__":
    main()
