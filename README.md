# MR Neurography Atlas of the Wrist

A teaching atlas of MR neurography of the wrist that accompanies the review article
"Unlocking the Carpal Tunnel: The Five Keys Framework for MR Neurography and an Interactive Digital Atlas".
It lets a reader who has never seen these sequences scroll through them as on a PACS workstation, with every
structure labelled, an anatomy map of each slice and a 3D reconstruction of the same wrist.

**Open the atlas: <https://jonadabsilva.github.io/mrn-wrist-atlas/>** (a recent desktop or mobile browser; the data load in a few seconds per examination).

**It is a teaching tool. It is not a medical device and must not be used for diagnosis.** The structure labels come from
a semi-automated reconstruction corrected against the images; they have not been verified structure by structure by a
radiologist.

![The atlas: four sequences of one wrist side by side, as on a workstation](screenshot.jpg)

## What it does

- **An opening scene.** The 3D wrist is taken apart layer by layer, from the skin to the median nerve.
- **Nerve strip.** A reformat curved along the median nerve, from the forearm to the palm, stands beside the images:
  dragging on it changes the level, and it gives the cross-sectional area where the nerve is measured.
- **Viewports as on a workstation.** On a computer the atlas opens with T1-TSE and T2-FS-TSE beside the 3D
  reconstruction (on a phone with four sequences). Layouts and links between viewports are under Display. The series bar loads any sequence (also 3D DW-PSIF, DWI b = 800, FA map,
  MD map), the anatomy map of the slice or the 3D reconstruction into the active viewport (yellow frame) with one
  click or tap; on a computer a series can also be dragged onto a viewport. Layouts 1×1, 1×2, 1×3, 2×2, 2×3 and 2×4
  (on an upright phone the columns become rows); double click or double tap enlarges a viewport, and back.
- **Every acquired slice.** PD-FS, STIR and 3D DW-PSIF were acquired as volumes and scroll in steps of 0.5 mm; T1-TSE
  and T2-FS-TSE were acquired every 3.5 mm and follow to the nearest slice. The 3D series can also be shown as means over
  2.5 mm, the slice thickness of the 2D series, which have less noise.
- **Synchronized, or not.** With Sync on (the default) every viewport shows the same slice (by level), zoom and pan,
  with a linked cursor; with Sync off each viewport scrolls, zooms and pans on its own. Cine plays through the slices.
- **Window and level as on any workstation.** With the W/L tool, dragging left and right changes the contrast
  (window width) and up and down the brightness (level); right-drag or Ctrl-drag windows whatever the tool. The
  Brightness and Contrast sliders, the presets Default, Narrow and Wide, and Invert act on the sequence of the active
  viewport. Window and level belong to the sequence, in every viewport that shows it.
- **Overlay text in each viewport.** Series at the top left, examination at the top right, image number and distance
  from the level of the pisiform at the bottom left, window, level and zoom at the bottom right, orientation on the
  edges (palmar, dorsal, radial, ulnar; P, D, R, U on a phone). A measuring tool gives distances in mm.
- **A guide to the wrist on screen.** Five questions, after the Five Keys of the article: one click sets the level, the
  sequences and the zoom. A search box finds a structure by name or abbreviation, each tissue has its own
  switch, two examinations of one wrist open side by side, and a link leads back to the present view.
- **Labels three ways.** Overlaid on any image (filled, with an opacity slider, or as outlines), beside the image as
  the anatomy map, or hidden until asked. Their borders are drawn as smooth curves, not pixel steps (see below). Pointing names a structure; clicking selects it in every viewport and in
  3D and opens its description (what it is, how it looks on each sequence).
- **Look first, then confirm.** "Labels on demand" hides everything until the reader points or clicks.
  "Test yourself" outlines a structure and offers four names, or names a structure to be clicked; the score is kept
  in memory only. Four guided tours: the sequences, the carpal tunnel level by level, the Five Keys, and the pitfalls.
- **Coronal and sagittal reformats, as on a PACS.** Each viewport can show its sequence in the axial, coronal or
  sagittal plane (the plane menu beside its name); MPR (X) puts the active sequence in the three planes side by side.
  The planes are cut from the volumes of the 3D sequences (0.5 mm voxels) with the 3D label map drawn on them;
  T1-TSE and T2-FS-TSE are 2D slices 3.5 mm apart, so their reformats look stepped. Reference lines show where the other
  planes on screen cut a slice (K); a click moves the other planes to that point.
