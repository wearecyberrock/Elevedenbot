# T3 Code (assimilated)

[T3 Code](https://github.com/wearecyberrock/t3code) (MIT, npm `t3`) — unified control plane for coding agents
(Claude Code, Codex, OpenCode, Cursor, Antigravity, and ACP agents).

- Runs on loopback only (`127.0.0.1:7460` front socket -> `127.0.0.1:7461` backend), started on first use and stopped
  when idle (`assimilis-t3code.socket`).
- Served behind Assimilis's one login at `/t3code/` via `server/api/t3code_proxy.py` (works identically on VPS and
  Desktop; on Desktop, `t3code_proxy.py` auto-spawns `t3 serve` when `t3` is installed).
- T3 Code's own pairing/session login is bridged server-side via a loopback bearer token minted with
  `t3 auth session issue` and never exposed to the browser.
