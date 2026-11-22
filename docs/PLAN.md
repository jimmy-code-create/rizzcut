# Plan

Phases 2–4: the format, the library, the player, the editing surface, the AI layer and the colour suite, each testable on its own.

## Step 1 — Timeline format (done)

| Task | How it was verified |
| --- | --- |
| `schema/timeline.schema.json` — draft 2020-12, strict, ms and normalized units | `npx ajv-cli@5 validate --spec=draft2020` accepts all six examples |
| `docs/TIMELINE.md` — field tables, eight semantic rules, authoring steps | Rules match what `js/timeline/validate.js` enforces |
| Two example projects: 16:9 promo, 9:16 reel | Both validate; `node tools/selftest.mjs` re-checks them on every run |
| Proof that the format rejects bad input | Nine injected mistakes are rejected with path-level messages |

## Step 2 — Asset library (done)

| Task | How it was verified |
| --- | --- |
| `assets/library/index.json` — id, name, category, tags, mood, duration, file | Loads in the app; every `asset.id` in the schema enums resolves to a file |
| Initial metadata JSONs under `text/` (eight today) | Each matches its catalog entry field by field (`tools/selftest.mjs`) |
| Initial metadata JSONs under `transitions/` (eight today) | Same, and defaults sit inside their declared ranges |
| Initial metadata JSONs under `sfx/` (eight today) | Same, plus a documented node recipe and default length |
| `js/audio/sfx.js` — whoosh, pop, hit, riser | `test.html` synthesizes each one through `OfflineAudioContext` and plays it; the repo contains no audio files |
| `js/render/text.js` + `js/render/transitions.js` | `test.html` renders every preset at three points of its window and every transition at its midpoint; all 129 checks pass |

## Step 3 — Player and renderer (done)

| Task | How it was verified |
| --- | --- |
| `js/timeline/validate.js` — schema rules + ten semantic rules | All examples accepted, nine bad fixtures rejected |
| `js/timeline/model.js` — compiled tracks, keyframe sampling, transition lookup | Drives the renderer and the audio scheduler from one model |
| `js/render/renderer.js` — deterministic frame at `t` | Same `t` twice draws the same pixels (no `Math.random` in render paths; glitch jitter is a hash of local time) |
| `js/audio/engine.js` — SFX rendered to buffers, clips scheduled against `AudioContext` time | Seeking restarts playback from the new time; risers stretch to their clip length |
| `js/ui/timeline.js` + `transport.js` — ruler, clip bars, playhead, seek | Click and drag seek; playhead, timecode and canvas agree |
| `index.html` — opens a project with no build step | Loads `01-promo-16x9.json` and `02-reel-9x16.json` in the browser, valid, 1920×1080 and 1080×1920 |
| Export | A real 10 s export produced `promo-aurora.webm`, 1.4 MB, `video/webm;codecs=vp9,opus` |

## Step 4 — Editing surface (done)

| Task | How it was verified |
| --- | --- |
| Workstation UI: menu bar, tool rail, project bin, monitor, inspector, timeline dock | Loads `01-promo-16x9.json` with no console errors; renders at 1440 px and at 432 px with panel drawers |
| `js/project/templates.js` — four starting points, four formats, five frame rates, any duration, background, optional sound | `node tools/check-templates.mjs`: all 1440 combinations accepted by `validateProject` |
| `js/project/doc.js` — validated edits, selection, undo/redo | Text edit updated the timeline, bin and inspector atomically; undo reverted it, redo reapplied it, toolbar and menu both work |
| New Project dialog with a live renderer preview | Created a 9:16 8 s social reel; canvas became 1080×1920, 9 clips, 2 tracks, validator clean |
| Timeline drag, trim, split, add, delete, duplicate | Drag clamped to the next clip's transition allowance (start 500 ms, not 1000 ms); split produced `hero` + `hero-b-1`; two titles added to an empty 5 s sequence fit on one track |
| Inspector: project settings and clip properties | Renamed, changed format, timing, text, font, colour, animation parameters, transition and sound parameters through the form controls |
| Asset library apply | Applied Shape Wipe as a transition to the selected title; three transition-marked clips |
| Export wiring | A 5 s project downloaded `scratch.webm`, 141 KB, `video/webm;codecs=vp9,opus` |

## Step 5 — Second asset pack, type presets, bolder shell (done)

