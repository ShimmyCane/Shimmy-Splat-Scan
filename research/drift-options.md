# Drift without LiDAR: options to reduce it

Status: options, not decided. Written 2026-12-11. Nothing here has been tested on the XR or SE. Items marked **(verify)** rest on memory or a general fact, and need checking in Apple's documentation or the tool's own docs before use.

## What the problem is

ARKit tracks the phone by combining the camera (feature points) with the motion sensors. Each step adds a small error, so the estimated position drifts as the walk gets longer. Without LiDAR there is no depth sensor to pin the scale or the walls, so nothing on the phone corrects the drift as it builds up. Two things get worse as the walk gets longer: the **position** error, and the **scale** error (the whole room can look a few percent too big or too small). Turning in place adds rotation error too.

Drift can't be removed by maths alone. It has to be cut in one of three ways: fewer steps between known points (capture discipline), an outside reference that is known in real units (markers, a tape measure, a known object), or a later correction that notices a place seen twice and pulls the path back into line (loop closure).

Our target is ±1 inch over 5 m, about 0.5%. That is tight for phone-only capture, so the plan needs more than one of the options below.

## Options

### A. Capture discipline (phone, cheap)

1. **Short zones.** Record a zone of about 60 s, with overlap into the next zone. Shorter walks drift less.
2. **Station capture.** Stop at a set point, turn slowly on the spot, then move to the next station. Rotation alone is tracked well, so each station is a low-drift anchor. Matterport uses the same idea of fixed scan positions ([Matterport](https://matterport.com/en-gb/updates/matterport-brings-3d-capture-iphone)).
3. **Return to the start.** End each zone at its starting point. The laptop can then close the loop (option D).
4. **Keep textured surfaces in view.** Plain walls, glass and mirrors give ARKit few features to track. The live feedback can warn when the feature count falls.
5. **Use ARKit's tracking state.** When tracking is `limited`, the reason (for example "insufficient features" or "excessive motion") is already in the app. Show it as a warning, and let the user re-walk that part.

### B. ARKit on the phone

6. **Image anchors with known size (strong).** Print a reference card (for example an ArUco or image marker) of a known physical width, and put one on a wall in each room. ARKit can detect an image with a known physical size and place it in the world with the correct scale **(verify: ARReferenceImage physical width)**. This gives a reset point with real units at the card. The card can be removed from the final scan.
7. **Relocalize with a saved world map.** ARKit can save a world map and relocalize a later session into the same coordinate frame **(verify: ARWorldMap, and that it works on the XR and SE)**. This would put several zone sessions into one frame, instead of each zone starting at zero.
8. **Floor and ceiling planes.** ARKit's horizontal planes give a level reference. The floor height should not change over the room, so a drift in height is visible and can be flagged. The known floor-to-ceiling height is a check too.

### C. Physical reference, measured once

9. **Surveyed markers on the walls.** Stick ArUco markers on the walls, measure their positions with a tape (or a laser measure), and write the numbers into a small file. The laptop then finds the markers in the keyframes and corrects both position and scale. This is the best route to an absolute accuracy claim, because it does not rely on ARKit's own numbers. OpenCV has ArUco detection **(verify: version and Windows build)**.
10. **Tape-measured checks.** The schematic already plans this for the first object. Use the same measurements as the ground truth for the accuracy test.

### D. Laptop calculation (processing, on the PC)

11. **Pose graph with loop closure.** Treat each ARKit pose as a step, and add an extra link wherever two frames far apart in time show the same view (found by feature matching). A solver then spreads the error around the loop. Tools: GTSAM or Ceres **(verify: Windows install)**.
12. **Bundle adjustment on keyframes.** Refine the poses and the points together, starting from the ARKit poses. Heavier than option 11, and a good fit for the 300 keyframes already capped in the spec.
13. **Pose refinement inside the trainer.** Some 3D Gaussian Splatting trainers can optimise the camera poses while they train **(verify: Brush and Postshot)**. This is the cheapest of the laptop options, but it can hide a bad start.

## Suggested order

| Order | Option | Effort | What it fixes | Stream |
|---|---|---|---|---|
| 1 | 2, 5 (station capture, tracking warnings) | Low, app only | Position drift and bad zones | iOS |
| 2 | 6 (image anchor card) | Low, app plus a printed card | Scale and drift at known points | iOS |
| 3 | 3, 7 (return to start, world map) | Medium | Loop error and cross-zone error | iOS (then processing) |
| 4 | 11 (pose graph) | Medium to high | Closes the loop from captured data | Processing |
| 5 | 9 (surveyed markers) | Medium, needs a tape | Absolute accuracy claim | Processing |

Recommendation: 1 and 2 first, because they are cheap and cut drift at the source. Then 11 on the PC. 9 is needed before we claim ±1 inch to anyone.

## How we test it

1. Pick an office or room with known distances (wall lengths, door width, desk size), measured by tape.
2. Record a loop that returns to the start, with the planned capture method.
3. Compare the end pose with the start, and the scale of the room with the tape measures. Record the error for each option tried.
4. Write each result into `research/drift-results.md` (to be created when the first test runs), with the capture method used.

## Open questions for Jimmy

- Is a printed marker card in each room acceptable, if it is removed from the final scan?
- Can we place a tape-measured marker on the walls for the accuracy test?
- Which room is the first test (see `convo/convo v1.8.md`, question 3)?
