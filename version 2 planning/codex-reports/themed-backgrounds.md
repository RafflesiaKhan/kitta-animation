# Themed backgrounds

Describe a place once, edit the theme and create rooms by name. Review each picture before it enters the library. Use a room in Studio or copy it into a project so the episode keeps its own picture.

## Implementation commits

- 32fa612 Validate and store themes, review room drafts and copy approved backgrounds into projects
- d8c6991 Share room creation and review between Studio and Projects with model-specific estimates

## Acceptance

The preview is on the left of each comparison. The right side shows the first decoded H.264 frame. The Studio clips used tests/fixtures/hello.wav and lasted 1.87 seconds. The Projects pose lasted 1.5 seconds.

| Feature | Change | Check | Result | Evidence |
|---|---|---|---|---|
| Theme editor | Draft, edit and save a palette and room rules | Chrome and validation tests | Pass | [View](../../docs/review/themed-backgrounds/theme.png) |
| Cost estimates | Show the selected model and reject stale estimates | Chrome and mocked Claude/OpenAI tests | Pass | [View](../../docs/review/themed-backgrounds/estimate.png) |
| Draft review | Check the rendered room, then approve, revise or discard | Chrome, four-call, failure, cancel and restart tests | Pass | [View](../../docs/review/themed-backgrounds/review.png) |
| Room consistency | Reuse the first approved image, floor line and palette | Two mock rooms, reference bytes and SVG tests | Pass | [View](../../docs/review/themed-backgrounds/rooms.png) |
| Shared library | Group thumbnails, rename, delete and switch references | Chrome and storage tests including legacy duplicates | Pass | [View](../../docs/review/themed-backgrounds/library.png) |
| Projects | Choose a default and copy a PNG into Assets | Chrome and a read after deleting the library original in tests | Pass | [View](../../docs/review/themed-backgrounds/projects.png) |
| Studio landscape | Place full-body Kit in Meeting room | Chrome preview and decoded 1920 × 1080 MP4 | Pass | [View](../../docs/review/themed-backgrounds/landscape-pair.png) |
| Studio vertical | Check the centre crop and feet | Chrome preview and decoded 1080 × 1920 MP4 | Pass | [View](../../docs/review/themed-backgrounds/portrait-pair.png) |
| Episode | Set Personal desk behind Kit | Projects preview and decoded 1920 × 1080 MP4 | Pass | [View](../../docs/review/themed-backgrounds/project-pair.png) |

Chrome used Vite 5181 and API 5191. The launchers loaded this worktree with a temporary storage directory and intercepted provider requests. The second room request included the reference image. Both approved records used y = 960. The browser also created a one-off and a revision, then discarded both. The tests cover bad replies, unsafe SVG, colour substitution, name collisions, upload errors and full-body versus waist-up selection.

## Checks and review

TypeScript passed. Vitest passed 877 of 878 tests in 87 of 88 passing files. The WebP fixture at tests/server/sets.test.ts:47 failed because FFmpeg lacks libwebp. Earlier development runs included missing implementation, a preview regression test, a final-image approval test and timeouts under load. All except WebP cleared on rerun.

Review found missing Claude tool instructions, stale model estimates and the possibility of approving an earlier render during the final round. The fixes name the tools, check quotes, price resumes with the original model and wait for the final PNG to load. Fresh review found no Critical or Important findings left open.

## Decisions and limits

- Themes live alongside background metadata. Drafts snapshot the theme. A reference can retain the previous style after edits, so switch references if the art direction changes.
- The generator accepts a smaller SVG subset than uploads. Nearest RGB matching and a clear floor strip enforce colour and space at the cost of some detail. Inspect composition, scale and unwanted subjects before approving.
- The existing preview rounded placement on a tiny canvas. App supplies a preview-only null body value for picture timelines without body marks to preserve initial expression timing and select export dimensions. Paused pictures stop idle motion. Before loading audio, the idle view still rounds placement. Extreme scales can clamp placement, and unloaded rig anchors are approximate. Only Kit was visually checked.
- The planner did not deliver a file before implementation finished. The coordinator recorded the task breakdown separately. Browser checks used the installed Playwright library with Chrome. Launchers and videos are local only.
- **$0 spent. All AI calls were mocked. Mocked artwork does not prove real AI quality.** Live provider behaviour, pricing, crash timing during billing and frame-by-frame parity were not verified. The UI estimate for one theme and two drafts on gpt-6.2-astra is $0.040 + 2 × $0.384 = $0.808. Actual usage varies. Await owner approval before any paid test.
