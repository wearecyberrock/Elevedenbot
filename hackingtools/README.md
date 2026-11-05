# HackingTools — owner-operated toolbox

A real interactive, internet-enabled toolbox for Chappa. This is **not** a set
of simulated terminal screens, and manual use does not require a dashboard
adapter. Source packages, installed programs, and automatic batch adapters are
separate states.

## What is packaged

- `vendor/hackingtool/`: the existing full HackingTool source, pinned to
  `c3a858990f1f772e5c59f10c51f1a7aeb888ef23`, with the original MIT licence and
  attribution to Mr.Z4nzu. The supplied fork is `wearecyberrock/hackingtool_v2`.
- `sources/`: **30 pinned upstream source archives** that passed the initial
  licence/publication screening. Their original notices remain inside them.
- `collection.json`: a receipt for all **139 unique GitHub repositories**
  referenced by the **219-entry catalogue**: 30 publishable archives, 102
  downloaded but quarantined for review, and 7 blocked sources. Quarantined
  archives are intentionally NOT committed here. They are not approved installs.
- `source-inventory.json`: the catalogue-to-source mapping and 72 other entries
  that are links, groups, references, or sources hosted elsewhere.

The counts describe this collection pass, not a claim that every programme is
installed, compatible, harmless or operational. Some archives contain bundled
executables, sample/test keys, symlinks, unrecognised licences or oversized text
requiring separate review. Some repositories exceeded the archive-size limit;
one supplied repository had no resolvable public HEAD. See each receipt.

Third-party archives remain under **their own licences**, not Assimilis's
product licence. They are kept separate from the proprietary core and are not
relicensed, linked into it, or executed by collecting them. Copyleft obligations,
trademarks, datasets and provider terms remain applicable. Initial screening is
not a complete security audit or a safety certificate.

## Normal terminal use

On the owner VPS:

```sh
hackingtools                              # real toolbox bash shell
hackingtool                               # native HackingTool interface
hackingtools --tool information_gathering.Subfinder
```

Inside the toolbox, type normal commands, run `hackingtool`, and use its native
Install/Run menus. Install only what you need. No bulk installation is performed
by this delivery. Native installers may retrieve newer upstream versions; that
does not change the pinned collection or automatically approve new code for the
owner-host runtime.

Sidebar clicks open the selected native tool/menu in a real PTY. Reference-only
entries show their instructions/documentation instead. The expand icon opens
installation, purpose, source, risk, platform/device and batch information. Menu
selection is not silent scan execution.

Named tmux sessions preserve interactive work when the browser disconnects.
Reopen the same tool to attach again. `ctrl-b` then `d` detaches; exit the shell
or use the tool's quit command when finished. HackingTool's main Textual interface
accepts `/quit` followed by Enter.

## Installation status

The sidebar/popup reads a refreshed inventory **from inside the toolbox**.
A real executable on its PATH can be marked installed. Downloaded source or a
clone directory alone is shown separately and does not establish a working
installation. Script-only or resource entries can remain unverified. A separate
readiness field identifies reviewed dashboard adapters; the last automatic run
shows actual errors/provider failures. Status refresh is periodic, not instant.

The native upstream TUI has its own installation heuristics. Its claims are not
substituted for the toolbox inventory or an actual successful run.

## Hardware, platform and red warnings

High-impact entries use red-tinted labels and an explicit **HIGH IMPACT** warning.
A warning is not permission to run against someone else's system. Use only
systems/material you own or have explicit authorization to test.

Requirements are guidance from the catalogue and reviewed invocation patterns,
not a compatibility certification for every tool/mode:

- Wi-Fi/Bluetooth capture/injection needs a suitable radio and permissions.
  Offline file-analysis modes may still work on a server.
- Phone instrumentation needs a supported phone/device or emulator. Local USB
  modes need a suitable device-connected computer.
- GUI tools need a desktop or a documented headless mode.
- AD/private-lab tools need an authorized lab network and applicable credentials.
- Raw packets, tunnel/routing administration and device passthrough are **not
  granted by default** in this toolbox.

The toolbox has public-internet access. Owner-host services, private/metadata
networks, host files, Docker socket, host devices and privileged mode are not
exposed. This means a private-LAN or same-host target can be blocked even if the
tool itself is installed. Such a workflow needs a separately approved lab/device
setup; it should not be labelled simply “not web based”.

## Batch and parallel work

### Dashboard-managed runs

