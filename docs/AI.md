# The AI surface

Every editing capability in this editor is a JSON operation. There is no hidden
"agent mode": the operation layer writes the same timeline the validator checks,
the renderer draws and the exporter encodes. If an operation cannot produce a
valid project, it is refused with the index of the operation that failed.

That single decision is what makes the editor drivable by an AI:

| Door | Who uses it | File |
| --- | --- | --- |
| **Operations** | everything below | `js/ai/ops.js` |
| **MCP server** (stdio) | Claude Desktop, Cursor, any MCP client | `tools/mcp.mjs` |
| **CLI** | scripts, CI, a coding agent with a shell | `tools/ai.mjs` |
| **`window.motionAI`** | a browser-driving agent, or you in the console | `js/ai/bridge.js` |

All four call `applyOperations()` and all four are validated against
`schema/timeline.schema.json` + `js/timeline/validate.js`.

## What "every feature" means

Anything the inspector or a drag can do has an operation. The list is generated
from `OPERATIONS` in `js/ai/ops.js`, so the docs cannot drift from the handlers:

```bash
node tools/ai.mjs contract | head -40
```

| Operation | What it changes |
| --- | --- |
| `newProject` | blank project: name, aspect, fps, duration, background |
| `setProject` | name, description, duration, aspect, fps, background |
| `fitDuration` | project length = the last clip end |
| `addMedia` / `removeMedia` | the media bin: `video`, `image` or `audio`, any path/URL/`local://name` |
| `addTrack` / `setTrack` / `removeTrack` / `orderTracks` | track stack, names, mute, hidden, locked, solo, volume, paint order |
| `addClip` | text, image, video or audio clip; type inferred from the track. `transition: {asset, duration}` opens on a transition that overlaps the previous clip |
| `updateClip` | **any** clip field, deep-merged: `transform`, `opacity`, `style` (including `stroke`, `shadow`, `plate`), `box`, `fit`, `speed`, `crop`, `flip`, `grade`, `effects`, `overlay`, `curves`, `wheels`, `hsl`, `mask`, `key`, `blend`, `transitionIn`, `animateIn/Out`, `keyframes`, `sound`, `denoise`, `eq`, `volume`, `fadeIn/Out`, `trimStart`, `loop`, `muted`, `freeze`, `reverse` |
| `removeClip` / `moveClip` / `trimClip` / `splitClip` / `duplicateClip` | the cut |
| `freezeClip` / `reverseClip` / `setSpeed` | time |
| `detachAudio` | copies a video's source to an audio track and mutes the video |
| `setKeyframes` / `removeKeyframe` / `clearKeyframes` | `opacity`, `volume`, `x`, `y`, `scale`, `rotate`, `speed` |
| `setTransition` / `setAnimation` | library transitions and text in/out animations |
| `addCaptions` | SRT-style cues as text clips on a Captions track |
| `setGrade` | patches any of the 17 grade keys (`exposure` … `clarity`) |
| `setCurves` / `setWheels` / `setHsl` | per-channel tone curves, three colour wheels, six HSL bands |
| `setEffects` / `addEffect` / `removeEffect` | the ordered effect stack: 24 ids, 8 per clip, per-effect params and mix |
| `applyLook` | writes one of 21 named looks as concrete grade/curves/wheels/hsl/effects values |
| `motionPreset` | writes one of 15 motion presets as ordinary keyframes |

Because `updateClip` is a deep merge, the entire look system is reachable with
it: a chroma key, an ellipse mask, a warm grade, a soft-light blend and a crop
are one patch object. `null` deletes a field.

## MCP server

```json
{
  "mcpServers": {
    "motion": {
      "command": "node",
      "args": ["/absolute/path/to/tools/mcp.mjs"]
    }
  }
}
```

It speaks JSON-RPC over stdio (newline-delimited, `Content-Length` framing also
accepted), has no dependencies and never touches the network. Thirteen tools:

`get_contract`, `list_assets`, `list_templates`, `new_project`,
`apply_operations`, `get_project`, `describe_project`, `validate_project`,
`load_project`, `save_project`, `list_examples`, `read_example`, `export_plan`.

A session looks like this:

