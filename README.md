# Bill Rights

Read the bill before you pay it. Bill Rights audits an itemised Indian hospital bill in the browser and drafts the letter that questions it.

**Live:** https://billrights-rho.vercel.app
**Built:** December 2026.

## What it does

1. You give it a bill: a photo, pasted text, or typed lines.
2. It rebuilds the bill as an editable table you can correct, and audits it:
   - the lines against the stated total
   - the same charge repeated at the same amount
   - lines that do not multiply out (qty x rate vs amount)
   - items billed separately inside a package rate
   - charges above the NPPA ceiling price for cardiac stents and for the notified components of knee implants
   - devices with no fixed ceiling price, where the invoice, the MRP sticker and the trade margin need checking
3. It produces a dispute letter to the medical superintendent, citing the ceiling prices, NPPA for a device price, the State's clinical establishments law (the central Act where the State has adopted it) and the consumer helpline.

Every flag shows the amount in question and the rule it comes from. Nothing is sent anywhere: the letter is copied or printed from your own browser.

## Who it is for

Anyone handed a hospital bill in India, usually at the worst possible moment to be doing arithmetic.

## How it runs

Static site. No backend, no account, no analytics. The photo is read on the device with tesseract.js, so the bill never leaves the browser.

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Files: `index.html`, `styles.css`, `app.js` (UI, OCR, letter output), `engine.js` (parsing and audit rules, no DOM), `classifier.js` (the line classifier), `data/prices.js` (ceiling prices), `demo-bill.js` (the synthetic sample bill), `test/engine.test.js`.

The audit itself is a rule engine, not a language model, so the same bill gives the same answer every time. The one model in the app names each line: `classifier.js` embeds the line and the category examples with all-MiniLM-L6-v2 (transformers.js, in the browser) and returns a category with a confidence. A row under 60% is marked for the reader to check. A confident reading never puts money on a line on its own: when it reads a brand name as a stent but the line does not say drug eluting or bare metal, the app asks which one it is instead of applying either ceiling, because the two ceilings are far apart. If the model cannot be downloaded, a keyword reader takes over, says so, and its confidence stays below that line.

**Accuracy, and what it is not:** the classifier has not been measured on a clean held-out set. On the 34 labelled charge lines in `docs/lines.json` that do not repeat the model's own example lines, it named 31 correctly (91.2%); the keyword fallback named 26 (76.5%). That set is small, I wrote it myself, and it still contains near-duplicates, so it is a check on the method, not a benchmark. An earlier accuracy figure on this page is withdrawn: 27 of the 61 labelled lines appear verbatim in the prototype lists in `classifier.js`, so that set was measuring the examples against themselves. `docs/lines-clean.json` is the subset with those 27 removed and `docs/bench-clean.js` reproduces the numbers above. The three misses are recorded in `docs/classifier-accuracy.md`.


Read the bill before you pay it. Bill Rights audits an itemised Indian hospital bill in the browser and drafts the letter that questions it.

**Live:** https://billrights-rho.vercel.app
**Built:** December 2026.

## What it does

1. You give it a bill: a photo, pasted text, or typed lines.
2. It rebuilds the bill as an editable table you can correct, and audits it:
   - the lines against the stated total
   - the same charge repeated at the same amount
   - lines that do not multiply out (qty x rate vs amount)
   - items billed separately inside a package rate
   - charges above the NPPA ceiling price for cardiac stents and for the notified components of knee implants
   - devices with no fixed ceiling price, where the invoice, the MRP sticker and the trade margin need checking
3. It produces a dispute letter to the medical superintendent, citing the ceiling prices, NPPA for a device price, the State's clinical establishments law (the central Act where the State has adopted it) and the consumer helpline.

Every flag shows the amount in question and the rule it comes from. Nothing is sent anywhere: the letter is copied or printed from your own browser.

## Who it is for

Anyone handed a hospital bill in India, usually at the worst possible moment to be doing arithmetic.

## How it runs

Static site. No backend, no account, no analytics. The photo is read on the device with tesseract.js, so the bill never leaves the browser.

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Files: `index.html`, `styles.css`, `app.js` (UI, OCR, letter output), `engine.js` (parsing and audit rules, no DOM), `classifier.js` (the line classifier), `data/prices.js` (ceiling prices), `demo-bill.js` (the synthetic sample bill), `test/engine.test.js`.

The audit itself is a rule engine, not a language model, so the same bill gives the same answer every time. The one model in the app names each line: `classifier.js` embeds the line and the category examples with all-MiniLM-L6-v2 (transformers.js, in the browser) and returns a category with a confidence. A row under 60% is marked for the reader to check. A confident reading never puts money on a line on its own: when it reads a brand name as a stent but the line does not say drug eluting or bare metal, the app asks which one it is instead of applying either ceiling, because the two ceilings are far apart. If the model cannot be downloaded, a keyword reader takes over, says so, and its confidence stays below that line.

