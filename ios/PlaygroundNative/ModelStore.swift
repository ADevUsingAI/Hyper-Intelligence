import Foundation
import CryptoKit

enum ModelStoreError: LocalizedError {
    case invalidResponse
    case httpStatus(Int)
    case incompleteModel(String)
    case checksumUnavailable(String)
    case checksumMismatch(String)
    case unsafePath(String)
    case emptyModel
    case insufficientStorage

    var errorDescription: String? {
        switch self {
        case .invalidResponse: return "モデル配布元から正しい応答を受け取れませんでした。"
        case .httpStatus(let code): return "モデル配布元への接続に失敗しました (HTTP \(code))。"
        case .incompleteModel(let name): return "モデルに必要なファイルがありません: \(name)"
        case .checksumUnavailable(let name): return "検証用ハッシュが見つかりません: \(name)"
        case .checksumMismatch(let name): return "ダウンロードしたファイルの整合性を確認できませんでした: \(name)"
        case .unsafePath(let name): return "不正なファイルパスを検出しました: \(name)"
        case .emptyModel: return "ダウンロード対象のモデルファイルが見つかりませんでした。"
        case .insufficientStorage: return "モデルの保存に必要な空き容量が足りません。不要なファイルを削除して、少なくとも約2.5GB以上の空きを確保してください。"
        }
    }
}

private struct HubFile: Decodable {
    let type: String
    let path: String
    let size: Int64?
}

final class ModelStore {
    static let repository = "CommuniDev/sd-turbo-coreml"
    static let modelDirectoryName = "playground-sd-turbo-coreml"
    private static let apiRoot = "https://huggingface.co"
    private static let allowedModelDirectories = [
        "Unet.mlmodelc/",
        "TextEncoder.mlmodelc/",
        "VAEDecoder.mlmodelc/",
        "SafetyChecker.mlmodelc/"
    ]
    private static let requiredPaths = [
        "Unet.mlmodelc",
        "TextEncoder.mlmodelc",
        "VAEDecoder.mlmodelc",
        "SafetyChecker.mlmodelc",
        "vocab.json",
        "merges.txt"
    ]

    static func installedURL() -> URL? {
        guard let root = try? applicationSupportDirectory().appendingPathComponent(modelDirectoryName, isDirectory: true) else {
            return nil
        }
        let fm = FileManager.default
        guard requiredPaths.allSatisfy({ fm.fileExists(atPath: root.appendingPathComponent($0).path) }),
              fm.fileExists(atPath: root.appendingPathComponent("install-manifest.json").path) else {
            return nil
        }
        return root
    }

    static func removeInstalledModel() throws {
        let root = try applicationSupportDirectory().appendingPathComponent(modelDirectoryName, isDirectory: true)
        if FileManager.default.fileExists(atPath: root.path) {
            try FileManager.default.removeItem(at: root)
        }
    }

