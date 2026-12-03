# RizzCut: test plan

Targets: a small phone (360 × 740), a large phone (428 × 926), a tablet
(768 × 1024), desktop (1440 × 900). Chromium is the automated browser here;
Firefox and WebKit were not available in this workspace (see the report).

## Journeys

| # | Journey | Steps | Expected |
|---|---|---|---|
| 1 | Open and orient | Load with no tour seen | Editor paints the example at 15% of the timeline; five-step tour appears once |
| 2 | Tour | Advance through 5 steps, close, reload | Card always on the opposite side of the spotlight; reload does not re-run it |
| 3 | Tutorials gallery | Learn → Basics | Gallery lists six guides; each opens the tour at its step, the inspector, or shortcuts |
| 4 | Select and trim | Tap a clip, drag its right handle | Clip selected; duration changes; undo restores it |
| 5 | Split | Select a clip, rail → Split | Clip count +1 at the playhead |
| 6 | Text | Rail → Text | Title added at the playhead and selected |
| 7 | Audio | Rail → Audio | Media sheet opens on the Library tab with sounds listed |
| 8 | Captions | Rail → Captions | Captions sheet opens; SRT/VTT parse errors are explained |
| 9 | Inspector | Rail → Adjust | Sheet shows clip sections; project sections with nothing selected |
| 10 | Export | Top-bar Export | Sheet fits the width, chips wrap, Start export runs the recorder |
| 11 | Menu | Top-bar ☰ | Sheet lists File/Edit/Clip/View/Help with shortcuts |
| 12 | Desktop editing | 1440 wide | Side panels, no tool rail, keyboard shortcuts (Space, T, C, Del) work |
| 13 | Responsive sweep | 360 → 1920 | No horizontal overflow; shell switches at 880 |
| 14 | Offline | Load once, go offline, reload | Static assets come from cache; no network dependency at runtime |
| 15 | Failure cases | Open a malformed project JSON; drop a text file; export with no clips | Status explains the problem, app keeps working |

## Automated checks

- `node tools/check.mjs` — module parse, JSON validity, asset refs, brand, manifest.
- `node tools/selftest.mjs` — library, captions, schema and model units.
- Playwright (Chromium) — the 16 phone assertions in `TEST-REPORT.md`.
- axe-core 4.10.2 — WCAG 2.2 A/AA at 390 and 1440.
- Performance: navigation timing + request count (Lighthouse is not installed here).

## Accessibility targets

- Zero serious or critical axe violations on phone and desktop.
- Every icon button has an accessible name.
- Tap targets ≥ 40 px on coarse pointers.
- Contrast ≥ 4.5:1 for body and label text.
- Reduced motion honoured for sheets, tour and spot transitions.

## Not covered here

- Real iOS Safari / Android Chrome hardware (notch insets, keyboard, tap feel).
- Firefox and WebKit engines.
- Lighthouse scores and ZAP (need Chrome/docker; run against the deployed origin).
