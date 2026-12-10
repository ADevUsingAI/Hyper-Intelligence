# Playground — On-device Image Studio

An iPhone-first PWA for local text-to-image experiments.

## Current engine

- Model: Janus-Pro-1B (ONNX export through Transformers.js)
- Runtime: WebGPU in a module worker, via `web-txt2img`
- Model download: approximately 2.25 GiB on first setup; cached by the browser for subsequent sessions
- Image generation and saved gallery are local to the browser
- No generation API key or image-generation server is configured

## Important hardware limitation

This is an experimental browser runtime, not an Apple Image Playground replacement. The Janus-Pro-1B model is approximately 2.25 GiB before runtime/GPU allocations. On iPhone 12 mini, Safari may not have enough working memory for both model weights and WebGPU buffers. A tab termination or failed model load is possible. Do not assume Apple Image Playground-equivalent quality or a generation time under 10 seconds. The app checks WebGPU and storage before offering the download, but browsers do not expose a reliable per-tab memory budget.

The UI is an original design informed by common prompt-based creative workflows; it does not copy Apple's proprietary artwork or branding.

## Notifications

The service worker can display Web Push notifications when a push is delivered. A real remote push service requires a VAPID key pair and a server endpoint; no private key or push server is included. The app can show a foreground completion notification when it remains open and has notification permission. It cannot continue local image generation after iOS suspends or terminates the PWA.

## Install on iPhone

1. Deploy the repository with GitHub Pages.
2. Open the Pages URL in Safari.
3. Share → Add to Home Screen.
4. The home-screen label is **Playground**.

## Develop

```sh
npm install
npm run dev
npm run build
```

## Deploy

A GitHub Actions workflow builds the Vite app and deploys `dist/` to GitHub Pages on pushes to `main`.

## Local data

Generated images are saved in IndexedDB on the current device. Model weights are managed by the runtime/browser cache and may be evicted by Safari when storage pressure occurs. The app provides an option to clear the model cache.
