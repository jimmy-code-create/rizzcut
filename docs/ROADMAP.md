# Phase 2 roadmap — from editor to motion system

The current build is a real editing surface with a strict JSON contract. Phase 2 is not one feature; it is the set of moves that turn it into something a creator would choose over a template editor, and something an AI can drive without guessing.

Rules that do not change:

- Plain HTML, CSS and JavaScript. No framework, no bundler, no runtime dependency.
- Every visual and sound is generated in this repository. No downloaded media, fonts or samples.
- The timeline JSON stays the single source of truth. The renderer, exporter, validator and any future agent all read the same contract.
- A frame is a pure function of time. No accumulated canvas state, no `Math.random` in render paths.

## What has shipped

- 32 library assets: 8 text animations, 8 transitions, 16 synthesized sounds, each with metadata and editable parameters.
- Five type treatments in the text inspector.
- A deep-blue workstation theme, a denser timeline, effect badges and keyframe diamonds on clips.
- Eight generated SVG backdrops plus a generated green-screen subject.
- Device media import for video, photos and audio, with relinking, generated posters, real Recorder-WebM durations, dedupe and an honest offline card.
- Chroma key, shape masks, blend modes, crop, flip, speed ramps, freeze, reverse and audio detach.
- A 33³ LUT colour pipeline: 17 grade controls, 21 looks, per-channel curves, three colour wheels, six HSL bands, live histogram + vectorscope.
- An ordered stack of 24 GPU effects (blur, clarity, glow, light leak, duotone, halftone, kaleidoscope, glitch, VHS, scanlines and more) with per-effect mix.
- 15 motion presets that write ordinary keyframes.
- Keyframe authoring in the inspector; captions from SRT/VTT.
- Four canvas formats (16:9, 9:16, 1:1, 4:5) and export presets.
- Four capability reels: the 32-asset pack, the 12-second effects lab, the 16-second AI showcase and the 12-second colour suite.

## Next 10 moves

Ordered by what unlocks the most, not by what is easiest.

| Move | What it unlocks | Effort | Impact |
| --- | --- | --- | --- |
| **Keyframe lane editor** — draggable diamonds on the clip, curve handles, copy/paste easing | Keyframes can already be added, retimed and cleared from the inspector; a lane makes them directable by feel instead of by number. | 3–5 days | Very high |
| **IndexedDB media cache** — keep imported files across reloads | Import works and relinking is honest, but a saved project cannot reopen its footage by itself yet. | 2 days | High |
| **Multi-select + ripple/roll/slip** — marquee, shift-click, group move, ripple delete | Removes the one-clip-at-a-time ceiling. This is the difference between a demo and a cutting tool. | 5–7 days | Very high |
| **IndexedDB autosave + version history** — named snapshots, restore, crash recovery | Stops work disappearing. A JSON download is not persistence. Also makes risky edits safe. | 2 days | High |
| **Command palette** — Ctrl+K, fuzzy action/property search, recent commands | Exposes the growing action surface without adding more chrome. A pro-editor tell. | 1 day | Medium |
| **Text design depth** — stroke, shadow, per-word colour, background plate, text on a path | Makes titles look designed, not just typeset. Additive schema fields with defaults. | 4–6 days | High |
| **Mask pen tool + motion tracking** — draw points on the canvas, follow a subject across frames | Shape masks already composite; drawing them by hand and tracking them is what turns a mask into an editing tool. | 6–8 days | High |
| **Waveforms + audio ducking** — real peak display, music/SFX buses, auto-duck | Audio is currently bars without a picture. A waveform makes trimming sound practical. | 3–4 days | Medium |
| **Live library previews** — animated canvas per asset, scrub on hover | The pack is invisible until applied. Previews sell the motion and make the library usable. | 2 days | Medium |
| **WebCodecs export** — frame-accurate encode, faster than realtime, progress/cancel | Fixes the biggest quality/performance ceiling: realtime MediaRecorder. | 4–6 days | Very high |

Two more that are close behind: **beat detection + auto-cut** (1 week) and **motion blur / camera shake / grain** (3 days). The first makes music-driven edits feel intelligent; the second makes motion feel filmed instead of drawn.

## Crazy bets

These are deliberately larger. Each one changes what the product is, not just what it can do.

### 1. Node compositor with expressions

A second workspace where clips, text, shapes and effects are nodes. An expression field can read `time`, `clip.duration`, `index` and neighbours. This is the After Effects-shaped ambition: reusable motion rigs instead of per-clip settings. Risk: UI complexity and a second document model. Start with a read-only graph view of the existing track stack.

### 2. 3D camera and depth parallax

Give layers a `z` value, add a camera with position/rotation/focal length, and render with CSS 3D or WebGL. Text and backdrops separate in depth; a camera move becomes a single animation. Risk: WebGL renderer is a large rewrite; keep the 2D canvas as the fallback.

### 3. MCP director loop (server delivered)

