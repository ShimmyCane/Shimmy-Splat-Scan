import SwiftUI

// Mini top-down map: the camera path of the last 2000 view ticks as a grey line, and the
// current camera as an ink triangle pointing where it looks. World -Z is up on the map.
struct PathMapView: View {
    let snapshot: FeedbackSnapshot?
    static let side: CGFloat = 118

    var body: some View {
        Canvas { ctx, size in
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(FeedbackStyle.ink.opacity(0.45)))
            guard let s = snapshot, !s.path.isEmpty else { return }

            var minX = Float.infinity, maxX = -Float.infinity
            var minZ = Float.infinity, maxZ = -Float.infinity
            for p in s.path {
                minX = min(minX, p.position.x); maxX = max(maxX, p.position.x)
                minZ = min(minZ, p.position.z); maxZ = max(maxZ, p.position.z)
            }
            let span = max(maxX - minX, maxZ - minZ, 1.0) * 1.2
            let scale = Float(min(size.width, size.height)) / span
            let cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
            let halfW = Float(size.width) / 2, halfH = Float(size.height) / 2

            func toMap(_ x: Float, _ z: Float) -> CGPoint {
                CGPoint(x: CGFloat(halfW + (x - cx) * scale), y: CGFloat(halfH + (z - cz) * scale))
            }

            var line = Path()
            for (i, p) in s.path.enumerated() {
                let pt = toMap(p.position.x, p.position.z)
                if i == 0 { line.move(to: pt) } else { line.addLine(to: pt) }
            }
            ctx.stroke(line, with: .color(FeedbackStyle.grey), lineWidth: 1)

            // The current camera: a triangle along its view direction (x, z on the map).
            let here = toMap(s.position.x, s.position.z)
            var dx = CGFloat(s.forward.x), dy = CGFloat(s.forward.z)
            let len = max(0.0001, (dx * dx + dy * dy).squareRoot())
            dx /= len; dy /= len
            var tri = Path()
            tri.move(to: CGPoint(x: here.x + dx * 9, y: here.y + dy * 9))
            tri.addLine(to: CGPoint(x: here.x - dy * 4, y: here.y + dx * 4))
            tri.addLine(to: CGPoint(x: here.x + dy * 4, y: here.y - dx * 4))
            tri.closeSubpath()
            ctx.fill(tri, with: .color(FeedbackStyle.paper))
        }
        .frame(width: PathMapView.side, height: PathMapView.side)
        .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.4), lineWidth: 1))
    }
}
