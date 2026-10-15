#!/usr/bin/env node
"use strict";
// Run as the application service user on the server. Does not print tokens or passwords.
const { QuantAccounts } = require("../modules/quantgent/accounts");
require("dotenv").config({
  path: require("path").join(__dirname, "..", ".env"),
  quiet: true,
});
try {
  const a = process.argv.slice(2);
  if (
    a.length !== 4 ||
    a[0] !== "--email" ||
    a[2] !== "--live" ||
    !["on", "off"].includes(a[3])
  )
    throw new Error(
      "Usage: node scripts/quantgent-access.js --email trader@example.com --live on|off",
    );
  const accounts = new QuantAccounts();
  const u = accounts.approveLive(a[1].trim().toLowerCase(), a[3] === "on");
  console.log(
    "Live-account permission " +
      (u.liveApproved ? "enabled" : "disabled") +
      " for " +
      u.email +
      ". Restart the application after changing this file. This does not start trading.",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
