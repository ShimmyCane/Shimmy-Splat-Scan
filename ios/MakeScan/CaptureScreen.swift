import SwiftUI

// Camera view with everything laid over it. No opaque panels: the dark translucent style is
// FeedbackStyle.hud. Two modes: Video (one record button) and Photos (timing, Start/Pause,
// Manual, End). The volume-up key takes a photo in Photos mode.
struct CaptureScreen: View {
    @StateObject private var controller = CaptureController()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            ARViewContainer(session: controller.session)
                .ignoresSafeArea()

            OverlayView(snapshot: controller.feedback)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                topBar
                Spacer()
                if controller.mode == .photos && controller.isRecording {
                    shotRing
                        .padding(.bottom, 8)
                }
                FeedbackBottomStrip(snapshot: controller.feedback)
                    .padding(.horizontal, 12)
                    .padding(.bottom, 10)
                modeToggle
                    .padding(.horizontal, 16)
                    .padding(.bottom, 10)
                if controller.mode == .photos {
                    photoControls
                        .padding(.bottom, 20)
                } else {
                    recordButton
                        .padding(.bottom, 20)
                }
            }

            // Countdown before a photo burst, centred over the camera.
            if let c = controller.photoCountdown {
                CountdownRing(value: c)
                    .id(c)
            }
        }
        .toolbarBackground(.hidden, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .onAppear {
            controller.startSession()
        }
        .onDisappear {
            controller.pauseSession()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active {
                controller.stopRecording(reason: "interrupted")
            }
        }
        .alert("Shimmy Splat Scan", isPresented: Binding(
            get: { controller.message != nil },
            set: { if !$0 { controller.message = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(controller.message ?? "")
        }
    }

    private var topBar: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(controller.trackingText)
                .font(.system(.headline, design: .monospaced))
            FeedbackCountLine(snapshot: controller.feedback)
            HStack(spacing: 14) {
                Text(controller.mode == .photos ? "Photos \(controller.photosTaken)" : "Frames \(controller.framesWritten)")
                Text("Dropped \(controller.framesDropped)")
                Text(String(format: "%.1f s", controller.elapsed))
                if controller.mode == .photos && controller.photoPaused {
                    Text("Paused")
                }
                if controller.heatWarning {
                    Text("Phone is hot")
                        .foregroundStyle(FeedbackStyle.amber)
                }
            }
            .font(.system(.footnote, design: .monospaced))
            .foregroundStyle(FeedbackStyle.paper.opacity(0.9))
            if let saved = controller.lastSaved, !controller.isRecording {
                Text("Saved \(saved)")
                    .font(.system(.footnote, design: .monospaced))
                    .foregroundStyle(FeedbackStyle.paper.opacity(0.9))
            }
        }
        .foregroundStyle(FeedbackStyle.paper)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(FeedbackStyle.hud)
        .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.4), lineWidth: 1))
        .padding(.horizontal, 12)
        .padding(.top, 4)
    }

    // Ring for each photo: fills over the chosen gap (or waits for steady), then the photo is taken.
    private var shotRing: some View {
        HStack(spacing: 12) {
            ProgressRing(progress: controller.shotProgress, size: 56)
            Text(ringLabel)
                .font(.system(.footnote, design: .monospaced))
                .foregroundStyle(FeedbackStyle.paper)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(FeedbackStyle.hud)
    }

    private var ringLabel: String {
        if controller.photoPaused { return "Paused" }
        if controller.steadyOnly { return controller.isSteady ? "Steady: photo ready" : "Hold steady" }
        return "Next photo"
    }

    private var modeToggle: some View {
        HStack(spacing: 0) {
            modeSegment("Video", .video)
            modeSegment("Photos", .photos)
        }
        .disabled(controller.isRecording)
        .opacity(controller.isRecording ? 0.5 : 1)
    }

    private func modeSegment(_ title: String, _ mode: CaptureMode) -> some View {
        let selected = controller.mode == mode
        return Button {
            controller.mode = mode
        } label: {
            Text(title)
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 48)
                .foregroundStyle(selected ? FeedbackStyle.ink : FeedbackStyle.paper)
                .background(selected ? FeedbackStyle.paper.opacity(0.9) : FeedbackStyle.hud)
                .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.6), lineWidth: 1))
        }
    }

    // Time between photos: 1.0 to 3.0 s in 0.1 s steps, then Steady.
    private var timingSlider: some View {
        VStack(spacing: 4) {
            HStack {
                Text("Time between photos")
                    .font(.system(.footnote, design: .monospaced))
                Spacer()
                Text(controller.steadyOnly ? "Steady" : String(format: "%.1f s", controller.photoIntervalSeconds))
                    .font(.system(.headline, design: .monospaced))
            }
            Slider(value: $controller.intervalStep, in: 0...21, step: 1)
                .tint(FeedbackStyle.red)
                .disabled(controller.isRecording)
            HStack {
                Text("1 s")
                Spacer()
                Text("3 s")
                Spacer()
                Text("Steady")
            }
            .font(.system(.caption, design: .monospaced))
        }
        .foregroundStyle(FeedbackStyle.paper)
        .padding(10)
        .background(FeedbackStyle.hud)
        .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.4), lineWidth: 1))
    }

    // Start / Pause / Resume, Manual, End.
    private var photoControls: some View {
        let startLabel = !controller.isRecording ? "Start" : (controller.photoPaused ? "Resume" : "Pause")
        return VStack(spacing: 10) {
            timingSlider
            HStack(spacing: 10) {
                hudButton(startLabel, solid: true) {
                    controller.startOrPausePhotoScan()
                }
                hudButton("Manual", solid: false) {
                    controller.manualShot()
                }
                .disabled(!controller.isRecording)
                hudButton("End", solid: false) {
                    controller.stopRecording(reason: "user")
                }
                .disabled(!controller.isRecording)
            }
        }
        .padding(.horizontal, 16)
    }

    private func hudButton(_ title: String, solid: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 56)
                .foregroundStyle(solid ? FeedbackStyle.ink : FeedbackStyle.paper)
                .background(solid ? FeedbackStyle.paper.opacity(0.9) : FeedbackStyle.hud)
                .overlay(Rectangle().stroke(FeedbackStyle.paper.opacity(0.6), lineWidth: 1.5))
        }
    }

    private var recordButton: some View {
        Button {
            if controller.isRecording {
                controller.stopRecording(reason: "user")
            } else {
                controller.startRecording()
            }
        } label: {
            ZStack {
                Circle()
                    .stroke(FeedbackStyle.paper, lineWidth: 3)
                    .frame(width: 72, height: 72)
                Circle()
                    .fill(controller.isRecording ? FeedbackStyle.red : Color.clear)
                    .frame(width: 60, height: 60)
                if controller.isRecording {
                    RoundedRectangle(cornerRadius: 2)
                        .fill(FeedbackStyle.paper)
                        .frame(width: 22, height: 22)
                }
            }
        }
        .accessibilityLabel(controller.isRecording ? "Stop recording" : "Start recording")
    }
}

