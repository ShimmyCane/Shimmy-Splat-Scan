# Make 3D Scan — Convo v1.0

Context: Option B chosen — a static page where the browser does everything (frame extraction, pose estimation, splat training, export). Reference checked: Dinovi App Store listing and share page (see schematic).

Please answer inline under each question. Where I've suggested a default, "yes" or "default" is enough.

## 1. Capture app
Is a native iPhone app (Xcode) part of this project, or only the web page for now? Suggested default: web page only; the app becomes milestone 4.

## 2. What is captured
Objects, rooms, or both? Indoor only, or outdoor too? Suggested default: rooms first, objects later.

## 3. Output
Which files should the page download? Suggested default: `.ply` splat plus `.sog` (smaller). Do architects need a mesh (GLB or OBJ) from the page as well, or only the splat?

## 4. Measurement
Does the output need real-world dimensions (measured walls, doors), or is it for visualisation only? This decides whether video-only capture is acceptable or a LiDAR/ARKit path is required.

## 5. Machine
Which computer will run the page? If a laptop with Chrome or Edge with a decent GPU, Option B is realistic. Do you need iPhone or iPad Safari to process too? (Safari WebGPU support is limited; I'd check this in the spike.)

## 6. Inputs
Roughly how long are the videos (e.g. 30 s, 2 min) and what resolution (1080p, 4K)? Is it OK to cap the upload size (for example 500 MB total) so the browser doesn't run out of memory?

## 7. Sharing
Should recipients open the splat in the same page (a viewer on the static site, with the file loaded from a link), or only receive the downloaded file?

## 8. Hosting and repo
Host on GitHub Pages under the existing shimmycane.github.io site, or in its own repo? The root CLAUDE.md says seed projects live here and are copied out to their own repo later. Is that still the plan?

## 9. Milestone 0
Approve a feasibility spike: a short test clip, frame extraction and an in-browser SfM attempt, with results written to `convo/` and `04 AI/Make 3D Scan/brief.md`. Yes or no?
