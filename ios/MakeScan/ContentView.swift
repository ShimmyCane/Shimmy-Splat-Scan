import SwiftUI

// Root of the app. Opens on the home screen; the capture screen and the other pages are pushed from there.
struct ContentView: View {
    var body: some View {
        NavigationStack {
            HomeView()
        }
    }
}
