# Reading Tamil and Hindi bills, measured

27 December 2026, the real page in desktop Chrome, tesseract.js 5.1.1 with its Tamil, Hindi and English data.

| Bill | Charge rows with quantity, rate and amount all right |
|---|---|
| Sample photo, Tamil | 10 of 10 |
| Sample photo, Hindi | 10 of 10 |
| Second layout, Tamil, flat | 6 of 6 |
| Second layout, Tamil, tilted 0.6 degrees and blurred | 6 of 6 |
| Second layout, Hindi, flat | 6 of 6 |
| Second layout, Hindi, tilted 0.6 degrees and blurred | 6 of 6 |

The stated total and the insurance payment were read correctly on all four runs of the second layout.

## What this does not show

- Every bill was drawn by a computer in one font (Noto Sans or the browser's serif fallback). None was a real hospital bill or a phone photo. Creased paper, dot-matrix print and shadows will do worse.
- The sample photos were used while building the reader. The second layout was not, but one small clean-up followed it.
- Words are read less well than numbers. On the blurred Hindi bill, "X-ray" was not recognised and the bill number was misread.
- The first reading alone dropped the digit 1 on the Hindi bill (165,000 became 65,000). That is why numbers are now taken from a second reading with the English reader.
- The glossary was written without review by a hospital billing clerk or a native-speaking reviewer. It needs one.
