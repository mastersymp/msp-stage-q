# MSP StageQ

Show playback for macOS and Windows. It plays a cue list of songs and runs DMX-512 lighting on a timeline that follows each song's playhead. It also sends SMPTE LTC locked to each song.

## What it does

- **Cue list.** Has Audio, Light and Stop cues. GO is Space, Panic is Esc, and cues can auto-continue or auto-follow.
- **Edit and Perform.** Perform locks the show while you run it, with a bigger GO, cue list, cue notes and time left. Hold Edit for a second to unlock.
- **Audio cues.** Each one has volume, fade-in, start/end trim, pause/resume, and seeking by clicking the waveform.
- **Automation.** Draw volume, brightness, colour or pan/tilt through a song with points on a line. Right-click the volume line, or use the Automation tab for lights.
- **Lighting cues with a length.** Give a lighting cue a length and it plays looks, chases, effects and automation along its own timeline, no song needed.
- **Lighting timeline per song.** Drop looks on the waveform, each with a fade time. Lights are worked out from the playhead, so seeking or starting mid-song always shows the right look. You can drag markers, nudge them with the arrow keys, or record live: arm ● Rec and press 1-9 while the song plays.
- **Looks (scenes).** A colour wheel and dimmer for the selected fixtures (it mixes RGB, RGBW, CMY and light bars with sections), faders per fixture, plus "Live on stage" while editing. A look only sets the channels you touched, and everything else holds.
- **Patch.** Comes with built-in profiles (Dimmer, RGB, RGBW, D+RGB, RGBWA+UV, a basic 8-channel mover) and custom channel lists. It warns you about address clashes.
- **DMX output:**
  - USB: **DMXking ultraDMX Micro / ultraDMX Pro**, Enttec DMX USB Pro, or any interface that speaks the Enttec Pro protocol
  - Network: **Art-Net** (DMXking eDMX nodes) and **sACN / E1.31**
  - Up to 16 universes, each on its own output (USB and network can be mixed)
  - A constant 40 Hz refresh, plus a 512-channel monitor
- **SMPTE LTC out.** Pick any output on your audio interface and a frame rate (24, 25, 29.97 DF or 30). Each cue has its own start timecode, and the LTC is rendered sample-locked to the song.
- **Grand master and blackout.** Both only touch intensity and colour channels (and a shutter, on lights with no dimmer), so movers don't drop. For lights with plain channels, hazers and relays, tick *Goes dark with Blackout* on the Patch page to have all their channels go to 0 too.
- **Tablet / phone remote.** Settings → Remote control serves a remote page over WiFi or LAN. Scan the QR code on an iPad, Android tablet or phone to get the cue list, GO, stop, pause, panic and the Live buttons. An 8-number pairing code keeps others out.
- **Show files** (`.stageq`, JSON; older `.mspshow` files still open) with undo/redo, plus autosave if the app closes unexpectedly.
- **Stage plots from MSP StageM.** File → Open StageM Plot… brings in a whole stage (drums, risers, speakers, LED walls, the room, trusses and where the lights are) and shows it in the 2D and 3D views. The show's own lights are matched and moved, so cues and looks keep working.
- **Demo show.** Open Demo Show (start screen or File menu) opens a short show with songs, a one-universe rig with moving heads and light bars, and lighting already cued, to try StageQ out. It's built by `node tools/build-demo.mjs` from `demo/`. Demo songs by Omar Symister Music, produced by MasterSym Productions (see `demo/README.md`).
- **Test StageQ.** Help → Test StageQ opens the diagnostic show: one short cue per feature, on on-screen lights or made for the lights in the open show (`renderer/diagnostic/`). `npm run test:diagnostic` runs every cue and checks the DMX and sound; `npm run test:open-diagnostic` checks the menu.

## Install

Download the latest installer from **Releases** (or from the latest *Build installers* run under Actions):

- **Mac:** `MSP-StageQ-x.y.z-mac-x64.dmg` (Intel) or `-arm64.dmg` (Apple Silicon). The app is not notarised yet, so the first launch is blocked. Open **System Settings → Privacy & Security** and click **Open Anyway**.
- **Windows:** `MSP-StageQ-Setup-x.y.z.exe`. SmartScreen may warn you because the app is unsigned. Click **More info → Run anyway**.

USB DMX on Windows needs the FTDI VCP driver, which DMXking and Enttec both link to. On macOS the interface shows up as `/dev/cu.usbserial-…`.

## Develop

```bash
npm install
npm start          # run the app
npm test           # unit tests: DMX packets, LTC encoder/decoder, lighting engine
npm run test:e2e   # end-to-end run of the real app (plays audio, checks Art-Net output)
npm run dist:mac   # build .dmg (on a Mac)
npm run dist:win   # build .exe installer (on Windows)
```

Every push to `main` builds both installers in GitHub Actions and publishes them as a GitHub Release named after the `version` in `package.json`. Bump the version to cut a new release.

**Mac builds.** GitHub rarely has a Mac free by day, so a pull request pushed between 4 AM and 5 PM Jamaica time builds for Windows only. `.github/workflows/mac-builds.yml` builds it for both at about 5:45 PM, 8:15 PM, 11:15 PM or 2:15 AM. If no Mac was free, it tries again at the next time. To build for Mac sooner, run "Build installers" by hand on the branch.

**Test version.** `npm run dist:test` builds "MSP StageQ Test", a separate app that installs beside StageQ, with its own settings and no updates (`tools/test-version.js`). Give a pull request the label `test version` and GitHub builds it for Mac and Windows, without releasing anything.

**Stable and beta.** Every new release is published as a beta (a GitHub pre-release). `channels.json` names the stable version. To make a beta stable, change `stable` to its version and merge to `main`: the same installers become the "latest" release, with no rebuild (`tools/sync-channels.js`).

## Layout

- `main.js`: Electron main process (menus, files, DMX output)
- `src/dmx-output.js`: Enttec Pro, Art-Net and sACN drivers
- `src/dmx-rig.js`: which output each DMX universe goes to
- `src/remote-server.js`: remote control server (web page + WebSocket, pairing code)
- `remote/`: the remote page that tablets and phones open
- `renderer/engine.js`: lighting maths (looks, timelines, fades, grand master)
- `renderer/ltc.js`: SMPTE LTC encoder
- `renderer/audio.js`: Web Audio playback and output channel routing
- `renderer/automation.js`: volume and lighting automation lines (values, scheduling points, editing maths)
- `renderer/colorwheel.js`: which channels make a fixture's colour, and what the colour wheel sends them
- `renderer/perform.js`: Edit / Perform (what works while the show is locked, and the Perform panel)
- `renderer/timeline.js`: waveform and lighting timeline canvas
- `renderer/stage-plot.js`: opens a StageM plot in a show (matches its lights to the show's own)
- `renderer/stage-set.js`, `renderer/set-front.js`, `renderer/set-mesh.js`: the gear and room of a plot, in the 2D view and the 3D view
- `renderer/app.js`: UI
