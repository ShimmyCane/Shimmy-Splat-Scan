import AVKit
import simd
import SwiftUI

// One line of poses.jsonl (spec 1.3). Only the fields the playback needs.
struct PoseSample: Decodable {
    let i: Int
    let pts: Double
    let T: [Float]
    let track: String

    // Camera position in metres, from the last column of the row-major camera-to-world matrix.
    var position: SIMD3<Float> { SIMD3(T[3], T[7], T[11]) }

    // Direction the camera looks: the camera looks down -Z (spec 1.1, camera_convention "arkit").
    var forward: SIMD3<Float> { -SIMD3(T[2], T[6], T[10]) }
}

// Loads poses.jsonl once and answers "which pose is showing at this time".
final class PoseTrack: ObservableObject {
    private(set) var poses: [PoseSample] = []
    private(set) var minX: Float = 0, maxX: Float = 1, minZ: Float = 0, maxZ: Float = 1

    init(folder: URL) {
        let url = folder.appendingPathComponent("poses.jsonl")
        guard let text = try? String(contentsOf: url, encoding: .utf8) else { return }
        let decoder = JSONDecoder()
        var out: [PoseSample] = []
        for line in text.split(separator: "\n") {
            if let data = line.data(using: .utf8),
               let pose = try? decoder.decode(PoseSample.self, from: data),
               pose.T.count == 16 {
                out.append(pose)
            }
        }
        poses = out
        if let first = out.first {
            var lo = first.position
            var hi = first.position
            for p in out {
                lo = simd_min(lo, p.position)
                hi = simd_max(hi, p.position)
            }
            minX = lo.x; maxX = hi.x; minZ = lo.z; maxZ = hi.z
        }
    }

    // Index of the last pose whose time is at or before `t` (seconds). Binary search.
    func index(at t: Double) -> Int? {
        guard !poses.isEmpty else { return nil }
        var lo = 0
        var hi = poses.count - 1
        if t <= poses[0].pts { return 0 }
        while lo < hi {
            let mid = (lo + hi + 1) / 2
            if poses[mid].pts <= t { lo = mid } else { hi = mid - 1 }
        }
        return lo
    }
}

// Plays capture.mp4 from one session, with the pose drawn over it. The overlay can be turned off.
struct PlaybackView: View {
    let folder: URL
    @StateObject private var track: PoseTrack
    @State private var player = AVPlayer()
    @State private var now: Double = 0
    @State private var showOverlay = true
    @State private var timeObserver: Any?

    init(folder: URL) {
        self.folder = folder
        _track = StateObject(wrappedValue: PoseTrack(folder: folder))
    }

    var body: some View {
        let index = track.index(at: now)
        let pose = index.map { track.poses[$0] }

        ScrollView {
            VStack(spacing: 16) {
                ZStack(alignment: .topLeading) {
                    VideoPlayer(player: player)
                        .aspectRatio(4.0 / 3.0, contentMode: .fit)
                        .background(Color.black)

                    if showOverlay, let pose {
                        infoPanel(pose: pose)
                            .padding(8)
                    }
                }

                Toggle("Show pose overlay", isOn: $showOverlay)
                    .font(.headline)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 48)

                if showOverlay {
                    PoseMapView(track: track, current: index)
                        .frame(height: 260)
                        .padding(.horizontal, 16)

                    Text("How to read this: the map is the room seen from above. Right is +X, down is +Z. The grey line is where the camera went. The red dot is where it was in this frame, and the short line from the dot shows where it pointed. Numbers are metres from where the recording started.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 16)
                }
            }
            .padding(.vertical, 12)
        }
        .navigationTitle("Playback")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { startPlayback() }
        .onDisappear { stopPlayback() }
    }

    private func infoPanel(pose: PoseSample) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text("Frame \(pose.i)  ·  \(String(format: "%.2f s", pose.pts))")
            Text("Tracking: \(pose.track)")
            Text(String(format: "x %.2f  y %.2f  z %.2f m", pose.position.x, pose.position.y, pose.position.z))
            Text(String(format: "looks toward x %.2f  z %.2f", pose.forward.x, pose.forward.z))
        }
        .font(.system(.caption, design: .monospaced))
        .foregroundStyle(FeedbackStyle.ink)
        .padding(8)
        .background(FeedbackStyle.paper.opacity(0.94))
        .overlay(Rectangle().stroke(FeedbackStyle.ink, lineWidth: 1))
    }

    private func startPlayback() {
        let url = folder.appendingPathComponent("capture.mp4")
        player.replaceCurrentItem(with: AVPlayerItem(url: url))
        let interval = CMTime(value: 1, timescale: 30)
        timeObserver = player.addPeriodicTimeObserver(forInterval: interval, queue: .main) { time in
            now = time.seconds
        }
    }

    private func stopPlayback() {
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        timeObserver = nil
        player.pause()
        player.replaceCurrentItem(with: nil)
    }
}

// Top-down map of the camera path: X to the right, Z down. The current pose is a red dot with a heading line.
struct PoseMapView: View {
    let track: PoseTrack
    let current: Int?

    var body: some View {
        Canvas { context, size in
            let poses = track.poses
            guard poses.count > 1 else { return }

            let spanX = max(track.maxX - track.minX, 0.2)
            let spanZ = max(track.maxZ - track.minZ, 0.2)
            let pad: CGFloat = 16
            let scale = min((size.width - 2 * pad) / CGFloat(spanX), (size.height - 2 * pad) / CGFloat(spanZ))

            func point(_ p: SIMD3<Float>) -> CGPoint {
                CGPoint(
                    x: pad + CGFloat(p.x - track.minX) * scale,
                    y: pad + CGFloat(p.z - track.minZ) * scale)
            }

            var path = Path()
            path.move(to: point(poses[0].position))
            for pose in poses.dropFirst() {
                path.addLine(to: point(pose.position))
            }
            context.stroke(path, with: .color(FeedbackStyle.grey), lineWidth: 2)

            if let current, current < poses.count {
                let pose = poses[current]
                let dot = point(pose.position)
                let headingEnd = point(pose.position + SIMD3(pose.forward.x, 0, pose.forward.z) * 0.4)
                var heading = Path()
                heading.move(to: dot)
                heading.addLine(to: headingEnd)
                context.stroke(heading, with: .color(FeedbackStyle.ink), lineWidth: 2)
                let r: CGFloat = 6
                context.fill(Path(ellipseIn: CGRect(x: dot.x - r, y: dot.y - r, width: 2 * r, height: 2 * r)),
                             with: .color(FeedbackStyle.red))
            }
        }
        .background(FeedbackStyle.card)
        .overlay(Rectangle().stroke(FeedbackStyle.ink, lineWidth: 1.5))
    }
}
