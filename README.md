# grantevans.github.io

Personal portfolio — **[gevansevans77.github.io](https://gevansevans77.github.io)**

Industrial Engineering @ Purdue University (BS, May 2028). Discrete-event
simulation, rotordynamics FEA, applied machine learning, autonomous systems.

## Build

None. Static HTML/CSS/JS, no bundler, no dependencies, no CDN — it runs
straight off the filesystem. Open `index.html`.

```
index.html
assets/
  css/style.css        design tokens + components, light & dark
  js/scene3d.js        flat-shaded 3D renderer on canvas 2D (~470 tris/frame)
  js/charts.js         interactive SVG charts, theme-aware
  js/script.js         nav, reveal, theme toggle, hero particles
  data/sp-model.js     real output from the random-forest pipeline
  qr/                  résumé QR code (SVG + PNG)
```

## Notes

**3D viewers** (`scene3d.js`) are written from scratch — primitives are
generated procedurally, projected with a perspective transform, depth-sorted
painter's algorithm, Lambert shaded. Four scenes: rotor bending modes, a
discrete-event machining cell, an ASRS shuttle, and a fixed-wing VTOL.

**Charts** (`charts.js`) render from `data/sp-model.js`, which holds genuine
output from the random-forest pipeline — feature importances across 50
engineered predictors and the S&P 500 benchmark over the walk-forward
evaluation window.

**Simulation imagery** on the Williams International case study is original
work built for this site. Williams' actual models and production data are
proprietary and are not reproduced here.
