# Directed Script v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tagged paragraph (`[ex: happy]`, `[ac: wave]`, `[ac: walk right]`, `[ac: sit]`) becomes a finished one-character video that talks, emotes, gestures, walks across the stage and sits.

**Architecture:** One shared catalog defines every expression, gesture and body id, with fallbacks for characters that draw fewer. Short tags are parsed exactly (no AI); long tags keep today's director. Marks gain an optional body lane; `frameAt` turns it into a body action, a stage position and a facing; the SVG rig evaluator layers the body action under gestures, and the stage draws the character at `stageX`.

**Tech Stack:** TypeScript, React (SSR for export), Vitest + Testing Library + supertest, ffmpeg/resvg export.

**Spec:** `version 2 planning/directed-script-v2.md`

## Global Constraints

- Short tags `[ex: id]` / `[ac: id]` are exact: case-insensitive, spaces = hyphens, never sent to an AI; unknown → warning `Line <n>: [<tag as written>] is not a known <expression|action>`.
- Walk targets: `left`/`right` = ±0.3 stage width; `to left|center|right` = 0.2 / 0.5 / 0.8; `to <0..1>`; all clamped to 0.1–0.9.
- Walk span: tag → next body tag or end of its line, minimum 600 ms. Sit-down and stand-up are 1200 ms each. Gestures stay 2000 ms.
- Old timelines (no `body`, legacy ids) render exactly as before; old long-form scripts behave as before.
- Preview and export call the same `frameAt` with the same inputs (deterministic; no clocks or randomness).
- No new dependencies; tests make no paid calls (mock TTS, director and Rhubarb where the route needs them).

## Review Focus

1. A body tag as the last thing in the last line: walk gets its 600 ms minimum without running past the audio (clamp to `durationMs`, drop if under 300 ms); test in Task 3.
2. `[ac: walk right]` repeated until past 0.9: position clamps and later walks still start from the clamped x; test in Task 3.
3. Seated then `[ac: walk left]` with no `stand`: stand-up plays before the walk; test in Task 3.
4. A starter or painted character given `[ac: sit]` or `[ex: furious]`: renders a valid frame using the fallback and the Voiceover step shows the warning; test in Tasks 4 and 6.
5. A saved/exported timeline from before this change (no `body`, 11-expression ids): validation accepts it and frames are byte-identical in SVG markup; test in Task 5.

---

### Task 1: Shared catalog and fallbacks

**Files:**
- Create: `shared/catalog.ts`
- Modify: `shared/types.ts` (`ExpressionMark.expression`, `FrameState.expression`/`fromExpression` widen to `AnyExpression`)
- Modify: `shared/character/CharacterView.tsx` (apply fallbacks for non-rig kinds)
- Test: `tests/shared/catalog.test.ts`

**Interfaces:**
- Produces:
  - `type AnyExpression = SvgRigExpression` (superset of `Expression`); `ALL_EXPRESSIONS: readonly AnyExpression[]`
  - `ALL_GESTURES: readonly string[]` = `SVG_RIG_GESTURES` + `'point'`, `'lookDown'`, `'celebrate'`
  - `BODY_STATES = ['walk','run','tiptoe','sit'] as const`; `type BodyState`
  - `normalizeId(s: string): string` (trim, lower-case, spaces/underscores → hyphens; `lookdown` → `lookDown`)
  - `legacyExpression(e: AnyExpression): Expression`: identity for the 11; fixed table for the other 25 (e.g. attentive/focused→neutral, curious/skeptical/suspicious→thinking, content/proud/affectionate/relieved/smug→happy, delighted/laughing→excited, crying/disappointed/tired→sad, scared/panicked/embarrassed/shy→worried, furious/annoyed/disgusted/determined/unimpressed→angry, shocked→surprised)
  - `legacyGesture(id: string): string | null`: legacy names unchanged; rig ids to the nearest legacy one (point-*/present-*→point or explain, palms-up→shrug, thumbs-up/clap→celebrate, folded-arms/hands-on-hips/stop/beckon/salute/namaste/hand-to-chest→explain, facepalm/scratch-head→think, shake-head→nod) or `null`
  - `canDraw(c: AnyCharacter): { expressions: Set<string>; gestures: Set<string>; body: Set<BodyState> }`: rig → full sets; starter → 11 / legacy 8 / `walk,run,tiptoe`; art and vector → 11 / their gestures / `walk,run,tiptoe` (travel only)

- [ ] **Step 1: Write the failing tests:** every one of the 36 expressions maps to one of the 11; legacy ids are identity; `normalizeId('Thumbs Up') === 'thumbs-up'`; `legacyGesture('facepalm') === 'think'`; `canDraw(STARTERS.kit).body` lacks `'sit'`; `CharacterView` for a starter with `expression: 'furious'` renders the same markup as `'angry'`; a rig character renders `'furious'` differently from `'angry'`.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/catalog.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the catalog and the CharacterView mapping (non-rig kinds get `legacyExpression` on `expression`/`fromExpression` and `legacyGesture` on `gesture`; rig unchanged). Widen types; fix compile errors only where the type widening requires.
- [ ] **Step 4: Run** that test, `npx vitest run`, `npx tsc --noEmit -p .`. Expected: PASS, clean.
- [ ] **Step 5: Commit.** `git commit -am "feat: shared expression, gesture and body catalog with fallbacks"` (add the new files).

