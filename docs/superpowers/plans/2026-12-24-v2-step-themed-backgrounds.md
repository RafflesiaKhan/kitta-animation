# Themed backgrounds task breakdown

1. Write tests in tests/server/rooms.test.ts and tests/ui/room-panel.test.tsx. Cover invalid data, legacy names, two approvals, cancellation, restart, both mock providers and full-body placement.
2. Implement themeDraft(data), saveTheme(root,input) and listThemes(root) in server/themes.ts. Reuse server/backgrounds.ts locking and enforce normalized names on writes.
3. Add roomArt(input,theme) and checkPicture(png,floorLine) in server/room-art.ts. Use staticSvg and prepareSet before approval. Test off-palette stops, unsafe elements and the call limit.
4. Implement RoomJobs and roomRoutes in server/rooms.ts. Wire through server/index.ts. Add project copy and default theme routes in server/projects.ts.
5. Extract BackgroundPanel and reuse its library in Projects. Exercise the mock office through ports 5181 and 5191. Compare Studio and Projects previews with decoded MP4s, review, run TypeScript and Vitest, then publish evidence.
