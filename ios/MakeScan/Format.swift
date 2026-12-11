import ARKit
import Foundation
import UIKit
import simd

// Shared helpers that turn ARKit values into the spec's formats (spec section 1.6 and 1.3).
enum Format {
    static let appVersion = AppInfo.version

    // ARKit matrices are column-major. The spec wants row-major, 16 numbers.
    static func rowMajor(_ m: simd_float4x4) -> [Float] {
        let c = [m.columns.0, m.columns.1, m.columns.2, m.columns.3]
        var out: [Float] = []
        out.reserveCapacity(16)
        for r in 0..<4 {
            for col in 0..<4 {
                out.append(c[col][r])
            }
        }
        return out
    }

    // [fx, fy, cx, cy] from the column-major intrinsics matrix.
    static func intrinsics(_ k: simd_float3x3) -> [Float] {
        [k.columns.0.x, k.columns.1.y, k.columns.2.x, k.columns.2.y]
    }

    // Tracking state as the spec's "track" and "reason" strings.
    static func trackingStrings(_ state: ARCamera.TrackingState) -> (String, String?) {
        switch state {
        case .normal:
            return ("normal", nil)
        case .notAvailable:
            return ("notAvailable", nil)
        case .limited(let reason):
            switch reason {
            case .initializing: return ("limited", "initializing")
            case .excessiveMotion: return ("limited", "excessiveMotion")
            case .insufficientFeatures: return ("limited", "insufficientFeatures")
            case .relocalizing: return ("limited", "relocalizing")
            @unknown default: return ("limited", "initializing")
            }
        @unknown default:
            return ("notAvailable", nil)
        }
    }

    // Short phrase for the top bar (todo C2 item 4).
    static func trackingText(_ state: ARCamera.TrackingState) -> String {
        switch state {
        case .normal:
            return "Tracking OK"
        case .limited(let reason):
            switch reason {
            case .initializing: return "Move the phone slowly to start"
            case .excessiveMotion: return "Slow down"
            case .insufficientFeatures: return "Point at a textured area"
            case .relocalizing: return "Go back to where you were"
            @unknown default: return "Tracking limited"
            }
        case .notAvailable:
            return "Tracking lost"
        @unknown default:
            return "Tracking lost"
        }
    }

    static func classificationName(_ c: ARPlaneAnchor.Classification) -> String {
        switch c {
        case .wall: return "wall"
        case .floor: return "floor"
        case .ceiling: return "ceiling"
        case .table: return "table"
        case .seat: return "seat"
        case .door: return "door"
        case .window: return "window"
        default: return "none"
        }
    }

    // One entry for planes.json (spec 1.4). Values are Double so JSONSerialization handles them.
    static func planeJSON(_ a: ARPlaneAnchor) -> [String: Any] {
        let cls = ARPlaneAnchor.isClassificationSupported ? classificationName(a.classification) : "none"
        let t = rowMajor(a.transform).map { Double($0) }
        let center = [Double(a.center.x), Double(a.center.y), Double(a.center.z)]
        let extent = [Double(a.planeExtent.width), Double(a.planeExtent.height)]
        let boundary = a.geometry.boundaryVertices.map { [Double($0.x), Double($0.z)] }
        return [
            "id": a.identifier.uuidString,
            "alignment": a.alignment == .vertical ? "vertical" : "horizontal",
            "classification": cls,
            "T": t,
            "center": center,
            "extent": extent,
            "boundary": boundary,
        ]
    }

    // Model string such as "iPhone11,8" (utsname.machine).
    static func deviceModel() -> String {
        var sys = utsname()
        uname(&sys)
        return withUnsafePointer(to: sys.machine) { ptr in
            String(cString: UnsafeRawPointer(ptr).assumingMemoryBound(to: CChar.self))
        }
    }

    static func iosVersion() -> String {
        UIDevice.current.systemVersion
    }

    static func thermalName(_ state: ProcessInfo.ThermalState) -> String {
        switch state {
        case .nominal: return "nominal"
        case .fair: return "fair"
        case .serious: return "serious"
        case .critical: return "critical"
        @unknown default: return "unknown"
        }
    }

    static func iso(_ date: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f.string(from: date)
    }

    // Folder name in local time: session-YYYYMMDD-HHMMSS (spec section 1).
    static func sessionName(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyyMMdd-HHmmss"
        return "session-" + f.string(from: date)
    }
}
