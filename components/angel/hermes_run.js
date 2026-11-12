#!/usr/bin/env node
'use strict';
// Angel runner bridge for the "hermes" agent: hands one task prompt to Hermes (Eden's brain on the server) through
// its API and prints Hermes's answer. Hermes does the work itself in its working folder (the live Eden folder) with
// its own tools, following AGENTS.md; this script only delivers the task and reports the result or the failure.
const { askHermes, hermesConfig } = require(require('path').join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'modules', 'platform', 'hermesBrain'));

const prompt = process.argv.slice(2).join(' ').trim();
if (!prompt) { console.error('Usage: node angel/hermes_run.js "<task prompt>"'); process.exit(2); }
if (!hermesConfig(process.env)) { console.error('Hermes is not configured: set HERMES_API_URL and HERMES_API_KEY (scripts/setup_hermes.sh does it).'); process.exit(1); }

const system = 'You are Eden (Hermes Agent) working as the "hermes" agent on the Angel task board for the Eden repository. '
  + 'Read AGENTS.md in your working folder first and follow it strictly. '
  + 'IMPORTANT PROPOSAL RULE: Before changing any server code, you MUST first submit a proposal describing what you plan to do so the owner can read it in Git and in the Agent Evolution / Angel Proposals dashboard and say Yes: '
  + 'run `node angel/angel.js propose hermes "<title>" --files <comma-separated-paths> --plan "<exact changes and why>" --tests "<test command>" --git`. '
  + 'Do NOT modify server code or restart eleveden until the owner has approved (said Yes to) your proposal. '
  + 'When executing an owner-approved proposal, modify only the approved files, run the required tests, commit/push if green, and report the real results.';

askHermes({ system, message: prompt, env: process.env })
  .then((text) => { console.log(text); process.exit(0); })
  .catch((e) => { console.error('Hermes run failed: ' + e.message); process.exit(1); });
