import Foundation
import CoreML
import StableDiffusion
import UIKit

enum ImageGenerationError: LocalizedError {
    case safetyCheckerUnavailable
    case noImageReturned
    case pngEncodingFailed

    var errorDescription: String? {
        switch self {
        case .safetyCheckerUnavailable:
            return "安全判定モデルを読み込めませんでした。安全判定を無効化せず、生成を中止しました。"
        case .noImageReturned:
            return "画像が生成されませんでした。プロンプトを変えて再試行してください。"
        case .pngEncodingFailed:
            return "生成画像を保存用データに変換できませんでした。"
        }
    }
}

final class CoreMLImageGenerator {
    private let queue = DispatchQueue(label: "app.adevusingai.playground.coreml-generation", qos: .userInitiated)

    func generate(
        prompt: String,
        modelURL: URL,
        progress: @escaping (Int, Int) -> Void,
        completion: @escaping (Result<Data, Error>) -> Void
    ) {
        queue.async {
            do {
                let modelConfiguration = MLModelConfiguration()
                modelConfiguration.computeUnits = .cpuAndNeuralEngine

                let pipeline = try StableDiffusionPipeline(
                    resourcesAt: modelURL,
                    controlNet: [],
                    configuration: modelConfiguration,
                    disableSafety: false,
                    reduceMemory: true
                )

                guard pipeline.canSafetyCheck else {
                    throw ImageGenerationError.safetyCheckerUnavailable
                }

                try pipeline.loadResources()
                defer { pipeline.unloadResources() }

                var configuration = StableDiffusionPipeline.Configuration(prompt: prompt)
                configuration.stepCount = 4
                configuration.guidanceScale = 1.5
                configuration.schedulerType = .dpmSolverMultistepScheduler
                configuration.schedulerTimestepSpacing = .linspace
                configuration.seed = UInt32.random(in: UInt32.min...UInt32.max)
                configuration.imageCount = 1
                configuration.disableSafety = false

                let images = try pipeline.generateImages(configuration: configuration) { update in
                    progress(update.step + 1, update.stepCount)
                    return true
                }

                guard let first = images.first, let cgImage = first else {
                    throw ImageGenerationError.noImageReturned
                }
                guard let png = UIImage(cgImage: cgImage).pngData() else {
                    throw ImageGenerationError.pngEncodingFailed
                }
                completion(.success(png))
            } catch {
                completion(.failure(error))
            }
        }
    }
}