`tools/mcp.mjs` now exposes the contract, the library, the operation layer, validation and save/load over stdio, and every rejection names the operation, the path and a fix. What is still missing from the loop: a rendered poster (needs a headless canvas) and a brief-to-storyboard step. An agent can already write a brief, apply operations, read `describe_project`, repair a rejected edit and save a valid project; it cannot yet see the frame it made.

### 4. Real-time collaboration rooms

Use a managed realtime service (Sites realtime or similar) for presence and operations. The document is already an immutable JSON with undo; send patches, not cursors over the whole file. Risk: conflicts on overlapping clip edits. Start read-only review rooms with timecode comments before live co-editing.

### 5. Template marketplace and remix links

A template is a JSON file plus a poster and tags. Remix opens an editable copy. Small projects can be compressed into a URL fragment, so sharing needs no account. Risk: curation and licensing; only generated assets ship.

### 6. Procedural asset generator

An in-app generator for backdrops, textures, gradients, grids, type layouts and sound beds. Parameters become a seed in the timeline, so the same JSON reproduces the asset. This extends the "no downloaded media" rule into a content engine. Risk: scope explosion; begin with five background families and a seed field.

### 7. Speech captions and silence removal

Captions already import from SRT/VTT onto their own track. The next step is browser speech recognition producing word timings directly, plus silence detection to trim dead air. Both run locally. Risk: browser support and accuracy; show confidence and let the user correct words.

### 8. Procedural music beds

A small Web Audio sequencer: tempo, key, chord progression, drum pattern, energy curve. The timeline stores a seed and arrangement, not an audio file. Ducking reacts to VO. Risk: musical quality; ship three strong beds rather than a full DAW.

### 9. Plugin API for effects and transitions

A plugin is a JS module exporting `render(ctx, from, to, p, params)` plus a metadata JSON. The library already isolates assets by id and params; this is the natural extension. Risk: determinism and security. Load only local, signed-by-the-user modules; no remote code.

### 10. Browser render farm

Split the timeline into chunks, render each in a Web Worker with `OffscreenCanvas`, encode with WebCodecs, then mux. The main thread only shows progress. Risk: audio/video muxing complexity; start with video-only chunks and a separate audio pass.

### Wild cards

- **Physics text** — spring solver for per-character motion; params instead of keyframes.
- **Audio-reactive layers** — FFT bands drive scale/position, with a deterministic analysis buffer.
- **3D type** — extrude glyphs into a canvas 3D projection, no WebGL required at first.
- **Timecode comments** — review notes pinned to frames, exported alongside JSON.
- **Timeline branches** — fork a project, compare two cuts side by side.
- **Prompt-to-storyboard** — an agent proposes three boards, each a mini timeline with posters.
- **Local LUT generator** — build a colour transform from four control points; no .cube downloads.
- **Touch timeline** — two-finger trim and pinch zoom for tablets.

## Three bets I would take next

1. **Keyframe lanes.** Every asset already animates and the colour suite gives the picture depth; what is still missing is a lane where diamonds can be dragged, eased and copied rather than typed into the inspector. This is the highest ratio of perceived power to schema change.
2. **A mask you can draw, and a tracker.** Import works and chroma key removes a screen, but a pen-tool mask plus motion tracking is the difference between a fixed vignette and rotoscoping a subject.
3. **MCP director loop.** The server, operations and self-repair errors exist. The missing half is seeing the picture: a poster render, then a brief-to-storyboard pass.

## Six-week shape

| Week | Work | Proof |
| --- | --- | --- |
| 1 | Keyframe lanes, point dragging, easing menu; autosave | Animate a title's scale/opacity without touching JSON; reload survives |
| 2 | Video thumbnails, source monitor, proxy handling for 4K | Cut a 30 s clip from imported footage; export a 10 s section |
| 3 | Multi-select, ripple delete, slip/roll; command palette | Ripple-delete three clips and keep audio in sync |
| 4 | Text design depth, live library previews | Build a designed lower third from presets only |
| 5 | Poster render + brief-to-storyboard on top of the delivered MCP tools | Agent writes a valid 8 s reel from a one-line brief |
| 6 | Pen-tool masks, tracking prototype, performance pass | A title masked by a moving shape, 60 fps preview |

## Scorecard

| Bet | Effort | Risk | Differentiation |
| --- | --- | --- | --- |
| Keyframes + curves | Medium | Low | Medium |
| Drawn masks + tracking | High | Medium | High |
| MCP director (server done, poster missing) | Medium | Medium | Very high |
| Node compositor | Very high | High | High |
| 3D camera | High | High | High |
| Collaboration | High | High | Medium |
| Marketplace | Medium | Medium | Medium |
| Procedural assets | Medium | Low | High |

## What not to do

- Do not add a framework to move faster. The no-build constraint is a feature, not nostalgia.
- Do not download stock footage or sample packs to make demos look better. The generated library is the identity.
- Do not let an AI write pixels or bypass the validator. It writes JSON; the same validator and renderer judge it.
- Do not add features that only work in one browser without a documented fallback. Canvas filter, MediaRecorder and WebCodecs all need graceful degradation.
- Do not confuse more panels with more power. The next wins are depth in the timeline and inspector, not more chrome.
