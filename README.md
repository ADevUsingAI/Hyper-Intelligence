# Playground

PWA-first image playground. モデル取得後は画像生成を端末内で実行します。プロンプトや生成画像を推論サーバーへ送信しません。

## 実行モデル

### iPhone / iPad Safari
- NanoDiffuser-iOS INT8
- モデル一式：約475 MB
- 512 × 512、1ステップ生成
- ONNX Runtime WebAssembly CPU（1スレッド）
- iOS SafariではWebGPUを使用しません。
- CLIP・U-Net・デコーダーを順番に実行し、不要になったセッションと中間配列を解放してピークメモリを抑えます。
- 初回取得後はCache APIに保存し、オフライン生成に対応

**iOSでWebGPUを無効にしている理由：** ONNX Runtime Webの公式対応表ではiOS SafariのWebGPU Execution Providerはサポート対象外です。Safariで `navigator.gpu` が存在していても、ONNX RuntimeのWebGPU推論が使えるとは限りません。そのためiPhone / iPadではGPUアダプターを検査せず、CPUモデルに固定しています。

### WebGPU対応のPC / Android
- MiniT2I-B-16-MF-compact-webgpu-int8
- モデル一式：約314 MB
- 512 × 512、4ステップ統合モデル
- ONNX Runtime WebGPU
- WebGPUと `shader-f16` 対応GPUが必要
- JSEP WASMは初回シェルキャッシュではなく、必要になったときに取得・キャッシュ

MiniT2Iは従来のJanus Pro 1Bブラウザモデル（約2.25 GB）から容量を削減した軽量モデルです。モデル公開者のベンチマークはApple M3 Max上のChromeで約0.55秒/枚ですが、特定環境の測定値であり、すべての端末で同じ速度・画質・安定性を保証するものではありません。

## より小さいモデルについて

Pinhole-Sという約311 MBのONNXモデルも調査しました。ただし、256×256、英語プロンプトのみ、単純な単体アイコン・ステッカー向けで、複雑なシーンや人物の生成には向きません。一般的な画像生成や日本語入力を維持する目的には適さないため、現時点では採用していません。

## 初回セットアップ
1. オンライン状態でアプリを開きます。
2. 初回モデルの容量とライセンスを確認してダウンロードします。
3. ダウンロード完了後はキャッシュ済みモデルから生成できます。
4. オフライン動作は、モデル取得後に通信を切って確認できます。

ブラウザーがサイトデータを削除した場合や空き容量が不足した場合は再ダウンロードが必要です。

## 写真・参照画像
写真はローカルライブラリに保存されます。現行のテキスト生成モデルは、写真を入力条件にした画像編集には対応していません。

## モデルとライセンス
- iPhone / iPad: [NanoDiffuser-iOS INT8](https://huggingface.co/utkucoban/NanoDiffuser-iOS) — CreativeML Open RAIL++-M
- PC / Android: [MiniT2I compact WebGPU INT8](https://huggingface.co/cfahlgren1/MiniT2I-B-16-MF-compact-webgpu-int8) — MIT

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

GitHub Actionsの静的検査・ビルド成功は、iPhone 12 mini実機での速度、発熱、クラッシュ率、連続動作を保証するベンチマークではありません。
