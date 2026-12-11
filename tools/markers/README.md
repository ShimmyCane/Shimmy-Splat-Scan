# Printed marker cards

Printable ArUco cards for checking the phone's scale and drift, and for lining up two or more walks
of the same room. Each card is a 3.0 in marker on a 4.5 in white card, with a 4 in scale bar. The
cards are printed flat and cut out. The laptop finds them in the frames and works out where the camera
was relative to each card.

Status: the card PDF, the detector, the scale check and the walk alignment are built and tested on
synthetic data only. Not yet tried on a real room capture or on Jimmy's printer.

## Make the cards

```bash
python3 tools/markers/make_cards.py markers-letter.pdf
```

- 10 cards (IDs 0 to 9), 2 per US Letter sheet, 5 sheets.
- Print at 100% (Actual size), not Fit to page.
- Measure the 4 in bar with a ruler. If it is not 4 in, do not use the sheet.
- Cut along the dashed lines. Keep the cards flat.

`cards.json` holds the sizes in inches, the dpi (300), the page (`Letter` or `A4`) and the IDs.

## Run on one walk

```bash
python3 tools/markers/detect_cards.py <dataset zip or folder> observations.json
python3 tools/markers/scale_check.py observations.json [tape.json]
```

`tape.json` is optional. Put two cards in one frame, measure the distance between them on the floor,
and record it in inches:

```json
{"pairs": [{"a": 0, "b": 1, "inches": 48}]}
```

The scale check prints the ARKit scale factor, the drift of each card after the correction, and the
tape comparison. Output is in feet and inches. Data stays in metres, because ARKit and the dataset use
metres.

## Line up two or more walks

Each walk has its own ARKit frame: its origin is where it started and its heading is arbitrary. Cards
seen in two walks fix the relation between them.

```bash
python3 tools/markers/align_walks.py alignment.json obs_A.json obs_B.json
python3 tools/markers/merge_walks.py alignment.json merged/ walk_A/ walk_B/
```

- The first walk is the reference. Every other walk must share at least one card with it.
- `align_walks.py` estimates each walk's scale, then a rigid transform for each walk from the cards it
  shares with the reference. It prints the card residuals and any warnings. A card that disagrees with
  the rest is dropped.
- `merge_walks.py` writes one makescan-v1 folder in the reference frame: the frames, the images and the
  sparse points. Walk folders must be in the same order as in `alignment.json`.
- Sightings more than 50 degrees off a card's normal are left out. In tests their error grew with the
  angle, and that error became a scale error and a heading error.

## Tests

```bash
python3 tests/markers-check.py
python3 tests/alignment-check.py
```

`markers-check.py` (21 checks): sizes in the config, each card decodes to its ID at 300 dpi, nothing
printed under the marker, the pose from a projected card (with and without noise), the PDF page count
and size, the printed page decodes with 3.0 in markers, the drift and tape checks, and the
feet-and-inches text.

`alignment-check.py` (15 checks): two synthetic walks in different ARKit frames, with scale errors of
+2 % and -3 %. It detects the cards, aligns the walks, merges them and checks the result against the
truth, including the scale step (without it the walk is about 3 in off), one bad sighting, and walks
that share no card. Tolerances are the project's ±1 inch target, with heading held to 0.5 degrees.
Measured in the last run: walk scales within 0.2 %, position 0.2 in, heading 0.15 degrees.

## What the synthetic tests did not cover

- Real phone frames: motion blur, rolling shutter, lens distortion, lighting, ARKit drift over a walk.
  The synthetic walks have none of these. Expect worse numbers on a phone.
- Walks with no card in common. They are refused, but the chain through a third walk is not built.
- Scale against a tape measure. Still open.

## What the tests found

- OpenCV's ArUco detector does not refine corners by default. Turning on subpixel refinement cut the card
  distance error from about 4 % to about 1 % in the test. It is now on in `markers_lib.detector`.
- Sightings at a steep angle to the card were biased. Median pair ratios for the scale were about 0.5 %
  high. A least-squares fit weighted by baseline removed that bias, and leaving out sightings more than
  50 degrees off the card's normal removed most of the heading error.

## Not done

- Detection on a real phone capture. The synthetic room has no cards in it yet.
- Phone-side ARKit image anchors. Not started. They need Swift, which only the GitHub iOS build compiles.
- Scale accuracy against a tape measure. The ±1 inch target is not checked yet.
- Structure from motion (COLMAP) and a large dot sheet as a scale reference. Planned, not built.

## Graphical scale sheet

```bash
python3 tools/markers/make_scale_sheet.py tools/markers/scale-sheet-letter.pdf
```

`scale-sheet-letter.pdf` is committed: one Letter sheet, landscape. Two high-contrast 2.0 in ArUco markers (IDs 40 and 41, set in `cards.json` under `scale_sheet`) with their centres exactly 8.000 in apart, and a black-and-white inch bar between them for a tape. Print at 100% and measure the bar first; if the centres are not 8 in apart, do not use it. It is also the known object for the first tape-measure check (`convo/convo v1.10.md`).

How the pipeline uses it (`scale_sheet.py`):

- `detect_cards.py` finds the two markers like any card, with the sheet's smaller marker size.
- **Print check:** frames that see both markers give the baseline from the image alone. Printed / image should read about 1.000.
- **Scale:** a frame that sees marker 40 and another that sees marker 41 must put them exactly 8 in apart. That fixes the ARKit scale for the pair. The median over many pairs replaces the card-pair estimate in `scale_check.py` and in `align_walks.py` (the walk scale, which then feeds the alignment and the merge). It needs at least 12 usable frame pairs (frames more than 50 degrees off a marker's normal are skipped); otherwise the card-pair scale is used.
- Walk the camera past the sheet so that the two markers are seen from several places, not only from one spot.
