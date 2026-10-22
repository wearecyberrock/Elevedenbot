# horse-seasons: Carmic summary (auto-generated; edit scene.yaml, not this file)
horizontal 1920x1080, 30 fps, 12s, background #0b0b14
Project skill: A horse gallops while the world runs through spring, summer, autumn and winter. Made only from Carmic skills: shapes, cycles, particles, keyed tint, depth and the 3D camera.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0
  - 0s zoom=1 rotY=0
  - 6s zoom=1.05 rotY=12 | skill: slow 3D orbit shows the depth
  - 12s zoom=1 rotY=0

## Layers, bottom to top
1. Sky [id sky] undefined | DO NOT TOUCH
  base x=0 y=0 scale=1 rot=0 opacity=1
  options bg=true z=2000 color="#ffffff" color2="#c8d0dc"
  - 0s 
  - 2.7s 
  - 3.3s 
  - 5.7s 
  - 6.3s 
  - 8.7s 
  - 9.3s 
2. Sun [id sun] undefined
  base x=520 y=-290 scale=1 rot=0 opacity=1
  style doubling=4
  options bg=true z=1500 motion={"pulse":0.04} color="#ffe066" ellipse=[90,90]
  - 0s y=-250 opacity=0.7
  - 3.3s y=-320 opacity=1
  - 6.3s y=-300 opacity=1
  - 8.7s y=40 opacity=0
3. Hills [id hills] undefined
  base x=0 y=170 scale=1 rot=0 opacity=1
  options bg=true z=900 shape="hill" count=6 vel=[-40,0] count=6
  - 0s 
  - 2.7s 
  - 3.3s 
  - 5.7s 
  - 6.3s 
  - 8.7s 
  - 9.3s 
4. Trees [id trees] undefined
  base x=0 y=240 scale=1 rot=0 opacity=1
  options bg=true z=300 shape="tree" count=10 vel=[-260,0] count=10
  - 0s 
  - 2.7s 
  - 3.3s 
  - 5.7s 
  - 6.3s 
  - 8.7s 
  - 9.3s 
5. Ground [id ground] undefined | DO NOT TOUCH
  base x=0 y=520 scale=1 rot=0 opacity=1
  options bg=true color="#ffffff" color2="#bdbdbd"
  - 0s 
  - 2.7s 
  - 3.3s 
  - 5.7s 
  - 6.3s 
  - 8.7s 
  - 9.3s 
6. Horse [id horse] undefined
  base x=-120 y=175 scale=1 rot=0 opacity=1
  style halftone=0.35 doubling=3
  options motion={"hop":[10,2.2,0],"swing":[2.5,2.2,0.25]}
  skill: Gallop cycle: legs swing on a 4-beat phase pattern, body hops and rocks at 2.2 strides per second.
7. farHind upper [id farHindU] undefined
  base x=-125 y=25 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[32,2.2,0]} color="#2a1a10" points=[-24,-10,24,-10,18,100,-16,100] stroke=5
8. farHind lower [id farHindL] undefined
  base x=0 y=98 scale=1 rot=0 opacity=1
  options parent="farHindU" motion={"swing":[26,2.2,0.2]} color="#2a1a10" points=[-13,0,13,0,10,88,18,108,-18,108,-10,88] stroke=5
9. farFront upper [id farFrontU] undefined
  base x=115 y=25 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[32,2.2,0.45]} color="#2a1a10" points=[-24,-10,24,-10,18,100,-16,100] stroke=5
10. farFront lower [id farFrontL] undefined
  base x=0 y=98 scale=1 rot=0 opacity=1
  options parent="farFrontU" motion={"swing":[26,2.2,0.65]} color="#2a1a10" points=[-13,0,13,0,10,88,18,108,-18,108,-10,88] stroke=5
11. Tail [id tail] undefined
  base x=-205 y=-25 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[14,2.2,0.1]} color="#1e120a" points=[0,-12,-70,8,-150,95,-110,40,-60,32,0,16] stroke=4
12. Body [id body] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="horse" color="#5a3520" ellipse=[190,82] stroke=6
13. Neck [id neck] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="horse" color="#5a3520" points=[95,-40,165,-20,262,-178,205,-212] stroke=6
14. Mane [id mane] undefined
  base x=205 y=-212 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[6,2.2,0.6]} color="#1e120a" points=[0,0,-55,65,-110,170,-78,160,-30,70,28,8] stroke=4
