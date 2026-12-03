# Fixes

- **Autoplay video/audio on login in NexNote:** Thumbnails (`Sidebar`, Top 5, `ProjectPickerModal`) and code previews (`App.tsx`, `CommunityView`, `UserProfilePage`) rendered raw `srcDoc` iframes immediately with sound; fixed by defaulting previews to `stopped` with silent thumbnail guard and adding `Play`/`Pause`/`Stop` controls.
