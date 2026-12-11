import ARKit
import SwiftUI
import simd

// Feature points drawn over the camera image, coloured by viewpoint count (4 pt dots), plus
// dashed markers for up to two low-coverage voxels in view. Does not take touches.
struct OverlayView: View {
    let snapshot: FeedbackSnapshot?

    var body: some View {
        GeometryReader { geo in
            let size = geo.size
            ZStack {
                Canvas { ctx, _ in
                    guard let s = snapshot else { return }
                    for p in s.visible {
                        guard let pt = projected(p.position, in: s, size: size) else { continue }
                        let r: CGFloat = 2
                        let rect = CGRect(x: pt.x - r, y: pt.y - r, width: 2 * r, height: 2 * r)
                        ctx.fill(Path(ellipseIn: rect), with: .color(FeedbackStyle.colour(forCount: p.count)))
                    }
                }
                let markers = lowMarkers(size: size)
                ForEach(markers.indices, id: \.self) { i in
                    let m = markers[i]
                    Circle()
                        .stroke(FeedbackStyle.red, style: StrokeStyle(lineWidth: 2, dash: [6, 4]))
                        .frame(width: 80, height: 80)
                        .position(m)
                    Text("Seen 1–2 times. Look from another angle.")
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(FeedbackStyle.red)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 3)
                        .background(FeedbackStyle.hud)
                        .overlay(Rectangle().stroke(FeedbackStyle.red, lineWidth: 1))
                        .position(x: m.x, y: m.y + 62)
                }
            }
            .frame(width: size.width, height: size.height)
        }
        .allowsHitTesting(false)
    }

    // Screen point for a world point, or nil if it is behind the camera or off screen.
    private func projected(_ p: SIMD3<Float>, in s: FeedbackSnapshot, size: CGSize) -> CGPoint? {
        if simd_dot(p - s.position, s.forward) <= 0 { return nil }
        let pt = s.camera.projectPoint(p, orientation: .portrait, viewportSize: size)
        guard pt.x >= 0, pt.x <= size.width, pt.y >= 0, pt.y <= size.height else { return nil }
        return pt
    }

    private func lowMarkers(size: CGSize) -> [CGPoint] {
        guard let s = snapshot else { return [] }
        var out: [CGPoint] = []
        for v in s.lowVoxels {
            if let pt = projected(v, in: s, size: size) {
                out.append(pt)
                if out.count == 2 { break }
            }
        }
        return out
    }
}
