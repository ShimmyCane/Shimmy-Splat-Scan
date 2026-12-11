import Foundation

struct SessionInfo: Identifiable {
    let url: URL
    let date: Date
    let bytes: Int64
    let duration: Double?
    let endedReason: String?

    var id: URL { url }
    var name: String { url.lastPathComponent }
}

// Sessions live in Documents/Sessions (visible in iTunes File Sharing). Zips go in Documents/Exports.
enum SessionStore {
    static var documents: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }

    static var sessionsDir: URL {
        let dir = documents.appendingPathComponent("Sessions", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static var exportsDir: URL {
        let dir = documents.appendingPathComponent("Exports", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func newSessionFolder(_ date: Date) -> URL {
        sessionsDir.appendingPathComponent(Format.sessionName(date), isDirectory: true)
    }

    static func freeBytes() -> Int64? {
        let url = documents
        let values = try? url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        return values?.volumeAvailableCapacityForImportantUsage
    }

    // Newest first.
    static func list() -> [SessionInfo] {
        let fm = FileManager.default
        let items = (try? fm.contentsOfDirectory(
            at: sessionsDir,
            includingPropertiesForKeys: [.isDirectoryKey, .creationDateKey],
            options: [.skipsHiddenFiles])) ?? []
        var out: [SessionInfo] = []
        for url in items {
            let isDir = (try? url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
            guard isDir else { continue }
            let date = (try? url.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? Date.distantPast
            var duration: Double?
            var reason: String?
            if let data = try? Data(contentsOf: url.appendingPathComponent("session.json")),
               let doc = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                duration = doc["duration_s"] as? Double
                reason = doc["ended_reason"] as? String
            }
            out.append(SessionInfo(url: url, date: date, bytes: folderBytes(url), duration: duration, endedReason: reason))
        }
        return out.sorted { $0.date > $1.date }
    }

    static func folderBytes(_ folder: URL) -> Int64 {
        let fm = FileManager.default
        guard let e = fm.enumerator(at: folder, includingPropertiesForKeys: [.fileSizeKey], options: [.skipsHiddenFiles]) else { return 0 }
        var total: Int64 = 0
        for case let url as URL in e {
            total += Int64((try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
        }
        return total
    }

    static func delete(_ url: URL) throws {
        try FileManager.default.removeItem(at: url)
    }

    // Zip a session folder (the folder is the top entry). Uses NSFileCoordinator's
    // .forUploading, which gives a temporary zip that disappears after the block, so it is
    // copied to Documents/Exports inside the block. Runs off the main thread.
    static func makeZip(_ folder: URL) async throws -> URL {
        try await Task.detached(priority: .userInitiated) { () throws -> URL in
            var coordError: NSError?
            var copyError: Error?
            var result: URL?
            let dest = exportsDir.appendingPathComponent(folder.lastPathComponent + ".zip")
            NSFileCoordinator().coordinate(readingItemAt: folder, options: .forUploading, error: &coordError) { tempURL in
                do {
                    try? FileManager.default.removeItem(at: dest)
                    try FileManager.default.copyItem(at: tempURL, to: dest)
                    result = dest
                } catch {
                    copyError = error
                }
            }
            if let e: Error = coordError ?? copyError {
                throw e
            }
            guard let zipURL = result else {
                throw RecorderError.writer("The zip could not be made.")
            }
            return zipURL
        }.value
    }
}
