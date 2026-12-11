import SwiftUI

// First screen the app opens on. Says what the app does and links to each part of the app.
struct HomeView: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                AppMark()
                    .padding(.top, 8)

                Text("Shimmy Splat Scan")
                    .font(.system(.title, design: .serif).weight(.semibold))
                    .foregroundStyle(FeedbackStyle.ink)

                VStack(spacing: 8) {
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
                    .padding(.bottom, 8)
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
        VStack(spacing: 1) {
            Text("Shimmy")
                .font(.system(size: 13, weight: .medium, design: .serif))
            Text("3D Scan")
                .font(.system(size: 17, weight: .bold, design: .serif))
        }
        .foregroundStyle(FeedbackStyle.paper)
        .frame(width: 84, height: 84)
        .background(RoundedRectangle(cornerRadius: 20).fill(FeedbackStyle.ink))
        .accessibilityLabel("Shimmy 3D Scan logo")
    }
}

// One button on the home screen. Full width, at least 52 points tall (44 is Apple's minimum for a finger).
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
        .frame(maxWidth: .infinity, minHeight: 52)
        .foregroundStyle(solid ? FeedbackStyle.paper : FeedbackStyle.ink)
        .background(solid ? FeedbackStyle.ink : FeedbackStyle.card)
        .overlay(Rectangle().stroke(FeedbackStyle.ink, lineWidth: 1.5))
    }
}
