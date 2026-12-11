import SwiftUI
import WebKit

// The splat viewer (the same page as web/viewer.html on the PC), built into the app and run offline in a web view.
// Choose a session zip or a .ply from Files, as on the PC. Nothing is uploaded.
struct ViewerScreen: View {
    var body: some View {
        ViewerWebView()
            .background(FeedbackStyle.paper.ignoresSafeArea())
            .navigationTitle("View a scan")
            .navigationBarTitleDisplayMode(.inline)
    }
}

// Loads the bundled viewer from the app's WebBundle folder. CI copies the repo's web/ folder there before the build.
struct ViewerWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        webView.isOpaque = false
        webView.backgroundColor = UIColor(FeedbackStyle.paper)
        webView.scrollView.bounces = false

        if let folder = Bundle.main.resourceURL?.appendingPathComponent("WebBundle", isDirectory: true) {
            let page = folder.appendingPathComponent("viewer.html")
            if FileManager.default.fileExists(atPath: page.path) {
                webView.loadFileURL(page, allowingReadAccessTo: folder)
                return webView
            }
        }
        webView.loadHTMLString(
            "<p style='font-family:-apple-system;padding:24px'>The viewer is missing from this build.</p>",
            baseURL: nil)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
