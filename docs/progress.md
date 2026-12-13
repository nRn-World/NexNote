# Progress

- Added `src/lib/previewMedia.ts` to block audio/video autoplay in thumbnails and control playback via `postMessage`.
- Added `src/components/CodePreviewPlayer.tsx` with `Play` / `Pause` / `Stop` controls (defaults to `stopped` on load).
- Fixed white-box Live Preview bug on Play/Stop/re-login in `src/App.tsx`, `src/lib/utils.ts`, `src/lib/previewMedia.ts`, and `src/components/CodePreviewPlayer.tsx` (verified via `tsc`, `vite build`, and live Chrome test).
- Next: Push/deploy updated NexNote build so `https://nrnworld.one/NexNote/` reflects the fix.