    static func install(progress: @escaping (String, Double) -> Void) async throws -> URL {
        if let existing = installedURL() { return existing }

        let fm = FileManager.default
        let support = try applicationSupportDirectory()
        let staging = support.appendingPathComponent(".playground-model-\(UUID().uuidString)", isDirectory: true)
        let finalURL = support.appendingPathComponent(modelDirectoryName, isDirectory: true)
        try fm.createDirectory(at: staging, withIntermediateDirectories: true)
        var keepStaging = true
        defer {
            if keepStaging { try? fm.removeItem(at: staging) }
        }

        progress("モデル構成を確認中…", 0.01)
        let (files, revision) = try await listModelFiles()
        guard !files.isEmpty else { throw ModelStoreError.emptyModel }

        let sumURL = try resolveURL(path: "SHA256SUMS", revision: revision)
        let (sumData, sumResponse) = try await URLSession.shared.data(from: sumURL)
        guard let sumHTTP = sumResponse as? HTTPURLResponse, (200..<300).contains(sumHTTP.statusCode) else {
            throw ModelStoreError.invalidResponse
        }
        let checksums = parseChecksums(String(decoding: sumData, as: UTF8.self))

        let totalBytes = max(1, files.reduce(Int64(0)) { $0 + max(0, $1.size ?? 0) })
        let availableBytes = try? support.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage
        if let availableBytes, availableBytes < totalBytes + 900 * 1024 * 1024 {
            throw ModelStoreError.insufficientStorage
        }
        var completedBytes: Int64 = 0

        for (index, file) in files.enumerated() {
            let relativePath = normalizeModelPath(file.path)
            try validateRelativePath(relativePath)

            let destination = staging.appendingPathComponent(relativePath)
            try fm.createDirectory(at: destination.deletingLastPathComponent(), withIntermediateDirectories: true)

            let source = try resolveURL(path: "compiled/" + relativePath, revision: revision)
            let downloader = FileDownloadDelegate { written, expected in
                let denominator = max(Int64(1), expected > 0 ? expected : (file.size ?? 1))
                let currentFraction = Double(min(written, denominator)) / Double(denominator)
                let overall = min(0.98, (Double(completedBytes) + Double(file.size ?? 0) * currentFraction) / Double(totalBytes))
                progress("\(relativePath) をダウンロード中…", overall)
            }
            let (temporaryURL, response) = try await downloader.download(from: source)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                let status = (response as? HTTPURLResponse)?.statusCode ?? -1
                try? fm.removeItem(at: temporaryURL)
                throw ModelStoreError.httpStatus(status)
            }

            if let expectedSize = file.size {
                let actualSize = ((try? fm.attributesOfItem(atPath: temporaryURL.path)[.size]) as? NSNumber)?.int64Value
                guard actualSize == expectedSize else {
                    try? fm.removeItem(at: temporaryURL)
                    throw ModelStoreError.incompleteModel(relativePath)
                }
            }

            let checksumCandidates = [
                "compiled/" + relativePath,
                relativePath,
                "./compiled/" + relativePath,
                "./" + relativePath
            ]
            guard let expectedHash = checksumCandidates.compactMap({ checksums[$0] }).first else {
                try? fm.removeItem(at: temporaryURL)
                throw ModelStoreError.checksumUnavailable(relativePath)
            }
            let actualHash = try sha256(of: temporaryURL)
            guard actualHash.caseInsensitiveCompare(expectedHash) == .orderedSame else {
                try? fm.removeItem(at: temporaryURL)
                throw ModelStoreError.checksumMismatch(relativePath)
            }

            if fm.fileExists(atPath: destination.path) { try fm.removeItem(at: destination) }
            try fm.moveItem(at: temporaryURL, to: destination)

            completedBytes += file.size ?? 0
            let fraction = min(0.98, Double(completedBytes) / Double(totalBytes))
            progress("モデルを保存中 \(index + 1)/\(files.count)", fraction)
        }

        for path in requiredPaths {
            guard fm.fileExists(atPath: staging.appendingPathComponent(path).path) else {
                throw ModelStoreError.incompleteModel(path)
            }
        }

        let manifest: [String: String] = [
            "repository": repository,
            "revision": revision,
            "model": "SD-Turbo Core ML 6-bit",
            "installedAt": ISO8601DateFormatter().string(from: Date())
        ]
        let manifestData = try JSONSerialization.data(withJSONObject: manifest, options: [.prettyPrinted, .sortedKeys])
        try manifestData.write(to: staging.appendingPathComponent("install-manifest.json"), options: .atomic)

