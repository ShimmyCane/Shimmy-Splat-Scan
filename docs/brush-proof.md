# Brush proof: train our dataset into a splat (for Jimmy, on the Windows PC)

Goal: find out whether the makescan-v1 dataset trains into a good splat before we build our own viewer or trainer. Brush is an existing open-source trainer.

## What we checked about Brush (2026-12-10)

Read from the public GitHub pages (not run here):

- **Licence:** Apache-2.0. Permissive, so it's acceptable for this project.
- **Latest release:** v0.3.0. The page says "released 14 Sep". The year wasn't visible, so check the release date on the page.
- **Windows:** a Windows build is listed (`brush-app-x86_64-pc-windows-msvc.zip`). Use this one.
- **Dataset formats:** "Brush takes in COLMAP data or datasets in the Nerfstudio format." Our dataset is nerfstudio-style (`transforms.json`), so it should load. If a folder has both formats, Brush prefers COLMAP. Ours has no COLMAP.
- **Starting points:** the release notes say "Always use `init.ply` as the init for the training if it exists". Our sparse points file is named `sparse.ply`, not `init.ply`. **Unknown whether Brush uses it.** Step 3 below tests this.
- **World scale:** not stated on the pages. **Unknown** whether Brush keeps the dataset's metres. Step 4 below checks it.
- **Command line:** Brush has a CLI (`brush --help`). The viewer can be left out, but the pages don't say it runs with no display.

Not run in the sandbox: there's no GPU here and no Windows build. This doc is the plan for the run on the PC.

## Steps

1. **Get Brush.** Open https://github.com/ArthurBrussee/brush/releases/latest. Download `brush-app-x86_64-pc-windows-msvc.zip` and unzip it to a folder **outside the repo**, for example `Documents\Brush`. Run `brush.exe`, or in a terminal run `brush --help`.
2. **Get a dataset.** Use the zip from the web page (Session mode → "Make dataset (.zip)") or a test dataset from the repo's tools. Unzip it outside the repo, for example `Documents\MakeScan\datasets\make-scan-dataset-session-….zip` → unzip to `Documents\MakeScan\datasets\session-…\`. The top folder is `dataset\`, containing `transforms.json`, `images\`, and `sparse.ply`.
3. **Open it in Brush.** Drag the `dataset` folder into the Brush window (or pass the folder to the CLI). Settings: **defaults**, and a small number of steps for the first try (about 2,000 steps). Start training and note the time.
4. **Check the scale.** Compare two things: the room's size in the splat versus the real room (for example, the floor width of about 4 m in the test room, or the real office width), and whether the camera path in the viewer lines up with the room. If Brush rescales the scene, the size will look wrong. Write what you see; don't try to fix it here.
5. **Check for doubled walls.** Look at the walls from a few angles. Clean walls mean the poses are good. Doubled or smeared walls mean drift between the start and the end of the walk.
6. **Export the splat.** Save the result as a `.ply` (the viewer lists `.ply` and `.compressed.ply`).
7. **Report back in the chat** with:
   - the Brush version (from the release page or `brush --help`);
   - the training time and the step count;
   - a screenshot of the result;
   - whether the room scale looks right (yes, no, or not sure);
   - whether the walls look doubled (yes or no);
   - whether Brush logged a message about `init.ply` or `sparse.ply` (copy the line).

## What we decide from the result

- Good splat, right scale, no doubled walls: go on to Part F (our viewer).
- Doubled walls: that's drift. The next step is pose clean-up or a re-capture technique, written as a new convo question.
- Wrong scale: the trainer rescales the scene. We then store the scale in the dataset and convert it in the viewer. Write it as a new convo question first.