**Accuracy, and what it is not:** the classifier has not been measured on a clean held-out set. On the 34 labelled charge lines in `docs/lines.json` that do not repeat the model's own example lines, it named 31 correctly (91.2%); the keyword fallback named 26 (76.5%). That set is small, I wrote it myself, and it still contains near-duplicates, so it is a check on the method, not a benchmark. An earlier accuracy figure on this page is withdrawn: 27 of the 61 labelled lines appear verbatim in the prototype lists in `classifier.js`, so that set was measuring the examples against themselves. `docs/lines-clean.json` is the subset with those 27 removed and `docs/bench-clean.js` reproduces the numbers above. The three misses are recorded in `docs/classifier-accuracy.md`.

**First load, measured:** on a fresh browser profile at a 390 px phone viewport, from tapping "Sample bill A" to all ten lines named, the first classification took 19 seconds, model download included (measured 25 December 2026). After that the model is cached by the browser. If the download fails or is slow, the keyword fallback keeps the page working. A device line is measured against the ceiling plus the GST a hospital may add, so the excess it reports is the amount actually owed. The reader library is fetched from a CDN the first time a photo is read, so that first read needs a connection; pasted text and typed lines work with no connection at all.

- Knee parts are priced component by component and by material, from the fifteen rows of NPPA's table. If the bill does not name the material, the highest ceiling for that component is used and the flag says so. A "femoral component" is treated as a knee part only when the bill mentions a knee, because it could be a hip part.
- A coronary stent with no type printed is held only to the higher, drug-eluting ceiling, and the flag asks for the type.
- A knee ceiling is not asserted on a bill dated after 15 January 2027, when the order lapses. The app asks you to look up the current order instead.
- A tibial tray is priced on NPPA's tray-with-insert row, because pricing it as a bare tibial component would question a price that is lawful under the tray ceiling.
- A device line is only priced against a ceiling when the line reads as that device. A stent named for another site (biliary, iliac, oesophageal, airway, self-expanding), a PTCA or angioplasty line that mentions a stent, and a drug-eluting balloon are left alone rather than accused.
- Quantities printed as "(2 nos)" or "x2" are read as quantities, and a date written with a month name is not read as a quantity or a rate.
- A payer's approved amount and a section total (TPA approved amount, pharmacy total) are treated as summary rows, not charges.

## Tests

```
node test/engine.test.js
```

75 tests, covering parsing (subtotals, tax rows, page furniture, credits in brackets, HSN codes, the address case below), each audit rule, and the letter.

## Limits

- The audit only checks what is on the page. Whether a procedure was necessary, whether a room rent respects a state cap, or whether a consumable rate is fair cannot be told from a bill, and Bill Rights does not pretend otherwise.
- **Why only two device families have a ceiling.** NPPA fixes ceiling prices for coronary stents and for orthopaedic knee implants for knee replacement systems, and for nothing else. Its own medical devices page lists every notification it has issued, and those are the only two families with a ceiling price; the rest of the device list is trade margin rationalisation (oxygen concentrators, pulse oximeters, blood pressure monitors, nebulizers, digital thermometers, glucometers). So the app quotes a ceiling where a ceiling exists, and asks for the invoice, the MRP sticker and the batch where the device is margin-capped instead. Source: http://nppa.gov.in/en/medicaldevices-2, read 25 December 2026.

Ceiling prices are the NPPA prices revised from 1 April 2026, and the knee ceilings first notified in 2017, later revised, and kept in force to 15 January 2027 by the order of 13 November 2026 (S.O. 6222(E)). They cover the devices in `data/prices.js`: coronary stents, and knee implant components. NPPA fixes the knee ceilings component by component, so a whole-implant line asks for the component-wise break-up instead of accusing anyone, and a stent in another duct (biliary, ureteric) or a hip component is never priced against a coronary or knee ceiling. No scheduled-drug ceilings are included yet, and nothing here covers consumables or room rates, so the contestable figure is a floor, not a total.
- For a device with no notified ceiling the app does not assert a margin figure: two reviewers disagreed about whether a 4% hospital margin applies beyond the devices named in NPPA's trade margin orders, so the flag asks for the invoice, the MRP sticker and the batch number and lets the paper answer.
- Ceilings are exclusive of GST. GST on these devices is 5% (CBIC notification 9/2025-CT(R) from 22 September 2025), so a bill is only flagged when the line is above the ceiling plus 5%; a stent at the ceiling with 5% GST is left alone.
- A flag is a question to put to the hospital, not a finding of fraud. For anything unresolved, the National Consumer Helpline is 1915.
- A bill that prints CGST and SGST rows, subtotals, section totals, page numbers, header fields such as admission and discharge dates, or money already received is handled: tax rows are counted once, header fields and subtotals are not read as charges, and a payment, a deposit or a credit printed as `-1,500.00` or `(1,500.00)` comes off the total.
- Reading a photo is best effort. OCR misreads digits, and address, phone and GSTIN lines have been seen read as charges, so those are now recognised and skipped; the parsed table is editable because a wrong line has to be correctable by hand. The app tells you how many lines it read and asks you to check them against the paper before relying on the audit.

## Sample bill

The "sample bill" buttons load a synthetic bill generated in the browser (`demo-bill.js`). No real patient data is used anywhere in this project.
