---
name: glitch-reveal-video
description: >-
  Use when making a short vertical intro, logo reveal or profile-rebrand video for TikTok, Reels or Shorts in a dark, electric, Spider-Verse-style glitch look: a bio counting to 100%, a logo forming with halftone reveals, lightning, RGB-split glitch frames and colour doubling, on a synced darksynth or SaaS sound track. Built with the animation-studio engine; every hit verified.
owner: claude
last_verified: 2026-10-21
---

# Glitch reveal video (dark, electric, Spider-Verse style)

A 15–20 s vertical video where a real profile updates itself (bio counts to 100%, new bio types, picture loads), drops into a dark neon comic world where the logo builds itself with glitches and lightning, then docks back into the profile picture. Picture and sound read one timeline, so every hit lands on the beat.

First built for the @agentshak.exe rebrand. The full working project is in `references/example/` (`score.js`, `song.js`, `film.js`). Start from it.

## When to use
- "Make a transition / intro / reveal for my new logo / name / profile."
- A rebrand announcement, a channel intro, a product or client logo reveal.
- Someone wants "Spider-Verse", "glitch", "dark", "electric" or "premium intro" vibes.

## What you need
- **Before and after** screenshots of the profile (same phone, same scale). They set the layout and the end frame.
- The **logo exactly as it is** (PNG). Don't redesign it: only swap the text if asked.
- The new name, handle and bio text, and the brand colours.
- The `animation-studio` skill (Claude Code plugin) for the engine, plus Node 22+, ffmpeg and Chrome.

## Steps
1. **Scaffold.** `node <animation-studio>/scripts/new-project.js <dir> --format 9:16`, then copy `references/example/*.js` over the starter. On Windows set `CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"` for every render command.
2. **Assets.** Put the screenshots, the logo and OFL fonts (Bangers, Space Mono) in `assets/`, and load the fonts in `init()` with `Studio.loadFont`.
3. **Measure the layout.** Crop each screenshot with a grid: `ffmpeg -i shot.png -vf "crop=717:240:0:370,drawgrid=w=50:h=10:c=red@0.35" crop.png`. Read the baselines, then scale by `K = 1080 / screenshotWidth`. Paint out the parts you animate (name, handle, bio, picture) and cut the base into top / lower / nav parts so the page can slide when the bio gains a line.
4. **Timeline (`score.js`).** Use 120 BPM (a bar is 2 s). Every hit is an event with `sync: 'av'`. The beat map that worked:
   | time | event |
   | --- | --- |
   | 0–1 s | old profile, "updating...." dots |
   | 1–4 s | the bio counts 0→99% on 16ths, stalls, then **100%** on the downbeat |
   | 4.5–6.4 s | erase line 1, type the new bio; the extra line slides the page down |
   | 6.5–7.5 s | the old picture tears apart, an electric ring loads to 100% |
   | 7.25–8 s | the profile falls out of focus (colour doubling) into the dark world, then half a beat of silence |
   | 8 / 8.5 / 9 s | logo pieces land: band, cap, bottom (each flies in for 0.34 s first) |
   | 9.5 s | lock: white disc blooms, light sweep, sparks, flare |
   | 10 / 10.5 / 11 s | AGENT, SHAK, `.exe` typed in a glass tag |
   | 12–13 s | dock: the world shrinks into the picture, the wordmark flies into the name and the name decodes |
   | 13.5 s → end | bubble pops, hold the final profile |
5. **Sound (`song.js`).** Pick one of two recipes:
   - **Dark electric (darksynth):** a 55 Hz transformer hum, an arp whose filter opens with the percentage, a distorted 16th bass from 100%, four-on-the-floor kick with gated snares, supersaw stabs, and zaps and crackle wherever lightning appears.
   - **SaaS:** UI ticks, key clicks, whooshes and deep impacts over a slow, dark beat, with no melody.

   Either way: every piece gets a whoosh, then an impact (kick, sub and low noise). All of it is original synthesis.
