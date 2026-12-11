# Research: how public splat projects work, and what we should check

Written 2026-12-11. Purpose: learn from public splat projects before we build our own pieces, and decide which checks our pipeline needs. This is research, not a decision. Decisions go in `schematic.md` and `todo.md`.

## How to read the notes

Each claim carries one tag:

- **[read]**: taken from the project's own README or source page, read in full.
- **[partial]**: the page was only partly read (a long file, or a summary).
- **[search]**: seen only in search-result snippets. Treat as a lead, not a fact.

## What is here

| File | What it is |
|---|---|
| `projects.md` | One table: each project, what it does, licence, input, output, mesh support, and how well we read it. |
| `projects/*.md` | One note per project (official 3DGS, gsplat, 2DGS, Gaussian Opacity Fields, OpenSplat, Brush, GaussianSplats3D). |
| `comparison-and-checks.md` | What the projects tell us about our pipeline: the alternatives, the checks we should add, and the recommended order. |
| `search-log.md` | The searches run, the leads not yet verified, and the pages that failed. |

## Limits of this research

- No project was run. Nothing here is a measured result on our captures.
- Licences are what the repos state. Each needs checking before any commercial use.
- One page failed in the sandbox: the PlayCanvas format docs (DNS error). The PlayCanvas format notes are not read. One page had moved: OpenSplat's address now shows WebODM, so its notes are partial. See `search-log.md`.
