import SwiftUI

// Saved sessions, newest first. Swipe to delete (with a confirmation). Tap for zip and share.
struct SessionListView: View {
    @State private var sessions: [SessionInfo] = []
    @State private var pendingDelete: SessionInfo?
    @State private var freeText = ""

    var body: some View {
        List {
            Section {
                Text(freeText)
                    .font(.system(.footnote, design: .monospaced))
            }
            Section {
                if sessions.isEmpty {
                    Text("No sessions yet. Record one, then come back here.")
                        .foregroundStyle(.secondary)
                }
                ForEach(sessions) { info in
                    NavigationLink {
                        SessionDetailView(info: info)
                    } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(info.name)
                                .font(.system(.body, design: .monospaced))
                            Text(detailText(info))
                                .font(.system(.footnote, design: .monospaced))
                                .foregroundStyle(.secondary)
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button(role: .destructive) {
                            pendingDelete = info
                        } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
            }
        }
        .navigationTitle("Sessions")
        .onAppear(perform: reload)
        .confirmationDialog(
            "Delete this session?",
            isPresented: Binding(
                get: { pendingDelete != nil },
                set: { if !$0 { pendingDelete = nil } }),
            titleVisibility: .visible
        ) {
            Button("Delete", role: .destructive) {
                if let info = pendingDelete {
                    try? SessionStore.delete(info.url)
                }
                pendingDelete = nil
                reload()
            }
            Button("Cancel", role: .cancel) { pendingDelete = nil }
        } message: {
            Text("The recording is removed from this iPhone. Copy it to the PC first if you need it.")
        }
    }

    private func reload() {
        sessions = SessionStore.list()
        let free = SessionStore.freeBytes() ?? 0
        freeText = String(format: "Free space: %.1f GB", Double(free) / 1_000_000_000)
    }

    private func detailText(_ info: SessionInfo) -> String {
        let mb = Double(info.bytes) / 1_000_000
        var parts: [String] = []
        if let d = info.duration { parts.append(String(format: "%.0f s", d)) }
        parts.append(String(format: "%.1f MB", mb))
        if let r = info.endedReason, r != "user" { parts.append("ended: \(r)") }
        if info.endedReason == nil { parts.append("did not stop cleanly") }
        return parts.joined(separator: " · ")
    }
}

// One session: prepare a zip (in the background), then share it.
struct SessionDetailView: View {
    let info: SessionInfo
    @State private var zipURL: URL?
    @State private var busy = false
    @State private var errorText: String?
    @State private var photosIds: [String] = []
    @State private var photosBusy = false
    @State private var photosText: String?
    @State private var confirmPhotosDelete = false

    private var hasVideo: Bool {
        FileManager.default.fileExists(atPath: info.url.appendingPathComponent("capture.mp4").path)
    }

    var body: some View {
        List {
            Section {
                LabeledContent("Folder", value: info.name)
                LabeledContent("Size", value: String(format: "%.1f MB", Double(info.bytes) / 1_000_000))
            }
            Section {
                if hasVideo {
                    NavigationLink {
                        PlaybackView(folder: info.url)
                    } label: {
                        Label("Play back with pose overlay", systemImage: "play.rectangle")
                    }
                } else {
                    Text("This is a photo scan. It has no video to play back. The photos are in the images folder.")
                        .foregroundStyle(.secondary)
                }
            } header: {
                Text("Video")
            } footer: {
                Text("Plays capture.mp4 with the camera path and the numbers for each frame. Nothing is changed.")
            }

            Section {
                if photosBusy {
                    ProgressView("Working…")
                } else if photosIds.isEmpty {
                    Button("Save video to Photos") {
                        Task { await savePhotos() }
                    }
                } else {
                    Text("Saved to Photos (\(photosIds.count))")
                    Button("Delete from Photos…", role: .destructive) {
                        confirmPhotosDelete = true
                    }
                }
                if let photosText {
                    Text(photosText)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            } header: {
                Text("Photos")
            } footer: {
                Text("Saving asks for permission to add to Photos. Deleting asks for permission to read and delete, and iOS asks you to confirm. The session stays on this iPhone.")
            }

            Section {
                if busy {
                    ProgressView("Preparing zip…")
                } else if let zipURL {
                    ShareLink("Share \(zipURL.lastPathComponent)", item: zipURL)
                } else {
                    Button("Prepare zip") {
                        Task { await prepare() }
                    }
                }
                if let errorText {
                    Text(errorText)
                        .foregroundStyle(.red)
                }
            } footer: {
                Text("On the PC, use iTunes or the Apple Devices app: iPhone → File Sharing → Shimmy Splat Scan. Save the zip outside the repo.")
            }
        }
        .navigationTitle("Session")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            photosIds = PhotosBridge.savedIds(info.url)
        }
        .confirmationDialog(
            "Delete the video from Photos?",
            isPresented: $confirmPhotosDelete,
            titleVisibility: .visible
        ) {
            Button("Delete from Photos", role: .destructive) {
                Task { await deletePhotos() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This removes the copy in Photos. The session stays on this iPhone and in Sessions, so it can still be copied to the PC.")
        }
    }

    private func savePhotos() async {
        photosBusy = true
        photosText = nil
        do {
            _ = try await PhotosBridge.saveVideo(info.url)
            photosIds = PhotosBridge.savedIds(info.url)
            photosText = "Saved. The video is now in Photos."
        } catch {
            photosText = error.localizedDescription
        }
        photosBusy = false
    }

    private func deletePhotos() async {
        photosBusy = true
        photosText = nil
        do {
            let removed = try await PhotosBridge.deleteSavedVideos(info.url)
            photosIds = PhotosBridge.savedIds(info.url)
            photosText = removed > 0 ? "Deleted \(removed) from Photos." : "The video was already gone from Photos."
        } catch {
            photosText = error.localizedDescription
        }
        photosBusy = false
    }

    private func prepare() async {
        busy = true
        errorText = nil
        do {
            zipURL = try await SessionStore.makeZip(info.url)
        } catch {
            errorText = "Could not make the zip: \(error.localizedDescription)"
        }
        busy = false
    }
}
