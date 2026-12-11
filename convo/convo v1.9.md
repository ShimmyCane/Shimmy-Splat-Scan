# Shimmy Splat Scan — Convo v1.9

Follows v1.8 (not edited). Jimmy's answers to v1.8, and what changed when the repo graduated from ShimmyAI.

## Answers to the graduation review

1. `documents/` is gitignored (real captures, trained splats, Brush). Done: `.gitignore`.
2. The iOS build workflow now lives here: `.github/workflows/ios-build.yml`, triggered by changes under `ios/**` and by hand. Not yet run from this repo: it needs the first push.
3. The Supabase publishable (anon) key in `web/config.js` is fine to commit. CLAUDE.md now says so, and says to flag any secret or service-role key.
4. Stale notes cleaned: tracker, SIDELOAD, README, CLAUDE.md, todo CI paths.
5. The name is Shimmy Splat Scan. Visible strings renamed. `MakeScan` (folder, scheme), `makescan-v1` and the bundle id are unchanged: they are contracts.

## Answers to v1.8

- **Question 1 (single-sighting points):** not A or B. Make it a dropdown of cleanups, including "drop points seen only once". Done: the "Point cleanup" dropdown on the intake page (drop once-seen points, keep them, drop points seen under 3 times, or write no sparse points). Default is the old rule. Spec 1.5 updated. More cleanups can be added to the same list.
- **Question 2 (when can the phone checks happen):** Jimmy asked what this means. It asks only for a date on which Jimmy can plug an iPhone into the Windows PC and install the app, so that the device checks can start. Answer still open: ______
(Superseded by `convo v1.10.md`: the dots sheet was replaced by a graphical scale of ArUco markers.) - **Question 3 (object for the first tape-measure check):** a printed large graphic scale ("dots"), committed as a PDF in the repo. Done: `tools/markers/scale-dots-letter.pdf` (five 1.000 in dots, 2.000 in apart, 8 in bar). Still to do by Jimmy: print at 100%, tape-measure the bar, and record the reading. The detector does not read dots yet.
