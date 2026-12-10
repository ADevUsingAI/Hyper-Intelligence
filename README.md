# Playground

PWA-first image playground. モデル取得後は画像生成を端末内で実行します。プロンプトや生成画像を推論サーバーへ送信しません。

## 実行モデル

### iPhone / iPad Safari
- NanoDiffuser-iOS INT8
- モデル一式：約475 MB
- 512 × 512、1ステップ生成
- ONNX Runtime WebAssembly CPU
- 初回取得後はCache APIに保存し、オフライン生成に対応

iPhoneではONNX Runtime WebGPUの非対応環境を避けるためCPUモデルを維持しています。iPhone 12 miniでの実測速度・連続生成安定性は未検証です。

### WebGPU対応のPC / Android
- MiniT2I-B-16-MF-compact-webgpu-int8
- モデル一式：約314 MB
- 512 × 512、4ステップを1つのONNXグラフに統合
- ONNX Runtime WebGPU
- WebGPUと \`shader-f16\` 対応GPUが必要
- 初回取得後はCache APIに保存し、オフライン生成に対応

公開者のベンチマークはApple M3 Max上のChromeで約0.55秒/枚です。これは特定環境の測定値であり、全端末で同じ速度になる保証はありません。

従来のJanus Pro 1Bブラウザモデル（約2.25 GB）から置き換え、モデル容量を約86%削減しました。軽量モデルのため、大型モデルと同等の画質・指示追従を保証するものではありません。

## 初回セットアップ
1. オンライン状態でアプリを開きます。
2. 生成ボタンを押し、表示される容量とライセンスを確認します。
3. モデル保存が完了するまで待ちます。
4. 2回目以降はキャッシュ済みモデルから生成できます。通信を切ってオフライン動作も確認できます。

ブラウザーがサイトデータを削除した場合や空き容量が不足した場合は再ダウンロードが必要です。

## 写真・参照画像
写真はローカルライブラリに保存されます。現行のテキスト生成モデルは、写真を入力条件にした画像編集には対応していません。

## モデルとライセンス
- PC / Android: [MiniT2I compact WebGPU INT8](https://huggingface.co/cfahlgren1/MiniT2I-B-16-MF-compact-webgpu-int8) — MIT
- iPhone / iPad: [NanoDiffuser-iOS INT8](https://huggingface.co/utkucoban/NanoDiffuser-iOS) — CreativeML Open RAIL++-M

各モデルカードとライセンスを確認して利用してください。

## Build and verification
\`\`\`sh
npm install
npm run build
npm run verify:pwa
npm run verify:runtime
npm run verify:nanodiffuser
npm run verify:minit2i
\`\`\`

GitHub Actionsのビルド検証は実機での速度、画質、連続動作を保証するベンチマークではありません。
