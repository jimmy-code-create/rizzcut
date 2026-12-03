# RizzCut: build plan

Milestones are vertical slices. Each ends with something usable, not a half-layer.

## M1 — Identity (brand can be seen)
- [ ] `assets/brand/` logo: `rizzcut-mark.svg` (app icon mark), `rizzcut-lockup.svg` (mark + wordmark), `favicon.svg`.
- [ ] PNG icons 192/512 + maskable 512 + apple-touch 180 + favicon 32.
- [ ] `manifest.webmanifest`: name RizzCut, short_name, theme/background, icons, display standalone, orientation any, start_url `./`.
- [ ] index.html: title, description, theme-color ×2, apple meta, manifest link, new logo in header, skip-link kept.
- [ ] Rename brand strings: index.html (title/desc/h1/wordmark), `js/ui/shell.js` (`— Motion` title suffix, example label), `assets/library/index.json` name.
- **Verify:** `grep -ri "motion" index.html js/ui assets/library/index.json` returns only render/feature uses ("motion graphics"), no brand copy. Manifest parses as JSON.

## M2 — Design system (tokens restyle every surface at once)
- [ ] New `:root` in `css/base.css`: near-black surfaces, yellow accent, violet clips, larger radii, system font stack.
- [ ] `css/rizzcut.css`: brand header, rounded panels/clips, touch-sized buttons (`min-height: 40px` on coarse pointers), press states, focus rings, sheet styles, tour styles, safe-area padding, mobile shell layout.
- **Verify:** load app desktop width, screenshot; all components still legible (no dark-on-dark from old hard-coded colors).

## M3 — Mobile shell (the phone becomes a first-class target)
- [ ] `js/ui/mobile.js`: mobile top bar (logo · project · Export), bottom tool rail (Split · Text · Audio · Captions · Speed · Effects · Adjust), sheets for Media / Inspector / Export, timeline dock resize, landscape 2-column, safe-area handling, `100dvh`.
- [ ] `js/main.js`: import and boot `initMobile({ actions, shell, doc })`; expose `openSheet('media'|'inspector')`.
- [ ] `css/editor.css` old ≤980 drawer rules neutralised when `body.rc-mobile` is present.
- **Verify:** 390 × 844 in cloud browser: monitor, transport, timeline and bottom rail all visible without scrolling; sheet opens/closes; Export reachable with a thumb.

## M4 — Tutorials (the "many options" the reference shows)
- [ ] `js/ui/tour.js`: 5-step guided tour, card with icon + title + body + “n of 5” + prev/next + close, anchored arrow, focus trap, Esc, `localStorage` seen flag.
- [ ] Tutorials gallery dialog: Basics, Text & captions, Effects & looks, Sound & music, Export & share, Shortcuts — each opens the tour at its step or the shortcuts dialog.
- [ ] Help menu entry “Tutorials” + first-run auto-start (once, after the example loads).
- **Verify:** tour steps advance, close persists, gallery opens each entry, no console errors.

## M5 — Touch editing polish
- [ ] Timeline: 22 px trim handles on coarse pointers, tap-to-select, pinch-free horizontal scroll, no page bounce (`overscroll-behavior`).
- [ ] Inputs 16 px on coarse pointers; `touch-action: manipulation`; tap highlight off; hover gated.
- [ ] Monitor: drag layer with one finger, tap-to-play, full-bleed letterbox.
- **Verify:** simulate touch (`hasTouch`) in Playwright, drag a clip edge, confirm timing changes.

## Checkpoints (Convio stages, call `next_stage` at each)
- [ ] Design → DESIGN.md + logo before M2.
- [ ] Scaffold → baseline platform files before M3.
- [ ] Build screens → M3 + M4 + M5.
- [ ] Security review → CSP, XSS in user text, localStorage, no remote calls.
- [ ] Test thoroughly → Playwright mobile + desktop smoke, console clean, axe.
- [ ] Ship → package zip, publish preview.
