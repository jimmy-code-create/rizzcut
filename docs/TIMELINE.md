# Timeline format v1

One project is one JSON file. It is the only thing the player, the exporter and (later) the MCP server read, so it is deliberately small, flat and boring to write. The machine-readable version is [`schema/timeline.schema.json`](../schema/timeline.schema.json); this page is the human and AI reference for it.

## Three rules that remove every ambiguity

1. **Time is always an integer number of milliseconds.** `start`, `duration`, `t`, `fadeIn` — all ms. No seconds, no floats, no frame numbers. The player converts to frames at `canvas.fps` when it renders.
2. **Geometry is always normalized to the canvas.** `0.5` means half the canvas, whatever the resolution. Text `size` is a fraction of canvas height. The canvas itself is fixed: `16:9` renders at 1920×1080, `9:16` at 1080×1920.
3. **Ids are lowercase slugs** (`^[a-z0-9][a-z0-9_-]{0,63}$`) and **unknown properties are rejected**. A typo fails validation instead of being silently ignored.

## Skeleton

```json
{
  "schemaVersion": 1,
  "id": "promo-aurora",
  "name": "Aurora — 10s title promo",
  "canvas": { "aspect": "16:9", "fps": 30, "background": "#07070B" },
  "duration": 10000,
  "media": [],
  "tracks": [
    { "id": "titles", "type": "text", "clips": [ /* text clips */ ] },
    { "id": "sfx", "type": "audio", "clips": [ /* audio clips */ ] }
  ]
}
```

## Top level

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `schemaVersion` | `1` | yes | Format version. Present so a future v2 can refuse to load silently. |
| `id` | slug | yes | Stable project id. |
| `name` | string ≤120 | yes | Shown in the UI. |
| `description` | string ≤500 | no | What the piece is for. |
| `canvas` | object | yes | See below. |
| `duration` | int ms, 500–600000 | yes | Total length. Every clip must end inside it. |
| `media` | array ≤200 | no | Source files (video, image, audio). `[]` is valid: a project can be text plus synthesized sound only. |
| `tracks` | array 1–16 | yes | Render order. |

### canvas

| Field | Allowed | Meaning |
| --- | --- | --- |
| `aspect` | `"16:9"` \| `"9:16"` \| `"1:1"` \| `"4:5"` | 1920×1080, 1080×1920, 1080×1080 or 1080×1350. |
| `fps` | `24` `25` `30` `50` `60` | Frame rate for preview and export. |
| `background` | `#RRGGBB` | Filled behind every track. |

### media

```json
{ "id": "shot-a", "kind": "video", "src": "assets/media/shot-a.mp4", "name": "Opening shot" }
```

`kind` is `video`, `image` or `audio`. `src` is a path inside the workspace or an https URL. Clips point at media by `media` id, never by path, so moving a file is a one-line edit.

A file dropped into the editor is written as `"src": "local://<file name>"`: the JSON stays small and portable, and the browser keeps the actual file in memory for the session. Reopening such a project shows an offline card and a **Relink** button in the bin. Imported items may also carry known `duration`, `width` and `height`, which the editor uses to size and place the first clip.

## Tracks and layering

A track is a lane with one clip type. **Array order is paint order: index 0 is the bottom, the last track draws on top.** Put a title track after the footage track to have the title over the footage.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | slug | Track id. |
| `type` | `video` \| `text` \| `audio` | Locks which clip types the lane accepts. |
| `name` | string | Optional label. |
| `muted` | boolean | Audio tracks only. |
| `hidden` | boolean | Visual tracks only. Hidden tracks do not draw or export. |
| `locked` | boolean | Protects the track's clips from edits, splits, trims and canvas drags. Track flags and mute still work. |
| `solo` | boolean | When any visual track is soloed, only soloed visual tracks draw. Audio solo works the same way on audio tracks. |
| `volume` | 0–2 | Audio tracks only. Multiplies every clip on the lane. |
| `clips` | array ≤100 | Clips in this lane. |

`video` tracks hold `video` and `image` clips. `text` tracks hold `text` clips. `audio` tracks hold `audio` clips.

## Clips

Every clip has these:

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | slug | yes | Unique across the whole project. |
| `start` | int ms | yes | Offset from the project start. |
| `duration` | int ms ≥50 | yes | How long the clip is on screen. |
| `opacity` | 0–1 | no | Base opacity (default 1). Keyframes override it. |
| `transform` | object | no | Static `x`, `y` (canvas fractions, offset from center), `scale`, `rotate` (degrees). |
| `keyframes` | object | no | Animated overrides, see below. |
| `transitionIn` | object | no | How this clip enters, see below. |

