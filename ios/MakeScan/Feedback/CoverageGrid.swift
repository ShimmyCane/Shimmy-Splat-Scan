import Foundation
import simd

// Coverage in world voxels of 0.5 m. A voxel with at least 8 tracked points is LOW when the
// median view count of its points is 2 or less. Low voxels get a dashed marker in the overlay.
enum CoverageGrid {
    static let voxel: Float = 0.5
    static let minPoints = 8
    static let lowMedian = 2.0

    private struct Key: Hashable {
        let x: Int
        let y: Int
        let z: Int
    }

    static func lowVoxels(_ map: [UInt64: TrackedPoint]) -> [SIMD3<Float>] {
        var buckets: [Key: [Int]] = [:]
        for p in map.values {
            let key = Key(
                x: Int((p.position.x / voxel).rounded(.down)),
                y: Int((p.position.y / voxel).rounded(.down)),
                z: Int((p.position.z / voxel).rounded(.down)))
            buckets[key, default: []].append(p.count)
        }
        var out: [SIMD3<Float>] = []
        for (key, counts) in buckets where counts.count >= minPoints {
            if median(counts) <= lowMedian {
                out.append(SIMD3<Float>(
                    (Float(key.x) + 0.5) * voxel,
                    (Float(key.y) + 0.5) * voxel,
                    (Float(key.z) + 0.5) * voxel))
            }
        }
        return out
    }

    static func median(_ values: [Int]) -> Double {
        let s = values.sorted()
        let m = s.count / 2
        if s.count % 2 == 1 { return Double(s[m]) }
        return Double(s[m - 1] + s[m]) / 2
    }
}
