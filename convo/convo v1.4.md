# Make 3D Scan — Convo v1.4

Follows v1.0 to v1.3 (not edited). Records Jimmy's answers to v1.2 and v1.3, with what changes. No open questions remain from v1.2 or v1.3.

## Answers to v1.2

1. **First test:** a **typical office scene**. This is room scale, not a single object. See "What changes" below.
2. **Scale and dimensions:** can be implemented **in the future**. The tape-measure accuracy test is therefore deferred.
3. **Tagging large objects** by drawing boxes in the viewer: **yes**.
4. **Live feedback:** the answer was "I don't understand, visualize it". A mockup of the phone screen is at `mockups/live-feedback.html` (with a screenshot). Feature points are coloured by how many frames saw them: red for 1–2 views, amber for 3–5, green for 6+. A dashed circle and a red chip mark low-coverage areas. The mini map shows the camera path and the direction each frame was looking.
5. **Export:** the large and small layers as glTF or OBJ groups: **yes**. **No DXF** for now.

## Answers to v1.3 defaults

- **Video collection:** keep the defaults, and **high-resolution collection is fine**. **Not every frame needs to be used.** The laptop picks frames from the stored video, so the phone records everything and the laptop selects. Read as: the video is archived in high resolution, and frame selection happens later.
- **Defaults 2 and 3:** **yes**. Read as the H.264 MP4 at 1920 × 1440, 30 fps, and one pose per frame. Please confirm if the numbering means something else.

## Answers to v1.3 questions

1. **Scope split (phone light, laptop heavy):** **yes**.
2. **Video quality:** **yes** to the defaults (1920 × 1440, 30 fps).
3. **Laptop:** **discrete GPU**, running Chrome or Edge.
4. **Retention:** **keep** raw sessions after processing.
5. **On-device sparse cloud:** **skip**. The phone won't build `sparse_points.ply`.

## What changes

- **Sparse cloud removed.** The session folder is now `session.json`, `capture.mp4` and `poses.jsonl`. The phone does live feedback only.
- **Scale and dimensions deferred.** The ±1 inch target still stands for later, but it is not part of the first build. Metric poses from ARKit are still recorded, so this can be added later without recapturing.
- **First test is a room-scale scene (office), not an object.** This is the harder test for drift. Expect the first results to show whether the splat and the layers work, not whether the dimensions are accurate. This differs from the object-first plan in v1.2 and is recorded here as the new order.
- **Retention:** raw sessions are kept, so storage on the laptop is needed. A room may be a few hundred MB.
- **Keyframe selection** happens on the laptop, not the phone.

## Open items (not questions)

- Confirm that "Defaults 2 and 3" means the video settings and one pose per frame, as read above.
- Milestone 0 (tape-measure accuracy test) moves to the future, with scale and dimensions.
