'use strict';
// Angel (the agent task board) moved to components/angel at the repository root.
// Find it from wherever this bot runs: ANGEL_HOME if set, else the nearest
// components/angel above this folder (works for the live checkout and for copies
// a test makes inside the bot folder).
const fs = require('fs');
const path = require('path');

let cached = null;

function angelHome() {
  if (process.env.ANGEL_HOME) return process.env.ANGEL_HOME;
  if (cached) return cached;
  let dir = __dirname;
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, 'components', 'angel');
    if (fs.existsSync(path.join(candidate, 'lib.js'))) return (cached = candidate);
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error('Angel not found: set ANGEL_HOME to the components/angel folder');
}

const requireAngel = (name) => require(path.join(angelHome(), name));

module.exports = { angelHome, requireAngel };
