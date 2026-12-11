import SwiftUI

// First screen the app opens on. Calm and minimal: a short list of the parts of the app, with the main action filled in.
struct HomeView: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                NavigationLink {
                    HowItWorksView()
                } label: {
                    HomeButton(title: "How a scan works", systemImage: "list.number")
                }

                NavigationLink {
                    CaptureScreen()
                        .navigationBarTitleDisplayMode(.inline)
                } label: {
                    HomeButton(title: "Start a scan", systemImage: "record.circle", primary: true)
                }

                NavigationLink {
                    SessionListView()
                } label: {
                    HomeButton(title: "Manage Sessions", systemImage: "list.bullet")
                }

                NavigationLink {
                    ViewerScreen()
                } label: {
                    HomeButton(title: "View a scan", systemImage: "cube.transparent")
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

                Text("Version \(AppInfo.version) (build \(AppInfo.build))")
                    .font(.footnote)
                    .foregroundStyle(HomeStyle.muted)
                    .padding(.top, 12)
                    .padding(.bottom, 8)
            }
            .padding(.horizontal, 20)
            .padding(.top, 16)
            .frame(maxWidth: .infinity)
        }
        .background(HomeStyle.background.ignoresSafeArea())
        .navigationTitle("Shimmy Splat Scan")
        .navigationBarTitleDisplayMode(.inline)
    }
}

// Colours for the home screen only: warm off-white, one teal for the main action, grey text.
enum HomeStyle {
    static let background = Color(hex: 0xF7F6F3)
    static let card = Color(hex: 0xFFFFFF)
    static let ink = Color(hex: 0x1F2A2E)
    static let muted = Color(hex: 0x6B7A7F)
    static let accent = Color(hex: 0x2F5D62)
    static let onAccent = Color(hex: 0xFFFFFF)
}

// One button on the home screen. Full width, at least 52 points tall (44 is Apple's minimum for a finger).
struct HomeButton: View {
    let title: String
    let systemImage: String
    var primary: Bool = false

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .frame(width: 26)
                .foregroundStyle(primary ? HomeStyle.onAccent : HomeStyle.accent)
            Text(title)
                .font(.body.weight(.medium))
            Spacer()
            Image(systemName: "chevron.right")
                .font(.footnote)
                .foregroundStyle(primary ? HomeStyle.onAccent.opacity(0.75) : HomeStyle.muted)
        }
        .foregroundStyle(primary ? HomeStyle.onAccent : HomeStyle.ink)
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity, minHeight: 52)
        .background(RoundedRectangle(cornerRadius: 14).fill(primary ? HomeStyle.accent : HomeStyle.card))
    }
}
