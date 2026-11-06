# Terminal integration preservation

These are the current Assimilis-owned launcher/theme sources and a narrow diff
against the legacy Hermes checkout, preserved for this milestone. They are not a
new upstream engine distribution and should not overwrite a running profile.

- Engine source base: legacy repository `wearecyberrock/Elevedenbot`, commit
  `61675f1c0ccd9615934e2d88e585576c954752d5`.
- `hermes-assimilis-terminal.patch`: existing tracked changes in the selected
  CLI/TUI/gateway files, paths relative to that legacy repository root.
- `engine-additions/`: source additions required by those TUI changes, plus the
  engine's upstream LICENSE. Copy additions into the engine tree only in a
  separate staging checkout, review/apply the patch and run the matching build
  and tests before deployment.
- Launcher/skin/widget files are operator integration examples. Hard-coded paths
  reflect this installation; review paths, user ownership and permissions before
  adapting another machine. They do not contain provider authentication.

The interactive terminal was not restarted to create this checkpoint. No live
Hermes memory, auth store, config secrets, transcript database or cron state is
included. The patch is not proof that an arbitrary newer upstream checkout is
compatible; preserve a fallback and test before migration.

## Owner terminal controls

Bare `assimilis` attaches to the protected Ink session; it does not open the
browser workspace. The `assimilis-v0.9-ui-hard-update` tag updates the browser
Chappa workspace, not the Ink engine. Preserve existing account commands when
deploying that tag's frontend instead of replacing the installed launcher.

F2 opens controls, F3 opens workers, F4 returns to Assimilis, F6 enters scroll
history (q returns), and F10 detaches without stopping the assistant. When an
SSH client or laptop intercepts function keys, press Ctrl-b, release it, then
m (menu), 3 (workers), 4 (Assimilis), 6 (scroll), or 0 (detach). The key map also
accepts Kitty CSI-u functional-key codes on tmux 3.4.

Run `python3 -m unittest discover -s integration/terminal/tests -v` before
installing the key map. The keyboard regression attaches an isolated PTY and
tests real escape sequences; it never switches the owner's live client.
