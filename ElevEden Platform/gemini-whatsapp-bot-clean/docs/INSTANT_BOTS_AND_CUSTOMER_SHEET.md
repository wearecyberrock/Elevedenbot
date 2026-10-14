# Instant bots, human voice, customer spreadsheet, Eden start-up

## Launch a new WhatsApp bot in about a minute
Business instances -> **Launch new bot**. Enter the company name (required), optional logo, type of business, voice,
what you sell with prices, hours/location. The system writes a safe playbook from that, reuses the server's AI keys
(only the *names* of the environment variables are stored, never the keys) and creates the bot.
Tick "start the phone now" and scan the QR with the company's WhatsApp. When the phone connects, the
**company name and logo are applied to the WhatsApp profile automatically** (Company branding panel shows the result and
has an "Apply" button). WhatsApp Business accounts do not allow a linked session to rename the account; the photo still applies.
Admin only. API: `POST /api/instances/quick`, `PUT /api/instances/:id/logo`, `POST /api/instances/:id/brand/apply`.

## Memory and "sounds like a robot"
* Anything a human types from the phone is now part of the conversation the bot reads. If the bot was offline or an event was
  missed, the last 40 phone messages are re-read before every reply and unmatched business-side messages are labelled **human staff**.
* The bot's own replies are saved with their WhatsApp ID so they are never duplicated or mistaken for staff.
* Every prompt now includes "ALREADY SENT" (last 6 bot + staff messages) and a texting-style guide. If a draft is a near-copy of something
  already sent (by the bot **or staff**) it is regenerated once, then replaced with a short nudge. Stock phrases ("Certainly!", "Is there anything else...")
  and markdown are stripped. Customers who ask "send it again" still get it. Temperature raised from 0.2 to 0.65 for natural variety.
Code: `modules/whatsapp/humanVoice.js`, `historyContext.js`, `providerPool.js`, `primaryBot.js`.

## Customer spreadsheet
Every customer who messages a business bot is a row: phone, name, status (bot / staff / needs staff), stage, current need, message counts,
last customer message and last reply. Passwords/keys are stripped; spreadsheet formulas are neutralised.
* In the software: **Customer spreadsheet** panel + **Download CSV**. A copy is also kept at `data/instances/<id>/customers.csv`.
* Google Sheets (or Zapier/Make/n8n): paste the Apps Script from the panel into your sheet (Extensions -> Apps Script), deploy as web app, paste the
  address and a secret in the panel. Each new/changed customer is sent once things settle, with retries. Only https addresses to public hosts are accepted.
Tell customers their chats are logged (add it to your greeting/privacy notice); the owner controls where the data goes.

## Eden start-up
`public/eden/boot.js`: real checks (server, session, bots, AI providers, voice) -> greeting -> opens by itself. No skip/initialize buttons.
Plays once per browser session (login page, then the dashboard). A small **Eden dock** gives each tool a spoken/text intro and has a mute button.
Rename the assistant by editing `ASSISTANT.name` in `boot.js` ("Eden" is the garden Adam was told to tend and keep).

## Deploy to the cloud (VPS)
On your PC (git bash) in the repo root: `git add -A && git commit -m "Instant bots, human voice, customer sheet, Eden boot" && git push origin main`
On the VPS: `cd /opt/Elevedenbot && git pull && cd "ElevEden Platform/gemini-whatsapp-bot-clean" && npm ci && sudo systemctl restart eleveden`
or run `bash scripts/deploy_cloud.sh` on the VPS. Then open https://elevedenbot.tech (or the SSH tunnel) and check the Eden start-up.