### video

`type: "video"`, `media` (required), plus `trimStart` (ms into the source), `speed` (0.25–4, default 1), `fit` (`cover` default, `contain`, `stretch`, `blur`), `loop`, `muted`, `freeze` and `reverse`.

- **Speed ramp** — keyframe `speed` instead of setting it once. The renderer integrates the curve, so the source time is deterministic at every frame and the export matches the preview.
- **Freeze** — `"freeze": true` holds the frame at `trimStart` for the whole clip. The editor's *Freeze frame* action splits at the playhead and sets it for you.
- **Reverse** — `"reverse": true` maps source time backwards from the end of the trimmed range. Chromium cannot play a video backwards, so reversed clips are stepped frame by frame: exact when paused, scrubbing or exporting, less smooth during live playback.

### image

`type: "image"`, `media` (required), `fit`. Stills use `transform` and `keyframes` for motion, which is how Ken Burns moves are written.

### visual effects

Every `video`, `image` and `text` clip accepts the same optional look properties. They are applied in this order: **content → chroma key → effect stack → colour grade → mask → blend**. The effect stack and grade run as ordered WebGL passes; when WebGL is unavailable the grade falls back to CSS filters and the effect stack is skipped rather than drawing a wrong frame.

```json
"crop":  { "x": 0.1, "y": 0.1, "w": 0.8, "h": 0.8 },
"overlay": { "x": 0.62, "y": 0.61, "width": 0.34, "height": 0.34, "radius": 16, "borderColor": "#FFFFFF", "borderWidth": 4, "shadow": 0.45, "shadowBlur": 30, "opacity": 1 },
"flip":  "horizontal",
"blend": "screen",
"grade": { "contrast": 0.14, "saturation": 0.2, "temperature": 0.2, "vignette": 0.2, "grain": 0.1 },
"effects": [
  { "type": "clarity", "amount": 0.7, "radius": 12 },
  { "type": "halftone", "size": 6, "angle": 15, "mix": 0.6 }
],
"curves": { "master": [[0, 0.04], [0.4, 0.38], [1, 0.98]] },
"wheels": { "shadows": { "x": -0.4, "y": 0.3, "l": -0.02 }, "highlights": { "x": 0.5, "y": 0.2, "l": 0.04 } },
"hsl": { "blues": { "h": 12, "s": 0.2, "l": 0 } },
"mask":  { "shape": "ellipse", "x": 0.25, "y": 0.15, "w": 0.5, "h": 0.7, "feather": 0.06 },
"key":   { "color": "#00FF00", "tolerance": 0.3, "softness": 0.15, "spill": 0.4 }
```

| Field | Values | Meaning |
| --- | --- | --- |
| `crop` | `x`,`y`,`w`,`h` in source fractions; `x+w` and `y+h` ≤ 1 | Sub-rectangle of the source. |
| `overlay` | `x`,`y` 0–1; `width`,`height` 0.02–1; `radius` 0–200 px; `borderColor`; `borderWidth` 0–64 px; `shadow` and `opacity` 0–1; `shadowBlur` 0–120 px | Draws the looked layer as a rounded picture-in-picture rectangle with border and shadow. Omit it for full frame. |
| `flip` | `none` \| `horizontal` \| `vertical` \| `both` | Mirror around the clip centre. |
| `blend` | `normal` \| `multiply` \| `screen` \| `overlay` \| `darken` \| `lighten` \| `color-dodge` \| `color-burn` \| `hard-light` \| `soft-light` \| `difference` \| `exclusion` | Composites against the tracks underneath, not just its own track. |
| `grade` | 17 numeric controls, see below | Exposure, contrast, colour balance and lens/film character. |
| `effects` | up to 8 `{ type, …params, mix? }` objects, see below | Ordered creative passes, applied before the grade. |
| `curves` | `master`, `r`, `g`, `b` → 2–10 `[x, y]` points | Per-channel tone curves, 0–1, x ascending. |
| `wheels` | `shadows`, `midtones`, `highlights` → `{x, y, l}` | Lift/gamma/gain colour wheels; `x`/`y` −1…1, `l` −0.5…0.5. |
| `hsl` | `reds`, `yellows`, `greens`, `cyans`, `blues`, `magentas` → `{h, s, l}` | Hue shift ±60°, saturation/lightness ±1. |
| `mask.shape` | `rect` \| `ellipse` \| `triangle` \| `polygon` | Keeps the clip inside the shape. |
| `mask.x` / `y` / `w` / `h` | canvas fractions | Position and size; may extend past the frame. |
| `mask.feather` | 0…0.5 | Soft edge, as a fraction of the short side. |
| `mask.rotate` | −180…180 | Degrees. |
| `mask.invert` | boolean | Everything except the shape. |
| `mask.points` | 3–16 `[x, y]` pairs | Polygon only. |
| `key.color` | `#RRGGBB` | The screen colour to remove. |
| `key.tolerance` | 0…1 | How close a pixel must be to disappear. |
| `key.softness` | 0…1 | Width of the soft edge. |
| `key.spill` | 0…1 | Pulls the key hue out of the surviving edge. |

