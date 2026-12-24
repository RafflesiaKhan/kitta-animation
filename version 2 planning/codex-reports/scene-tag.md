# Scene tag implementation review

## Change rooms from a script

Upload pictures to Studio or import them into a project. Use **+ Scene** before the dialogue to cut at the first encoded frame of a line. Each picture stays until the next cut.

```text
[scene: Meeting room] [ex: happy] [ac: wave] Good morning, everyone!
[scene: Personal desk] [ac: sit] Now, back to work.
```

| Feature | What changed | Check | Result | Screenshot |
|---|---|---|---|---|
| Character Studio | Insert a room alongside an action or expression | Paste sample, generate with mocked voices | Two cuts at 0 and 1,650 ms | ![Studio](../../docs/review/scene-tag/studio.png) |
| Warnings | Ignore invalid Studio tags and keep the previous picture | Enter an unknown room before speech generation, test empty, ambiguous and misplaced tags | Warning displayed | ![Studio warning](../../docs/review/scene-tag/warning.png) |
| Projects | Resolve names only in the project’s image assets | Import both rooms and assign two speakers | Both rooms resolved | ![Editor](../../docs/review/scene-tag/projects.png) |
| Save validation | Block invalid Projects tags | Enter Upstairs without importing it | Save disabled | ![Project warning](../../docs/review/scene-tag/project-warning.png) |
| Animate | Move, replace and remove cuts | Reload, drag, use arrows and Delete, test replacement | Both cuts restored. Drag moved 1,650 to 1,787 ms, Left to 1,687 ms | ![Lane](../../docs/review/scene-tag/lane.png) |
| Voice reuse | Keep audio for visual edits | Change only the room in a mocked provider test | No additional voice call | ![Cast](../../docs/review/scene-tag/cast.png) |
| Camera and cast | Reset to wide with camera and follow exceptions | Test walk, sit, camera and follow. Inspect cast export | Both actors present throughout | ![Projects export](../../docs/review/scene-tag/projects.gif) |
| Output | Use opaque MP4 with cuts | Encode 16:9, 9:16, square and Circle | All 92 frames per file decoded. Cut at frame 50 counting from zero | ![Export](../../docs/review/scene-tag/export.png) |
| Preview timing | Resolve pictures by ID at encoded frame time | Check adjacent frames and inspect both downloaded MP4s frame by frame | Studio preview switched between 1.660 and 1.667 s as encoded | ![Studio export](../../docs/review/scene-tag/studio.gif) |

## Additional checks

- Parser tests cover inline punctuation, empty or misplaced tags, case, image extensions, repeated spaces, ambiguous matches and more than 50 pasted sentences. The editor keeps scene boundaries intact when combining sentences.
- Invalid IDs, reversed or out-of-range times and transparent output with scene cuts are rejected. Missing pictures are named. Old timelines and project scenes use the original fallback.
- The fresh reviewer found missing starting-picture diagnostics, bracketed filenames leaking into speech, Markdown cleanup changing names, premature playback during loading and cuts closer than a frame. All five fixes were rechecked. Final review found no Critical or Important issues.
- Integrated main through a2bb425 (#35 and #36). The themed background panel shares its refreshed picture list with the Scenes lane. Animate keeps the picture preview timeline and persists cut edits. After integration TypeScript passed and 896 of 897 tests passed. Only the missing libwebp encoder failed. Browser captures below predate integration.

## Verification and decisions

$0 spent. The temporary launcher served this checkout on 5182 and 5192. It returned silent WAV fixtures for speech and blocked other outbound provider requests. No real voice quality assessment. Both GIFs come from the downloaded exports. The browser checks used uploaded illustrations and the bundled starter cast.

Stored IDs keep saved cuts independent of later name changes. The selected background fills the time before the first tag. Circle keeps a white exterior in MP4. A timeline without scene changes keeps its existing export choices. Cast entrances and exits are a possible follow-up. No dissolves, background generation, extended duration or episode joining.


**Checks** — `npx tsc --noEmit -p .` passed. `npx vitest run` passed 883 of 884 tests across 87 files. The only failure was the WebP normalization case in `tests/server/sets.test.ts` because FFmpeg reported unknown encoder libwebp. Earlier overlapping test and render runs also showed timeouts, HTTP and SVG assertions. Those did not recur in the isolated final run. Paste now explains the 50-line limit when merging sentences would lose a cut.

The browser recordings preceded the final filename, missing-picture, preload and paste-limit fixes. Those changes were covered by tests. A second browser check confirmed live frame timing and pointer and keyboard edits. No real paid providers, real speech or themed backgrounds tested.

## Implementation commits

d8752c1 Edit and preload rooms in both script flows and protect voice and export boundaries
69987fb Compile scene tags into validated background cuts and render both timelines by ID
