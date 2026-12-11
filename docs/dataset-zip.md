# Make the dataset zip and extract the frames (Windows PC)

This turns a phone session into a dataset: the sharp, well-spread frames, each with its camera pose. It runs in the browser on your PC. Nothing is uploaded.

You need: the session zip from the phone (copied to the PC as in `ios/SIDELOAD.md`, Part 3), and Chrome or Edge.

Keep the session zip and the dataset outside the repo, for example `C:\MakeScan\sessions` and `C:\MakeScan\datasets`.

## 1. Check the session first

Run the checker on the zip. Do not make a dataset from a session that FAILS.

```
python "tools\check_session.py" "C:\MakeScan\sessions\session-YYYYMMDD-HHMMSS.zip"
```

PASS or WARN is fine. Send any FAIL lines to the chat.

## 2. Open the page

Double-click `web\index.html`, or drag it into Chrome or Edge.

The page works on `file://` and needs no internet connection.

## 3. Load the session

- Drag the session zip onto the box that says "Choose a session .zip … or drop one here", or click that box and pick the zip.
- If you have unzipped the session into a folder, use the box that says "Or choose a session folder".
- The page shows the camera path in grey. If the path matches how you walked, the poses are good.

## 4. Settings

Leave these at the defaults unless you have a reason to change them:

| Setting | Default | What it does |
|---|---|---|
| Move (m) | 0.10 | A frame is kept when the camera has moved this far since the last keyframe |
| Turn (°) | 10 | Or when it has turned this far |
| Max keyframes | 300 | If there are more, the move and turn steps go up to fit |
| Training size | Full | Use Half to make a smaller dataset (half the width and height) |

## 5. Choose the keyframes

Click **Choose keyframes**. The page measures sharpness on every fifth frame, then picks the sharpest frame near each chosen position.

Read the message it shows:
- **"Many frames are blurry"**: more than 40% of frames were rejected. Re-record more slowly, or with more light.
- **"Fewer than 10 keyframes"**: lower the move or turn value and choose again, or re-record the walk with more movement.
- **"No usable frames"**: the tracking was lost for the whole session. Re-record.

Use the slider under the preview to step through the keyframes. Each one shows its frame number and time.

## 6. Make the dataset zip

Click **Make dataset (.zip)**. The page decodes each chosen frame, writes it as a JPEG at quality 92, and downloads a zip.

The download goes to your browser's Downloads folder, with the name:

```
make-scan-dataset-session-YYYYMMDD-HHMMSS.zip
```

The status line at the bottom says how many frames and how big the zip is.

## 7. Extract the frames

1. Open the Downloads folder and find the zip.
2. Right-click it, choose **Extract All…**, and set the destination to `C:\MakeScan\datasets`. Do not extract into the repo.
3. Open the new folder. You should see:

```
dataset/
  transforms.json      the poses and camera settings, one entry per frame
  images/
    0000.jpg           the first keyframe
    0001.jpg           the next keyframe ...
  sparse.ply           the feature points (only if the session had them)
```

The frames are already extracted: the page decodes them from the video in step 6, so there is nothing more to do.

## 8. Check it

- Count the images in `dataset\images`. It should equal the "keyframes" number in the status line.
- Open two or three images. They should show the room, sharp, not blurred.
- Open `transforms.json` in Notepad. The `frames` list should have the same count as the images.

If any check fails, keep the dataset folder and tell me which check failed.

## Notes

- **Photo sessions** (the burst mode, version 0.4.0) are read by this page. The file list checks the photos and poses, every usable photo becomes a keyframe, and the dataset uses the full-size photos. Sharpness is not measured for photos yet. Tracker item T-019.
- **Half training size** makes the images and the focal lengths half as large, so the trainer sees a smaller picture. Use Full for measurements.
- **Measurements:** nothing in the dataset is checked against a tape measure yet. Do not trust sizes until the accuracy test (tracker T-010) is done.