#### Grade controls

All grade fields are optional; missing fields are neutral. The numbers are written into a 33³ 3D LUT so the preview, the scopes and the export show the same frame.

| Key | Range | Meaning |
| --- | --- | --- |
| `exposure` | −2…2 stops | Linear light before the tone curve. |
| `brightness` | −1…1 | Offset after exposure. |
| `contrast` | −1…1 | S-curve around mid grey. |
| `highlights` / `shadows` | −1…1 | Recover or push each end. |
| `whites` / `blacks` | −1…1 | Move the clipping points. |
| `saturation` | −1…1 | −1 is monochrome. |
| `vibrance` | −1…1 | Saturation weighted toward muted colours. |
| `temperature` | −1…1 | Negative cools, positive warms. |
| `tint` | −1…1 | Green ↔ magenta. |
| `hue` | −180…180° | Rotates every hue. |
| `fade` | 0…1 | Lifts the black point for a matte film finish. |
| `vignette` | 0…1 | Darkened corners, after the grade. |
| `grain` | 0…1 | Deterministic film grain, after the grade. |
| `blur` | 0…40 px | Soft focus, after the grade. |
| `clarity` | 0…2 | Local micro-contrast. |

#### Effect stack

`effects` holds up to eight `{ "type": id, …params, "mix": 0…1 }` entries. Parameters sit directly on the effect object; every effect has defaults, so a missing param is legal. They run top to bottom, before the grade, and `mix` blends the effect against its input.

| Group | Ids |
| --- | --- |
| Blur & sharpen | `blur`, `sharpen`, `clarity`, `directionalBlur`, `radialBlur` |
| Colour | `autoLevels`, `brightnessContrast`, `exposure`, `blackWhite`, `tint` |
| Generate | `gradientRamp`, `fill`, `grid`, `lensFlare` |
| Light | `glow`, `lightLeak`, `vignette`, `grain` |
| Keying | `lumaKey` |
| Stylize | `posterize`, `threshold`, `invert`, `duotone`, `edges`, `emboss`, `cartoon` |
| Distort | `halftone`, `pixelate`, `chromatic`, `kaleidoscope`, `mirror`, `twirl`, `bulge`, `wave`, `motionTile`, `polar`, `magnify` |
| Transition | `linearWipe`, `blockDissolve` |
| Time | `echo` |
| Perspective | `dropShadow` |
| Simulation | `particleField` |
| Retro | `glitch`, `vhs`, `scanlines` |

Each effect's parameters and defaults are declared once in `js/render/effect-catalog.js`; the validator, the inspector and `window.motionAI` all read that table. Unknown ids, unknown params and out-of-range values are rejected.
### text

`type: "text"`, plus:

| Field | Meaning |
| --- | --- |
| `text` | The string. Line breaks are `\n`. |
| `style` | `font` (`sans` \| `serif` \| `mono` \| `condensed` — built-in stacks, no downloads), `size` (fraction of canvas height, e.g. `0.08` ≈ 86 px at 1080), `weight` (`300`–`900`), `color` (`#RRGGBB`), `align`, `lineHeight` (default 1.15), plus optional `stroke` `{color, width}` (width is a fraction of font size, 0–0.2), `shadow` `{color, blur, x, y}` and `plate` `{color, opacity, padding, radius}`. |
| `box` | `x`, `y` (normalized anchor), `width` (wrap width as a fraction of canvas width), `valign` (`top` \| `middle` \| `bottom`). |

The text column is `width × canvasWidth` wide and **centred on `box.x`**. `align` places each line inside that column (`left` starts at its left edge, `right` ends at its right edge, `center` is centred). `valign` says whether the block's top, middle or bottom sits on `box.y`. Keeping the column centred on `x` means a `center` aligned title only needs `x: 0.5`, which is the common case and the one an AI will write most.
| `animateIn` | Text animation preset, see below. |
| `animateOut` | Same shape, plays at the end of the clip. |

### audio

`type: "audio"` with **exactly one** source:

