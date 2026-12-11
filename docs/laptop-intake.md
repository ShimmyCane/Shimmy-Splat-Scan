# From the phone to the laptop: getting the video and poses ready

This is the part after the phone recording and before the keyframes. Nothing is uploaded anywhere. The files stay on the PC, and the page reads them in place.

## What you will have

One session per recording, with these files:

| File | Needed? | What it is |
|---|---|---|
| `capture.mp4` | yes | The video (H.264, no B-frames). |
| `poses.jsonl` | yes | One camera position and direction per video frame. |
| `session.json` | yes | When it was recorded, the device, and whether it stopped cleanly. |
| `planes.json` | optional | Walls, floor and ceiling. Needed for the large layer. |
| `points.jsonl` | optional | Feature points. A starting cloud for training. |

## Steps (Windows PC, iPhone on a cable)

1. On the phone, record, then open **Sessions** and check the session is listed.
2. Open **iTunes** (or the **Apple Devices** app) and pick the iPhone. Go to **File Sharing → Shimmy Splat Scan** and drag the session out to a folder **outside the repo**, for example `Documents\MakeScan\sessions`.
3. Open `web/index.html` in **Chrome or Edge**. Nothing is sent to a server.
4. Choose the session **zip**, or choose the session **folder**, or drop the zip on the drop area.
5. Read the **Files** section. It must say **Ready**. The video and the poses have to be present and match, one pose per frame.
6. If it says **Not ready**, the list says which file and why. Copy that line into the chat. Do not go on with a session that is not ready.
7. Only when it is ready, press **Choose keyframes**, then **Make dataset (.zip)**.

## What the page shows

Ready (all files present, poses match the frames):

![Session ready, every file listed](previews/laptop-session-ready.png)

Not ready (the poses file has fewer lines than the video has frames):

![Session not ready, poses file missing or short](previews/laptop-session-not-ready.png)

The "optional" rows read **OPTIONAL** in grey. A session without them is still ready; the large layer just needs planes from another source.

## Photo sessions (burst mode, version 0.4.0)

A photo session has no video. Its folder has `session.json` with `"mode": "photos"`, an `images/` folder with one JPEG per photo, and `poses.jsonl` with one line per photo, each naming its photo in `file`. Copy it the same way as a video session.

The page shows the file list for it: `images/` and `poses.jsonl` must be READY, and `capture.mp4` shows OPTIONAL, because a photo session does not use it. Every usable photo becomes a keyframe, since the phone already took each one when it was steady and had moved. Sharpness is not measured for photos yet. The dataset is made from the full-size photos.

Status: tested on a synthetic photo session (`tests/run-photo-session-e2e.cjs`). Not yet on a real burst.

## Checking on the PC

For a second opinion, run the checker. It prints PASS, WARN and FAIL and needs Python with numpy and ffprobe:

```bash
python "tools/check_session.py" "C:\MakeScan\sessions\session-YYYYMMDD-HHMMSS.zip"
```

A FAIL means a problem with the recording. Paste the lines into the chat.
