# 3D models

The Experience section on the About page has four chapters, and each one
carries an object. Three are files in `public/models/`, referenced by path from
`src/features/about/domain/experience.js` and loaded at runtime by
`src/features/about/models/models.js`, not imported, so Vite copies them
verbatim and they are fetched only when the section arms. The fourth has no
file: it is built from curves in code.

## What is in there

| File | Chapter | Source | Licence |
| --- | --- | --- | --- |
| `electronics.glb` | BE Electronics & Communication | Sketchfab, "Asus Z170-P Motherboard" by Lassi Kaukonen | CC BY 4.0, **attribution required** |
| `radio.glb` | CNAD internship | Sketchfab, "Military Radio" by ForaMon | CC BY 4.0, **attribution required** |
| `mandaapx.glb` | MandaapX | MandaapX GLB writer (own asset) | own |
| no file (`builder: 'trophy'`) | DAAI Fellowship | procedural: `models/trophy.js`, `trophyGeometry.js`, `trophyTextures.js` | own |

The DAAI chapter's trophy is generated at runtime and goes through the same
`prepare()` staging as the GLBs. Its geometry is checked under Node by
`npm run check:trophy` (`scripts/check-trophy.mjs`). A chapter with no `model`
at all shows no object: the helix the chapters sit on is only a path and is
never drawn.

### Licences — read before publishing

`electronics.glb` and `radio.glb` are both **CC BY 4.0** and may not be shown
without crediting the work, its author and the licence. That credit is data,
not decoration: it lives on the `credit` field of the BE and CNAD entries in
`src/features/about/domain/experience.js`. `ExperienceTimeline.jsx` renders one
credit per chapter under the model, and each fades in and out with its own
chapter's card, so a credit is only ever on screen beside the object it
credits. Do not remove either while its model is in use.

The board's credit comes from the GLB itself: its `asset.extras` (in the
file's JSON chunk) name the work, the author, the licence and the Sketchfab
page. Check a replacement's metadata, or the `license.txt` a Sketchfab
download ships with, the same way before it goes on the page.

## The compression pipeline

The sources are far too heavy to ship — 130 MB between them, `electronics.glb`
alone 92 MB with 76 MB of PNG textures. They were re-encoded with
[`gltf-transform`](https://gltf-transform.dev):

```sh
npx @gltf-transform/cli@4.5.0 optimize <src> public/models/<name>.glb \
  --compress meshopt --texture-compress webp --texture-size 2048 \
  --simplify false --no-instance
```

Result: 92 MB → 3.1 MB, 41 MB → 1.0 MB, 847 KB → 99 KB.

The board and the radio then had a second, geometry-only pass,
`npm run optimize:models` (`scripts/optimize-models.mjs`). It drops the
per-vertex `TANGENT` attribute (three.js derives tangents when it is absent),
welds, simplifies with `error: 0.0004` of the bounding-sphere radius, and
re-encodes with meshopt. Texture bytes pass through untouched. The files in the
repo are its output: `electronics.glb` 1.8 MB, `radio.glb` 949 KB, and
`mandaapx.glb` (not in the pass) 99 KB. Run it against fresh output of the
command above, never over its own output, or it simplifies again.

Two choices worth keeping:

- **meshopt, not Draco.** The meshopt decoder is an ES module inside the
  `three` package (`three/addons/libs/meshopt_decoder.module.js`), so Vite
  bundles it. Draco's decoder is a wasm pair that would have to be copied into
  `public/` and kept in step with the `three` version by hand.
- **`--simplify false`.** An earlier pass simplified the board from 312k
  triangles to 16k, which cut it to 592 KB but visibly cheapened the one model
  that is meant to carry the opening chapter. Geometry is not where this page
  is expensive. The measured reduction lives in `optimize:models` instead,
  whose `0.0004` error keeps the board's silhouette at the size it is drawn
  (on the wide stage a chapter model fills at most 30% of the frame's width;
  `MODEL_MAX_*` in `ExperienceScene.jsx`). If a smaller build
  is ever needed, drop `--texture-size` to 1024 before simplifying further.

## Adding or replacing one

1. Re-encode with the command above. If it is heavy in geometry, add it to
   `TARGETS` in `scripts/optimize-models.mjs` and run `npm run optimize:models`.
2. **Measure it before positioning it**:
   `npx @gltf-transform/cli inspect public/models/<name>.glb` prints the scene
   bounding box. The axis with the smallest extent is the one currently
   pointing up — a model authored lying flat has a small Y, and needs
   `rotation: [90, 0, 0]` to stand up. A flat thing left lying down is
   invisible from this near-level camera, which is exactly how the board
   presented before it was corrected.
3. Point a `model` field at it in `src/features/about/domain/experience.js` and tune `rotation`,
   `scale` there, and add a `credit` if its licence asks for attribution. The
   components take no per-model knowledge. A procedural model instead gets a
   `builder` name, registered in `builders` in `models/models.js`.

Nothing needs a size or a position: `prepare()` in `src/features/about/models/models.js`
recentres every model on its bounding box and normalizes its longest side to
one world unit, and the scene decides what a world unit is worth at the current
window size.

## Materials

Chapter models are lit by three tinted directional lights **and a
`RoomEnvironment` probe**. The probe is not optional polish: the board's
material is `metalness: 1`, and a metal surface reflects its surroundings
rather than responding to direct light, so without an environment it renders
black — which on this background is indistinguishable from not loading at all.
The probe sits on `scene.environment` (`ExperienceScene.jsx`), so the
trophy's gold inherits it the same way the loaded models do; nothing sets a
per-material `envMap`.
