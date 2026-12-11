# Shimmy Splat Scan — To-do list (for the model that builds it)

Written 2026-12-10 from the project review (`convo/convo v1.5.md`), updated for convo v1.6 and v1.7, and reviewed on 2026-12-11 after the repo graduated from ShimmyAI (`convo/convo v1.9.md`, `convo/convo v1.10.md`). Open work after Parts A to I is in **Part J** at the end. Each task is self-contained: goal, inputs, files, numbered steps, a check that proves it works, and things not to do. Work top to bottom. Tick a task (`[x]`) only when its check has been **run** and passed.

## Read this first

1. Read, in order: `CLAUDE.md` (this folder), `schematic.md`, `spec/makescan-session-v1.md`, the newest `convo/convo vX.Y.md`, then `ai/brief.md` and `lessons.md`.
2. The **spec is the contract**. The phone code and the web code must both follow it. If you must change a format, change the spec file in the same commit and say so in the commit message.
3. Jimmy's answers to the v1.5 questions are in `convo/convo v1.6.md`: write `points.jsonl` and `planes.json`; our standalone viewer (part F) is the first place results are opened; 1920 × 1440 at 30 fps; autofocus on and **out-of-focus frames rejected**; Brush for the pipeline proof.
4. All paths below are relative to the repo root unless they start with `ai/`.
5. **Order of work (convo v1.7):** A and B in the sandbox, in parallel with C1a–C1d (Swift app, **separate PR**), then C2 recorder, D first office capture, E Brush proof, then F and G. Jimmy has a **Windows PC, no Mac**: the app is compiled by GitHub Actions and sideloaded.

## Rules for every task

- **No server, no uploads, no network calls** from the page or the app. No analytics. No CDN links: vendor any library into `web/vendor/` with its licence file.
- **Plain HTML, CSS and JavaScript** on the web side. No build step, no npm packages in `web/`. Node and Playwright are only for tests (`tests/`). The page must work when opened from `file://`.
- **Style:** ARCHIVE / DRAFT (see `web/style.css`): warm paper, square corners, 1 px rules, no emoji, no gradients. Errors go in the `#errors` panel at the bottom of the page, never in pop-ups.
- **No real captures in git.** Only synthetic data made by `tools/`. Add any new sample output folder to `.gitignore` if it lands inside the repo. Real sessions live outside the repo (for example `~/MakeScan/sessions/`).
- **Swift can't be compiled in the sandbox.** It is compiled by the GitHub Actions iOS build (C1b). A green build means it compiles; device behaviour is unverified until Jimmy runs it after a sideload install. Give Jimmy a checklist to run.
- **Don't claim accuracy.** No text may say measurements are accurate to ±1 inch until a tape-measure test has been done and recorded.
- **Python tools** use the standard library plus `numpy` and `Pillow`, and call `ffmpeg` / `ffprobe` through `subprocess`. The marker tools (`tools/markers/`) also need `opencv-contrib-python`. On Windows run Python as `python`, not `python3`.
- **After each task:** run its check, update `ai/brief.md` (move items between Verified and Unverified), add a dated line to `lessons.md` if you learned something, tick the task here, and commit with a message that says what was checked.
- Never edit an old convo file; start a new version.
- If a step is unclear or a check fails twice for a reason you can't fix, stop and write the problem as a question in a new convo version instead of guessing.

## Status

- [x] **A0.** Review, spec, convo v1.5, this list, housekeeping (2026-12-10).
- [x] **A0b.** v1.5 answers recorded in convo v1.6; spec and this list updated (2026-12-10).
- [x] **A0c.** Windows-only build setup recorded in convo v1.7; Part C rewritten for cloud build and sideload (2026-12-10).
- [x] **Built after the original plan (2026-12-10 to 12-11), tested on synthetic data only:** photo burst mode (spec 1.7, app 0.4.0 to 0.5.0), the page chrome (settings, notes, instructions), printed marker cards with walk alignment, splat cleanup (`tools/splat_cull.py`), research notes (`research/`), the processing overview (`processing/`).
- [x] **Graduation (2026-12-11):** own repo; CI workflow moved in; `.gitignore` for `documents/`; renamed to Shimmy Splat Scan; Point cleanup dropdown on the intake page; graphical scale sheet and its use in the walk scale (convo v1.9, v1.10).
- [ ] **Still open:** Part J below, and the Jimmy items in `ai/tracker.md`.

---

## Part A — test data and checker (sandbox, no phone needed)

### [x] A1. Synthetic session generator — `tools/make_test_session.py`

Done 2026-12-10. Check run: ffprobe gives h264, 960, 720, 120 frames, no B-frames; `poses.jsonl` has 120 lines; frame 37 decodes to barcode `0000000000100101` = 37.

**Goal:** make a fake phone session (spec section 1) with known answers, so the web loader can be tested without an iPhone.

