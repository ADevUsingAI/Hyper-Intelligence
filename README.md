# Playground

iPhone-first PWA with a near-native Image Playground-inspired composition screen.

## UI

- Black, full-screen image composition view
- Top style selector with Animation, Illustration, Sketch, Genmoji and ChatGPT choices
- Floating removable concept bubbles, up to seven concepts
- Swipeable concept groups: themes, expressions, costumes, accessories and places
- Circular suggestion thumbnails and bottom prompt composer
- Local image library with share/save actions
- Home Screen display name: **Playground**

The layout is based on the interaction structure documented in Apple's iOS 26 Image Playground guide. This is an independent implementation and does not include Apple's assets, private model, or proprietary rendering code.

## Local image generation

The app uses Janus-Pro-1B through Transformers.js and WebGPU. First-time model download is approximately 2.25 GiB. The model and generated images are handled by the browser locally after download.

**Important:** iPhone 12 mini memory is a limiting factor. Loading a 2.25 GiB model plus GPU allocations may fail or cause Safari to terminate the tab. The model is not Apple’s model, and matching Apple’s image quality or a generation time under 10 seconds is not guaranteed. Photo/person-conditioned generation and targeted object editing are not implemented in this version.

## Notifications

A foreground completion notification can be shown after permission is granted. The service worker can display externally delivered Web Push messages, but this repository does not contain a VAPID key pair or push server. iOS may suspend local generation while the PWA is backgrounded; the app cannot promise a background completion notification.

## Deploy and install

GitHub Actions builds and deploys the Vite app to GitHub Pages on every push to `main`.

Open the Pages URL in iPhone Safari, then Share → Add to Home Screen. The saved icon name is **Playground**.

## Development

```bash
npm install
npm run dev
npm run build
```
