# Directed script v2: tags, walking, sitting

Status: proposed; nothing implemented. Date: 2026-12-06. Baseline: `main` at `0a376ad` (PR #29 merged).
Roadmap change: this milestone comes before guided character editing and the measure-first live test (Task 7).

## Goal

The person writes a paragraph (or dialogue lines) with short tags, clicks Generate, and gets a finished video in
which one character talks, changes expression, gestures, walks across the stage and sits, with no Animate-step work.

```text
[ex: happy] Hi everyone! [ac: wave] Today I'll show you the shop.
[ac: walk right] Over here we keep the sweets, [ac: explain] fresh every morning.
[ac: sit] [ex: thinking] Now, let me tell you a secret… [ac: stand]
```

## What exists (keep it working)

- `shared/direction.ts`: `[expression: …]` / `[action: …]` anywhere in a line, never spoken; placed at their word
  position; `[action: pause 2s]` becomes silence; `splitScript` turns a paragraph into lines.
- `server/director.ts`: free wording is matched by Gemini/OpenAI, else keyword rules, to the 11 expressions and 8
  gestures. `/api/tts` returns `marks` (one expression lane, one action lane) and `directedBy`.
- `shared/timeline.ts` `frameAt`: speech-driven nod, tilt, sway, brow lift, `beat`, `talk`.
- SVG rig characters draw 36 expressions, 24 gestures, 14 body actions (`shared/svg-rig.ts`); starters and painted
  characters draw 11 expressions and the 8 legacy gestures.

## Tag syntax

- `[ex: <id>]` and `[ac: <id>]` are short **exact** tags. Ids are matched case-insensitively, spaces equal hyphens
  (`thumbs up` = `thumbs-up`). No AI call. An unknown id is skipped and reported as a warning naming the line and
  tag, e.g. `Line 3: [ac: wavee] is not a known action`.
- `[expression: …]` / `[action: …]` keep today's behaviour (free wording, AI/keyword matching), but an exact id
  in them is used directly without an AI call.
- Expression ids: the 36 of `SVG_RIG_EXPRESSIONS` (includes today's 11).
- Gesture ids: the 24 of `SVG_RIG_GESTURES` plus today's names (`point` = `point-right`, `lookDown`, `celebrate`).
- Body ids:
  - `walk left` / `walk right`: move 0.3 of the stage width that way. `walk to left|center|right|<0..1>`: move to
    0.2 / 0.5 / 0.8 / that fraction. `run …` and `tiptoe …` take the same forms. Positions clamp to 0.1–0.9.
  - `sit`: sit down where the character stands, stay seated; `stand`: get up.
- Pause actions keep working in both forms (`[ac: pause 2s]`).

## Timing rules

- A walk lasts from its tag to the next body tag or the end of its line, whichever is first, at least 600 ms
  (extended into the following time when the line ends sooner). The character moves evenly from where it is to the
  target over that span, and ends facing the viewer.
- `sit` plays sit-down (1200 ms), then seated until `stand` or the end of the audio; `stand` plays stand-up (1200 ms).
  A walk tag while seated first stands up.
- Gestures and expressions play on top of any body state: walk + explain, seated + think.
- Gesture length stays as today (2000 ms, shortened by the next gesture or the end).
- A tag at the very end of a line belongs to the next line's start (today's rule).

## Motion rules

- One body lane, separate from the gesture lane. Body marks: `{ startMs, endMs, state: 'walk'|'run'|'tiptoe'|'sit', fromX, toX }`
  (`fromX`/`toX` are stage fractions; for `sit` they are equal).
- Positions are absolute stage fractions. `frameAt` gets the character's starting x (the composition placement) and
  returns the current `stageX`; the stage draws the character there. The first body mark starts from the placement x.
- SVG rig characters: while walking, the view becomes `profile-left`/`profile-right` by direction, then returns to
  the character's chosen view; walk/run/tiptoe/sit-down/seated/stand-up use the rig action clips; a gesture owns the
  arm channels, the body action keeps the legs and hips.
- Talking hands: an SVG rig character with no gesture playing moves its forearms a little on speech beats (`beat`),
  scaled by `talk`, so plain talking lines are not frozen. Starters keep their own behaviour.
- Other characters: starters walk with their existing walk cycle and travel; painted and vector characters travel
  without a walk cycle. Characters without a sit pose stay standing; expressions and gestures they cannot draw use
  the nearest one they can (fixed fallback table, e.g. `delighted`→`excited`, `furious`→`angry`, `thumbs-up`→`celebrate`).
  The Voiceover step lists what the chosen character cannot do as warnings before generating.

## Scope

- In: single-character main flow (Voiceover → Animate → Export), preview and export identical, Animate shows the body
  lane and offers the full catalog for SVG rig characters, saved timelines and export validation accept the new data.
- Out (later): several characters in one video, sitting on a specific prop in the set, turning views without walking
  (`[ac: turn left]`), dragging body marks in Animate, project/scene-CLI scripts.
- No new dependencies. Old timelines (no body lane, legacy ids) behave exactly as before.

## Acceptance

- The example script above produces: happy face from the start, a wave, a walk to the right while talking (profile
  view, legs cycling, position moving), explain during the walk, then sitting with a thinking face, then standing.
- Same frames in preview and export (deterministic `frameAt`); an MP4 export of Haru with that script shows the
  travel and the seated pose.
- Unknown ids give warnings; old scripts with long-form tags and per-line selects work unchanged.
