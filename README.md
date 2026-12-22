# Copycat

Copycat matches your facial expressions and hand signs to **20 animated cat reactions**. It works offline in your browser with a webcam, photo or video.

![Copycat detects a peace sign in a sample photo and shows a ginger kitten making the same sign.](docs/preview.png)

## Start

1. [Download the project ZIP](https://github.com/Manideep9900/CopyCat/archive/refs/heads/main.zip) and extract it.
2. Open **Copycat.html** in Chrome or Edge on your computer. The file works on its own, with no installation or server.
3. Click **Start camera**, allow camera access and hold up a peace sign beside your face.

**Try it without a webcam.** Click **Open file** and choose [peace-sign.png](docs/peace-sign.png) from the extracted `docs` folder. This is the AI-generated photo used in the preview above.

You can also drop a photo or video onto the camera panel. Copycat supports JPG, PNG, WebP and AVIF images. MP4, MOV and WebM playback depends on the browser's codecs. Videos loop silently.

## What the cat copies

![Five cat reactions, from left to right — Shhh, Tongue out, Call me, Rock on and Paws up.](docs/reactions.png)

| Cat | What to do |
|---|---|
| Curious | Relax your face. Move or tilt a little and the frame follows you. |
| Shhh | Hold one index finger vertically against the centre of your lips. |
| Tongue out | Open your mouth wide, with or without your tongue out. |
| Call me | Extend your thumb and pinky and curl the other three fingers. |
| Peace | Raise your index and middle fingers in a V. |
| Big smile | Give the camera a big grin. |
| Wink | Close one eye while keeping the other open. |
| Thumbs up | Make a fist with your thumb pointing up. |
| High five | Show one open palm. |
| Sleepy | Close both eyes for about half a second. |
| Kiss | Pucker your lips. |
| Rock on | Extend your index finger and pinky together. |
| Head tilt | Tilt your head toward either shoulder. |
| Okay | Touch your thumb and index finger and extend the remaining three fingers. |
| Surprise | Lift your eyebrows and widen your eyes. |
| Paws up | Show both open palms. |
| Thumbs down | Make a fist with your thumb pointing down. |
| Frown | Pull both corners of your mouth down. |
| Point up | Raise an index finger beside your face. |
| Fist bump | Close your hand and tuck in your thumb. |

Copycat tracks one face and up to two hands. A recognized hand sign has priority. Mouth opening triggers the licking animation. Try blinking while holding up a peace sign, or opening your mouth during a thumbs up. The app switches between 44 original cat images across the 20 poses.

## Controls

- **Reactions** lets you preview each cat and learn its gesture. The filters change the preview list. All gestures remain active. Tracking resumes automatically after a two-second preview.
- **Pop out** opens a separate square cat window. **Enlarge** gives the cat more space while keeping a small camera panel.
- **Settings** controls mirroring, hand outlines, head movement, animation and the active camera. The app only saves display preferences in browser storage.
- **Photo** starts a three-second countdown on the webcam. For a local file it saves immediately. The PNG includes your image beside the cat.
- **Record** saves a silent side-by-side clip in a supported browser. Press again to finish or let it stop at 30 seconds. The browser downloads a WebM or MP4. Keep the app visible and finish recording before closing the tab.
- **Stop** releases the camera or closes the selected file. The arrow keys preview cats. Escape dismisses a dialog, a preview or the enlarged view, then stops tracking if pressed again.

## Troubleshooting

Keep your face well lit, and leave space around your fingers. Hold the sign still for a moment. Small, cropped, overlapping or fast-moving hands are harder to track. Detection is limited to the listed poses.

If the camera is unavailable, open the saved file directly in Chrome or Edge, close other webcam apps, and check the browser's site controls. If the tracker cannot start, check that your browser supports WebGL 2, WebAssembly SIMD and gzip decompression. The gallery is still available without a camera.

## Privacy

All camera frames, landmarks and selected files are processed in your browser. The app requests video only, makes no internet requests and uses no account. It writes a photo or clip only when you use a save control. The supplied reference screenshots are excluded from this project.

## Editing and verification

The ready-to-use HTML file includes its own assets. To change the project, edit the source files and rebuild. The build script and tests use Node.js 18 or newer and have no npm dependencies.

```sh
node build.cjs
node --test tests/gestures.test.cjs tests/package.test.cjs
```

- `src/index.html` is a build template. Launch the generated `Copycat.html` at the root.
- `src/app.css` and `src/app.js` contain the interface, animation, camera lifecycle, file support and local captures.
- `src/gestures.js` contains the pose catalog, feature measurements and timing thresholds. `src/runtime.js` runs the face and hand models in a worker, with a main-thread fallback.
- `assets/` contains the 2×2 WebP sheets, font and font license. The images were generated with OpenAI's built-in image generation tool. `assets/Artwork.txt` and `assets/Frames.txt` contain the prompts.
- `vendor/` contains the offline MediaPipe runtime, model bundles, source links and license. See [Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) and [Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) for the underlying detector interfaces.
- `tests/` contains synthetic landmark tests and packaging checks. The tests include hand orientations and sizes, pose priority, blink timing, tracking gaps, asset coverage and offline bundling.

