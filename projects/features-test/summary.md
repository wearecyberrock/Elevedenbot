# features-test: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 4s, background #0b0b14
Project skill: Test of round 3 skills - liquid bg, smart mask key, bones, warp pins, ping pong reactions, chain links.

## Camera: x=0 y=0 zoom=1 rot=0 rotX=0 rotY=0

## Layers, bottom to top
1. Liquid [id liquid] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options bg=true color="#2a1060" color2="#fe7ab3"
2. Card (recolour test) [id card] assets/emblem_key.png
  base x=0 y=260 scale=0.45 rot=0 opacity=1
  - 0s 
  - 1s 
  - 2s 
  - 3s 
3. Logo (keyed, with bones) [id logo] assets/emblem.png
  base x=0 y=-420 scale=0.55 rot=0 opacity=1
  options key={"color":"#ffffff","tol":0.12,"soft":0.06} rig={"joints":[[100,420],[500,420],[930,420]],"soft":90}
  - 0s 
  - 1.5s 
  - 2.35s y=-458 scale=0.43 rot=35
  - 3s 
4. Ball 1 [id ball1] undefined
  base x=-300 y=700 scale=1 rot=0 opacity=1
  options color="#18c7f2" ellipse=[40,40]
5. Ball 2 [id ball2] undefined
  base x=0 y=700 scale=1 rot=0 opacity=1
  options color="#ffd23f" ellipse=[40,40]
6. Ball 3 [id ball3] undefined
  base x=300 y=700 scale=1 rot=0 opacity=1
  options color="#fe7ab3" ellipse=[40,40]
7. Ping pong [id ping] undefined
  base x=0 y=0 scale=1 rot=0 opacity=1
  options path={"pts":[-500,640,-150,760,150,640,500,720],"t":[0.5,3],"ease":"inOut"} react={"items":["ball1","ball2","ball3"],"radius":140,"do":"fall"}
8. Chain 1 [id chain1] undefined
  base x=-300 y=-60 scale=1 rot=0 opacity=1
  options motion={"bob":80} color="#ffffff" ellipse=[28,28]
9. Chain 2 [id chain2] undefined
  base x=-100 y=-60 scale=1 rot=0 opacity=1
  options link=[{"from":"chain1","prop":"y","mode":"add","delay":0.15}] color="#ffffff" ellipse=[28,28]
10. Chain 3 [id chain3] undefined
  base x=100 y=-60 scale=1 rot=0 opacity=1
  options link=[{"from":"chain2","prop":"y","mode":"add","delay":0.15}] color="#ffffff" ellipse=[28,28]
11. Chain 4 [id chain4] undefined
  base x=300 y=-60 scale=1 rot=0 opacity=1
  options link=[{"from":"chain3","prop":"y","mode":"add","delay":0.15}] color="#ffffff" ellipse=[28,28]
