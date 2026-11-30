# Reference SVG: Measure First Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generated SVG characters take their body proportions, posture and gesture reach from a measured skeleton instead of a fixed layout template.

**Architecture:** A vision call returns body landmarks as picture fractions; pure shared code turns them into a canvas skeleton (joints, hip/ground lines, widths, rest offsets). The drawing call must place its joints on that skeleton (server-checked), reviews against an overlay of the picture, and a partial reference can be repainted full-body by an image model first. At pack assembly, rest offsets are added to every view and hand-target gestures are re-solved with two-bone IK.

**Tech Stack:** TypeScript, React SSR + `@resvg/resvg-js` (renders), `@napi-rs/canvas` (labelled grids), Vitest + supertest, existing `ToolChat` (Claude/OpenAI) and `paint()` (OpenAI/Gemini images).

**Spec:** `version 2 planning/reference-svg-measure-first.md` (extends `version 2 planning/reference-svg-character-plan.md`; baseline commit `17aec3e`).

## Global Constraints

- Pack `version` stays `1`; new view field `rest` is optional; published packs never change; existing packs (Haru, Shopkeeper test, Mali) must still validate and draw.
- Rest bounds: head rotate ≤ 10°, body rotate ≤ 6°, body x ≤ 20 units.
- Live acceptance: overlay landmarks within 4% of figure height; shopkeeper belly wider than head; think/facepalm/hand-to-chest hands touch their targets.
- No new dependencies. Tests never make paid calls (providers mocked via `setRigChatForTests` / `vi.mock('../../server/images')`). Paid calls only in Task 7, after the person approves a cap.
- No fixed layout numbers (feet/hip/head-top canvas values, body joint ≈(500,600)) remain in `skills/kitta-svg-character/*.md`.
- Body families unchanged: `human`, `upright-animal`.

## Review Focus

1. A reference with arms raised or legs crossed (landmarks out of rest order): measurement must still validate (only vertical order head-top < chin < shoulders is required) and the skeleton must not invert; test in Task 1.
2. Character's screen-left arm reported as "right" (side confusion): `measureProblems` flags shoulder-left x ≥ shoulder-right x; test in Task 1.
3. Unreachable gesture target (very short arms, huge head): IK clamps to a straight arm aimed at the target, never NaN; test in Task 3.
4. No image key while Auto paint and a partial reference: the job proceeds without painting and records the lower body as inferred, not a failure; test in Task 5.
5. Resuming after painting and measuring: no second paint or measure call; test in Task 5.

---

### Task 1: Measurement contract and skeleton builder

**Files:**
- Create: `shared/svg-rig-measure.ts`
- Test: `tests/shared/svg-rig-measure.test.ts`

**Interfaces:**
- Produces:
  - `LANDMARKS = ['head-top','chin','shoulder-left','shoulder-right','elbow-left','elbow-right','wrist-left','wrist-right','hip-left','hip-right','knee-left','knee-right','ankle-left','ankle-right'] as const`; `type Landmark`
  - `WIDTH_LEVELS = ['head','shoulders','chest','belly','hips','thighs','calves'] as const`; `type WidthLevel`
  - `type Pt = { x: number; y: number }`
  - `interface BodyMeasure { visible: 'full'|'to-knees'|'to-waist'|'head-shoulders'; points: Record<Landmark, Pt | null>; widths: Partial<Record<WidthLevel, { y: number; left: number; right: number }>>; posture: { headTilt: number; lean: number; weightShift: number } }`: every coordinate a fraction 0..1 of the picture (x from left, y from top), screen sides.
  - `measureProblems(v: unknown): string[]`
  - `interface RigSkeleton { joints: Record<'neck'|'hips'|Exclude<Landmark,'head-top'|'chin'>, Pt>; headTop: number; chin: number; waistY: number; groundY: number; widths: Partial<Record<WidthLevel, { y: number; left: number; right: number }>>; pictureBox: { x: number; y: number; width: number; height: number }; inferred: string[] }`: canvas units (1000²).
  - `skeletonFromMeasure(m: BodyMeasure, aspect: number): RigSkeleton` (`aspect` = picture width / height)
  - `restFromPosture(p: BodyMeasure['posture']): RigPose`

