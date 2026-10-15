# Eden · Chappa mode (2.3.0)

Chappa remains the same application on your Windows laptop and Linux VPS. The red Eden reactor, command forms, history, presets, chains, file browser and terminal use shared modules. Burmonte's console is focused on WhatsApp; open Chappa from the main workspace hub or `/chappa/`. Quantgent's trading desk is at `/quantgent/trader`.

## Your laptop

Start the app from its normal application directory with `npm start` or your existing local launcher. Open `http://localhost:3000/chappa/` (use the configured `PORT` if different). Windows keeps WSL command execution, the interactive WSL terminal, VS Code and Windows File Explorer actions. Tools must already be installed inside WSL. The interface labels their availability as requiring WSL verification; it does not pretend that a Windows PATH check proves a Linux executable exists.

The WSL home and distribution are detected from your installation. Optional `.env` overrides:

```dotenv
CHAPPA_WSL_HOME=/home/YOUR_LINUX_USER
CHAPPA_WSL_DISTRO=Ubuntu
# Optional: full WSL PATH for tools installed in a virtual environment.
# CHAPPA_WSL_PATH=/home/YOUR_LINUX_USER/my_osint_env/bin:/usr/local/bin:/usr/bin:/bin
# Optional: native VS Code executable if installed outside standard locations.
# CHAPPA_VSCODE_EXE=C:\Users\YOUR_USER\AppData\Local\Programs\Microsoft VS Code\Code.exe
```

Native desktop actions convert WSL directories to Windows UNC paths and `/mnt/c/…` to drive paths. They use argument arrays, not shell interpolation. Your Windows SSH launcher for the cloud dashboard still connects to the VPS; use the **local app** when you want commands to run on your laptop. Two browser tabs can show the local and cloud versions; their host banners identify the difference. This release does not remotely control a laptop from the VPS.

## The VPS or another Linux host

The terminal and tools run on that machine. The active-directory selector lists actual directories under the Chappa workspace. VS Code and PC Folder controls explain that desktop launching is local to Windows. Use browser Files or an SSH editor to work with server files. Linux laptops use the same native Linux command and terminal path.

`CHAPPA_WORKSPACE_DIR` can select a filesystem workspace; it defaults to the application's current working directory. It does not copy your laptop folders or install tools. The browser file reader is scoped to this workspace, resolves symlinks before checking access, and excludes credential/session paths. The authorized terminal retains its existing host privileges.

Tool definitions are checked against the host PATH. Missing binaries stay visible with a reason and cannot run through the structured API. Install only the tools you actually need, following their upstream instructions, under the service user's environment. An installed binary alone does not prove all of its dependencies, permissions, API credentials or target connectivity work. No security tools are automatically downloaded or launched at startup.

The optional God's Eye viewer requires an installed project, its dependencies and an explicit browser-reachable address:

```dotenv
CHAPPA_GODEYE_DIR=/path/to/installed/viewer
CHAPPA_GODEYE_URL=https://your-configured-viewer-hostname
```

It binds to server loopback on port 4173; configure authenticated forwarding/reverse proxy separately. A VPS's `localhost` is not your laptop's `localhost`. On a local installation the URL can point to that local viewer. The launcher reports configuration/readiness errors rather than opening an unreachable page.

## Command behavior and persistence

Run and custom-chain actions execute once through the audited command API and stream output into the terminal display. Editing the preview stages text; it does not execute it. The terminal's explicit Send/Run controls remain available for interactive work. Queue execution uses the same structured runner. Short commands completing before the HTTP response are tracked so a queue can continue without waiting for an already-delivered completion event. The hidden Ask Eden panel is removed from layout and hit testing so it cannot intercept command clicks. Saved presets, custom chains and run history persist in the existing Chappa history database. Custom tool definitions are saved under ignored `data/chappa/tools`; they do not install their executable. The Antigravity export saves a local draft for copying into your editor; it does not contact another agent.

File reading, desktop launching, presets, custom tools, chains, terminal and execution routes follow the existing administrator/server-shell access policy. The existing `CLIENT_SHELL_ACCESS=true` override remains explicit and should be used only for trusted operators. Preserve `data/` when updating either installation; local and VPS histories remain separate.

The Eden core can collapse/expand, responds to command and connection events and offers Tools / Terminal / History shortcuts. Its shared renderer keeps the original main-dashboard palette and uses red in Chappa mode. Quantgent's core offers Trade / Research / Journal navigation. Reduced-motion preferences are respected for the added panels.

## Verification

`npm run test:chappa-runtime` checks Linux routes, one real harmless chain execution, filesystem restrictions, persistent presets and simulated Windows process/path behavior. `npm run test:chappa-ui` additionally uses Chromium to check the red canvas, navigation, local/cloud controls, single execution and mobile layout. The Windows checks simulate WSL/desktop process creation on a Linux host; they are not a claim that the app was opened on your physical laptop. No external targets are scanned and no WhatsApp clients are contacted by these checks.

[Desktop preview](previews/chappa-desktop.png) · [Mobile preview](previews/chappa-mobile.png). These use local filesystem/browser fixtures; the mobile preview simulates a Windows host response to check that desktop controls remain enabled locally.
