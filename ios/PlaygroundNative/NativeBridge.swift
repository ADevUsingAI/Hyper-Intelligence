import Foundation
import WebKit

final class NativeBridge: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private let generator = CoreMLImageGenerator()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        let requestID = body["requestId"] as? String ?? UUID().uuidString

        switch type {
        case "generate":
            guard let prompt = body["prompt"] as? String, !prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                send(["type": "error", "requestId": requestID, "message": "画像の説明を入力してください。"])
                return
            }
            guard let modelURL = ModelStore.installedURL() else {
                send(["type": "modelRequired", "requestId": requestID])
                return
            }
            generator.generate(
                prompt: prompt,
                modelURL: modelURL,
                progress: { [weak self] step, count in
                    self?.send([
                        "type": "generationProgress",
                        "requestId": requestID,
                        "step": step,
                        "stepCount": count
                    ])
                },
                completion: { [weak self] result in
                    switch result {
                    case .success(let imageData):
                        self?.send([
                            "type": "imageGenerated",
                            "requestId": requestID,
                            "imageBase64": imageData.base64EncodedString()
                        ])
                    case .failure(let error):
                        self?.send([
                            "type": "error",
                            "requestId": requestID,
                            "message": error.localizedDescription
                        ])
                    }
                }
            )

        case "installModel":
            Task { [weak self] in
                do {
                    let _ = try await ModelStore.install { title, fraction in
                        self?.send([
                            "type": "modelDownloadProgress",
                            "requestId": requestID,
                            "title": title,
                            "progress": fraction
                        ])
                    }
                    self?.send(["type": "modelInstalled", "requestId": requestID])
                } catch {
                    self?.send([
                        "type": "error",
                        "requestId": requestID,
                        "message": "モデルの準備に失敗しました。\(error.localizedDescription)"
                    ])
                }
            }

        case "clearModel":
            do {
                try ModelStore.removeInstalledModel()
                send(["type": "modelRemoved", "requestId": requestID])
            } catch {
                send(["type": "error", "requestId": requestID, "message": error.localizedDescription])
            }

        default:
            break
        }
    }

    private func send(_ message: [String: Any]) {
        guard JSONSerialization.isValidJSONObject(message),
              let data = try? JSONSerialization.data(withJSONObject: message, options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return }

        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.PlaygroundNative && window.PlaygroundNative.receive && window.PlaygroundNative.receive(\(json));")
        }
    }
}
