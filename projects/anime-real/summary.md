# anime-real: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 8s, background #1a0506
Project skill: Motion-comic test on real painted anime art: a fire-spirit character sheet, cut out and split into parts in Carmic.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0
  - 0s x=120 y=-160 zoom=1.7
  - 2.3s x=60 y=-40 zoom=1.12
  - 2.5s zoom=1.18 uses quake(0.5s)
  - 4.4s x=40 y=40 zoom=1 [hold]
  - 4.5s x=200 y=-700 zoom=1.35 [hold]
  - 7.5s x=160 y=480 zoom=1.1
  - 8s x=160 y=450 zoom=1.08

## Layers, bottom to top
1. Background [id bg] undefined | DO NOT TOUCH
  base x=0 y=0 scale=1 rot=0 opacity=1
  options bg=true color="#3a0a12" color2="#0a0306"
2. Fire liquid [id liquid] undefined
  base x=0 y=0 scale=1 rot=0 opacity=0.35
  options bg=true color="#5a0f12" color2="#ff5a2a"
3. Portrait [id portraitG] undefined
  base x=40 y=60 scale=1 rot=0 opacity=1
  options motion={"hop":[4,0.4,0]}
4. Portrait art [id portrait] assets/sheet-cutout.png
  base x=0 y=0 scale=1.9 rot=0 opacity=1
  options parent="portraitG" crop=[300,20,516,968] warp=2
  skill: Warp pins sway the hair and scarf like wind.
  - 0s 
  - 0.7s 
  - 1.4s 
  - 2.1s 
  - 2.5s  uses double(0.8s)
  - 2.8s 
  - 3.5s 
  - 4.2s 
  - 4.57s x=31 y=-26
5. Fire spirit [id flameA] assets/sheet-cutout.png
  base x=146 y=-744 scale=1.9 rot=0 opacity=1
  options parent="portraitG" motion={"pulse":0.025} crop=[580,25,110,175]
6. Fire spirit 2 [id flameB] assets/sheet-cutout.png
  base x=315 y=-654 scale=1.9 rot=0 opacity=1
  options parent="portraitG" motion={"pulse":0.03} crop=[688,95,72,130]
7. Spirit glow [id flameGlow] assets/flare.png
  base x=146 y=-744 scale=0.38 rot=0 opacity=0.55
  options parent="portraitG" motion={"pulse":0.1} blend="add"
8. Spirit glow 2 [id flameGlow2] assets/flare.png
  base x=315 y=-654 scale=0.26 rot=0 opacity=0.5
  options parent="portraitG" motion={"pulse":0.12} blend="add"
9. Eye glow [id eyeL] assets/flare.png
  base x=9 y=-211 scale=0.16 rot=0 opacity=1
  options parent="portraitG" blend="add"
  - 0s opacity=0.15
  - 2.4s opacity=0.15
  - 2.5s scale=0.26 opacity=1 uses flare(0.5s)
  - 3.6s scale=0.16 opacity=0.3
10. Eye glow 2 [id eyeR] assets/flare.png
  base x=209 y=-148 scale=0.16 rot=0 opacity=1
  options parent="portraitG" blend="add"
  - 0s opacity=0.15
  - 2.4s opacity=0.15
  - 2.5s scale=0.26 opacity=1 uses flare(0.5s)
  - 3.6s scale=0.16 opacity=0.3
11. Full body [id bodyG] undefined
  base x=230 y=60 scale=1 rot=0 opacity=1
  options motion={"hop":[3,0.4,0.2]}
12. Full body art [id body] assets/sheet-cutout.png
  base x=0 y=0 scale=2.2 rot=0 opacity=1
  options parent="bodyG" crop=[0,30,318,915]
  skill: make the eye blink
  - 0.53s x=-35 y=-276 scale=2.2 rot=0 opacity=1 | skill: make the eye blink
  - 4.5s  uses double(0.6s)
  - 4.87s x=-35 y=-276
  - 7.16s x=-103 y=551
13. Hand flame [id handFlame] assets/sheet-cutout.png
  base x=-200 y=-765 scale=2.2 rot=0 opacity=1
  style doubling=2
  options parent="bodyG" motion={"bob":18,"pulse":0.07,"swing":[5,1.5,0]} crop=[32,80,72,120]
14. Speed lines [id speedlines] assets/speedlines.png
  base x=0 y=0 scale=1.5 rot=0 opacity=1
  options z=-100
  - 0s opacity=0
  - 2.45s opacity=0
  - 2.5s opacity=0.8 [hold]
  - 3.1s opacity=0
  - 4.45s opacity=0
  - 4.5s opacity=1 [hold]
  - 5.1s opacity=0
15. Embers [id embers] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options z=-120 shape="dot" count=70 vel=[-30,-150] blend="add" count=70
16. Title [id title] text "// SPIRIT OF EMBERS" typing 14/s from 5.6s
  base x=-60 y=860 scale=1 rot=0 opacity=1
  options font="Space Mono" decode=true color="#ffb347"

## Music: generated, 120 bpm, root D
  - 0s calm | skill: embers and wind
  - 1.4s build | skill: the spirits stir
  - 2.5s drop | skill: the eyes flare
  - 4.5s hit | skill: cut to full body
  - 6.5s calm | skill: hold
  - 7.8s end

## Canvas changes (cuts)
- 4.5s show bodyG hide portraitG fx=flash

## Web (nodes and connections)
- effect flare "Eye flare" [flash x0.7] ==> eyeL@2.5s(0.5s), eyeR@2.5s(0.5s)
- effect double "Fire double" [doubling x1] ==> portrait@2.5s(0.8s), body@4.5s(0.6s)
- effect quake "Quake" [shake x1] ==> camera@2.5s(0.5s)
- portrait -child of-> portraitG
- flameA -child of-> portraitG
- flameB -child of-> portraitG
- flameGlow -child of-> portraitG
- flameGlow2 -child of-> portraitG
- eyeL -child of-> portraitG
- eyeR -child of-> portraitG
- body -child of-> bodyG
- handFlame -child of-> bodyG
