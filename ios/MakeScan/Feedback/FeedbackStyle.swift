import SwiftUI

// Colours from mockups/live-feedback.html. Paper and ink match the capture screen.
enum FeedbackStyle {
    static let paper = Color(hex: 0xf4efe6)
    static let card = Color(hex: 0xfffdf8)
    static let ink = Color(hex: 0x1d1b18)
    static let red = Color(hex: 0xb5452c)      // seen 1-2 views
    static let amber = Color(hex: 0xc98a1b)    // seen 3-5 views
    static let green = Color(hex: 0x3f7d4e)    // seen 6+ views
    static let grey = Color(hex: 0x9b9182)     // camera path
    static let hud = Color(hex: 0x1d1b18).opacity(0.6)   // translucent panel over the camera (no white)

    static func colour(forCount count: Int) -> Color {
        if count <= 2 { return red }
        if count <= 5 { return amber }
        return green
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xff) / 255,
            green: Double((hex >> 8) & 0xff) / 255,
            blue: Double(hex & 0xff) / 255)
    }
}