6. **Picture (`film.js`).** The layers and effects are mapped in `references/techniques.md`: halftone-dot reveal, red/cyan plates, light trails, lightning bolts, hex portal, Ben-Day fields, flares, the glitch post-process and colour-doubling depth of field.
7. **Review.** Render a section with `node engine/render.js clip <from> <to>`, then tile frames: `ffmpeg -i out/clip_*.mp4 -vf "select='eq(n\,10)+eq(n\,40)',scale=300:-1,tile=8x1" -frames:v 1 sheet.png`. Put the last frame next to the real "after" screenshot and fix any drift.
8. **Render and deliver.** Render the whole film with `clip 0 <duration>` (not `video`, see Gotchas). Then **re-encode to standard colour**: `ffmpeg -i in.mp4 -vf "scale=in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -crf 17 -color_range tv -colorspace bt709 -c:a copy -movflags +faststart out.mp4`. Run `node engine/render.js verify <name>` and keep older takes as `_v1`, `_v2` and so on.
9. **Music-only changes don't need a re-render.** Edit `song.js`, run `node song.js`, then remux: `ffmpeg -i video.mp4 -i out/music.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -shortest new.mp4`, and verify again.

## Style rules (what the client approved and rejected)
- **Approved:**
  - a dark base with **vibrant** neon (magenta, electric blue, orange)
  - glitch frames on every hit
  - lightning
  - halftone-dot reveals
  - anamorphic flares
  - red/cyan colour doubling for depth (**never blur**)
  - motion on twos
  - the profile UI kept realistic
- **Rejected as "too cartoon":**
  - terminal pop-up windows
  - flat cyan comic backgrounds with ink blobs and speed lines
  - boings, chip blips, brass stabs, a choir
  - a redesigned logo
- The bio change happens **in the bio line itself** ("updating.... 37%"), not in a pop-up.

## Verify
- `verify` shows ✓ for every `sync: 'av'` marker: sound within ±20 ms, picture within ±1 frame. A `?` means two onsets nearly tie (see Gotchas).
- The last frame matches the real "after" screenshot: name, handle, bio lines, page offset, bubble text.
- The delivered file is `yuv420p` (check with `ffprobe ... -show_entries stream=pix_fmt`) and opens in the Windows player.

## Gotchas
- **Windows render stall:** `render.js video` and `stills` hang when a PNG frame is over about 3–4 MB (the CDP transfer stalls). Film grain, dot fields and gradients cause it. Use `clip` (JPEG frames) for previews and the final render.
- **`clip` writes full-range `yuvj420p`.** Windows players then fail with "The specified procedure could not be found", and TikTok can shift the colours. Always re-encode to `yuv420p` (step 8).
- **A killed render leaves `out/.render.lock` and `out/.segments-*`.** Delete them, and stop only the headless Chrome processes with `--remote-debugging-port=0`.
- **Near-tie onsets in `verify`:**
  - Long sub booms, 808s and groove-kick tails across a hit cause false onsets. Keep `subBoom` at 0.45 s or less, cut subs before the next hit, and skip groove kicks within 0.3 s before a hit.
  - Start zaps and crackle at least 30 ms after the hit.
  - End whooshes 40 ms early with a `sin²` shape.
  - A 16th of silence (`MIX.gate`) before a big stamp makes it unmistakable.
- **The picture hit must be a full-frame change on the hit frame** (a flash or glitch frame). A word that scales down two frames later reads as late.
- **Splitting the logo:** flood-fill the white from the edges, find the two transparent gaps in each column, fit a line to each, then assign pixels to cap / band / bottom.
- **Keep the logo's flying pieces and the wordmark inside the safe area.** TikTok covers the bottom ~22% and the right edge.

## Never
- Use the real Spider-Verse soundtrack, characters, logos or footage. Imitate the style only.
- Redesign a client's logo or name without being asked.
- Animate someone else's profile or screenshots without their permission.
- Report sync as verified when `verify` shows ✗ or `?`.
