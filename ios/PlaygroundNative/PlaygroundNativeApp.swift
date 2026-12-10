import SwiftUI

@main
struct PlaygroundNativeApp: App {
    var body: some Scene {
        WindowGroup {
            WebShellView()
                .ignoresSafeArea()
                .preferredColorScheme(.dark)
        }
    }
}
