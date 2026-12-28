# Bill Rights

Read the bill before you pay it. Bill Rights audits an itemised Indian hospital bill in the browser and drafts the letter that questions it.

**Live:** https://billrights-rho.vercel.app
**Built:** December 2026.

## What it does

1. You give it a bill: a photo, pasted text, or typed lines. Printed bills are read in English, Tamil and Hindi.
2. It rebuilds the bill as an editable table you can correct, and audits it:
   - the lines against the stated total
   - the same charge repeated at the same amount. A medicine or consumable line that repeats is a separate dose or piece, and is flagged only when the same numbered row is printed twice
   - lines that do not multiply out (qty x rate vs amount)
   - items billed separately inside a package rate
   - charges above the NPPA ceiling price for cardiac stents and for the notified components of knee implants, the two families this build holds a ceiling for
   - coronary stent lines that do not show the type, brand, manufacturer and batch number NPPA requires
   - bills, or sections of a bill, that print only a total, where the itemised bill has to be asked for
   - devices with no fixed ceiling price, where the invoice, the MRP sticker and the trade margin need checking
3. It produces a dispute letter to the medical superintendent, citing the ceiling prices, NPPA for a device price, the State's clinical establishments law (the central Act where the State has adopted it) and the consumer helpline.
4. It saves one PDF, made in the browser, with the flagged lines, the price orders relied on and the letter, to attach to a complaint.

Every flag shows the amount in question and the rule it comes from. Nothing is sent anywhere: the letter is copied or printed from your own browser.

## Who it is for

Anyone handed a hospital bill in India, usually at the worst possible moment to be doing arithmetic.

## How it runs

Static site. No backend, no account, no analytics. The photo is read on the device with tesseract.js, so the bill never leaves the browser.

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Files: `index.html`, `styles.css`, `app.js` (UI, OCR, letter output), `engine.js` (parsing and audit rules, no DOM), `lang.js` (Tamil and Hindi bill words), `classifier.js` (the line classifier and suggestions), `export.js` (the complaint PDF), `fonts/` (Anek Latin, SIL Open Font License, served from the site itself), `data/prices.js` (ceiling prices), `demo-bill.js` (the synthetic sample bill), `test/engine.test.js`.

The audit itself is a rule engine, not a language model, so the same bill gives the same answer every time. The model never decides a flag: the rules read only the bill's own wording and what the family confirmed, and a test checks that no reading by the model changes the audit. The one model in the app names each line: `classifier.js` embeds the line and the category examples with all-MiniLM-L6-v2 (transformers.js, in the browser) and returns a category with a confidence. A row under 60% is marked for the reader to check. Where a line is unclear, such as a brand name that does not say drug eluting or bare metal, the model suggests what it means and shows the closest name it knows. The family confirms or corrects it from the sticker or discharge summary, and only then does a ceiling apply, because the two ceilings are far apart. A type printed on the bill outranks any answer. If the model cannot be downloaded, a keyword reader takes over, says so, and its confidence stays below that line.

**Suggestions, measured:** on the 32 lines in `docs/stent-lines.json`, none of which is in the reference list word for word, the model suggested the right stent type (or "not a stent") for 22, a wrong one for none, and made no suggestion for 10. I wrote that set myself, and one fix was made after a wrong suggestion on a line that is now in it, so it is a check on the method, not a benchmark. Method and misses: `docs/classifier-accuracy.md`.

**Tamil and Hindi:** `lang.js` is a fixed glossary, not a translator. It turns the terms it knows into the English ones the rules read and keeps the printed words on the line, so the hospital can recognise it. A photo is read twice, once for the words and once for the numbers, because the Tamil and Hindi readers drop digits. It has been tested on bills drawn for the purpose, not on real hospital bills: see `docs/tamil-hindi-reading.md`.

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

128 tests, covering parsing (subtotals, section totals, payments, tax rows, page furniture, credits in brackets, HSN codes, the address case below), each audit rule, repeated doses and re-prints, Tamil and Hindi bills, the stent details check, the letter and the complaint file.

