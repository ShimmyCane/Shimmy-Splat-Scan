# Brush (ArthurBrussee)

Source: https://github.com/ArthurBrussee/brush. Read in an earlier session from its README and release page [read: quoted sections].

## What it is

Gaussian splat training on WebGPU and the Burn ML framework: native desktop (Windows, Linux, Apple Silicon), mobile, and browser (brush-js bindings). **Apache-2.0** (repo sidebar and LICENSE).

## Inputs and outputs [read]

- "Brush takes in COLMAP data or datasets in the Nerfstudio format." Prefers COLMAP when both exist.
- Masks: images with transparency, or a `masks` folder.
- "Always use `init.ply` as the init for the training if it exists" (v0.3.0 notes). We now write `init.ply` for this reason. Not yet verified on a real run.
- Output: `.ply`. The viewer reads `.ply`, `.compressed.ply`, and zipped splat sequences.
- CLI: `brush --help`; any CLI command can add `--with-viewer`.

## Not stated [read]

Whether it keeps the dataset's world scale or normalises the scene. Still unknown; our Brush run must check it.

## What we can learn

- It is the closest match to our dataset and our browser plan. Its browser build is the model for a later in-page trainer (todo part H).
- Its "init.ply" rule means the start cloud matters. The sparse-point question in convo v1.8 is therefore about training quality, not only the spec.
