# Shimmy Splat Scan: note tracker between streams

Purpose: a shared note for the work that runs on different branches. The streams can't see each other's sessions, so anything one stream needs from another goes here.

## Streams

| Stream | Where it lives | What it does |
|---|---|---|
| **iOS** | `ios/`, `tools/app-screens.html` | App code (`ios/`), mockups (`tools/app-screens.html`), spec changes, research, this note |
| **Processing** | `web/`, `tools/`, `processing/` | Session check, keyframes, dataset, viewer, layers, export |
| **Shared** | `spec/makescan-session-v1.md`, `schematic.md`, `convo/` | The contract between the two. A change here needs a note in the other stream |

Since graduation (2026-12-11) everything is on `main` of this repo. Earlier branches and PR numbers (#24, #26) refer to `ShimmyCane/ShimmyAI`.

## How to use this note

1. **Read it first** at the start of a session in either stream.
2. **Each item has an ID** (T-###), an owner stream, a status, and a "needs from" field.
3. **Update it in the same commit** as the change it describes.
4. **Status:** `open` (not started), `doing`, `built` (code exists, not tested), `tested` (passed a check), `done` (checked on the device or PC), `blocked`.
5. **Handoffs** (below) are the messages. Write them as short paragraphs, with the date.
6. **Do not** put real captures, Apple IDs or secrets here.

## Items

| ID | Stream | Item | Status | Needs from |
|---|---|---|---|---|
| T-001 | Shared | `photos.json` added to the session folder (optional, phone only) | built | Processing: ignore it. Check that `check_session.py` passes a session that has it |
| T-002 | Processing | Confirm `check_session.py` passes a session with `photos.json` and with `app_version` 0.3.0 | open | Processing (run on a synthetic session) |
| T-003 | iOS | Playback with pose overlay (`PlaybackView.swift`) | built | Device check (Jimmy) |
| T-004 | iOS | Save to Photos and delete from Photos (`PhotosBridge.swift`) | built | Device check (Jimmy), including the permission prompts |
| T-005 | iOS | Home screen, help, how-it-works, version history (0.2.0) | built, compiled in CI | Device check (Jimmy) |
| T-006 | iOS | Drift option 1 and 2: station capture and tracking warnings | open | Decision (see `research/drift-options.md`) |
| T-007 | iOS | Drift option 6: printed image-anchor card, detected in ARKit | open | Jimmy: is a card in each room acceptable? |
| T-008 | iOS | Drift option 7: save and relocalize a world map (`ARWorldMap`) across zones | open | Check that it works on XR and SE (verify) |
| T-009 | Processing | Drift option 11: pose graph with loop closure on the PC | open | Needs a loop-closing capture (T-006 or a walk that returns to the start) |
| T-010 | Processing | Drift option 9: surveyed ArUco markers, positions in a file. Graphical scale sheet (two ArUco markers 8 in apart) and its detector, built and used in the walk scale step: `tools/markers/scale-sheet-letter.pdf` | built | Jimmy: print at 100%, tape the 8 in baseline, then a capture with it in view |
| T-011 | Processing | Check `transforms.json` field names against the Nerfstudio loader | open | Processing |
| T-012 | Shared | Decide the cloud route (future stage 7 in `processing/README.md`) | open | Jimmy |
| T-013 | Jimmy | Device checks in `ios/SIDELOAD.md` on a real phone | open | Jimmy |
| T-014 | Jimmy | Test the XR against the Scaniverse splat requirement (vendor says iPhone 12 or newer) | open | Jimmy (install and try) |
| T-015 | Jimmy | Answer the three questions in `convo/convo v1.8.md` | done 2026-12-11 (`convo/convo v1.9.md`). Q2 needs no date: use the current date when sideloading | none |
| T-016 | Shared | `research/` and `processing/` merged to `main` (via PR #24) | done (squash `e0a90c6`, 2026-12-11) | none |
| T-017 | Jimmy | Laptop installs: iTunes, iCloud, Sideloadly, 3uTools installed; versions and 3uTools reason to record in `docs/laptop-setup.md` | partly done | Jimmy: versions and reason |
| T-018 | Processing | Held-out split (every 8th keyframe marked `split: test` in `transforms.json`) and floater count (PR #26). No trainer reads the split yet | built (PR #26, on main) | Processing: use the split when training; iOS: nothing |
| T-019 | Processing | Read photo sessions (spec 1.7): `images/`, `poses.jsonl` with `file`, `mode: photos`. Not built | built (PR 23): photos read, every usable photo kept, dataset from full-size photos. Test: `tests/run-photo-session-e2e.cjs`, 15 checks | Processing: sharpness for photos; Jimmy: a real burst on the phone |
| T-020 | iOS | Photo burst (0.4.0): check the rate ARKit gives, sharpness in the light, and that the phone stays cool | open | Device check (Jimmy) |
| T-021 | iOS | Printed floor cards read as ARKit image anchors and logged per sighting (drift option 6). Not built | open | Decide the card size and the logging format |
| T-022 | Shared | Fast shutter is not set by the app (ARKit owns exposure). Sharpness is only as good as the light. Check on the device | open | Jimmy: test in normal room light |

## Decisions

- **2026-12-10:** Processing runs on the PC in the browser. No upload to a server. (`schematic.md`)
- **2026-12-11:** Cloud processing is a future stage only. No upload code until Jimmy decides. (`processing/README.md`)
- **2026-12-11:** Drift: start with capture discipline and image anchors (cheap, on the phone), then the PC pose graph, then surveyed markers before any accuracy claim. (`research/drift-options.md`)
- **2026-12-11:** Photos delete removes only the Photos copy. The session stays on the phone. (`ios/MakeScan/SessionListView.swift`)

## Handoffs

**iOS → Processing (2026-12-11).** App 0.3.0 (build 3) writes `photos.json` when the video is saved to Photos. It is optional and only the phone reads it. The session folder, `poses.jsonl` and `capture.mp4` are unchanged. The first real capture will need the processing stream to check it (T-002). Drift options 6 to 9 will need a loop in the capture, so please keep the pose graph (T-009) in mind when you plan the loop-closing step.

**Processing → iOS.** (none yet)

## Log

- 2026-12-11: Tracker created. Items T-001 to T-016.
- 2026-12-11: PR #24 merged to `main` (squash `e0a90c6`). T-016 done.
- 2026-12-11: Processing stream merged PR #26 (`a6c3ddc`): splat research in `research/splat/`, held-out split, floater count. Added T-018. iOS app unaffected.
- 2026-12-11: Laptop install list created in `docs/laptop-setup.md`. Added T-017.
- 2026-12-11: Photo burst mode (0.4.0, spec 1.7) and a new logo. Added T-019 to T-022.
- 2026-12-11: Repo graduated. Added `.github/workflows/ios-build.yml` (paths `ios/**`), `.gitignore` (`documents/` and CI downloads), renamed visible strings to Shimmy Splat Scan (internal names `MakeScan`, `makescan-v1` and bundle id stay: they are contracts). Added the "Point cleanup" dropdown (spec 1.5) and `tools/markers/make_scale_sheet.py`. See `convo/convo v1.9.md`.
