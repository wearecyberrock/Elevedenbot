"use strict";
const fs = require("fs"),
  path = require("path"),
  os = require("os");
const { execFileSync } = require("child_process");
let wslConfig;
function wsl() {
  if (!wslConfig) {
    const query = (name) => {
      try {
        const distribution = process.env.CHAPPA_WSL_DISTRO;
        return execFileSync(
          "wsl",
          [
            ...(distribution ? ["--distribution", distribution] : []),
            "-e",
            "printenv",
            name,
          ],
          {
            encoding: "utf8",
            timeout: 5000,
            windowsHide: true,
          },
        ).trim();
      } catch {
        return "";
      }
    };
    wslConfig = {
      home: process.env.CHAPPA_WSL_HOME || query("HOME") || "/home/code",
      distro:
        process.env.CHAPPA_WSL_DISTRO || query("WSL_DISTRO_NAME") || "Ubuntu",
    };
  }
  return wslConfig;
}
const root = () =>
  path.resolve(process.env.CHAPPA_WORKSPACE_DIR || process.cwd());
function availability(binary) {
  if (process.platform === "win32") return "not_checked_in_wsl";
  if (!binary || !/^[a-zA-Z0-9._-]+$/.test(binary)) return "missing";
  for (const dir of String(process.env.PATH || "").split(path.delimiter))
    try {
      const file = path.join(dir, binary);
      if (fs.statSync(file).isFile()) {
        fs.accessSync(file, fs.constants.X_OK);
        return "installed";
      }
    } catch {}
  return "missing";
}
function resolveWorkspace(input = "~") {
  const workspace = fs.realpathSync(root());
  let wanted = String(input || "~");
  if (wanted === "~") wanted = workspace;
  else if (wanted.startsWith("~/"))
    wanted = path.join(workspace, wanted.slice(2));
  else if (!path.isAbsolute(wanted)) wanted = path.resolve(workspace, wanted);
  const target = fs.realpathSync(wanted),
    relative = path.relative(workspace, target);
  if (
    relative === ".." ||
    relative.startsWith(".." + path.sep) ||
    path.isAbsolute(relative)
  )
    throw new Error(
      "This browser is scoped to the configured Chappa workspace. Use your authorized terminal for other locations.",
    );
  if (
    relative
      .split(path.sep)
      .some(
        (p) =>
          p.startsWith(".") ||
          p === "data" ||
          /\.env(?:\.|$)|\.(?:key|pem)$|^id_(?:rsa|ed25519)$|^(?:secret\.key|traders\.json|sessions|sessions_backup)$/i.test(
            p,
          ),
      )
  )
    throw new Error(
      "Credential and session files are not exposed in the file browser.",
    );
  return target;
}
function toolState(tool) {
  const binary = availability(tool.binary);
  if (tool.id === "gods_eye_view") {
    const hasDir = !!process.env.CHAPPA_GODEYE_DIR ||
      (process.platform === "win32"
        ? (fs.existsSync("\\\\wsl$\\Ubuntu\\home\\code\\gods-eye-view") || fs.existsSync("\\\\wsl.localhost\\Ubuntu\\home\\code\\gods-eye-view"))
        : fs.existsSync("/home/code/gods-eye-view"));
    if (!hasDir && !process.env.CHAPPA_GODEYE_URL) {
      return {
        state: "not_configured",
        reason:
          "Set CHAPPA_GODEYE_DIR and a reachable CHAPPA_GODEYE_URL for the optional viewer.",
      };
    }
    return {
      state: "installed",
      reason: "3D Geospatial intelligence console ready.",
    };
  }
  return {
    state: binary,
    reason:
      binary === "missing"
        ? "The definition is present, but " +
          tool.binary +
          " is not installed in this server’s PATH."
        : binary === "not_checked_in_wsl"
          ? "Availability must be verified inside your WSL installation."
          : "Installed on this server.",
  };
}
function info() {
  return {
    platform: process.platform,
    hostname: os.hostname(),
    workspace: root(),
    commandWorkspace: process.platform === "win32" ? wsl().home : root(),
    desktopDirectory:
      process.platform === "win32" ? path.join(os.homedir(), "Desktop") : null,
    desktopActions: process.platform === "win32",
    browserFiles: true,
    terminal:
      process.platform === "win32" || availability("python3") === "installed",
    label: process.platform === "win32" ? "Windows / WSL" : "Linux host",
    note:
      process.platform === "win32"
        ? "Commands execute locally in WSL on this laptop."
        : "Commands execute on this host. When using the VPS, they run on the VPS, not on your laptop.",
  };
}
module.exports = { root, wsl, availability, resolveWorkspace, toolState, info };
