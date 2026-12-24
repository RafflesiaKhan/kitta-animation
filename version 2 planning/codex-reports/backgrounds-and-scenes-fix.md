# Backgrounds and scene tags after #36 and #37

Studio can export a script that starts in a room without requiring another picture. Projects reuse library copies and let you repair duplicate names. Stopped reviews keep the last drawing available for manual approval.

## Changes

- e03e727 Allow first-frame scene exports and keep picture previews readable
- 6009053 Keep interrupted drawings usable, guard first references and reuse project copies

The initial planning and implementation agents did not return work. The coordinator wrote the plan, ran the failing tests and implemented the changes directly. Separate agents reviewed the changes. Eight initial regressions failed before implementation. A ninth test reproduced failed review recovery before the follow-up fix.

| Problem | Cause | Fix | Test | Result | After |
|---|---|---|---|---|---|
| Studio export | Approval left an empty picture ID and export always required it | Select the first approval through the thumbnail handler. Ignore the base for a cut at zero | Empty library, two approvals, supplied script, both MP4s and API tests | Meeting room stayed selected. Both exports completed | ![Studio export](../../docs/review/backgrounds-and-scenes-fix/export.png) |
| Project copies | Repeated copies created ambiguous names | Record the source ID, reuse copies and check names on import and rename | Add twice, switch scene tags, rename and render the saved episode | One copy, zero extra voice requests and identical MP4 after rename | ![Project copies](../../docs/review/backgrounds-and-scenes-fix/project-copy.png) |
| Stopped drawings | Only completed reviews showed a drawing | Expose valid stopped drawings with an unchecked warning and manual actions | Cancel during review, revise, approve, restart and resume. Simulate provider failure | Drawing survived without another call to view or approve | ![Stopped drawings](../../docs/review/backgrounds-and-scenes-fix/cancel.png) |
| Theme consistency | Theme reset on navigation and concurrent first drafts lacked a reference | Remember the Studio choice per session. Check outstanding first drafts in both UI and API | Revisit Animate with Warm studio and No theme. Race two starts | Both choices persisted. Only one first room started | ![Theme consistency](../../docs/review/backgrounds-and-scenes-fix/guard.png) |
| Preview | Empty URLs, low contrast and cached image state hid errors | Use plain white for an empty selection and notify preview on deletion | Count empty requests, delete Reception in Animate and read computed colours | Zero empty requests. Immediate warning at 10.9:1 contrast | ![Preview](../../docs/review/backgrounds-and-scenes-fix/missing.png) |

**$0 spent.** All AI and voice requests were mocked. The local launcher returned fixed SVGs and the existing hello.wav fixture. No live provider quality, speech content or billing was tested.

- TypeScript passed. Vitest passed **906 of 907 tests**, with 88 of 89 files passing. The only failure was the WebP fixture in tests/server/sets.test.ts because FFmpeg lacks libwebp.
- Chrome ran against this checkout on 5181 and 5191 with isolated storage. On a0b1275 the script reproduced “Upload a picture first”. After the fix, full-body Kit waved in Meeting room and sat in Personal desk without touching the background again. The speech mock received only the two spoken sentences.
- Both Studio MP4s ran 119 frames at 30 fps. The 2092 ms cue first appeared on frame 63 (zero-based) in both previews and exports. The Projects MP4 ran 56 frames. Chrome played all three muted through the end without dropped frames. I inspected decoded samples throughout and adjacent frames at the cut.
- Added optional source IDs only for new project copies. Existing duplicates remain readable. Update old script references before saving changes after a rename. Saved renders use IDs. Drafts without drawings retain their previous resume behaviour. Estimates, four-call limits and SVG checks are unchanged.
- Review identified a provider error that prevented manual resume and a stale-tab duplicate notice. Both were fixed. Fresh final review found no Critical or Important findings. No owner decision is pending.

## Export evidence

![Landscape cut](../../docs/review/backgrounds-and-scenes-fix/landscape-cut.png)
![Portrait cut](../../docs/review/backgrounds-and-scenes-fix/portrait-cut.png)
![Project episode](../../docs/review/backgrounds-and-scenes-fix/project-frame.png)
