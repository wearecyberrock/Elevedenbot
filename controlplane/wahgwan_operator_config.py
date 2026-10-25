"""Private operator-owned Gmail OAuth app file; no network or deployment changes.

Run as the future connector-service UID in a private 0700 directory. App values
are read using masked terminal prompts, never command-line arguments or chat.
The trusted staged launcher may pass load_oauth_app(path, origin) into the existing
ConnectorManager constructor. AccountDeployment intentionally does not load it.
"""
import argparse
import getpass
import json
import os
from pathlib import Path
import stat


def _path(path):
    path=Path(os.path.abspath(path))
    for parent in (*reversed(path.parent.parents),path.parent):
        if not stat.S_ISDIR(parent.lstat().st_mode):
            raise ValueError('Private configuration directory required')
    parent=path.parent.stat()
    if parent.st_uid!=os.getuid() or stat.S_IMODE(parent.st_mode)&0o077:
        raise ValueError('Use a private 0700 directory owned by the connector UID')
    return path


def _validate(config,origin):
    from wahgwan_connectors import ConnectorManager
    # Constructor performs the existing strict type/text/HTTPS/origin validation.
    manager=ConnectorManager(None,origin=origin,oauth_app=config)
    app=manager.oauth_app
    if app is None or app['redirect_uri']!=origin+'/wahgwan-oauth-callback':
        raise ValueError('Exact first-party callback required')
    return dict(app)


def load_oauth_app(path,origin):
    """Open one explicitly selected private file. Never discover other stores."""
    try:
        path=_path(path)
        fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,'rb') as stream:
            info=os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid()
                    or info.st_nlink!=1 or stat.S_IMODE(info.st_mode)!=0o600 or info.st_size>32768):
                raise ValueError('Private configuration file required')
            raw=stream.read(32769)
        if len(raw)>32768:raise ValueError('Configuration too large')
        return _validate(json.loads(raw),origin)
    except (OSError,ValueError,TypeError,KeyError):
        raise ValueError('Operator app configuration unavailable or invalid') from None


def main(argv=None):
    parser=argparse.ArgumentParser(description='Provision a private Gmail operator app; does not authorize a mailbox or enable deployment.')
    parser.add_argument('--output',required=True,help='New 0600 file in a private directory owned by the connector UID')
    parser.add_argument('--origin',required=True,help='Exact canonical HTTPS origin')
    args=parser.parse_args(argv)
    path=_path(args.output)
    if path.exists() or path.is_symlink():raise ValueError('Refusing to overwrite an existing app file')
    config=_validate(dict(client_id=getpass.getpass('Operator Google client ID (hidden): '),
                          client_secret=getpass.getpass('Operator Google client secret (hidden): '),
                          redirect_uri=args.origin+'/wahgwan-oauth-callback'),args.origin)
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    try:
        with os.fdopen(fd,'w') as stream:
            json.dump(config,stream);stream.flush();os.fsync(stream.fileno())
        if load_oauth_app(path,args.origin)!=config:raise ValueError('Private write verification failed')
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    print('Private operator app saved and read back. No account authorized, listener started or deployment enabled.')
    return 0


if __name__=='__main__':
    try:
        raise SystemExit(main())
    except (ValueError,OSError):
        raise SystemExit('Private provisioning not confirmed. Check path permissions and operator app fields; no values are logged.')
