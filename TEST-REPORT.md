# RizzCut: test report

Date: 22 November 2026
Build: `index.html` + 33 ES modules + 2 stylesheets + 5 icons, no dependencies.
Browser: Chromium (Playwright, cloud browser, sandbox 390×844 / 1440×900).

## Automated runs

| Command | Result |
|---|---|
| `node tools/check.mjs` | ✓ 105 checks — every module parses, every JSON valid, every `index.html` asset resolves, no "Motion" brand copy, manifest icons present |
| `node tools/selftest.mjs` | ✓ all library / caption / schema checks passed |
| Playwright phone assertions (390×844) | ✓ 16 / 16 |
| axe-core 4.10.2, phone (390×844) | ✓ 0 violations |
| axe-core 4.10.2, desktop (1440×900) | ✓ 0 violations |
| Responsive sweep 360 / 390 / 428 / 768 / 1024 / 1440 / 1920 | ✓ no horizontal overflow at any width; shell switches at 880 px |
| Navigation timing | DOMContentLoaded 388 ms, load 391 ms, 71 requests |
| gitleaks 8.28 (`dir .`) | ✓ no leaks |

### The 16 phone assertions

phone shell active · no horizontal overflow · rail has 7 buttons · rail fits the
viewport · no vertical overflow · clip tap selects · split adds a clip (7 → 8) ·
text tool adds a clip (8 → 9) · audio opens the media sheet · library tab active ·
captions sheet opens · export sheet open · export chips fit the width · manifest
loads · tutorials gallery lists six guides · a guide starts the tour.

## Fixed during testing

| Found | Fix |
|---|---|
| Tour card slid off the top when the spotlight was a tall target (the monitor) | Placement now measures space above and below and docks above the tool rail when neither fits |
| Timeline header overflowed at 320 px | Zoom slider and meta text hidden under 400 px; header `scrollWidth == clientWidth == 320` |
| Landscape left the monitor a 20 px strip | Landscape switches to two columns: preview left, timeline right |
| Ruler labels at 3.66:1 and six faint labels at 3.73:1 (axe serious) | `--faint` / `--dim` raised; `.tl__tick` set to `--muted`; axe now 0 |
| `landmark-one-main` / `region` | `<div class="app">` became `<main class="app">`, the `h1` moved inside it |
| Toast covered the timeline on phones | Anchored under the top bar instead |
| Sheet close button showed a focus ring on touch open | Focus moves to the sheet itself; ring only on keyboard focus |
| Legacy blue-era hex values (scrollbars, hovers, inputs) fought the new palette | 140+ literals migrated to tokens (`--ink-*`, `--line-*`, `--accent`); sloplint colour-literal count 267 → 173 |

## Not run / open

- **Firefox and WebKit** — no engines in this workspace. The app uses standard
  CSS (`dvh`, `env()`, `touch-action`) with fallbacks; not verified there.
- **Lighthouse and OWASP ZAP** — need Chrome/docker; run against the deployed
  origin. `_headers` supplies what they check.
- **Real hardware** — sticky hover, tap highlight, notch insets and the software
  keyboard are coded to spec but can only be confirmed on a phone.
- **sloplint (hallmark)** — 173 Floor findings remain, dominated by legacy colour
  literals (rule 48) and small-caps label typography (rule 67) in the dense
  timeline chrome. Kept with reason: this is an editor, not a marketing page, and
  the visible contrast now passes axe. Migration is mechanical and tracked.
- **Manifest 403 on the `*.style.dev` preview proxy** — the proxy refuses the
  manifest request while `fetch('manifest.json')` from the app succeeds; install
  works on a normal origin. Re-check after the Sites deploy.

## Journeys verified by screenshot

Editor phone, editor desktop, media sheet, inspector sheet, menu sheet, export
sheet, tutorials gallery, tour steps 1/2/3/5, landscape split, 320/360/390 widths.

## Round 2 — mobile inspector (CapCut-style)