### Task 2: Exact short tags

**Files:**
- Modify: `shared/direction.ts`
- Test: `tests/shared/direction.test.ts` (extend the existing file if present, else create)

**Interfaces:**
- Consumes: Task 1 catalog.
- Produces:
  - Tag regex accepts `ex|ac|expression|action` (kind `ex`→`expression`, `ac`→`action`); `Direction` gains `short: boolean`.
  - `type BodyTag = { state: 'walk'|'run'|'tiptoe'; to: number } | { state: 'walk'|'run'|'tiptoe'; by: number } | { state: 'sit' } | { state: 'stand' }`
  - `type Exact = { expression: AnyExpression } | { gesture: string } | { body: BodyTag } | { unknown: true }`
  - `exactOf(d: Direction): Exact | null` (null = long form without an exact id → director)
  - `Placed` gains `exact?: Exact` and `line: number` (0-based); `prepareLine(text, line = 0)`
  - `tagWarnings(lines: Placed[][]): string[]` in the Global Constraints format

- [ ] **Step 1: Write the failing tests:** `prepareLine('[ex: Happy] Hi [ac: thumbs up] there')` → spoken `Hi there`, tags with exact `{expression:'happy'}` at 0 and `{gesture:'thumbs-up'}` mid-line; `[ac: walk right]` → `{body:{state:'walk',by:0.3}}`, `[ac: walk to center]` → `to:0.5`, `[ac: run to 0.7]` → `to:0.7`, `[ac: walk to 2]` → `to:0.9`; `[ac: sit]`, `[ac: stand]`; `[expression: delighted]` → exact; `[expression: smiles warmly]` → `exactOf` null; `[ac: wavee]` → `{unknown:true}` and warning `Line 1: [ac: wavee] is not a known action`; `[ac: pause 2s]` still becomes `[pause 2s]`; `splitScript` keeps short tags with their sentence.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/direction.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `shared/direction.ts`.
- [ ] **Step 4: Run** that test and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: exact short script tags for expressions, gestures, walking and sitting"`

### Task 3: Body lane in marks and frames

