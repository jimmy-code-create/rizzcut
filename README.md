# RizzCut — a phone-first browser video editor

A from-scratch, framework-free video editor. One JSON file describes a project; a canvas plays it live; the browser exports it. No build step, no dependencies, no downloaded media.

**Status: phase 5 — a layered editing surface with a pro colour suite and an AI driver.** The timeline format, the 32-asset library, the player/exporter and the editing surface are built. This pass adds layer visibility, lock and solo; picture-in-picture overlays with a border, corners and shadow; drag and Shift-drag resize directly on the monitor; text outline, shadow and plate; a detailed HSV/hex/palette/eyedropper colour picker everywhere a colour is edited; audio import, 16 synthesized SFX, denoise (high-pass plus a real noise gate) and three-band EQ; frame timecode and frame stepping; and a catalogue of 45 GPU effects across blur, colour, distort, generate, key, stylize, transition and simulation groups. Under it sits the colourist's toolkit: a 33³ LUT grade with 17 controls, 21 looks, curves, wheels, HSL bands and scopes. Every feature is also a JSON operation, so an AI drives the editor through an MCP server, a CLI or `window.motionAI` without a special mode. Everything runs offline in the browser; the idea map is in [`docs/ROADMAP.md`](docs/ROADMAP.md) and the AI guide is [`docs/AI.md`](docs/AI.md).

## Run it

No install and no build step — it is static files and ES modules:

```bash
python3 -m http.server 3000      # then open http://localhost:3000
```

Or `./run.sh` on macOS/Linux, `run.cmd` on Windows. `node tools/check.mjs` runs the
static gate (module parse, JSON, asset refs, brand, manifest) and
`node tools/selftest.mjs` runs the unit checks.

## On a phone

Below 880 px (or on a coarse pointer) the editor switches to the RizzCut phone shell:
compact top bar, full-bleed monitor, docked timeline, a seven-button tool rail and
bottom sheets for media, inspector, menu and export. Hold a clip to lift it, swipe
the timeline to pan and pinch it to zoom. Landscape splits preview and timeline
side by side. The five-step tour runs on first visit; every guide is also
in **Help → Tutorials**. Install it from the browser menu — `manifest.json` and the
icons make it a standalone app.

## Deploy

Upload the static tree (`index.html`, `test.html`, `manifest.json`, `_headers`,
`css/`, `js/`, `assets/`, `examples/`, `schema/`, `docs/`) to any static host.
`_headers` carries the CSP, HSTS, X-Frame-Options and Referrer-Policy for hosts that
read it (Cloudflare Pages, Netlify); the meta CSP in `index.html` is the fallback.

Live preview: https://scratch-5r6m19-preview.freebuff.site

Rollback: every Sites deploy is kept — redeploy the previous build, or revert the
files and deploy again. There are no secrets, env vars, databases or migrations to
restore.

## Structure

