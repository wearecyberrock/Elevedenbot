"""Issue a single-use invite link for the operator's terminal only.
  keygenerate <client|staff|admin> [business] [--hours N]
Run as assimilis-account. The key is printed once, to a terminal, and is never
logged or stored unhashed. Send it to the person yourself, not through a bot.
"""
import argparse
import os
from pathlib import Path
import sys
import time
from storage import Store

DEFAULT_STATE='/var/lib/assimilis-controlplane'
LOGIN='https://elevedenbot.tech/assimilis-login'

def main(argv=None,out=sys.stdout):
    parser=argparse.ArgumentParser(prog='keygenerate',description='Issue a single-use Assimilis invite link')
    parser.add_argument('role',choices=['client','staff','admin'])
    parser.add_argument('business',nargs='?',help='business id, required for client and staff')
    parser.add_argument('--hours',type=int,default=24,help='lifetime, 1 to 168 hours (default 24)')
    parser.add_argument('--state',default=DEFAULT_STATE)
    parser.add_argument('--creator',default='SHAKIRCREATOR')
    args=parser.parse_args(argv)
    if args.role in ('client','staff') and not args.business:parser.error(args.role+' invites need a business, e.g. keygenerate client burmonte')
    if args.role=='admin' and args.business:parser.error('admin invites do not take a business')
    if not 1<=args.hours<=168:parser.error('--hours must be 1 to 168')
    # A pipe or file would keep the key around; the terminal is the only output.
    if not out.isatty():
        print('keygenerate prints the key only to a terminal. Run it interactively.',file=sys.stderr);return 1
    try:
        state=Path(args.state)
        if not (state/'accounts.sqlite').is_file():raise ValueError('no account store')
        store=Store(state,args.creator)
        invite=store.issue_invite(store.developer(),args.role,args.business,args.hours*3600)
    except (OSError,ValueError,PermissionError,RuntimeError) as error:
        print('Invite not issued: %s. Run as assimilis-account with the live state directory.'%error,file=sys.stderr);return 1
    expires=time.strftime('%Y-%m-%d %H:%M UTC',time.gmtime(invite['expires_at']))
    print('%s#invite=%s  (%s%s, single use, expires %s)'%(LOGIN,invite['token'],args.role,' '+args.business if args.business else '',expires),file=out)
    return 0

if __name__=='__main__':raise SystemExit(main())