**Files:**
- Modify: `shared/types.ts` (`BodyMark`, `Marks.body?`, `FrameState.body?`, `stageX?`, `facing?`)
- Modify: `shared/direction.ts` (`marksFromDirections`), `shared/timeline.ts` (`frameAt`)
- Test: `tests/shared/body-lane.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces:
  - `interface BodyMark { startMs: number; endMs: number; state: BodyState; fromX: number; toX: number }`; `Marks.body?: BodyMark[]` (sorted, non-overlapping)
  - `marksFromDirections(lines, matches, durationMs, startX = 0.5): Marks`: exact tags used directly; body tags build `body` by the spec's Timing rules (`by` resolved against the running x)
  - `frameAt(t, ms, idleOffsetMs = 0, startX = 0.5)`: adds `stageX` (always set when `marks.body` exists, else undefined), `facing: 'left'|'right'|undefined` (walking direction), `body?: { action: SvgRigAction; progress: number; durationMs: number }`: walk/run/tiptoe → that clip over the mark; sit → `sit-down` for the first 1200 ms, `seated` after; the last 1200 ms of a sit mark that ends before the audio → `stand-up`

- [ ] **Step 1: Write the failing tests** on the spec example with fixed line spans: body marks `[walk 0.5→0.8 over line 2's remainder, sit from its tag to stand]`; `frameAt` at mid-walk gives `stageX` ≈ midpoint, `facing:'right'`, `body.action:'walk'`; gesture `explain` plays at the same time; seated frame has `body.action:'seated'`; Review Focus 1–3 cases; a timeline without `body` returns frames deep-equal to before (snapshot a few frames before changing code).
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/body-lane.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** that test and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: body lane for walking and sitting in marks and frames"`

### Task 4: Drawing body motion, facing, travel and talking hands

**Files:**
- Modify: `shared/svg-rig-eval.ts` (`performancePose`, view choice), `shared/character/SvgRigCharacter.tsx`
- Modify: `shared/character/CharacterView.tsx` (starters: body walk → existing `starterWalk` cycle when no gesture)
- Modify: `shared/StudioFrame.tsx`, `shared/SceneView.tsx` (draw at `frame.stageX` when set)
- Modify: `src/Preview.tsx`, `server/render.ts` (pass `composition.placement.x` as `startX` to `frameAt`)
- Test: `tests/shared/body-render.test.tsx`

**Interfaces:**
- Consumes: Task 3 `FrameState` fields.
- Produces: rig pose layering order: rest → body action (or idle) → expression → blink → gesture (owns arm channels) → talking hands (forearms ± up to 8° × `beat`, only when no gesture and `talk > 0`) → mouth → idle extras. View: `facing` left/right → `profile-left`/`profile-right` while `body` is a walk/run/tiptoe, else the character's view.

- [ ] **Step 1: Write the failing tests:** Haru frame with `body:{action:'walk'}` and `facing:'right'` renders the `profile-right` parts and leg rotation ≠ rest; with `gesture:'explain'` too, arm channels equal the explain pose while legs still cycle; seated frame lowers the body (`body` part y +150 ± 5); talking-hands: forearm rotation differs between `beat:0` and `beat:1` when no gesture, and is identical with a gesture; StudioFrame with `stageX:0.8` places the character at 0.8 of the frame width; a starter with a walk body frame renders the walk cycle; an art character with `stageX` only moves.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/body-render.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** that test and the full suite. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: render walking, sitting, facing, travel and talking hands"`

### Task 5: Server route, validation and export

**Files:**
- Modify: `server/index.ts` (`/api/tts`: exact tags skip the director; response adds `warnings: string[]`), `server/validate.ts` (`validMarks` accepts `AnyExpression`, catalog gestures, `body`), `server/render.ts` if not done in Task 4
- Test: `tests/server/directed-script.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `/api/tts` response `{ audioId, durationMs, lines, cues, marks?, directedBy?, warnings? }`; the director receives only directions with `exactOf(d) === null`; `directedBy` is `'exact'` when every direction was exact (extend `DirectedBy`).

- [ ] **Step 1: Write the failing tests** (supertest; mock speech, `runRhubarb` and the director as existing API tests do): the spec example returns marks with expressions happy/thinking, gestures wave/explain, body walk + sit, `directedBy:'exact'`, no director call; a mixed script calls the director only for free wording; an unknown short tag yields the warning and no mark; `validateExport` accepts the new marks and rejects overlapping body marks, `fromX` outside 0–1 and unknown body states; an old timeline still validates (Review Focus 5); `renderVideo` of Haru for 3 s with a walk mark produces frames whose character x differs between the first and last frame.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/server/directed-script.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** that test, the full suite and `npx tsc --noEmit -p .`. Expected: PASS, clean.
- [ ] **Step 5: Commit.** `git commit -am "feat: exact tags, body marks and warnings through generation and export"`

### Task 6: Voiceover and Animate UI

**Files:**
- Modify: `src/steps/VoiceoverStep.tsx` (tag help, warnings), `src/App.tsx` (keep `warnings` from the response next to `notice`), `src/steps/AnimateStep.tsx` (body lane; full catalog for rig characters), `src/api.ts` (response type)
- Test: `tests/ui/directed-script.test.tsx`

**Interfaces:**
- Consumes: Task 5 response; Task 1 `canDraw`.
- Produces: Voiceover shows a collapsible "Script tags" help listing `[ex: …]`, `[ac: …]` and body forms with the ids the chosen character can draw (from `canDraw`), and, before Generate, warnings for tags the character can't draw (`Kit can't sit; it will stay standing`); after Generate, the server `warnings`. Animate shows a "Body" lane under the action lane with one bar per body mark labelled `walk → 0.8` / `sit`, each removable; the expression and action palettes offer the full catalog when the character is an SVG rig.

- [ ] **Step 1: Write the failing tests:** help lists `thumbs-up` for a rig character and not for Kit; typing `[ac: sit]` with Kit selected shows the stay-standing warning; a generated response with `warnings` shows them; Animate renders a Body lane bar for a walk mark and removing it updates marks; the rig palette includes `furious`.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/ui/directed-script.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** (match existing UI patterns and CSS classes; no new styling system).
- [ ] **Step 4: Run** that test, the full suite and typecheck; then the browser check: start one dev server (`npm run dev`) only if nothing listens on 5173/5175, open the app, select Haru (add the SVG sample if missing), paste the spec's example script, and confirm the tag help and warnings show with no console errors. Generating audio needs a voice provider; if none is free locally, stop at the pre-generate checks and record that. Stop the dev server you started.
- [ ] **Step 5: Commit.** `git commit -am "feat: script tag help, warnings and body lane in the UI"`

### Task 7: End-to-end sample and docs

**Files:**
- Create: `samples/directed-script-v2.txt` (the spec example), `version 2 planning/directed-script-v2-results.md`

- [ ] **Step 1:** Render the sample offline with Haru through the code path `/api/tts` uses after audio: use `tests/fixtures/hello.wav` (or a silent WAV of the needed length) as audio, synthetic line spans, `prepareLine` + `marksFromDirections`, then `renderVideo` to an MP4 in a temp folder. Extract frames at the start, mid-walk, seated and the end with ffmpeg.
- [ ] **Step 2:** Check them against the spec's Acceptance: happy face at start, wave, profile walk with travel, explain during the walk, seated with thinking face, standing at the end. Record pass/fail per item, frame paths, and anything that looks wrong (foot sliding, popping between views) in the results file.
- [ ] **Step 3:** Run `npx vitest run` and `npx tsc --noEmit -p .`; record counts against the baseline.
- [ ] **Step 4: Commit.** `git add samples/directed-script-v2.txt "version 2 planning/directed-script-v2-results.md" && git commit -m "docs: directed script v2 sample and results"`
