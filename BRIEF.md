# RizzCut: brief

**What it is:** RizzCut is the existing offline timeline video editor ("Motion", 77 source files, ~17k lines, vanilla ES modules + canvas/WebGL renderer), rebranded, redesigned and rebuilt as a phone-first editing app that feels installed rather than like a website in a browser.
**For:** creators cutting short vertical video on a phone. First thing they do: open a project, drag a clip, add a caption, hit Export.
**Success:** a creator can trim, caption and export a 9:16 reel without pinching or hunting; the app has one identity (name, logo, colour) everywhere; every screen works at 360 px wide with a thumb.

## Scope (v1)
- **Rebrand:** name RizzCut everywhere (title, meta, header, menu copy, library notes, docs, exports), new logo mark + wordmark, favicon, PWA icons, theme colour.
- **New design system:** black canvas, RizzCut yellow accent, violet clip colours, rounded surfaces, larger type, touch-sized controls, consistent focus/press states.
- **Mobile shell:** compact top bar (logo · project name · export), full-bleed program monitor, timecode + transport row, timeline that scrolls horizontally with big trim handles, bottom tool rail (Split, Text, Audio, Captions, Speed, Effects, Adjust, Export), and three bottom sheets (Media/Library, Inspector, Export) that replace the desktop side panels.
- **Tutorials:** a 5-step guided tour in the style of the reference screenshots (numbered card, icon, title, body, prev/next, close, "1 of 5"), plus a Tutorials gallery with more options (Basics, Text & captions, Effects, Sound, Export, Shortcuts) launchable from Help.
- **Mobile platform fixes:** `viewport-fit=cover` + safe-area padding, `100dvh`, no tap highlight, gated hover, 16 px inputs, `touch-action`, `overscroll-behavior`, `user-select` only on controls, `theme-color` per scheme.
- **Not in v1:** native build, accounts, cloud sync, new renderer features, changing the timeline JSON schema.

## Design
- Direction: new brand, phone-first. Dark only (the editor is a dark tool by nature). Yellow `#FFD60A` accent, violet `#8B5CF6` for media clips, near-black `#08080A` canvas.
- Logo: rounded-square mark — a play triangle sliced by a cut, in yellow on black — plus a tight lowercase wordmark "rizzcut" set large, with "RizzCut" as the accessible name.
- Typography: system UI stack (offline, no webfonts); heavy tracking-tight headlines, 11–13 px UI, 16 px inputs.

## Stack
- **Framework:** none — keep the existing vanilla ES modules + canvas renderer. Rewriting 17k lines into a framework would risk the editor core for no user-visible gain. Reason: zero build step, works offline, already 630 KB.
- **Styling:** plain CSS, new token layer in `css/base.css` plus `css/rizzcut.css` for the mobile shell, sheets and tour.
- **Backend / DB / auth:** none. Projects are JSON files, media is local blobs.
- **Hosting:** static (Sites/any static host). No keys needed.
- **Mobile packaging:** web app manifest + apple meta tags, installable; no service worker in v1 (CSP + offline-first static assets already load from cache on repeat visits).

## Content and integrations
- Reference material from the shared Drive folder (Meta "Edits" onboarding screens): used for the tutorial-card pattern and the mobile editing layout, not copied 1:1.
- No third-party services.

## Constraints and risks
- The renderer (WebGL effects, MediaRecorder export) must keep working untouched.
- Cloud browser is the only device available; real-hardware behaviour (notch insets, keyboard, tap feel) can be coded correctly but not verified on a phone here.
- Existing desktop layout must not regress: all mobile work is gated behind a narrow/coarse-pointer shell.

## Assumptions (please check)
- "Mobile compatible" means phone-first responsive web app (installable PWA), not a native App Store build.
- The reference Drive folder (Meta Edits screenshots + screen recording) is the look/flow reference for tutorials and the mobile layout.
- All 8 Convio stages run, including security review, testing and the launch checklist.
