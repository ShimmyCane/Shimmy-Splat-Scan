# Make 3D Scan — Convo v1.7

Follows v1.6 (not edited). Records a change in the build setup for the iPhone app.

## Facts

- **Jimmy has a Windows PC only. No Mac.** Xcode runs only on macOS, so the old todo C1 (local Xcode setup) can't be done.

## Decision: Option 1, cloud build plus Windows sideload

- A **GitHub Actions macOS runner** compiles the app from an XcodeGen spec and produces an unsigned `.ipa` as a build artifact.
- Jimmy downloads the `.ipa` on Windows and installs it on the iPhone with **Sideloadly** and a **free Apple ID**.
- Rejected for now: TestFlight ($99 a year), Swift Playgrounds on an iPad (ARKit unverified there), buying a Mac, and the no-app fallbacks (COLMAP from plain video, or Dinovi).

## Why

- Keeps the ARKit plan: metric poses, planes, feature points and live feedback.
- Free to start.
- Gives Claude a real Swift compiler: the build log shows compile errors the sandbox can't.

## Trade-offs, accepted

- Free signing expires after **7 days**. Re-install with Sideloadly weekly.
- A free Apple ID allows only a few sideloaded apps at once, with weekly limits on new app IDs.
- No live Xcode debugger. Debugging goes through build logs and testing on the phone.
- The first builds will probably fail. Expect several fix rounds.
- The repo is **private**, so macOS Actions minutes count at a higher rate than Linux minutes (GitHub currently counts macOS at 10× on private repos; the free plan's monthly minutes are shared with all workflows). Check the account's allowance before relying on it. Keep builds triggered only by changes under `ios/`.
- The workflow file must live at the repo root in `.github/workflows/`, outside the project folder. This is an accepted exception to the project-boundary rule.

## Knock-on changes noticed while recording this

- **Getting sessions off the phone:** AirDrop and Finder are Mac-only. On Windows use iTunes (or the Apple Devices app) → the iPhone → File Sharing → MakeScan, which works because the app sets `UIFileSharingEnabled`. iCloud Drive for Windows is a second route. The todo now says this.
- **Session checker on Windows:** `tools/check_session.py` needs Python 3 (with numpy) and `ffprobe` (from an ffmpeg build) on the PC. Added to the D1 steps.

## Order of work from here

A (synthetic session, checker) and B (laptop loader) in the sandbox, in parallel with C1a–C1d (the Swift PR), then C2 recorder, D first office capture, E Brush proof, then F and G.

## Open items (not questions)

- Check the GitHub account's Actions minutes before the first macOS build.