| Task | How it was verified |
| --- | --- |
| Grow the catalog from 12 to 24: 8 text animations, 8 transitions, 8 synthesized sounds | `node tools/selftest.mjs`: 69 passes, 24 ids resolve in both the catalog and schema enums |
| Implement the four new text animations | Word Cascade, Tracking In, Focus Pull and Center Wipe render at 30 / 60 / 95 % in `test.html`; all 129 checks pass |
| Implement the four new transitions | Push, Glitch Slice, Iris and Light Sweep render at midpoint; verified in `03-motion-pack.json` at 6.2 s, 7.8 s, 9.4 s and 10.8 s |
| Add five type treatments to the text inspector | Clicking Brutalist changed the font, weight, colour and leading, updated the timeline, and undid cleanly |
| Bolder workstation theme | Vermilion accent, 36 px menu bar, uppercase panel tabs, patterned monitor, larger timecode, 42 px tool rail, tighter panel hierarchy |
| Generate backdrops and exercise the image path | Eight SVG backdrops in `assets/media`; example 03 is 3 tracks / 24 clips and validates with zero warnings |
| Fix first-paint media decode and the image draw origin | Backdrops fill the frame at every transition midpoint instead of appearing in one quadrant or blank |
| Make the opening poster frame agree with the playhead | Opening a project shows 00:00.600 on the clock and the same frame on canvas; first Play starts from zero |
| Write the Phase 2 idea map | `docs/ROADMAP.md` with next moves, crazy bets, effort/risk and three recommended bets |

## Step 6 — Full desktop and phone audit (done)

| Task | How it was verified |
| --- | --- |
| Exercise every menu and panel action | File/Edit/Clip/View/Help items, panel collapse on desktop, drawers on phones, keyboard shortcuts including V/M/I |
| Exercise every inspector group | Project settings, text content/style/box, entrance and transition parameters, image source/transform, audio level/fades, keyframe clearing |
| Exercise the timeline | Select, move, trim, split, duplicate, delete, mute, snap, zoom, guides, lane seek and double-click seek |
| Exercise project lifecycle | All four templates, Save → Open round-trip, invalid JSON leaves the open project intact, export |
| Audit narrow layouts | 432 / 390 / 360 / 320 px: no horizontal overflow, top bar fits, drawer geometry, sticky detail sheet, dialog footer, touch drag |
| Fix search leaking between tabs | Switching Project ↔ Library clears the query and shows the full list |
| Fix missing image transitions | `bg-5` now shows Push in the inspector; applying Light Sweep updates it and its Angle reports “Transition parameter changed” |
| Fix off-screen library details | Detail sheet is the first/sticky child of the scroll area and is visible on a 390 px phone; filters close stale details |
| Fix mobile drawer flow | Selecting a bin clip closes the drawer; clip handles are 10 px, key controls 28–34 px, labels shrink to 112 px |
| Fix unnamed icon buttons | Add Text/Sound and mute now have explicit accessible names |
| Fix modal focus escape | Tab cycles inside New Project; Escape closes and restores focus to the opener |

## Step 7 — Full editing surface (done)

| Task | How it was verified |
| --- | --- |
| Import device media | Generated a PNG and a recorded WebM in the page, dropped both through the real file input: bin lists them, they land on the timeline, and the preview draws them |
| Relink and offline media | Opened a project whose `src` is `local://holiday.mp4`: the canvas draws a MEDIA OFFLINE card, the bin marks the item offline and offers Relink |
| Chroma key | Effects-lab example: sampled the canvas and found zero green pixels left on a keyed subject over generated backdrops |
| Masks and blend | Left-half mask on a backdrop changed the right-half pixels from 34 to 11 mean luma while the left stayed at 28; `screen` and `soft-light` clips render against lower tracks |
| Colour, crop, flip | Applied Warm film and crop/flip presets; validator accepts them and the renderer draws the cropped, graded result |
| Speed, freeze, reverse | Imported a video, set 2×, split with Freeze frame and set Reverse: clip count and effect badges update and the renderer seeks to the computed source time |
| Keyframe authoring | Added a keyframe at the playhead, confirmed the diamond appears on the clip and the list shows its time and value |
| Caption import | Pasted a three-cue SRT: dialog reports 3 cues, importing creates a Captions track with three timed text clips |
| Captions parser correctness | `tools/selftest.mjs` parses SRT and WebVTT fixtures, including cue settings and hour timestamps |
| Export presets | Exported the promo at 480p / Small: `promo-aurora.webm`, 0.8 MB, `video/webm;codecs=vp9,opus` |
| Four canvas formats | `tools/check-templates.mjs` builds 1440 template combinations across 16:9, 9:16, 1:1 and 4:5, all valid |
| Blue workstation theme | Full token pass plus hardcoded colours; audited at 1440 px and 432/390 px with no horizontal overflow |

## Step 8 — The AI surface (done)

| Task | How it was verified |
| --- | --- |
| One operation vocabulary | `js/ai/ops.js` holds 35 operations and `OPERATIONS` metadata; the self-test runs one of every kind and fails if any documented operation is missing a handler |
| Atomic, attributed edits | The self-test applies an overlapping clip and asserts `ok: false`, `errors[0].op === 0`, a “busy” message and an unchanged project |
| CLI | `node tools/ai.mjs apply examples/05-ai-ops.json --out …` builds the 16 s showcase; `describe` and `validate` read it back; exit code 1 on failure |
| MCP server | A real stdio client session: `initialize` → 13 tools → `new_project` (1:1) → `apply_operations` (media + clip + mask/grade) → `describe_project` → an unknown op returning `isError` → `save_project` writing 793 bytes |
| Browser bridge | `window.motionAI` on the live app: applied a track + clip (15 → 16 clips), refused an overlapping clip with the operation index, undid back to 15 |
| A project built only from operations | `examples/05-ai-ops.json` (35 operations) generates `examples/05-ai-showcase.json`; the self-test asserts the two are byte-identical and the editor loads the result with 15 clips and zero warnings |
| Docs that cannot drift | `docs/AI.md` and the MCP tool descriptions are derived from the same `OPERATIONS` list the handlers implement |

