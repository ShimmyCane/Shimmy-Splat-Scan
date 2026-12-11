import ARKit
import AVFoundation
import Foundation
import UIKit
import simd

// One ARKit frame, copied out of the ARFrame on the AR queue (never keep the ARFrame itself).
struct FrameSample {
    let pixelBuffer: CVPixelBuffer
    let t: Double
    let transform: simd_float4x4
    let intrinsics: simd_float3x3
    let track: String
    let reason: String?
    let pointIds: [UInt64]?
    let pointXYZ: [Float]?
}

// One line of poses.jsonl (spec 1.3). `reason` must be written as null when absent.
struct PoseLine: Encodable {
    let i: Int
    let pts: Double
    let t: Double
    let T: [Float]
    let K: [Float]
    let track: String
    let reason: String?

    enum CodingKeys: String, CodingKey { case i, pts, t, T, K, track, reason }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(i, forKey: .i)
        try c.encode(pts, forKey: .pts)
        try c.encode(t, forKey: .t)
        try c.encode(T, forKey: .T)
        try c.encode(K, forKey: .K)
        try c.encode(track, forKey: .track)
        if let reason {
            try c.encode(reason, forKey: .reason)
        } else {
            try c.encodeNil(forKey: .reason)
        }
    }
}

// One line of points.jsonl (spec 1.5).
struct PointsLine: Encodable {
    let i: Int
    let ids: [String]
    let xyz: [Float]
}

struct SessionSummary {
    let folderName: String
    let framesWritten: Int
    let framesDropped: Int
    let endedReason: String
    let error: String?
}

enum RecorderError: Error, LocalizedError {
    case writer(String)

    var errorDescription: String? {
        switch self {
        case .writer(let text): return text
        }
    }
}

// Writes one session folder: capture.mp4 (AVAssetWriter, H.264, no B-frames), poses.jsonl,
// points.jsonl, planes.json and session.json. All writer work runs on one serial queue.
final class SessionRecorder {
    let folder: URL
    let width: Int
    let height: Int
    let arkitFps: Int
    let frameStride: Int
    let startedAt = Date()

    private let queue = DispatchQueue(label: "recorder")
    private let writer: AVAssetWriter
    private let input: AVAssetWriterInput
    private let adaptor: AVAssetWriterInputPixelBufferAdaptor
    private let poseURL: URL
    private let pointsURL: URL
    private var poseHandle: FileHandle?
    private var pointsHandle: FileHandle?
    private var pendingPose = Data()
    private var pendingPoints = Data()
    private let newline = Data([0x0A])
    private let encoder = JSONEncoder()

    // Only touched on `queue`.
    private var t0: Double?
    private var lastPts: Double = 0
    private var nextIndex = 0
    private var finished = false

    // Guarded by `lock`.
    private let lock = NSLock()
    private var inFlight = 0
    private var written = 0
    private var dropped = 0

