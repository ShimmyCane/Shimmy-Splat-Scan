# Make 3D Scan — Convo v1.8

Follows v1.7 (not edited). Records what was built since v1.7, and three questions that need Jimmy before the first real capture (D1).

## Facts (what exists now, 2026-12-10)

- **Web (sandbox, checked in headless Chromium):** session mode (phone zip or folder → keyframes → makescan-v1 dataset zip), the older depth dataset mode, and the splat viewer with orbit and walk, session planes, a scale check, boxes you can drag and resize, large and small layers, and a layers zip. The old depth test still passes.
- **iPhone app (compiled by GitHub Actions, green):** the recorder (C2) and live feedback (C3) both compile. Nothing has run on a phone yet. The sideload steps are in `ios/SIDELOAD.md`, including how to start a build on GitHub.
- **Brush (E1):** the guide is written (`docs/brush-proof.md`). It has not been run, because there's no GPU in the sandbox.
- **Open risk:** the sparse point cloud is thin. Only point IDs seen in two or more frames are kept, so the synthetic session gives 8 points. That's enough to pass the check, but may be too few for a splat to start from.

## Question 1: keep single-sighting points?

Spec section 1.5 and the dataset writer keep a point only when its ID appears in at least two point lines. That's the rule we wrote down, and it throws away most points.

- **A. Keep the rule as written.** Clean points, but few of them. Brush may start from very little.
- **B. Also keep points seen only once.** More points, noisier, and a spec change in the same commit.
- **Recommendation:** A for now. Count the points on the first real capture (`check_session.py` prints the count), then decide.

Answer: ______

## Question 2: when can the phone checks happen?

The phone steps are the C2 device checks (`ios/SIDELOAD.md`, "Device checks") and the C3 walk check. They need an iPhone XR or SE, a USB cable, a free Apple ID, and Sideloadly on the Windows PC.

Answer (a date, or "not yet"): ______

## Question 3: which object for the first tape-measure check?

Before any size is shown as accurate, one known object needs a tape measure. The accuracy target is ±1 inch, and nothing has been measured yet. Suggestion: the office desk, measured width and depth, taken from the first real capture (D1).

Answer (the object and its tape-measure width and depth, in inches): ______
