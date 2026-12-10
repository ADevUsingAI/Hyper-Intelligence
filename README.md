# Playground

iPhone-first PWA with an Image Playground-inspired composition screen.

## iOS Safari execution safety

The inference package is now loaded with a dynamic import only after a compatible browser starts model setup. Opening the PWA on iPhone does not download or initialize the worker/AI runtime bundle. Both the model loader and setup flow keep an explicit iOS guard; an accidental internal call to the client factory is also rejected on iOS.

This is an intentional safety boundary, not an iPhone generation implementation. The current `web-txt2img` SD-Turbo adapter advertises WebGPU and experimental WASM paths; it does not implement the ONNX Runtime WebGL execution provider. Its WASM path is explicitly described by that project's maintainers as experimental and not recommended for production. The SD-Turbo assets are approximately 2.34 GiB, so enabling this fallback would not establish reliable operation on an iPhone 12 mini.

For a local/offline iPhone 12 mini generation engine, the supported direction is a native iOS host using Apple's Core ML Stable Diffusion pipeline and a converted mobile model. Apple's project documents iOS 16.2+ and A14-class devices, and includes an historical iPhone 12 mini benchmark for a particular 512×512 Stable Diffusion 2.1 configuration. That benchmark is not a guarantee for this app. Apple also documents memory-reduction options and warns that peak memory can exceed 2 GB. A native Xcode project, model conversion/distribution, signing, and physical-device validation are separate work; none is provided by a Safari PWA or completed by this repository update.

References:
- [ONNX Runtime Web compatibility](https://onnxruntime.ai/docs/get-started/with-javascript/web.html)
- [web-txt2img SD-Turbo adapter](https://github.com/lacerbi/web-txt2img/blob/main/packages/web-txt2img/src/adapters/sd-turbo.ts)
- [Apple ml-stable-diffusion](https://github.com/apple-aiml-research/ml-stable-diffusion)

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


## Native iPhone generation (Core ML)

The repository now includes an iOS companion host under `ios/`. It keeps the existing Playground web UI in a WKWebView and routes generation requests to Apple's `StableDiffusion` Swift package. The first run asks the user to review the model card and licence, then downloads the iPhone-targeted 6-bit SD-Turbo Core ML bundle from Hugging Face. It also downloads and keeps the SafetyChecker model enabled. Inference uses `cpuAndNeuralEngine`, four DPM-Solver++ steps, and Apple's `reduceMemory` mode.

The selected public model reports 623 MB UNet, 304 MB text encoder, 95 MB VAE decoder, 580 MB safety checker, plus tokenizer files. It is a 512×512 distilled model; it is not quality-equivalent to a full 20-step Stable Diffusion model or Apple's Image Playground. The model card states its use follows the Stability AI Community License and Acceptable Use Policy. Review those terms before downloading.

**Important:** this native companion is a separate iOS app, not a capability that Safari can gain by installing the PWA. The Xcode project is generated from `ios/project.yml` with XcodeGen. Build and installation on a physical iPhone require macOS/Xcode and code signing with an Apple development team. GitHub Actions can compile the iOS Simulator app, but cannot sign and install it onto a personal iPhone using the repository alone. Real iPhone 12 mini memory, thermal, and latency validation is still required before calling the native engine production-ready.

References:
- Apple Core ML Stable Diffusion: https://github.com/apple-aiml-research/ml-stable-diffusion
- iPhone-targeted SD-Turbo Core ML model: https://huggingface.co/CommuniDev/sd-turbo-coreml
- Stability AI Acceptable Use Policy: https://stability.ai/use-policy

### Build the native companion

On macOS with Xcode installed:

```sh
brew install xcodegen
cd ios
xcodegen generate --spec project.yml
open PlaygroundNative.xcodeproj
```

Select an iPhone 12 mini or newer iPhone device, set your Apple development Team in Signing & Capabilities, and run. On first use, review the model licence and download the model over Wi-Fi. The model is kept in the app's Application Support directory; generation itself runs locally after installation.


## Verified build status

The current native project has been generated with XcodeGen, its Apple Stable Diffusion Swift package dependencies resolved, and a generic iOS Simulator build completed successfully in GitHub Actions. This confirms the Xcode project and Swift sources compile for the simulator target. It does not prove that the model downloads successfully or that generation completes on an iPhone 12 mini. A signed device build and physical-device performance/memory/thermal tests remain required.
