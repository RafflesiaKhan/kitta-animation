# Character motion review

Built on `feat/character-motion` from `origin/main` at `db621d2`. Paid AI and speech spend was **$0**. No new runtime dependency. [Public walkthrough](../../README.md) · [Review media](../../docs/review/character-motion/)

## Commits

- `3379ee5` Keep character ages through creation, repaint, pose edits and resume
- `e73c0a4` Plant feet across the stage, bend seated legs and preserve speaking expressions
- `69835fd` Direct six SVG moves and edit body blocks with pointer and keyboard
- `a8aa993` Generate and review bounded SVG keyframes in resumable action jobs
- `b93c6e0` Ground crouches and jump landings and deepen the SVG bow
- `1e0d28c` Limit action provider attempts and preserve custom clips through short dialogue
- `349d5bd` Show the first video, script tags and reviewed motion examples in the public guide
- `e55acc2` Fix directed clip timing, seated shots, draft recovery, deleted actions and grounded motion
- `639f32c` Preserve measured ankle positions and keep stand transitions in wide shots
- This commit improves the saved-scene warning contrast and updates the walkthrough and review evidence.

## PR 33 review fixes

The eight findings against `349d5bd` reproduced in failing tests. All eight now pass. **$0 spent** with mocked image, model and speech providers. No dependency changes.

| Finding | Regression check | Result and evidence |
| --- | --- | --- |
| 1. Long one-offs | All six at the start, middle and end of an eight-second line, overlapping commands, final Voiceover and Projects lines | [Jump](../../docs/review/character-motion/jump-line.gif) lasts 1.2 seconds. Durations come from `ACTION_CLIPS`. A later cue can cut a move short. Travel still follows the line. |
| 2. Seated framing | Mina sits, Rafi speaks, Mina speaks again with follow speaker or an explicit camera. Also checked a mid-line stand. | [Seated close-up](../../docs/review/character-motion/seated-camera.png) keeps Mina’s face visible. A shot spanning a transition, travel or a one-off stays wide. |
| 3. Lost drafts | Same or changed tracks with done, invalid replies after good tracks, first good reply on call four, four invalid replies and interruption | [Mock preview](../../docs/review/character-motion/unchecked.png) keeps the last valid draft. Only checked tracks pass review. No fifth call. Approval remains manual. |
| 4. Cropped painting | Reject a crop, resume and finish. Retry a legacy job and a transient measurement failure. | One design and two paints after the crop. A good painting is reused. [Mock Resume card](../../docs/review/character-motion/cropped-resume.png). |
| 5. Long-form jump | Replay and validate the same saved timeline across starter, SVG, painted and vector characters and back to SVG | [Kit celebrates](../../docs/review/character-motion/fallback.png) and the reference SVG jumps. The other five commands had no earlier long-form mapping. Unsupported exact moves still warn. |
| 6. Deleted action | Delete a test action, reload Animate, render, restore saved scene and reject invalid marks | [Unavailable block](../../docs/review/character-motion/missing-timeline.png) is removable. [Export](../../docs/review/character-motion/missing-export.png) and [saved scene](../../docs/review/character-motion/missing-scene.png) name the skipped action. Browser contrast check improved from 1.42 to 10.92. |
| 7. Profile knees | Sit, crouch and jump in six views with mirrored direction checks. Inspected both profiles, a flipped profile and airborne frames in Chromium. | Both knees bend forward and the contact poses stay grounded. Compare [sit before](../../docs/review/character-motion/sit-profile-before.png) and [after](../../docs/review/character-motion/sit-profile-after.png), [crouch before](../../docs/review/character-motion/crouch-profile-before.png) and [after](../../docs/review/character-motion/crouch-profile-after.png). |
| 8. Travel endpoints | Walk, run, tiptoe, short and consecutive travel, measured lean, profile changes and final encoded frame | [Walk excerpt](../../docs/review/character-motion/walk-start-stop.gif) starts and ends in stance. Starter and SVG support checks preserve the 0.25 pixel limit at 30 fps. |

