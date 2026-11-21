# Phase 2 roadmap — from editor to motion system

The current build is a real editing surface with a strict JSON contract. Phase 2 is not one feature; it is the set of moves that turn it into something a creator would choose over a template editor, and something an AI can drive without guessing.

Rules that do not change:

- Plain HTML, CSS and JavaScript. No framework, no bundler, no runtime dependency.
- Every visual and sound is generated in this repository. No downloaded media, fonts or samples.
- The timeline JSON stays the single source of truth. The renderer, exporter, validator and any future agent all read the same contract.
- A frame is a pure function of time. No accumulated canvas state, no `Math.random` in render paths.

## What phase 2 already shipped

- 24 library assets: 8 text animations, 8 transitions, 8 synthesized sounds, each with metadata and editable parameters.
- Five type treatments in the text inspector.
- A bolder workstation theme and a denser timeline.
- Eight generated SVG backdrops, which also exercised the image path and exposed two real renderer bugs (decode timing and a centre-origin offset).
- A 12-second capability reel that shows all eight new text/transition assets and all four new sounds.

## Next 10 moves

Ordered by what unlocks the most, not by what is easiest.

| Move | What it unlocks | Effort | Impact |
| --- | --- | --- | --- |
| **Keyframe editor** — property lanes in the timeline, draggable points, curve handles, Copy/Paste easing | Makes every existing transform, opacity and volume field actually directable. Turns the inspector from a form into an animation tool. | 3–5 days | Very high |
| **Media import** — drag files in, thumbnail/probe metadata, object URLs, proxy notes | The largest missing workflow. The image path already works; video needs a bin, a drop target and source metadata. | 2–3 days | Very high |
| **Multi-select + ripple/roll/slip** — marquee, shift-click, group move, ripple delete | Removes the one-clip-at-a-time ceiling. This is the difference between a demo and a cutting tool. | 5–7 days | Very high |
| **IndexedDB autosave + version history** — named snapshots, restore, crash recovery | Stops work disappearing. A JSON download is not persistence. Also makes risky edits safe. | 2 days | High |
| **Command palette** — Ctrl+K, fuzzy action/property search, recent commands | Exposes the growing action surface without adding more chrome. A pro-editor tell. | 1 day | Medium |
| **Text design depth** — stroke, shadow, per-word colour, background plate, text on a path | Makes titles look designed, not just typeset. Additive schema fields with defaults. | 4–6 days | High |
| **Masks and shape layers** — rectangles, ellipses, free paths; track mattes | Unlocks real compositing and makes transitions/backdrops far more expressive. Needs a new clip type and UI. | 6–8 days | High |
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

### 3. MCP director loop

The Phase 3 server exposes `get_schema`, `search_library`, `validate_project` and `render_poster`. An agent writes a brief, gets a validated timeline and a poster, then iterates. Add `explain_rejection` so the model can repair its own JSON. This is the reason the format exists. Risk: the loop needs good tool descriptions and rate limits; the model must never receive a blank error.

### 4. Real-time collaboration rooms

Use a managed realtime service (Sites realtime or similar) for presence and operations. The document is already an immutable JSON with undo; send patches, not cursors over the whole file. Risk: conflicts on overlapping clip edits. Start read-only review rooms with timecode comments before live co-editing.

### 5. Template marketplace and remix links

A template is a JSON file plus a poster and tags. Remix opens an editable copy. Small projects can be compressed into a URL fragment, so sharing needs no account. Risk: curation and licensing; only generated assets ship.

### 6. Procedural asset generator

An in-app generator for backdrops, textures, gradients, grids, type layouts and sound beds. Parameters become a seed in the timeline, so the same JSON reproduces the asset. This extends the "no downloaded media" rule into a content engine. Risk: scope explosion; begin with five background families and a seed field.

### 7. Auto-captions and silence removal

Browser speech recognition produces word timings; a caption track is generated as text clips. Silence detection trims dead air. Both run locally. Risk: browser support and accuracy; show confidence and let the user correct words.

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

1. **Keyframes + curves.** Every asset already animates; the user cannot direct the result. This is the highest ratio of perceived power to schema change, and it makes the existing library feel twice as large.
2. **Media import + a real bin.** Without footage the editor is a motion-title tool. Import unlocks the actual use case and exercises the video path that is already modelled but untested.
3. **MCP director loop.** The format, validator and library were designed for an agent. Proving that loop is the differentiator no template editor has.

## Six-week shape

| Week | Work | Proof |
| --- | --- | --- |
| 1 | Keyframe lanes, point dragging, easing menu; autosave | Animate a title's scale/opacity without touching JSON; reload survives |
| 2 | Media drop, probe, thumbnails, video playback sync | Cut a 30 s clip from imported footage; export a 10 s section |
| 3 | Multi-select, ripple delete, slip/roll; command palette | Ripple-delete three clips and keep audio in sync |
| 4 | Text design depth, live library previews | Build a designed lower third from presets only |
| 5 | MCP read tools + poster render + rejection explanations | Agent writes a valid 8 s reel from a one-line brief |
| 6 | Mask layer prototype, polish, performance pass | A title masked by a moving shape, 60 fps preview |

## Scorecard

| Bet | Effort | Risk | Differentiation |
| --- | --- | --- | --- |
| Keyframes + curves | Medium | Low | Medium |
| Media import | Medium | Medium | Low (table stakes) |
| MCP director | Medium | Medium | Very high |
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
