# Make 3D Scan — Convo v1.1

Follows v1.0 (not edited). Requirements from Jimmy, recorded as written, with what each one implies. Please answer the questions at the end inline.

## Requirements (as stated)

1. **A finished 3D result you can move around in**, at least to confirm adjacencies (what touches what, where doors and walls meet).
2. **Later: estimate distances** inside the result.
3. **Two levels of output:**
   - **Full:** everything captured.
   - **Architectural:** approximations of the structure: walls, floors, ceilings, and large objects.
   - Small meshes and splat items go on a **layer that can be hidden**, so the architectural view stays clean.
4. **See what is being scanned** while capturing.
5. **Real-time accuracy feedback** during capture: how accurate the scan is, and which surfaces or areas need more data.

## What this implies

**1. Navigable result.** The viewer must move through the space: orbit, walk, and a top-down plan. Splats render well for looks; a mesh is better for adjacency and measurement. Both are likely needed.

**2. Distances.** The output must be in real metres. ARKit poses and LiDAR depth are metric, so this is feasible on LiDAR devices. Photo-only (non-LiDAR) captures won't give reliable scale. A measure tool would pick two points and report the distance, and the result carries an error estimate. Distances are only as good as the mesh or cloud behind them.

**3. Architectural layer.** ARKit's scene reconstruction on LiDAR iPhones classifies mesh faces (wall, floor, ceiling, door, window, table, seat, and others). That gives a live, on-device way to split the layers, without guessing. Walls, floors and ceilings can then be simplified to planes (fitted to the classified mesh). Large objects can be simplified to boxes. Small items stay in the detail layer.

**4. Seeing the scan live.** The app can show the live reconstructed mesh over the camera, coloured by classification. This is a standard ARKit feature (scene reconstruction) on LiDAR devices.

**5. Live accuracy feedback.** Feasible signals, in order of how well they work:
- **Coverage:** how many keyframes saw each surface, shown as a colour on the live mesh. Thin or single-view areas show up red.
- **Depth confidence:** ARKit provides a per-pixel depth confidence map. Low confidence = a warning.
- **Tracking state:** already shown, and it can be extended.
- **Consistency check (later):** after processing, compare the mesh with the depth maps, or check reprojection error. This is a number you can trust, but it's post-capture, not live.

Live feedback can say "surface is seen from one angle" and "tracking is weak here". It can't prove a measurement is accurate to a given tolerance. A target tolerance is still to be agreed (see questions).

**Limit:** on non-LiDAR iPhones, the live mesh, classification and depth confidence aren't available. The accuracy feedback then drops to coverage and tracking only, and the output is approximate.

## Proposed phasing

- **Phase 1:** iPhone app with live mesh on LiDAR devices, coverage colouring, and the dataset export (already designed). Viewer: mesh and splat, orbit and walk.
- **Phase 2:** architectural layer: classification-based planes for walls, floors and ceilings, plus boxes for large objects. Hidden-layer switch in the viewer.
- **Phase 3:** distance measurement with an error estimate.
- **Phase 4:** post-capture accuracy report, and a "go back and scan this area" list.

Phase 1 is the largest step, and it includes learning Xcode.

## Questions

1. **Accuracy target:** what tolerance is acceptable for distances: ±1 cm, ±2 cm, ±5 cm? This decides the hardware and the thresholds for the feedback.
2. **Devices:** will you use an iPhone Pro with LiDAR for all captures? Non-LiDAR phones would only get rough output.
3. **Export format for the architectural layer:** do you need a file that opens in Revit, AutoCAD or Rhino (for example, DXF or IFC with walls, floors and ceilings as separate layers), or is glTF/OBJ with named layers enough for now?
4. **Object size:** what counts as a "large object" for the architectural layer (for example, anything bigger than 0.5 m in every direction, or only furniture)?
5. **Phase order:** do you agree with the phasing above? Or would you rather have the live scan view (what you asked for in point 4) first, before the architectural layer?
6. **Scan time:** roughly how big is a space you'll capture (a single room, a floor, a building)? This affects whether the phone can run the whole thing, or whether processing should happen on the computer.
