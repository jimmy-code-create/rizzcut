# Plan

Phase 2 only: the format, the library, the player and the editing surface, each testable on its own. The MCP server is phase 3.

## Step 1 — Timeline format (done)

| Task | How it was verified |
| --- | --- |
| `schema/timeline.schema.json` — draft 2020-12, strict, ms and normalized units | `npx ajv-cli@5 validate --spec=draft2020` accepts all three examples |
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
| `js/timeline/validate.js` — schema rules + eight semantic rules | All three examples accepted, nine bad fixtures rejected |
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
| `js/project/templates.js` — four starting points, two formats, five frame rates, any duration, background, optional sound | `node tools/check-templates.mjs`: all 720 combinations accepted by `validateProject` |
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

## Known limits

- Export is realtime capture (`MediaRecorder`), so a 10 s project takes 10 s to record and its quality is whatever the browser encodes. A WebCodecs path would be faster than realtime and is the natural upgrade.
- Video and image clips are implemented (`fit`, `trimStart`, `speed`, `transform`). The image path is now exercised by the generated SVG backdrops; video is still untested because no footage exists in the repo.
- Canvas resolution is fixed by aspect: 16:9 is 1920×1080 and 9:16 is 1080×1920. There is no custom resolution option.
- Keyframes are read and preserved, and the inspector can clear them, but there is no keyframe editor; new keyframes are authored in JSON.
- The editing surface has no multi-select, track reordering, collapsing or nesting. Audio clip overlaps are packed into stacked lanes rather than separate tracks.
- Undo history is in-memory only; saving writes a JSON download and does not persist to local storage.
- Audio was not listened to during verification; export success is measured by file type and size, not by ear. A 12 s image + audio export produced `motion-pack.webm`, 3.0 MB, `video/webm;codecs=vp9,opus`.
- Real iOS Safari was not available; mobile checks used Chromium layouts and CDP touch events at 432/390/360/320 px.

## Checkpoints that call Convio `next_stage`

Design · Scaffold · Build features · Test thoroughly · Ship (optional static deploy).