- [ ] **Step 1: Write the failing tests** (`tests/shared/svg-rig-measure.test.ts`), using a hand-written full-body `BodyMeasure` and a head-shoulders one:
  - `measureProblems` returns `[]` for the full-body sample; flags `'points.head-top: required'`, values outside 0..1, `chin above head-top`, `shoulder-left must be left of shoulder-right`, a non-null knee with null hips.
  - Raised arms (wrist y < shoulder y) and crossed legs (knee-left x > knee-right x) validate.
  - `skeletonFromMeasure(full, 0.5)`: `headTop` ≈ 40, ankles ≈ 920, `groundY` = 950, hips x ≈ 500, joints keep the measured ratios (`(hips.y - neck.y) / (ankle.y - hips.y)` equals the measured ratio within 1%), `inferred` empty, `pictureBox` maps picture fractions onto the canvas (round-trips a landmark).
  - Head-shoulders sample: `inferred` contains `'torso'` and `'legs'`; torso = 1.6 × head height, hip→ankle = 1.2 × head height; never NaN.
  - `restFromPosture({headTilt: 30, lean: -20, weightShift: 2})` clamps to `{ head: { rotate: 10 }, body: { rotate: -6, x: 20 } }`.

- [ ] **Step 2: Run to verify they fail.** Run: `npx vitest run tests/shared/svg-rig-measure.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `shared/svg-rig-measure.ts`.** Scale: picture y → canvas y linearly so head-top lands at 40 and the (measured or inferred) ankle at 920; x uses the same scale times `aspect`, translated so the hip midpoint is x = 500. `neck` = midpoint of chin and the shoulder midpoint; `hips` = midpoint of the hip landmarks; `waistY` = `hips.y`; `groundY` = 950. Missing lower body: `to-knees` → ankle = knee + (knee − hip); `to-waist` → hip→ankle = 0.9 × (hip − neck); `head-shoulders` → torso = 1.6 × head height and hip→ankle = 1.2 × head height, with elbows/wrists at 0.45/0.9 of shoulder→hip when missing. Push the inferred parts to `inferred`.

- [ ] **Step 4: Run to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git add shared/svg-rig-measure.ts tests/shared/svg-rig-measure.test.ts && git commit -m "feat: measure body landmarks into a rig skeleton"`

### Task 2: Rest posture in views

**Files:**
- Modify: `shared/svg-rig.ts` (`SvgRigView`, `validateSvgRigView`)
- Modify: `shared/svg-rig-eval.ts` (`performancePose`)
- Modify: `shared/svg-rig-motion.ts` (`ViewArt`, `assemblePack`)
- Test: `tests/shared/svg-rig.test.tsx`

**Interfaces:**
- Consumes: `restFromPosture` (Task 1) output shape `RigPose`.
- Produces: `SvgRigView.rest?: RigPose`; `assemblePack(art, bodyFamily, rest?: RigPose): SvgRigPack` copies `rest` into every view that has none.

- [ ] **Step 1: Write the failing tests:** `'applies a view rest posture under every expression and motion'`: pack from `assemblePack(fixtureArt(), 'human', { head: { rotate: 6 }, body: { rotate: -3, x: 12 } })` validates; `performancePose(..., REST).head.rotate` ≈ 6 + idle, and with `gesture: 'nod'` still includes the 6. `'rejects out-of-bound rest'`: `rest.head.rotate = 25` gives an error matching `/rest: head rotate/`. Old packs (`fixturePack()`) still validate and draw identical markup to before (snapshot of the neutral front SVG taken before the change in Step 1).
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/svg-rig.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Validation: `rest` optional; `poseErrors` plus the Global Constraints bounds. `performancePose` adds `view.rest` first, before the action.
- [ ] **Step 4: Run to verify they pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: optional rest posture per rig view"`

