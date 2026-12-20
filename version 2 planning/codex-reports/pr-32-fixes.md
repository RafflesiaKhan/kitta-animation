# PR 32 review fixes

[PR 32](https://github.com/RafflesiaKhan/kitta-animation/pull/32) · `test-cd/kitta-performance` · reviewed base `25b28d5`

## Commits

- `6f3628c` Fix episode timing, framing, voice reuse, duration limits and stale draft recovery
- `1ba8bc1` Keep recording stand-up warnings alongside final cue warnings

The coordinator prepared the [check plan](../../docs/superpowers/plans/2026-12-20-v2-step-pr-32.md) and verified the running app. One implementer wrote the regression tests before changing the source. A fresh reviewer checked the full diff and rechecked the warning fix. This report and the plan are in the documentation commit that follows the two code commits.

## Acceptance

All seven items reproduced on the reviewed code. The initial focused run had 27 failures and 11 passes. Browser and API checks used a separate local project with a full-body SVG rig, a starter, a market set, local VoiceStudio and a dialogue WAV. The processes on ports 5173 and 5175 were checked against this worktree, including after server reloads.

| Item | What failed before | What was verified after the fix |
| --- | --- | --- |
| 1. Reused stand-up | The mocked WAV ended at 3,934 ms for a stand ending at 4,284 ms. In the app, reused speech ended at 3,109 ms for a stand ending at 3,551 ms. | The app saved a 3,585 ms scene and WAV with unchanged speech spans and zero extra voice calls. The original PCM matched byte for byte and the added samples were silent. Browser playback ended standing. The MP4 had 108 frames at 30 fps and 3.585 s of audio. |
| 2. Moving subject | All eight combinations of walk or run, left or right, and named camera or Follow the speaker kept the original 1.65× close-up. | All eight and an inherited close-up passed. In the app a named left walk from 0.7 to 0.4 and a followed right run from 0.3 to 0.6 switched to wide. Preview and exports kept the actor in frame. |
| 3. Last cue | The rehearsal cut a wave to 250 ms, lost a walk and ended before the expression finished blending. Generated speech dropped end gestures and movements. Recordings had no warning. | Tests cover wave, walk and happy across all three sound modes, including 100% placement. The rehearsal ran 3.100 s for 1.100 s of speech plus a wave, walk and face change. A voiced wave extended 1.395 s to 3.395 s with silent padding and no new voice call. The fixed 6.918 s recording kept its duration and showed a warning naming the wave. A second red test caught a masked stand warning. Both warnings now appear together. |
| 4. In-flight edits | Adding an unrelated character returned 409. Retrying after a relevant actor or narrator edit called the mock provider twice again. | In the live app adding an extra character during synthesis saved normally. Editing the narrator during synthesis returned 409, retained the audio and reused its exact asset on retry with zero new calls. Mock tests cover actor and narrator conflicts and the unchanged saved scene. |
| 5. Rebuild | The editor disabled save after appearance or voice changes even though the backend already supported an explicit rebuild. | In the browser, saved Mina twice with unchanged dialogue after changing her outfit and then her local speaker. The scene reflected the new art. The two rebuilds together added just one voice call and one audio asset. The mock test isolates the appearance reuse and the voice regeneration. |
| 6. Duration limit | The long example spent 50 mock calls. A borderline six-line case made all six calls. | The running app rejected 50 long lines with HTTP 400, an estimate explanation and zero voice calls. The borderline test accepted the estimate, then stopped at four 45-second mock clips because the intervening gaps put it over three minutes. |
| 7. Stale revision | Reopening an episode reused the old project snapshot. A 409 offered no draft recovery. | In two browser tabs, saved competing dialogue, observed the conflict and chose **Load latest and keep my draft**. The second tab showed the new preview alongside its unsaved text. Reopening in the first tab confirmed no overwrite. A separate save then succeeded, and reopening showed the recovered draft. |

For items 1–3, compared three frames per scene across six MP4 exports with the app preview component rendered at the same frame times. The 18 pairs matched visually in movement, framing and pose. Per-scene mean SSIM was 0.987–0.991 at 960×540. Also checked the stand, movement, wave and recording warning in the browser. The pre-existing Mango Lane episode reopened, previewed and produced a Download MP4 link without resaving.

## Tests

- `npx tsc --noEmit -p .` passed with no diagnostics.
- `npx vitest run` with the default FFmpeg 9.1 passed 762 of 763 tests across 77 of 78 files. The only failure was the known `normalizes WebP to a format the export renderer draws` in `tests/server/sets.test.ts`. FFmpeg reported unknown encoder `libwebp`. The test is unchanged.
- The same full suite with the installed FFmpeg 7.1.1 and its library paths passed **763 of 763 tests in 78 files**. No dependency or system configuration change was needed.
- Automated voice tests used mocks. Real speech checks used only the local VoiceStudio app. No paid calls.

## Decisions I made

- Measure unclipped episode marks before choosing the duration. Preserve speech spans when padding an already joined WAV through `concatWithGaps`. Keep 34 ms after movement, allow the expression blend plus 500 ms, and honor the action duration. Extra tail time costs a few frames and a padded file. The single-character timing rules are unchanged.
- Widen the shot for a moving subject, including an inherited close-up. This trades a tighter composition for a visible walk. A fixed recording keeps its length and names missed final directions separately from a cut-off stand.
- Compare the selected cast and any actual voice narrator. Preserve conflict audio as a project asset with optional episode, dialogue-key and span metadata. This uses storage and can leave an unused file if the creator never retries. Previously saved projects require no migration.
- Enable an explicit rebuild for any valid draft. This can repeat lip-sync work, while identical spoken text and voice settings reuse available audio. Fetch a fresh project when opening an episode, preserve HTTP status for recovery and retain the editor draft until an explicit save. The extra read adds latency. The user must reconcile competing edits manually.
- Refuse estimates above twice the three-minute budget using 75 ms per character. Extremely fast delivery could be refused. Generate clips one at a time through the existing audio helper and count measured durations plus gaps. Borderline scripts can incur costs through the first over-limit clip.
- Updated the README’s cue and camera guidance and the UI fetch fixtures. Kept the shared renderer and dependencies unchanged. Test media and comparison frames remain local.

## Not done or not verified

The comparisons sampled frames rather than inspecting every frame. The borderline overflow used simulated long clips. Paid voice services were not exercised.

## Review findings left open

No Critical or Important findings. The reviewer independently checked all four combinations of clipped stand and trailing wave after the warning fix. One Minor finding remains at `server/performance.ts` in the saved-audio path. Removing a cue after it has already extended the WAV can leave trailing silence. This round only adds missing time. Trimming existing saved audio after later edits is outside the seven requested changes.
