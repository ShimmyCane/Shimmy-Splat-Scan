# Make 3D Scan — Convo v1.2

Follows v1.0 and v1.1 (not edited). Answers from Jimmy to v1.1, recorded as given, with what changes and new questions at the end.

## Answers to v1.1

1. **Accuracy:** ±1 inch (about ±25 mm).
2. **LiDAR:** no. The phone is an **iPhone XR or SE (3rd gen)**, neither of which has LiDAR. LiDAR is a future item.
3. **Layers:** just two, **large** and **small**.
4. **Large object:** anything at least **3 ft × 3 ft** (about 0.9 m × 0.9 m).
5. **Phase order:** does not matter.
6. **Scale of capture:** start with an **object**, then a **room**, then an **area** (multiple rooms). The object step is the first target; the room step comes after.

## What changes

- **No depth, no live mesh, no mesh classification.** These are LiDAR features. The dataset is images + camera poses + intrinsics, without depth maps.
- **Poses still come from ARKit.** ARKit's visual-inertial tracking gives metric camera poses on non-LiDAR phones too. This is what makes distances possible at all.
- **The browser step no longer needs structure-from-motion.** Because ARKit gives the poses, the browser only trains the splat. The main risk in the old plan (in-browser pose estimation) is removed.
- **Accuracy of ±1 inch is a hard target.** Without LiDAR, phone-only pose drift across a room may exceed 25 mm. This needs a measured test on a known object before it's promised for rooms. Object capture is the test.

## Open questions

1. **First object:** which object should be the first test? A 3 ft × 3 ft board, or a real object such as a chair? A board with a known size makes the accuracy test simpler.
2. **Accuracy test:** OK to measure the phone's result against a tape measure on the first object, before any room work? Tolerance: ±1 inch on the known dimension.
3. **Layers:** for the MVP, is it acceptable that you **tag** large objects by drawing a box around them in the viewer, rather than the app detecting them automatically? Automatic detection without LiDAR is much harder.
4. **Live feedback without LiDAR:** is it OK for the live view to show ARKit feature points over the camera image, coloured by how many frames saw each point (red = seen only once or twice)? That's the main "what am I scanning and where to go back" signal on these phones.
5. **Export format for the two layers:** glTF or OBJ with a "large" group and a "small" group is the plan. Is that enough, or do you need DXF later?
