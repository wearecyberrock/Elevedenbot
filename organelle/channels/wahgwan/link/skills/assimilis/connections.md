# Wha Gwan connections

Wha Gwan is the communication centre. Outbound email for Assimilis goes through its one send route.

- AGENTMAIL_API_KEY and AGENTMAIL_INBOX_ID: when both are saved, email is sent from that AgentMail inbox
  (POST /inboxes/{inbox_id}/messages/send). Without them, email uses the creator's Google Bridge (gmail.send).
- COMPOSIO_API_KEY: saved encrypted and shown as Connected in Connections. Composio tool calls are not wired yet.
- CLAWLINK_API_KEY: saved encrypted from the Connections cards. The approval pairing flow is not built yet.
- GOOGLE_BRIDGE_URL and GOOGLE_BRIDGE_TOKEN: the creator's own Apps Script, set up under Connect in the dashboard.

Keys are saved encrypted and never shown again.
