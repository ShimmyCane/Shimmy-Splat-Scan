import Foundation

// One entry in the version history shown on the Version history screen.
struct VersionEntry: Identifiable {
    let version: String
    let build: String
    let date: String
    let notes: [String]

    var id: String { "\(version)-\(build)" }
}

// Keep `version` and `build` in step with MARKETING_VERSION and CURRENT_PROJECT_VERSION in project.yml.
enum AppInfo {
    static let version = "0.1.3"
    static let build = "5"

    static let versionLog: [VersionEntry] = [
        VersionEntry(
            version: "0.5.0",
            build: "5",
            date: "2026-12-11",
            notes: [
                "Photos: time between photos from 1.0 to 3.0 s in 0.1 s steps, or Steady (take a photo only when the phone is still)",
                "Photos: a ring fills before each photo; Start/Pause, Manual and End buttons",
                "Photos: volume-up key takes a photo",
                "Both modes: panels are translucent over the camera, with no white",
            ]),
        VersionEntry(
            version: "0.4.0",
            build: "4",
            date: "2026-12-11",
            notes: [
                "Photos mode: a burst of full-resolution stills, each with its pose from the same frame, saved as a zip-ready folder",
                "Capture mode switch: Video or Photos",
                "New logo and app icon",
                "Photo sessions show no playback, because they have no video",
            ]),
        VersionEntry(
            version: "0.3.0",
            build: "3",
            date: "2026-12-11",
            notes: [
                "Play back a recording with the camera path and the numbers for each frame",
                "Save a session's video to Photos, and delete that Photos copy (asks for permission)",
            ]),
        VersionEntry(
            version: "0.2.0",
            build: "2",
            date: "2026-12-11",
            notes: [
                "Home screen first, with what the app does, links to each screen, and this version",
                "How a scan works: a sample run from recording to the 3D view",
                "Help: common questions about installing, recording and copying",
                "Version history",
            ]),
        VersionEntry(
            version: "0.1.0",
            build: "1",
            date: "2026-12-10",
            notes: [
                "Recorder: ARKit video plus a pose for each frame, saved to the phone",
                "Live feedback: tracking state, coverage grid, and a warning when the phone gets hot",
                "Sessions: list, prepare a zip, share, and delete with confirmation",
            ]),
    ]
}