```jsonc
// tools/call → get_contract
{ "operations": [ …35 entries… ], "enums": { "aspects": ["16:9","9:16","1:1","4:5"], … } }

// tools/call → new_project
{ "name": "Launch reel", "aspect": "9:16", "duration": 12000 }

// tools/call → apply_operations
{ "operations": [
  { "op": "addMedia", "kind": "video", "src": "assets/media/shot.mp4", "name": "Shot" },
  { "op": "addClip", "track": "video", "media": "shot", "at": 0, "duration": 4000 },
  { "op": "updateClip", "clipId": "shot", "patch": {
      "grade": { "contrast": 0.18, "temperature": 0.2 },
      "key": { "color": "#00FF00", "tolerance": 0.32 },
      "mask": { "shape": "ellipse", "x": 0.1, "y": 0.1, "w": 0.8, "h": 0.8, "feather": 0.06 }
  } },
  { "op": "addClip", "track": "video", "text": "LAUNCH", "at": 0, "duration": 2000 },
  { "op": "addCaptions", "cues": [{ "start": 1000, "end": 3000, "text": "Out now" }] }
] }
```

Response: `{ ok, applied, created, warnings, summary }`. On failure:
`isError: true` and `{ ok: false, error: "operation 2 (updateClip) failed: …" }`
— nothing changed.

`describe_project` returns a compact view (tracks, clips, starts, looks,
keyframe properties, warnings) so an agent does not have to re-read the whole
file between edits.

## CLI

```bash
node tools/ai.mjs contract                      # the operations and enums
node tools/ai.mjs assets --category sfx         # ids and editable parameters
node tools/ai.mjs new --name Reel --aspect 9:16 --duration 9000 --out reel.json
node tools/ai.mjs apply ops.json --project reel.json --out reel.json
node tools/ai.mjs describe reel.json
node tools/ai.mjs validate reel.json
node tools/ai.mjs examples
node tools/ai.mjs mcp                           # the stdio server
```

`examples/05-ai-ops.json` is a complete 16-second project written as 35
operations — four shots, a keyed subject, graded looks, a mask, keyframed
scale and position, four animated titles, three captions and three sounds.
`node tools/ai.mjs apply examples/05-ai-ops.json --out examples/05-ai-showcase.json`
regenerates `examples/05-ai-showcase.json` byte for byte; the self-test checks it.

`examples/06-grading-ops.json` is a 12-second colour-suite reel built the same
way: three graded backdrops, a keyed subject, glow, kaleidoscope, scanlines,
curves, wheels, HSL, a transitions passed to `addClip`, motion presets and glow
on a text layer. `node tools/ai.mjs apply examples/06-grading-ops.json --out examples/06-grading-lab.json`
must reproduce the committed file; the self-test asserts it byte for byte.

## In the browser

The editor exposes the same operations on the live document:

```js
motionAI.apply([
  { op: 'addTrack', type: 'text', id: 'lower-third', name: 'Lower third' },
  { op: 'addClip', track: 'lower-third', text: 'Sofia Marchetti', at: 2000, duration: 3000 },
  { op: 'setAnimation', clipId: 'title', asset: 'text/slide-up', duration: 700 }
])
motionAI.describe()
motionAI.undo()
motionAI.load(project)              // same validation as File → Open
await motionAI.importFiles([file])  // same path as a drop: bin + timeline
await motionAI.export({ scale: 0.5, fps: 30 })   // same path as the Export button
```

Calls go through the document, so undo, dirty state, the inspector, the
timeline and the renderer all follow. This is the path for a browser agent
(Playwright, a DevTools console, an automation tool) that would otherwise click
through the UI to do the same thing.

## What an AI still cannot do here

- **Encode from the MCP server or CLI.** Those two edit and validate; encoding
  happens in the browser, which owns the canvas, the WebAudio graph and
  `MediaRecorder`. A browser agent can call `motionAI.export()`, and
  `export_plan` explains the hand-off for a headless agent instead of pretending.
- **Read a device file from Node.** `addMedia` registers a path; only the
  browser can turn a `File` into a `local://` media item (`motionAI.importFiles`).
- **Invent effects that do not exist.** The library ids are closed enums, and
  grade/mask/key fields are numeric with ranges. A typo is a validation error,
  not a silently ignored field.
- **Run AI features that were never built.** No text-to-video, no speech
  recognition, no learned cutout. See [ROADMAP.md](ROADMAP.md).

## Failure behaviour worth knowing

1. **Atomic.** A list of operations either applies completely or not at all.
2. **Attributed.** The error names the operation index, the operation and a fix
   when one exists (`track "video" is busy at 0-4000 ms (clip "shot"); occupied:
   0-2000. Use at:"end", another track, or move the clip.`).
3. **Validated per operation.** No intermediate state is ever saved, so the
   editor cannot be left holding a project the exporter would reject.
4. **Bounded.** 16 tracks, 100 clips per track, 32 keyframes per property, the
   same limits the schema declares.
