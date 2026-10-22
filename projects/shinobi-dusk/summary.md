# shinobi-dusk: Carmic summary (auto-generated; edit scene.yaml, not this file)
horizontal 1920x1080, 30 fps, 12s, background #050720
Project skill: Anime wallpaper motion graphic: an original shinobi silhouetted against a giant dusk moon, chakra orb in hand. Shonen-ninja style (orange and blue), Spider-Verse doubling. Made only from Carmic skills.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0
  - 0s x=-150 y=-170 zoom=1.7 rotY=-4
  - 3s x=0 y=0 zoom=1 rotY=0 | skill: pull back from the moon to the wide shot
  - 6s zoom=1.03 fx=shake
  - 9s zoom=1.06 rotY=5
  - 12s zoom=1.1 rotY=2

## Layers, bottom to top
1. Sky [id sky] assets/sky.png | DO NOT TOUCH
  base x=0 y=0 scale=1.5 rot=0 opacity=1
  options bg=true z=900
2. Moon [id moon] assets/moon.png
  base x=-225 y=-255 scale=1.55 rot=0 opacity=1
  style halftone=0.25
  options bg=true z=700 motion={"pulse":0.012}
3. Clouds [id clouds] assets/clouds.png
  base x=0 y=-271 scale=1.35 rot=0 opacity=0.9
  options bg=true z=500 motion={"drift":[-14,0]}
4. Mountains [id mountains] assets/mountains.png
  base x=0 y=225 scale=1 rot=0 opacity=1
  options bg=true z=350
5. Village [id village] assets/village.png
  base x=0 y=195 scale=1 rot=0 opacity=1
  options bg=true z=180
6. Embers [id embers] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options z=100 shape="dot" count=70 vel=[-60,-110] blend="add" count=70
7. Roof ridge [id ridge] assets/ridge.png
  base x=0 y=400 scale=1 rot=0 opacity=1
  options bg=true
8. Shinobi [id ninja] assets/ninja.png
  base x=-230 y=-117 scale=1 rot=0 opacity=1
  style fade=halftone
  options motion={"hop":[3,0.5,0]}
  skill: Original shinobi. Dissolves in through halftone dots, then holds a heroic pose.
  - 1.8s 
  - 2.8s 
9. Scarf pivot [id scarf-pivot] undefined
  base x=70 y=-188 scale=1 rot=0 opacity=1
  options parent="ninja" motion={"swing":[9,0.9,0]}
  skill: The pivot sits where the scarf is tied, so it streams from the neck.
10. Scarf [id scarf] assets/scarf.png
  base x=-250 y=92 scale=1 rot=0 opacity=1
  options parent="scarf-pivot" motion={"swing":[4,1.7,0.3]}
11. Chakra orb [id orb] assets/orb.png
  base x=298 y=-150 scale=1 rot=0 opacity=1
  style doubling=3
  options parent="ninja" motion={"spin":300,"pulse":0.06}
  - 3.8s scale=0
  - 4.2s scale=0.42 [back] fx=flash | skill: the orb ignites
  - 5.95s scale=0.42
  - 6s scale=0.5 fx=punch
  - 7s scale=0.42
12. Orb lightning [id orb-bolts] undefined
  base x=298 y=-150 scale=1 rot=0 opacity=1
  options parent="ninja" color="#7af4ff" ring=115
  - 4.15s opacity=0
  - 4.2s opacity=1 [hold]
13. Lightning strike [id strike] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="ninja" color="#bff6ff" points=[298,-150,1100,-900]
  - 5.95s opacity=0
  - 6s opacity=1 [hold]
  - 6.5s opacity=1
  - 6.7s opacity=0
14. Kanji 忍 [id kanji] text "忍"
  base x=600 y=-60 scale=1 rot=0 opacity=1
  style doubling=7
  options z=-50 font="Yu Mincho" color="#fff3e6"
  - 0.9s scale=1.5 opacity=0
  - 1.3s scale=1 opacity=1 [back] fx=glitch
  - 5.95s scale=1
  - 6s scale=1.15 fx=punch
  - 6.4s scale=1
15. Subtitle [id subtitle] text "SHINOBI · AT DUSK" typing 16/s from 1.6s
  base x=600 y=250 scale=1 rot=0 opacity=1
  options z=-50 font="Space Mono" decode=true color="#ffb347"
16. Speed lines [id speedlines] assets/speedlines.png
  base x=0 y=0 scale=1 rot=0 opacity=1
  style doubling=4
  options z=-100
  - 0s opacity=0
  - 4.15s opacity=0
  - 4.2s opacity=0.8 [hold]
  - 4.5s opacity=0
  - 5.95s opacity=0
  - 6s opacity=1 [hold] fx=glitch
  - 6.9s opacity=0.6
  - 7.4s opacity=0
17. Leaves [id leaves] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  style doubling=2
  options z=-150 shape="leaf" count=45 vel=[-380,110] count=45

## Music: generated, 120 bpm, root D
  - 0s calm | skill: dusk ambience and wind
  - 2.4s build | skill: tension as the shinobi appears
  - 4.2s hit | skill: the orb ignites
  - 6s drop | skill: full beat: speed lines, lightning, kanji slam
  - 10s calm | skill: wallpaper hold
  - 11.7s end