Choose a case and a supported tool, enter up to 20 distinct targets, and select
Batch. Targets are validated and deduplicated. The worker creates one job/process
per target with a default cap of **4 concurrent jobs**. Job consoles shows output,
state, exit status, per-job cancellation and whole-batch cancellation. Case
scope, revocation, queue limits and deadlines still apply.

### Manual tools without a dashboard adapter or native batch flag

Use the installed `toolbox-batch` helper **inside the toolbox shell**. Supply the
programme's documented noninteractive arguments and a literal `{target}` token.
The helper launches a separate process for each target; the programme itself does
not need a batch feature.

A harmless example using an existing file of targets:

```sh
toolbox-batch --targets targets.txt --parallel 4 -- /usr/bin/printf '%s\n' '{target}'
```

For a real tool, replace `printf` and its arguments with that tool's actual CLI,
for example the documented target option. Do not assume every programme uses
`--target`. `{index}` can create unique output names. Targets are argv data, not
shell code; do not use inline shell/interpreter code templates or `eval`.

- One target per line, up to 20 distinct targets.
- Default/max parallel cap: 4. Recognised high-impact/heavy/device executable
  names are reduced to 1. For scripts or custom wrappers the tool cannot always
  be identified: apply the popup's recommended limit with `--parallel 1`.
  Also use 1 for tools with shared output files/state.
- Each target gets a job JSON record, stdout/stderr files and an actual exit code
  under `/workspace/.toolbox-batches/BATCH_ID/`.
- `--timeout` sets a per-target deadline (default 300 seconds, up to 3600).
- `ctrl-c` requests cancellation of this helper's active and queued work.
- Individual cancellation from another toolbox terminal:

```sh
toolbox-batch --cancel-job BATCH_ID/JOB_ID
```

Read the job JSON for the confirmed final status. Console logs are bounded;
ordinary tool output artifacts are not subject to that console-log size cap.
The helper is for finite, noninteractive commands, not background services or
programmes requiring unattended answers to prompts. Open separate native tmux
sessions for those interactive workflows. Arbitrary shell commands typed by the
owner are not automatically scheduled or concurrency-limited by this helper.

Manual helper logs are filesystem/terminal records; they are not automatically
inserted into the dashboard's case-scoped Job consoles. Dashboard jobs and manual
sessions are deliberately labelled as different execution paths.

## Runtime, persistence and fallback

The base Ubuntu image is pinned in `toolbox/Dockerfile`; Python dependencies are
pinned in `toolbox/runtime-pins.txt`. The dedicated container uses named home and
workspace volumes, resource limits, a restricted capability set and a scoped
bridge firewall. No host folders or credentials are mounted. Provisioning refuses
to replace an unowned container/network/volume or a different image silently.

Manual package installations survive stopping/starting the **same container**.
Home/workspace volumes also persist. Recreating/upgrading the container can lose
root-filesystem package changes: back up the container installation layer AND
volumes and test a migration first. Never treat a source checkout as a backup of
live tools, keys, history, data or provider accounts. Do not prune the active image.

The owner-only host CLI validates the expected container identity/mount/network
configuration before attaching and does not substitute an owner-host shell on
failure. The earlier network-disabled launcher remains available as
`hackingtool-sandbox`; it is a fallback, not the normal manual toolbox.

The verified update is published on `main`; `feature/hackingtools-toolbox` was the
pre-publication branch. A Git push alone does not switch the serving checkout or
restart the owner WebUI process. Sidebar access stats separate catalogue entries,
accessible menus/reference instructions, detected executable entries and
device-dependent entries. Devices remain selectable, but a supported connection
must be configured; a phone attached to a laptop is not automatically attached
to the VPS, and physical-device execution is not yet verified.

## Verification

Tests include real PTY typing, native TUI and per-tool menus, terminal detach /
reattach, public HTTP access, blocked metadata access, no host/socket mounts,
installation persistence and live inventory. The manual batch helper is tested
with synthetic local commands for six distinct processes, four-job concurrency,
literal target handling, individual queued/running cancellation, timeouts and
bounded console logs without restricting output artifacts. These tests do not
claim that every third-party security tool or external provider works.

```sh
python3 hackingtools/test_collect_sources.py
python3 hackingtools/toolbox/test_policy.py
python3 hackingtools/toolbox/test_batch.py
# Explicit, owner-authorized live tests against the dedicated installed toolbox:
ASSIMILIS_TOOLBOX_LIVE_TEST=1 python3 hackingtools/toolbox/test_live.py
ASSIMILIS_TOOLBOX_LIVE_TEST=1 python3 hackingtools/toolbox/test_live_batch.py
```
