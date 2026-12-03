# RizzCut: design system

## Direction
A cut-first editor for phones. The canvas is black, the interface recedes, and one
electric yellow marks the thing you should touch next (the active tool, the
playhead, Export). Clips are violet. Text is warm white, never pure.

Reference: the Meta "Edits" onboarding screens in the shared Drive folder — tutorial
cards that point at the exact control they describe, a bottom tool rail, preview on
top and timeline under it. Structure borrowed; nothing copied.

## Logo
- **Mark:** near-black rounded square, gradient-yellow play triangle, cut by a black
  diagonal slice, one violet spark where the slice exits. Reads at 16 px.
- **Wordmark:** "Rizz" in white, "Cut" in yellow, tight tracking, weight 800.
  Tagline for collateral only: `CUT IT. SHIP IT.`
- Files: `assets/brand/rizzcut-mark.svg`, `rizzcut-lockup.svg`, `favicon.svg`,
  `icons/` (192/512/maskable/apple).

## Tokens

| token | value | use |
|---|---|---|
| `--bg` | `#08080A` | app background, letterbox |
| `--chrome` | `#0B0B0F` | top bar, bottom rail |
| `--panel` | `#0E0E13` | panels, sheets |
| `--panel-2` | `#14141B` | inputs, chips |
| `--panel-3` | `#1C1C25` | raised/hover |
| `--line` | `#23232E` | hairlines |
| `--line-soft` | `#1A1A23` | inner dividers |
| `--line-strong` | `#32323F` | control borders |
| `--text` | `#F6F6F8` | primary text |
| `--muted` | `#A6A6B3` | secondary |
| `--dim` | `#83838F` | labels |
| `--accent` | `#FFD60A` | primary action, playhead, active tool |
| `--accent-hover` | `#FFE45C` | hover |
| `--accent-ink` | `#16130A` | text on yellow |
| `--accent-2` | `#A78BFA` | spark, secondary highlight |
| `--video-track` | `#8B5CF6` | video clips |
| `--text-track` | `#FFD60A` | text clips |
| `--audio-track` | `#22D3EE` | audio clips |
| `--ok` / `--warn` / `--danger` | `#34D399` / `#FBBF24` / `#FF6B6B` | status |

**Type:** system UI stack, 13 px base on desktop / 14 px on phones; `ui-monospace`
for timecode and measurements. Headlines weight 750–800, tracking −0.02em.
**Spacing:** 4 px grid; sheet padding 16 px + safe-area inset.
**Radius:** 6 px controls, 10 px cards, 16 px sheets, 999 px pills.
**Motion:** 120 ms `ease-out` for press, 220 ms for sheets; respect
`prefers-reduced-motion`.

## Components
- **Buttons:** pill for primary (yellow, black text, 44 px tall on touch), 6 px
  rounded for secondary, 44 × 44 icon targets on coarse pointers.
- **Chips:** 32 px pill, panel-2 fill, accent border when selected.
- **Cards (tutorial):** white/near-black sheet, 14 px radius, 44 px yellow icon
  circle, title 17 px bold, body 14 px muted, footer with `n of 5` + round prev/next.
- **Bottom sheet:** 16 px top radius, 36 px grabber, scroll body, sticky footer,
  closes on backdrop/Esc/swipe-down.
- **Tool rail:** equal-width icon+label buttons, 60 px tall, active item gets a
  yellow dot under the label (matching the reference).
- **Timeline:** 44 px track rows on touch, 22 px trim handles, playhead 2 px yellow,
  clip radius 6 px.

## Screens
1. **Editor (phone):** top bar → monitor → timecode/transport → timeline → tool rail.
2. **Media sheet:** Project / Library tabs, search, import.
3. **Inspector sheet:** clip properties, effects, grade, audio, motion.
4. **Export sheet:** resolution chips, fps, quality, start.
5. **Tutorials:** 5-step tour over the editor + gallery dialog with six guides.
6. **New project / shortcuts:** existing dialogs, re-tokenised.
