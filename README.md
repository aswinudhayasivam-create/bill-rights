# Bill Rights

Read the bill before you pay it. Bill Rights audits an itemised Indian hospital bill in the browser and drafts the letter that questions it.

**Status:** in progress. Built for Rack It Up 2026.

## What it does

1. You give it a bill: a photo, pasted text, or typed lines.
2. It rebuilds the bill as an editable table and audits it:
   - the lines against the stated total
   - the same charge repeated at the same amount
   - lines that do not multiply out (qty x rate vs amount)
   - items billed separately inside a package rate
   - charges above the NPPA ceiling price for cardiac stents and knee implants
   - notified devices with no ceiling, where the hospital may add at most 4%
3. It produces a dispute letter addressed to the medical superintendent, citing the ceiling prices and the consumer helpline.

## Who it is for

Anyone handed a hospital bill in India, usually at the worst moment to be doing arithmetic.

## How it runs

Static site. No backend, no account, no analytics. The photo is read on the device with tesseract.js, so the bill never leaves the browser.

```
python3 -m http.server 8000
# then open http://localhost:8000
```

Deployed on Vercel: https://billrights-rho.vercel.app

## Tests

```
node test/engine.test.js
```

## Limits

NPPA ceiling prices cover notified devices and scheduled drugs, not consumables or room rates, so the contestable figure is a floor. A flag is a question to put to the hospital, not a finding of fraud.
