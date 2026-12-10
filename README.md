# Playground

PWA-first image playground. モデル取得後は画像生成を端末内で実行します。プロンプトや生成画像を推論サーバーへ送信しません。

## 実行モデル

### iPhone / iPad Safari
- 第一候補：MiniT2I-B-16-MF-compact-webgpu-int8
- モデル一式：約314 MB
- 512 × 512、4ステップ統合モデル
- ONNX Runtime WebGPU（WebGPU + shader-f16 が使える場合）
- GPUメモリ不足や初期化失敗時はNanoDiffuser CPU互換モデルへ切替可能

### CPU互換モード（iPhone / iPad）
- NanoDiffuser-iOS INT8
- モデル一式：約475 MB
- 512 × 512、1ステップ生成
- ONNX Runtime WebAssembly CPU
- WebGPUが使えない環境、またはWebGPUモデルが動かない環境向け
- 初回取得後はCache APIに保存し、オフライン生成に対応

### WebGPU対応のPC / Android
- MiniT2I-B-16-MF-compact-webgpu-int8
- モデル一式：約314 MB
- 512 × 512、4ステップを1つのONNXグラフに統合
- ONNX Runtime WebGPU
- WebGPUと `shader-f16` 対応GPUが必要

MiniT2Iは従来のJanus Pro 1Bブラウザモデル（約2.25 GB）から容量を削減した軽量モデルです。公開者のベンチマークはApple M3 Max上のChromeで約0.55秒/枚ですが、特定環境の測定値であり、iPhone 12 miniを含むすべての端末で同じ速度・画質・安定性を保証するものではありません。特にモバイルSafariではGPUメモリ上限に達する可能性があります。WebGPUで失敗した場合はCPU互換モードを選択してください。

## 初回セットアップ
1. オンライン状態でアプリを開きます。
2. 初回モデルの容量とライセンスを確認してダウンロードします。
3. ダウンロード完了後はキャッシュ済みモデルから生成できます。
4. オフライン動作は、モデル取得後に通信を切って確認できます。

ブラウザーがサイトデータを削除した場合や空き容量が不足した場合は再ダウンロードが必要です。

## 写真・参照画像
写真はローカルライブラリに保存されます。現行のテキスト生成モデルは、写真を入力条件にした画像編集には対応していません。

## モデルとライセンス
- MiniT2I compact WebGPU INT8 — [MIT](https://huggingface.co/cfahlgren1/MiniT2I-B-16-MF-compact-webgpu-int8)
- NanoDiffuser-iOS INT8 — [CreativeML Open RAIL++-M](https://huggingface.co/utkucoban/NanoDiffuser-iOS)

## Build and verification
```sh
npm install
npm run build
npm run verify:pwa
npm run verify:runtime
npm run verify:nanodiffuser
npm run verify:minit2i
npm run verify:theme
npm run verify:interactions
```

GitHub Actionsの静的検査・ビルド成功は、iPhone実機での速度、画質、クラッシュ率、連続動作を保証するベンチマークではありません。
