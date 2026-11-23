#!/usr/bin/python3
"""Owner-only OpenDesign bridge to the existing managed Hermes installation.

Keep Design's own HOME and data isolated. Select the owner's Hermes profile only
for this child; never copy credentials or inject managed site-packages manually.
"""
import os
import sys


def main(args=None):
    env = os.environ.copy()
    env["HERMES_HOME"] = "/root/.hermes"
    # A caller's runtime override must not defeat the fixed owner profile.
    env.pop("HERMES_RUNTIME_DIR", None)
    launcher = "/root/.local/bin/hermes"
    os.execve(launcher, [launcher, *(sys.argv[1:] if args is None else args)], env)


if __name__ == "__main__":
    main()