**Steps:**
1. Create `tools/make_test_session.py`. Import `camera_pose`, `intrinsics` and `render` from `tools/make_test_dataset.py` (add `sys.path.insert(0, os.path.dirname(__file__))`). Don't copy them.
2. Command line: `python3 tools/make_test_session.py <out_dir> [--frames 120] [--w 960] [--h 720]`. Defaults: 120 frames, 960 × 720 (smaller than the phone's 1920 × 1440 so the test runs fast; session.json declares the real size used).
3. For frame `i` in `0..frames-1`: pose `M = camera_pose(i, frames)`. Intrinsics `fx, fy, cx, cy = intrinsics(w, h)`. Render colour with `render(M, w, h, fx, fy, cx, cy, w, h, True)`.
4. **Stamp the frame number** into the image so the browser test can prove it decoded the right frame: in the top-left corner draw 16 cells, each 24 × 24 px, in one row starting at x = 0, y = 0. Cell `k` (k = 0 is leftmost) is white (255,255,255) if bit `15 − k` of `i` is 1, else black (0,0,0). Draw a 4 px mid-grey (128) border around the strip so cells don't touch the room colours.
5. Save each frame as PNG into a temporary folder (`tempfile.mkdtemp()`), named `%04d.png`.
6. Encode with ffmpeg exactly:
   `ffmpeg -y -loglevel error -framerate 30 -i <tmp>/%04d.png -c:v libx264 -profile:v high -bf 0 -g 30 -pix_fmt yuv420p -crf 16 <out>/session-20261210-120000/capture.mp4`
   (`-bf 0` = no B-frames, required by spec 1.2.)
7. Write `poses.jsonl`, one line per frame, keys exactly as spec 1.3: `i`, `pts = i / 30`, `t = 1000.0 + i / 30`, `T` = `M` flattened row-major (16 numbers), `K = [fx, fy, cx, cy]`, `track`, `reason`.
8. **Inject tracking problems** so frame selection can be tested: frames 40–44 → `"track":"limited","reason":"excessiveMotion"`. Frame 70 → `"track":"limited","reason":"relocalizing"`. All others `"normal"`, `null`.
8a. Write `points.jsonl` (spec 1.5): for every frame with `i % 10 == 0`, sample 200 pixels on a fixed grid, ray-cast them with the same maths as `render` to get world points on the room walls, and give each a stable id from its wall position (for example `str(round(x*100))+'_'+str(round(y*100))+'_'+str(round(z*100))`), so the same wall spot seen from two frames shares an id.
8b. **Blurry frames for the focus rule:** apply a Gaussian blur (Pillow `ImageFilter.GaussianBlur(6)`) to frames 90–93 before encoding. Don't blur the barcode strip (paste it back after blurring).
9. Write `planes.json` with 6 planes for the box room (x −2..2, y 0..2.5, z −2..2): floor (y = 0, classification `floor`), ceiling (y = 2.5, `ceiling`), four walls (`wall`). For each: `T` (plane-to-world: plane local x–z axes lie in the plane, local +Y is the plane normal pointing into the room), `center: [0,0,0]`, `extent`, `boundary` (4 corners in local x–z).
10. Write `session.json` per spec 1.1 with `width`/`height` = the generated size, `fps_written: 30`, `arkit_fps: 30`, `frame_stride: 1`, `frames_written: frames`, `frames_dropped: 0`, `ended_reason: "user"`, device model `"synthetic"`.
11. Also write `<out>/session-20261210-120000.zip`: the folder zipped with Python `zipfile`, folder as the top entry, `ZIP_STORED` for `capture.mp4`, `ZIP_DEFLATED` for the rest.
12. Print a summary: frames, video size in MB, output paths.

**Check:**
```
python3 tools/make_test_session.py /tmp/ms-session
ffprobe -v error -select_streams v -count_frames -show_entries stream=codec_name,width,height,nb_read_frames,has_b_frames -of json /tmp/ms-session/session-20261210-120000/capture.mp4
```
Expect `h264`, `960`, `720`, `nb_read_frames` = `120`, `has_b_frames` = `0`. `wc -l poses.jsonl` = 120. Open one PNG-equivalent frame (`ffmpeg -i capture.mp4 -vf "select=eq(n\,37)" -vframes 1 /tmp/f37.png`) and confirm the barcode reads 37 (0000000000100101).

**Don't:** commit the generated files. Don't use JPEG for the intermediate frames (double compression blurs the barcode).

### [x] A2. Session checker — `tools/check_session.py`

Done 2026-12-10. Check run on the A1 zip: no FAIL, no WARN (tracking 95.0% normal). Broken copy (line 50 of poses.jsonl deleted): FAIL "index gap at line 50 (i=50, expected 49)" and FAIL "video has 120 frames, poses.jsonl has 119 lines"; exit code 1.

**Goal:** one command Jimmy runs on a real phone session to find problems before anything else is built.

**Steps:**
1. Command line: `python3 tools/check_session.py <session folder or .zip>`. If a zip, extract to a temp folder first (Python `zipfile`; refuse names containing `..` or starting with `/`).
2. Find `session.json` (top level or one folder down). Print `PASS`, `WARN` or `FAIL` lines. Exit code 1 if any FAIL.
3. Checks, in this order:
   1. `session.json` parses, `format == "makescan-session-v1"`, has `video.width`, `video.height`, `video.fps_written`. FAIL otherwise.
   2. `ended_reason` is `null` → WARN "recording did not stop cleanly". Not `"user"` → WARN with the reason.
   3. `poses.jsonl`: every line parses; `i` runs 0, 1, 2, … with no gaps (FAIL); `pts` strictly increases (FAIL).
   4. Gaps: count pairs where `pts[n+1] − pts[n] > 1.5 / fps_written`. Report as "N dropped-frame gaps" (WARN if > 0).
   5. ffprobe the video (same command as A1). FAIL if codec is not h264, size differs from session.json, `has_b_frames` ≠ 0, or `nb_read_frames` ≠ number of pose lines.
   6. For each `T`: last row is `0 0 0 1` (±1e-6); rotation part `R` has `|RᵀR − I| < 1e-3` (max abs element) and `det(R)` within 1e-3 of 1. FAIL on the first bad frame, giving its `i`.
   7. For each `K`: `0.5·w < fx < 2·w`, `|cx − w/2| < 0.1·w`, `|cy − h/2| < 0.1·h`. FAIL otherwise. Report the min and max `fx` (autofocus drift) as info.
   8. Jumps: camera position step between consecutive frames > 0.20 m → WARN with frame numbers (likely relocalization).
   9. Tracking: percentage of `normal` frames and counts of each `reason`. WARN if normal < 90%.
   10. Summary lines: duration (s), path length (m), bounding box of positions (m and ft), frame count, video MB.
   11. If `planes.json` exists: count planes by classification. If none are `wall`, WARN "no walls detected". If it is missing, WARN.
   12. If `points.jsonl` exists: lines parse, every `i` is a multiple of 10 and is a real frame, `len(xyz) == 3 × len(ids)`; report the number of unique ids. If it is missing, WARN.
4. Use numpy for the matrix maths.

**Check:** run on the A1 output → all PASS and no WARN (6 of 120 frames are limited, so tracking is 95% normal, above the 90% line), then the summary. Then make a broken copy (delete line 50 of poses.jsonl) → FAIL on index gap and frame count. Write both runs into the commit message.

---

## Part B — laptop session loader (web page)

The page keeps its current makescan-v1 dataset mode. A session zip or folder adds a new mode. Split the code into small files; load them with plain `<script>` tags in this order: `zip.js`, `mp4.js`, `select.js`, `frames.js`, `dataset.js`, `app.js`. Each file attaches its functions to `window.MakeScan` (for example `MakeScan.zip = { openZip, ... }`). Keep `window.__makeScan` working for the old test.

### [x] B1. Lazy zip reader and folder input — `web/zip.js`

Done 2026-12-10. `node tests/dataset-zip.test.cjs` reads the session zip through `web/zip.js`: session.json found, poses 120 lines, capture.mp4 (stored) byte-identical, missing file throws. Deflated entries read correctly. Old dataset e2e (`node tests/run-e2e.cjs`) still passes all 10 checks.

**Goal:** open a 300 MB+ zip without loading it all into memory, and open a plain folder too.

**Steps:**
1. Move the zip code out of `app.js` into `web/zip.js`.
2. `openZip(file)`: read only the last `min(file.size, 65557)` bytes with `file.slice()`, find the end-of-central-directory signature `0x06054b50`, read the central directory with one more `slice`, and build a `Map(name → {method, compSize, localOffset})`. Do **not** read file data yet. If the EOCD says 0xFFFF entries or 0xFFFFFFFF offsets, throw "This zip uses Zip64, which isn't supported. Copy the session folder instead."
3. `entryBlob(file, entry)`: read the 30-byte local header with `slice`, take name and extra lengths from it (they can differ from the central directory), and return `file.slice(dataStart, dataStart + compSize)`. For method 0 that slice **is** the file. For method 8 return a new Blob from `slice.stream().pipeThrough(new DecompressionStream('deflate-raw'))` (via `new Response(stream).blob()`).
4. `openFolder(fileList)`: from an `<input type="file" webkitdirectory>` list, build the same kind of map using each `file.webkitRelativePath`.
5. Common interface returned by both: `{ names: string[], blob(name): Promise<Blob> }`.
6. In `index.html` add a second input "Or choose a session folder" with `webkitdirectory`. Keep the existing zip input. Also accept drag and drop of one zip onto the drop area.

**Check:** the existing `node tests/run-e2e.cjs <dataset zip> <out>` still passes all 10 checks (run `python3 tools/make_test_dataset.py /tmp/ms-ds 12` first).

### [x] B2. MP4 reader — `web/mp4.js`

Done 2026-12-10. `node tests/mp4.test.cjs <capture.mp4>`: 120 samples, offset, size and key flag match `ffprobe -show_packets` on every sample; codec avc1.64001F; no ctts.

**Goal:** list every video frame in `capture.mp4` with its byte position, size and key-frame flag, reading the file by slices.

**Steps:**
1. `async readMp4(blob)` returns `{ codec, width, height, timescale, description, samples: [{offset, size, isKey}] }`.
2. Box header: 4-byte big-endian size + 4-byte type. Size 1 → the next 8 bytes are a 64-bit size. Size 0 → box runs to the end of the file. Walk the top level by reading 16-byte slices at each offset. AVAssetWriter usually puts `moov` **after** `mdat`, so walk until `moov` is found, then read the whole `moov` box with one slice.
3. Inside `moov`, find the `trak` whose `mdia/hdlr` handler type is `vide`. From `mdia/mdhd` read the timescale (version 0: 32-bit fields; version 1: 64-bit times). From `mdia/minf/stbl` read:
   - `stsd`: after its 8-byte header come 4 bytes version/flags and a 4-byte entry count, then the first entry, which must be `avc1` (or `avc3`). Inside that entry's body (after its own 8-byte header): width = uint16 at body offset 24, height = uint16 at body offset 26, and child boxes start at body offset 78. Find the child box `avcC` and keep its body bytes (without its 8-byte header) as `description`. Codec string = `'avc1.' + hex2(avcC[1]) + hex2(avcC[2]) + hex2(avcC[3])`, where `hex2` gives two upper-case hex digits.
   - `stsz` (sample sizes; if the fixed sample size field is non-zero, all samples have that size), `stco` or `co64` (chunk offsets), `stsc` (samples per chunk, run-length: first_chunk, samples_per_chunk, desc_index), `stss` (key-frame sample numbers, 1-based; if the box is absent every sample is a key frame).
   - If a `ctts` box exists, put a warning in the result (`hasReordering: true`); the spec forbids B-frames.
4. Expand `stsc` + `stco` + `stsz` into one offset per sample: for each chunk, offset starts at the chunk offset and grows by each sample's size.
5. Throw clear errors: "No video track", "Not H.264 (found hvc1)" etc.

**Check (Node, no browser needed):** write `tests/mp4.test.cjs` that loads `web/mp4.js` with `vm.runInNewContext` (give it a `window` object and a tiny Blob shim built on `fs.readFileSync`, or use Node 18+'s global `Blob`), runs it on the A1 `capture.mp4`, and compares with
`ffprobe -v error -select_streams v -show_packets -show_entries packet=pos,size,flags -of json capture.mp4`.
Every sample's `offset == pos`, `size == size`, and `isKey == flags contains "K"`. 120 samples. Print PASS/FAIL.

### [x] B3. Frame decoding by index — `web/frames.js`

Done 2026-12-10, checked in B7: frames 0, 1, 37, 59, 119 decode and read back as the same numbers. Sharpness uses the test-only exclusion (item 1a).

**Goal:** get exact frames by index from the MP4 using WebCodecs, as small grey images (for sharpness) or full JPEGs (for the dataset).

**Steps:**
1. `async decodeFrames(mp4Blob, mp4Info, wantedIndices, onFrame)`: sort `wantedIndices`. Start at the last key frame at or before the first wanted index. Feed samples in order to one `VideoDecoder` until the last wanted index has been output.
2. Configure: `{ codec: info.codec, codedWidth: info.width, codedHeight: info.height, description: info.description }`. Call `VideoDecoder.isConfigSupported` first and show a clear error if false ("This browser can't decode H.264. Use Chrome or Edge.").
3. For each sample `n`: read its bytes with `mp4Blob.slice(offset, offset + size).arrayBuffer()`, make `new EncodedVideoChunk({ type: isKey ? 'key' : 'delta', timestamp: n, data })`. **Use the frame index as the timestamp**, so the output `VideoFrame.timestamp` tells you which frame it is.
4. In the decoder's `output` callback: if `frame.timestamp` is wanted, `await onFrame(frame.timestamp, frame)`; **always** call `frame.close()` afterwards. Unclosed frames stall the decoder.
5. Backpressure: before each `decode`, if `decoder.decodeQueueSize > 8`, wait for the decoder's `dequeue` event. At the end call `await decoder.flush()`.
6. Helpers:
   - `frameToGrey(frame, 480, 360)` → `Float32Array` of luma using an `OffscreenCanvas` (`drawImage(frame, 0, 0, 480, 360)`, then `0.299R + 0.587G + 0.114B`).
   - `laplacianVariance(grey, 480, 360)` → variance of the 4-neighbour Laplacian over interior pixels.
   - `frameToJpeg(frame, outW, outH, quality = 0.92)` → `Blob` via `OffscreenCanvas.convertToBlob({ type: 'image/jpeg', quality })`.
   - `readStamp(frame)` (test helper) → reads the A1 barcode: draw at full size, sample the centre pixel of each 24 × 24 cell, bit = luma > 128.

**Check:** in the B7 browser test, decode indices `[0, 1, 37, 59, 119]` from the A1 session and confirm `readStamp` returns the same numbers. This proves frame-exact decoding.

### [x] B4. Frame selection — `web/select.js`

Done 2026-12-10. `node tests/select.test.cjs <A1 poses.jsonl>`: all 11 checks pass, including the A1 session (no keyframe in 40–44, 70–85, 90–93; 29 keyframes).

**Goal:** implement spec section 2 as pure functions (no DOM), so it can be unit tested in Node.

**Steps:**
1. `usableFrames(poses)` → indices after rules 1 and 2 (drop non-normal; drop 15 frames after any `relocalizing`).
1a. **Test-rig caveat (found 2026-12-10 in A1):** the frame-number barcode sits in the top-left corner and is high-contrast, so it dominates the Laplacian variance. Measured on the A1 session at 480 × 360: sharp frame 50 scores 56.7, blurred frame 91 scores 55.2 (no separation). Without the barcode strip (40 × 400 px at full size) the same frames score 11.3 and 1.2. Real phone frames have no barcode, so the rule itself is fine. `laplacianVariance` should take an optional `mask` / `exclude` rectangle, and the B7 test must pass the barcode strip as excluded. Don't change the spec for this.
1b. `focusCutoff(sharpnessSamples)` → `0.5 × median` (spec rule 2a). `inFocus(i, sharpnessByIndex, cutoff)` → true if the frame's sharpness ≥ cutoff. Frames that fail are never chosen, even as the best of a window. If every frame in a window fails, that candidate gives no keyframe.
2. `candidates(poses, usable, { moveM = 0.10, turnDeg = 10 })` → indices meeting rule 3. Translation = distance between positions (`T[3], T[7], T[11]`). Rotation angle per the formula in the spec.
3. `windowFor(i, usable, radius = 3)` → usable indices from `i−3` to `i+3`.
4. `pickKeyframes(poses, sharpnessByIndex, opts)` → final keyframes: for each candidate, the window member with the highest sharpness (ties → the candidate itself); remove duplicates; keep order.
5. `selectWithCap(poses, opts, maxFrames = 300)` → if more than `maxFrames` candidates, multiply both thresholds by 1.25 and retry (at most 20 times).
6. Two-pass use (done in B6): pass 1 decodes every 5th usable frame plus every window frame to grey and scores sharpness, then sets the focus cut-off; pass 2 decodes the chosen frames to JPEG.

**Check:** `tests/select.test.cjs` with hand-made poses:
- 10 frames standing still → 1 keyframe (the first).
- A straight walk of 1 m over 100 frames → about 10 candidates (each 0.10 m).
- A turn in place of 90° over 90 frames → about 9 candidates.
- Frames with `track: "limited"` are never chosen. The 15 frames after a `relocalizing` frame are never chosen.
- With sharpness `{ i: value }` where `i+2` is sharpest, the pick is `i+2`.
- A frame with sharpness below half the median is never picked; a window where all frames are blurry yields nothing.
- On the A1 session: no keyframe in 90–93 (the blurred frames).
- On the A1 session's poses: no keyframe in 40–44 or 70–85.

### [x] B5. Dataset writer — `web/dataset.js`

Done 2026-12-10. `node tests/dataset-zip.test.cjs`: Python zipfile testzip() = None; stored entries; our reader reads it back. B7 also checks JPEG count = keyframes, transforms.json format, sparse.ply present.

**Goal:** write the makescan-v1 dataset (spec section 3) as a downloadable zip.

**Steps:**
1. `makeZip(entries)` where `entries = [{ name, blob }]` → `Blob`. Use **store** (method 0), no compression (JPEGs are already compressed). Write local file header, data, then central directory, then EOCD. Compute CRC-32 for each entry (standard table, polynomial `0xEDB88320`), streaming the blob in 1 MB slices. Set the UTF-8 flag (bit 11). Throw if the total size would pass 4 GB.
2. Build the zip from Blob **parts** (an array of header Uint8Arrays and the entry Blobs), so the JPEG data is never copied into one big buffer.
3. `buildTransforms(session, poses, keyframes, scale)` → the transforms.json object of spec section 3. `transform_matrix` = rows of `T`. Intrinsics from that frame's `K`, scaled per the spec formula when `scale ≠ 1`. `timestamp = pts`, `source_frame = i`, `file_path = images/NNNN.jpg` (4 digits, numbered by keyframe order).
4. `buildSparsePly(pointsLines)`: merge points by id (average the positions; drop ids seen in only one line), write a binary little-endian PLY with `x y z` floats and `red green blue` uchar set to mid-grey (128). Add it as `dataset/sparse.ply` and set `ply_file_path`. Skip both if the session has no `points.jsonl`.
5. Name the download `make-scan-dataset-<session folder name>.zip`, with everything inside a top folder `dataset/`.

**Check:** in B7, unzip the downloaded dataset with Python `zipfile`, confirm `testzip()` returns `None` (CRCs good), count JPEGs = keyframe count, check `sparse.ply` exists and its vertex count is > 0, and load the zip back into the page's **dataset mode**: it must show the same keyframe count with no errors.

### [x] B6. Page wiring for session mode — `web/index.html`, `web/app.js`, `web/style.css`

Done 2026-12-10. Session panel, plan view, settings, Choose keyframes, Make dataset. Screenshot: `session-page-1280x900.png` from B7 (in the scratchpad, not committed).

**Steps:**
1. On load of a zip or folder: if it contains `session.json` → session mode; else if `transforms.json` → existing dataset mode; else show an error at the bottom.
2. Session mode panel "Session" shows: device model, start time, duration, frames, video size, tracking (percent normal, counts by reason), dropped frames, and a warning line if `ended_reason` is `null` or not `user`.
3. Plan view: reuse `drawPlan`, but draw the full path as a thin grey line from all poses, and arrows only for keyframes. Grey out (lighter dots) frames that are not usable. Keep the "How to read this" note and update it.
4. Settings (inputs with labels): Move (m) default 0.10, Turn (°) default 10, Max keyframes default 300, Training size: Full / Half (scale 1 or 0.5).
5. Button "Choose keyframes": runs pass 1 (sharpness), shows count, draws arrows, fills the preview slider with the chosen frames (decode each preview on demand with `decodeFrames` for one index, or keep the pass-2 JPEGs).
6. Button "Make dataset (.zip)": runs pass 2 and B5, with progress text "Frame 12 of 214…", then downloads.
7. Yield to the event loop between frames (`await tick()`) so the page stays responsive. Disable buttons while running.
8. Hide the old "Export point cloud" button in session mode (it needs depth maps).

**Check:** covered by B7. Also take a screenshot at 1280 × 900 for Jimmy and send it.

### [x] B7. Browser test for session mode — `tests/run-session-e2e.cjs`

Done 2026-12-10. `node tests/run-session-e2e.cjs <session.zip> <out>` prints `RESULT: all checks passed` (17 checks, headless Chromium on file://).

**Steps:**
1. Usage: `node tests/run-session-e2e.cjs <session zip> <out_dir>`. Open `web/index.html` via `file://` (WebCodecs works on `file://` in this sandbox's Chromium, checked 2026-12-10).
2. Load the A1 session zip into the zip input. Check the session panel shows 120 frames, 960 × 720, tracking about 95% normal.
3. Call `MakeScan.frames.decodeFrames` through `page.evaluate` for `[0, 1, 37, 59, 119]` and check `readStamp` matches. **This is the most important check.**
4. Click "Choose keyframes"; check that no keyframe is in 40–44, 70–85 or 90–93 (blurred) and the count is between 10 and 120.
5. Click "Make dataset (.zip)"; capture the download (`page.waitForEvent('download')`), save it to `<out_dir>`, then check it with Python as in B5.
6. Check no `pageerror` events. Load a random non-zip file and check an error appears in `#errors`.
7. Also load the folder (use `setInputFiles` with the folder path on the `webkitdirectory` input) and check it gives the same frame count.

**Check:** prints `RESULT: all checks passed`. Paste the output into the commit message.

---

## Part C — iPhone app (Claude writes, CI compiles, Jimmy sideloads)

Keep app changes in their own commits (and their own pull request when the work is large), not mixed with web work. The workflow `.github/workflows/ios-build.yml` is in this repo.

**Build setup (convo v1.7):** Jimmy has a Windows PC and no Mac. A GitHub Actions macOS runner compiles the app; Jimmy installs the unsigned `.ipa` from Windows with Sideloadly and a free Apple ID. A green build means the code **compiles**; how it behaves on the phone is unverified until Jimmy runs it.

**How Claude works with the build:** push to the branch, then read the result with `gh api repos/ShimmyCane/Shimmy-Splat-Scan/actions/runs?branch=<branch>` and `gh api repos/ShimmyCane/Shimmy-Splat-Scan/actions/runs/<id>/jobs`, and the failing job's log with `gh api repos/ShimmyCane/Shimmy-Splat-Scan/actions/jobs/<job_id>/logs`. Search the log for `error:`. Fix and push again. Each macOS run costs Actions minutes on this private repo, so fix every error found in a log in one push, not one error per push.

### [x] C1a.  (CI green 2026-12-10, run 48658054398: `xcodegen generate` passed) XcodeGen spec — `ios/project.yml`

No `.xcodeproj` in git; CI generates it.

1. `ios/project.yml` (use the values in spec section 4):
   - `name: MakeScan`. `options: { deploymentTarget: { iOS: "17.0" }, bundleIdPrefix: com.shimmy }`.
   - One target `MakeScan`: `type: application`, `platform: iOS`, `sources: [MakeScan]` (the folder `ios/MakeScan/`).
   - Settings: `PRODUCT_BUNDLE_IDENTIFIER: com.shimmy.makescan` (Sideloadly may rewrite it; that's fine), `TARGETED_DEVICE_FAMILY: "1"` (iPhone only), `SWIFT_VERSION: "5.0"`, `GENERATE_INFOPLIST_FILE: NO`, `MARKETING_VERSION: "0.1.0"`, `CURRENT_PROJECT_VERSION: "1"`.
   - `info:` with `path: Generated/Info.plist` and `properties:`
     - `NSCameraUsageDescription: "Shimmy Splat Scan uses the camera to record the room."`
     - `UIFileSharingEnabled: true`, `LSSupportsOpeningDocumentsInPlace: true`
     - `UIRequiredDeviceCapabilities: [arkit]`
     - `UILaunchScreen: {}`
     - `UISupportedInterfaceOrientations: [UIInterfaceOrientationPortrait]`
     - `CFBundleDisplayName: "Shimmy Splat Scan"`
   - An explicit scheme, so `xcodebuild -scheme MakeScan` always finds it: `schemes: { MakeScan: { build: { targets: { MakeScan: all } } } }`.
2. `ios/.gitignore`: `*.xcodeproj/`, `build/`, `DerivedData/`, `xcuserdata/`, `Generated/`, `*.ipa`.

**Check:** passes once C1b's workflow runs `xcodegen generate` without errors.

### [x] C1b.  (CI green 2026-12-10 in ShimmyAI, run 48658054398, about 2 minutes, artifact MakeScan-unsigned 137 KB. The workflow was copied into this repo on 2026-12-11; its first run here is item J1) Build workflow — `.github/workflows/ios-build.yml` (repo root)

Moved into this repo when the project graduated (2026-12-11); the paths below are from the repo root.

1. `name: iOS build`.
2. Triggers: `push` with `paths: ["ios/**", ".github/workflows/ios-build.yml"]`, plus `workflow_dispatch`. No schedule.
3. One job, `runs-on: macos-latest`, `timeout-minutes: 30`, `defaults: run: working-directory: ios`.
4. Steps:
   1. `actions/checkout@v4`
   2. `brew install xcodegen`
   3. `xcodegen generate`
   4. `xcodebuild -version` (records the Xcode version in the log)
   5. `xcodebuild -project MakeScan.xcodeproj -scheme MakeScan -sdk iphoneos -configuration Release -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build`
   6. `mkdir -p Payload && cp -R build/Build/Products/Release-iphoneos/MakeScan.app Payload/ && zip -qr MakeScan-unsigned.ipa Payload`
   7. `actions/upload-artifact@v4` with `name: MakeScan-unsigned`, `path: "ios/MakeScan-unsigned.ipa"` (upload-artifact ignores `working-directory`, so give the full path), `retention-days: 14`.
5. **No secrets, no certificates, no Apple ID** anywhere in the repo or the workflow.

**Check:** the workflow runs on the branch and either passes or shows Swift compile errors. Result 2026-12-10: passed first time, run 48658054398, one warning (interface orientations, harmless). Claude reads the logs (see above) and fixes the code until it passes. Record the run URL and build time in the brief.

### [ ] C1c.  (written 2026-12-10; the device steps are Jimmy's) Sideload guide — `ios/SIDELOAD.md` (for Jimmy)

Numbered steps, plain words:
1. On Windows install **iTunes** and **iCloud** from apple.com (the downloads on Apple's site, not the Microsoft Store versions), then **Sideloadly** from its own site. Check Sideloadly's page for its current requirements.
2. On GitHub: the repo → Actions → "iOS build" → the newest run with a green tick → Artifacts → `MakeScan-unsigned` → download, then unzip it to get `MakeScan-unsigned.ipa`.
3. Plug in the iPhone with a cable, tap Trust on the phone, and turn on Settings → Privacy & Security → Developer Mode (the phone restarts).
4. In Sideloadly: choose the `.ipa`, enter the Apple ID **only into Sideloadly** (never into the chat or the repo; a spare Apple ID is fine), press Start.
5. If the phone says "Untrusted Developer": Settings → General → VPN & Device Management → the Apple ID → Trust.
6. Every 7 days the app stops opening: repeat steps 2–4 with the newest green build.
7. **Copying sessions to the PC:** open iTunes (or the Apple Devices app) → the iPhone → File Sharing → Shimmy Splat Scan → drag the session zip to a folder **outside the repo** (for example `Documents\MakeScan\sessions`).
8. If something fails, copy the exact error text into the chat.

### [ ] C1d.  (superseded by C2 on 2026-12-10, so the hello app was not built separately) "Hello ARKit" app first — `ios/MakeScan/*.swift`

**Goal:** prove the whole chain (CI build → artifact → Sideloadly → camera permission → ARKit runs on the XR or SE) before the bigger C2 code.

1. `MakeScanApp.swift`: `@main` app with `WindowGroup { HelloView() }`.
2. `HelloView.swift`: full-screen `ARViewContainer` (as in C2 item 3, but with its own `ARSession`) and a text label at the top on a paper-coloured strip showing the tracking state with the C2 wording ("Tracking OK", "Move the phone slowly to start", …), plus the app version from the bundle.
3. `HelloSession.swift`: `ObservableObject` + `ARSessionDelegate` that runs `ARWorldTrackingConfiguration` with `planeDetection = [.horizontal, .vertical]` and publishes the tracking text (throttled to 10 Hz on the main queue) and the number of plane anchors.
4. When C2 starts, C2's files replace these; delete the hello files then.

**Check:** the C1b build is green, then Jimmy installs it with C1c, allows the camera, moves the phone, and sees "Tracking OK" and a plane count above 0 after pointing at the floor. Jimmy sends a phone screenshot.

### [x] C2.  (part 1 done: the CI build of the C2 commit is green, run 48658054398. Part 2 is Jimmy's phone checks.) Recorder (milestone 1a) — `ios/MakeScan/*.swift`

**Goal:** record `capture.mp4`, `poses.jsonl`, `session.json` and `planes.json` exactly per the spec, list sessions, and share them as a zip. No live feedback yet beyond tracking text.

**Files and what each holds:**

1. `MakeScanApp.swift`: `@main struct MakeScanApp: App` with `WindowGroup { ContentView() }`.
2. `ContentView.swift`: `NavigationStack` showing `CaptureScreen`, with a toolbar button "Sessions" that pushes `SessionListView`.
3. `ARViewContainer.swift`: `UIViewRepresentable` that makes `ARView(frame: .zero, cameraMode: .ar, automaticallyConfigureSession: false)`, sets `arView.session = controller.session`, and turns off RealityKit extras (`arView.renderOptions` insert `.disableMotionBlur`, `.disableDepthOfField`, `.disablePersonOcclusion`, `.disableGroundingShadows`).
4. `CaptureController.swift`: `final class CaptureController: NSObject, ObservableObject, ARSessionDelegate`.
   - `let session = ARSession()`; `session.delegate = self`; `session.delegateQueue = DispatchQueue(label: "ar")` (keeps frame handling off the main thread).
   - `@Published var trackingText = ""`, `isRecording = false`, `framesWritten = 0`, `elapsed = 0.0`.
   - `func startSession()`: `ARWorldTrackingConfiguration()`, `worldAlignment = .gravity`, `planeDetection = [.horizontal, .vertical]`, `isAutoFocusEnabled = true` (v1.6 answer 5). **Video format:** from `ARWorldTrackingConfiguration.supportedVideoFormats` pick `imageResolution == CGSize(width: 1920, height: 1440)` with `framesPerSecond == 30` if present, else the 1920 × 1440 one at 60 (then `frameStride = 2`), else the first format (record what was used). `session.run(config)`.
   - `func session(_ session: ARSession, didUpdate frame: ARFrame)`: read **immediately** into local values: `frame.capturedImage` (CVPixelBuffer), `frame.timestamp`, `frame.camera.transform`, `frame.camera.intrinsics`, `frame.camera.trackingState`. Never store the `ARFrame` itself in a property (ARKit then stops delivering frames). If recording, call `recorder.append(...)` with those values. Update `trackingText` on the main queue at most 10 times a second.
   - Tracking text: `.normal` → "Tracking OK"; `.limited(.initializing)` → "Move the phone slowly to start"; `.limited(.excessiveMotion)` → "Slow down"; `.limited(.insufficientFeatures)` → "Point at a textured area"; `.limited(.relocalizing)` → "Go back to where you were"; `.notAvailable` → "Tracking lost".
   - `sessionWasInterrupted` → `stopRecording(reason: "interrupted")`.
   - Thermal: observe `ProcessInfo.thermalStateDidChangeNotification`; keep the highest state seen; at `.serious` set `trackingText` to "Phone is hot. Finish soon."; at `.critical` `stopRecording(reason: "thermal")`.
   - Before starting a recording, check free space (`URL.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])`) ≥ 2 GB, else show an alert "Less than 2 GB free".
   - `UIApplication.shared.isIdleTimerDisabled = true` while recording, false after.
   - Stop recording when the app goes to the background (`scenePhase` in `CaptureScreen`).
5. `SessionRecorder.swift`: `final class SessionRecorder`.
   - `init(folder: URL, width: Int, height: Int, arkitFps: Int, stride: Int)`: create the folder, write the first `session.json` (spec 1.1, with `stopped_at` and `ended_reason` null), open `poses.jsonl` with `FileHandle`.
   - AVAssetWriter: `AVAssetWriter(outputURL: folder/capture.mp4, fileType: .mp4)`. Input settings: `AVVideoCodecKey: AVVideoCodecType.h264`, `AVVideoWidthKey: 1920`, `AVVideoHeightKey: 1440`, `AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 20_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoAllowFrameReorderingKey: false, AVVideoMaxKeyFrameIntervalKey: 30]`. `input.expectsMediaDataInRealTime = true`. No `transform`. `AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)` (ARKit's buffers can be appended as they are). `writer.startWriting()`; `writer.startSession(atSourceTime: .zero)`.
   - All writer work runs on one serial queue `DispatchQueue(label: "recorder")`.
   - `append(buffer, t, transform, intrinsics, tracking)`: count every call; skip unless `count % stride == 0`. On the queue: if `!input.isReadyForMoreMediaData` → `dropped += 1`, return. `pts = t − t0` (t0 = first written frame's `t`). `let ok = adaptor.append(buffer, withPresentationTime: CMTime(seconds: pts, preferredTimescale: 90000))`. **Only if `ok`**: write the pose line (spec 1.3, using `rowMajor` from spec 1.6), then `i += 1`. If not ok: `dropped += 1`.
   - Pose line encoding: a `Codable` struct `PoseLine { i, pts, t, T, K, track, reason }` and one `JSONEncoder` reused; append `"\n"`. Buffer lines in memory and write to the FileHandle every 30 lines and at stop.
   - `stop(reason:, planes:, thermalMax:, completion:)`: on the queue: flush poses, `input.markAsFinished()`, `writer.finishWriting { ... }`, then write `planes.json` (spec 1.4) and the final `session.json` (fill `stopped_at`, `ended_reason`, `frames_written`, `frames_dropped`, `duration_s`, `thermal_max`). Call `completion` on the main queue. If `writer.status == .failed`, set `ended_reason = "error"` and put `writer.error?.localizedDescription` in an extra `"error"` field.
   - Points (spec 1.5): when the written frame index `i % 10 == 0` and `frame.rawFeaturePoints` is not nil, copy `identifiers` and `points` in `didUpdate` (before the frame is released) and pass them to `append`; the recorder writes one `points.jsonl` line on its queue (ids as strings, `xyz` flattened).
   - Planes: the controller passes `session.currentFrame?.anchors.compactMap { $0 as? ARPlaneAnchor }` at stop. For each: `id` = `identifier.uuidString`, `alignment`, classification string (map the enum; `.none` → "none"), `T` = `rowMajor(anchor.transform)`, `center`, `extent = [planeExtent.width, planeExtent.height]`, `boundary` = `geometry.boundaryVertices` as `[x, z]` pairs.
6. `SessionStore.swift`: sessions live in `Documents/Sessions/session-YYYYMMDD-HHmmss/` (local time, `DateFormatter` with `en_US_POSIX`). `list()` returns folders newest first with size (sum of file sizes) and duration (from session.json). `delete(url)`. `makeZip(url) async throws -> URL`: use `NSFileCoordinator().coordinate(readingItemAt: url, options: .forUploading, error:)`; inside the block copy the temporary zip to `Documents/Exports/<folder name>.zip` (the temp file disappears after the block). Run off the main thread.
7. `SessionListView.swift`: `List` of sessions (name, duration, MB). Swipe to delete with a confirmation. Tapping a session shows a "Prepare zip" button; while zipping show `ProgressView`; then a `ShareLink(item: zipURL)`. Also show the free space at the top.
8. `CaptureScreen.swift`: `ZStack` with `ARViewContainer` filling the screen, a top bar (tracking text, frames written, elapsed time) on a paper-coloured strip, and a record button at the bottom: 72 pt circle, ink outline, red fill when recording. Start the AR session `onAppear`, pause it `onDisappear`.
9. Shared `Format.swift`: the `rowMajor` function and intrinsics helper from spec 1.6, the tracking-state-to-string mapping, ISO date formatting.

**Check, part 1 (Claude):** the C1b workflow build is green on the C2 commit. Delete the C1d hello files in the same change.

**Check, part 2 (Jimmy, on the phone after a sideload install; write this list into the brief as "C2 device checks"):**
1. The app installs with the C1c steps and opens.
2. Record 10 s while walking slowly. The session appears in Sessions with about 10 s and 30–60 MB.
3. Copy the zip to the PC (C1c step 7). Run `python tools/check_session.py <zip>` → no FAIL.
4. Record 60 s. Check again. Note the phone's heat and any dropped-frame gaps.
5. Lock the phone during a recording → session ends with `ended_reason: "interrupted"`, and the checker still passes.

### [ ] C3. Live feedback (milestone 1b) — `ios/MakeScan/Feedback/*.swift`  (CI compile green on 2026-12-10, run 48675290363, no new warnings; Jimmy's walk check still open)

**Goal:** the phone screen in `tools/app-screens.html`: feature points coloured by how many **different viewpoints** saw them, low-coverage markers, a mini path map, and warnings.

**Important design point:** ARKit delivers 30–60 frames a second, so counting raw frames would make every point "green" in a quarter of a second. Count **view ticks** instead: a new view tick happens when the camera has moved ≥ 0.05 m or turned ≥ 5° since the last tick. On each tick, every point seen in that frame gets +1.

**Files:**
1. `FeatureTracker.swift`: runs on its own serial queue. Input per frame (throttled to 15 Hz): `rawFeaturePoints?.identifiers` and `.points` copied into arrays, plus the camera transform. State: `[UInt64: PointInfo]` with `count`, `position`, `lastSeenTick`. On a view tick, increment counts for the current ids. Prune ids not seen for 300 ticks when the map passes 200,000 entries. Publish a snapshot (current visible points with counts, overall totals) to the main queue at 15 Hz.
2. `CoverageGrid.swift`: world voxels of 0.5 m. For each voxel with ≥ 8 points, coverage = median count. A voxel is **low** when its median ≤ 2.
3. `OverlayView.swift`: SwiftUI `Canvas` over the AR view. For each visible point: `frame.camera.projectPoint(p, orientation: .portrait, viewportSize: size)` (get the camera from the latest snapshot; pass the needed camera data, not the ARFrame), draw a 4 pt dot. Colours from the mockup: 1–2 views `#b5452c`, 3–5 `#c98a1b`, 6+ `#3f7d4e`. For up to 2 low voxels in view, draw a dashed `#b5452c` circle (radius 40 pt) at the projected voxel centre and a chip "Seen 1–2 times. Look from another angle."
4. `PathMapView.swift`: 118 × 118 pt box, paper background, ink 1 pt border. Draws camera positions (x, z) from the last 2,000 view ticks as a grey line, scaled to fit, and the current position as an ink triangle pointing along the camera's −Z (projected to x–z). World −Z is up on the map.
5. `TopBar`: tracking text (from C2), "Points 1,234 · well seen 62%" (well seen = share of tracked points with count ≥ 6).
6. A legend strip as in the mockup: three dots with "1–2 views", "3–5", "6+".

**Rules:** feedback must never slow recording. If the recorder starts dropping frames (dropped count rising), halve the overlay rate. All drawing on the main thread, all counting on the tracker queue.

Written 2026-12-10: `FeatureTracker.swift` (view ticks at 5 cm or 5°, prune at 200,000 points or after 300 ticks, 15 Hz snapshots), `CoverageGrid.swift` (0.5 m voxels, low when the median count is 2 or less, at least 8 points), `OverlayView.swift` (4 pt dots, dashed markers for up to two low voxels in view, touches pass through), `PathMapView.swift` (118 pt map, last 2,000 ticks, -Z up), `FeedbackPanels.swift` (count line and bottom strip with legend), `FeedbackStyle.swift`. The overlay rate halves while the recorder drops frames. Feedback runs before recording too, and resets on each recording.

**Check (Jimmy):** walk a room for 60 s while recording. Points near where you lingered turn green; a wall you only glanced at stays red with a dashed marker; the mini map matches your walk; `check_session.py` shows no more dropped-frame gaps than the C2 60 s test. Take a phone screenshot for the convo.

---

## Part D — first real capture (Jimmy)

### [ ] D1. Office capture and check

Update 2026-12-11: a first real phone session already exists outside the repo (`documents/MakeScan/datasets/Office Cup/session-20261210-223741.zip`, app 0.5.0, a burst of 25 photos over 100 s). `tools/check_session.py` fails on it (item J3), and it has not been recorded in the brief or a convo. Treat D1 as open until a full video session is captured with the printed cards and the scale sheet (step 8).

Steps for Jimmy (copy into the brief as a checklist):
1. Lights on. Clear the floor path. Avoid filming bare white walls up close.
2. Start recording standing still, wait for "Tracking OK".
3. Walk the room's edge slowly (about one step a second), phone facing into the room, at chest height. Then a second loop facing the walls, at a different height. Linger on corners. 1–2 minutes total.
4. Return to the start point and stop. (Coming back to the start lets ARKit close the loop and shows drift.)
5. Copy the zip to the PC with iTunes File Sharing (C1c step 7), and save it **outside the repo** (for example `Documents\MakeScan\sessions`).
6. Run `python tools/check_session.py <zip>`. One-time setup on Windows: install Python 3 from python.org, run `pip install numpy`, and install an ffmpeg build that includes `ffprobe`, with its `bin` folder on PATH. Paste the output into a new convo file.
7. Open `web/index.html` in Chrome or Edge, load the session, choose keyframes, make the dataset. Note the keyframe count and time taken.

8. For the first accuracy check, lay the printed scale sheet (`tools/markers/scale-sheet-letter.pdf`, printed at 100%, baseline tape-measured and written down) flat in the room, in view of the camera from several places, and put a few of the cards (`markers-letter.pdf`) on the floor. Then run `detect_cards.py` and `scale_check.py` (`tools/markers/README.md`).

Claude then: read the output, record drift (distance between the first and last positions if Jimmy returned to the start), tracking quality and timings in the brief.

---

## Part E — pipeline proof with an existing trainer

### [ ] E1. Check Brush and write the steps — `docs/brush-proof.md`

Status 2026-12-11: the guide is written. `documents/` (not in git) holds trained exports of two datasets ("Office Test" and "Living Rm Test", 2026-12-10, from the older depth dataset mode) which suggests Brush has been run. Nothing from that run is recorded in the brief. Ask Jimmy for the training time, the look of the splat and any doubled walls, then tick this.

**Goal:** find out whether our dataset trains into a good splat **before** building our own viewer or trainer.

**Steps (Claude):**
1. Read the Brush project page (`https://github.com/ArthurBrussee/brush`) through `gh api repos/ArthurBrussee/brush` and its README (`gh api repos/ArthurBrussee/brush/readme`). Record in the doc: licence (expected Apache-2.0; stop and ask if it is not a permissive licence), latest release, supported OS, the dataset formats it loads (COLMAP, nerfstudio `transforms.json`), whether it needs a starting point cloud, and whether it keeps the dataset's world scale or rescales the scene.
2. If Brush reads nerfstudio `transforms.json`: our dataset already follows it (spec section 3). Note any key it needs that we don't write and add it to the dataset writer (and the spec).
3. If it only reads COLMAP: add a "COLMAP text" option to the dataset writer that writes `sparse/0/cameras.txt`, `images.txt`, `points3D.txt` (empty if no points). Conversion: ARKit/OpenGL camera-to-world `C` → OpenCV camera-to-world `C · diag(1, −1, −1, 1)` → world-to-camera `W = inverse` → `R = W[0:3,0:3]`, `t = W[0:3,3]`, quaternion `(qw, qx, qy, qz)` from `R`. Camera model `PINHOLE w h fx fy cx cy`. Test the conversion round-trip in Python on the A1 poses (back-convert and compare to within 1e-6).
4. Write `docs/brush-proof.md` for Jimmy: download link (the release page), how to open the dataset zip or folder, which settings to start with (default settings, fewer steps for a first try), how long to wait, how to export the `.ply`, and what to look at (do walls look straight and single, or doubled? Is the room scale right?).
5. Make a test run in the sandbox only if Brush has a Linux command-line build that runs without a GPU; otherwise say it was not run.

**Steps (Jimmy):** train the D1 dataset in Brush on the laptop, export the splat `.ply`, and report: training time, how it looks (a screenshot), and any doubled walls (a sign of pose drift).

**Decision after E1:** if the splat is good, go to Part F. If walls are doubled, the problem is drift, and the next step is pose clean-up (loop closure or re-capture technique), recorded as a new convo question.

---

### [ ] E2. gsplat, second trainer — `tools/gsplat/` (set up, not run)

Status 2026-12-11: `setup.ps1`, `run.ps1` and the README are written and pinned to `gsplat==1.5.3` (PyPI) and tag `v1.5.3` (not checked from the sandbox). The COLMAP input is checked on the synthetic dataset (`tests/colmap-check.py` passes). No GPU in the sandbox, and no PowerShell, so the scripts have not been run.

**Steps (Claude), done:** pinned gsplat (licence Apache-2.0 checked in its LICENSE file); wrote the setup and run scripts; wrote the README with what is not settled.

**Steps (Jimmy):**
1. Run `tools\gsplat\setup.ps1`. Report the output, especially the tag check and the CUDA line.
2. Make a COLMAP folder from the D1 dataset with `tools\makescan_to_colmap.py`, and run `tests\colmap-check.py` on it.
3. Run `tools\gsplat\run.ps1` on the same dataset as E1. Start with `-Steps 7000`. Report the training time, the final PSNR, SSIM and LPIPS, a screenshot, and any doubled walls.
4. If a flag is rejected, run `python src\examples\simple_trainer.py default --help` and report the names it shows.

**Decision after E2:** compare with Brush (E1) on the same data. Gsplat's COLMAP reader may need a binary writer; if so, record that as a new item.

### [ ] E3. LichtFeld Studio, third trainer — `tools/lichtfeld/` (set up, not built)

Status 2026-12-11: the setup script was already in place (pinned `v0.5.4.3`). `tools/lichtfeld/run.ps1` is written. Not built, not run. Licence is GPLv3 or later: fine for training on this PC; check before sharing any binary.

**Steps (Jimmy):**
1. Build LichtFeld from `tools\lichtfeld\README.md`, and report each build problem (the README lists the known ones).
2. Run `tools\lichtfeld\run.ps1` on the same COLMAP folder as E2. Report the training time, the splat count, a screenshot, and any doubled walls.

**Decision after E3:** keep the trainer that trains best on our data, and record it in `schematic.md`.

## Part F — standalone splat viewer (after E; v1.6 answer 3)

Jimmy chose a standalone viewer as the first place results are opened. In the v1.7 order it comes after the Brush proof (E), so it can be checked on a real splat as well as the synthetic one from F2. If Jimmy asks for it earlier, it can start any time after B, because F2's synthetic splat needs no real capture.

### [x] F1. Choose and vendor a splat renderer

Done 2026-12-10, with a changed route. Compared on npm: `gsplat` 1.2.9 (MIT) loads a worker and `.wasm` by `fetch`, which fails on `file://`. `@sparkjsdev/spark` 2.4.0 (MIT) is an ES module that needs three.js, and Chromium blocks module scripts on `file://` (tested: the module did not run; blob workers do run). `playcanvas` 2.24.4 (MIT) is 66 MB unpacked, not evaluated further. Chosen: Spark 2.4.0 with three 0.187.0, bundled once into a classic script at `web/vendor/spark/spark-bundle.js` (README and licences in that folder). Check: the viewer loads the F2 splat from `file://` with no network requests (`tests/run-viewer-e2e.cjs`).

1. Compare **Spark** (sparkjs.dev, built on three.js), **PlayCanvas engine** and **gsplat.js**. For each, record: licence (must be MIT, Apache-2.0 or BSD), whether it reads standard 3DGS `.ply`, whether it runs from local files without a build step (ES module files you can copy), size, last release date.
2. Pick one. Copy the needed files into `web/vendor/<name>/` with the licence file. Note the version and source URL in `web/vendor/README.md`. No CDN links.
3. Record the choice and reasons in the schematic's decisions log.

**Check:** a test page `web/viewer.html` opens a small synthetic splat `.ply` from `file://` with no network requests (verify in Playwright by failing any request that is not `file://`).

### [x] F2. Synthetic splat for tests — `tools/make_test_splat.py`

Done 2026-12-10. `python3 tools/make_test_splat.py <out.ply>`: 60,300 splats (room 57,600; desk 2,400; mug 300). The mug's bottom face is left out because it rests on the desk top and would sit on the box boundary. Layout checked: 68 bytes per splat, bounds x -2..2, y 0..2.5, z -2..2, opacity 3.0, scale 0.02 m.

Write a standard 3DGS binary `.ply` (properties `x y z nx ny nz f_dc_0 f_dc_1 f_dc_2 opacity scale_0 scale_1 scale_2 rot_0 rot_1 rot_2 rot_3`, no higher-order SH) with: about 60,000 splats on the walls, floor and ceiling of the box room (x −2..2, y 0..2.5, z −2..2), a 1.0 × 0.75 × 0.6 m "desk" box at (0.8, 0.375, −1.2), and a 0.1 m "mug" cube on the desk. Colours per surface. `opacity` stored as the logit (for example 3.0), scales as log of about 0.02 m, rotation `1 0 0 0`. Print counts per object (used by G2's test).

### [x] F3. Viewer page

Done 2026-12-10, checked in the browser: `node tests/run-viewer-e2e.cjs <splat.ply> <session.zip> <out>`. 21 checks pass: splat loads from `file://`; orbit and walk views are not blank; walking moves the camera; eye height 1.60 m; session planes; scale check; layers; export; error at the bottom; no network requests; no page errors. Screenshots at 1280 × 800 are in the scratchpad (not committed). Not checked on Jimmy's PC.

1. `web/viewer.html` + `web/viewer.js`: load a splat `.ply` (file input) and, optionally, the dataset zip to overlay the camera path and `planes.json` (from the session).
2. **Orbit** mode (default): drag to orbit, wheel to zoom, right-drag to pan.
3. **Walk** mode: click to lock the pointer; W A S D move at 1.2 m/s, Shift for 3 m/s, mouse to look, eye height 1.6 m above the floor. Floor height = the `floor` plane from planes.json if present, else the 2nd percentile of splat `y`. Esc leaves walk mode.
4. A "Layers" box with two checkboxes: Large, Small (wired in G2; until then both disabled with a note).
5. Show units in feet and inches next to metres anywhere a size is shown.
6. **Scale check:** the trainer may move or rescale the scene. Draw the dataset camera path over the splat; if the path doesn't line up with the room, show a warning and record the issue. (E1 should already say whether the trainer keeps world scale.)

**Check:** Playwright loads the F2 splat, takes screenshots in orbit and walk mode at 1280 × 800, checks no page errors, and checks the canvas isn't blank (some pixels differ from the background). Send the screenshots to Jimmy.

---

### [x] F4. Viewer upgrades (F.1) — double-click to walk closer, W A S D from orbit, Escape leaves walk

Status 2026-12-11: built, and the browser test passes headless with the F.1 checks (`tests/run-viewer-e2e.cjs`, synthetic room and session). Not checked on the PC or the phone. Q/E height is not added: it would change the walk's eye-height rule, so that needs a decision first.

**Steps (Claude), done:** double-click picks the splat under the pointer (Spark's raycast) and flies to it, stopping 1 m short (or half way, if nearer). Walk mode keeps the eye height. A single click locks the pointer after 250 ms, and a double-click cancels that lock. W A S D from orbit switch to walk, and Escape leaves walk. Any press or wheel turn cancels a flight.

**Steps (Jimmy):** on the PC, double-click a splat in the viewer and report whether the first double-click flies (the software renderer in the sandbox sometimes needs a second). Check that the flight does not go through walls.

---

### [ ] F5. Viewer on the iPhone (F.2) — both: in the app (0.6.0) and online

Decided 2026-12-11 (Jimmy): the viewer goes in the app, and the online viewer stays on GitHub Pages, because a phone may be slower.

Status: the iOS build passed in CI on 2026-12-11 (run 48825515371), so the app compiles with the viewer. Whether the .ipa contains `WebBundle/viewer.html` is not checked from the sandbox: the artifact download host is blocked by the proxy. Built, not on a phone. (1) `ios/MakeScan/ViewerScreen.swift` shows `web/viewer.html` from the app's `WebBundle` folder, offline, from Home > View a scan. The CI workflow copies `web/` into `ios/WebBundle` before it builds (git-ignored). Compiles only if the CI build is green. (2) The online viewer is unchanged. The phone layout and touch hints are checked in emulation (`tests/run-viewer-phone-e2e.cjs`). The two-tap flight is built but cannot be timed in the sandbox.

Not checked: any of this on a real iPhone. The WebView's file picker, its memory on a large .ply, and WebGL2 in the WebView are all unknown until Jimmy runs it.

**Steps (Jimmy), on the phone:** install 0.6.0 with Sideloadly (`ios/SIDELOAD.md`). Open Home > View a scan. Choose a session zip (or a .ply) from Files. Check: it loads; pinch and drag turn the view; two quick taps on a splat fly to it; Walk is off; the text is readable; the app does not crash on a large file. Report with a screenshot. Then open the online viewer on the phone and check the same things.

---

## Part G — layers and export

### [x] G1. Tag large objects with boxes

Done 2026-12-10, checked in the browser (`tests/run-viewer-e2e.cjs`): the Add box button puts a 1 m box at the view centre; dragging a box moves it across the floor; dragging a face handle resizes that side while the opposite face stays put; the camera does not move during a box drag; the layers recompute after a move; the box list has name, size, centre, turn ±15°, delete, and the 3 ft × 3 ft note; layers.json saves and loads. Not checked with touch on a tablet. Picks the box through an invisible solid, with face handles given priority.

1. In the viewer, "Add box": places a 1 × 1 × 1 m box on the floor at the screen centre. Drag face handles to resize, drag the box to move, buttons to rotate ±15° about the vertical axis. A name field per box ("desk", "cabinet").
2. Box list panel: name, size in m and ft-in, delete button.
3. Rule from the requirements: large means at least 3 ft × 3 ft. If a box's two largest dimensions are not both ≥ 0.914 m, show a note "Smaller than 3 ft × 3 ft; it will still count as large because you tagged it."
4. Save and load `layers.json`: `{ "format": "makescan-layers-v1", "boxes": [{ "name", "center": [x,y,z], "size": [sx,sy,sz], "yaw_deg" }] }`.

### [x] G2. Split and export

Done 2026-12-10 for the splat files, layer counts, `layers.obj`, `layers.json` and the README. `node tests/layers.test.cjs <test-room.ply> <planes.json>`: large 60,001 (expect 60,000 within 1%), small 299 (expect 300 within 1%), 90° turned box gives the same count, OBJ indices in range, large and small together hold every splat once. Browser: `tests/run-viewer-e2e.cjs` exports the layers zip with all 8 files and checks it with Python.

1. A splat goes to **large** if its centre is inside any box (transform the centre into the box frame: subtract centre, rotate by −yaw about Y, then `|x| ≤ sx/2`, `|y| ≤ sy/2`, `|z| ≤ sz/2`), **or** it lies within 0.05 m of a plane classified `wall`, `floor` or `ceiling` and inside that plane's boundary polygon (point-in-polygon in the plane's local x–z). Otherwise **small**.
2. The Layers checkboxes hide or show each group live.
3. "Export layers (.zip)", using `dataset.js`'s `makeZip`. First priority are the three splat files, which the F3 viewer opens. The point-cloud and OBJ files are for architecture programs, which Jimmy will choose later; build them after the splat files work. Contents:
   - `scan_full.ply`, `scan_large.ply`, `scan_small.ply`: the same 3DGS PLY header, rows split by layer.
   - `points_large.ply`, `points_small.ply`: plain coloured point clouds (x y z + uchar red green blue) from splat centres, colour `clamp(0.5 + 0.2820948 · f_dc, 0, 1) · 255`, skipping splats with `sigmoid(opacity) < 0.3`. These open in Rhino, CloudCompare and Blender.
   - `layers.obj`: `o large`, with each wall, floor and ceiling plane as a polygon face and each box as 6 quads; vertices in metres; a comment line saying units are metres and Y is up.
   - `layers.json` and a short `README.txt` explaining each file.

**Check:** `tests/run-layers-e2e.cjs` loads the F2 splat with a box around the desk (0.8, 0.375, −1.2, size 1.0 × 0.75 × 0.6) and the A1 planes. Expect: desk splats and wall/floor/ceiling splats in `large`, mug splats in `small`. (The mug sits on top of the desk, at y 0.75–0.85 m, so it is outside a box that is exactly the desk's size.) Counts must match F2's printed counts within 1%. The OBJ parses (count `v` and `f` lines). Send a screenshot with Small hidden.

---

## Part H — training inside the page (later)

Only after E1 shows good results and Jimmy asks for one-page processing. Options to research then: embed Brush's web build (check it can be vendored and run from `file://` or a local static server), or write our own WebGPU trainer (large job). Write a convo question before starting.

Notes for this part (2026-12-11):
- Brush's README says it compiles to WebAssembly and trains in a browser on Chrome 134+ (Windows and macOS). The v0.3.0 release has no browser build, so we would build the bundle ourselves (Rust and `wasm-pack`), vendor it into `web/vendor/brush/` with its licence, and serve it from a local web server. Check first whether WebAssembly loads from `file://` (our module and worker tests suggest it may not).
- Do NOT use the public Brush web demo (arthurbrussee.github.io/brush-demo) for real captures: it would upload the dataset to someone else's site.
- Before any of this, the Windows Brush run (`docs/brush-proof.md`) must show good splats.

## Part I — future (don't start without Jimmy)

- Object capture (orbit one item), area capture (several rooms), scale and dimensions with a tape-measure test against ±1 inch, LiDAR depth and live mesh, E57 export, imperial dimension tools.

## Housekeeping after each part

- Update `schematic.md` "Current state" and the decisions log.
- Update `ai/brief.md` and `lessons.md`.
- If a new file was added at the project level, mention it in the project `CLAUDE.md` layout line.
- Commit on a branch and open a pull request to `main` (this repo has its own `main` since 2026-12-11).

## Part J — open work after graduation (2026-12-11)

Order: J1 and J2 first (they unblock the rest). Jimmy's own device checks are tracked in `ai/tracker.md` (T-013, T-014, T-017, T-020, T-022); not repeated here.

### [ ] J1. First CI run from this repo
Check that the `iOS build` workflow runs green after the push (Actions tab), that the artifact `MakeScan-unsigned` appears, and update `ios/SIDELOAD.md` if the steps differ. Decide whether to publish the .ipa to a GitHub Release for a permanent link (the artifact expires after 14 days; convo v1.10). **Check:** a green run URL recorded in `ai/tracker.md`.

### [ ] J2. Turn on GitHub Pages and check the site
Settings → Pages → `main` / root. Open every link on the live site: the entry page, instructions, intake, viewer, processing, and the GitHub-rendered docs. The browser pages must work from the site as they do from `file://` (the vendored viewer bundle and workers). **Check:** a short list of links tried, in a new convo or the tracker.

### [ ] J3. `check_session.py` must read photo sessions
The real session in `documents/` fails with "format is None": app 0.4.0 to 0.5.0 wrote `spec` instead of `format` in `session.json` (the web page already accepts both; the checker does not), and the checker expects a video, not `images/`. Make the checker accept both keys and `mode: photos`, check photo count against `poses.jsonl`, and add the real session's shape to the tests (a synthetic copy from `tools/make_test_photos.py`, never the real one). Also consider fixing `PhotoRecorder.swift` to write `format` (spec 1.7) in the next app version. **Check:** `python tools/check_session.py` passes a synthetic photo session with the `spec` key; `tests/` has it.

### [ ] J4. Record the first real session
Using J3's fixed checker, run it on the real 25-photo session, load it in `web/index.html`, and write down what was found (spacing, sharpness, tracking, point counts for each Point cleanup option) in a new convo. This answers T-002 and part of T-019 and T-020.

### [ ] J5. Point cleanup default
Compare the four Point cleanup options on the first real session (point counts, and whether Brush starts better with sparse points or without) and choose the default. Update spec 1.5 and the dropdown if it changes.

### [ ] J6. Accuracy check with the scale sheet
Print `tools/markers/scale-sheet-letter.pdf` at 100%, tape the 8 in baseline, capture with the sheet and cards in view (D1 step 8), and run `detect_cards.py` and `scale_check.py`. Record the print check, the sheet scale against the card-pair scale, and a tape comparison between two known points. Until this is done no size is called accurate (CLAUDE.md). **Check:** a convo with the numbers.

### [ ] J7. Bring the scale correction into the normal flow
`detect_cards.py`, `scale_check.py` and `align_walks.py` are Python command-line tools run by hand. Decide with Jimmy whether the intake page should run the correction (a JavaScript port or a local helper) or whether the Python step stays manual. Write the question in a new convo before building.

### [ ] J8. Windows setup for the tools and tests
Document in `docs/laptop-setup.md` the one-time installs for the PC: Python (as `python`), `pip install numpy pillow opencv-contrib-python`, ffmpeg and ffprobe on PATH, and Node with Playwright for the browser tests (`tests/run-*.cjs` need `playwright`, which was not installed when this list was reviewed, so the browser checks were not re-run on the PC). **Check:** every test command in CLAUDE.md runs on the PC, or its blocker is written down.

### [ ] J9. Splat cleanup on a real splat
Run `tools/splat_cull.py` on a real trained splat (E1) and check the thresholds. They were set on synthetic splats only.

### [ ] J10. Refresh the brief and old status text
`ai/brief.md` still has sections from 2026-12-10 that say "Swift app: not written" and mention PR #22. Rewrite its Current state and Verified/Unverified to match the repo today, and move the older dated blocks to the bottom or remove them. Same for the "Current state" in `schematic.md` if it disagrees.