// Countdown ring: a circle that sweeps once round in one second, with the number in the middle.
struct CountdownRing: View {
    let value: Int
    @State private var fill: CGFloat = 0

    var body: some View {
        ZStack {
            Circle()
                .stroke(FeedbackStyle.paper.opacity(0.25), lineWidth: 8)
            Circle()
                .trim(from: 0, to: fill)
                .stroke(FeedbackStyle.red, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text("\(value)")
                .font(.system(size: 64, weight: .bold, design: .monospaced))
                .foregroundStyle(FeedbackStyle.paper)
        }
        .frame(width: 140, height: 140)
        .shadow(color: .black.opacity(0.5), radius: 6)
        .onAppear {
            withAnimation(.linear(duration: 1.0)) {
                fill = 1
            }
        }
    }
}

// Progress ring for each photo. `progress` runs 0 to 1 and the ring fills clockwise.
struct ProgressRing: View {
    let progress: Double
    var size: CGFloat = 56

    var body: some View {
        ZStack {
            Circle()
                .stroke(FeedbackStyle.paper.opacity(0.25), lineWidth: 6)
            Circle()
                .trim(from: 0, to: CGFloat(min(max(progress, 0), 1)))
                .stroke(FeedbackStyle.red, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.linear(duration: 0.1), value: progress)
        }
        .frame(width: size, height: size)
    }
}
