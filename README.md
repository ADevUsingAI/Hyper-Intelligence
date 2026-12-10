# Playground

An iPhone-first image playground with a web interface and a native iOS Core ML generation host.

## Runtime modes

### Browser / PWA

- The existing Playground interface, photo picker, local image library, style presets, and prompt composer run as a PWA.
- Desktop browsers with WebGPU use the existing Janus-Pro-1B browser engine.
- iPhone Safari and its Home Screen PWA can use the interface, photo picker, and local library, but cannot call Apple's Core ML framework. The PWA intentionally does not download the large browser model on iOS.
- The Safari version displays a link to the native iOS companion instead of pretending local generation works.

### Native iOS companion

The `ios/` directory contains a SwiftUI application that hosts the same published Playground interface in a `WKWebView`. Generation messages cross a narrow JavaScript-to-Swift bridge and are executed by Apple's `StableDiffusion` Swift package using Core ML.

The native app uses:

- Model: `CommuniDev/sd-turbo-coreml`, an iPhone-oriented 6-bit Core ML conversion of SD-Turbo.
- Generation: 512×512, four DPM-Solver++ steps, guidance 1.5.
- Compute units: CPU + Apple Neural Engine.
- Memory strategy: Apple's `reduceMemory` mode.
- Safety: `SafetyChecker.mlmodelc` is a required resource; safety checking remains enabled.
- Storage: models are downloaded once into the app's Application Support directory and verified against the repository's SHA-256 manifest before installation.

The model card reports approximately 623 MB for UNet, 304 MB for the text encoder, 95 MB for the VAE decoder, 580 MB for the safety checker, plus tokenizer resources (about 1.6 GB total). The model is distilled for speed and is limited to 512×512; its detail and style control are weaker than a full 20+ step Stable Diffusion 2.1 model. It is not an exact replacement for Apple's Image Playground.

The model is distributed under the Stability AI Community License (with its Acceptable Use Policy) and the safety checker has a separate OpenRAIL license. The app links to the model card and policies before the first download. Review the terms before accepting the download.

**Important installation limitation:** the native companion is a separate iOS app. Safari cannot acquire Core ML merely by installing the PWA. Building and installing on a physical iPhone requires macOS, Xcode, and an Apple development signing team. The GitHub Actions artifact is an iOS Simulator app; it is not an installable iPhone IPA. A simulator build does not establish successful inference on a physical iPhone 12 mini.

## iPhone 12 mini compatibility and remaining validation

Apple's Core ML Stable Diffusion documentation lists A14-class iPhones as supported hardware and includes a historical iPhone 12 mini benchmark for a different Stable Diffusion 2.1 configuration. It also cautions that model generation can exceed 2 GB peak memory and performance varies with model version, thermal state, and system load. The selected SD-Turbo conversion is designed for iPhone and uses 6-bit palettized weights, but this repository has not yet been run on a physical iPhone 12 mini.

Still required before production use:

1. Build and sign the native app with Xcode for a real iPhone.
2. Download the model on-device and verify every Core ML bundle loads.
3. Run repeated 512×512 generations on iPhone 12 mini, checking peak memory, thermal behavior, output quality, and crashes.
4. Verify the model download path against the current Hugging Face repository and complete a fresh install after clearing app data.

No zero-bug or real-device guarantee is claimed until those checks are completed.

## Photos and reference images

The current photo/person controls import and store reference images locally in IndexedDB, with thumbnails and deletion. They are not yet passed into the generation pipeline. Although the upstream model card also lists a VAE encoder for image-to-image use, this app currently downloads only the text-to-image components and does not implement photo-guided generation or face identity preservation.

## Build the PWA

```sh
npm install
npm run build
npm run verify:pwa
npm run verify:runtime
```

GitHub Actions builds, verifies PWA assets and runtime safety guards, then deploys the web app to GitHub Pages.

## Build the native iOS companion

Requirements: macOS with Xcode installed.

```sh
brew install xcodegen
cd ios
xcodegen generate --spec project.yml
open PlaygroundNative.xcodeproj
```

In Xcode, select an iPhone 12 mini device, choose your Apple development Team under Signing & Capabilities, and run. On first use, review the model licence and download the model over Wi-Fi. Model generation runs locally after the model has been installed.

The `Build native iOS companion` GitHub Actions workflow generates the Xcode project, resolves the Apple Stable Diffusion Swift package, builds for the iOS Simulator, and uploads the simulator app as an artifact. This verifies source compilation only; it does not sign an app for a physical iPhone.

## References

- Apple Core ML Stable Diffusion: https://github.com/apple-aiml-research/ml-stable-diffusion
- iPhone-targeted SD-Turbo Core ML model: https://huggingface.co/CommuniDev/sd-turbo-coreml
- Stability AI Acceptable Use Policy: https://stability.ai/use-policy
- ONNX Runtime Web browser compatibility: https://onnxruntime.ai/docs/get-started/with-javascript/web.html
- Original browser inference wrapper: https://github.com/lacerbi/web-txt2img