Reported on a real phone: inspector sheet was a wall of raw millisecond inputs, timeline track labels
collapsed to bare numbers, oversized white handles, and a giant yellow pill over the canvas.

Causes found and fixed:

| Symptom | Cause | Fix |
| --- | --- | --- |
| Giant rounded pill over the preview, no tour card | `.rc-toast` had an inline `bottom` plus a CSS `top`, so the fixed toast stretched to ~700 px | Removed the inline offset (`js/ui/mobile.js`), capped the toast (auto height, 32dvh, 16 px radius) |
| Inspector unusable on touch | Desktop inspector form reused inside a bottom sheet | New `js/ui/quick-edit.js`: context bar replaces the rail when a clip is selected, panels with large sliders, preset chips, colour swatches and a toggle kicker |
| Text size slider wrote invalid values | `style.size` is a fraction of canvas height (0.02–0.35), UI wrote pixels | Slider now speaks "% of frame" and clamps to 0.02–0.35 |
| Track labels unreadable | 56 px label column | 112 px label column, track count/flag hidden on phones |
| Oversized handle pills on every clip | Always-on trim handles | 9 px handles, only on the selected clip |
| Tour opening on a phone first run | Auto-start on all devices | Auto-start desktop-only; phones reach it from Learn → Tutorials |

Verified on the deployed preview at 390×844 (fresh browser context, no cache): no tour overlay, toast 55 px,
selecting a clip swaps the rail for the 7-button context bar (bar fits, no horizontal overflow), Style panel
reports "20% of frame" and writes a valid fraction, Volume/Fade panels render sliders and presets, rail returns
on deselect, zero page errors. `node tools/check.mjs` 106/106.

Not verified: real iOS/Android hardware, Safari/Firefox, and the video-clip branch of the context bar
(the bundled examples contain text and audio clips only).

## Round 3 — dragging

Every drag surface was reworked so gestures feel deliberate instead of jumpy.

| Surface | Before | Now |
| --- | --- | --- |
| Timeline clip (mouse) | Moved on the first pixel, so a click could nudge a clip | 3 px threshold, then a lifted card with shadow, live time readout and an edge guide when it snaps |
| Timeline clip (touch) | `touch-action: none` meant a swipe over a clip dragged it and the timeline could not pan | Horizontal pans stay native; a 220 ms hold picks the clip up (with haptic tick) and blocks the scroller only once the drag is real |
| Trim handles | 6–9 px target, easy to miss, easy to hit by accident | Visual stays 6–9 px but the hit area is ~26 px; on phones the handles only accept touches on the selected clip |
| Long drags | Stopped at the viewport edge | The timeline auto-scrolls within 56 px of an edge and the clip follows the content under the finger |
| Ruler scrub | Worked only while the pointer stayed on the ruler | Pointer capture keeps scrubbing when the finger slides off; `touch-action: none` stops the page stealing it |
| Layer on the monitor | Any touch that started a drag moved the layer immediately, and the browser cancelled the gesture mid-drag | 3 px (mouse) / 7 px (finger) threshold, `touch-action: none` on the canvas, and two fingers pinch to scale (clamped 0.05×–4×), overlay or transform |
| Sheets | Only the 22 px grabber could dismiss, and only by distance | Grabber or header drags, 1:1 tracking, upward rubber band, backdrop fades with the sheet, fast flick dismisses at 0.65 px/ms or 96 px |
| Quick-edit sliders | Vertical scroll could steal a slider drag | `touch-action: none` on the range inputs |

Verified with CDP touch events at 390×844 and mouse at 1200×820:

- swipe across a clip pans the timeline (scrollLeft 0 → 145) and leaves the clip's `start` untouched;
- 220 ms hold lifts the clip, 5 moves move `start` 0 → 1400, release commits one undo step;
- mouse drag moves a clip 0 → 500 and a trim drag changes duration 2400 → 2000;
- auto-scroll ran during a 24-step drag (scrollLeft 105) and the clip followed to 8800;
- the snap guide appeared while dragging near another clip edge;
- canvas drag moved the layer to x 0.13 / y −0.12 and a two-finger pinch took scale 1 → 3.56;
- a sheet header dragged 72 px stayed open, 130 px closed it with the transform reset.

