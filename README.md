# Playground

iPhone-first PWA with an Image Playground-inspired composition screen.

## iPhone crash protection

The previous browser model path attempted to download and initialize Janus-Pro-1B (estimated at approximately 2.25 GiB) inside iOS Safari. Model files are only part of the memory cost: WebGPU and WASM allocations add to the same tab's memory pressure. The app now **blocks this model download on iOS** and clears the known partial model caches (`web-txt2img-v1` and `transformers-cache`) so repeated attempts do not keep crashing Safari.

This avoids the known failure path; it does not make Janus-Pro-1B run on an iPhone. No smaller high-quality on-device model has been verified as a safe replacement on iPhone 12 mini.

## Photo and person import

The person and photo controls now open the device photo picker. Selected images are decoded, normalized to JPEG, reduced to a maximum 1440-pixel edge, stored locally in IndexedDB, shown as removable thumbnails, and restored on the next launch. Limits: three person images and six photos, each source file up to 30 MB.

Important: the current Janus-Pro-1B wrapper accepts only a text prompt. Imported photos are displayed and stored as references but are **not** passed into AI generation. The web platform also does not expose Apple's private People/Photos face-album picker; the user selects images from the standard iOS photo picker.

## App icon

The app uses an original, pastel-iridescent character-in-a-bubble icon inspired by the visual style of the iOS 18 Image Playground app icon. It is not Apple's original artwork.

## Build and deploy

npm install
npm run build

GitHub Actions deploys to GitHub Pages on pushes to main. The Home Screen label is **Playground**.