### Checks and limits

- `npx tsc --noEmit -p .` passed. `npx vitest run` returned **864 passed, 1 failed, 865 total** across 86 files. The only failure was the existing missing FFmpeg encoder `libwebp` in `tests/server/sets.test.ts:47`. [Final output](../../docs/review/character-motion/tests.png).
- Verified both port owners at 5173 and 5175 before Chromium playback. Played the studio timeline with a walk, jump, crouch and sit. The saved scene played Wide → Rafi → Mina. Used public characters, scripted mouth cues and repeated fixture audio. No live generation, provider billing, private projects or separate painted and vector video exports were tested.
- [Browser and decoded MP4](../../docs/review/character-motion/comparison33.png) show the single and duo performances. Both exports contain 252 frames each at 1920 × 1080, 30 fps, H.264 and AAC. Reviewed chronological frame strips and compared the shared renderer against decoded video at 0.3, 1.3, 3.5, 5.2 and 7.9 seconds. SSIM ranged from 0.998824 to 0.999327 for the single and 0.997358 to 0.998699 for the duo. After the final corrections, all 504 decoded frames matched the prior renders, including the saved duo with a deleted action added.
- The fresh reviewer caught two additional cases. The standing contact must include the saved lean and weight shift. A seated shot must also check for a later stand in its time span. Both failed before correction and passed afterward. The reviewer rechecked both and reported no remaining Critical or Important issues.

### Decisions and costs

- Carry a fallback only for `[action: jump]` and resolve it for the current actor in shared playback. This keeps `/api/tts` character-independent through switches and export. A previously saved mark without that metadata cannot recover the spelling of the original tag.
- Archive rejected crops in the job directory. This uses some disk space. Only a user-initiated Resume can trigger another paid painting. Show unverified action tracks for human review at the call limit because they may still need correction.
- Keep an empty marker with the deleted action ID under `data/motions/deleted/`. This distinguishes known removals from malformed names. Reusing the ID in a new approved action makes older scripts play its replacement. Other open tabs may need a reload.
- The camera follows the line boundaries, so a transition can keep the whole line wide. Profile bends use the drawn view. Travel moves each ankle between fixed contacts and releases its standing offset during swing. Measured standing positions require extra pose calculations near the endpoints.

## Original acceptance at `349d5bd`

| Check | Evidence | Result |
| --- | --- | --- |
| Age selection | Forms, server validation, prompt tests, older records and interrupted jobs | Person selects Adult. Auto follows the subject. Five explicit designs cover proportions and styling. A tall skeleton renders in the check sheet. |
| Reference preparation | Mocked painting, measuring, drawing and review, including cropped and posed hands | Explicit age uses a newly painted front. Missing painting support blocks that choice. Auto can request relaxed hands. |
| Full-body performance | [Four actors](../../docs/review/character-motion/motion.gif) at 10 fps and rendered contact sheets | Kit, slender Ira, Haru and a short-legged Haru variant called Tavi speak, wave, explain, think, walk, run, sit and stand with happy, sad, angry and furious expressions. |
| Contact and framing | Three leg scales, measured ankle coordinates, seat geometry, waist override and saved-frame tests | Support motion under 0.25 stage pixels over the sampled stance interval. The stool can be switched off. Starter movement faces travel in three-quarter view. |
| Six body commands | Both script parsers and timelines, browser reload, keyboard edit, [MP4 excerpt](../../docs/review/character-motion/moves.gif) | Turn, reach, crouch, jump, bow and recoil survived a reload together. Retime, resize, deletion, destination controls and unsupported characters covered. |
| Custom actions | Mocked OpenAI and Claude adapters and job lifecycle, invalid names and tracks, repair, rendered review, restart, resume, cancellation, approval, rename, delete, cost and reuse | Saved tracks work on two sets of SVG proportions. Approving writes a library file. Older vector entries retain their playback. Extra provider retries are disabled for action jobs. |
| Short lines | Three-second custom loop with silent rehearsal, fresh and reused mocked speech, and a short recording | Full duration is preserved for rehearsal and generated speech. Fixed recordings warn about clipping. |
| Browser | Verified 5173 and 5175 working directories, desktop and 390 × 844 Chromium, upload, Animate and export | No horizontal page overflow in narrow check. Browser reached Download video. Captured the old form separately from archived baseline frontend code. |
| Export | Real FFmpeg H.264 and AAC, local audio fixture, shared StudioFrame and SceneView | Single and duo each 1920 × 1080, 252 frames over 8.4 s. Five matched timestamps per clip. SSIM ranges 0.998565–0.998926 single and 0.996967–0.997668 duo. Six extra moves at 0.998166–0.999107. |
| Public documentation | Reviewed real screens, verified local references, matched the catalog and checked the installed dependency requirements | README covers the first video, costs, tags and beta workflows. Earlier technical material remains in the detailed guide. |

