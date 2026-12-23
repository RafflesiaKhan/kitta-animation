# Character motion

Start at db621d2 on feat/character-motion. Mock voice, drawing and review. Keep paid usage at $0. Start with failing behaviour tests, then run TypeScript and Vitest before each commit. Get a fresh review for each task.

1. Define AgeGroup once. Route through the three forms, api, index, painted metadata, vector and SVG jobs. Cover basePrompt, posePrompt, frontPrompt, faceSheetPrompt, drawing rules and restyling. Test explicit repaint, missing painter, legacy reload, resume, taller bodies and later poses.
2. Use frameAt, StudioFrame and SceneView to pass travel in drawing units. Adapt planted stance, heel release and reachable hip height from JDhruv14/line-art-animation lib/gait.ts at f9be468823ce9efa763be038dca1a90077d2404e. Check poseRig, Character, stool, expressions, framing and posed reference routing. Measure stage coordinates and inspect four actors in motion.
3. Extend catalog, direction.exactOf, performance and AnimateStep. Check six SVG moves, warnings, body editing by keyboard and pointer, timing, destinations, reload and parity.
4. Extend parseAction, server/actions and Animate. Keep validated drafts separate until approval. Use existing connections, usage tracking, rendered checks and two previews. Test bad replies, repairs, four-round limit, cancel, restart, resume, retry, approval, reserved names, rename, delete, scripts and legacy vector playback.
5. Preserve technical detail in docs, capture desktop and narrow browser checks, compare renderVideo and renderScene with previews, and publish compressed public-safe guide and review media. Report checks, costs, decisions and limits. Review the full diff and verify fixes and pinned media before opening one draft PR.
