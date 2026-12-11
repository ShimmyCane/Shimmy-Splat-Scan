# Shimmy Splat Scan — Lessons

## 2026-12-10
- Pose estimation is the hard step in video-to-splat. Phone sensors give rotation (orientation) but not reliable position; position needs either ARKit (native app only) or structure-from-motion from the pictures.
- A web page on iPhone can record video and read orientation/motion (with permission), but cannot use ARKit or WebXR AR.
- Dinovi's dataset export (images, poses, depth) is a clean input for a browser trainer, and avoids the pose step for LiDAR captures.
- Sandbox network: links were blocked until hosts were added to the environment allowlist. A host that failed DNS in the subagent fetch worked from the shell after the allowlist change. Retry from the shell when a fetch fails right after an allowlist change.
- Reusable: the seed-project pattern (schematic + CLAUDE.md + convo + 04 AI brief/lessons) works for a technical project, not only a family one.

## 2026-12-10 (later): device and requirements answers
- The phone is an iPhone XR or SE (3rd gen), with no LiDAR. That removes the depth-map and live-mesh plans for now. Poses still come from ARKit, which is metric without LiDAR.
- With ARKit poses, the browser doesn't need structure-from-motion. The main risk moved from pose estimation to accuracy: ±1 inch from phone-only captures is unproven.
- Requirements changes are easier to track when each answer goes into a new convo version (v1.2) and the schematic is rewritten from it.
- Reusable: when a hardware assumption changes, check every plan that depends on it (depth, live mesh, classification, accuracy) and mark what is now future work.

## 2026-12-10 (later): raw session as source of truth
- Saving the raw video and per-frame poses on the phone means the processing can change later without recapturing. Keyframes should be extracted on the laptop, not stored on the phone.
- Dense training on an old phone (XR, SE) would be slow and drain the battery. Keep it on the laptop; keep only light work on the phone.
- H.264 MP4 is the safer choice for browser decoding than HEVC.

## 2026-12-10 (later): mockups answer "visualize it"
- When the user says they don't understand a feedback idea, build a picture (a mockup on the real screen size, with a real frame) rather than explaining it again. The mockup and its screenshot went straight into the convo.
- Answers that drop a feature (the sparse cloud) should come out of every document, not only the convo, or the schematic and brief will still describe it.

## 2026-12-10 (later): project review
- Schedule the hardest, least certain piece (a WebGPU splat trainer) after a cheap proof with an existing tool. Otherwise every later milestone waits on research.
- Video plus poses needs an exact link. Use the frame index, forbid B-frames, write a pose only after its frame is appended, and decode by counting (WebCodecs), not by seeking a `<video>` to a time.
- Stamp the frame number into synthetic test frames as a barcode. The browser test can then prove it decoded the right frame.
- "Seen N times" feedback must count distinct viewpoints, not frames, or 30–60 fps makes every point look well covered at once.
- WebCodecs and WebGPU are missing on `about:blank` in headless Chromium; test on a `file://` or localhost page.
- Check that an export format can actually hold the data (OBJ and glTF can't carry splats for architecture programs) before promising it.

## 2026-12-10 (later): no Mac
- Ask what computer the user has before planning a native app build. "Learn Xcode" assumed a Mac; Jimmy has only Windows, which changed the whole build and install path.
- Mac-only habits hide in the plan: AirDrop, Finder file transfer and Xcode run buttons all appeared in the to-do and had to be replaced with iTunes File Sharing and a CI build.

## 2026-12-10 (build session): Part A
- A test marker can break the thing it tests. The frame-number barcode was high-contrast enough to dominate the Laplacian variance, so a blurred frame looked as sharp as a clear one (56.7 vs 55.2). Measure the marker's effect separately before trusting a blur test. Exclude the marker region in the test, not in the real rule.
- Check the test data before writing the check. The first version of the sharpness test would have passed on wrong data and only failed later in B7.
- Keep generated sessions outside the repo (scratchpad). Only the generators and checker are committed.
- `sed -i '50d'` on a copy is a quick way to build the broken-input case the todo asks for. Run it on a copy, never the original.

## 2026-12-10 (build session): Part B and C
- A test marker can break the thing it tests. The frame-number barcode dominated the Laplacian variance, so a blurred frame looked sharp. Measure what a test marker does to a metric before trusting the test.
- Spec "seen in two lines" for sparse points is strict. The synthetic session keeps 8 points. Keep it as written, but record the number in the brief and re-check on real captures.
- Node can run browser modules unchanged: `tests/lib/load-web.cjs` evaluates them in a vm context. Use it for pure logic (mp4 boxes, zip, selection). Keep WebCodecs and canvas checks in the browser test.
- Playwright `setInputFiles` on a `webkitdirectory` input with a folder path works, so folder input can be tested without a picker.
- Swift can't be compiled in the sandbox (no toolchain), so the code is written against the spec and the CI log is the only check. Write small files so a compile error points at one place.
- `JSONEncoder` drops nil optionals unless `encodeNil` is called. The spec wants `"reason": null` present, so PoseLine encodes it by hand.
- Use the same `Format` helpers for the ARKit-to-spec maths (row-major, intrinsics) in one file, and keep them out of the recorder.

## 2026-12-10 (build session): Parts F and G
- Check the browser's rules before choosing a library. Chromium blocks ES module scripts on `file://` (tested in one line: the module did not run; a blob worker did). So a vendored library has to be a classic bundle, and a library that fetches its own worker or wasm won't run from a double-clicked page.
- A metric can change with the test data. Removing the mug's bottom face (it sits on the desk) fixed a boundary case. The desk's bottom edge is also within 5 cm of the floor, so it is large by the floor rule. Both are correct, so the tests now say why.
- A race in one async function can hide a bug. `loadSessionFile` set the planes before its next `await`, so the scale check read stale state. Read all inputs first, then assign.
- Software WebGL is slow. A per-frame cap on movement makes the walk look slow in the test, so the test measures distance with a loose bound and says why.

## 2026-12-11: burst zips, cards, cleanup, and the graduation
- A test that uses the same keys as the test writer proves nothing about the app. The burst zip failed on the phone because the app wrote `spec` where the spec says `format`; the synthetic zip used `format`, so every test passed. Check the file keys the page reads against what the writer actually writes, and keep one test shaped like the real output.
- Reproduce the failure before the fix, and read the exact message. The probe showed "Unknown session format: undefined", which pointed straight at the key.
- A background test that prints nothing has not passed. Check its exit code and its last lines before reporting it.
- ArUco corner refinement is off by default in OpenCV. Turning it on cut a 4 % error in card distance to about 1 %.
- A bias can look like noise. A half-pixel shift and more frames changed nothing; the error tracked the viewing angle. Leave out sightings more than 50 degrees off the card's normal.
- A median of pair ratios is biased for a scale. Least squares weighted by baseline, with a gate on the ratios, removed the bias.
- Name a project before creating anything. The Architecture home page already had a "Make 3D" tile, and the project was renamed twice. Ask for the name and the section first.
- A splat cleanup needs a test with planted bad splats and a check that every real splat survives. The first version removed all the wall splats because the margin was not applied to the walls.
- Notes that cannot be sent stay on the computer until the table exists. Show that state on the page; do not drop the note.
