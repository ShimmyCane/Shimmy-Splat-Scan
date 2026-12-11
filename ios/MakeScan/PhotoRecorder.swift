import ARKit
import Foundation
import UIKit
import simd

// Which kind of scan the capture screen starts.
enum CaptureMode: Hashable {
    case video
    case photos
}

// Burst photo scan. Each still comes from ARKit's high-resolution capture, so its pose and its
// picture come from the same ARFrame and need no time matching. Folder layout (spec 1.7):
//   images/NNNN.jpg   one full-resolution JPEG per photo, sensor orientation
//   poses.jsonl       one line per photo, with "file" pointing at its image
//   session.json      "mode": "photos"
// All writes go through one serial queue. `save` may be called from any thread.
final class PhotoRecorder {
    let folder: URL
    private let imagesDir: URL
    private let poseHandle: FileHandle?
    private let queue = DispatchQueue(label: "photos")
    private let startedAt = Date()

    // Only touched on `queue`.
    private var written = 0
    private var t0: Double?
    private var closed = false

    init(folder: URL) throws {
        self.folder = folder
        imagesDir = folder.appendingPathComponent("images", isDirectory: true)
        try FileManager.default.createDirectory(at: imagesDir, withIntermediateDirectories: true)
        let poseURL = folder.appendingPathComponent("poses.jsonl")
        FileManager.default.createFile(atPath: poseURL.path, contents: nil)
        poseHandle = try FileHandle(forWritingTo: poseURL)
        writeSessionFile(ended: false, reason: nil, duration: 0)
    }

    // Number of photos saved so far.
    var count: Int {
        queue.sync { () -> Int in written }
    }

    // Saves one photo and its pose line. Returns true when both are written.
    func save(_ frame: ARFrame) -> Bool {
        let t = frame.timestamp
        let pose = Format.rowMajor(frame.camera.transform)
        let k = Format.intrinsics(frame.camera.intrinsics)
        let (track, reason) = Format.trackingStrings(frame.camera.trackingState)
        let image = UIImage(ciImage: CIImage(cvPixelBuffer: frame.capturedImage))
        guard let jpeg = image.jpegData(compressionQuality: 0.9) else { return false }

        return queue.sync { () -> Bool in
            guard !closed, let handle = poseHandle else { return false }
            let i = written
            let name = String(format: "%04d.jpg", i)
            do {
                try jpeg.write(to: imagesDir.appendingPathComponent(name), options: .atomic)
            } catch {
                return false
            }
            if t0 == nil { t0 = t }
            let reasonValue: Any = reason.map { $0 as Any } ?? NSNull()
            let row: [String: Any] = [
                "i": i,
                "file": "images/\(name)",
                "pts": t - (t0 ?? t),
                "t": t,
                "T": pose.map { Double($0) },
                "K": k.map { Double($0) },
                "track": track,
                "reason": reasonValue,
            ]
            guard let line = try? JSONSerialization.data(withJSONObject: row, options: [.sortedKeys]) else {
                return false
            }
            handle.write(line)
            handle.write(Data([0x0A]))
            written += 1
            return true
        }
    }

    // Closes the pose file and writes the final session.json. Returns the number of photos saved.
    func finish(reason: String, duration: Double) -> Int {
        queue.sync { () -> Int in
            guard !closed else { return written }
            closed = true
            try? poseHandle?.close()
            writeSessionFile(ended: true, reason: reason, duration: duration)
            return written
        }
    }

    // Must be called on `queue`, or before the queue is in use (init).
    private func writeSessionFile(ended: Bool, reason: String?, duration: Double) {
        let reasonValue: Any = reason.map { $0 as Any } ?? NSNull()
        let doc: [String: Any] = [
            "format": "makescan-session-v1",
            "mode": "photos",
            "app_version": Format.appVersion,
            "started_at": ISO8601DateFormatter().string(from: startedAt),
            "ended": ended,
            "ended_reason": reasonValue,
            "duration_s": duration,
            "photos": written,
            "camera_convention": "arkit",
            "files": ["poses": "poses.jsonl", "images": "images"],
        ]
        if let data = try? JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: folder.appendingPathComponent("session.json"), options: .atomic)
        }
    }
}