    init(folder: URL, width: Int, height: Int, arkitFps: Int, frameStride: Int) throws {
        self.folder = folder
        self.width = width
        self.height = height
        self.arkitFps = arkitFps
        self.frameStride = max(1, frameStride)

        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let videoURL = folder.appendingPathComponent("capture.mp4")
        try? FileManager.default.removeItem(at: videoURL)
        writer = try AVAssetWriter(outputURL: videoURL, fileType: .mp4)

        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: 20_000_000,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                AVVideoAllowFrameReorderingKey: false,
                AVVideoMaxKeyFrameIntervalKey: 30,
            ] as [String: Any],
        ]
        input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        input.expectsMediaDataInRealTime = true
        adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
        writer.add(input)

        poseURL = folder.appendingPathComponent("poses.jsonl")
        pointsURL = folder.appendingPathComponent("points.jsonl")
        FileManager.default.createFile(atPath: poseURL.path, contents: nil)
        FileManager.default.createFile(atPath: pointsURL.path, contents: nil)
        poseHandle = try FileHandle(forWritingTo: poseURL)
        pointsHandle = try FileHandle(forWritingTo: pointsURL)

        guard writer.startWriting() else {
            throw RecorderError.writer(writer.error?.localizedDescription ?? "The video writer would not start.")
        }
        writer.startSession(atSourceTime: .zero)
        writeSessionFile(ended: false, reason: nil, error: nil, duration: 0, thermal: "nominal")
    }

    // Number of frames written and dropped so far (read from the UI timer).
    var stats: (written: Int, dropped: Int) {
        lock.lock()
        defer { lock.unlock() }
        return (written, dropped)
    }

    // Called on the AR queue. Returns false when the frame was dropped because the writer is behind.
    @discardableResult
    func offer(_ sample: FrameSample) -> Bool {
        lock.lock()
        if inFlight >= 3 {
            dropped += 1
            lock.unlock()
            return false
        }
        inFlight += 1
        lock.unlock()
        queue.async { [weak self] in
            self?.handle(sample)
        }
        return true
    }

    private func handle(_ s: FrameSample) {
        defer {
            lock.lock()
            inFlight -= 1
            lock.unlock()
        }
        guard !finished, writer.status == .writing, input.isReadyForMoreMediaData else {
            bumpDropped()
            return
        }
        if t0 == nil { t0 = s.t }
        let pts = s.t - (t0 ?? s.t)
        let ok = adaptor.append(s.pixelBuffer, withPresentationTime: CMTime(seconds: pts, preferredTimescale: 90000))
        guard ok else {
            bumpDropped()
            return
        }

        // Only now, after the frame is in the video, does it get a pose line (spec 1.2 and 1.3).
        let i = nextIndex
        nextIndex += 1
        lastPts = pts
        lock.lock()
        written += 1
        lock.unlock()

        let pose = PoseLine(
            i: i, pts: pts, t: s.t,
            T: Format.rowMajor(s.transform), K: Format.intrinsics(s.intrinsics),
            track: s.track, reason: s.reason)
        if let line = try? encoder.encode(pose) {
            pendingPose.append(line)
            pendingPose.append(newline)
        }
        if i % 10 == 0, let ids = s.pointIds, let xyz = s.pointXYZ, !ids.isEmpty {
            let pl = PointsLine(i: i, ids: ids.map { String($0) }, xyz: xyz)
            if let line = try? encoder.encode(pl) {
                pendingPoints.append(line)
                pendingPoints.append(newline)
            }
        }
        if pendingPose.count > 64 * 1024 {
            flushLines()
        }
    }

    private func bumpDropped() {
        lock.lock()
        dropped += 1
        lock.unlock()
    }

    private func flushLines() {
        if !pendingPose.isEmpty {
            poseHandle?.write(pendingPose)
            pendingPose.removeAll(keepingCapacity: true)
        }
        if !pendingPoints.isEmpty {
            pointsHandle?.write(pendingPoints)
            pendingPoints.removeAll(keepingCapacity: true)
        }
    }

    // Finish the video, write planes.json and the final session.json.
    func stop(reason: String, planes: [[String: Any]], thermal: String,
              completion: @escaping (SessionSummary) -> Void) {
        queue.async { [self] in
            finished = true
            flushLines()
            input.markAsFinished()
            writer.finishWriting { [self] in
                queue.async { [self] in
                    let writerError = writer.status == .failed ? (writer.error?.localizedDescription ?? "unknown writer error") : nil
                    let endedReason = writerError == nil ? reason : "error"
                    try? poseHandle?.close()
                    try? pointsHandle?.close()
                    poseHandle = nil
                    pointsHandle = nil

                    let planesDoc: [String: Any] = ["planes": planes]
                    if let data = try? JSONSerialization.data(withJSONObject: planesDoc, options: [.prettyPrinted, .sortedKeys]) {
                        try? data.write(to: folder.appendingPathComponent("planes.json"), options: .atomic)
                    }
                    let duration = nextIndex > 0 ? lastPts + 1.0 / Double(max(1, arkitFps / frameStride)) : 0
                    let stats = self.stats
                    writeSessionFile(ended: true, reason: endedReason, error: writerError,
                                     duration: duration, thermal: thermal)
                    completion(SessionSummary(
                        folderName: folder.lastPathComponent,
                        framesWritten: stats.written,
                        framesDropped: stats.dropped,
                        endedReason: endedReason,
                        error: writerError))
                }
            }
        }
    }

    // session.json. Nulls are written as JSON null (spec 1.1), so the laptop can see an unclean stop.
    private func writeSessionFile(ended: Bool, reason: String?, error: String?, duration: Double, thermal: String) {
        let stats = self.stats
        func orNull(_ s: String?) -> Any {
            if let s { return s }
            return NSNull()
        }
        var doc: [String: Any] = [
            "format": "makescan-session-v1",
            "app_version": Format.appVersion,
            "device": ["model": Format.deviceModel(), "ios": Format.iosVersion()],
            "started_at": Format.iso(startedAt),
            "stopped_at": orNull(ended ? Format.iso(Date()) : nil),
            "ended_reason": orNull(reason),
            "video": [
                "file": "capture.mp4", "codec": "h264",
                "width": width, "height": height,
                "fps_written": arkitFps / frameStride, "arkit_fps": arkitFps,
                "frame_stride": frameStride,
            ],
            "arkit": [
                "config": "ARWorldTrackingConfiguration",
                "world_alignment": "gravity",
                "plane_detection": ["horizontal", "vertical"],
                "autofocus": true,
            ],
            "camera_convention": "arkit",
            "frames_written": stats.written,
            "frames_dropped": stats.dropped,
            "duration_s": duration,
            "thermal_max": thermal,
            "files": ["poses": "poses.jsonl", "planes": "planes.json", "points": "points.jsonl"],
        ]
        if let error { doc["error"] = error }
        if let data = try? JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: folder.appendingPathComponent("session.json"), options: .atomic)
        }
    }
}