```
.
├─ index.html                      # editor shell: menu bar, tool rail, bin, monitor, inspector, timeline
├─ test.html                       # dev harness: catalog checks, preset contact sheets, playable SFX
├─ css/
│  ├─ base.css                     # design tokens, reset, shared controls (buttons, inputs, ranges)
│  └─ editor.css                   # workstation layout, timeline, inspector, dialogs, narrow-screen drawers
├─ js/
│  ├─ main.js                      # boot and wiring: document → renderer/audio/panels, transport, export
│  ├─ test-page.js                 # logic behind test.html
│  ├─ project/
│  │  ├─ templates.js              # New Project options → valid timeline JSON for four starting points
│  │  ├─ media.js                  # device import, object URLs, relink, kind/duration probing
│  │  └─ doc.js                    # editable document: raw JSON, compiled model, selection, undo/redo
│  ├─ timeline/
│  │  ├─ validate.js               # strict loader: schema rules plus semantic rules a schema cannot state
│  │  ├─ model.js                  # compiles JSON into tracks/clips, samples keyframes, finds transitions
│  │  └─ library.js                # loads index.json and the 32 asset files, merges param defaults
│  ├─ render/
│  │  ├─ renderer.js               # draws one frame: content → key → effects → grade → mask → composite
│  │  ├─ gl-effects.js             # WebGL effect passes + the LUT grade pass, with a canvas fallback
│  │  ├─ effect-catalog.js         # 45 effects: ids, ranges, defaults, shader packing, validation
│  │  ├─ grade.js                  # 33³ LUT builder (grade, curves, wheels, HSL) and CSS fallback
│  │  ├─ looks.js                  # 21 named looks written as concrete colour values
│  │  ├─ motion.js                 # 15 motion presets written as keyframes
│  │  ├─ effects.js                # chroma key, shape masks, CSS grade fallback, vignette, grain
│  │  ├─ text.js                   # wrapping, alignment and eight text animation presets
│  │  └─ transitions.js            # eight transitions between two rendered layers
│  ├─ audio/
│  │  ├─ sfx.js                    # 16 synthesized effects from oscillators and filtered noise
│  │  └─ engine.js                 # renders SFX to buffers, schedules clips, feeds the export bus
│  ├─ export/
│  │  └─ mediarecorder.js          # canvas + audio capture to a WebM download
│  ├─ ai/
│  │  ├─ ops.js                    # the 35 operations: add, cut, look, grade, effects, curves, keyframe, captions
│  │  └─ bridge.js                 # window.rizzCut (alias window.motionAI), attached to the live document
│  └─ ui/
│     ├─ shell.js                  # menus, tool rail, drawers, status bar
│     ├─ icons.js                  # hand-drawn inline SVG icon set
│     ├─ media-panel.js            # project bin and searchable asset library
│     ├─ inspector.js              # project settings and clip property editors
│     ├─ project-dialog.js         # New Project dialog with a live renderer preview
│     ├─ export-dialog.js          # resolution / frame rate / bitrate before recording
│     ├─ captions-dialog.js        # SRT and WebVTT parsing into timed caption clips
│     ├─ transport.js              # playback clock and rAF loop
│     └─ timeline.js               # ruler, lanes, clips, drag/trim, effect badges, keyframe diamonds
├─ schema/
│  └─ timeline.schema.json         # strict JSON Schema (draft 2020-12) for a whole project
├─ docs/
│  ├─ TIMELINE.md                  # how to write a project: units, fields, rules, examples
│  ├─ BRIEF.md                     # the decisions this build is held to
│  ├─ PLAN.md                      # the steps and how each was verified
│  └─ ROADMAP.md                   # Phase 2 ideas: next moves and the ambitious bets
├─ examples/
│  ├─ 01-promo-16x9.json           # 10 s horizontal: three text beats, four SFX, keyframes
│  ├─ 02-reel-9x16.json            # 8 s vertical: glitch, whip, shape wipe, volume ramps
│  ├─ 03-motion-pack.json          # 12 s pack reel: eight new assets + generated backdrops
│  ├─ 04-effects-lab.json          # 12 s tour: chroma key, masks, blends, grading, crop, caption type
│  ├─ 05-ai-ops.json               # 16 s project written as 35 operations (and its generated result)
│  └─ 06-grading-lab.json          # 12 s colour suite: looks, effects, curves, wheels, HSL, motion
├─ assets/
│  ├─ library/
│  │  ├─ index.json                # catalog of all 32 starter assets
│  │  ├─ text/                     # eight text animations (four original, four new)
│  │  ├─ transitions/              # eight transitions (four original, four new)
│  │  └─ sfx/                      # 16 synthesized effects
│  └─ media/                       # generated SVG backdrops + your own footage/audio
├─ tools/
│  ├─ selftest.mjs                 # Node checks: library, examples, rejections, all 35 operations
│  ├─ check-templates.mjs          # Node checks: every New Project template/format/duration combination
│  ├─ ai-core.mjs                  # shared assistant: catalog, session project, save/load, contract
│  ├─ mcp.mjs                      # MCP server over stdio (13 tools, no dependencies)
│  └─ ai.mjs                       # CLI: contract, assets, new, apply, describe, validate, mcp
└─ README.md                       # this file
```

## Run it

ES modules need a server; there is nothing to install.

```bash
python3 -m http.server 3000
# open http://localhost:3000/index.html
```

`index.html` opens `examples/01-promo-16x9.json` immediately. Use **File → New project…** (Ctrl+N) to start from a template, **File → Open project JSON…** for a file that satisfies the schema, or **File → Save project JSON** to keep your edits.

## Use it

