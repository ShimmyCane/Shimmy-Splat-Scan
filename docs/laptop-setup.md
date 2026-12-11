# Laptop setup: what is installed on the Windows PC

Keep this list up to date each time something is installed, removed or updated on the PC. Record the version from the program's own About or Help screen. Add a line to the log at the bottom.

Status words: **installed** (confirmed), **to install** (needed, not yet), **check** (unsure whether it is installed), **optional**, **removed**.

## Phone install (needed to put the app on the iPhone)

| Software | Why we need it | Where to get it | Version | Status |
|---|---|---|---|---|
| iTunes | Installs the device driver for the iPhone, and gives File Sharing to copy sessions off the phone (`ios/SIDELOAD.md`, Part 3) | apple.com (not the Microsoft Store) | fill in | installed (2026-12-11) |
| iCloud for Windows | Apple device support that Sideloadly needs | apple.com (not the Microsoft Store) | fill in | installed (2026-12-11) |
| Sideloadly | Signs the `.ipa` with a free Apple ID and installs it on the iPhone | sideloadly.io | fill in | installed (2026-12-11) |
| 3uTools | Third-party iPhone manager. Not part of the current guide. Reason for installing: fill in | 3uTools official site | fill in | installed (2026-12-11), reason to confirm |

Notes:
- Enter the Apple ID in **Sideloadly only**. Do not type it into 3uTools or any other tool.
- iTunes and the Apple Devices app both offer File Sharing. Use one for copying sessions, not both at once.
- 3uTools is not needed for the guide. Keep it only if there is a reason, and say what it is for in the table above.

## PC checks (needed for the session checker and the viewer)

| Software | Why we need it | Where to get it | Version | Status |
|---|---|---|---|---|
| Python 3 (tick "Add python.exe to PATH") | Runs `tools/check_session.py` | python.org | fill in | to install |
| numpy (`pip install numpy`) | Used by `check_session.py` | pip, after Python | fill in | to install |
| ffmpeg with ffprobe (its `bin` folder on PATH) | Reads the video details in `check_session.py` | ffmpeg.org or a Windows build | fill in | to install |
| Chrome or Edge | Runs the viewer (`web/viewer.html`). Needs WebCodecs and WebGPU | google.com/chrome or microsoft.com/edge | fill in | check |
| Brush (optional, later) | First splat trainer (`docs/brush-proof.md`). Needs a graphics card | GitHub release, ArthurBrussee/brush | fill in | not started |

## How to check versions

- iTunes and iCloud: Help, then About.
- Sideloadly: the About or Info window.
- Python: open a Command Prompt and run `python --version`.
- numpy: `python -c "import numpy; print(numpy.__version__)"`.
- ffprobe: `ffprobe -version`.
- Chrome or Edge: the menu, then Help or About.

## Log

- 2026-12-11: iTunes, iCloud for Windows, Sideloadly and 3uTools installed (per Jimmy). Versions not yet recorded. The 3uTools reason is not yet recorded.
