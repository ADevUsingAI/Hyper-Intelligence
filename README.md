# MOTION — Demo Loop

An iPhone-first full-screen PWA for cinematic, continuously animated visual loops. The viewing screen intentionally has no title, counter, navigation bar, or permanent controls.

## Features
- 30 individually authored WebGL visual motifs with continuous motion and cross-faded transitions.
- Automatic light/dark appearance detection (30 scenes × 2 appearance treatments).
- Swipe horizontally to change scenes; tap the center to pause; tap either side edge to step.
- Hidden settings opened by 15 quick taps in the upper-right corner.
- Up to 15 HTTPS video links saved locally. Direct MP4/WebM/MOV/HLS, YouTube, Vimeo, and other embeddable pages can be played in-app where supported.
- Full-screen PWA manifest, SVG favicon, iPhone home-screen icon, and versioned offline cache.
- Screen Wake Lock request while visible and supported.

## Install
1. Enable GitHub Pages for the `main` branch and root folder.
2. Open the resulting HTTPS URL in iPhone Safari.
3. Choose Share → Add to Home Screen.
4. Swipe to move between loops. Tap the center to pause/resume.
5. Tap the upper-right corner 15 times quickly to open settings.

## Screen awake limitation
The app requests the Screen Wake Lock API after the first user interaction and when returning to the foreground. This can prevent display sleep only while the browser and OS support and grant the request. A web app cannot change the iOS Auto-Lock system setting. iOS may release the lock when the app is backgrounded or under system power constraints.

## Video links
Links are stored in this browser's local storage on this device (maximum 15). Direct media URLs use a native video element; YouTube and Vimeo URLs are converted to embedded players; other HTTPS pages are opened in an iframe. Playback depends on provider embedding policies, authentication, and supported formats. Links are not synced between devices. The app does not download video files.

## Technical notes
- WebGL fragment shader rendering; no external runtime dependencies or analytics.
- CSS fallback if WebGL cannot be initialized.
- Service Worker uses a versioned cache and network-first navigation to detect new releases.
- Full-screen, wake-lock, and third-party video behavior depend partly on iOS and the source site. Test on the target device after publishing.