### Task 3: Body-aware gesture reach (two-bone IK)

**Files:**
- Modify: `shared/svg-rig-motion.ts`
- Test: `tests/shared/svg-rig-reach.test.ts`

**Interfaces:**
- Produces:
  - `solveArm(shoulder: Pt, upper: number, fore: number, target: Pt, side: 'left'|'right'): { arm: number; forearm: number }`: degrees in rig convention (0 = hanging down, + clockwise); elbow bends away from the body centre; unreachable → straight arm aimed at target.
  - `REACH: Partial<Record<SvgRigGesture, { sides: ('left'|'right')[]; target: 'mouth'|'brow'|'chest'|'hip'|'head-top' }>>` = think→right/mouth, facepalm→right/brow, hand-to-chest→right/chest, salute→right/brow (offset 40 units outward), scratch-head→right/head-top, hands-on-hips→both/hip (own side), namaste→both/chest, folded-arms→both/chest (opposite side, ±60 units).
  - `bindReach(gestures: SvgRigPack['gestures'], front: ViewArt): SvgRigPack['gestures']`: replaces the rotate value of every held key on those gestures' `arm-*`/`forearm-*` tracks; timing untouched. Called by `assemblePack`.
- Targets from the front view's world joints: `mouth`, `brow-<side>`; `chest` = shoulder midpoint lowered 35% of shoulder→hip; `hip` = `leg-<side>` joint; `head-top` = brow.y − 0.6 × (mouth.y − brow.y). Wrist aims at target moved toward the shoulder by 0.45 × forearm length.

- [ ] **Step 1: Write the failing tests:** `solveArm` reaches a reachable point (forward kinematics of the result within 1 unit), clamps an unreachable one (finite, arm pointing at target), bends the elbow outward for each side. For `fixturePack()` and two variants of `fixtureArt()` with forearm/hand joint offsets ×0.7 and ×1.3: wrist world position at `gestureProgress: 0.5` of think/facepalm/hand-to-chest is within 30 units of its target (via `placeParts`). `wave` clip is unchanged.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/shared/svg-rig-reach.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `solveArm` (law of cosines), `REACH`, `bindReach`; call it in `assemblePack`.
- [ ] **Step 4: Run to verify they pass,** plus `npx vitest run tests/shared/svg-rig.test.tsx` (existing composition tests still pass). Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat: solve hand-target gestures per character"`

### Task 4: Skeleton check pictures and drift check

**Files:**
- Create: `server/svg-rig-check.ts`
- Test: `tests/server/svg-rig-check.test.ts`

**Interfaces:**
- Consumes: `RigSkeleton`, `ViewArt`.
- Produces:
  - `pictureOnCanvas(picture: Buffer, sk: RigSkeleton, opts?: { grid?: boolean; joints?: boolean }): Promise<Buffer>`: 1000² PNG; picture drawn at `sk.pictureBox`; grid every 50 canvas units with labels (`@napi-rs/canvas`, same look as `gridded()` in `server/vector-draw.ts`); joints as red dots.
  - `renderOverlay(front: ViewArt, picture: Buffer, sk: RigSkeleton): Promise<Buffer>`: `pictureOnCanvas(..., { grid: true, joints: true })` with the drawing (rendered via `SvgRigCharacterView` with full framing and the canvas viewBox) on top at 50% opacity.
  - `skeletonDrift(art: ViewArt, sk: RigSkeleton, tolerance = 15): string[]`: world joint of `head`↔`neck`, `body`↔`hips`, `arm/forearm/hand-<side>`↔`shoulder/elbow/wrist-<side>`, `leg/shin/foot-<side>`↔`hip/knee/ankle-<side>`, as `"arm-left joint is 32 units from shoulder-left (412,430); move it"`; plus `waistY`/`groundY` mismatch > 5; plus torso width (x-extent of non-limb shapes) outside ±15% of the widest measured shoulders/chest/belly/hips width.

