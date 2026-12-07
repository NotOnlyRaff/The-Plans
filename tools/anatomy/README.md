# Anatomy pipeline (THE BODY)

Offline scripts that produce `apps/web/public/anatomy/body.glb` and `atlas-2d.json` from
**BodyParts3D 3.0** (© DBCLS, CC BY-SA 2.1 JP). They are not part of the pnpm workspace and
never run during the app build: the outputs are committed. See `apps/web/public/anatomy/ATTRIBUTION.md`.

## Inputs

- `parts.tsv`: BodyParts3D part id and English name of every structure kept (muscles, tendons,
  ligaments, bones). Names containing `left` are skipped: the viewer mirrors the right side.
- `stl/`: the BodyParts3D STL files (not committed). Obtain them from
  `https://github.com/Kevin-Mattheus-Moerman/BodyParts3D` (`assets/BodyParts3D_data/stl`).

## Steps (PowerShell or bash)

```
cd tools/anatomy
npm install
# put or link the STL folder at tools/anatomy/stl
npm run build:model          # out/body.glb + out/manifest.json
npm run build:atlas          # out/idpass.json → out/atlas-2d.json (needs a Chromium; set CHROMIUM_PATH)
copy out\body.glb ..\..\apps\web\public\anatomy\
copy out\atlas-2d.json ..\..\apps\web\public\anatomy\
```

`build.mjs` welds vertices, simplifies each mesh with meshoptimizer (muscles up to 1100 triangles,
bones up to 600), converts millimetres (Z up) to metres (Y up), names every node with a slug of
the English name and stores `{ fma, side, kind, label }` in the node extras.
`atlas.mjs` renders an orthographic front/back ID pass; `trace.mjs` traces each colour region to
an SVG outline (marching squares + Ramer–Douglas–Peucker).

The taxonomy in `apps/api/src/worlds/body/content` refers to these slugs; its test fails if a slug
does not exist in the model.