The letter and the contestable total are held until the family confirms the parsed rows against the paper. That holds for every bill that is read or typed in, including one whose rows add up, because a digit can be misread and still add up. The sample bills are complete as written, so they open already confirmed. A photo-read bill shows Not counted yet until someone checks every row, so a misread row cannot become a charge the app asserts.

## Limits

- A medicine row re-printed without row numbers cannot be told from a second dose, so it is not flagged. The app does not know how many doses were given: the ward's medicine chart does.
- A bill that prints only section totals cannot be audited. The app says so and asks for the itemised bill.
- A Tamil or Hindi word that is not in the glossary stays as printed, and no rule recognises it. The letter is in English. Handwriting is not read.
- The stent details check reports what it could not find on the line as read. A photo can lose small print, so check the paper and the sticker first. A word it does not know is taken as the brand rather than reported missing.
- The audit only checks what is on the page. Whether a procedure was necessary, whether a room rent respects a state cap, or whether a consumable rate is fair cannot be told from a bill, and Bill Rights does not pretend otherwise.
- **Which device ceilings this build holds, and which it does not.** This build holds ceiling prices for two device families: coronary stents, and the notified components of knee implants for knee replacement systems. Those are not the only devices NPPA has fixed a ceiling for. It fixed a ceiling for condoms in the order of 5 November 2013 (S.O. 3348(E), Rs 6.56 a condom) and for IUDs containing copper, such as Copper T, in the order of 15 September 2014 (S.O. 2349(E), Rs 351.41 each). This build holds neither figure, so a condom or an IUD line is not checked against a ceiling and gets no ceiling flag; that is a gap, not a finding that the price is fair. The rest of NPPA's device list is trade margin rationalisation (oxygen concentrators, pulse oximeters, blood pressure monitors, nebulizers, digital thermometers, glucometers), where the app asks for the invoice, the MRP sticker and the batch instead of quoting a ceiling. Sources: http://nppa.gov.in/en/3348e and http://nppa.gov.in/en/2349e, and http://nppa.gov.in/en/medicaldevices-2, read 29 December 2026.

Ceiling prices are the NPPA prices revised from 1 April 2026, and the knee ceilings first notified in 2017, later revised, and kept in force to 15 January 2027 by the order of 13 November 2026 (S.O. 6222(E)). They cover the devices in `data/prices.js`: coronary stents, and knee implant components, and no other device family. NPPA fixes the knee ceilings component by component, so a whole-implant line asks for the component-wise break-up instead of accusing anyone, and a stent in another duct (biliary, ureteric) or a hip component is never priced against a coronary or knee ceiling. No scheduled-drug ceilings are included yet, and nothing here covers consumables or room rates, so the contestable figure is a floor, not a total.
- For a device with no notified ceiling the app does not assert a margin figure: two reviewers disagreed about whether a 4% hospital margin applies beyond the devices named in NPPA's trade margin orders, so the flag asks for the invoice, the MRP sticker and the batch number and lets the paper answer.
- Ceilings are exclusive of GST. GST on these devices is 5% (CBIC notification 9/2025-CT(R) from 22 September 2025), so a bill is only flagged when the line is above the ceiling plus 5%; a stent at the ceiling with 5% GST is left alone.
- A flag is a question to put to the hospital, not a finding of fraud. For anything unresolved, the National Consumer Helpline is 1915.
- A bill that prints CGST and SGST rows, subtotals, section totals, page numbers, header fields such as admission and discharge dates, or money already received is handled: tax rows are counted once, header fields and subtotals are not read as charges, and a payment, a deposit or a credit printed as `-1,500.00` or `(1,500.00)` comes off the total.
- Reading a photo is best effort. OCR misreads digits, and address, phone and GSTIN lines have been seen read as charges, so those are now recognised and skipped; the parsed table is editable because a wrong line has to be correctable by hand. The app tells you how many lines it read and asks you to check them against the paper before relying on the audit.

## Sample bill

The "sample bill" buttons load a synthetic bill generated in the browser (`demo-bill.js`). No real patient data is used anywhere in this project.
