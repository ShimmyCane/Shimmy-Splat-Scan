# Shimmy Splat Scan: build on GitHub and install on the iPhone (from Windows)

You need a Windows PC, the iPhone (XR or SE), a USB cable, and a free Apple ID. There is no Mac step.
Numbered steps, in order. Part 1 is the GitHub build. Part 2 is the install. Part 3 is copying sessions to the PC.

## Part 1: build the app on GitHub

The app is compiled on a GitHub macOS machine. Nothing is signed there, and no Apple ID or secret is stored in GitHub.

1. Open the repo on github.com (ShimmyCane/Shimmy-Splat-Scan) and go to **Actions**.
2. In the left list, click **iOS build**.
3. **Starting a build.** A build starts by itself each time a change is pushed under `ios/`. To start one by hand: click **Run workflow**, choose **main** (the build runs from `main`), and click the green **Run workflow** button. The button only appears once the workflow file is on the default branch (`main`).
4. Click the newest run. Wait for the single job, **build**, to finish. It usually takes 5 to 10 minutes.
5. **Green tick** means it built. Scroll to the bottom of the run page, under **Artifacts**, and click **MakeScan-unsigned**. A zip downloads.
6. Unzip it. Inside is `MakeScan-unsigned.ipa`. This is the app file for Part 2.
7. **Red cross** means it did not build. Click the **build** job and find the lines that contain `error:`. Copy those lines into the chat with the phrase "iOS build failed". Do not install a failed build.
8. Builds are kept for 14 days. Each build costs GitHub Actions minutes on this private repo. Check the account's minutes at github.com → Settings → Billing before many runs.

Tip: the run page shows the Xcode version (`xcodebuild -version`) near the top of the log. Put it in the chat if a build fails.

## Part 2: install on the iPhone with Sideloadly

1. On Windows, install **iTunes** and **iCloud** from apple.com (the downloads on Apple's site, not the Microsoft Store versions).
2. Install **Sideloadly** from its own website (sideloadly.io). Check the site for its current requirements.
3. Plug the iPhone in with a cable. Tap **Trust** on the phone and enter its passcode.
4. On the iPhone, turn on **Settings → Privacy & Security → Developer Mode**. The phone restarts. Turn it on again after the restart.
5. Open Sideloadly. Drag `MakeScan-unsigned.ipa` into its window, or pick it with the file button.
6. Enter your Apple ID **into Sideloadly only**. Never type it into the chat or put it in the repo. A spare Apple ID is fine.
7. Click **Start**. Wait for "Done". If Sideloadly asks for a Developer Mode or trust step, follow it.
8. If the iPhone says **Untrusted Developer**: Settings → General → VPN & Device Management → your Apple ID → **Trust**.
9. Open **Shimmy Splat Scan** on the phone. Allow the camera when asked.
10. **Every 7 days** the app stops opening. Repeat Part 2 with the newest green build from Part 1.

Free Apple IDs allow only a few sideloaded apps at once, and new app IDs are limited each week.

## Part 3: copy sessions to the PC

1. Record on the phone: tap the round record button to start, tap it again to stop. Tap **Sessions** (top right) to see the list.
2. On the iPhone, tap a session, then **Prepare zip**, then the share button if you want to send it to the PC some other way.
3. On the PC, open **iTunes** (or the **Apple Devices** app) → the iPhone → **File Sharing** → **Shimmy Splat Scan**. Drag the session zip out to a folder **outside the repo**, for example `Documents\MakeScan\sessions`.
4. Real captures stay out of git. Never copy a session into the repo folder.

## Part 4: check a session on the PC

1. Install Python 3 from python.org (tick "Add python.exe to PATH"). Then in a Command Prompt run `pip install numpy`.
2. Install an ffmpeg build that includes `ffprobe`, and put its `bin` folder on PATH.
3. In the repo folder run:

```bash
python "tools/check_session.py" "C:\MakeScan\sessions\session-YYYYMMDD-HHMMSS.zip"
```

4. Read the PASS, WARN and FAIL lines. Any FAIL means a problem with the recording; paste the lines into the chat.

## Device checks (write results in the chat)

Run these after the first install. Each one is something the build cannot prove.

1. The app installs and opens.
2. Record 10 seconds while walking slowly. The session shows in Sessions with about 10 s and 30 to 60 MB.
3. Copy the zip to the PC (Part 3). Run `check_session.py`. No FAIL.
4. Record 60 seconds. Note the phone's warmth and any dropped-frame gaps.
5. Lock the phone during a recording. The session ends with `ended_reason: "interrupted"`, and `check_session.py` still passes.
6. Send one phone screenshot of the capture screen while tracking.