- `media`: id of a `kind: "audio"` media item, or
- `sound`: `{ "asset": "sfx/…", "params": { … } }` — synthesized live with the Web Audio API, no file involved.

Plus `volume` (0–2), `fadeIn` and `fadeOut` (ms), `trimStart` (ms into an imported file), `muted`, and optional `denoise` / `eq`.

```json
"denoise": { "amount": 0.6, "highpass": 120, "gate": 0.5 },
"eq": { "low": -3, "mid": 2, "high": 1.5 }
```

`denoise.amount` (0–1) blends in a high-pass at `highpass` Hz (20–400) and a downward-expander gate at `gate` strength (0–1), computed from the buffer's RMS in 25 ms windows. `eq` is three bands in dB, −12…12: low shelf at 220 Hz, mid bell at 1.1 kHz and high shelf at 4.2 kHz. Both run in preview and export. A clip's `duration` is its playback window: a shorter sound is padded with silence, a longer one is cut. The editor's *Detach audio* action copies a video clip's source into a `kind: "audio"` media item and places a matching audio clip, so the sound can be trimmed and faded on its own.

## Keyframes

```json
"keyframes": {
  "opacity": [ { "t": 0, "v": 1 }, { "t": 1900, "v": 1 }, { "t": 2400, "v": 0 } ],
  "scale":   [ { "t": 0, "v": 1, "ease": "easeOut" }, { "t": 2400, "v": 1.04 } ]
}
```

Animatable properties: `opacity`, `volume`, `x`, `y`, `scale`, `rotate`, and `speed` (video only) — the same names as the static fields, so a keyframe is always "that field, but over time".

- `t` is ms **from the clip start**, sorted ascending, and must not exceed the clip `duration`.
- `v` is the value. `opacity` and `volume` are 0–1; `x`/`y` are canvas fractions; `scale` is a multiplier; `rotate` is degrees; `speed` is a playback rate (a ramp).
- `ease` sits on the keyframe that **starts** a segment: `linear`, `easeIn`, `easeOut`, `easeInOut` (cubic), or `step` (hold until the next keyframe).
- Before the first keyframe and after the last, the nearest value holds.

## Transitions

```json
"transitionIn": { "asset": "transition/whip", "duration": 420, "params": { "direction": "up", "blur": 14 } }
```

`duration` is 100–2000 ms. If this clip starts **before** the previous clip on the same track ends, the two blend over `duration` (the overlap must be at least `duration`). If there is no overlap, the transition plays against the canvas background instead — which is how a "cut in from black" is written.

| Asset | Params |
| --- | --- |
| `transition/fade` | — |
| `transition/whip` | `direction`: `left` \| `right` \| `up` \| `down`; `blur`: px |
| `transition/zoom` | `from` (scale, default 1.6); `blur` |
| `transition/shape-wipe` | `shape`: `circle` \| `diamond` \| `bars`; `direction` |
| `transition/push` | `direction`: `left` \| `right` \| `up` \| `down` |
| `transition/glitch-slice` | `intensity` 0–1; `slices` 3–30 |
| `transition/iris` | `shape`: `circle` \| `rect` |
| `transition/light-sweep` | `angle` degrees; `width` 0.05–0.8; `intensity` 0–1 |

The transition starts at the clip's `start` and runs for `duration`. If the
clip also has `animateIn`, both effects start together; the motion-pack example
keeps them apart so an entrance never fights a transition.

## Text animations

```json
"animateIn": { "asset": "text/typewriter", "duration": 1600, "params": { "charsPerSecond": 26, "cursor": true } }
```

`duration` is 50–3000 ms and must fit inside the clip.

| Asset | Params |
| --- | --- |
| `text/pop-in` | `overshoot` (scale peak, default 1.16) |
| `text/typewriter` | `charsPerSecond` (default 24); `cursor` (boolean) |
| `text/slide-up` | `distance` (canvas fraction, default 0.1); `stagger` (ms per line) |
| `text/glitch` | `intensity` (0–1); `rgbSplit` (px) |
| `text/word-cascade` | `stagger` (ms per word, default 90); `distance` (canvas fraction) |
| `text/tracking-in` | `spread` (fraction of font size, default 0.2); `stagger` (ms per letter) |
| `text/focus-pull` | `blur` (starting radius in px, default 16) |
| `text/center-wipe` | `axis`: `horizontal` \| `vertical` |

## Sound effects

