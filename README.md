# Playground

iPhone-first PWA with an Image Playground-inspired composition screen.

## iPhone 12-series status

The interface, local image library, and photo import are designed to run on iPhone Safari and Home Screen web apps. The current generation engine is Janus-Pro-1B (approximately 2.25 GB of model weights). The model's full WebGPU/WASM memory footprint has not been validated on iPhone 12-series hardware, so the app deliberately does not start this download on iOS. Removing that guard would not make the model compatible; it could cause Safari to terminate.

A verified smaller image-generation model and an iPhone-tested runtime are still required before local AI generation can be enabled safely. No cloud endpoint or paid API is silently substituted.

## Photo and person import

The person and photo controls open the standard device photo picker. Selected images are decoded, normalized to JPEG, reduced to a maximum 1440-pixel edge, stored locally in IndexedDB, shown as removable thumbnails, and restored on the next launch. Limits: three person images and six photos, each source file up to 30 MB.

The current generation wrapper accepts text prompts only. Imported photos are stored and displayed as references but are not passed into AI generation. The web platform does not expose Apple's private People/Photos face-album picker.

## App icon

The app uses an original iridescent character-in-a-bubble icon. It is not Apple's original artwork. Safari favicon, Apple touch icon, and PWA manifest icons are supplied separately. The service worker uses a versioned shell cache and cache-busting icon URLs.

## Build and deploy

```sh
npm install
npm run build
```

GitHub Actions deploys to GitHub Pages on pushes to main. The Home Screen label is **Playground**.
