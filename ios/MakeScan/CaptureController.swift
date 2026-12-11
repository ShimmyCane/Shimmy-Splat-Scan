import ARKit
import AVFoundation
import Combine
import CoreMotion
import Foundation
import UIKit

// Owns the ARKit session and the recorder. ARSession delegate callbacks run on the "ar" queue.
// Published values are only changed on the main queue.
final class CaptureController: NSObject, ObservableObject, ARSessionDelegate {
    let session = ARSession()

    @Published var trackingText = "Starting camera…"
    @Published var isRecording = false
    @Published var framesWritten = 0
    @Published var framesDropped = 0
    @Published var elapsed: TimeInterval = 0
    @Published var heatWarning = false
    @Published var message: String?
    @Published var lastSaved: String?
    @Published var feedback: FeedbackSnapshot?
    @Published var mode: CaptureMode = .video
    @Published var photosTaken = 0
    @Published var intervalStep: Double = 0        // 0...21: 0 to 20 is 1.0 to 3.0 s in 0.1 s; 21 is Steady
    @Published var shotProgress: Double = 0        // 0...1, drives the ring before each photo
    @Published var isSteady = false                // accelerometer and gyro say the phone is still
    @Published var photoCountdown: Int?            // 3, 2, 1 before the burst starts
    @Published var photoPaused = false

    // Live feedback (C3): counts distinct viewpoints per feature point. Runs before and during recording.
    let tracker = FeatureTracker()
    private var lastFeedbackTime: CFAbsoluteTime = 0   // AR queue only
    private var lastDroppedSeen = 0                    // main queue only

    private let lock = NSLock()
    private var _recorder: SessionRecorder?
    private var recorder: SessionRecorder? {
        get {
            lock.lock()
            defer { lock.unlock() }
            return _recorder
        }
        set {
            lock.lock()
            _recorder = newValue
            lock.unlock()
        }
    }

    private var videoFormat: ARConfiguration.VideoFormat?
    private var stride = 1
    private var arkitCallIndex = 0              // AR queue only
    private var lastTextTime: CFAbsoluteTime = 0  // AR queue only
    private var thermalMax: ProcessInfo.ThermalState = .nominal
    private var recordStart: Date?
    private var timer: Timer?

    // Photo burst (main queue only, except photoRecorder.save, which is thread-safe).
    private var photoRecorder: PhotoRecorder?
    private var burstTimer: Timer?
    private var burstBusy = false
    private var lastShot: (position: SIMD3<Float>, forward: SIMD3<Float>)?
    private var lastLook: (position: SIMD3<Float>, forward: SIMD3<Float>, time: Double)?
    private var lastShotTime: Double?
    private var countdownTimer: Timer?
    private let motion = CMMotionManager()
    private var calmSince: TimeInterval?
    private var volumeObservation: NSKeyValueObservation?

    // Timing from the slider. Steady is the last step.
    var steadyOnly: Bool { Int(intervalStep.rounded()) >= 21 }
    var photoIntervalSeconds: Double { 1.0 + 0.1 * Double(min(Int(intervalStep.rounded()), 20)) }