- [ ] **Step 1: Write the failing tests:** `skeletonDrift` of Haru's front against a skeleton built from Haru's own joints is `[]`; moving `arm-left` by 40 units yields one message naming `arm-left` and `shoulder-left`; halving the measured belly width yields a torso-width problem. `pictureOnCanvas` and `renderOverlay` return PNGs of 1000×1000 (check the IHDR bytes).
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/server/svg-rig-check.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `server/svg-rig-check.ts`.
- [ ] **Step 4: Run to verify they pass.** Expected: PASS.
- [ ] **Step 5: Commit.** `git add server/svg-rig-check.ts tests/server/svg-rig-check.test.ts && git commit -m "feat: skeleton overlay pictures and joint drift check"`

### Task 5: Job pipeline: measure, paint, draw on the skeleton

**Files:**
- Modify: `shared/svg-rig-job.ts`, `server/svg-rig-create.ts`, `server/index.ts` (POST `/api/rig-jobs`, GET `/api/rig-models`)
- Modify: `skills/kitta-svg-character/reference-to-design.md`, `rig-contract.md`, `views.md`; create `skills/kitta-svg-character/measure.md`
- Test: `tests/server/svg-rig.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces:
  - `RigJobStage` adds `'measure'` and `'paint'` (order: design → measure → paint → front → views → assemble); `RIG_RUNNING_STAGES` updated.
  - `RigJob` adds `paintFront: 'auto'|'always'|'never'`, `painter: ImageProvider | null`, `painted: boolean`, `visible?: BodyMeasure['visible']`.
  - `StartRigInput` adds `paintFront` and `painter`; `RIG_WORK_FILES` adds `'painted.png'`, `'overlay.png'`.
  - `GET /api/rig-models` → `{ models: RigModel[]; painters: ImageProvider[] }` (`painters` = `imageProviders()`).
  - POST `/api/rig-jobs` fields `paintFront` (default `'auto'`) and `painter` (must be in `imageProviders()`, default first).
  - Work files: `measure-reference.json`, `painted.png`, `measure.json` (the measurement drawing uses), `overlay.png`.
- Flow: measure the reference (tool `measure_body`, prompt `measure.md`, ≤ 2 repairs via `measureProblems`). Paint when `paintFront === 'always'`, or `'auto'` and `visible !== 'full'`, and a painter exists, with `paint(painter, PAINT_PROMPT + design, [reference], 'portrait')`, where `PAINT_PROMPT` = "Repaint exactly this character full-body: standing relaxed, facing the viewer, arms at the sides, the whole figure from head to feet with a margin, plain white background. Keep the art style, colours, outlines, face and the proportions of every visible part; infer only what the picture does not show." Then measure the painting. Without a painter it continues and records the inferred lower body. Skeleton from `measure.json`; the front draw gets the skeleton JSON and `pictureOnCanvas(picture, sk, { grid: true, joints: true })`; `viewProblems(value, view, sk)` adds `skeletonDrift` for front and the waist/ground check for other views. The review sends the existing check sheet and `renderOverlay`. Assemble with `restFromPosture(measure.posture)`.
- Prompt edits: remove every fixed layout number; `rig-contract.md` says joints, waistY and groundY come from the given skeleton, and adds the shoulder rule ("the shoulder mass belongs to the torso; each upper arm starts inside it, so the silhouette keeps its own slope"); `measure.md` defines landmarks, screen sides, fractions, `null` for unseen, widths at named heights, posture.

- [ ] **Step 1: Write the failing tests** (scripted chat as today, `vi.mock('../../server/images')` for `paint`/`imageProviders`):
  - full-body measure → no paint, `calls` = 1 more than today, front prompt contains the skeleton JSON, done;
  - head-shoulders measure + Auto + painter → `paint` called once with `'portrait'`, second measure is of the painting (image block equals the mocked painting), `painted: true`;
  - head-shoulders + Auto + no painter → no paint, done, `inferred` mentions legs (Review Focus 4);
  - `'never'` with partial → no paint;
  - malformed measurement → one repair then success; drifted front (Haru front with `arm-left` moved 60) → repair message contains `arm-left`;
  - fail after painting, then resume → `paint` and measure not called again (Review Focus 5);
  - route rejects `painter: 'gemini'` when only OpenAI is available (400) and returns `painters` from `/api/rig-models`;
  - `grep -E "y≈|\(500, ?600\)" skills/kitta-svg-character/*.md` finds nothing (assert in test by reading the files).
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/server/svg-rig.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** the stages, routes and prompt edits above.
- [ ] **Step 4: Run to verify they pass,** then the full suite: `npx vitest run` and `npx tsc --noEmit -p .`. Expected: all pass, no type errors.
- [ ] **Step 5: Commit.** `git commit -am "feat: measure the body and draw on a checked skeleton"`

### Task 6: Form option and job card

**Files:**
- Modify: `src/api.ts` (`CreateRigInput`, `listRigModels`), `src/useRigCharacters.ts` (expose `painters`), `src/steps/RigCharacter.tsx`
- Test: `tests/ui/rig-character.test.tsx` (create)

**Interfaces:**
- Consumes: Task 5 routes and `RigJob` fields.
- Produces: `CreateRigInput` adds `paintFront: 'auto'|'always'|'never'` and `painter?: ImageProvider`; `RigCharacters.painters: ImageProvider[]`.

- [ ] **Step 1: Write the failing tests:** the form shows "Full-body picture" with options Auto (paint when the picture isn't full-body), Always paint, Never, and disables the first two with the hint "Add OPENAI_API_KEY or GEMINI_API_KEY to paint a full-body front" when `painters` is empty; Create posts `paintFront` and `painter`; the job card lists "Measuring the body" and, when `painted`, "Full-body front painted", and shows `painted.png` and `overlay.png` when present.
- [ ] **Step 2: Run to verify they fail.** `npx vitest run tests/ui/rig-character.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** in the files above (buttons stay `type="button"`, no `<form>`).
- [ ] **Step 4: Run** that test, the full suite and `npx tsc --noEmit -p .`. Then check in the running app (Vite on 5173, API on 5175, both from this checkout; do not start a second dev server) that the form and an existing job card render, with no console errors. Expected: PASS and a clean console.
- [ ] **Step 5: Commit.** `git commit -am "feat: full-body painting option and measured job card"`

### Task 7: Live acceptance (paid, needs approval)

**Files:**
- Create: `version 2 planning/reference-svg-measure-first-results.md`

- [ ] **Step 1: Ask the person** for approval with model (Claude Opus 5.5 for drawing; painter OpenAI `gpt-image-2`), references (the full-body shopkeeper frame they supplied; Mali's original picture) and a cap (proposal: ≤ $8 per run, ≤ $16 total). Do not start without a clear yes.
- [ ] **Step 2: Run both jobs** through `POST /api/rig-jobs` with a watcher that cancels above the cap (parse JSON with `curl … | python3`, never `echo` it through zsh).
- [ ] **Step 3: Check against the acceptance values:** overlay landmarks within 4% of figure height; shopkeeper torso width > head width; think/facepalm/hand-to-chest wrists touch their targets on `sheet.png`; Mali keeps head tilt/lean. Compare with the first runs ($2.98 / $3.22).
- [ ] **Step 4: Record** cost, calls, repairs, time, pass/fail per value and remaining issues in the results file, with the sheet and overlay paths.
- [ ] **Step 5: Commit** the results file: `git add "version 2 planning/reference-svg-measure-first-results.md" && git commit -m "docs: measure-first live acceptance results"`
