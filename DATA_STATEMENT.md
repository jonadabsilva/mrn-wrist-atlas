# Data statement

## Ethics approval and consent

The examinations are shown de-identified. The ethics committee, the approval number and the scope of the patients'
consent will be added by the authors, as in the article.

## What the data are

MR neurography examinations of the wrist at 3 T (protocol: Table 1 of the article): 18 examinations of 10 wrists of
8 patients with carpal tunnel syndrome. There is no examination of a healthy wrist.
All patients are women, aged 43 to 75 years at the first examination (median 50).

For each examination the atlas holds eight image series on one slice grid (a ninth, the direction of the muscle
fibres, in the 16 examinations with diffusion directions), the volumes of the three 3D sequences, label images, the
outline and measurements of the median nerve, and a 3D reconstruction. The images show the distal forearm, the
wrist and the hand to the proximal phalanges. The 3D reconstruction includes the skin surface of that region.

## What was removed

- Names, identifiers and participant codes; internal codes of the examinations.
- Every date: dates of examination, of processing and of review.
- Places and scanner or site identifiers. The scanner model and field strength are given as in the article.
- Metadata of the image files (the JPEG files keep only their image data; the label images are re-encoded).
- All free text of the internal pipeline: review notes and reviewer names, reasons for setting outlines aside,
  registration and inventory tables, notes on how each structure was drawn, and the readings of the thenar motor
  branch from the study database.

The public files are written from a list of allowed fields, so a field that is not on the list cannot pass. Every
build ends with a search of all public files for internal codes, participant codes and date-like strings.

## What was kept about the patients

- A patient number (1 to 8). Patients 1 and 2 are the patients of the figures of the article; the others are
  numbered in an order that carries no information.
- The side of the wrist, the number of the examination, and the whole months since the first examination of that
  patient. This lets a reader compare two examinations of the same wrist.
- Whether an examination was made before or after carpal tunnel release.
- Nothing else: no age, no sex per patient, no clinical findings, no other treatment.

## Remaining risk

The images show anatomy, not faces, and carry no identifier. A person who already holds the original examination of
a patient could recognise it. The months between examinations are a quasi-identifier for someone who knows the
dates of a patient's examinations. If this is not acceptable, the examination intervals can be left out of the
build, or only one examination per wrist can be published.

## Packing

The data files are encrypted with a key that ships with the viewer. This prevents casual opening, indexing and
hot-linking of the images; it is a deterrent, not access control (see README.md).

## Withdrawal

To have an examination removed from the atlas, write to the first author at the address given in the article.
