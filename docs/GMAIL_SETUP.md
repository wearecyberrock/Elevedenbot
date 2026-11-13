# Connect your Gmail to Assimilis

Your agent already has an email connection: it reads your inbox (IMAP) and replies
(SMTP). With Gmail this needs an **app password**, not a Google Cloud project.

## 1. Make an app password (on your phone or PC)

1. Open https://myaccount.google.com/security and turn on **2-Step Verification**
   if it is off. App passwords only exist with it on.
2. Open https://myaccount.google.com/apppasswords. Name it `Assimilis` and press **Create**.
3. Google shows a 16-letter password once. Keep it ready for step 2.
   * Never paste it into a chat, including with Claude.
   * It goes only into the server prompt in step 2.

## 2. Give it to the agent (on the server)

Log in to the server (SSH), then run the agent's setup wizard as the same user
the services run as:

```bash
sudo -i
```

```bash
HERMES_HOME=/root/.hermes hermes gateway setup
```

Choose **Email**, then enter:

| Prompt | What to type |
| --- | --- |
| Email address | your Gmail address |
| Email password | the 16-letter app password from step 1 |
| SMTP host | `smtp.gmail.com` (port 587) |
| IMAP host | `imap.gmail.com` |
| Allowed users | **only your own addresses**, comma-separated |
| Home address | your Gmail address (where reminders and reports are sent) |

Then restart the gateway so it picks the settings up:

```bash
systemctl restart hermes-gateway
```

## What works then

* **Email your agent** from an allowed address. It answers by email, with its tools and memory, like the chat.
* **The agent can send email for you** ("email Jane the quote"), and scheduled tasks can email you reports.
* The conversations also appear in **Past chats** in Assimilis World.

## Keep "Allowed users" to yourself

Whoever is allowed to email the agent can use its tools. Do not allow everyone
(`EMAIL_ALLOW_ALL_USERS`). The setup keeps checking that a sender really owns the
address (`require_authenticated_sender`); leave that on.

**Customer email** (many customers, replies you approve) belongs in the **Wha Gwan
inbox**, where every reply goes through take-over and delivery tracking. That needs
a bridge from this email connection into the inbox. It is planned, but is not built yet.
