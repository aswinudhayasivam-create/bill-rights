/* Draws a synthetic, clearly fictional hospital bill onto a canvas so the photo
   reader can be demonstrated without anyone's real document. */
(function (G) {
  const ROWS = [
    ["Room charge - Deluxe (3 days)", "3", "4,500.00", "13,500.00"],
    ["Nursing care (3 days)", "3", "800.00", "2,400.00"],
    ["Nursing care (3 days)", "3", "800.00", "2,400.00"],
    ["Cardiologist consultation", "2", "1,000.00", "2,000.00"],
    ["Coronary stent - Drug Eluting (DES)", "1", "165,000.00", "165,000.00"],
    ["Cath lab procedure charges", "1", "45,000.00", "45,000.00"],
    ["Balloon dilatation catheter", "1", "22,000.00", "22,000.00"],
    ["Pharmacy and consumables", "1", "18,450.00", "18,450.00"],
    ["Investigations - Echo, ECG", "1", "5,600.00", "5,600.00"],
    ["Anaesthesia charges", "1", "8,000.00", "8,000.00"]
  ];

  // the same bill as a Tamil and a Hindi hospital would print it
  const NAMES = {
    ta: ["அறை வாடகை (3 நாட்கள்)", "செவிலியர் கட்டணம் (3 நாட்கள்)", "செவிலியர் கட்டணம் (3 நாட்கள்)", "மருத்துவர் ஆலோசனை", "மருந்து பூசிய கரோனரி ஸ்டென்ட்", "அறுவை சிகிச்சை அரங்கு கட்டணம்", "பலூன் வடிகுழாய்", "மருந்துகள்", "இரத்த பரிசோதனை", "மயக்க மருந்து கட்டணம்"],
    hi: ["कमरा किराया (3 दिन)", "नर्सिंग शुल्क (3 दिन)", "नर्सिंग शुल्क (3 दिन)", "डॉक्टर परामर्श", "ड्रग इल्यूटिंग कोरोनरी स्टेंट", "ऑपरेशन थिएटर शुल्क", "बैलून कैथेटर", "दवाइयां", "रक्त जांच", "एनेस्थीसिया शुल्क"]
  };
  const WORDS = {
    en: {
      hospital: "Sunrise Multispeciality Hospital", billNo: "Bill No", date: "Date", patient: "Patient: R. Kumar",
      stay: "Admitted: 29/11/2026    Discharged: 02/12/2026", heads: ["PARTICULARS", "QTY", "RATE", "AMOUNT"], total: "TOTAL"
    },
    ta: {
      hospital: "சன்ரைஸ் மருத்துவமனை", billNo: "பில் எண்", date: "தேதி", patient: "நோயாளி பெயர்: குமார்",
      stay: "அனுமதி தேதி: 29/11/2026", heads: ["விவரம்", "அளவு", "விலை", "தொகை"], total: "மொத்த தொகை"
    },
    hi: {
      hospital: "सनराइज अस्पताल", billNo: "बिल संख्या", date: "दिनांक", patient: "रोगी का नाम: कुमार",
      stay: "भर्ती दिनांक: 29/11/2026", heads: ["विवरण", "मात्रा", "दर", "राशि"], total: "कुल योग"
    }
  };

  // Tamil and Devanagari are drawn from the fonts the page ships. A canvas uses
  // whatever the browser has loaded, so the font is asked for by name first, or
  // the sample comes out in empty boxes on a device with no Tamil font.
  const FONT_LOADS = [
    '400 21px "Noto Sans Tamil"',
    '700 40px "Noto Sans Tamil"',
    '400 21px "Noto Sans Devanagari"',
    '700 40px "Noto Sans Devanagari"'
  ];
  const SAMPLE_TEXT = "அறை வாடகை ஸ்டென்ட் कमरा किराया स्टेंट";

  function ready() {
    if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
    return Promise.all(FONT_LOADS.map(f => document.fonts.load(f, SAMPLE_TEXT).catch(() => null)))
      .then(() => document.fonts.ready)
      .catch(() => null);
  }

  function draw(canvas, lang) {
    const L = WORDS[lang] || WORDS.en;
    const rows = NAMES[lang] ? ROWS.map((r, i) => [NAMES[lang][i], ...r.slice(1)]) : ROWS;
    const english = L === WORDS.en;
    const W = 1240, H = 1600;
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext("2d");

    c.fillStyle = "#f4f1ea";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#ffffff";
    c.fillRect(28, 28, W - 56, H - 56);
    c.strokeStyle = "#d8d2c4";
    c.lineWidth = 2;
    c.strokeRect(28, 28, W - 56, H - 56);

    c.fillStyle = "#14161a";
    c.font = "bold 40px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Georgia, serif";
    c.fillText(L.hospital, 72, 118);
    c.font = "20px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillStyle = "#3d3f44";
    c.fillText("12 Anna Salai, Chennai 600002  ·  Ph 044 4000 1234  ·  GSTIN 33AABCS1429P1ZV", 72, 152);

    c.strokeStyle = "#14161a";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(72, 176);
    c.lineTo(W - 72, 176);
    c.stroke();

    c.fillStyle = "#14161a";
    c.font = "bold 26px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillText("FINAL BILL - ITEMISED STATEMENT", 72, 222);

    c.font = "20px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillStyle = "#3d3f44";
    c.fillText(`${L.billNo}: SMH/2026/118342`, 72, 262);
    c.fillText(`${L.date}: 02/12/2026`, 560, 262);
    c.fillText(L.patient, 72, 296);
    c.fillText("IP No: 2026/4471", 560, 296);
    c.fillText(L.stay, 72, 330);

    const top = 380, rowH = 52, left = 72, right = W - 72;
    const colCharge = left + 16, colQty = left + 720, colRate = left + 840, colAmt = right - 16;

    c.fillStyle = "#efeade";
    c.fillRect(left, top, right - left, rowH);
    c.fillStyle = "#14161a";
    c.font = "bold 19px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillText(L.heads[0], colCharge, top + 34);
    c.fillText(L.heads[1], colQty, top + 34);
    c.textAlign = "right";
    c.fillText(L.heads[2], colRate + 100, top + 34);
    c.fillText(L.heads[3], colAmt, top + 34);
    c.textAlign = "left";

    c.font = "21px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    rows.forEach((r, i) => {
      const y = top + rowH * (i + 1);
      if (i % 2 === 1) {
        c.fillStyle = "#faf8f3";
        c.fillRect(left, y, right - left, rowH);
      }
      c.fillStyle = "#14161a";
      c.fillText(r[0], colCharge, y + 35);
      c.fillText(r[1], colQty, y + 35);
      c.textAlign = "right";
      c.fillText(r[2], colRate + 100, y + 35);
      c.fillText(r[3], colAmt, y + 35);
      c.textAlign = "left";
    });

    const totalY = top + rowH * (ROWS.length + 1) + 18;
    c.strokeStyle = "#14161a";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(left, totalY);
    c.lineTo(right, totalY);
    c.stroke();

    c.font = "bold 24px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillText(L.total, colCharge, totalY + 44);
    c.textAlign = "right";
    c.fillText("2,89,350.00", colAmt, totalY + 44);
    c.textAlign = "left";

    c.font = "19px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillStyle = "#3d3f44";
    if (english) c.fillText("Amount in words: Rupees Two Lakh Eighty Nine Thousand Three Hundred Fifty Only", 72, totalY + 96);
    if (english) c.fillText("Payment by UPI or card at the billing counter. Please retain this bill for insurance claims.", 72, totalY + 130);

    c.fillStyle = "#8a8580";
    c.font = "17px \"Noto Sans Tamil\", \"Noto Sans Devanagari\", Helvetica, Arial, sans-serif";
    c.fillText("SAMPLE DOCUMENT - fictional hospital, fictional patient, created for testing a bill reader.", 72, H - 60);

    // a little paper texture and skew so it reads like a phone photo
    c.globalAlpha = 0.05;
    c.fillStyle = "#000";
    for (let i = 0; i < 900; i++) {
      c.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    c.globalAlpha = 1;
  }

  G.DemoBill = { draw, ready };
})(typeof window !== "undefined" ? window : globalThis);
