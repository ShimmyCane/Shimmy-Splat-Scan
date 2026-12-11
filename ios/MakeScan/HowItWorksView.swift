import SwiftUI

// A sample run from start to finish. Shown from the home screen.
struct HowItWorksView: View {
    private let steps: [ProcessStep] = [
        ProcessStep(
            title: "Start",
            detail: "Hold the phone at chest height in a corner. Tap the round red button to start recording.",
            systemImage: "record.circle"),
        ProcessStep(
            title: "Walk slowly",
            detail: "Move along the walls at a slow pace. The grid at the bottom shows which parts of the room are seen. Red areas have not been seen yet.",
            systemImage: "figure.walk"),
        ProcessStep(
            title: "Stop",
            detail: "Tap the square to stop. If the phone locks during a recording, the recording stops and keeps what was captured.",
            systemImage: "stop.circle"),
        ProcessStep(
            title: "Copy to the PC",
            detail: "Open Sessions, tap the session, then Prepare zip. On Windows, copy the zip with iTunes or the Apple Devices app to a folder outside the repo.",
            systemImage: "desktopcomputer"),
        ProcessStep(
            title: "Check it",
            detail: "On the PC, run check_session.py on the zip. Any FAIL means the recording has a problem. Record again.",
            systemImage: "checkmark.seal"),
        ProcessStep(
            title: "View it",
            detail: "Open the viewer page in Chrome or Edge and load the zip. The scale is not yet checked against a tape measure, so do not trust sizes yet.",
            systemImage: "cube.transparent"),
    ]

    var body: some View {
        List {
            Section {
                Text("A sample run, from recording to the 3D view. The steps are the same every time.")
                    .foregroundStyle(.secondary)
            }

            Section {
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .top, spacing: 12) {
                        Text("\(index + 1)")
                            .font(.system(.headline, design: .monospaced))
                            .foregroundStyle(FeedbackStyle.red)
                            .frame(width: 24, alignment: .leading)
                        VStack(alignment: .leading, spacing: 4) {
                            Label(step.title, systemImage: step.systemImage)
                                .font(.headline)
                            Text(step.detail)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
        }
        .navigationTitle("How a scan works")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct ProcessStep {
    let title: String
    let detail: String
    let systemImage: String
}