## Step 9 — Colour suite, effect stack, motion presets, better import (done)

| Task | How it was verified |
| --- | --- |
| 33³ LUT grade with 17 controls | `tools/selftest.mjs` builds the LUT and asserts identity at neutral, monochrome at saturation −1 and real hue rotation; the browser test applied each look and sampled the frame |
| Named looks that write real values | 21 look chips exist; clicking Teal & orange wrote `grade`, `wheels` and `contrast` into the clip JSON and the inspector showed the same numbers |
| Ordered effect stack (24 effects, 8 max) | Added halftone through the UI, reordered and removed cards; every effect was applied to the lab clip and sampled for a changed frame; unknown ids and out-of-range params are rejected by the validator |
| Curves, wheels, HSL | Dragged a master curve point (wrote `curves.master`), a shadows puck (wrote `wheels.shadows`), and the blues band (wrote `hsl.blues.h`); all edits undid cleanly |
| Scopes | RGB histogram and vectorscope sample the composited monitor; the histogram showed 61 distinct colours and the vectorscope real points on the effects lab |
| Motion presets | 15 presets write keyframes; Push in wrote `scale` 1 → 1.12 and the clip animates without a new contract field |
| Better import | Imported the 12.1 s WebM and a 1440×940 PNG together: real durations and resolutions in the bin, generated posters, dedupe by name + size, sequential placement from the playhead, one summary in the status bar |
| WebGL correctness | Fixed two first-frame bugs found by the browser pass: a new LUT was uploaded onto the source texture unit (the LUT atlas showed as a rainbow) and effect passes stored vertically flipped frames. The colour-suite example now renders with an upright title, clean key and correct grade |
| AI coverage | 9 new operations (35 total) cover grade, effects, curves, wheels, HSL, looks and motion presets; `examples/06-grading-ops.json` reproduces `examples/06-grading-lab.json` byte for byte in the self-test |
| Documentation | `README`, `docs/TIMELINE.md` and `docs/AI.md` describe the new fields and operations; AJV validates all six examples against the rewritten schema |

## Known limits

- Export is realtime capture (`MediaRecorder`), so a 10 s project takes 10 s to record and its quality is whatever the browser encodes. A WebCodecs path would be faster than realtime and is the natural upgrade.
- Video import is exercised with a clip recorded in the page by `MediaRecorder` (including the infinite-duration WebM case), not with real camera footage. Codec support still depends on what the browser can decode.
- Reversed video is stepped frame by frame rather than played smoothly, because Chromium cannot play a video backwards. Export and scrubbing are exact; live playback of a reversed clip is not smooth.
- Chroma key processes pixels at half the canvas resolution: full 1080p keying is roughly ten times slower and would not hold 30 fps in JavaScript. Edges are scaled back up, so fine hair detail is soft.
- Masks are shapes only. There is no pen-tool mask editor and no motion tracking; polygon points are edited in JSON, not on the canvas.
- Keyframes are per property and authored in the inspector or JSON. There is no bezier curve editor and no keyframe lane with draggable points.
- Canvas resolution follows the aspect preset (1920×1080, 1080×1920, 1080×1080, 1080×1350). Export can scale down but there is no custom resolution.
- Imported media lives in the browser session. The JSON references `local://<name>` and needs a relink after reopening; there is no IndexedDB cache yet.
- No AI *model* runs here: no speech-to-text, no generative video, no learned background removal. Captions are imported and keying is a real chroma key, by design. What ships is the AI *control surface*: operations, MCP, CLI and an in-page API.
- Effects and the LUT grade need WebGL. When it is unavailable the grade falls back to CSS filters and the effect stack is skipped (documented and surfaced by `lookAvailable`); there is no CPU implementation of the 24 effects.
- The tone-curve editor is a spline with draggable points, not a full bezier/keyframe curve editor; the curve points live per channel on the clip, not in a keyframe lane.
- An agent can edit and validate but not encode: video export still happens in the browser, because the canvas, WebAudio graph and MediaRecorder live there. `export_plan` states this rather than pretending.
- The editing surface has no multi-select, track reordering, collapsing or nesting. Audio clip overlaps are packed into stacked lanes rather than separate tracks.
- Undo history is in-memory only; saving writes a JSON download and does not persist to local storage.
- Audio was not listened to during verification; export success is measured by file type and size, not by ear. A 12 s image + audio export produced `motion-pack.webm`, 3.0 MB, `video/webm;codecs=vp9,opus`.
- Real iOS Safari was not available; mobile checks used Chromium layouts and CDP touch events at 432/390/360/320 px.

## Checkpoints that call Convio `next_stage`

Design · Scaffold · Build features · Test thoroughly · Ship (optional static deploy).