        if fm.fileExists(atPath: finalURL.path) { try fm.removeItem(at: finalURL) }
        try fm.moveItem(at: staging, to: finalURL)
        keepStaging = false
        progress("モデルの準備が完了しました", 1.0)
        return finalURL
    }

    private static func listModelFiles() async throws -> ([HubFile], String) {
        var components = URLComponents(string: "\(apiRoot)/api/models/\(repository)/tree/main/compiled")!
        components.queryItems = [
            URLQueryItem(name: "recursive", value: "true"),
            URLQueryItem(name: "expand", value: "true"),
            URLQueryItem(name: "limit", value: "1000")
        ]
        guard let url = components.url else { throw ModelStoreError.invalidResponse }
        let (data, response) = try await URLSession.shared.data(from: url)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw ModelStoreError.invalidResponse
        }
        let revision = http.value(forHTTPHeaderField: "X-Repo-Commit")
            .flatMap { $0.range(of: "^[0-9a-fA-F]{40}$", options: .regularExpression) != nil ? $0 : nil } ?? "main"

        let entries = try JSONDecoder().decode([HubFile].self, from: data)
        let wanted = entries.filter { entry in
            guard entry.type == "file" || entry.type == "blob" else { return false }
            let path = normalizeModelPath(entry.path)
            return allowedModelDirectories.contains(where: { path.hasPrefix($0) })
                || path == "vocab.json"
                || path == "merges.txt"
        }.sorted { $0.path < $1.path }
        return (wanted, revision)
    }

    private static func normalizeModelPath(_ path: String) -> String {
        if path.hasPrefix("compiled/") { return String(path.dropFirst("compiled/".count)) }
        return path
    }

    private static func validateRelativePath(_ path: String) throws {
        let components = path.split(separator: "/")
        guard !components.isEmpty,
              !path.hasPrefix("/"),
              !path.contains("\\"),
              !components.contains(".."),
              !components.contains(".") else {
            throw ModelStoreError.unsafePath(path)
        }
        let isAllowed = allowedModelDirectories.contains(where: { path.hasPrefix($0) })
            || path == "vocab.json"
            || path == "merges.txt"
        guard isAllowed else { throw ModelStoreError.unsafePath(path) }
    }

    private static func resolveURL(path: String, revision: String) throws -> URL {
        let encodedPath = path.split(separator: "/").map {
            String($0).addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? String($0)
        }.joined(separator: "/")
        guard let url = URL(string: "\(apiRoot)/\(repository)/resolve/\(revision)/\(encodedPath)") else {
            throw ModelStoreError.invalidResponse
        }
        return url
    }

    private static func parseChecksums(_ text: String) -> [String: String] {
        var result: [String: String] = [:]
        for line in text.split(whereSeparator: \.isNewline) {
            let fields = line.split(whereSeparator: \.isWhitespace)
            guard fields.count >= 2 else { continue }
            let hash = String(fields[0])
            var path = String(fields[1])
            if path.hasPrefix("*") { path.removeFirst() }
            result[path] = hash
        }
        return result
    }

    private static func sha256(of url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var hasher = SHA256()
        while true {
            let data = try handle.read(upToCount: 8 * 1024 * 1024) ?? Data()
            if data.isEmpty { break }
            hasher.update(data: data)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static func applicationSupportDirectory() throws -> URL {
        let directory = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }
}


private final class FileDownloadDelegate: NSObject, URLSessionDownloadDelegate {
    private let onProgress: (Int64, Int64) -> Void
    private var continuation: CheckedContinuation<(URL, URLResponse), Error>?
    private var session: URLSession?

    init(onProgress: @escaping (Int64, Int64) -> Void) {
        self.onProgress = onProgress
    }

    func download(from url: URL) async throws -> (URL, URLResponse) {
        try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            let configuration = URLSessionConfiguration.default
            configuration.timeoutIntervalForResource = 60 * 60
            let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
            self.session = session
            session.downloadTask(with: url).resume()
        }
    }

    func urlSession(
        _ session: URLSession,
        downloadTask: URLSessionDownloadTask,
        didWriteData bytesWritten: Int64,
        totalBytesWritten: Int64,
        totalBytesExpectedToWrite: Int64
    ) {
        onProgress(totalBytesWritten, totalBytesExpectedToWrite)
    }

    func urlSession(
        _ session: URLSession,
        downloadTask: URLSessionDownloadTask,
        didFinishDownloadingTo location: URL
    ) {
        guard let response = downloadTask.response else {
            continuation?.resume(throwing: ModelStoreError.invalidResponse)
            continuation = nil
            session.finishTasksAndInvalidate()
            return
        }

        let destination = FileManager.default.temporaryDirectory
            .appendingPathComponent("playground-download-\(UUID().uuidString)")
        do {
            try FileManager.default.moveItem(at: location, to: destination)
            continuation?.resume(returning: (destination, response))
        } catch {
            continuation?.resume(throwing: error)
        }
        continuation = nil
        session.finishTasksAndInvalidate()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error, let continuation {
            continuation.resume(throwing: error)
            self.continuation = nil
        }
        session.finishTasksAndInvalidate()
    }
}
