# Reference SVG characters: measure first, then draw

Status: proposed; nothing implemented. Date: 2026-11-30. Extends `reference-svg-character-plan.md` (implemented at `17aec3e`).

## Problem (from the first two live runs)

| Run | Result | Cause |
| --- | --- | --- |
| Mali (full-body reference, $3.22) | Proportions within a few % of the reference (overlay check), but stiff: straight symmetric stance, helmet hair, tube arms. | The front view must be a rest pose; nothing keeps the character's own posture. |
| Shopkeeper (head-and-shoulders frame, $2.98) | Face very close; body wrong: narrow box torso, separate stiff arms, long legs. The real character has a belly much wider than the head, arms resting around it, short legs. | The prompts fix a layout (feet y≈950, hips y≈560–640, head top y≈30–80, body joint ≈(500,600)), so a big head leaves a short torso and long legs; the reference showed no body, so it was invented; the review only compares the drawing with itself. |
| Both | Hand-to-face/chest gestures fall short. | Gesture recipes use fixed joint angles tuned on Haru's arm lengths. |

SVG is not the limit: flat line art with any silhouette is drawable as paths. The proportions must be **measured** and enforced, not guessed from a template.

## Feature

1. **Measure.** A vision call reads the picture the character is drawn from and returns body landmarks (head top, chin, shoulders, elbows, wrists, hips, knees, ankles; screen sides; `null` when not visible), silhouette widths at named heights, how much of the body is visible, and posture (head tilt, lean, weight shift). The job's own provider (Claude or OpenAI) does it.
2. **Build the skeleton in code.** Kitta converts the measurement into canvas joints, hip line, ground line and silhouette widths. Proportions come only from the measurement; missing lower body is inferred from the measured upper body and recorded as inferred. No fixed layout numbers remain in the prompts.
3. **Draw on the skeleton.** The drawing call receives the skeleton as fixed input and a gridded copy of the picture. Kitta checks the submitted joints against the skeleton (drift is a repair problem) and the silhouette against the measured widths.
4. **Review against the picture.** The front review shows the drawing at half opacity over the picture, with the grid and red joint dots, next to the expression/gesture renders.
5. **Paint a full-body front when needed.** When the reference is not full-body (or the person asks), an image model (OpenAI `gpt-image-2` or Gemini, whichever has a key; person may choose) paints the same character full-body, front, relaxed, plain background. Measurement and drawing use that painting; likeness review still uses the original reference. Option on the form: Auto (default: paint when not full-body) / Always / Never. Never with a partial reference keeps today's inference, recorded as inferred.
6. **Keep posture.** Each view may carry a bounded rest offset (head tilt ≤ 10°, body lean ≤ 6°, weight shift as hip x ≤ 20 units) from the measurement, applied under every expression and motion. Packs without it draw as today.
7. **Body-aware reach.** Gestures whose hand targets a body point (chin/face, chest, hip, head top) solve the arm angles per pack from the front view's arm lengths and target positions (two-bone IK), so the hand lands on the target for any proportions.

## Boundaries

- Pack format stays version 1; new view field `rest` is optional. Published packs never change; old characters keep working.
- No new dependencies. Paid calls only in the live acceptance task, with the person's approval and a spending cap.
- Body families unchanged (human, upright animal).
- Slider range widening and timeline lanes are out of scope.
- Costs: measurement ~1 small vision call; painting ~1 image call ($0.05–0.20). Report measured cost per run; promise no percentage.

## Acceptance

- Mocked tests: full-body reference skips painting; partial reference paints (Auto) and measures the painting; malformed measurement and joint drift are repaired; resume skips paid steps already done; rest offsets and IK reach are deterministic.
- Live (approved): the shopkeeper from a full-body frame and Mali again. Overlay of front drawing on its picture: landmarks within 4% of figure height; shopkeeper belly wider than head; think/facepalm/hand-to-chest hands touch their targets in the sheet. Record cost, calls and remaining issues.
