# Playground

A PWA-first image playground. Image generation runs locally on the device; no inference server or API key is used.

## iPhone Safari / Home Screen PWA

The iPhone version uses **NanoDiffuser-iOS int8** with ONNX Runtime WebAssembly (CPU). It does not use Core ML, a native app, WebGPU, or a cloud inference API.

- Model package: approximately 475 MB.
- Output: 512 × 512.
- One-step SDXS text-to-image model.
- First launch downloads the model once and stores it in the browser Cache API.
- After the model and PWA shell are cached, generation can run offline.
- Inference runs in a dedicated Web Worker so the interface can remain responsive.
- ONNX text encoder, U-Net, and decoder sessions are released sequentially to reduce peak memory.

The model card documents an iPhone app using the same int8 ONNX model with ONNX Runtime's native CPU provider. This PWA instead uses ONNX Runtime WebAssembly. The model card's native-iPhone compatibility statement is **not** a benchmark of Safari/WebAssembly. iPhone 12 mini speed, memory use, and repeated-generation stability still require physical-device validation.

### First-time setup

1. Open the PWA while online.
2. Press Generate and accept the model download after reviewing the model licence.
3. Wait until the model package has been stored.
4. Once setup is complete, disconnect from the internet and test generation. The PWA shell and model files are cached locally.

If Safari evicts website data or the user clears website data, the model must be downloaded again. iOS may also reclaim browser storage under device-space pressure.

## Desktop browsers

Desktop browsers retain the existing WebGPU-based browser engine. The iPhone Safari path is separate and uses the smaller CPU model.

## Photos and reference images

Photos/person images are imported into the local library and stored in IndexedDB. They are not currently passed to the text-to-image model as image-to-image conditioning.

## Model and licence

Model: [utkucoban/NanoDiffuser-iOS — int8 package](https://huggingface.co/utkucoban/NanoDiffuser-iOS/tree/main/int8)

Base model: [IDKiro/sdxs-512-dreamshaper](https://huggingface.co/IDKiro/sdxs-512-dreamshaper)

The model is distributed under CreativeML Open RAIL++-M. Read the included model licence and use restrictions before use. The model is a one-step distilled model; it is not equivalent to a large multi-step Stable Diffusion model or Apple's Image Playground.

## Build and verification

```sh
npm install
npm run build
npm run verify:pwa
npm run verify:runtime
npm run verify:nanodiffuser
```

GitHub Actions builds the PWA and verifies that iOS uses only the local ONNX Runtime WebAssembly CPU engine. The build checks do not replace a real iPhone 12 mini test.

## Technical references

- [NanoDiffuser-iOS model card](https://huggingface.co/utkucoban/NanoDiffuser-iOS)
- [NanoDiffuser int8 package](https://huggingface.co/utkucoban/NanoDiffuser-iOS/tree/main/int8)
- [ONNX Runtime WebAssembly support](https://onnxruntime.ai/docs/get-started/with-javascript/web.html)
- [ONNX Runtime Web external data](https://onnxruntime.ai/docs/tutorials/web/large-models.html)
