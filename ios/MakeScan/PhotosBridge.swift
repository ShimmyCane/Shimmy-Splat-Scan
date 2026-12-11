import Foundation
import Photos

enum PhotosError: LocalizedError {
    case accessDenied
    case failed(String)

    var errorDescription: String? {
        switch self {
        case .accessDenied:
            return "Photos access is off. Turn it on in Settings → Shimmy Splat Scan → Photos, then try again."
        case .failed(let text):
            return text
        }
    }
}

// Saves a session's video into the Photos library and remembers which asset it made, so the
// copy can be deleted later. The link is kept in photos.json inside the session folder.
enum PhotosBridge {
    private static func linkFile(_ folder: URL) -> URL {
        folder.appendingPathComponent("photos.json")
    }

    // Asset IDs saved for this session (empty when the video was never saved to Photos).
    static func savedIds(_ folder: URL) -> [String] {
        guard let data = try? Data(contentsOf: linkFile(folder)),
              let doc = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let ids = doc["local_ids"] as? [String] else { return [] }
        return ids
    }

    private static func writeIds(_ ids: [String], to folder: URL) throws {
        let doc: [String: Any] = ["local_ids": ids]
        let data = try JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys])
        try data.write(to: linkFile(folder), options: .atomic)
    }

    // Asks for add-only access (the least Photos allows), then saves capture.mp4 as a new video.
    static func saveVideo(_ folder: URL) async throws -> String {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            throw PhotosError.accessDenied
        }

        let video = folder.appendingPathComponent("capture.mp4")
        var newId: String?
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            PHPhotoLibrary.shared().performChanges({
                let request = PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: video)
                newId = request?.placeholderForCreatedAsset?.localIdentifier
            }) { ok, error in
                if ok {
                    continuation.resume()
                } else {
                    continuation.resume(throwing: error ?? PhotosError.failed("The video could not be saved to Photos."))
                }
            }
        }

        guard let id = newId else {
            throw PhotosError.failed("Photos did not return an ID for the saved video.")
        }
        try writeIds(savedIds(folder) + [id], to: folder)
        return id
    }

    // Asks for read and write access (needed to delete), then deletes the Photos copies this
    // session made. iOS also shows its own confirmation before the delete. Returns how many were removed.
    static func deleteSavedVideos(_ folder: URL) async throws -> Int {
        let ids = savedIds(folder)
        guard !ids.isEmpty else { return 0 }

        let status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        guard status == .authorized || status == .limited else {
            throw PhotosError.accessDenied
        }

        let fetched = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
        var assets: [PHAsset] = []
        fetched.enumerateObjects { asset, _, _ in assets.append(asset) }
        if assets.isEmpty {
            // Already gone from Photos: forget the link so the button goes away.
            try writeIds([], to: folder)
            return 0
        }

        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            PHPhotoLibrary.shared().performChanges({
                PHAssetChangeRequest.deleteAssets(assets as NSArray)
            }) { ok, error in
                if ok {
                    continuation.resume()
                } else {
                    continuation.resume(throwing: error ?? PhotosError.failed("The video could not be deleted from Photos."))
                }
            }
        }

        try writeIds([], to: folder)
        return assets.count
    }
}
