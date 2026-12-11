import SwiftUI

// Common questions. Kept short; the full install steps are in ios/SIDELOAD.md.
struct HelpView: View {
    private let items: [HelpItem] = [
        HelpItem(
            question: "What do I need?",
            answer: "An iPhone XR or SE (3rd generation), a Windows PC, a USB cable, and a free Apple ID for installing the app."),
        HelpItem(
            question: "The app stopped opening.",
            answer: "A free Apple ID install lasts 7 days. Install the newest build again with Sideloadly, from the PC."),
        HelpItem(
            question: "The phone says Untrusted Developer.",
            answer: "Open Settings, then General, then VPN & Device Management. Tap your Apple ID, then Trust."),
        HelpItem(
            question: "Where are my recordings?",
            answer: "On the phone, under Sessions, until you delete them. Copy each one to the PC before you delete it. Nothing is uploaded anywhere."),
        HelpItem(
            question: "A session says \"did not stop cleanly\".",
            answer: "The app closed while it was recording. Check the session on the PC. Keep it if the check passes."),
        HelpItem(
            question: "The phone is getting hot.",
            answer: "Stop the recording and let the phone cool before you record again. A warning shows at the top while recording."),
        HelpItem(
            question: "Are the sizes accurate?",
            answer: "Not yet. The target is within 1 inch, but it has not been checked against a tape measure. Do not rely on sizes until it has."),
    ]

    var body: some View {
        List {
            ForEach(items) { item in
                VStack(alignment: .leading, spacing: 6) {
                    Text(item.question)
                        .font(.headline)
                    Text(item.answer)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
            }
        }
        .navigationTitle("Help")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct HelpItem: Identifiable {
    let question: String
    let answer: String

    var id: String { question }
}
