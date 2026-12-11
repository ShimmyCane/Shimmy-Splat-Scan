import ARKit
import RealityKit
import SwiftUI

// Shows the camera image from the controller's ARSession. Render extras are turned off,
// so the preview is the raw camera image.
struct ARViewContainer: UIViewRepresentable {
    let session: ARSession

    func makeUIView(context: Context) -> ARView {
        let view = ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)
        view.session = session
        view.renderOptions.insert([
            .disableMotionBlur,
            .disableDepthOfField,
            .disablePersonOcclusion,
            .disableGroundingShadows,
        ])
        return view
    }

    func updateUIView(_ uiView: ARView, context: Context) {}
}
