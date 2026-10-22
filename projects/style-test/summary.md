# style-test: Carmic summary (auto-generated; edit scene.yaml, not this file)
vertical 1080x1920, 30 fps, 6s, background #120a24

## Camera: x=0 y=0 zoom=1 rot=0
  - 0s x=-46 y=-25 zoom=3.06
  - 1.5s zoom=1.6 [back] fx=punch
  - 2.4s x=0 y=0 zoom=1 fx=glitch

## Layers, bottom to top
1. AgentShak logo [id agentshak] assets/agentshak.png
  base x=14 y=-1337 scale=0.7 rot=0 opacity=1
  style halftone=0.8 dot=9 doubling=6 float=16 twos=true
2. August logo (locked, on top) [id august] assets/august.png
  base x=21 y=589 scale=1.7 rot=0 opacity=0.5
  style glitch=1 float=4 twos=true
  skill: make it have an electric effect
  - 3.1s x=-7 y=441 scale=1.7 rot=0 opacity=0.5
  - 3.67s x=-7 y=610 scale=1.7 rot=0 opacity=0.5
3. Speech bubble [id bubble] text "Yo! Welcome to Carmic." typing 20/s from 0.5s
  base x=0 y=-500 scale=1 rot=0 opacity=1
  style halftone=1 glitch=1
  - 0.2s scale=0
  - 0.5s x=-76 y=-432 scale=1 [back] fx=doubling
  - 0.8s x=-13 y=-485 scale=1
4. test me out [id bubble-2] text "hi how are you is this cool

" typing 24/s from 3.967s
  base x=0 y=0 scale=1 rot=0 opacity=1
  style halftone=0.7 doubling=3 glitch=0.9 float=6 twos=true
  options color="#000000"
  skill: make the text fly in
  - 3.07s x=21 y=-148 scale=0.96 rot=-3.2
  - 3.67s x=21 y=-148 scale=1.09 rot=-3.2
  - 3.97s scale=1 [back]

## Music: generated, 120 bpm, root E
  - 0s calm | skill: moody intro
  - 1s build | skill: tension as the bubble types
  - 2s drop | skill: full beat when the camera punches in
  - 4.5s breath
  - 5s hit | skill: final sting