Not verified: real iOS/Android hardware, Safari/Firefox, and multi-touch on a physical trackpad.

## Round 4 — track-to-track drag, pinch zoom, and the stacking pass

Reported with three phone screenshots: clips and the ruler disagreed, the selected
clip's handles covered its label, the action bar sat over the bottom of the timeline,
and track rows looked tangled.

| Symptom | Cause | Fix |
| --- | --- | --- |
| Clips sat ~24 px left of the ruler ticks | CSS used a 112 px gutter on phones, JS hard-coded 136 px and wrote its own variable | One `--tl-label` token (112 px phones / 172 px desktop); the view reads it back from computed style. Ruler, clips, snap line, playhead and drag tip all use the same value |
| Timeline cut off behind the action bar | The context bar is fixed, the rail is in layout; selecting a clip removed 64 px of rail but reserved nothing for the 66 px bar | `--bottom-bar` reserves the bar's exact height on `.app` when `rc-has-selection` is set; dock bottom now meets bar top at 0 px |
| Playhead/snap line drew over the sticky track names | Timeline z-index values were ad hoc (playhead 8 above labels 4) | Documented stacking scale in `base.css`; labels 20, ruler 22, corner 24, drag 30 all sit above clips 10 / playhead 16. Sheets 90, toast 95, dialogs 200, menus 300 |
| White trim pills covered the clip text | 10 px white handles on the selected clip | 4 px accent grips inset from the edges with the existing ~24 px invisible hit area; still only on the selected clip |
| Nothing happened when a clip was dragged onto another track | No vertical drag path or document operation | `moveClipToTrack()` in the document (same-type tracks, lock checks, nudge to the first gap, one undo step) and a drag state machine with a 16 px vertical dead zone, destination-lane highlight, landing ghost, target-aware snapping and explicit refusal for wrong-type or full tracks |
| No timeline zoom on a phone | Only the ± buttons and the px/s slider | Two-finger pinch scales every lane and the ruler live around the point between the fingers; release rebuilds once at 20–320 px/s and restores the focal time under the fingers. Ctrl/⌘ + wheel does the same for trackpads, and pinch cancels a clip drag or ruler scrub instead of fighting it |

Verified at 390×844 with a fresh context and cache disabled:

- ruler, lane and first clip all start at x = 112; the 0:02 tick and the 2 s clip edge agree;
- idle dock runs 569–780 above the 64 px rail; with a selection the dock is 567–778 and the 66 px context bar is 778–844, gap 0 px;
- mouse drag retimes a clip 4000 → 5000 ms, right-edge trim changes 2500 → 1800 ms;
- a 220 ms touch hold lifts a clip, crossing rows highlights `captions`, shows the ghost and tip `Captions · 00:00.000 → 00:02.500`, and release moves `title-1` from `titles` to `captions` at 0 ms with the selection preserved;
- text dropped on the sound row highlights red, reports `Can't drop on Sound`, and leaves the project unchanged;
- one undo returns the moved clip to its original track; no stray ghost or target class remains;
- pinch took the timeline 50 → 110 px/s, clip width 125 → 275 px, scrollLeft 0 → 93.5 with the focal time held; the badge tracked the value and cleared afterwards; ctrl+wheel took 50 → 60 px/s with the same anchoring;
- no page errors beyond the known manifest 403 on the `*.style.dev` proxy.

Limitations: no physical phone, Firefox or WebKit. This browser's CDP touch frames drive
`touchstart`/`touchmove` (used for pinch) but do not synthesize pointer events, so the
long-press drag was also exercised with synthetic `pointerType: "touch"` pointers; native
scrolling was confirmed separately with CDP touch.
