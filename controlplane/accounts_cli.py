"""OS-user-scoped account operations. Never expose this module as a customer tool.
Passwords use a masked prompt, never argv. Invitation output is a new 0600 file.
This does not change the legacy website login or start a public runtime.
"""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys
from storage import Store

DEFAULT_STATE='/var/lib/assimilis-controlplane'

def main(argv=None):
    parser=argparse.ArgumentParser(description='Assimilis local creator account controls (staged)')
    parser.add_argument('--state',default=DEFAULT_STATE,help='operator-owned private state directory')
    parser.add_argument('--creator',default='SHAKIRCREATOR',help='immutable creator username for this state store')
    commands=parser.add_subparsers(dest='command',required=True)
    init=commands.add_parser('init-creator',help='initialize or rotate creator password using a masked prompt')
    # Assimilis V2 desktop app: it asks for the password in its own window and passes it on stdin (never argv).
    init.add_argument('--password-stdin',action='store_true',help='read the new password from stdin (one line)')
    issue=commands.add_parser('invite',help='save a single-use invitation to a new private file')
    issue.add_argument('--role',choices=['admin','client','staff'],required=True)
    issue.add_argument('--business')
    issue.add_argument('--ttl-seconds',type=int,default=86400)
    issue.add_argument('--output',required=True,help='new 0600 invitation file; never overwrites')
    commands.add_parser('list-invites')
    revoke=commands.add_parser('revoke-invite');revoke.add_argument('invite_id')
    args=parser.parse_args(argv)
    try:
        state=Path(args.state).absolute()
        if args.command!='init-creator' and not (state/'accounts.sqlite').is_file():
            raise ValueError('Initialize the creator with a masked password before issuing invitations')
        if args.command=='init-creator':
            # Get the password before creating state: mismatches leave no partial identity.
            if getattr(args,'password_stdin',False):
                password=sys.stdin.readline().rstrip('\n');confirm=password
            else:
                password=getpass.getpass('New creator password (12+ characters): ')
                confirm=getpass.getpass('Confirm creator password: ')
            if password!=confirm:raise ValueError('Passwords do not match')
            from storage import password_hash
            password_hash(password)  # validate before creating an empty store
            store=Store(state,args.creator)
            store.set_creator_password(store.developer(),password)
            print(json.dumps({'creator':store.developer()['username'],'configured':True,'legacy_login_changed':False}))
            return 0
        store=Store(state,args.creator);creator=store.developer()
        with store.db() as db:
            configured=db.execute('SELECT password_hash FROM users WHERE id=?',(creator['id'],)).fetchone()
        if not configured or not configured['password_hash']:raise ValueError('Creator password setup is required')
        if args.command=='list-invites':
            print(json.dumps({'invites':store.list_invites(creator)},indent=2));return 0
        if args.command=='revoke-invite':
            print(json.dumps({'invite':store.revoke_invite(creator,args.invite_id)}));return 0
        target=Path(args.output).absolute()
        # Refuse symlinked output ancestors; the OS owner is the authority, not a path from HTTP.
        if any(path.is_symlink() for path in (target.parent,*target.parent.parents)):
            raise ValueError('Symlinked output directory refused')
        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL|getattr(os,'O_NOFOLLOW',0),0o600)
        try:
            invitation=store.issue_invite(creator,args.role,args.business,args.ttl_seconds)
            with os.fdopen(fd,'w') as file:
                fd=None
                json.dump(invitation,file,indent=2);file.write('\n');file.flush();os.fsync(file.fileno())
        except Exception:
            if fd is not None:os.close(fd)
            target.unlink(missing_ok=True)
            raise
        public={key:value for key,value in invitation.items() if key!='token'}
        print(json.dumps({'invite':public,'private_key_file':str(target)}))
        return 0
    except (OSError,ValueError,PermissionError,RuntimeError):
        print('Account operation failed. Check state ownership, creator setup, arguments and output-file availability. No credentials were printed.',file=sys.stderr)
        return 1

if __name__=='__main__':raise SystemExit(main())
