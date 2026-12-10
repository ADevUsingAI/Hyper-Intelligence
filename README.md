# Playground

iPhone-first PWA with an Image Playground-inspired composition screen.

## iPhone 12-series image generation

The current PWA engine uses `web-txt2img` with Janus-Pro-1B. Its model files are approximately 2.25 GB, before runtime buffers and working memory. The package also offers SD-Turbo, but that model is approximately 2.3 GB; swapping to it does not create a smaller iPhone model.

The important limitation is the execution path, not only the model size. Janus-Pro in this project uses a WebGPU browser runtime, while SD-Turbo uses ONNX Runtime Web. ONNX Runtime's current browser support table does not list WebGPU support for iOS Safari. The PWA therefore does not force a download or pretend that a model-name change makes iPhone 12-series operation stable.

Apple's `ml-stable-diffusion` project documents native Core ML execution on A14-generation iPhones, including an iPhone 12 mini benchmark for Stable Diffusion 2.1. Core ML is an Apple native framework; a Safari PWA cannot call it directly. A dependable offline iPhone implementation consequently needs a native iOS host with a Core ML generation engine. The PWA remains the interface and local library until that native runtime exists.

References:
- https://github.com/lacerbi/web-txt2img
- https://onnxruntime.ai/docs/get-started/with-javascript/web.html
- https://github.com/apple/ml-stable-diffusion

## Photo and person import

The person and photo controls open the standard device photo picker. Selected images are decoded, normalized to JPEG, reduced to a maximum 1440-pixel edge, stored locally in IndexedDB, shown as removable thumbnails, and restored on the next launch. Limits: three person images and six photos, each source file up to 30 MB.

The current generation wrapper accepts text prompts only. Imported photos are stored and displayed as references but are not passed into AI generation. The web platform does not expose Apple's private People/Photos face-album picker.

## App icons

The app publishes a dedicated 180×180 Apple touch icon, a PWA manifest icon, 16×16 and 32×32 PNG favicons, and a multi-size ICO favicon. The service worker cache is versioned and includes the new assets.

After this deployment, remove the old Home Screen shortcut and add the site again from Safari so iOS fetches the new Apple touch icon.

## Build, asset verification, and deploy

```sh
npm install
npm run build
npm run verify:pwa
```

GitHub Actions builds, verifies the PWA icon assets, and deploys to GitHub Pages on pushes to main. The Home Screen label is **Playground**.
