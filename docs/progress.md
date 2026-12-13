# Progress

- Added `src/lib/previewMedia.ts` to block audio/video autoplay in thumbnails and control playback via `postMessage`.
- Added `src/components/CodePreviewPlayer.tsx` with `Play` / `Pause` / `Stop` controls (defaults to `stopped` on load).
- Fixed white-box Live Preview bug on Play/Stop/re-login in `src/App.tsx`, `src/lib/utils.ts`, `src/lib/previewMedia.ts`, and `src/components/CodePreviewPlayer.tsx`.
- Fixed large code cloud saving in `src/lib/noteStorage.ts` and `src/App.tsx` using pure Firestore gzip (`codeGz`) + chunk documents (`${noteId}__chunk_${i}`) since Firebase Storage is unprovisioned (HTTP 404).
- Deployed to `https://nrnworld.one/NexNote/` via GitHub Pages (`main`).
