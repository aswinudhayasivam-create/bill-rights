/* Bill Rights engine - pure functions, no DOM. Runs in the browser and in node.
   Rules are deliberately conservative: a flag is a question to put to the hospital. */
(function (G) {
  const money = n =>
    "₹" + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const num = v => {
    if (typeof v === "number") return v;
    const cleaned = String(v ?? "")
      .replace(/[₹,\s]/g, "")
      .replace(/^(?:rs\.?|inr)/i, "")
      .replace(/[^\d.\-]/g, "");
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const norm = s =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const tokens = s =>
    norm(s)
      .split(" ")
      .filter(Boolean)
      .map(w => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));

  const caps = () => (G.PRICE_CAPS && G.PRICE_CAPS.devices) || [];

  // a package or a procedure is not the device itself, so a device ceiling
  // does not apply to its price
  const NOT_DEVICE_RE = /(package|surgical|surgery|procedure|implantation|implant\s*charges|physiotherap|rehabilitation|\bfee\b|ptca|angioplasty|cabg|bypass|balloon|bundle|replacement)/i;

  const OTHER_SITE_RE = /(biliary|ureter|urethr|oesophag|esophag|bronch|trache|duoden|colonic|intestinal|renal|hepatic|vascular|peripheral|aortic|carotid|iliac|airway|enteral|prostat|self[\s-]?expand|non[\s-]?vascular|hip\b|thr\b|shoulder|ankle|elbow|wrist)/i;

  // parts, tools and other work around a knee that are not one of NPPA's components
  const NOT_KNEE_PART_RE = /(nail|plate|screw|wire|brace|immobili|x-?ray|\bmri\b|\bct\b|scan|fractur|fixation|tunnel|hinge|augment|wedge|\bstem|block|cement|spacer|\btrial|drill|\bsaw|extension|tendon|ligament|osteotomy|\bset\b|system)/i;

  // Which knee ceiling applies to this line, or null if the line is not one
  // component. Where the material is not printed, the highest ceiling for that
  // component is used, so a doubt never becomes an accusation.
  const KNEE_RE = /(\bknee|\btkr\b|\btka\b)/i;

  function findKneeCap(name, kneeBill) {
    const table = G.PRICE_CAPS && G.PRICE_CAPS.knee;
    if (!table || NOT_KNEE_PART_RE.test(name)) return null;
    const has = re => re.test(name);
    const part = has(/component|implant|knee|prosthe/i);
    const femoral = has(/femoral/i) && part;
    const insert = has(/articulating\s*surface/i) || (has(/insert/i) && has(/tibial|knee|articulating/i));
    const tray = has(/tibial/i) && has(/tray|base\s*plate|component|implant/i);
    // a tray printed without the word "insert" is still NPPA's tray-with-insert
    // row: pricing it as a bare tibial component would accuse the hospital on a
    // lower ceiling than the one that applies
    const trayWord = has(/\btray\b|base\s*plate/i);
    const patella = has(/patell?ar?\b/i) && (has(/component|button|implant|prosthe/i) || KNEE_RE.test(name) || kneeBill);
    if ([femoral, tray || insert, patella].filter(Boolean).length !== 1) return null;

    // a femoral or tibial "component" can belong to a hip or an ankle, so the
    // line, or another line on the same bill, has to say this is a knee
    if (!KNEE_RE.test(name) && !kneeBill && !insert && !patella && !has(/tray/i)) return null;

    const system = has(/revision/i) ? "revision" : "primary";
    let component = femoral ? "femoral" : patella ? "patella" : trayWord ? "trayWithInsert" : insert ? "insert" : "tibial";
    const prices = table[system][component];
    if (!prices) return null;

    const named = [];
    if (prices.titanium && has(/titanium/i)) named.push(prices.titanium);
    if (prices.zirconium && has(/zirconium|zirconia|oxinium|\boxzr\b/i)) named.push(prices.zirconium);
    if (prices.hiflex && has(/hi(gh)?[\s-]*flex/i)) named.push(prices.hiflex);
    if (prices.other && has(/cobalt|chrom|\bco[\s-]*cr\b/i)) named.push(prices.other);
    // a line that only says polyethylene may be naming the insert, not the tray
    if (prices.polyethylene && has(/all[\s-]*poly/i)) named.push(prices.polyethylene);
    if (prices.metal && has(/metal|titanium|cobalt|chrom/i)) named.push(prices.metal);
    if (prices.any) named.push(prices.any);

    const words = {
      femoral: "femoral component", tibial: "tibial component", insert: "articulating surface or insert",
      patella: "patella", trayWithInsert: "tibial tray with insert"
    };
    return {
      key: system === "revision" ? "knee_rev" : "knee",
      label: `${system === "revision" ? "Revision knee" : "Knee implant"}, ${words[component]}`,
      cap: Math.max(...(named.length ? named : Object.values(prices))),
      note: named.length
        ? ""
        : prices.polyethylene && /poly/i.test(name) && component === "trayWithInsert"
        ? "The line names polyethylene but not whether it is the tray or the insert, so this uses the higher ceiling for a tibial tray with insert. Ask which one it is in writing."
        : "The bill does not name the material, so this uses the highest ceiling for this component. Ask for the material in writing.",
      effective: table.effective,
      validUntil: table.validUntil,
      source: table.source
    };
  }

  function findCap(name, kneeBill) {
    if (OTHER_SITE_RE.test(name)) return null;
    const t = tokens(name);
    const knee = findKneeCap(name, kneeBill);
    if (knee) return knee;
    // most specific pattern first: sum of the token lengths it requires
    const ordered = caps()
      .slice()
      .sort((a, b) => {
        const weight = x => Math.max(...x.match.map(m => m.reduce((n, p) => n + p.length, 0)));
        // a more specific device wins: a revision knee is not a primary knee
        return (b.priority || 0) - (a.priority || 0) || weight(b) - weight(a);
      });
    for (const c of ordered) {
      for (const pat of c.match) {
        if (pat.every(p => t.includes(p))) {
          return c;
        }
      }
    }
    // A coronary stent with no type printed. The drug-eluting ceiling is the
    // higher of the two, so a price above it is too high whichever type it is.
    if (t.includes("stent") && /coronary|cardiac/i.test(name) && !/covered|graft/i.test(name)) {
      const des = caps().find(c => c.key === "des");
      if (des) {
        return {
          ...des,
          key: "stent_untyped",
          label: "Coronary stent, type not printed",
          note: "The bill does not say whether this is bare metal or drug eluting, so this uses the higher ceiling. NPPA requires the type on the bill, so ask for it in writing."
        };
      }
    }
    return null;
  }

  // dd/mm/yyyy, dd-mm-yy or dd.mm.yyyy, as Indian bills print it
  function billDay(text) {
    const m = String(text || "").match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
    if (!m) return null;
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }

  function isMarginCapped(name) {
    const t = tokens(name);
    const pats = (G.PRICE_CAPS && G.PRICE_CAPS.marginCapped && G.PRICE_CAPS.marginCapped.match) || [];
    return pats.some(p => p.every(x => t.includes(x)));
  }

  /* ---------------- parsing ---------------- */
  const GRAND_TOTAL_RE = /(grand\s*total|net\s*amount\s*payable|total\s*bill\s*amount|final\s*bill\s*amount|bill\s*total)/i;
  const TOTAL_RE = /(net\s*amount|amount\s*payable|total\s*amount|sub\s*total|gross\s*total|total\s*charges|balance\s*due|amount\s*due|remaining\s*amount|^total\b)/i;
  // bill header fields ("Admission 10 September 2026") are not charges
  const META_FIELD_RE = /^\s*(bill\b|admission|discharge|date\b|patient\b|facility|billing\s*contact|stay\b|department|deposit\s*reference|address\b|contact\b|uhid|ip\s*no)/i;
  // a charge can begin with the word "total" ("Total knee replacement",
  // "Total Protein") and a credit can begin with "paid" or "return"
  // ("Paid parking", "return visit"), so the label decides, not a stray word
  const CHARGE_WORDS_RE = /(knee|hip\b|replacement|arthro|protein|leucocyte|leukocyte|\bcount\b|\bwbc\b|\brbc\b|haemo|hemo|platelet|creatinine|\burea\b|bilirubin|cholesterol|sodium|potassium|thyroid|\bscan\b|\bmri\b|\bct\b|x-?ray|\becg\b|echo|biopsy|culture|profile|dressing|injection|therapy|physio|stent|implant|nursing|room\b|consult|\bvisit\b|procedure|surgery|charge|\bfee\b|parking)/i;
  // tax rows sit inside the total on most bills, so they are held apart from the
  // charge lines and added back once
  const TAX_RE = /^\s*(cgst|sgst|igst|cess|gst)\b/i;
  // page furniture is not a charge
  const PAGE_RE = /^\s*(page\s*\d+\s*(of|\/)\s*\d+|continued)\s*$/i;
  // a credit printed as -1,500.00 or (1,500.00) takes money off, it does not add
  const NEG_RE = /[-\u2013](?:\u20b9|rs\.?|inr)?[\d,]+(?:\.\d{1,2})?\s*$|\(\s*(?:\u20b9|rs\.?)?\s*[\d,]+(?:\.\d{1,2})?\s*\)\s*$/i;
  const HEADER_RE = /\b(bill\s*(no|number)|uhid|admitted|discharged|gstin|gst\s*no|age|sex|gender|phone|tel|mob|mobile|ip\s*no|reg\s*no)\b/i;
  const NUMBER_RE = /(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?/gi;

  // the words a row prints before its first number are its label
  const labelOf = line => {
    const at = String(line).search(NUMBER_RE);
    return (at < 0 ? String(line) : String(line).slice(0, at)).replace(/[\s.:#\-–—(]+$/, "").trim();
  };

  // "Total", "Grand total", "Total amount", "Sub total" and "Total charges"
  // are the bill's own totals. "Total knee replacement" and "Total Protein"
  // are charges that happen to start with the same word.
  function isTotalRow(line) {
    const label = labelOf(line);
    if (!label) return false;
    if (CHARGE_WORDS_RE.test(label)) return false;
    if (/\b(paid|received|refund|discount)\b/.test(norm(label))) return false;
    if (GRAND_TOTAL_RE.test(label)) return true;
    if (!TOTAL_RE.test(label)) return false;
    const words = norm(label).split(" ").filter(Boolean);
    if (words[0] === "total" && words.length > 3) return false;
    return true;
  }

  // a credit row is labelled as one. "Paid parking" and "return visit" are
  // charges on the bill, not money received.
  function isCreditRow(line) {
    const label = norm(labelOf(line));
    if (!label) return false;
    if (CHARGE_WORDS_RE.test(label)) return false;
    if (/^(less|discount|concession|advance|deposit|refund|credit note|round off|amount received|received in cash)\b/.test(label)) return true;
    if (/^(paid|paid amount|amount paid|payment received)$/.test(label)) return true;
    if (/^(return|returned|return amount)$/.test(label)) return true;
    return /\b(return|returned|refund|discount|concession|credit note|round off|paid|received)$/.test(label);
  }

  // Read quantity, rate and amount out of a row. The reading that balances the
  // row wins, so a discount or GST column printed between the rate and the
  // amount does not turn into a quantity. Where nothing balances, the old
  // right-to-left reading is kept.
  function readAmounts(numbers, qtyHint) {
    const last = numbers[numbers.length - 1];
    if (numbers.length >= 3) {
      let best = null;
      for (let i = 0; i < numbers.length - 1; i++) {
        for (let j = i + 1; j < numbers.length - 1; j++) {
          const qty = numbers[i];
          const rate = numbers[j];
          if (!(qty > 0 && qty <= 1000)) continue;
          const gross = qty * rate;
          const diff = gross - last;
          const hasDiscount = diff > 0.004 && numbers.slice(j + 1, numbers.length - 1).some(n => Math.abs(n - diff) < 0.01);
          const score = (Math.abs(gross - last) < 0.01 ? 3 : 0) + (hasDiscount ? 2 : 0);
          if (score && (!best || score > best.score)) {
            best = { qty, rate, amount: last, hasQty: true, discount: hasDiscount ? diff : 0, score };
          }
        }
      }
      if (best) return best;
      return { qty: numbers[numbers.length - 3] || 1, rate: numbers[numbers.length - 2], amount: last, hasQty: true, discount: 0 };
    }
    if (numbers.length === 2) {
      const qty = qtyHint > 1 && qtyHint <= 1000 ? qtyHint : 1;
      return { qty, rate: numbers[0], amount: last, hasQty: qty > 1, discount: 0 };
    }
    const qty = qtyHint > 1 && qtyHint <= 1000 ? qtyHint : 1;
    return { qty, rate: last / qty, amount: last, hasQty: qty > 1, discount: 0 };
  }

  function parseBillText(text, seedMeta) {
    const meta = { hospital: "", patient: "", billNo: "", date: "", ...(seedMeta || {}) };
    const lines = [];
    let statedTotal = 0;
    let credits = 0;
    let firstNamed = "";
    let id = 0;

    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) continue;
      if (PAGE_RE.test(line)) continue;

      // header facts, wherever they appear
      const billNo = line.match(/bill\s*(?:no\.?|number)\s*[:#-]?\s*([A-Za-z0-9\/-]+)/i);
      if (billNo) meta.billNo = billNo[1];
      const date = line.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/);
      if (date && !meta.date) meta.date = date[1];
      const patient = line.match(/patient\s*(?:name)?\s*[:\-]\s*([A-Za-z .]{3,40})/i);
      if (patient) meta.patient = patient[1].replace(/\s+(ip|uhid|age|sex|gender)\b.*$/i, "").trim();

      // a quantity printed as "(2 nos)" or "x2" is a quantity, not a rate
      const qtyMatch =
        line.match(/\(\s*(\d{1,3})\s*(?:nos?|no\.?|units?|pcs?)\s*\)/i) ||
        line.match(/\b(\d{1,3})\s*(?:nos?|no\.?|units?|pcs?)\b/i) ||
        line.match(/[\u00d7x]\s*(\d{1,3})\b/i);
      const qtyHint = qtyMatch ? Number(qtyMatch[1]) : 0;

      // numbers, after dropping a leading serial number and any dosage tokens
      const body = line
        .replace(/^\s*\d{1,3}\s*[.)]\s+/, " ")
        .replace(/^\s*\d{1,3}\s+(?=[A-Za-z])/, " ")
        .replace(/\b\d+(?:\.\d+)?\s*[x\u00d7]\s*\d+(?:\.\d+)?\b/gi, " ")
        .replace(/\b[A-Za-z]{1,3}\d{1,3}\b/g, " ")
        .replace(/\b\d{1,3}[A-Za-z]{1,2}\b/g, " ")
        .replace(/\b(?:hsn|sac)(?:\s*code)?\s*[:#-]?\s*\d{4,8}\b/gi, " ")
        .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, " ")
        .replace(/\b\d{1,2}[\s\/.-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\/.,-]*\d{2,4}\b/gi, " ")
        .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}\b/gi, " ")
        .replace(/\(\s*\d{1,3}\s*(?:nos?|no\.?|units?|pcs?)\s*\)/gi, " ")
        .replace(/\b\d{1,3}\s*(?:nos?|no\.?|units?|pcs?)\b/gi, " ")
        .replace(/[\u00d7x]\s*\d{1,3}\b/gi, " ")
        .replace(/\b\d{8}\b/g, " ")
        .replace(/\b\d+(?:\.\d+)?\s*(?:mg|ml|mcg|gm|g|mm|cm|iu|%)\b/gi, " ");
      const numbers = (body.match(NUMBER_RE) || []).map(num).filter(n => Number.isFinite(n));

      if (!firstNamed && !numbers.length && line.length > 3 && !HEADER_RE.test(line)) firstNamed = line;

      // a payer's approved figure or a section total is a summary row, not a charge
      if (/\b(tpa|approved\s*amount|sanctioned\s*amount|pharmacy\s*total|total\s*pharmacy)\b/i.test(line) && numbers.length)
        continue;

      if (numbers.length && GRAND_TOTAL_RE.test(labelOf(line))) {
        statedTotal = numbers[numbers.length - 1];
        continue;
      }
      if (numbers.length && isTotalRow(line)) {
        // a balance due is the payable figure, so it never replaces a stated total
        const bal = /(balance\s*due|amount\s*due|net\s*payable)/i.test(line);
        statedTotal = bal ? statedTotal || numbers[numbers.length - 1] : numbers[numbers.length - 1];
        continue;
      }
      if (numbers.length && isCreditRow(line)) {
        const clinicalAdvance = /^\s*advance\b/i.test(line) && /(ambulance|life\s*support|care|treatment|therapy)/i.test(line);
        const roundOff = /round\s*off/i.test(line);
        if (roundOff && !NEG_RE.test(line)) continue;
        if (!clinicalAdvance) {
        credits += Math.abs(numbers[numbers.length - 1]);
        continue;
        }
      }
      // a header field carries at most a date, never a rate and an amount
      if (
        META_FIELD_RE.test(line) &&
        (numbers.length <= 2 || numbers.some(n => n >= 1900 && n <= 2100))
      )
        continue;

      // a tax row is part of the total, not a charge on top of it
      if (TAX_RE.test(line) && numbers.length && !HEADER_RE.test(line)) {
        const t = numbers[numbers.length - 1];
        const tname = line
          .replace(NUMBER_RE, " ")
          .replace(/[\s.:@\-\u2013\u2014(]+$/, "")
          .replace(/\s+/g, " ")
          .trim();
        lines.push({ id: `l${++id}`, name: tname || "GST", qty: 1, rate: 0, amount: Math.abs(t), hasQty: false, tax: true });
        continue;
      }

      // "Total Room Charges 13,500" is a section subtotal, not a charge, while
      // "Total knee replacement" is a charge that happens to start with total
      if (/^\s*total\b/i.test(line) && (isTotalRow(line) || /\bcharges?\s*$/i.test(labelOf(line)))) continue;

      // header lines carry at most one number, charge lines carry rate and amount
      const idLike = /\d{2,}\s*\/\s*\d{2,}/.test(line);
      if (HEADER_RE.test(line) && (numbers.length < 2 || idLike)) continue;
      if (!numbers.length) continue;

      const firstNumAt = body.search(NUMBER_RE);
      let name = body.slice(0, firstNumAt).replace(/[\s.:\-–—(]+$/, "").trim();
      if (name.length < 3) name = line;

      // an address, phone or GST line read as a charge is noise, not a charge
      const contactLike = /\bgstin\b|\b[a-z]{5}\d{4}[a-z]\b|\b\d{7,}\b|\bph\b\s*[:.-]?\s*\d|\btel\b\s*[:.-]?\s*\d|\bmob(?:ile)?\b\s*[:.-]?\s*\d/i.test(line);
      const medicalLike = /(charge|fee|room|nursing|stent|implant|medicine|pharmacy|investigat|test|scan|procedure|consumable|diet|consult|icu|ot\b|surg)/i.test(name);
      if (contactLike && !medicalLike) continue;

      const read = readAmounts(numbers, qtyHint);
      let qty = read.qty, rate = read.rate, amount = read.amount, hasQty = read.hasQty;
      const discount = read.discount || 0;
      if (qty > 10000) { qty = 1; hasQty = false; }

      if (NEG_RE.test(line)) {
        amount = -Math.abs(amount);
        rate = -Math.abs(rate);
      }

      const lineDate = (line.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/) || [])[1] || "";
      lines.push({ id: `l${++id}`, name, qty, rate, amount, hasQty, date: lineDate, ...(discount ? { discount } : {}) });
    }

    if (firstNamed && !meta.hospital) meta.hospital = firstNamed;
    return { lines, statedTotal, credits, meta };
  }

  /* ---------------- audit ---------------- */
  const DAILY_RE = /(room|nursing|bed|doctor|consultation|visit|diet|attendant|monitor|oxygen|dressing|physio)/i;
  // a device or a test can legitimately appear twice on one bill, so a repeat
  // there is a question with no money attached, not an overcharge
  const UNIT_RE = /(stent|implant|component|prosthe|pacemaker|valve\b|balloon|catheter|\blead\b|plate\b|screw|\bnail\b|mesh|graft|filter\b|coil\b|\biol\b|lens)/i;
  const TEST_RE = /(\bscan\b|\bmri\b|\bct\b|x-?ray|\becg\b|echo|ultrasound|sonograph|biopsy|\btest\b|profile|\bcount\b|culture|assay|histopath|haematolog|hematolog)/i;
  const DEVICE_CATS = new Set(["coronaryStentDES", "coronaryStentBMS", "kneeComponent", "hipImplant", "otherDevice"]);
  const isUnitLine = l => DEVICE_CATS.has(l.cat) || UNIT_RE.test(l.name || "");
  const isTestLine = l => l.cat === "investigation" || TEST_RE.test(l.name || "");

  function auditBill(inputLines, statedTotal, credits, billDate) {
    const day = billDay(billDate) || new Date().toISOString().slice(0, 10);
    const all = (inputLines || []).filter(l => (Number(l.amount) || 0) !== 0 || l.name);
    const lines = all.filter(l => !l.tax);
    const tax = all.filter(l => l.tax).reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const flags = [];
    const kneeBill = lines.some(l => KNEE_RE.test(l.name));
    const sum = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const net = sum - (Number(credits) || 0) + tax;

    // 1. lines against the stated total. A bill may state the gross total or the
    // balance left after an advance, so either one counts as a match.
    if (statedTotal > 0) {
      const gross = sum + tax;
      const matchesGross = Math.abs(statedTotal - gross) < 1;
      const matchesNet = Math.abs(statedTotal - net) < 1;
      if (!matchesGross && !matchesNet) {
        // compare with whichever figure the bill is closer to
        const base = Math.abs(statedTotal - gross) <= Math.abs(statedTotal - net) ? gross : net;
        const diff = statedTotal - base;
        flags.push({
          level: "high",
          code: "Arithmetic",
          title: "The lines do not add up to the stated total",
          detail:
            `The itemised lines add up to ${money(base)}, but the bill states ${money(statedTotal)}. ` +
            (diff > 0
              ? `${money(diff)} is charged with no line to explain it.`
              : `The total is ${money(Math.abs(diff))} lower than the lines, so check what was removed.`),
          money: diff > 0 ? diff : 0,
          source: "Arithmetic check on the bill's own numbers"
        });
      }
    }

    // 2. repeated charges
    const groups = new Map();
    for (const l of lines) {
      const key = `${norm(l.name)}|${Math.round(Number(l.amount) || 0)}|${l.date || ""}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }
    for (const [, group] of groups) {
      if (group.length < 2) continue;
      if (Number(group[0].amount || 0) <= 0) continue;
      const excess = group.slice(1).reduce((a, l) => a + Number(l.amount || 0), 0);
      const unit = isUnitLine(group[0]);
      const test = !unit && isTestLine(group[0]);
      if (unit || test) {
        flags.push({
          level: "info",
          code: unit ? "Repeat (device)" : "Repeat (test)",
          title: `“${group[0].name}” appears ${group.length} times`,
          detail: unit
            ? `${group.length} of the same device is ordinary when the procedure needed ${group.length} of them, and a double charge when it did not. Nothing is claimed against this line: ask for the serial number, the sticker and the batch for each unit, and the operation note, before treating it as a repeat.`
            : `The same test twice can be legitimate, for example before and after a procedure. Ask for both reports and the times they were done rather than treating this as a double charge.`,
          money: 0,
          source: `Lines ${group.map(l => l.id).join(", ")}`,
          ids: group.map(l => l.id)
        });
        continue;
      }
      const perDayRows = DAILY_RE.test(group[0].name) && group.every(l => (Number(l.qty) || 1) === 1);
      const daily = perDayRows;
      flags.push({
        level: daily ? "medium" : "high",
        code: daily ? "Repeat (per day)" : "Repeat",
        title: `“${group[0].name}” is charged ${group.length} times`,
        detail: daily
          ? `This is normally a per-day charge, so check that ${group.length} days were actually billed. If the stay was shorter, ${money(
              excess
            )} comes off.`
          : `The same charge at the same amount appears ${group.length} times. Unless the procedure genuinely repeated, ask for ${money(
              excess
            )} to be removed.`,
        money: daily ? 0 : excess,
        potential: daily ? excess : 0,
        source: `Lines ${group.map(l => l.id).join(", ")}`,
        ids: group.map(l => l.id)
      });
    }

    // 3. ceiling prices. A line already claimed as a repeat is not claimed twice.
    const repeatIds = new Set(
      flags.filter(f => /^Repeat/.test(f.code) && Number(f.money) > 0).flatMap(f => (f.ids || []).slice(1))
    );
    for (const l of lines) {
      if (repeatIds.has(l.id)) continue;
      if (NOT_DEVICE_RE.test(l.name)) continue;
      const conf = Number(l.catConfidence) || 0;
      const cap = findCap(l.name, kneeBill);
      // a brand name ("Xience Alpine") does not say which ceiling applies. The
      // classifier can see it is a stent, but a reading is not a price: the app
      // asks which stent it is instead of putting money on a guess.
      if (!cap) {
        if (conf >= 0.6 && (l.cat === "coronaryStentDES" || l.cat === "coronaryStentBMS")) {
          flags.push({
            level: "info",
            code: "Ceiling category",
            title: `Which stent is “${l.name}”?`,
            detail: `The line classifier reads this as a coronary stent (${Math.round(
              conf * 100
            )}% confidence), but the line does not say whether it is drug eluting or bare metal, and the two ceilings are far apart. Ask for the sticker and the brand, then the right ceiling applies.`,
            money: 0,
            source: "NPPA coronary stent ceilings, S.O. 1587(E) of 25 March 2026",
            ids: [l.id]
          });
        }
        if (conf >= 0.6 && l.cat === "kneeComponent") {
          flags.push({
            level: "info",
            code: "Ceiling category",
            title: `Which knee component is “${l.name}”?`,
            detail: `The line classifier reads this as a knee implant component (${Math.round(
              conf * 100
            )}% confidence). NPPA fixes the knee ceiling component by component, so ask for the component-wise break-up, the brand and the sticker before questioning the price.`,
            money: 0,
            source: "NPPA knee ceilings, S.O. 6222(E) of 13 November 2026",
            ids: [l.id]
          });
        }
        continue;
      }
      const qty = Number(l.qty) || 1;
      const perUnit = (Number(l.amount) || 0) / qty;
      const gstPct = (G.PRICE_CAPS && G.PRICE_CAPS.gstPct) || 0;
      // the ceiling is exclusive of GST, so a bill that adds GST on the capped
      // price is not over the ceiling
      const capWithTax = cap.cap * (1 + gstPct / 100);
      if (perUnit > capWithTax * 1.0001 && cap.validUntil && day > cap.validUntil) {
        flags.push({
          level: "info",
          code: "Ceiling expired",
          title: `Check the current ceiling for “${l.name}”`,
          detail: `The ceiling this app holds ran to ${cap.validUntil.split("-").reverse().join("/")} and this bill is later. Look up the current NPPA order before questioning this price.`,
          money: 0,
          source: cap.source,
          ids: [l.id]
        });
      } else if (perUnit > capWithTax * 1.0001) {
        // the most a hospital may lawfully bill is the ceiling plus the GST it
        // may add on it, so the excess is measured from that figure, not from
        // the bare ceiling, or the letter overstates what is owed
        const excess = (perUnit - capWithTax) * qty;
        flags.push({
          level: "high",
          code: "Ceiling price",
          title: `Billed above the legal ceiling: ${cap.label}`,
          detail: `Charged ${money(perUnit)} per unit against a ceiling price of ${money(
            cap.cap
          )} (${cap.effective}), exclusive of GST. With ${gstPct}% GST the most that may be billed is ${money(
            capWithTax
          )}, and the cap applies whatever the brand or room category. Above that figure by: ${money(excess)}.${cap.note ? " " + cap.note : ""}`,
          money: excess,
          source: cap.source,
          capKey: cap.key,
          capLabel: cap.label,
          ids: [l.id]
        });
      }
    }

    // 4. package plus itemised
    const pkg = lines.filter(
      l => /package/i.test(l.name) && !/(outside|excluded|not\s*(?:in|part\s*of)|excluding)/i.test(l.name)
    );
    if (pkg.length) {
      const inside = lines.filter(
        l =>
          !/package/i.test(l.name) &&
          /(room|nursing|\bot\b|operation theatre|surgeon|anaesth|anesth|procedure charge|\bicu\b)/i.test(l.name)
      );
      if (inside.length) {
        const potential = inside.reduce((a, l) => a + Number(l.amount || 0), 0);
        flags.push({
          level: "medium",
          code: "Package",
          title: "Items billed separately that a package rate usually covers",
          detail: `This bill has a package rate and also charges ${inside.length} item${
            inside.length > 1 ? "s" : ""
          } a package normally includes (${inside
            .map(l => l.name)
            .slice(0, 3)
            .join(", ")}). Ask what the package covers, in writing. ${money(potential)} is in question.`,
          money: 0,
          potential,
          source: "Package versus itemised check",
          ids: inside.map(l => l.id)
        });
      }
    }

    // 5. notified device with no fixed ceiling
    for (const l of lines) {
      if (NOT_DEVICE_RE.test(l.name)) continue;
      if (findCap(l.name, kneeBill) || !isMarginCapped(l.name)) continue;
      flags.push({
        level: "info",
        code: "Invoice",
        title: `Ask for the invoice for “${l.name}”`,
        detail:
          "This looks like a device or implant. Where NPPA has fixed a ceiling for it, the bill should show the category, brand and batch; where it has not, the charge should not exceed the printed MRP. Ask for the invoice and the MRP sticker with the batch number, and ask which notified category the device falls in.",
        money: 0,
        source: "Invoice and MRP check",
        ids: [l.id]
      });
    }

    // 6. line that does not multiply out, only where the bill printed a quantity
    for (const l of lines) {
      if (!l.hasQty) continue;
      const qty = Number(l.qty) || 1;
      const rate = Number(l.rate) || 0;
      const amount = Number(l.amount) || 0;
      const discount = Number(l.discount) || 0;
      if (rate > 0 && qty > 0 && Math.abs(qty * rate - discount - amount) > 1) {
        flags.push({
          level: "medium",
          code: "Line maths",
          title: `“${l.name}” does not multiply out`,
          detail: `${qty} × ${money(rate)} is ${money(qty * rate)}${
            discount ? `, less a discount of ${money(discount)},` : ""
          } but the line shows ${money(amount)}. Ask which number is right.`,
          money: 0,
          potential: Math.abs(amount - (qty * rate - discount)),
          source: "Line arithmetic",
          ids: [l.id]
        });
      }
    }

    // 7. amount with no rate
    for (const l of lines) {
      if ((Number(l.amount) || 0) > 0 && (Number(l.rate) || 0) === 0) {
        flags.push({
          level: "info",
          code: "No rate",
          title: `“${l.name}” has an amount but no rate`,
          detail: "Ask for the quantity and rate behind this line.",
          money: 0,
          source: "Line completeness check",
          ids: [l.id]
        });
      }
    }

    const contestable = flags.filter(f => f.level === "high").reduce((a, f) => a + (f.money || 0), 0);
    const potential = flags.reduce((a, f) => a + (f.potential || 0), 0);
    return { flags, sum: net, grossSum: sum, tax, credits: Number(credits) || 0, contestable, potential };
  }

  /* ---------------- letter ---------------- */
  function buildLetter(meta, flags) {
    const m = meta || {};
    // the bill date goes in the subject; the letter itself is dated the day it
    // is written, not the day of the bill
    const today = new Date().toLocaleDateString("en-GB");
    const high = (flags || []).filter(f => f.level !== "info");
    const info = (flags || []).filter(f => f.level === "info");
    if (!high.length && !info.length) return "Nothing to dispute on this bill. The audit found no charge to question.";
    if (!high.length) {
      const asks = info
        .map((f, i) => `${i + 1}. ${f.title}\n   ${f.detail}`)
        .join("\n\n");
      return `To
The Medical Superintendent
${m.hospital || "[hospital name]"}

Subject: Request for the paperwork behind bill ${m.billNo || "[bill number]"}${m.date ? ` dated ${m.date}` : ""}${
        m.patient ? ` - patient ${m.patient}` : ""
      }

Sir or Madam,

I am writing about the itemised bill issued to us. Before paying it, I ask for the following.

${asks}

I request a written reply to each point above, with the invoice and the MRP sticker wherever a device is billed.

Yours faithfully,
${m.patient || "[your name]"}
${today}`;
    }

    const items = high
      .map(
        (f, i) =>
          `${i + 1}. ${f.title}\n   ${f.detail}${f.money ? `\n   Amount in question: ${money(f.money)}` : ""}`
      )
      .join("\n\n");

    const capKeys = new Set(high.filter(f => f.capKey).map(f => f.capKey));
    const deviceAsked = high.some(f => f.capKey || f.code === "Invoice");
    const asks = ["a revised itemised bill with the above charges corrected, or explained in writing"];
    if (deviceAsked) asks.push("the implant invoice and the MRP sticker with the batch number, where a device is billed");
    if (high.some(f => f.code === "Package")) asks.push("a written break-up of what the package rate includes");
    const askList = asks.map((a, i) => `(${"abc"[i]}) ${a}${i === asks.length - 1 ? "." : ";"}`).join("\n");
    // NPPA sets these ceilings, so it is the first place to take a price above one
    const nppa = capKeys.size ? "the National Pharmaceutical Pricing Authority (Pharma Jan Samadhan), for the device price, " : "";
    const stentPara = [...capKeys].some(k => /^(bms|des|stent_untyped)$/.test(k))
      ? `\nUnder the Drugs (Prices Control) Order, 2013, the ceiling price for a bare metal coronary stent is ₹10,762.15 and for a drug eluting stent ₹39,186.03, exclusive of GST, and the ceiling applies whatever the brand or room category. NPPA's notification of 12 February 2018 requires hospitals that bill patients directly to comply with these ceilings and to show the stent category, brand, manufacturer and batch number separately on the bill.\n`
      : "";
    const kneePara = [...capKeys].some(k => /^knee/.test(k))
      ? `\nNPPA's order of 13 November 2026 (S.O. 6222(E)) keeps in force, to 15 January 2027, the ceiling prices for orthopaedic knee implants first notified on 16 August 2017 (S.O. 2668(E)), and those ceilings apply component by component. I ask for the component-wise break-up with the MRP sticker and batch number for each component billed.\n`
      : "";

    return `To
The Medical Superintendent
${m.hospital || "[hospital name]"}

Subject: Request to review bill ${m.billNo || "[bill number]"}${m.date ? ` dated ${m.date}` : ""}${
      m.patient ? ` - patient ${m.patient}` : ""
    }

Sir or Madam,

I am writing about the itemised bill issued to us. On checking it line by line, the following charges do not appear to be in order.

${items}
${stentPara}${kneePara}
I request:
${askList}

If this is not resolved, I will place the matter before ${nppa}the District Registering Authority under the State's clinical establishments law (the Clinical Establishments (Registration and Regulation) Act, 2010, where the State has adopted it) and the National Consumer Helpline on 1915.

Yours faithfully,
${m.patient || "[your name]"}
${today}`;
  }

  G.Engine = { money, num, norm, findCap, isMarginCapped, parseBillText, auditBill, buildLetter };
})(typeof window !== "undefined" ? window : globalThis);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.Engine;
