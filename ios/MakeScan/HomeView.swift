import SwiftUI

// First screen the app opens on. Says what the app does and links to each part of the app.
struct HomeView: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                AppMark()
                    .padding(.top, 24)

                Text("Shimmy Splat Scan")
                    .font(.system(.largeTitle, design: .serif).weight(.semibold))
                    .foregroundStyle(FeedbackStyle.ink)

                Text("Walk slowly around a room with your iPhone. The app records the video and where the camera was for each frame. Copy the recording to your PC, and it builds a 3D view you can walk through.")
                    .font(.body)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(FeedbackStyle.ink.opacity(0.8))
                    .padding(.horizontal, 24)

                VStack(spacing: 12) {
                    NavigationLink {
                        CaptureScreen()
                            .navigationBarTitleDisplayMode(.inline)
                    } label: {
                        HomeButton(title: "Start a scan", systemImage: "record.circle", solid: true)
                    }

                    NavigationLink {
                        SessionListView()
                    } label: {
                        HomeButton(title: "Sessions", systemImage: "list.bullet")
                    }

                    NavigationLink {
                        ViewerScreen()
                    } label: {
                        HomeButton(title: "View a scan", systemImage: "cube.transparent")
                    }

                    NavigationLink {
                        HowItWorksView()
                    } label: {
                        HomeButton(title: "How a scan works", systemImage: "list.number")
                    }

                    NavigationLink {
                        HelpView()
                    } label: {
                        HomeButton(title: "Help", systemImage: "questionmark.circle")
                    }

                    NavigationLink {
                        VersionLogView()
                    } label: {
                        HomeButton(title: "Version history", systemImage: "clock.arrow.circlepath")
                    }
                }
                .padding(.horizontal, 20)

                Text("Version \(AppInfo.version) (build \(AppInfo.build))")
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundStyle(FeedbackStyle.ink.opacity(0.6))
                    .padding(.bottom, 24)
            }
            .frame(maxWidth: .infinity)
        }
        .background(FeedbackStyle.paper.ignoresSafeArea())
        .navigationTitle("Shimmy Splat Scan")
        .navigationBarTitleDisplayMode(.inline)
    }
}

// Logo: a square with soft edges and the words "Shimmy 3D Scan". Same design as the app icon.
struct AppMark: View {
    var body: some View {
        VStack(spacing: 2) {
            Text("Shimmy")
                .font(.system(size: 18, weight: .medium, design: .serif))
            Text("3D Scan")
                .font(.system(size: 24, weight: .bold, design: .serif))
        }
        .foregroundStyle(FeedbackStyle.paper)
        .frame(width: 120, height: 120)
        .background(RoundedRectangle(cornerRadius: 26).fill(FeedbackStyle.ink))
        .accessibilityLabel("Shimmy 3D Scan logo")
    }
}

// One large button on the home screen. Full width, at least 60 points tall for a finger.
struct HomeButton: View {
    let title: String
    let systemImage: String
    var solid: Bool = false

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .frame(width: 28)
            Text(title)
                .font(.headline)
            Spacer()
            Image(systemName: "chevron.right")
                .font(.footnote)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, minHeight: 60)
        .foregroundStyle(solid ? FeedbackStyle.paper : FeedbackStyle.ink)
        .background(solid ? FeedbackStyle.ink : FeedbackStyle.card)
        .overlay(Rectangle().stroke(FeedbackStyle.ink, lineWidth: 1.5))
    }
}
