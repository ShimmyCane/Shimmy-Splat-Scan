import SwiftUI

// Top line under the tracking text: how many points are tracked and how many are well seen.
struct FeedbackCountLine: View {
    let snapshot: FeedbackSnapshot?

    var body: some View {
        let total = snapshot?.total ?? 0
        let share = Int((snapshot?.wellSeenShare ?? 0) * 100)
        Text("Points \(total.formatted()) · well seen \(share)%")
            .font(.system(.footnote, design: .monospaced))
            .foregroundStyle(FeedbackStyle.paper.opacity(0.9))
    }
}

// The bottom strip: mini map and legend (three dots, as in the mockup).
struct FeedbackBottomStrip: View {
    let snapshot: FeedbackSnapshot?

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            PathMapView(snapshot: snapshot)
            VStack(alignment: .leading, spacing: 4) {
                legendRow(FeedbackStyle.red, "seen 1–2 views")
                legendRow(FeedbackStyle.amber, "seen 3–5 views")
                legendRow(FeedbackStyle.green, "seen 6+ views")
                Text("Map: camera path. Arrows show where the camera looked.")
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(FeedbackStyle.paper.opacity(0.9))
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(10)
        .background(FeedbackStyle.hud)
        .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.4), lineWidth: 1))
    }

    private func legendRow(_ colour: Color, _ label: String) -> some View {
        HStack(spacing: 6) {
            Circle()
                .fill(colour)
                .overlay(Circle().stroke(FeedbackStyle.ink, lineWidth: 0.6))
                .frame(width: 10, height: 10)
            Text(label)
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(FeedbackStyle.paper)
        }
    }
}
