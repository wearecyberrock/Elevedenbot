# anime-closeup: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 8s, background #000000
Project skill: Anime motion-comic close-up of an original character (Kaito): fiery eye, spiky navy hair, fanged grin. Drawn in layers, animated in Carmic: blink, brow furrow, the eye ignites, grin, hair sway, speed lines and a DON impact.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0
  - 0s x=-60 y=-40 zoom=1.55
  - 2.8s x=-60 y=-60 zoom=1.32
  - 3s zoom=1.4 uses shock(0.5s)
  - 3.6s x=0 y=60 zoom=1.08 rotY=3
  - 8s x=20 y=40 zoom=1 rotY=-2

## Layers, bottom to top
1. Background [id bg] assets/bg.png | DO NOT TOUCH
  base x=0 y=0 scale=1.4 rot=0 opacity=1
  style fade=noise
  options bg=true z=450
  - 0s 
  - 0.6s 
2. Flare [id flare] assets/flare.png
  base x=200 y=-400 scale=1.3 rot=0 opacity=1
  options bg=true z=300 motion={"pulse":0.05} blend="add"
  - 0s scale=1.3 opacity=0.7
  - 0.7s scale=1.3 rot=-5.7 opacity=0.7
  - 2.95s scale=1.3 opacity=0.7
  - 3.05s scale=1.8 opacity=1 fx=flash
  - 3.8s scale=1.3 opacity=0.8
3. Kaito [id char] undefined
  base x=-90 y=740 scale=1 rot=0 opacity=1
  style fade=halftone
  options motion={"hop":[5,0.45,0]}
  skill: The pivot is at the neck, so the head tilts naturally.
  - 0.3s rot=0
  - 1.1s 
  - 4.5s rot=-1.5
  - 8s rot=0.5
4. Back hair [id hair_back] assets/hair_back.png
  base x=90 y=-740 scale=1 rot=0 opacity=1
  style glitch=1
  options parent="char" motion={"swing":[0.4,0.5,0.2]}
5. Face [id face] assets/face.png
  base x=90 y=-740 scale=1 rot=0 opacity=1
  options parent="char"
6. Collar [id collar] assets/collar.png
  base x=90 y=-740 scale=1 rot=0 opacity=1
  style halftone=0.7
  options parent="char"
7. Eye [id eye] assets/eye.png
  base x=30 y=-770 scale=1 rot=0 opacity=1
  options parent="char"
  skill: Blinks by squashing (sy). At the impact it ignites: redder, brighter, doubled.
  - 0s scale=1
  - 1.55s 
  - 1.62s 
  - 1.72s 
  - 2.9s scale=1
  - 3.02s scale=1.08 [back] uses impact(0.5s), double(0.9s)
  - 4s scale=1
  - 5.2s 
  - 5.27s 
  - 5.37s 
8. Brow [id brow] assets/brow.png
  base x=5 y=-958 scale=1 rot=0 opacity=1
  options parent="char"
  - 0s y=-958 rot=0
  - 2.6s y=-958 rot=0
  - 2.85s y=-944 rot=-3 [out] | skill: the brow furrows: he means it
9. Mouth [id mouth] assets/mouth.png
  base x=390 y=-270 scale=1 rot=0 opacity=1
  options parent="char"
  - 0s scale=0.96
  - 2.85s scale=0.96
  - 3.05s scale=1.07 [back] | skill: the grin widens
  - 4s scale=1.03
  - 7.23s scale=1.34 rot=4.7
10. Bangs pivot [id bangs-pivot] undefined
  base x=90 y=-1280 scale=1.25 rot=0 opacity=1
  options parent="char" motion={"swing":[1,0.55,0]}
11. Front hair [id hair_front] assets/hair_front.png
  base x=0 y=540 scale=1 rot=0 opacity=1
  style glitch=1
  options parent="bangs-pivot" motion={"swing":[0.3,1.1,0.4]}
12. Eye sparkle [id sparkle] undefined
  base x=2 y=-808 scale=1 rot=0 opacity=1
  options parent="char" motion={"spin":90} blend="add" color="#ffffff" points=[0,-70,12,-12,70,0,12,12,0,70,-12,12,-70,0,-12,-12]
  - 2.95s scale=0
  - 3.08s scale=1.2 [back]
  - 3.7s scale=0
  - 7.23s x=93 y=-809 scale=0 rot=62.2
13. Speed lines [id speedlines] assets/speedlines.png
  base x=0 y=0 scale=1.5 rot=0 opacity=1
  style doubling=4
  options z=-100
  - 0s opacity=0
  - 2.95s opacity=0
  - 3s opacity=1 [hold] fx=glitch uses impact(0.7s)
  - 3.7s opacity=0.5
  - 4.2s opacity=0
14. DON [id don] text "ドン"
  base x=30 y=-520 scale=1 rot=-10 opacity=1
  style doubling=8
  options z=-80 font="Yu Gothic" color="#ffffff"
  - 0.7s x=-138 y=-477 scale=0 opacity=1
  - 2.95s scale=0 opacity=1
  - 3.1s scale=1.1 [back] fx=punch uses shock(0.4s), double(0.63s)
  - 3.9s scale=1 opacity=1
  - 4.3s opacity=0
15. Embers [id embers] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options z=-150 shape="dot" count=60 vel=[-40,-140] blend="add" count=60
16. Name tag [id name] text "// KAITO" typing 12/s from 4.2s
  base x=240 y=820 scale=1 rot=0 opacity=1
  options font="Space Mono" decode=true color="#ffd27a"
17. Film grain [id grain] assets/grain.png | DO NOT TOUCH
  base x=0 y=0 scale=1.5 rot=0 opacity=0.16
  options bg=true blend="multiply"

## Music: generated, 128 bpm, root A
  - 0s calm | skill: held breath
  - 1.2s build | skill: rising tension
  - 3s drop | skill: impact: the eye ignites, DON
  - 6.5s calm | skill: cool hold
  - 7.8s end

## Web (nodes and connections)
- effect impact "Impact glitch" [glitch x1] ==> eye@3.02s(0.5s), speedlines@3s(0.7s)
- effect double "Pink double" [doubling x1] ==> eye@3.02s(0.9s), don@3.1s(0.63s)
- effect shock "Shock" [shake x1] ==> camera@3s(0.5s), don@3.1s(0.4s)
- hair_back -child of-> char
- face -child of-> char
- collar -child of-> char
- eye -child of-> char
- brow -child of-> char
- mouth -child of-> char
- bangs-pivot -child of-> char
- hair_front -child of-> bangs-pivot
- sparkle -child of-> char
