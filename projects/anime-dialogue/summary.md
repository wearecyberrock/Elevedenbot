# anime-dialogue: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 12s, background #0b0608
Project skill: Two-panel motion-comic dialogue: Ember (fire spirit) and his shadow self. Same painted character; the shadow is mirrored, cooled and has blue fire until it accepts him and warms.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0
  - 0s y=0 zoom=0.68
  - 0.8s y=-740 zoom=1.47
  - 2.6s y=-740 zoom=1.55
  - 2.9s y=740 zoom=1.47 uses cold(0.8s)
  - 5.6s y=740 zoom=1.55
  - 5.9s y=-740 zoom=1.6 uses quake(0.5s)
  - 7.8s y=-740 zoom=1.7
  - 8.1s y=740 zoom=1.47
  - 10.1s y=740 zoom=1.55
  - 10.6s y=0 zoom=0.68
  - 12s y=0 zoom=0.71

## Layers, bottom to top
1. Fire panel [id skyA] undefined | DO NOT TOUCH
  base x=0 y=-740 scale=1 rot=0 opacity=1
  options color="#6a1a12" color2="#1a0506"
2. Cold panel [id skyB] undefined | DO NOT TOUCH
  base x=0 y=740 scale=1 rot=0 opacity=1
  options color="#122a5a" color2="#050a18"
  - 0s 
  - 8.5s 
  - 9.3s 
3. Panel A mask [id maskA] undefined
  base x=0 y=-740 scale=1 rot=0 opacity=1
4. Panel B mask [id maskB] undefined
  base x=0 y=740 scale=1 rot=0 opacity=1
5. Embers [id embersA] undefined
  base x=0 y=-740 scale=1 rot=0 opacity=1
  options shape="dot" count=50 vel=[-20,-120] mask="maskA" blend="add" count=50
6. Cold sparks [id sparksB] undefined
  base x=0 y=740 scale=1 rot=0 opacity=1
  options shape="flake" count=50 vel=[20,60] mask="maskB" count=50
7. Ember [id ember] undefined
  base x=60 y=-540 scale=1 rot=0 opacity=1
  options mask="maskA"
  - 0.8s rot=0
  - 1.4s rot=-1.2
  - 2.2s rot=0
  - 5.9s rot=0 uses flare(0.6s)
  - 6.6s rot=-1.5
  - 7.5s rot=0
8. Portrait [id ember-art] assets/sheet-cutout.png
  base x=23 y=200 scale=1.5 rot=0 opacity=1
  options parent="ember" motion={"hop":[4,0.4,0]} crop=[330,20,486,968]
9. Fire spirit [id ember-fireA] assets/sheet-cutout.png
  base x=116 y=-387 scale=1.5 rot=0 opacity=1
  options parent="ember" motion={"pulse":0.025} crop=[580,25,110,175]
10. Fire spirit 2 [id ember-fireB] assets/sheet-cutout.png
  base x=249 y=-316 scale=1.5 rot=0 opacity=1
  options parent="ember" motion={"pulse":0.03} crop=[688,95,72,130]
11. Spirit glow [id ember-glow] assets/flare.png
  base x=115 y=-388 scale=0.26 rot=0 opacity=0.55
  options parent="ember" motion={"pulse":0.1} blend="add"
12. Eye glow [id ember-eyeL] assets/flare.png
  base x=9 y=-11 scale=0.13 rot=0 opacity=0.3
  options parent="ember" blend="add"
  - 0s scale=0.13 opacity=0.3
  - 5.85s scale=0.13 opacity=0.3
  - 5.95s scale=0.24 opacity=1
  - 7s scale=0.15 opacity=0.45
13. Eye glow 2 [id ember-eyeR] assets/flare.png
  base x=209 y=52 scale=0.13 rot=0 opacity=0.3
  options parent="ember" blend="add"
  - 0s scale=0.13 opacity=0.3
  - 5.85s scale=0.13 opacity=0.3
  - 5.95s scale=0.24 opacity=1
  - 7s scale=0.15 opacity=0.45
14. Shadow [id shadow] undefined
  base x=-60 y=940 scale=1 rot=0 opacity=1
  options mask="maskB" flipX=true
  - 2.9s rot=0
  - 3.8s rot=1.2
  - 5s rot=0
  - 8.6s rot=0 uses warm(0.7s)
  - 9.4s rot=1
15. Portrait [id shadow-art] assets/sheet-cutout.png
  base x=23 y=200 scale=1.5 rot=0 opacity=1
  options parent="shadow" motion={"hop":[4,0.4,0.5]} crop=[330,20,486,968]
  - 0s 
  - 8.5s 
  - 9.3s  | skill: the shadow warms: it accepts
16. Fire spirit [id shadow-fireA] assets/sheet-cutout.png
  base x=116 y=-387 scale=1.5 rot=0 opacity=1
  options parent="shadow" motion={"pulse":0.025} crop=[580,25,110,175]
  - 0s 
  - 8.5s 
  - 9.3s 
