# Classifier accuracy, measured

How the figure on the page was produced, so it can be checked rather than believed.

- Model: `Xenova/all-MiniLM-L6-v2` (sentence embeddings) through transformers.js, the same file the browser loads, run over the same prototype set in `classifier.js`.
- Test set: 61 charge lines written from Indian hospital bill formats, each with one expected category. **27 of the 61 lines do appear, verbatim, in the prototype lists in `classifier.js`** (checked by normalising case and punctuation). That overlap was missed when this file was first written, and it is why the figure below is withdrawn.
- Scoring: exact category match. One category per line, no partial credit.
- Keyword fallback: the reader used when the model cannot be downloaded.

## Result, on the clean subset

The figure that used to be here, on all 61 lines, is withdrawn. It was measuring a set that repeated the model's own examples.

`docs/lines-clean.json` is the 34 lines left after removing every line that appears in the prototype lists. `docs/bench-clean.js` reproduces these numbers.

| Reader | Correct | Accuracy |
|---|---|---|
| Model | 31 of 34 | 91.2% |
| Keyword fallback | 26 of 34 | 76.5% |

Even this is an upper bound: some of the 34 are near-duplicates of prototype lines rather than exact repeats, and the set was written by the same person who wrote the categories.

## The three misses

| Line | Expected | Model said | Confidence | Effect in the app |
|---|---|---|---|---|
| Coronary angioplasty - PTCA | procedure | coronaryStentBMS | 0.50 | Below the 60% line: marked for checking, and no ceiling is applied |
| Laparoscopic cholecystectomy | procedure | investigation | 0.71 | Marked as an investigation; no price rule depends on that |
| Total knee replacement | procedure | kneeComponent | 1.00 | The app treats a line with "replacement" in it as a procedure, so no knee-component question is raised |

## Suggestions for unclear lines

`suggest()` in `classifier.js` compares an unclear line with a short list of known names and proposes the nearest one's type. A person confirms it. It is not part of the figures above, which were run again after it was added and did not change.

`docs/stent-lines.json` holds 32 lines, none of them in the reference list word for word: newer models, misread letters, and things that are not stents.

| Reader | Right | Wrong | No suggestion |
|---|---|---|---|
| Model | 22 | 0 | 10 |
| Built-in list, used when the model cannot load | 15 | 0 | 17 |

- The 10 with no suggestion: Xlence Alpme, Evermine 50, Driver MX2, Angioseal closure, Monocef, Tegaderm, Radifocus introducer, Omnipaque contrast, Biomedical waste, Linen charges.
- The similarity cut-off (0.55) was set before the first run. The first run was 28 lines: 17 right, 0 wrong, 11 none.
- A later line, "Pro Kinetic stent", was then suggested wrongly as drug eluting, because the word "stent" matched a listed name. The word is now left out of the comparison, and that line and three like it were added. So the 32 are not a clean held-out set.
- The built-in list also had one wrong answer on the first run (Coroflex Blue Neo), fixed the same way.
- The types in the reference list are the author's general knowledge of these products, not taken from an NPPA list. That is one more reason the sticker decides.

## Limits of this measurement

- 61 lines, one domain, one label each, written by the person who wrote the categories. It is a method check, not a benchmark, and it says nothing about the photo reader's accuracy on a real bill.
- Accuracy on lines from a hospital that uses different wording is unknown.
- Confidence is a softmax over categories, not a calibrated probability.

## Reproduce

```
npm i @xenova/transformers@2.17.2
node bench.js   # reads lines.json, prints both accuracies and every miss
node bench-stents.js   # reads stent-lines.json, prints the suggestions
```

## Test set

| Line | Expected category |
|---|---|
| Room charge - Deluxe (3 days) | room |
| Room Rent - Private Ward | room |
| ICU charges per day | room |
| Bed charges (Twin sharing) | room |
| Nursing care (3 days) | nursing |
| Nursing charges | nursing |
| Nursing service 24 hrs | nursing |
| Cardiologist consultation | consultation |
| Consultation - General Medicine | consultation |
| Doctor visit charges | consultation |
| Follow up consultation | consultation |
| Coronary stent - Drug Eluting (DES) | coronaryStentDES |
| Xience Alpine everolimus eluting stent | coronaryStentDES |
| Promus Premier stent | coronaryStentDES |
| BMS stent - cobalt chromium | coronaryStentBMS |
| Coronary stent - bare metal | coronaryStentBMS |
| Knee femoral component | kneeComponent |
| Tibial tray with insert | kneeComponent |
| Patellar button | kneeComponent |
| Attune knee system | kneeComponent |
| Hip stem - femoral | hipImplant |
| Acetabular cup with liner | hipImplant |
| Permanent pacemaker - dual chamber | otherDevice |
| Mechanical heart valve | otherDevice |
| Intraocular lens - foldable | otherDevice |
| IVC filter | otherDevice |
| Ureteric stent - double J | otherDevice |
| Orthopaedic plate and screws | otherDevice |
| Complete blood count | investigation |
| Total leucocyte count | investigation |
| ECG - 12 lead | investigation |
| 2D Echocardiogram | investigation |
| CT scan - abdomen | investigation |
| MRI brain - plain | investigation |
| Urine culture and sensitivity | investigation |
| Liver function test | investigation |
| Chest X-ray PA view | investigation |
| Biopsy - histopathology | investigation |
| Pharmacy and consumables | pharmacy |
| Injection - ceftriaxone 1g | pharmacy |
| IV fluids - NS 500ml | pharmacy |
| Tab Pantoprazole 40mg | pharmacy |
| Cath lab procedure charges | procedure |
| Operation theatre charges | procedure |
| Anaesthesia charges | procedure |
| Coronary angioplasty - PTCA | procedure |
| Laparoscopic cholecystectomy | procedure |
| Surgical gloves and syringes | consumable |
| Dressing material | consumable |
| Disposable drapes | consumable |
| Package - laparoscopic cholecystectomy (3 days) | package |
| Surgical package rate | package |
| Ambulance charges | other |
| Diet charges | other |
| Attendant charges | other |
| Total knee replacement | procedure |
| Total Protein | investigation |
| Paid parking | other |
| return visit | consultation |
| Pharmacy Return | pharmacy |
| Room rent discount | room |
