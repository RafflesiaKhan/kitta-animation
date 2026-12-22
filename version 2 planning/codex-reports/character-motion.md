# Character motion review

Built on `feat/character-motion` from `origin/main` at `db621d2`. Paid AI and speech spend was **$0**. No new runtime dependency. [Public walkthrough](../../README.md) · [Review media](../../docs/review/character-motion/)

## Commits

- `3379ee5` Keep character ages through creation, repaint, pose edits and resume
- `e73c0a4` Plant feet across the stage, bend seated legs and preserve speaking expressions
- `69835fd` Direct six SVG moves and edit body blocks with pointer and keyboard
- `a8aa993` Generate and review bounded SVG keyframes in resumable action jobs
- `b93c6e0` Ground crouches and jump landings and deepen the SVG bow
- `1e0d28c` Limit action provider attempts and preserve custom clips through short dialogue
- This commit contains the README, guide, browser captures, movement comparisons and this report. The PR links them at the final SHA.

## Acceptance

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

## Tests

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

## Limits and review

No paid image, voice or action request was made. No generated age comparison or real model-written move is claimed. Age images compare controls. The action preview uses example tracks explicitly labelled as a mock. Motion fixtures share a drawing with different proportions. The short comparison videos use repeated test audio and scripted mouth cues. The separate browser export ran actual local lip sync. Live provider quality, provider bills, VoiceStudio and private historical projects were not tested.

Part reviews and the fresh full-diff review were rechecked after corrections. No Critical or Important finding remains. The WebP environment limitation remains open.