- **New project** — pick a template (empty sequence, title sequence, product promo, social reel), format (16:9 / 9:16), frame rate, duration, background and whether to include sound design. The preview is the real renderer drawing the sequence you are about to create.
- **Import** — press the drive button in the bin, **File → Import media…**, or drop files anywhere on the window. Video, photos and audio are read locally by the browser (they are never uploaded). Files that are already in the bin are skipped by name + size, unreadable files are named in the status bar, real durations are probed (including WebM written by MediaRecorder, which reports an infinite duration until it is scanned), and the first frame becomes a poster in the bin. Multiple files land one after another from the playhead, and the first is selected so its inspector is already open. Saved projects reference them as `local://<name>`, so reopening one offers a **Relink** button rather than drawing a blank.
- **Project bin** — lists media, then the clips on every track, and jumps to them. The **Library** tab is the 32-asset catalog with filters, parameter defaults and an apply action for the selected clip.
- **Inspector** — with nothing selected it edits project settings; with a clip selected it edits timing, text, colours, box, entrance animation, transition, sound parameters and transform. Colours open a detailed picker with hue/saturation/lightness sliders, hex, a 12-colour palette and the browser eyedropper. Text clips add **Text treatment** — outline, shadow and a rounded background plate — plus five one-click type treatments. Every visual clip adds **Overlay** (PIP, left split, custom rectangle, border, corners, shadow, opacity), **Crop, flip & rotate**, **Colour & filters** (21 looks, 18 sliders), **Tone curves**, **Colour wheels**, **HSL bands**, **Scopes**, **Effect stack** (add, reorder, mix and tune up to 8 of 45 GPU effects), **Motion graphics** (15 keyframe presets), **Mask**, **Background removal** and **Keyframes**. Video adds **Speed & motion**; audio adds **Denoise**, high-pass, gate and three-band EQ.
- **Keyframes** — pick a property, add a keyframe at the playhead, and every later edit of that property records a new keyframe there instead of changing the whole clip. Keyframes appear as diamonds on the clip.
- **Captions** — **File → Import captions (SRT/VTT)…** turns a subtitle file into styled text clips on their own Captions track. No speech recognition is involved, and nothing leaves the page.
- **Timeline** — click a clip to select; drag it sideways to retime it, or vertically onto another compatible track (text→text, video/image→video, audio→audio). A lifted clip highlights the destination lane and leaves a ghost at the landing spot; a full track refuses the drop and says so. Drag either edge to trim, double-click to jump to its start, and pinch with two fingers (or ⌘/Ctrl + scroll on a trackpad) to zoom around the point between your fingers. **Text** and **Sound** add clips at the playhead; **Split at playhead** cuts the selected clip. Audio clips that overlap are packed into stacked lanes. On phones the trim grips are slim bars with a wide invisible hit area, and a bin pick closes the drawer so the edit is visible.
- **Panels** — close the bin or inspector with their header button. On desktop **M** and **I** collapse and restore them, and **V** returns to the selection tool. On phones the same keys open the drawers.
- **Undo / redo** — every document change, including drags, is one history step.
- **Export** — choose full, 720p or 480p, a frame rate and a bitrate, then record the canvas and the audio bus for the project duration into a WebM (VP9 + Opus where supported).
- **Formats** — 16:9, 9:16, 1:1 and 4:5. Positions are normalized, so switching keeps the layout; `fit: "blur"` fills the frame with a blurred copy behind a contained clip.

## The colour suite

- **One LUT, everywhere.** Grade + curves + wheels + HSL are baked into a 33³ 3D LUT and sampled once per frame, so the preview, the scopes and the export agree and the grade costs the same whether you use one control or all 27.
- **Looks are values, not hidden state.** The 21 looks (Cinematic, Teal & orange, Noir, Bleach bypass, Warm film, Kodak 2383, Fuji 3510, Vintage, Matte, Punch, Vivid, Pastel, Cyberpunk, Neon, Infrared, Sepia, Day for night, Dream, VHS and Original) write real `grade`, `curves`, `wheels`, `hsl` and `effects` fields. The inspector shows exactly what changed and an AI can apply the same look by id.
- **Effect stack.** Up to 8 of 45 effects run in order before the grade, grouped as Blur & sharpen, Colour, Distort, Generate, Light, Keying, Stylize, Transition, Time, Retro, Simulation and Perspective. The catalogue includes directional and radial blur, auto levels, exposure, tint, gradient ramp, grid, lens flare, motion tile, cartoon, luma key, linear wipe, block dissolve, drop shadow, particle field, polar coordinates, magnify and echo. Each card has a mix and its own generated controls.
- **Tone curves and wheels.** Master/R/G/B curves are draggable splines; shadows, midtones and highlights each get a colour puck and a luma slider.
- **HSL bands.** Reds, yellows, greens, cyans, blues and magentas can be shifted in hue, saturation and lightness without touching the rest of the frame.
- **Scopes.** A live RGB histogram and a vectorscope sample the final composited frame, after the look.
- **Motion graphics.** 15 presets (push-in, pull-out, punch, drift, orbit, float, shake, spin, pop, slide-in, rise-in, bounce, whip, strobe, breathe) write ordinary keyframes, so they stay editable and survive a round-trip through JSON.