17. Fire spirit 2 [id shadow-fireB] assets/sheet-cutout.png
  base x=249 y=-316 scale=1.5 rot=0 opacity=1
  options parent="shadow" motion={"pulse":0.03} crop=[688,95,72,130]
  - 0s 
  - 8.5s 
  - 9.3s 
18. Spirit glow [id shadow-glow] assets/flare.png
  base x=115 y=-388 scale=0.26 rot=0 opacity=0.55
  options parent="shadow" motion={"pulse":0.1} blend="add"
  - 0s 
  - 8.5s 
  - 9.3s 
19. Eye glow [id shadow-eyeL] assets/flare.png
  base x=9 y=-11 scale=0.13 rot=0 opacity=0.3
  options parent="shadow" tint="#7af4ff" blend="add"
  - 0s opacity=0.3
  - 8.5s opacity=0.3
  - 9.3s opacity=0.6
20. Eye glow 2 [id shadow-eyeR] assets/flare.png
  base x=209 y=52 scale=0.13 rot=0 opacity=0.3
  options parent="shadow" tint="#7af4ff" blend="add"
  - 0s opacity=0.3
  - 8.5s opacity=0.3
  - 9.3s opacity=0.6
21. borderA [id borderA] undefined
  base x=0 y=-740 scale=1 rot=0 opacity=1
  options color="none" stroke=12
22. borderB [id borderB] undefined
  base x=0 y=740 scale=1 rot=0 opacity=1
  options color="none" stroke=12
23. Bubble: You came back. [id b1] text "You came back." typing 20/s from 1.05s
  base x=-130 y=-1240 scale=1 rot=0 opacity=1
  - 0.8s scale=0 opacity=1
  - 1.05s scale=1 [back] sfx=tick
  - 2.5s scale=1 opacity=1
  - 2.7s scale=0.9 opacity=0
24. Bubble: I never left. I'm  [id b2] text "I never left. I'm the part of you that burns cold." typing 20/s from 3.15s
  base x=30 y=270 scale=1 rot=0 opacity=1
  - 2.9s scale=0 opacity=1
  - 3.15s scale=1 [back] sfx=tick
  - 5.4s scale=1 opacity=1
  - 5.6s scale=0.9 opacity=0
25. Bubble: Then burn with me. [id b3] text "Then burn with me." typing 20/s from 6.15s
  base x=-130 y=-1240 scale=1 rot=0 opacity=1
  - 5.9s scale=0 opacity=1
  - 6.15s scale=1 [back] sfx=tick
  - 7.7s scale=1 opacity=1
  - 7.9s scale=0.9 opacity=0
26. Bubble: ...Together, then. [id b4] text "...Together, then." typing 20/s from 8.35s
  base x=130 y=240 scale=1 rot=0 opacity=1
  - 8.1s scale=0 opacity=1
  - 8.35s scale=1 [back] sfx=tick
  - 10.2s scale=1 opacity=1
  - 10.4s scale=0.9 opacity=0
27. Title [id title] text "EMBER & ASH" typing 14/s from 10.6s
  base x=0 y=0 scale=1 rot=0 opacity=1
  options font="Space Mono" decode=true color="#ffb347"

## Music: generated, 112 bpm, root D
  - 0s calm | skill: quiet tension
  - 2.9s build | skill: the shadow speaks, cold
  - 5.9s drop | skill: Ember's offer
  - 8.6s hit | skill: the shadow warms
  - 9s calm | skill: resolve
  - 11.8s end

## Skills on the timeline (in order)
- 0.8-2.7s [ember, b1]: Beat 1: Ember greets his shadow, calm but wary
- 2.9-5.6s [shadow, b2]: Beat 2: the shadow answers coldly. Blue fire, cold doubling
- 5.9-7.9s [ember, b3]: Beat 3: Ember makes his offer. Eyes flare, the camera punches
- 8.1-10.4s [shadow, b4]: Beat 4: the shadow accepts and its blue fire warms to orange
- 10.4-12s [title]: Ending: pull back to both panels, title card

## Web (nodes and connections)
- effect flare "Eye flare" [flash x0.8] ==> ember@5.9s(0.6s)
- effect quake "Quake" [shake x0.8] ==> camera@5.9s(0.5s)
- effect cold "Cold double" [doubling x1] ==> camera@2.9s(0.8s)
- effect warm "Warm flash" [flash x0.6] ==> shadow@8.6s(0.7s)
- embersA -masked by-> maskA
- sparksB -masked by-> maskB
- ember -masked by-> maskA
- ember-art -child of-> ember
- ember-fireA -child of-> ember
- ember-fireB -child of-> ember
- ember-glow -child of-> ember
- ember-eyeL -child of-> ember
- ember-eyeR -child of-> ember
- shadow -masked by-> maskB
- shadow-art -child of-> shadow
- shadow-fireA -child of-> shadow
- shadow-fireB -child of-> shadow
- shadow-glow -child of-> shadow
- shadow-eyeL -child of-> shadow
- shadow-eyeR -child of-> shadow
