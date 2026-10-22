# agentshak-rebrand: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 15.5s, background #ffffff
Project skill: Recreation of the AgentShak rebrand TikTok built only from Carmic skills, now with masks, parenting and lightning. 120 bpm, 1 beat = 0.5s. Dark electric, Spider-Verse, polished not cartoony.

## Sound: mix {}, auto effect sounds off
  - environment: assets/music.m4a at 0s vol 1

## Camera: x=0 y=0 zoom=1 rot=0
  - 0s zoom=1
  - 7.5s zoom=1
  - 8s zoom=1.04 fx=shake | skill: the black band lands
  - 9.5s zoom=1.06 fx=punch | skill: the plates lock
  - 11.5s zoom=1.1
  - 12.2s zoom=1 | skill: pull back for the dock

## Layers, bottom to top
1. Old profile (yuhzimi) [id old] assets/old.png | DO NOT TOUCH
  base x=0 y=0 scale=1.2 rot=0 opacity=1
2. Bio cover [id cover] undefined | DO NOT TOUCH
  base x=-262 y=-467 scale=1 rot=0 opacity=1
  options color="#ffffff"
  skill: hides the original "updating..." line so the counter can replace it
  - 0.95s opacity=0
  - 1s opacity=1 [hold]
3. Updating counter [id counter] text "updating.... {n}%"
  base x=-288 y=-467 scale=1 rot=0 opacity=1
  options font="Segoe UI" count=[0,100,1,4] color="#161823"
  - 0.95s opacity=0
  - 1s opacity=1 [hold]
  - 4s opacity=1 fx=punch | skill: 100% lands on the downbeat
  - 4.5s opacity=0 [hold]
4. New bio line [id bio] text "I create & break: animation/hacking/AI editor/SWE" typing 38/s from 4.7s
  base x=-92 y=-474 scale=1 rot=0 opacity=1
  options font="Segoe UI" color="#161823"
5. Old picture [id old-pfp] assets/old.png
  base x=278 y=-640 scale=1.2 rot=0 opacity=1
  style fade=halftone
  options crop=[500,177,180,180]
  - 6.3s scale=1.2
  - 6.45s scale=1.32 [back] fx=glitch | skill: the old picture glitches
  - 6.5s 
  - 7.1s  | skill: smart fade: the old picture dissolves through halftone dots into the new one
  - 7.2s scale=1.2
6. New picture [id new-pfp] assets/final.png
  base x=278 y=-640 scale=1.2 rot=0 opacity=1
  style fade=halftone
  options link=[{"from":"old-pfp","prop":"scale","mode":"add"},{"from":"old-pfp","prop":"rot","mode":"add"}] crop=[500,177,180,180]
  skill: Linked to the old picture: it feels the same glitch punch while it fades in.
  - 6.5s 
  - 7.1s 
7. Mood [id mood] undefined | DO NOT TOUCH
  base x=0 y=0 scale=1 rot=0 opacity=1
  options color="#2a1060" color2="#070a1f"
  - 7s opacity=0
  - 7.5s opacity=0.94 | skill: the screen dims into the purple / deep-blue mood
  - 12.4s opacity=0.94
  - 13.2s opacity=0
8. New profile (agentshak) [id final] assets/final.png
  base x=0 y=0 scale=1.2 rot=0 opacity=1
  options mask="iris"
9. Iris (mask for the new profile) [id iris] undefined
  base x=278 y=-640 scale=1 rot=0 opacity=1
  options ellipse=[120,120]
  - 12.9s scale=0.01
  - 13.6s scale=20 [in] | skill: the new profile opens out of the docked picture
10. Logo group [id logo] undefined
  base x=0 y=-160 scale=1 rot=0 opacity=1
  style doubling=3
  skill: Everything in the logo moves, docks and fades as one.
  - 11.9s x=0 y=-160 scale=1
  - 13s x=278 y=-640 scale=0.31 move=smear | skill: docks into the profile picture
  - 13.2s opacity=1
  - 13.5s opacity=0
11. Black band [id band] assets/emblem_key.png
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="logo" clip=[-360,62,360,-163,360,65,-360,288]
  - 7.7s y=-1100 opacity=0
  - 8s y=0 opacity=1 [back] fx=punch | skill: the black band drops on beat 1
12. Cyan cap [id cap] assets/emblem_key.png
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="logo" clip=[-360,-360,360,-360,360,-163,-360,62]
  - 8.2s x=-800 y=-40 rot=-20 opacity=0
  - 8.5s x=0 y=-30 rot=0 opacity=1 [back] fx=doubling | skill: the cap slides in on beat 2
  - 9.5s y=0 [back]
13. Pink bottom [id bottom] assets/emblem_key.png
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="logo" clip=[-360,288,360,65,360,360,-360,360]
  - 8.7s x=800 y=40 rot=20 opacity=0
  - 9s x=0 y=30 rot=0 opacity=1 [back] fx=glitch | skill: the halftone bottom lands on beat 3
  - 9.5s y=0 [back] fx=flash | skill: the plates lock on beat 4
14. Lightning (cyan) [id bolts] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="logo" color="#18c7f2" ring=380
  - 9.45s opacity=0
  - 9.5s opacity=1 [hold]
  - 10.3s opacity=1
  - 10.6s opacity=0
15. Lightning (pink) [id bolts-pink] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="logo" color="#fe7ab3" ring=420
  - 9.45s opacity=0
  - 9.5s opacity=1 [hold]
  - 10.3s opacity=1
  - 10.6s opacity=0
16. AGENT [id agent] text "AGENT"
  base x=-180 y=490 scale=1 rot=0 opacity=1
  options parent="logo" color="#ffffff"
  - 9.9s scale=0 opacity=1
  - 10s scale=1 [back] fx=punch
  - 11.9s scale=1 opacity=1
  - 12.3s scale=0.6 opacity=0 move=glitch
17. SHAK [id shak] text "SHAK"
  base x=230 y=490 scale=1 rot=0 opacity=1
  options parent="logo" color="#ffffff"
  - 10.4s scale=0 opacity=1
  - 10.5s scale=1 [back] fx=punch
  - 11.9s scale=1 opacity=1
  - 12.3s scale=0.6 opacity=0 move=glitch
18. .exe [id exe] text ".exe" typing 8/s from 11s
  base x=330 y=630 scale=1 rot=0 opacity=1
  options parent="logo" font="Space Mono" decode=true color="#18c7f2"
  - 11.9s opacity=1
  - 12.3s opacity=0

## Music: cues only (notes for an AI or music model)
  - 0s calm | skill: dark E-minor pad and hum; UI ticks as the percentage counts
  - 4s hit | skill: 100% lands on the downbeat with a zap
  - 4.5s build | skill: typing ticks on 16ths, arp rises into the picture load
  - 7.5s breath | skill: half a beat of silence before the logo
  - 8s drop | skill: darksynth drop: distorted 16th bass, gated snare; band, cap, bottom land on beats 1-3, lock with lightning on 4
  - 12s build | skill: whoosh riser for the dock
  - 13s hit | skill: impact as it docks, bright resolve
  - 14s calm | skill: outro tail

## AI requests (0 open)
- [done] ai-1 at 9.5s on logo: Add lightning arcs around the logo when the plates lock (Spider-Verse style, electric cyan and pink). | note: Added cyan and pink lightning rings parented to the logo group, 9.5-10.6s.