## Drive it with an AI

Every feature above is a JSON operation in `js/ai/ops.js` (35 of them), including
`setGrade`, `setEffects`, `addEffect`, `setCurves`, `setWheels`, `setHsl`,
`applyLook` and `motionPreset`. The same layer is exposed three ways, all
validated by the same contract:

```bash
# CLI
node tools/ai.mjs contract                       # operations + enums
node tools/ai.mjs apply examples/05-ai-ops.json --out my-project.json
node tools/ai.mjs describe my-project.json
node tools/ai.mjs validate my-project.json
```

```json
// MCP server (Claude Desktop, Cursor, any MCP client)
{ "mcpServers": { "motion": { "command": "node", "args": ["tools/mcp.mjs"] } } }
```

```js
// Browser, on the live document — undo and the inspector follow
motionAI.apply([{ op: 'addClip', track: 'titles', text: 'Hello', at: 0, duration: 2000 }])
motionAI.describe()
```

`get_contract` (MCP) or `node tools/ai.mjs contract` returns the whole
vocabulary. Operations are atomic: one bad step changes nothing and is reported
with its index. `docs/AI.md` is the guide.

## Test it

```bash
# 1. Library integrity, schema enums, six examples, rejected fixtures, effects, colour, captions, all operations
node tools/selftest.mjs          # 124 checks, exits non-zero on failure

# 2. Every template × format × frame rate × duration × sound option
node tools/check-templates.mjs   # 1440 timelines, all accepted by validateProject
```

```bash
# 3. The same examples against the JSON Schema itself
npx --yes ajv-cli@5 validate --spec=draft2020 \
  -s schema/timeline.schema.json \
  -d examples/01-promo-16x9.json \
  -d examples/02-reel-9x16.json \
  -d examples/03-motion-pack.json \
  -d examples/04-effects-lab.json \
  -d examples/05-ai-showcase.json \
  -d examples/06-grading-lab.json
```

In the browser:

- **index.html** — press Space; the hero pops in at 0.9 s, the typewriter runs at 3 s, the CTA zooms at 6 s, and the riser climbs under it. Scrub anywhere: the picture and the sound restart from that point.
- **test.html** — catalogue checks over the 32 asset files, a contact sheet of every text preset at 30 / 60 / 95 % of its window, every transition at its midpoint, and a button that synthesizes each of the 16 SFX. The file count in the repo is the proof that no audio sample exists.
- **index.html → File → Load example — Effect pack** — a 12 s reel that exercises all eight new text/transition assets, the four new sounds, and the generated image path.
- **index.html → File → Load example — Effects lab** — a 12 s tour where a chroma-keyed subject sits over generated backdrops, a shape mask and two blend modes share the screen, and one clip is cropped, flipped and graded.
- **index.html → File → Load example — AI showcase** — the 16 s project that `examples/05-ai-ops.json` builds operation by operation: four graded shots, a keyed subject, animated titles, captions and sound.
- **index.html → File → Load example — Colour suite** — the 12 s reel that `examples/06-grading-ops.json` builds with 35 operations: three graded backdrops, a keyed subject, glow, kaleidoscope, scanlines, curves, wheels, HSL, motion presets and glow on type. It is also the visual regression fixture for the effect and grade pipeline.

Verified in the browser: template previews, all four New Project templates, creating a 9:16 8 s social reel, adding/splitting/duplicating/deleting clips, inspector text edits and every text field, type presets, image transitions, audio fades and parameters, keyframe clearing, undo/redo, library asset application (including Word Cascade and Chime), drag clamping against a neighbour's transition allowance, all four new transition midpoints over generated backdrops, Save → Open round-trip, rejection of invalid JSON without dropping the open project, focus trapping in the New Project dialog, and a 12 s image + audio export (`motion-pack.webm`, 3.0 MB, `video/webm;codecs=vp9,opus`).

