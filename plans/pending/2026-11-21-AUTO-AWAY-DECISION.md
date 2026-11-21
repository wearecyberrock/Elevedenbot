# Decision needed: Assimilis agents answering while you are away

Owner: Shakir. Written 2026-11-21 while the owner was on the road. **Nothing in this file is built or switched on.**

## Where things stand (v0.50.5)

* Auto mode runs in the open Assimilis page.
  * An agent replies when it is asked: by you, by another agent, or by a wired tool's result.
  * When every Assimilis page is closed, no Assimilis agent answers.
* **The hub's own AI keeps answering on the server.**
  * After every Auto reply the chat is handed back to the hub AI (the default, "Give the chat back to the hub AI after
    each Auto reply" in Auto limits).
  * So a customer is never left in a chat that an agent took over and then walked away from.
* The limits live on the Assimilis server and hold on every tab and device: Stop all Auto, a daily limit per inbox,
  business hours, new contacts, and a do-not-contact list.
  The Auto send log is on the server too (`webui/api/world_autosend.py`).

## What full "away" mode needs

For an Assimilis agent (an AI Brain with its wired tools) to answer new customer messages with every page closed, the
server-side runner (`webui/api/world_runner.py`, every minute) must read new messages from the Wha Gwan hub and send
replies. The hub (`controlplane/api.py`) only acts for a signed-in person, through their session cookie, and the
runner has none. AGENTS.md says device tokens are created only by the owner. So the runner needs a credential that
**you** create.

## Proposed design (for you to approve or change)

1. **A grant you create.**
   * In the inbox, "Keep answering when I'm away" asks the hub (signed in as you) for a grant.
   * The grant is limited to: read chats, take over or hand back, and reply, for the accounts you pick.
   * It expires (30 days) and can be revoked from the inbox or from Account.
   * The hub stores only a hash of the grant.
   * The Assimilis server keeps the grant in its state directory, never in git.
2. **The runner's turn.**
   * Every minute, for each inbox with the grant and Auto on, the runner looks for new customer messages in chats with
     Auto on.
   * It runs the wired AI Brain's turn on the server, with its wired tools, the same prompt the page builds, and the
     same 3-round limit.
   * It claims a slot from `world_autosend` (the same limits), sends, and hands back.
3. **What you would see.** Each away reply appears in "Sent in Auto mode" marked "while away". Stop all Auto stops it at
   once.

## Questions for you

1. Do you want away mode at all, or is the hub AI answering while you are away enough?
2. If yes: should the grant cover all your Wha Gwan accounts, or only the ones you pick each time?
3. How long should a grant last before you renew it (30 days proposed)?
