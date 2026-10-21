# Techniques map

Where each effect lives in `example/film.js` and `example/song.js`, and the settings that worked. Everything is a pure function of `t`. Randomness comes from `U.hash(...)` seeded by `Math.floor(t * 15)`, which re-rolls on twos.

## Picture (`example/film.js`)

| Effect | Function | Notes |
| --- | --- | --- |
| Real profile as the stage | `init` (base split), `drawBase`, `slide` | The screenshot is scaled by `K = 1080/717`. Animated parts are painted white. The base is cut into `top` / `low` / `nav` so the page can slide one line (30 px × K) when the bio grows. |
| Name / handle decode | `scramble`, `nameText`, `handleText` | Random glyphs lock in left to right; the colour plates jitter while decoding. |
| Bio counter + typing | `bioState`, `drawBio` | The percent flickers red/cyan on every jump. The newest typed character snaps in from red/cyan plates. A TikTok-red caret. |
| Camera over the profile | `profileCam`, `kf` | Keyframes: 1.0 → 1.07 on the bio → 1.06 on the picture → 1.12 into the drop. Never so far that the name is cropped. |
| Old picture tears apart | `drawPfp` (glitch branch) | 9 slices offset on twos, plus a red/cyan wash, then a dark fill. |
| Electric loading ring | `drawPfp` (loading), `jaggedRing`, `bolt` | Conic gradient cyan → violet → pink, a jagged ring on top, and a spark arcing from the head of the ring. |
| Out of focus = colour doubling | `doubled` | The profile is rendered to a buffer, split into a red plate and a cyan plate (`multiply` with #FF0000 / #00FFFF), and added back with `lighter`, offset ±d. This is used instead of blur. |
| Dark vibrant world | `mood` | Base #0B0420 → #02030A. Additive light washes: magenta (top-left), electric blue (bottom-right), orange, violet behind the logo. Ben-Day dot fields (`A.dotsM`, `A.dotsC`). A 72-ray burst. Five hex portal rings, orange → pink, doubled red/cyan. Floating shards whose doubling grows with depth. Doubled specks. Vignette 0.8. |
| Logo pieces | `init` (gap split), `drawPiece`, `dotMask`, `masked` | Each piece flies 400 px over `PRE = 0.34 s` (in-cubic, on twos). It is revealed through halftone dots that grow from the leading edge, has red/cyan plates (10 + 30·far px → decaying), glow-silhouette light trails, and a lightning bolt pulling it in. It settles with a small wobble. |
| Lock | `logo` | The white disc blooms (out-expo), the whole emblem jolts out of register and back, a light sweep runs across it (`source-in` gradient), plus a shockwave and 36 sparks. |
| Lightning | `boltPts`, `bolt`, `jaggedRing`, `arcs` | Midpoint displacement (depth 6, roughness 0.24), with one branch. Three strokes: an 11 px glow, a 4.5 px colour line, a 1.7 px white core, all `lighter`. Arcs crawl off the logo (2 → 8 after a hit), and an electric ring hugs the disc after the lock. |
| Wordmark | `wordmark` | Bangers, skewed 6°, white on red/cyan plates. The words judder as they stamp, with lightning across each word. `.exe` sits in a glass tag with a cyan glow and a pink cursor, then a glint sweeps across. |
| Flares | `flare` | An anamorphic streak through the logo's centre, a magenta wide band and a core glow. Lens ghosts when the strength is over 1. |
| Glitch frames | `GLITCH`, `glitchAt`, `svGlitch`, `splitRGB` | A red/cyan channel split (6 + 18·amp px), displaced slices, lifted blocks (some inverted), pixel-sort streaks and scanlines. A full colour inversion on the drop frame. Micro-glitches on the off-beats, every 4th percent jump, and while typing. A constant 3 px RGB fringe while in the world. |
| Dock | `draw` (dock branch) | The world shrinks into the picture position, the profile returns by un-doubling, the logo leaves a red/cyan ghost and an electric trail, and the wordmark flies into the name slot. On landing: ring pulses, arcs, the plus button, and the bubble. |

## Sound (`example/song.js`)

| Voice | Function | Notes |
| --- | --- | --- |
| Electric zap | `zap(len, f0, f1, seed)` | A saw diving through a resonant band-pass, chopped by a 70 Hz square tremolo, `tanh` saturated. Start it 30 ms after a hit. |
| Arcing crackle | `crackle(len, density, seed)` | Sparse 1–5 ms noise bursts, high-passed at 1.8 kHz. Use it under the lightning after hits and as a low bed while the logo is alive. |
| Transformer hum | `hum(len, seed)` | Saws at 55 + 110 Hz, low-passed at 700 Hz, with a slow flicker. Use it as the dark bed. |
| Distorted bass | `dbass(midi, dur)` | Two detuned saws plus a sine sub, a filter envelope and a 14 ms attack (so it never out-transients a hit). Play 16ths, skipping the 16ths around each hit. |
| Arp | the `ARP` loop | E-minor 16ths on a supersaw. The cutoff is 500 + 4200 × the on-screen percentage, so the sound "loads" with the counter. |
| Whoosh | `whoosh(t0, len, pan)` | Two band-passed pink-noise sweeps (up and down) with `sin²` / `sin³` shapes, ending 40 ms before the hit. |
| Impact | `impact(t, size)` | A punchy kick, a low noise drop (1500 → 110 Hz), a 0.4 s sub boom and a reverb send. |
| Gated snare | `gated` | A snare plus a flat noise tail cut hard at 85%: the 80s gated-reverb sound. |
| Reverse swell | `revSwell(end, gain)` | A reversed crash ending 20 ms before the moment. Use it only into non-sync moments or the breath. |

Mix: sidechain the bass, arp, drone and lead to the kicks. Gate the breath (`ev.breath` → `drop - PRE`) and add a 16th of silence before the first stamp. Master to -14 LUFS.
