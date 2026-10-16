# ElevEden navigation system

One rule: **every destination has exactly one home in the interface.** Global places live in Eden's top bar;
app places live in that app's own sidebar or tabs. Nothing is linked from two menus.

Based on well-tested interface principles: consistency and standards, recognition over recall,
a clear visual hierarchy with one primary action per screen, minimal chrome, and the user always knowing
where they are and how to go back (Nielsen's usability heuristics; platform guidelines from Apple, Google and Microsoft).

## 1. Levels

| Level | What it is | Where its navigation lives |
|---|---|---|
| 0. Eden shell | The frame around everything: top bar + Eden's core | Top bar only |
| 1. Apps | Wahgwan Bot, Chappa, Quantgent (and Angel / System pages for admins) | Toolkit menu (top bar) and the Home launcher |
| 2. Inside an app | Bots, chats, tools, trading views | The app's own sidebar, rail or tabs |
| 3. Inside a bot | Burmonte's Live, Chats, Customers, Knowledge, Learning, Settings | The bot console's grouped tabs |

Every page opens **inside Eden**. Loading an app address directly (or reloading it) goes to Home and reopens
that app in Eden's panel, so the shell, the core and the top bar are always there. (`?standalone=1` opts out
for debugging; browser test automation is left standalone so existing tests keep working.)

## 2. Eden top bar (the only global navigation)

`[ElevEden · BETA]  Home  Toolkit ▾  Skills ▾ ................ [gear → System]  name · role  [theme]  Sign out`

- **Logo / Home**: Home screen with Eden's prompt and the app launcher.
- **Toolkit ▾**: the apps. Wahgwan Bot, Chappa (Alpha), Quantgent (Alpha). Nothing else.
- **Skills ▾**: one-click jobs for Eden (make a new bot, which bots are live, what Eden can do). Never links to apps.
- **Gear**: one icon, straight to **System** (admins only). System is the single page for admin areas.
- **Theme**: one switch for the whole product; open apps follow it immediately.
- **Sign out**: only here (Quantgent keeps its own sign-out for the separate trading account).

Removed as duplicates: the old Workspaces/Voice widget, Home suggestion chips that repeated Skills/Toolkit,
"Go to" sections in app sidebars, "Full dashboard" / "Manage access" links in apps, per-app theme switches,
per-app "Replay intro", per-app sign-out, the tool header's Home button, and "New tab".

## 3. Eden's workspace and conversation

Apps use the whole available page width and the browser's vertical scroll. The small reactor in the top-right opens a central Eden conversation; Ctrl/Cmd K does the same. Output appears above the composer and grows with the page. Escape or Back to workspace returns to the same app, retaining form values, focus and scroll. Home remains the explicit global destination. There is no separate Focus mode and no permanent Eden side column.

The workspace header also has **Back** (labelled **Back to Home** for the initial app). It returns to the previous app destination, skipping Eden conversation open/close states; the browser's own Back/Forward retains the full history. Chappa's Conversation view keeps the same face centred above messages/results with the red binary backdrop. Its other tabs have a local **Back** button that restores the previous Chappa view and preserves drafts, cases and running jobs.

See EDEN_HUD_DESIGN.md for the scrolling, morph, accessibility and app-theme contract.

## 4. Apps

**Wahgwan Bot** (the WhatsApp product). One tab strip on all its pages:
`Bots · Handoffs · Customers · Phones` (Phones for admins). Primary action on Bots: **+ New bot**.
Each bot (Burmonte today, any new bot later) opens its **bot console**: the bot's own picture and name, a link
back to Wahgwan Bot, and the bot's sections in compact grouped tabs. Bot-level settings stay in the console.

**Chappa**: tool list sidebar (grouped, searchable) + command desk + output. Presets / History / Audit at the
sidebar foot. No global links.

**Quantgent**: compact navigation with Overview, Trade, Research, Journal, Guide, Connect, and the trading account's Sign out.
The top strip shows account status only.

**System** (admins): one page of tiles. Eden console, Settings, Tasks & budgets, System health, Users & access,
Angel, Catalog & downloads. Bot learning lives in each bot console, not here.

## 5. Rules for new screens
1. Global link? It goes in the top bar, nowhere else.
2. App link? It goes in that app's sidebar/tabs, nowhere else.
3. One primary (filled) button per screen; everything else is quiet.
4. Show where the user is (current tab highlighted, page title) and one way up a level.
5. Works at 390 px wide; touch targets at least 40 px; no horizontal scrolling.
6. No emoji; icons come from `public/eden/icons.js` (see `docs/ASSET_BRIEF.md`).