## Original tests at `349d5bd`

- `npx tsc --noEmit -p .` passed on Node 26.8.1.
- `npx vitest run` returned **825 passed, 1 failed, 826 total** across 83 files. The installed FFmpeg lacks the libwebp encoder needed to create input for `tests/server/sets.test.ts:47`. The unmodified baseline had the same failure with 762 passed out of 763.
- Earlier development runs also saw intermittent project timeouts and a revision conflict. The affected suites passed on serial rerun and subsequent full runs. The final result includes the WebP test.
- Behaviour changes started with failing tests. Visual review also found clipped crouches. Three additional red tests led to grounded crouches and landings and a deeper bow. The six final review regressions failed before their fixes and now pass.

## Decisions and trade-offs

- Each explicit reference age requests a repaint. This avoids inferring whether the picture already matches but may add an image charge. A hand-pose flag comes from the existing reference analysis. Old characters are left on disk as they were.
- Adapted stance, heel release and hip reach from [the gait reference](https://github.com/JDhruv14/line-art-animation/blob/f9be468823ce9efa763be038dca1a90077d2404e/lib/gait.ts) independently. No source was copied and no package added. The solver uses local joint lengths and projected travel. Unusual drawings can need additional tuning.
- Default framing is applied when authoring. Explicit waist settings and saved crops stay intact. Old directed moves may render with improved poses. The compatibility checks include unchanged saved frames without directed motion.
- Use one body lane, preserve the order of its blocks and limit edits to free space. A simultaneous gesture leaves hips and legs to the body move. The four-step studio restores its timeline in the same tab. This does not save every editor control or create a project.
- Keyframes are bounded numeric data for reference SVG characters. Earlier action files without a target remain vector actions. Painted and vector characters travel without the new stepping or sitting poses.
- One draft permits four model submissions including frame review. Status polls are separate. No automatic generation retries or provider fallback for these jobs. A failed submission uses a slot. Resume keeps remaining slots. Retry in form makes a separate draft. The estimate uses assumed token counts and the cost display uses provider-reported usage, so an interrupted call can have incomplete billing information.
- Render checks use the public fixture. Approval compares the selected SVG or sample with a compact recoloured sample. Renaming changes the label to preserve saved tags. Deletion warns because scripts may depend on the file.
- The planner and fresh reviewers worked separately. The coordinator completed implementation after interrupted agent work, keeping changes sequential. Work used the checkout’s matching dependency lockfile and a temporary local dependency link.

## Original limits and review

No paid image, voice or action request was made. No generated age comparison or real model-written move is claimed. Age images compare controls. The action preview uses example tracks explicitly labelled as a mock. Motion fixtures share a drawing with different proportions. The short comparison videos use repeated test audio and scripted mouth cues. The separate browser export ran actual local lip sync. Live provider quality, provider bills, VoiceStudio and private historical projects were not tested.

Part reviews and the fresh full-diff review were rechecked after corrections. No Critical or Important finding remains. The WebP environment limitation remains open.