    override init() {
        super.init()
        session.delegate = self
        session.delegateQueue = DispatchQueue(label: "ar")
        tracker.onSnapshot = { [weak self] snapshot in
            DispatchQueue.main.async {
                self?.feedback = snapshot
            }
        }
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(thermalChanged),
            name: ProcessInfo.thermalStateDidChangeNotification,
            object: nil)
    }

    // MARK: - Session

    // Picks the 1920 × 1440 video format at 30 fps when available, else the same size at a
    // higher rate (stride 2 keeps 30 fps in the file), else the first format offered.
    func startSession() {
        let config = ARWorldTrackingConfiguration()
        config.worldAlignment = .gravity
        config.planeDetection = [.horizontal, .vertical]
        config.isAutoFocusEnabled = true

        let formats = ARWorldTrackingConfiguration.supportedVideoFormats
        let wanted = formats.filter {
            Int($0.imageResolution.width) == 1920 && Int($0.imageResolution.height) == 1440
        }
        let at30 = wanted.first { $0.framesPerSecond == 30 }
        let fastest = wanted.max { $0.framesPerSecond < $1.framesPerSecond }
        if let chosen = at30 ?? fastest ?? formats.first {
            config.videoFormat = chosen
            videoFormat = chosen
        }
        session.run(config)
    }

    func pauseSession() {
        if isRecording { stopRecording(reason: "interrupted") }
        session.pause()
    }

    // MARK: - Recording

    func startRecording() {
        guard recorder == nil else { return }
        guard let free = SessionStore.freeBytes(), free >= 2 * 1024 * 1024 * 1024 else {
            message = "Less than 2 GB free. Delete some sessions first."
            return
        }
        let fmt = videoFormat
        let width = Int(fmt?.imageResolution.width ?? 1920)
        let height = Int(fmt?.imageResolution.height ?? 1440)
        let fps = fmt?.framesPerSecond ?? 30
        stride = max(1, fps / 30)

        let folder = SessionStore.newSessionFolder(Date())
        do {
            recorder = try SessionRecorder(folder: folder, width: width, height: height,
                                           arkitFps: fps, frameStride: stride)
        } catch {
            message = "Could not start recording: \(error.localizedDescription)"
            return
        }
        arkitCallIndex = 0
        lastDroppedSeen = 0
        tracker.reset()
        thermalMax = ProcessInfo.processInfo.thermalState
        recordStart = Date()
        UIApplication.shared.isIdleTimerDisabled = true

        DispatchQueue.main.async {
            self.isRecording = true
            self.framesWritten = 0
            self.framesDropped = 0
            self.elapsed = 0
            self.lastSaved = nil
            self.timer?.invalidate()
            self.timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
                self?.updateStats()
            }
        }
    }

    // Stops the recording and writes its files. `reason` is written to session.json.
    func stopRecording(reason: String) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.stopRecording(reason: reason) }
            return
        }
        if photoRecorder != nil {
            stopPhotoScan(reason: reason)
            return
        }
        guard let rec = recorder else { return }
        recorder = nil
        UIApplication.shared.isIdleTimerDisabled = false

        let planes = (session.currentFrame?.anchors ?? [])
            .compactMap { $0 as? ARPlaneAnchor }
            .map { Format.planeJSON($0) }
        let thermal = Format.thermalName(thermalMax)

        rec.stop(reason: reason, planes: planes, thermal: thermal) { summary in
            DispatchQueue.main.async {
                self.isRecording = false
                self.timer?.invalidate()
                self.timer = nil
                self.lastSaved = summary.folderName
                self.framesWritten = summary.framesWritten
                self.framesDropped = summary.framesDropped
                if let error = summary.error {
                    self.message = "The recording failed: \(error)"
                }
            }
        }
    }

    // MARK: - Photo burst

    // Starts with a 3-second countdown, then takes photos on the chosen timing.
    func startPhotoScan() {
        guard photoRecorder == nil, recorder == nil else { return }
        guard let free = SessionStore.freeBytes(), free >= 2 * 1024 * 1024 * 1024 else {
            message = "Less than 2 GB free. Delete some sessions first."
            return
        }
        do {
            photoRecorder = try PhotoRecorder(folder: SessionStore.newSessionFolder(Date()))
        } catch {
            message = "Could not start the photo scan: \(error.localizedDescription)"
            return
        }
        recordStart = Date()
        lastShot = nil
        lastLook = nil
        lastShotTime = nil
        burstBusy = false
        UIApplication.shared.isIdleTimerDisabled = true
        isRecording = true
        photosTaken = 0
        framesWritten = 0
        framesDropped = 0
        elapsed = 0
        lastSaved = nil
        photoPaused = false
        shotProgress = 0
        startMotion()
        startVolumeKeys()

        // Three seconds to get into view and hold steady, then the burst starts.
        photoCountdown = 3
        countdownTimer?.invalidate()
        countdownTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] t in
            guard let self else {
                t.invalidate()
                return
            }
            if let c = self.photoCountdown, c > 1 {
                self.photoCountdown = c - 1
            } else {
                self.photoCountdown = nil
                t.invalidate()
                self.countdownTimer = nil
                self.startBurstTimer()
            }
        }
    }

    // One button: Start when idle, Pause or Resume while running.
    func startOrPausePhotoScan() {
        if photoRecorder == nil {
            startPhotoScan()
        } else {
            photoPaused.toggle()
        }
    }

    // Manual shot: takes one photo now, whatever the timing. Also used by the volume-up key.
    func manualShot() {
        guard photoRecorder != nil, photoCountdown == nil, !burstBusy else { return }
        guard let frame = session.currentFrame, frame.camera.trackingState == .normal else { return }
        takeShot(frame)
    }

    // Stops the burst and writes session.json. Main queue.
    func stopPhotoScan(reason: String) {
        guard let pr = photoRecorder else { return }
        photoRecorder = nil
        burstTimer?.invalidate()
        burstTimer = nil
        countdownTimer?.invalidate()
        countdownTimer = nil
        photoCountdown = nil
        photoPaused = false
        shotProgress = 0
        stopMotion()
        stopVolumeKeys()
        UIApplication.shared.isIdleTimerDisabled = false
        let duration = recordStart.map { Date().timeIntervalSince($0) } ?? 0
        let total = pr.finish(reason: reason, duration: duration)
        isRecording = false
        photosTaken = total
        framesWritten = total
        lastSaved = pr.folder.lastPathComponent
    }

    private func startBurstTimer() {
        burstTimer?.invalidate()
        burstTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
            self?.burstTick()
        }
    }

    // Every 0.1 s on the main queue. Moves the timing ring, and takes a photo when the timing is due.
    // Timed mode: the chosen gap has passed, the phone is not moving fast, and it has moved on.
    // Steady mode: the accelerometer says the phone is still, and it has moved on.
    private func burstTick() {
        guard photoRecorder != nil else { return }
        if let start = recordStart {
            elapsed = Date().timeIntervalSince(start)
        }
        guard photoCountdown == nil, let frame = session.currentFrame,
              frame.camera.trackingState == .normal else { return }

        let m = frame.camera.transform
        let position = SIMD3<Float>(m.columns.3.x, m.columns.3.y, m.columns.3.z)
        let forward = -SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z)
        let now = frame.timestamp

        // Speed and turn since the last look (ARKit).
        var slowEnough = true
        if let last = lastLook, now > last.time {
            let dt = Float(now - last.time)
            let speed = simd_distance(position, last.position) / dt
            let turnRate = acos(min(1, max(-1, simd_dot(forward, last.forward)))) / dt
            slowEnough = speed < 0.3 && turnRate < 1.0
        }
        lastLook = (position, forward, now)

        // Moved on since the last photo: 10 cm, or about 10 degrees.
        var movedOn = true
        if let shot = lastShot {
            let moved = simd_distance(position, shot.position) >= 0.10
            let turned = acos(min(1, max(-1, simd_dot(forward, shot.forward)))) >= 0.1745
            movedOn = moved || turned
        }

        let sinceShot = lastShotTime.map { now - $0 } ?? photoIntervalSeconds
        let due: Bool
        if steadyOnly {
            shotProgress = isSteady ? 1 : 0
            due = isSteady && movedOn
        } else {
            shotProgress = min(1, sinceShot / photoIntervalSeconds)
            due = sinceShot >= photoIntervalSeconds && slowEnough && movedOn
        }

        if due && !photoPaused && !burstBusy {
            takeShot(frame)
        }
    }

    // Asks ARKit for a full-resolution still. The pose comes from the same frame. Main queue.
    private func takeShot(_ frame: ARFrame) {
        guard let pr = photoRecorder else { return }
        let m = frame.camera.transform
        let position = SIMD3<Float>(m.columns.3.x, m.columns.3.y, m.columns.3.z)
        let forward = -SIMD3<Float>(m.columns.2.x, m.columns.2.y, m.columns.2.z)
        lastShot = (position, forward)
        lastShotTime = frame.timestamp
        burstBusy = true
        session.captureHighResolutionFrame { [weak self] highRes, error in
            var saved = false
            if let highRes, error == nil {
                saved = pr.save(highRes)
            }
            let total = pr.count
            DispatchQueue.main.async {
                self?.burstBusy = false
                if saved {
                    self?.photosTaken = total
                    self?.framesWritten = total
                } else {
                    self?.framesDropped += 1
                }
            }
        }
    }

    // Phone steadiness from the accelerometer and gyro: still for 0.3 s under the thresholds.
    private func startMotion() {
        guard motion.isDeviceMotionAvailable else { return }
        motion.deviceMotionUpdateInterval = 1.0 / 30.0
        motion.startDeviceMotionUpdates(to: .main) { [weak self] dm, _ in
            guard let self, let dm else { return }
            let a = dm.userAcceleration
            let r = dm.rotationRate
            let accel = (a.x * a.x + a.y * a.y + a.z * a.z).squareRoot()
            let rot = (r.x * r.x + r.y * r.y + r.z * r.z).squareRoot()
            let calm = accel < 0.03 && rot < 0.12
            if calm {
                if self.calmSince == nil { self.calmSince = dm.timestamp }
            } else {
                self.calmSince = nil
            }
            let steady = self.calmSince.map { dm.timestamp - $0 >= 0.3 } ?? false
            if steady != self.isSteady {
                self.isSteady = steady
            }
        }
    }

    private func stopMotion() {
        motion.stopDeviceMotionUpdates()
        calmSince = nil
        isSteady = false
    }

    // Volume-up key takes a photo. Best effort: iOS shows its volume display, and at full volume
    // there is no change to see, so the key does nothing there.
    private func startVolumeKeys() {
        let audio = AVAudioSession.sharedInstance()
        try? audio.setCategory(.ambient, options: [.mixWithOthers])
        try? audio.setActive(true)
        volumeObservation = audio.observe(\.outputVolume, options: [.old, .new]) { [weak self] _, change in
            guard let new = change.newValue, let old = change.oldValue, new > old else { return }
            DispatchQueue.main.async {
                self?.manualShot()
            }
        }
    }

    private func stopVolumeKeys() {
        volumeObservation?.invalidate()
        volumeObservation = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func updateStats() {
        guard let rec = recorder else { return }
        let stats = rec.stats
        framesWritten = stats.written
        framesDropped = stats.dropped
        if let start = recordStart {
            elapsed = Date().timeIntervalSince(start)
        }
        heatWarning = thermalMax.rawValue >= ProcessInfo.ThermalState.serious.rawValue

        // Halve the overlay rate while the recorder is dropping frames (todo C3).
        tracker.setHalfRate(stats.dropped > lastDroppedSeen)
        lastDroppedSeen = stats.dropped
    }

    // MARK: - ARSessionDelegate

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        let state = frame.camera.trackingState

        let now = CFAbsoluteTimeGetCurrent()
        if now - lastTextTime > 0.1 {
            lastTextTime = now
            let text = Format.trackingText(state)
            DispatchQueue.main.async { self.trackingText = text }
        }

        // Feedback runs at most 15 times a second, whether or not a recording is on.
        if now - lastFeedbackTime >= 1.0 / 15.0 {
            lastFeedbackTime = now
            if let raw = frame.rawFeaturePoints, !raw.identifiers.isEmpty {
                tracker.offer(TrackerInput(
                    ids: raw.identifiers,
                    positions: raw.points,
                    transform: frame.camera.transform,
                    camera: frame.camera))
            }
        }

        guard let rec = recorder else { return }
        arkitCallIndex += 1
        guard arkitCallIndex % stride == 0 else { return }

        // Copy everything out of the frame now. Never keep the ARFrame.
        let (track, reason) = Format.trackingStrings(state)
        var ids: [UInt64]?
        var xyz: [Float]?
        if let raw = frame.rawFeaturePoints {
            ids = raw.identifiers
            xyz = raw.points.flatMap { [$0.x, $0.y, $0.z] }
        }
        let sample = FrameSample(
            pixelBuffer: frame.capturedImage,
            t: frame.timestamp,
            transform: frame.camera.transform,
            intrinsics: frame.camera.intrinsics,
            track: track,
            reason: reason,
            pointIds: ids,
            pointXYZ: xyz)
        rec.offer(sample)
    }

    func sessionWasInterrupted(_ session: ARSession) {
        stopRecording(reason: "interrupted")
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        stopRecording(reason: "error")
        DispatchQueue.main.async {
            self.message = "Tracking stopped: \(error.localizedDescription)"
        }
    }

    // MARK: - Thermal

    @objc private func thermalChanged() {
        let state = ProcessInfo.processInfo.thermalState
        if state.rawValue > thermalMax.rawValue {
            thermalMax = state
        }
        if state == .critical {
            stopRecording(reason: "thermal")
        }
    }
}
