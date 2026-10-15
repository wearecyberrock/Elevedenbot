# ElevEden asset brief (icons, images, sound)

For the agent or designer making the final assets. Everything in the product should look and sound like one
human team made it. The current icons in `public/eden/icons.js` and the marks in `public/eden/wa-*.svg` are
placeholders drawn to this brief; replace them file for file and keep the names.

## Ground rules
- **Original work only.** No stock packs, no traced brand logos, no generated images with odd hands, warped text or watermarks.
- **No emoji anywhere** in the interface. Icons are drawn, not typed.
- **Not WhatsApp's marks.** Wahgwan Bot may feel at home next to WhatsApp (green, chat bubbles) but must not copy its logo, phone glyph or wallpaper.
- **Restraint.** Flat shapes, one accent per product, no gradients on text, no glow, no "neon AI" look.
- Deliver SVG for icons and marks (24 px grid, 1.8 px stroke, round caps and joins, `currentColor`), PNG/WebP at 1x and 2x for images, and OGG + MP3 for sounds.
- Put files in `public/eden/assets/` using the names below. Keep SVGs under 4 KB and sounds under 60 KB.

## Product colours
| Product | Accent | Surface (dark) | Notes |
|---|---|---|---|
| Eden (platform) | `#33c3f0` cyan | `#090c12` graphite | Jarvis core keeps its cyan/violet glow; everything else stays quiet |
| Wahgwan Bot | `#00a884` green | `#0b141a` | WhatsApp-like light theme `#efeae2` |
| Chappa | `#e5484d` red | `#0c0d10` | red only for actions and danger |
| Quantgent | `#e9b958` gold | `#0d1117` | |
| Angel | `#559bff` blue | | internal tool |

## Marks (logos)
| File | What it is |
|---|---|
| `mark-eden.svg` | Eden: a ring with a small gap and a dot (the core, simplified). Works at 16 px. |
| `mark-wahgwan.svg` | Wahgwan Bot: rounded-square chat bubble (tail bottom-right) holding a friendly bot face answering an old-school phone handset. Current placeholder: `wa-logo.svg`. Must read at 24 px. |
| `mark-chappa.svg` | Chappa: a shield whose inner line is a terminal prompt `>`. |
| `mark-quantgent.svg` | Quantgent: a "Q" whose tail is a rising chart line. |
| `mark-angel.svg` | Angel: two linked nodes under a small halo arc. |
| `favicon.svg` + `favicon-32.png` | Eden mark on graphite. |

## Interface icons (24 px line set)
Same weight and corner style as the marks. Names match `icons.js` so the swap is one file.

`home` `gear` (settings) `sun` `moon` (theme) `lock` `download` `chat` `shield` `chart` `users` `pulse` (health)
`list` (tasks) `spark` (learning) `link` (agents) `console` `help` `refresh` `mic` `grid` (apps)

Also needed: `send`, `close`, `chevron-down`, `search`, `filter`, `copy`, `external` (opens in new tab), `play`, `stop`,
`pause`, `queue`, `history`, `folder`, `file`, `terminal`, `map-pin` (God's Eye), `globe`, `ip` (network node),
`email`, `person`, `domain`, `warning`, `check`, `phone`, `qr`, `staff` (headset), `ticket` (handoff), `invoice`, `wallet`.

## Images
| File | Size | Description |
|---|---|---|
| `doodles-wahgwan.svg` | 260 px tile | Faint hand-drawn chat wallpaper: bubbles, old phone, heart, star, small bot, clock, music note, coffee, cloud, double ticks, camera, map pin, bag, smile, paper plane. Uneven spacing, slight tilts. Placeholder: `wa-doodles.svg`. |
| `empty-bots.webp` | 480×320 | Wahgwan, no bots yet: a quiet counter with a sleeping phone and a "new bot" card. |
| `empty-chats.webp` | 480×320 | No conversations: an empty chat list with a calm bot waving. |
| `empty-osint.webp` | 480×320 | Chappa, no scan yet: a desk lamp over a blank case file. |
| `empty-trades.webp` | 480×320 | Quantgent, no trades: a flat chart line and a coffee cup. |
| `onboard-1..3.webp` | 960×600 | Three steps for new clients: connect your number, teach your bot, watch it answer. Real-feeling Jamaican small-business settings (shop counter, salon, auto parts). |
| `og-eleveden.png` | 1200×630 | Social share card: Eden core on graphite, wordmark, one line of copy. |

People in images: Caribbean, everyday, real clothing and places; no glossy stock smiles.

## Sound (all optional, off until the user turns sound on)
| File | Length | Feel |
|---|---|---|
| `boot.ogg` | 1.6 s | Soft rising two-note chime with a light air texture. Not sci-fi. |
| `send.ogg` | 0.15 s | Short soft tick when a message or command is sent. |
| `reply.ogg` | 0.3 s | Gentle two-tone when Eden answers. |
| `notify.ogg` | 0.5 s | A customer needs a human (handoff). Noticeable, not alarming. |
| `success.ogg` | 0.4 s | Job finished. |
| `error.ogg` | 0.4 s | Low, short, not harsh. |
| `scan-tick.ogg` | 0.08 s | Chappa scan progress tick (plays at most twice a second). |

Mix all sounds to about −18 LUFS, mono, 48 kHz, no clipping, with a short fade in and out.

## Hand-off checklist
1. Files in `public/eden/assets/` with these names.
2. Replace the paths in `public/eden/icons.js` with the new icon SVG paths (keep the 24 px viewBox).
3. Point `wa-theme.js` at `mark-wahgwan.svg` and `wa-theme.css` at `doodles-wahgwan.svg`.
4. Check every page in dark and light mode and at 390 px wide.