15. Head [id head] undefined
  base x=250 y=-200 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[5,2.2,0.55]} color="#5a3520" points=[-45,-30,0,-55,95,-15,108,12,72,28,0,12,-42,8] stroke=6
16. Ear [id ear] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options parent="head" color="#5a3520" points=[-22,-42,-10,-88,6,-48] stroke=5
17. Eye [id eye] undefined
  base x=40 y=-18 scale=1 rot=0 opacity=1
  options parent="head" color="#ffffff" ellipse=[7,7]
18. nearHind upper [id nearHindU] undefined
  base x=-110 y=30 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[32,2.2,0.12]} color="#4a2c18" points=[-24,-10,24,-10,18,100,-16,100] stroke=5
19. nearHind lower [id nearHindL] undefined
  base x=0 y=98 scale=1 rot=0 opacity=1
  options parent="nearHindU" motion={"swing":[26,2.2,0.32]} color="#4a2c18" points=[-13,0,13,0,10,88,18,108,-18,108,-10,88] stroke=5
20. nearFront upper [id nearFrontU] undefined
  base x=130 y=30 scale=1 rot=0 opacity=1
  options parent="horse" motion={"swing":[32,2.2,0.57]} color="#4a2c18" points=[-24,-10,24,-10,18,100,-16,100] stroke=5
21. nearFront lower [id nearFrontL] undefined
  base x=0 y=98 scale=1 rot=0 opacity=1
  options parent="nearFrontU" motion={"swing":[26,2.2,0.77]} color="#4a2c18" points=[-13,0,13,0,10,88,18,108,-18,108,-10,88] stroke=5
22. Grass tufts [id tufts] undefined
  base x=0 y=440 scale=1 rot=0 opacity=1
  options z=-200 shape="tuft" count=16 vel=[-950,0] count=16
  - 0s 
  - 2.7s 
  - 3.3s 
  - 5.7s 
  - 6.3s 
  - 8.7s 
  - 9.3s 
23. Spring petals [id petals] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options shape="petal" count=40 vel=[-260,90] count=40
  - 0.3s opacity=1
  - 2.7s opacity=1
  - 3.3s opacity=0
24. Summer pollen [id pollen] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options shape="dot" count=30 vel=[-140,-30] count=30
  - 2.7s opacity=0
  - 3.3s opacity=1
  - 5.7s opacity=1
  - 6.3s opacity=0
25. Autumn leaves [id leaves] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options shape="leaf" count=45 vel=[-320,160] count=45
  - 5.7s opacity=0
  - 6.3s opacity=1
  - 8.7s opacity=1
  - 9.3s opacity=0
26. Winter snow [id snow] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options shape="flake" count=90 vel=[-180,140] count=90
  - 8.7s opacity=0
  - 9.3s opacity=1
  - 12.2s opacity=1
  - 12.8s opacity=0
27. SPRING [id t-spring] text "SPRING"
  base x=-640 y=-390 scale=1 rot=0 opacity=1
  style doubling=5
  options color="#ffffff"
  - 0.2s scale=0 opacity=1
  - 0.5s scale=1 [back] fx=glitch
  - 2.5s opacity=1
  - 2.9s opacity=0
28. SUMMER [id t-summer] text "SUMMER"
  base x=-640 y=-390 scale=1 rot=0 opacity=1
  style doubling=5
  options color="#ffffff"
  - 3.3s scale=0 opacity=1
  - 3.6s scale=1 [back] fx=glitch
  - 5.6s opacity=1
  - 6s opacity=0
29. AUTUMN [id t-autumn] text "AUTUMN"
  base x=-640 y=-390 scale=1 rot=0 opacity=1
  style doubling=5
  options color="#ffffff"
  - 6.3s scale=0 opacity=1
  - 6.6s scale=1 [back] fx=glitch
  - 8.6s opacity=1
  - 9s opacity=0
30. WINTER [id t-winter] text "WINTER"
  base x=-640 y=-390 scale=1 rot=0 opacity=1
  style doubling=5
  options color="#ffffff"
  - 9.3s scale=0 opacity=1
  - 9.6s scale=1 [back] fx=glitch
  - 11.6s opacity=1
  - 12s opacity=0

## Music: generated, 132 bpm, root E
  - 0s calm | skill: spring: light and hopeful
  - 3s build | skill: summer: energy rises
  - 6s drop | skill: autumn: full gallop beat
  - 9s calm | skill: winter: quiet and cold

## Problems
- snow: key at 12.2s is outside 0-12s
- snow: key at 12.8s is outside 0-12s