`sound.asset` is one of `sfx/whoosh`, `sfx/pop`, `sfx/hit`, `sfx/riser`, `sfx/click`, `sfx/sub-drop`, `sfx/shutter` or `sfx/chime`. Each is generated by code at play time; `params` tunes it (for example `pitch`, `tone`, `from`/`to` in Hz). The asset's metadata JSON lists the exact params and defaults.

## Rules the JSON Schema cannot express

These are checked by the validator (`js/timeline/validate.js`) at load time:

1. Clip ids are unique across the project; track ids too.
2. Every clip satisfies `start + duration <= project.duration`.
3. On a `video` or `text` track, clips are sorted by `start` and never overlap — except that a later clip may overlap the previous one by at most its own `transitionIn.duration`. Audio tracks are exempt: sounds layer over each other freely, which is how a riser sits under a hit.
4. Keyframe `t` values ascend and stay within the clip.
5. `start + duration` of an audio clip never runs past the project duration.
6. Every `media` reference exists in `media[]` with a matching `kind`; every library asset reference is one of the twenty-four ids above.
7. `animateIn`/`animateOut` durations fit inside the clip `duration`.
8. Library `params` match the declared params of that asset (unknown params are reported, not silently dropped).
9. An `effects` stack holds at most 8 entries; each `type` is one of the 24 ids in `js/render/effect-catalog.js` and its parameters stay inside the declared ranges.
10. Curves ascend in x and hold 2–10 points; colour wheels use `x`/`y` −1…1 and `l` −0.5…0.5; HSL bands use `h` ±60 and `s`/`l` ±1.

## What the player guarantees

- **One frame, one function.** `renderAt(t)` draws the project at time `t` and nothing else: no accumulated state, no `Math.random`. Scrubbing back to a frame reproduces it, which is what makes the poster frame, the timeline and the export agree.
- **Transitions own the overlap.** A `transitionIn` runs from the clip's `start` for its `duration`. With no previous clip it plays against the canvas background, so "fade up from black" is the same field with nothing before it.
- **Text is measured before it animates.** Wrapping is computed on the full string, so a typewriter never reflows mid-sentence.
- **Sound is scheduled, not triggered.** Each `sfx/*` is rendered once into an `AudioBuffer` and started at an exact offset, so seeking into a riser starts the riser halfway up rather than replaying its attack.
- **Export is the same code path.** The exporter records the canvas and the audio master bus in realtime, so the file contains what the preview showed, not a second rendering of it.

## How an AI should author one

1. Pick `aspect` first — it decides every text `size` you will choose.
2. Set `duration` to the intended length, then lay out beats as `start`/`duration` pairs so they land inside it.
3. Build one `text` track and use `start` gaps, not empty clips, to separate beats.
4. Give the first beat `animateIn` and the others `transitionIn`, so every cut is motivated.
5. Add an `audio` track: one `sfx/*` clip per beat, timed to the same `start` values.
6. Reach for `keyframes` only for what a preset cannot do (drift, fades, emphasis).
7. Re-check rules 1–7 above before returning the JSON.

## Examples

| File | What it demonstrates |
| --- | --- |
| [`examples/01-promo-16x9.json`](../examples/01-promo-16x9.json) | 10 s 16:9 title promo. Pop-in hero, typewriter subline, slide-up CTA, fade and zoom transitions, scale + opacity keyframes, three SFX. Plays with zero media files. |
| [`examples/02-reel-9x16.json`](../examples/02-reel-9x16.json) | 8 s 9:16 reel. Glitch beat, whip transition, shape wipe, all four text animations, `x` keyframe jitter, volume ramps on a riser. |
| [`examples/03-motion-pack.json`](../examples/03-motion-pack.json) | 12 s 16:9 pack reel. The four new text animations, then Push, Glitch Slice, Iris and Light Sweep over eight generated SVG backdrops. Exercises the image clip path too. |
| [`examples/04-effects-lab.json`](../examples/04-effects-lab.json) | 12 s tour: chroma key, shape masks, blend modes, a cropped/flipped clip, caption type and grade. |
| [`examples/05-ai-showcase.json`](../examples/05-ai-showcase.json) | 16 s project generated from 35 operations; the operation file is the source. |
| [`examples/06-grading-lab.json`](../examples/06-grading-lab.json) | 12 s colour suite: three graded backdrops, a keyed subject, glow, kaleidoscope, scanlines, curves, wheels, HSL, transitions and motion presets, generated from [`06-grading-ops.json`](../examples/06-grading-ops.json). |

All six are valid against the schema and are the fixtures the player is built against.

## Versioning

`schemaVersion` is `1`. A breaking change bumps it and the loader refuses anything it is not built for; additive fields with defaults do not bump it.
