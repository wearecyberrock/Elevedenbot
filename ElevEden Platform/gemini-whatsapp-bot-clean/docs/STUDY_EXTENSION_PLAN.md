# Study Helper — browser extension plan

*14 Oct 2026 · a separate product, not part of ElevEden*

A browser extension that makes a VLE (Moodle, Canvas, Blackboard, D2L…) faster to work in. Students worldwide use these platforms and hit the same friction. Small, focused build; earns in US dollars.

**Boundary (keeps it legitimate and sellable):** it only acts on content the logged-in student can already see. It speeds up their own access — it does **not** get around the VLE's security, access controls, or any exam/proctoring lockdown. No feature touches a test environment.

## Features

| # | Feature | What it does | AI? |
|---|---|---|---|
| 1 | **Download all** | One button collects every file and resource link on the current course page and saves them (zipped) | No |
| 2 | **Link panel** | A sidebar lists every link and resource on the page — open, copy, or bulk-download, so you don't hunt through the page | No |
| 3 | **Select-to-AI** | Highlight just the part you care about → instant answer in the sidebar. **Only the selection is sent**, not the whole page, so it's fast and costs almost nothing | Yes |
| 4 | **In-page sidebar + focus mode** | Everything happens in an overlay on the same tab (never switch tabs); optional distraction-free reading mode | No |

**Why it beats pasting into ChatGPT:** Select-to-AI sends only the highlighted area. Sending the whole course page is slow and expensive; a precise selection is instant and cheap. Same "tools before AI" idea as ElevEden.

## Money
- Small **monthly subscription in USD** (students pay for time saved during a semester).
- Free tier: Download-all + Link panel (no AI). Paid: Select-to-AI and focus mode.
- Distribute through the Chrome Web Store (one build also works on Edge; Firefox is a small port).

## Build order
1. **Download-all + Link panel** — pure time-saver, no AI, ships fastest, proves the idea.
2. **In-page sidebar + focus mode.**
3. **Select-to-AI** — the paid hook.
4. Package for the Chrome Web Store; pick the first VLE to target based on the user's own school.

## To confirm
- **Which VLE does the user's school use?** (Moodle / Canvas / Blackboard / D2L) — decides what to build first.
- Chrome Web Store developer account (one-time US$5 fee).
- Each VLE renders pages differently, so the page-reading part is written per platform; start with one.
