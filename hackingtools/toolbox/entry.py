#!/opt/toolbox/venv/bin/python
"""Open native HackingTool per-tool menus inside the dedicated toolbox only."""
import json
import os
from pathlib import Path
import sys


def main():
    if not Path('/.dockerenv').exists():
        print('Run this entry point inside the dedicated toolbox, not the host.', file=sys.stderr)
        return 77
    if len(sys.argv)==1:
        from hackingtool.cli import main as native
        native();return 0
    records=json.loads(Path('/opt/toolbox/catalog.json').read_text())
    row=next((r for r in records if r['key']==sys.argv[1]),None)
    if row is None:
        print('Unknown tool identifier.',file=sys.stderr);return 64
    print('\n'+row['title']+'\n'+(row['description'] or 'No description supplied.'))
    print('Requirements: '+row['requirements'])
    if row['risk']=='high':
        print('\033[31mHIGH IMPACT: this tool can disrupt systems, intercept traffic, or change access. Use only within explicit authorized scope.\033[0m')
    if row['hardwareRequired']:
        print('This toolbox has no host-device passthrough. '+row['requirements'])
        print('You may inspect documentation here; hardware operations require a suitable separate machine.')
    from hackingtool import cli
    from hackingtool.config import get_tools_dir
    home=Path(get_tools_dir());home.mkdir(parents=True,exist_ok=True);os.chdir(home)
    try:
        collection=cli.all_tools[row['categoryIndex']]
        tool=collection.TOOLS[row['toolIndex']]
    except (IndexError,AttributeError):
        print('The pinned native menu does not expose this entry. Open hackingtool and use its search.');return 1
    tool.show_options()
    return 0

if __name__=='__main__':sys.exit(main())
