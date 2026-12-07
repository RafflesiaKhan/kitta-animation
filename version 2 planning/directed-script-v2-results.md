# Directed script v2: results

Sample: `samples/directed-script-v2.txt` (the spec's example), rendered offline with the Haru fixture (full-body
framing, 16:9) on 2026-12-07.

## How it was rendered

The same path `/api/tts` takes after the voice is made, with no paid calls:

- `prepareLine` on each line, then `marksFromDirections` with the stage start at x = 0.5;
- synthetic speech spans (75 ms per character, 250 ms gaps as `concatWithGaps`) and a silent WAV of the timeline length;
- the route's final-stand rule (silence added so the stand-up finishes, plus one frame);
- `renderVideo` to an MP4, then ffmpeg frames.

The timeline came out as 10.87 s with speech ending at 9.65 s:

- happy at 0;
- wave 0.9–2.9 s;
- walk 3.4–7.15 s from 0.5 to 0.8;
- explain 5.575–7.575 s;
- sit and thinking at 7.4 s;
- stand-up finishing at 10.85 s.

There were no warnings, and the spoken text has no tags.

## Acceptance

| Item | Result | Frame |
| --- | --- | --- |
| Happy face from the start | Pass | 0.3 s: front view, happy, centre |
| A wave | Pass | 1.5 s: right arm raised |
| Walk to the right while talking: profile, legs cycling, position moving | Pass | 4.0–4.6 s strip: profile facing right, legs alternate; 5.3 s at x 0.65 |
| Explain during the walk | Pass | 6.2 s: profile, arms forward, x 0.72 |
| Sitting with a thinking face | Pass | 9.1 s: seated pose, thinking, x 0.8 |
| Standing at the end | Pass | last encoded frame (326 of 327): standing, front view, x 0.8 |
| Preview = export | Pass (by construction and tests) | Both call `frameAt(timeline, ms, 0, placement.x)`; the directed preview samples the export's 30 fps tick |
| Unknown ids warn; old scripts unchanged | Pass (tests) | `tests/server/directed-script.test.ts`, `tests/ui/directed-script.test.tsx` |

The frames were written to a temporary folder and not kept.

## What looks off

- **Sitting has no seat.** Haru lowers into the seated pose with nothing under him, which reads more as a crouch.
  A chair or bench prop would fix it; that is outside this plan.
- **Walk ↔ front view.** The view switches from front to profile at the walk's start and back at its end, which is a
  visible cut rather than a turn. Acceptable for a cartoon; a short turn would be smoother.
- **Explain in profile.** The arms move forward across the body; it reads, but less clearly than in the front view.
- **Foot sliding.** None stood out in the strip; travel and stride look matched at this speed.

## Tests

- Baseline before the work (4db02f5): 71 files, 650 tests, TypeScript clean.
- Now: 76 files, 726 tests, TypeScript clean. 725 pass with this Mac's FFmpeg 9.1. The one remaining failure is the
  WebP fixture test, because FFmpeg 9.1 has no `libwebp` encoder; it passes with FFmpeg 7.1.
- The walk export test used `-vsync`, which FFmpeg 9 removed. It now uses `-fps_mode passthrough`, which works on
  both versions.

## Not verified

- **Real voice generation.** Speech timing here is synthetic, so a real provider's timing was not exercised.
- **The Animate body lane with a generated timeline in the browser.** It is covered by the UI test; the browser
  check covered the Voiceover tag help and warnings for Haru and Kit.
