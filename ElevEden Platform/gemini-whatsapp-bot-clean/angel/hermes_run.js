#!/usr/bin/env node
'use strict';
// Angel runner bridge for the "hermes" agent: hands one task prompt to Hermes (Eden's brain on the server) through
// its API and prints Hermes's answer. Hermes does the work itself in its working folder (the live Eden folder) with
// its own tools, following AGENTS.md; this script only delivers the task and reports the result or the failure.
const { askHermes, hermesConfig } = require('../modules/platform/hermesBrain');

const prompt = process.argv.slice(2).join(' ').trim();
if (!prompt) { console.error('Usage: node angel/hermes_run.js "<task prompt>"'); process.exit(2); }
if (!hermesConfig(process.env)) { console.error('Hermes is not configured: set HERMES_API_URL and HERMES_API_KEY (scripts/setup_hermes.sh does it).'); process.exit(1); }

const system = 'You are Eden (Hermes Agent) working as the "hermes" agent on the Angel task board for the Eden repository. '
  + 'Read AGENTS.md in your working folder first and follow it. Do the task, update the board with node angel/angel.js, '
  + 'and end with a short summary of what changed, which tests you ran and their real results.';

askHermes({ system, message: prompt, env: process.env })
  .then((text) => { console.log(text); process.exit(0); })
  .catch((e) => { console.error('Hermes run failed: ' + e.message); process.exit(1); });