- **3D reconstruction.** Structures by group, the tractography of the nerves, the plane of the current slice, and a
  click that selects a structure and brings the slices to its level. By default the structures are drawn as in a
  dissection: muscles with fibre bundles and pale tendinous parts, tendons, ligaments and retinacula with fine fibres,
  nerves with fascicles, bones with their articular cartilage; the fibres follow the shape of each structure and are
  illustrative, not measured ("Look: plain colours" draws one flat colour per structure).
- **The nerve along its course.** Cross-sectional area, flattening ratio, FA and MD against the distance from the
  pisiform; a click goes to that level.
- **Two examinations of one wrist side by side**, at the same distance from the pisiform.
- **Reference pages** taken from the article: protocol (Table 1), what each sequence is for (Table 2), signal of
  each tissue, the Five Keys checklist, the structured report (Table 3), abbreviations, how the atlas was made and its
  limits, how to cite, licence.

## How to open it

Online (after publication): `https://<owner>.github.io/<repository>/`

On your own computer, from this folder:

```
python3 -m http.server 8000 --directory docs
```

then open <http://localhost:8000>. The page must be served over `https` or from `localhost` (the browser needs
Web Crypto to unpack the data), so opening `docs/index.html` as a file does not work. Any current version of
Chrome, Edge, Firefox or Safari (2023 or later) will do. The 3D reconstruction needs WebGL. The viewer makes no
network request except for its own files.

Mouse, touch and keyboard are listed under **Help** in the viewer. On a phone the controls fit in one row (the rest
under **More**), and the panel (structure, structures, nerve, cases) is a drawer that opens from the button below the
images and closes again.

## The data

- 18 MR neurography examinations of 10 wrists of 8 patients with carpal tunnel syndrome, acquired at 3 T with the
  protocol of Table 1 of the article. Several patients were examined more than once. **There is no examination of a
  healthy wrist.**
- Per examination: eight tiled images (one per sequence or map, all on one grid of 40 axial slices 3.5 mm apart), a ninth
  with the direction of the muscle fibres in the 16 examinations with diffusion directions, the volumes
  of the three 3D sequences (one axial plane every 0.5 mm), the structure labels for each sequence and for the volumes,
  the outline and the measurements of the median nerve at each level, and the surfaces and streamlines of the 3D
  reconstruction.
- Each structure has one outline per slice, drawn from all sequences together. It is carried over to each sequence with
  the small displacement between the sequences, which differ in distortion and in the position of the hand.
  Between the slices it follows the tissue in the 0.5-mm images of the three 3D sequences and is laid onto the edges
  that they show in the axial, coronal and sagittal directions (moved by at most 0.9 mm).
- Borders between two muscles without a visible plane follow the change of fibre direction in the diffusion series, and
  the two examinations of a wrist are read together; where the fibres run alike the border is an estimate.
- The labels come from a semi-automated reconstruction and have not been verified structure by structure by a
  radiologist. The viewer draws their borders as smooth curves: in the browser, the borders between pixel centres
  are placed where a slightly smoothed copy of the label image changes from one structure to the next, and drawn as
  curves. Every pixel centre keeps its structure, so no structure is lost or moved by more than a pixel, and the
  name under the pointer is that of the shape drawn there. Nothing is added to the data for this. Some structures are drawn from anatomy because the images do not resolve them. See "How the atlas
  was made, and its limits" in the viewer, and `DATA_STATEMENT.md`.

### De-identification

`tools/build_public.py` copies into `docs/data` only the fields the viewer needs (a list of allowed fields).
Participant codes, internal examination codes, dates, review notes, registration and inventory tables and all free
text of the internal pipeline stay out. Metadata segments are removed from the JPEG files and the label images are
re-encoded without metadata. Examinations are named "Patient 3, left wrist, examination 2 (17 months later)": the
number of the examination and the months since the first examination of that patient are kept, nothing else about
the patient. Patient 1 and Patient 2 are the patients of the figures of the article. At the end of every build the
script opens every file of `docs/` and searches it for internal codes, participant codes and date-like strings; the
build fails if it finds one.

### How the data are packed, and what that does and does not do

Every file in `docs/data` is compressed (text only) and encrypted with AES-256-GCM, and the viewer decrypts it in
the browser with Web Crypto. A packed file cannot be opened in an image viewer, browsed in the repository, indexed
by an image search engine or hot-linked from another page.

**There is no passphrase. The key ships with the viewer (`docs/key.js`). Packing is therefore a deterrent, not
access control:** anyone who can open the atlas can, with some effort, also unpack the images. Do not publish
anything here that must stay secret.

