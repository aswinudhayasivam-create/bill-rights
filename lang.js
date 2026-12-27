/* Bill Rights - Tamil and Hindi bill words.
   A fixed glossary, not a translator: each printed term maps to the English
   term the rules already read, so a Tamil or Hindi bill goes through exactly
   the same rules as an English one. A word that is not listed is left as it was
   printed. No DOM and no network. Runs in the browser and in node. */
(function (G) {
  // English term, then the ways a bill prints it in Hindi and in Tamil
  const TERMS = [
    // totals and payments
    ["Grand total", "कुल योग", "महायोग", "सकल योग", "कुल बिल राशि", "மொத்த தொகை", "மொத்தத் தொகை", "ஆக மொத்தம்", "மொத்த பில் தொகை"],
    ["Sub total", "उप योग", "उप कुल", "துணை மொத்தம்", "உப மொத்தம்"],
    ["Total", "कुल", "योग", "மொத்தம்", "மொத்த"],
    ["Paid by insurance", "बीमा द्वारा भुगतान", "बीमा कंपनी द्वारा भुगतान", "बीमा से भुगतान", "बीमा भुगतान", "காப்பீடு செலுத்தியது", "காப்பீட்டு நிறுவனம் செலுத்தியது", "காப்பீடு மூலம் செலுத்தியது", "காப்பீடு மூலம் செலுத்தப்பட்டது", "காப்பீட்டு தொகை", "காப்பீட்டுத் தொகை"],
    ["Insurance", "बीमा", "காப்பீடு", "காப்பீட்டு"],
    ["Amount paid", "भुगतान की गई राशि", "भुगतान राशि", "செலுத்திய தொகை", "செலுத்தப்பட்ட தொகை", "கட்டிய தொகை"],
    ["Amount received", "प्राप्त राशि", "பெறப்பட்ட தொகை", "பெற்ற தொகை"],
    ["Paid", "भुगतान", "செலுத்தியது", "செலுத்தப்பட்டது"],
    ["Balance due", "शेष राशि", "बकाया राशि", "बकाया", "देय राशि", "நிலுவை தொகை", "நிலுவைத் தொகை", "நிலுவை", "மீதி தொகை", "மீதித் தொகை", "செலுத்த வேண்டிய தொகை"],
    ["Advance", "अग्रिम राशि", "अग्रिम", "முன்பணம்", "முன் பணம்"],
    ["Deposit", "जमा राशि", "जमा", "வைப்புத் தொகை", "வைப்பு தொகை"],
    ["Discount", "छूट", "रियायत", "தள்ளுபடி", "சலுகை"],
    ["Refund", "वापसी राशि", "धन वापसी", "திருப்பிச் செலுத்தியது", "பணம் திருப்பம்"],
    // header fields
    ["Bill no", "बिल संख्या", "बिल क्रमांक", "बिल नंबर", "बिल नं", "பில் எண்", "ரசீது எண்"],
    ["Patient name", "रोगी का नाम", "मरीज का नाम", "நோயாளி பெயர்", "நோயாளியின் பெயர்"],
    ["Admission date", "भर्ती की तारीख", "भर्ती दिनांक", "भर्ती तिथि", "அனுமதி தேதி", "சேர்க்கை தேதி"],
    ["Discharge date", "छुट्टी की तारीख", "छुट्टी दिनांक", "डिस्चार्ज दिनांक", "डिस्चार्ज तिथि", "வெளியேற்ற தேதி", "டிஸ்சார்ஜ் தேதி"],
    ["Date", "दिनांक", "तारीख", "तिथि", "தேதி", "நாள்:"],
    ["Address", "पता", "முகவரி"],
    ["Phone", "फोन", "दूरभाष", "தொலைபேசி", "போன்"],
    ["Age", "आयु", "उम्र", "வயது"],
    ["Reg no", "पंजीकरण संख्या", "பதிவு எண்"],
    ["Page", "पृष्ठ", "பக்கம்"],
    // stays and people
    ["Room rent", "कमरे का किराया", "कमरा किराया", "कक्ष किराया", "அறை வாடகை"],
    ["Room charges", "कमरा शुल्क", "कक्ष शुल्क", "कमरे का शुल्क", "அறை கட்டணம்", "அறைக் கட்டணம்"],
    ["Room", "कमरा", "कक्ष", "அறை"],
    ["Bed charges", "बिस्तर शुल्क", "बेड शुल्क", "படுக்கை கட்டணம்", "படுக்கைக் கட்டணம்"],
    ["Bed", "बिस्तर", "बेड", "படுக்கை"],
    ["ICU", "आईसीयू", "गहन चिकित्सा कक्ष", "गहन चिकित्सा", "தீவிர சிகிச்சை பிரிவு", "தீவிர சிகிச்சைப் பிரிவு", "ஐசியு", "ஐ.சி.யு"],
    ["Nursing care", "नर्सिंग देखभाल", "नर्सिंग सेवा", "செவிலியர் பராமரிப்பு", "செவிலியர் சேவை"],
    ["Nursing", "नर्सिंग", "செவிலியர்", "நர்சிங்"],
    ["Doctor consultation", "डॉक्टर परामर्श", "चिकित्सक परामर्श", "மருத்துவர் ஆலோசனை", "டாக்டர் ஆலோசனை"],
    ["Consultation", "परामर्श", "ஆலோசனை"],
    ["Doctor", "डॉक्टर", "चिकित्सक", "மருத்துவர்", "டாக்டர்"],
    ["Diet", "भोजन", "आहार", "உணவு"],
    ["Ambulance", "एम्बुलेंस", "एंबुलेंस", "ஆம்புலன்ஸ்"],
    // tests
    ["Complete blood count", "पूर्ण रक्त गणना", "संपूर्ण रक्त गणना", "முழு இரத்த எண்ணிக்கை", "முழு ரத்த எண்ணிக்கை"],
    ["Blood test", "रक्त जांच", "रक्त परीक्षण", "खून की जांच", "இரத்த பரிசோதனை", "இரத்தப் பரிசோதனை", "ரத்த பரிசோதனை", "ரத்தப் பரிசோதனை"],
    ["Investigations", "जांच", "जांचें", "परीक्षण", "பரிசோதனை", "பரிசோதனைகள்", "ஆய்வக பரிசோதனை", "ஆய்வகப் பரிசோதனை"],
    ["X-ray", "एक्स-रे", "एक्सरे", "எக்ஸ்-ரே", "எக்ஸ்ரே"],
    ["ECG", "ईसीजी", "இசிஜி", "ஈசிஜி"],
    ["Echo", "इको", "எக்கோ"],
    ["Scan", "स्कैन", "ஸ்கேன்"],
    ["Protein", "प्रोटीन", "புரதம்"],
    // medicines and consumables
    ["Pharmacy", "फार्मेसी", "औषधालय", "மருந்தகம்", "பார்மசி"],
    ["Medicines", "दवाइयां", "दवाइयाँ", "दवाएं", "दवा", "औषधि", "மருந்துகள்", "மருந்து"],
    ["Injection", "इंजेक्शन", "ஊசி மருந்து", "ஊசி", "இன்ஜெக்ஷன்"],
    ["Tablet", "टैबलेट", "गोली", "गोलियां", "மாத்திரை", "மாத்திரைகள்"],
    ["Capsule", "कैप्सूल", "காப்ஸ்யூல்"],
    ["Syrup", "सिरप", "சிரப்"],
    ["Saline", "सलाइन", "சலைன்"],
    ["Oxygen", "ऑक्सीजन", "ஆக்சிஜன்", "ஆக்ஸிஜன்"],
    ["Consumables", "उपभोग्य सामग्री", "उपभोज्य सामग्री", "நுகர்பொருட்கள்", "நுகர்பொருள்கள்"],
    ["Gloves", "दस्ताने", "கையுறை", "கையுறைகள்"],
    ["Syringe", "सिरिंज", "சிரிஞ்ச்", "சிரிஞ்சு"],
    ["Dressing", "ड्रेसिंग", "मरहम पट्टी", "காயக் கட்டு", "டிரெஸ்ஸிங்"],
    // procedures and devices
    ["Operation theatre", "ऑपरेशन थिएटर", "ऑपरेशन थियेटर", "शल्य कक्ष", "அறுவை சிகிச்சை அரங்கு", "அறுவை சிகிச்சை அரங்கம்", "அறுவை அரங்கு"],
    ["Surgery", "शल्य चिकित्सा", "सर्जरी", "ऑपरेशन", "அறுவை சிகிச்சை"],
    ["Surgeon", "सर्जन", "शल्य चिकित्सक", "அறுவை சிகிச்சை நிபுணர்"],
    ["Anaesthesia", "एनेस्थीसिया", "निश्चेतना", "बेहोशी", "மயக்க மருந்து", "மயக்கவியல்"],
    ["Procedure", "प्रक्रिया", "செயல்முறை"],
    ["Cath lab", "कैथ लैब", "கேத் லேப்"],
    ["Angioplasty", "एंजियोप्लास्टी", "ஆஞ்சியோபிளாஸ்டி"],
    ["Coronary", "कोरोनरी", "கரோனரி", "கொரோனரி"],
    ["Cardiac", "हृदय", "இதய"],
    ["Stent", "स्टेंट", "स्टेन्ट", "ஸ்டென்ட்", "ஸ்டெண்ட்"],
    ["Drug eluting", "ड्रग इल्यूटिंग", "ड्रग एल्यूटिंग", "दवा लेपित", "மருந்து பூசிய", "மருந்து வெளியிடும்"],
    ["Bare metal", "बेयर मेटल", "बिना दवा वाला धातु", "வெற்று உலோக", "பேர் மெட்டல்"],
    ["Balloon", "बैलून", "பலூன்"],
    ["Catheter", "कैथेटर", "வடிகுழாய்", "கதீட்டர்"],
    ["Pacemaker", "पेसमेकर", "பேஸ்மேக்கர்"],
    ["Knee replacement", "घुटना प्रत्यारोपण", "घुटने का प्रत्यारोपण", "முழங்கால் மாற்று", "முழங்கால் மூட்டு மாற்று"],
    ["Knee", "घुटना", "घुटने", "முழங்கால்"],
    ["Hip", "कूल्हा", "कूल्हे", "இடுப்பு"],
    ["Implant", "इम्प्लांट", "प्रत्यारोपण", "உள்வைப்பு"],
    ["Package", "पैकेज", "தொகுப்பு கட்டணம்", "தொகுப்புக் கட்டணம்", "பேக்கேஜ்"],
    // what a stent line has to show
    ["Brand", "ब्रांड", "ब्रांड नाम", "பிராண்ட்", "பிராண்டு"],
    ["Manufacturer", "निर्माता", "உற்பத்தியாளர்", "தயாரிப்பாளர்"],
    ["Batch no", "बैच संख्या", "बैच नंबर", "बैच नं", "தொகுதி எண்", "பேட்ச் எண்"],
    ["Type", "प्रकार", "வகை"],
    // small words
    ["Hospital", "अस्पताल", "चिकित्सालय", "மருத்துவமனை"],
    ["Charges", "शुल्क", "प्रभार", "கட்டணம்", "கட்டணங்கள்"],
    ["days", "दिन", "दिनों", "நாட்கள்", "நாள்"],
    ["and", "और", "एवं", "व", "மற்றும்"],
    ["Rs", "रुपये", "रुपए", "रु", "ரூபாய்", "ரூ"]
  ];

  const INDIC = /[\u0900-\u097F\u0B80-\u0BFF]/;
  const has = s => INDIC.test(String(s || ""));

  // one spelling for a word that can be typed or read several ways: nukta dots
  // dropped, chandrabindu written as anusvara, joiners removed
  const fold = s =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u093C\u200B-\u200D\uFEFF]/g, "")
      .replace(/\u0901/g, "\u0902")
      .normalize("NFC");

  const digits = s =>
    String(s || "")
      .replace(/[\u0966-\u096F]/g, c => String(c.charCodeAt(0) - 0x0966))
      .replace(/[\u0BE6-\u0BEF]/g, c => String(c.charCodeAt(0) - 0x0be6));

  // The reader often takes the Tamil vowel sign that is drawn before its letter
  // for an 8 ("ஆலோச8ன"). A digit in the middle of a Tamil word is never a digit.
  // With a space before it, it is mended only where the next letter cannot begin a
  // Tamil word, so "8 நாள்" (8 days) is left alone.
  const mendTamil = s =>
    String(s || "")
      .replace(/(?<=[\u0B80-\u0BFF])8[^\p{L}\p{M}\p{N}\s]?([\u0B95-\u0BB9])/gu, "$1\u0BC8")
      .replace(/(?<=[\u0B80-\u0BFF]) 8([ணனளழறர])/g, "$1\u0BC8");

  // The Tamil and Hindi readers lose or change digits, and the English reader
  // cannot read the words. So a page is read twice and joined by position: words
  // from the first reading, numbers from the second. Each reading is a list of
  // lines, each line { bbox, words: [{ text, confidence, bbox }] }.
  function mergeReadings(own, english) {
    const across = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    const down = (a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    const letters = w => (w.text.match(/[\u0900-\u097F\u0B80-\u0BFF]/g) || []).length;
    const wide = (a, b) => across(a.bbox, b.bbox) > 0.3 * Math.min(a.bbox.x1 - a.bbox.x0, b.bbox.x1 - b.bbox.x0);
    return (own || [])
      .map(line => {
        const same = (english || []).filter(e => down(e.bbox, line.bbox) > 0.5 * Math.min(e.bbox.y1 - e.bbox.y0, line.bbox.y1 - line.bbox.y0));
        const words = line.words.filter(w => letters(w) >= 3);
        const numbers = same
          .flatMap(e => e.words)
          .filter(w => /\d/.test(w.text) && /^[(\[]?[₹A-Za-z0-9.,:\/%()×-]+$/.test(w.text) && ((w.confidence ?? 100) >= 40 || /^\d[\d,]*\.\d{2}$/.test(w.text)) && !words.some(o => wide(o, w)));
        // what the first reading saw where neither of those reaches, unless it is a
        // stray mark it was not sure of
        const rest = line.words.filter(w => letters(w) < 3 && (w.confidence ?? 100) >= 40 && !numbers.some(n => wide(n, w)));
        return [...words, ...numbers, ...rest]
          .sort((a, b) => a.bbox.x0 - b.bbox.x0)
          .map(w => w.text)
          .join(" ");
      })
      .join("\n");
  }

  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const table = new Map();
  for (const [english, ...printed] of TERMS) for (const p of printed) table.set(fold(p).replace(/[\s-]+/g, " "), english);
  // longest first, so "drug coated" is not read as "medicine". Tamil doubles a
  // consonant between two words (அறைக் கட்டணம்), so that ending is allowed for.
  const RE = new RegExp(
    "(?<![\\p{L}\\p{M}])(" +
      [...table.keys()]
        .sort((a, b) => b.length - a.length)
        .map(k => k.split(" ").map(esc).join("[\\s-]+"))
        .join("|") +
      ")(?:[கசதப]்)?(?![\\p{L}\\p{M}])",
    "gu"
  );

  // One printed row, with the known terms in English. `changed` says whether any
  // term was read, so an English row passes through untouched.
  function toEnglish(line) {
    const src = String(line ?? "");
    if (!has(src)) return { text: src, changed: false };
    const plain = mendTamil(digits(fold(src)));
    let changed = false;
    const text = plain
      .replace(RE, (m, term) => {
        changed = true;
        return ` ${table.get(term.replace(/[\s-]+/g, " "))} `;
      })
      .replace(/\s+/g, " ")
      .replace(/\s+([:.,)])/g, "$1")
      .replace(/\(\s+/g, "(")
      .trim();
    return { text, changed };
  }

  G.BillLang = { toEnglish, has, digits, mendTamil, mergeReadings, terms: TERMS.length };
})(typeof window !== "undefined" ? window : globalThis);
