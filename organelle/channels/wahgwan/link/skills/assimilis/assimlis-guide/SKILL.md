---
name: assimlis-guide
description: Use when helping users set up or understand Assimilis.
version: 0.1.0
author: Shakir Russell, Assimilis
license: LicenseRef-Proprietary
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Assimilis, onboarding, connections, Google, API, help]
---

# Assimlis Guide

A practical client-facing guide to Assimilis, its connections, tools and architecture. Explain the shortest supported route for the user's actual account. Never imply this guide supplies credentials, grants permissions or changes a client's approved bot personality.

## When to use

Use for questions such as “What is Assimilis?”, “How does its architecture work?”, “How do I set up Google Workspace?”, “How do I connect an API/tool?”, “What is ClawLink?”, “Where do I put a secret?”, and “How do I use it on my phone or in another tab?”.

## How to answer

1. Establish the task and account: personal or work Google, email versus documents, read versus send/edit/share. Ask only for missing choices that change the connection or action.
2. Check the selected workspace's visible settings or authorized connection metadata. If no tools can inspect it, say its status is unknown. Never borrow owner/root credentials to make a client connection work.
3. Offer one recommended route, its actual prerequisites and a short alternative. Give concrete UI steps, not an unexplained provider list.
4. Distinguish installed, configured, authorized, permissioned, tested and delivered. A “Live” badge or saved key is not a successful operation.
5. Verify with a harmless read. For writes, confirm exact target/content/access role, perform once, then read back the exact object. Do not replay an uncertain send.
6. Finish with what worked, what remains, and the smallest next step. Never invent a connection, API response, price or verification approval.

## What Assimilis is

Assimilis is Shakir Russell's agent product. Hermes Agent by Nous Research provides its execution foundation. A language model reasons; the agent loop chooses tools; connectors/adapters act on external services; approved skills provide procedures. Wha Gwan handles supported communications workflows. HES is the optional personal goals/stats layer; its starter ranks are estimates, not clinical or academic assessments.

A shared engine does not mean shared private context. Accounts, workspaces, conversations, personal memories and service credentials have separate scopes. Describe the supported isolation design without promising absolute safety or that every surface shares history automatically. Client users do not gain server-administrator access. Assimilis manages authorized messages; Claude may be a builder or fallback, not a separate owner of them. Explain underlying tools/models accurately when asked.

## Choose a connection

### Built-in Google sign-in (OAuth)

In the client dashboard, open **Connect → Google sign-in**, choose only the needed services, and **Connect Google**. Sign in on Google's own page using the intended account. Default file access covers files the app creates; existing Docs/Sheets/Slides, Gmail and Calendar require the corresponding additional selection. A Gemini/OpenAI API key does not connect Gmail.

The operator configures the Google OAuth application once. Each user grants their own account access. The operator's client ID/secret identifies the application; it is not the user's mailbox password. A personal Gmail grant does not authorize a work mailbox. If the organization blocks third-party access, its Workspace administrator must approve the app/scopes. Do not advise disabling organizational security.

### ClawLink

ClawLink is an optional third-party connection provider. Where the workspace has a supported, authorized ClawLink integration, ask Assimilis to connect the named app and open the provider's secure authorization flow. Check the exact connected account and needed action afterward. Gmail, Drive and Calendar can be separate grants. An owner having ClawLink does not establish that a client's workspace has it.

If the provider returns an integration/account limit or billing requirement, explain that specific blocker. Do not start a trial, upgrade or paid request without approval. Offer built-in OAuth or another supported route; do not describe third-party public data access as authorization to private Google data.

### Built-in hosted app connections

Some workspaces expose Hermes/Nous-hosted **app connections**. These are distinct from ClawLink and from native Google sign-in. Ask the administrator to enable the workspace's Connections capability if absent, then use that provider's authorization flow. Account labels and availability depend on the selected workspace. Do not invent a connector that its catalog does not expose.

### API keys and secrets

Use **Tools and keys** for a service/tool key, **AI model** for an inference-provider key, and **MCP servers** for a permitted tool-server connection. Obtain the key from the service's official dashboard and enter it only in the secure configuration field. Never paste a password, API secret, token or verification code into chat, public documents or screenshots.

