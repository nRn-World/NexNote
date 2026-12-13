# Progress

- Added `src/lib/previewMedia.ts` to block audio/video autoplay in thumbnails and control playback via `postMessage`.
- Added `src/components/CodePreviewPlayer.tsx` with `Play` / `Pause` / `Stop` controls (defaults to `stopped` on load).
- Fixed white-box Live Preview bug on Play/Stop/re-login in `src/App.tsx`, `src/lib/utils.ts`, `src/lib/previewMedia.ts`, and `src/components/CodePreviewPlayer.tsx`.
- Fixed large code cloud saving in `src/lib/noteStorage.ts` and `src/App.tsx` using pure Firestore gzip (`codeGz`) + chunk documents (`${noteId}__chunk_${i}`) since Firebase Storage is unprovisioned (HTTP 404).
- Fixed vertical scrolling on the home/dashboard page in `src/App.tsx` (`overflow-y-auto` + `min-h-0` + `shrink-0`).
- Redesigned home page into a modern 12-column Bento dashboard in `src/components/HomeDashboard.tsx` and `src/components/HomeWidgets.tsx` (removed duplicate Challenge banner, fixed text alignment, added note thumbnails, balanced 2-column grid for Recent Notes + right widgets).
- Added drag-and-drop reordering and full right-click context menu (pin, rename, duplicate, cover image, move to category, delete) to Recent Notes in `src/components/RecentNotesGrid.tsx` and `src/components/SortableRecentCard.tsx`, with persisted `order` sorting in `src/App.tsx`.
- Deployed to `https://nrnworld.one/NexNote/` via GitHub Pages (`main`).