## How to rebuild

The build needs the internal source folder and two private files that are not part of this repository
(`tools/private_build.json`, which says which examinations are shown in the article, and the table
`tools/private_case_map.json`, which the build writes). Requirements: Python 3.9 or later with `numpy`, `pillow`
and `cryptography`.

```
python3 tools/build_public.py /path/to/source/data            # packed build into docs/data, then the privacy check
python3 tools/build_public.py /path/to/source/data --plain    # unpacked build: ordinary .jpg, .png and .json files
python3 tools/build_public.py /path/to/source/data --check    # only the privacy check of docs/
python3 tools/make_plain.py /path/to/preview --source /path/to/source/data   # unpacked variant for a private preview
```

`tools/make_plain.py OUT` copies the viewer to `OUT/docs` without the Content-Security-Policy, with three.js and
OrbitControls taken from public CDNs (cdnjs and jsDelivr) instead of `docs/vendor`, and builds the unpacked data into
`OUT/docs/data` (`build_public.py --plain --docs OUT/docs`, with its privacy check). The packed site is not touched.
The result holds ordinary images: keep it private.

Other options: `--new-key` makes a new key (otherwise the key of `docs/key.js` is kept, so that unchanged files stay
byte-identical between builds), `--keep-unconfirmed` keeps the outlines of the median nerve that the internal check
set aside.

All teaching text is in `docs/content.json`. Wording can be corrected there without touching code or rebuilding.

Browser test (headless Chrome through Playwright, `pip install playwright`):

```
python3 -m http.server 8791 --directory docs &
python3 tools/render3d_test.py --port 8791 --shots shots
```

The test also runs the viewer as a phone (390 × 844 and 844 × 390, touch) and writes at most 20 small screenshots.

## Quality assurance of the labels

Open the atlas with `?qa` (for example `https://jonadabsilva.github.io/mrn-wrist-atlas/?qa`) to correct the labels by
hand. A QA bar appears under the toolbar: Brush (B), Eraser (U) and Pick (J) act with the left button, on any viewport,
sequence and plane (right-drag still windows, the wheel still scrolls); the structure to paint, the brush radius, and
whether an axial edit applies to the map of that sequence only or to all sequences. Undo and redo (Ctrl+Z,
Ctrl+Shift+Z). Each slice can be marked as reviewed (Shift+R) or to be redone (Shift+F) and given a note. Nothing is
sent anywhere: edits, statuses and notes are kept in that browser and exported as one file (Export), which another
browser can import to continue. Coronal and sagittal edits change the 3D label map.

The authors bring a review into the source data with

```
python3 tools/qa_import.py atlas-qa-<reviewer>-<date>.json /path/to/source/data --master /path/to/3d/maps
```

which writes the edited pixels into the label maps, the statuses and notes into `qa_review.json` and an audit trail
into `qa_log.json` beside the data (not published), says whether the median nerve of T2-FS-TSE changed (the areas of
the article are read on it), and keeps a copy of the file. Then the 3D surfaces are rebuilt and the atlas is built and
published as usual. Keep every review file: after an automatic rebuild of the label maps, import them again, oldest
first.

## How it is published

The site is served by GitHub Pages from the folder `/docs` of the branch `main` of
<https://github.com/jonadabsilva/mrn-wrist-atlas>. The files needed to rebuild the data (`tools/private_build.json`, `tools/private_case_map.json` and the
internal source folder) are not in the repository (`.gitignore`).

The site is about 290 MB (the largest file is under 8 MB), within the limits of GitHub and GitHub Pages. Every
rebuild that changes the data adds to the history of the repository; do not use Git LFS, because GitHub Pages does
not serve LFS files.

## How to cite

Please cite the article that the atlas accompanies (in preparation; journal and DOI will be added here and in
`CITATION.cff`) and, for the atlas itself, this repository: MR Neurography Atlas of the Wrist, version 1.0,
<https://github.com/jonadabsilva/mrn-wrist-atlas>.

## Licences

- Code (`docs/*.html`, `docs/*.css`, `docs/js`, `tools`): MIT, see `LICENSE`.
- Images and reconstructions (`docs/data`, `screenshot.jpg`): no licence is granted yet; all rights reserved by the
  authors, who propose CC BY-NC-ND 4.0 and will confirm a licence when the article is published (`LICENSE-DATA.md`).
  Viewing the atlas online is welcome.
- three.js r128 and OrbitControls in `docs/vendor`: MIT, © three.js authors, see `docs/vendor/LICENSE-three.txt`.
