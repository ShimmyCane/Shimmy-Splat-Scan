import ARKit
import Foundation
import simd

// One frame's input to the tracker. Copied out on the AR queue. The ARFrame itself is not kept.
struct TrackerInput {
    let ids: [UInt64]
    let positions: [SIMD3<Float>]
    let transform: simd_float4x4
    let camera: ARCamera
}

struct TrackedPoint {
    var count: Int
    var position: SIMD3<Float>
    var lastSeenTick: Int
}

struct PathSample {
    let position: SIMD3<Float>
    let forward: SIMD3<Float>
}

struct FeedbackPoint {
    let position: SIMD3<Float>
    let count: Int
}

// Everything the overlay and the mini map need. Holds the ARCamera (a class, not the frame).
struct FeedbackSnapshot {
    let camera: ARCamera
    let position: SIMD3<Float>
    let forward: SIMD3<Float>
    let visible: [FeedbackPoint]
    let total: Int
    let wellSeen: Int
    let lowVoxels: [SIMD3<Float>]
    let path: [PathSample]

    var wellSeenShare: Double {
        total == 0 ? 0 : Double(wellSeen) / Double(total)
    }
}

// Counts how many different viewpoints saw each feature point. Counting raw frames would make
// every point "well seen" in a fraction of a second, so a view tick happens only when the camera
// has moved 5 cm or turned 5 degrees since the last tick. Runs on its own serial queue.
final class FeatureTracker {
    static let tickDistance: Float = 0.05
    static let tickAngle: Float = 5 * Float.pi / 180
    static let maxPoints = 200_000
    static let pruneAfterTicks = 300
    static let pathLength = 2000
    static let visibleLimit = 1500
    static let wellSeenCount = 6
    static let recomputeEvery = 15          // publishes between coverage recomputes

    private let queue = DispatchQueue(label: "tracker")
    private var map: [UInt64: TrackedPoint] = [:]
    private var tick = 0
    private var lastPosition: SIMD3<Float>?
    private var lastForward: SIMD3<Float>?
    private var path: [PathSample] = []
    private var publishes = 0
    private var lowVoxels: [SIMD3<Float>] = []
    private var wellSeenCache = 0
    private var halfRate = false
    private var skipToggle = false

    // Called on the tracker queue. The controller hops to the main queue.
    var onSnapshot: ((FeedbackSnapshot) -> Void)?

    func offer(_ input: TrackerInput) {
        queue.async { self.process(input) }
    }

    func reset() {
        queue.async {
            self.map.removeAll()
            self.tick = 0
            self.lastPosition = nil
            self.lastForward = nil
            self.path.removeAll()
            self.lowVoxels = []
            self.wellSeenCache = 0
            self.publishes = 0
        }
    }

    // Halve the overlay rate while the recorder is dropping frames.
    func setHalfRate(_ on: Bool) {
        queue.async { self.halfRate = on }
    }

    private func process(_ input: TrackerInput) {
        let t = input.transform
        let position = SIMD3<Float>(t.columns.3.x, t.columns.3.y, t.columns.3.z)
        let c2 = t.columns.2
        let forward = simd_normalize(-SIMD3<Float>(c2.x, c2.y, c2.z))

        var isTick = true
        if let lp = lastPosition, let lf = lastForward {
            let turned = acos(min(1, max(-1, simd_dot(forward, lf))))
            isTick = simd_distance(position, lp) >= FeatureTracker.tickDistance || turned >= FeatureTracker.tickAngle
        }
        if isTick {
            tick += 1
            lastPosition = position
            lastForward = forward
            path.append(PathSample(position: position, forward: forward))
            if path.count > FeatureTracker.pathLength {
                path.removeFirst(path.count - FeatureTracker.pathLength)
            }
        }

        let n = min(input.ids.count, input.positions.count)
        for k in 0..<n {
            let id = input.ids[k]
            var p = map[id] ?? TrackedPoint(count: 0, position: input.positions[k], lastSeenTick: tick)
            if isTick { p.count += 1 }
            p.position = input.positions[k]
            p.lastSeenTick = tick
            map[id] = p
        }

        if map.count > FeatureTracker.maxPoints {
            let now = tick
            map = map.filter { now - $0.value.lastSeenTick <= FeatureTracker.pruneAfterTicks }
        }

        skipToggle.toggle()
        if halfRate && skipToggle { return }

        if publishes % FeatureTracker.recomputeEvery == 0 {
            lowVoxels = CoverageGrid.lowVoxels(map)
            wellSeenCache = map.values.reduce(0) { $0 + ($1.count >= FeatureTracker.wellSeenCount ? 1 : 0) }
        }
        publishes += 1

        // Visible points: a stride sample of this frame's points, with their counts.
        var visible: [FeedbackPoint] = []
        let step = max(1, n / FeatureTracker.visibleLimit)
        var k = 0
        while k < n {
            if let p = map[input.ids[k]] {
                visible.append(FeedbackPoint(position: p.position, count: p.count))
            }
            k += step
        }

        onSnapshot?(FeedbackSnapshot(
            camera: input.camera,
            position: position,
            forward: forward,
            visible: visible,
            total: map.count,
            wellSeen: wellSeenCache,
            lowVoxels: lowVoxels,
            path: path))
    }
}
