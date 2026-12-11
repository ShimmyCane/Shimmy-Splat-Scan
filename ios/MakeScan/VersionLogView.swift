import SwiftUI

// Version history, newest first. Entries live in AppInfo.swift.
struct VersionLogView: View {
    var body: some View {
        List(AppInfo.versionLog) { entry in
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("Version \(entry.version) (build \(entry.build))")
                        .font(.headline)
                    Spacer()
                    Text(entry.date)
                        .font(.system(.footnote, design: .monospaced))
                        .foregroundStyle(.secondary)
                }
                ForEach(entry.notes, id: \.self) { note in
                    Text("• \(note)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 4)
        }
        .navigationTitle("Version history")
        .navigationBarTitleDisplayMode(.inline)
    }
}