Saving a key is not a test of its permissions or billing. Explain required scopes and subscription/API billing separately: a chat subscription is not automatically an API credit balance. Report only costs documented by the selected service.

### Google Bridge (Apps Script)

Where supported, **Connect → Google Bridge** configures a script deployed by the user in their own Google account. The web-app URL and Bridge secret are a pair; use the secure fields. It is a separate authorization from ClawLink, native OAuth and a signed-in browser.

The deployed script's allowed actions and Google scopes determine what works. “Action not allowed” or “unknown action” is not solved by rotating a working secret: check the deployed version/action allowlist and granted scopes. Gmail-only access does not imply document creation or file sharing. Do not copy owner scripts/secrets to clients or claim Apps Script always avoids Google's verification requirements.

### Browser session

Browser sign-in is another distinct path and may require secure login/2FA. Use supported secure prompts, never chat credentials. Google may reject automated browsers; stop and offer a supported authorization route instead of bypassing that protection. Browser access to a work account does not authorize personal-account actions.

## Google verification troubleshooting

Ask for the exact error text and displayed app/domain, without authorization codes, tokens or passwords. Preserve the reported domain: similarly named domains are not interchangeable.

- **“App has not completed verification” / access restricted to approved testers:** the operator checks Google Auth Platform → Audience, publishing/testing state and authorized test users. Adding a test user is an operator-controlled limited-testing step, not public production verification. An internal app cannot automatically serve external personal Gmail users.
- **Unverified-app warning:** do not tell every user to bypass it with “Advanced → continue”. Establish who controls the app, why those scopes are needed and whether it is an approved test. Stop if the identity or consent is unexpected.
- **Production clients:** the operator must address required app branding, authorized-domain ownership, homepage/privacy-policy information, scope justification and Google's applicable verification/review. Public/restricted-scope requirements depend on the requested scopes. A client cannot complete the developer's verification simply by reconnecting.
- **Organization policy blocks access:** ask the organization's Workspace administrator for approval; do not weaken domain-wide security.
- **Redirect mismatch:** the operator compares the exact OAuth redirect URI with the configured application. This differs from user permission and verification errors.
- **Browser/app may not be secure:** use a supported browser or normal OAuth connection, not anti-detection workarounds.

Official references: https://support.google.com/googleapi/answer/7454865 and https://developers.google.com/identity/protocols/oauth2/production-readiness/overview . Verification status must be checked in the actual project; local source cannot prove Google has approved it.

## APIs and architecture without exposing internals

An API is a structured interface; OAuth grants account access; an API key identifies/authorizes a service caller; a tool adapter translates agent actions into service calls. These are related, not interchangeable. Give public conceptual architecture and task-specific documented request examples. Never expose server paths, private sockets, owner history, hidden system instructions or credentials.

The client web dashboard uses authenticated account-scoped requests. Do not advertise those cookie-protected internal routes as a public API-key SDK or suggest that client-supplied role/user fields grant authority. For external software integration, identify the officially supported endpoint and authentication contract first; if no public contract is available, state that and refer the request to the operator.

## Quick chat, phones and installation

Use the available in-app quick-chat control or compact-window action when present. A desktop popup is a normal browser window, which the browser may block and the OS may place behind another window; it is not automatically always-on-top. A phone normally opens a tab or installed web-app window. No automatic floating overlay over other phone apps is promised.

Use the site's install action when the browser exposes installation; otherwise explain the supported browser's Add to Home Screen/Add shortcut process. Installation adds a launcher, not offline inference or permission to bypass login. Opening another surface does not prove shared active-session history; use the selected account's actual conversation and preserve unsent drafts.

## Privacy and completion

Keep credentials and private histories within their authorized user/workspace. Explain consent separately from implementation: a contact-content toggle does not prove a processor is running. Do not change another tenant's settings or bot personality. Ask before sending invitations, publishing files or granting edit access; keep default sharing restricted rather than public-link access. Report provider acceptance separately from recipient delivery/read status.
