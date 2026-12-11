# Shimmy Splat Scan — Convo v1.10

Follows v1.9 (not edited). Jimmy's replies to v1.9.

- **The .ipa.** The GitHub Action builds it and stores it as a workflow artifact (`MakeScan-unsigned`) on that run, for 14 days. It is linked from the run page under Artifacts, not saved into the repo (a build file does not belong in git history). A permanent link needs a GitHub Release; not set up.
- **v1.8 Q1 (point cleanup):** done, no change.
- **v1.8 Q2 (a date for the phone checks):** none needed. Use the current date when sideloading.
- **v1.8 Q3 (first tape-measure object):** replaces the dots of v1.9. A graphical scale: `tools/markers/scale-sheet-letter.pdf`, committed. Two high-contrast ArUco markers (IDs 40, 41) with centres exactly 8 in apart, plus an inch bar for the tape. The detector reads it with the cards, and the pose-correction step (`scale_check.py`, and the walk scale in `align_walks.py`, which feeds the alignment and merge) uses its known baseline for the ARKit scale, with a print check. Tested on synthetic walks only. Still to do by Jimmy: print at 100%, tape-measure the baseline, put the sheet in a real capture.