The colour pass was checked live in the browser: every look chip writes concrete grade/curves/wheels values; dragging a curve point writes `curves.master`; a wheel drag writes `wheels.shadows`; an HSL band writes `hsl.blues`; adding an effect creates a card and changes the frame; the original 24 effects were sampled and the new directional blur was checked in the 45-effect stack (kaleidoscope, invert, mirror, blur, posterize, duotone, edges, twirl and directional blur visibly change pixels); the scopes paint a real histogram and vectorscope; the colour-suite example renders with an upright title, a clean chroma key and no LUT artefacts; and import of the 12.1 s WebM plus a PNG shows real durations, posters and sequential placement.

Mobile was audited at 432, 390, 360 and 320 px including drawers, touch dragging, sticky library details and the New Project dialog. Not verified: audio was not monitored by ear, real iOS Safari was not available, and video import has been exercised with a generated WebM rather than camera footage.

## Audit pass

The editor is checked as a product, not only as a schema. Menus, panel collapse, every inspector section, timeline gestures, transport, zoom, snap, guides, mute, search/filter, asset application, all four project templates, file round-trip, invalid-file handling, export and the mobile drawers were exercised at desktop and phone widths. The audit found and fixed: library search leaking between tabs, image clips missing transition controls, unfriendly `bg-5` titles, silent parameter edits, off-screen asset details on phones, a bin drawer that stayed over the monitor after selection, missing touch-action on draggable clips, undersized phone controls, and keyboard focus escaping behind the New Project dialog.

## How it fits together

1. **Timeline JSON** is the only source of truth. [`docs/TIMELINE.md`](docs/TIMELINE.md) is the authoring reference; [`schema/timeline.schema.json`](schema/timeline.schema.json) is the machine contract; `js/timeline/validate.js` enforces both and adds the rules a schema cannot state (unique ids, clip bounds, overlaps, keyframe order, library parameter names).
2. **The editable document** (`js/project/doc.js`) holds the raw JSON, its compiled model, the current selection and an undo stack. Every UI action goes through it; it re-validates the edited JSON and refuses changes that would make the project illegal.
3. **The asset library** is 24 JSON files. Each declares its id, category, tags, mood, duration and editable parameters, and the timeline may only reference them by id. `js/render/text.js`, `js/render/transitions.js` and `js/audio/sfx.js` implement them.
4. **The player** compiles a project into tracks, draws one deterministic frame per `requestAnimationFrame`, renders each SFX once into an `AudioBuffer` so seeking is sample-exact, and records both streams with `MediaRecorder`.
5. **The look pipeline** runs on the GPU: chroma key on the 2D canvas, then the ordered effect stack, then one grade pass that samples a 33³ LUT built from grade + curves + wheels + HSL, then the mask and the composite. If WebGL is missing, the grade falls back to CSS filters and the effect stack is skipped rather than drawing a wrong frame.

## Rules this project holds itself to

- Plain HTML, CSS and JavaScript. No frameworks, no bundler, no runtime dependencies.
- Everything visual and audible is generated by our own code. No downloaded images, footage, fonts or samples.
- The JSON is the single source of truth: the renderer reads it, the validator refuses it when it is wrong, and the MCP server writes it.

## The second pack

**Text animations** — Pop In, Typewriter, Slide Up, Glitch, plus **Word Cascade**, **Tracking In**, **Focus Pull** and **Center Wipe**.

**Transitions** — Fade, Whip Pan, Zoom, Shape Wipe, plus **Push**, **Glitch Slice**, **Iris** and **Light Sweep**.

**Sounds** — Whoosh, Pop, Hit, Riser, plus **Click**, **Sub Drop**, **Shutter** and **Chime**. All are synthesized at play time.

**Type treatments** — Editorial, Brutalist, Terminal, Cinema and Signal live in the text inspector. They are editor presets, not timeline assets, so they never change the JSON contract.

**Generated backdrops** — eight abstract SVGs in `assets/media/` give the transition half of `03-motion-pack.json` a full-frame picture. They are authored in this repo, not downloaded.

## What is deliberately not here

- **AI features.** Auto captions by speech recognition, text-to-video, avatars, voice cloning, upscaling and AI background removal need a model or a hosted API. This build has none, by choice: every button that exists actually works offline. Timed subtitles are imported instead of guessed, and background removal is a real chroma key plus masks.
- **A backend.** Projects are JSON files and media lives in the browser session; there is no account, cloud storage or team library.
- **Non-realtime export.** `MediaRecorder` records in realtime, so a 12 s project takes 12 s. A WebCodecs path is the upgrade, not a promise.

The larger map — 3D camera, collaboration, an MCP authoring loop, a plugin API — is in [`docs/ROADMAP.md`](docs/ROADMAP.md).
