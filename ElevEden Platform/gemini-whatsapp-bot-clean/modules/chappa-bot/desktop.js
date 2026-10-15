"use strict";
const path = require("path");
function location(input, { home, distro, workspace }) {
  let value = String(input || "~");
  if (value.includes("\0")) throw new Error("Invalid folder path.");
  if (value === "~") value = home;
  else if (value.startsWith("~/")) value = home + "/" + value.slice(2);
  else if (!path.win32.isAbsolute(value) && !value.startsWith("/"))
    value = home + "/" + value;
  if (/^\/mnt\/[a-z](?:\/|$)/i.test(value))
    return value[5].toUpperCase() + ":\\" + value.slice(7).replace(/\//g, "\\");
  if (value.startsWith("/"))
    return "\\\\wsl.localhost\\" + distro + value.replace(/\//g, "\\");
  return path.win32.normalize(value || workspace);
}
function toWsl(input, { home }) {
  let value = String(input || "~");
  if (value.includes("\0")) throw new Error("Invalid folder path.");
  if (/^[a-z]:[\\/]/i.test(value))
    return (
      "/mnt/" +
      value[0].toLowerCase() +
      "/" +
      value.slice(3).replace(/\\/g, "/")
    );
  const unc = value.match(/^\\\\wsl(?:\.localhost|\$)\\[^\\]+(\\.*)?$/i);
  if (unc) return (unc[1] || "/").replace(/\\/g, "/");
  if (value === "~") return home;
  if (value.startsWith("~/")) return home + "/" + value.slice(2);
  return value.startsWith("/") ? value : home + "/" + value;
}
module.exports = { location, toWsl };
