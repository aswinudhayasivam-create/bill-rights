/* Bill Rights engine - pure functions, no DOM. Runs in the browser and in node. */
(function (G) {
  const money = n =>
    "₹" + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const num = v => {
    if (typeof v === "number") return v;
    const cleaned = String(v ?? "").replace(/[₹,\s]/g, "").replace(/[^\d.\-]/g, "");
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const norm = s =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const tokens = s => norm(s).split(" ").filter(Boolean);

  function findCap(name) {
    const t = tokens(name);
    const caps = ((G.PRICE_CAPS && G.PRICE_CAPS.devices) || []).slice().sort((a, b) => {
      const longest = x => Math.max(...x.match.map(m => m.length));
      return longest(b) - longest(a);
    });
    for (const c of caps) {
      for (const pat of c.match) {
        if (pat.every(p => t.some(tok => tok === p || tok.startsWith(p)))) return c;
      }
    }
    return null;
  }

  function isMarginCapped(name) {
    const t = tokens(name);
    const pats = (G.PRICE_CAPS && G.PRICE_CAPS.marginCapped && G.PRICE_CAPS.marginCapped.match) || [];
    return pats.some(p => p.every(x => t.some(tok => tok === x || tok.startsWith(x))));
  }

  /* ---------------- parsing ---------------- */
  const TOTAL_RE = /(grand\s*total|net\s*amount|amount\s*payable|total\s*amount|^total\b)/i;
  const META_RE = new RegExp(
    "\\b(bill\\s*(no|number)|date|patient|uhid|admitted|discharged|gstin|gst|age|sex|gender|phone|tel|mob|mobile|ip\\s*no|reg\\s*no)\\b" +
      "|\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}",
    "i"
  );
  const NUMBER_RE = /(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?/gi;

  function parseBillText(text, seedMeta) {
    const meta = { hospital: "", patient: "", billNo: "", date: "", ...(seedMeta || {}) };
    const lines = [];
    let statedTotal = 0;
    let firstNamed = "";
    let id = 0;

    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) continue;

      const numbers = (line.match(NUMBER_RE) || []).map(num).filter(n => Number.isFinite(n));

      if (TOTAL_RE.test(line) && numbers.length) {
        statedTotal = numbers[numbers.length - 1];
        continue;
      }

      if (!firstNamed && !numbers.length && line.length > 3) firstNamed = line;

      const billNo = line.match(/bill\s*(?:no\.?|number)\s*[:#-]?\s*([A-Za-z0-9\/-]+)/i);
      if (billNo) meta.billNo = billNo[1];
      const date = line.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/);
      if (date && !meta.date) meta.date = date[1];
      const patient = line.match(/patient\s*(?:name)?\s*[:\-]\s*([A-Za-z .]{3,40})/i);
      if (patient) meta.patient = patient[1].replace(/\s+(ip|uhid|age|sex|gender)\b.*$/i, "").trim();

      if (META_RE.test(line)) continue;
      if (!numbers.length) continue;

      const firstNumAt = line.search(NUMBER_RE);
      let name = line.slice(0, firstNumAt).replace(/[\s.:\-–—(]+$/, "").trim();
      if (name.length < 3) name = line;

      let qty = 1, rate = 0, amount = 0;
      if (numbers.length >= 3) {
        amount = numbers[numbers.length - 1];
        rate = numbers[numbers.length - 2];
        qty = numbers[numbers.length - 3] || 1;
        if (qty > 1000) qty = 1;
      } else if (numbers.length === 2) {
        amount = numbers[1];
        rate = numbers[0];
      } else {
        amount = numbers[0];
        rate = numbers[0];
      }
      if (rate > 0 && Math.abs(qty * rate - amount) > 1) qty = Math.max(1, Math.round(amount / rate));

      lines.push({ id: `l${++id}`, name, qty, rate, amount });
    }

    if (firstNamed && !meta.hospital) meta.hospital = firstNamed;
    return { lines, statedTotal, meta };
  }

  /* ---------------- audit ---------------- */
  function auditBill(inputLines, statedTotal) {
    const lines = (inputLines || []).filter(l => (Number(l.amount) || 0) !== 0 || l.name);
    const flags = [];
    const sum = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);

    // 1. lines against the stated total
    if (statedTotal > 0) {
      const diff = statedTotal - sum;
      if (Math.abs(diff) >= 1) {
        flags.push({
          level: "high",
          code: "Arithmetic",
          title: "The lines do not add up to the stated total",
          detail:
            `The itemised lines add up to ${money(sum)}, but the bill states ${money(statedTotal)}. ` +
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
      const key = `${norm(l.name)}|${Math.round(Number(l.amount) || 0)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }
    for (const [, group] of groups) {
      if (group.length > 1) {
        const excess = group.slice(1).reduce((a, l) => a + Number(l.amount || 0), 0);
        flags.push({
          level: "high",
          code: "Repeat",
          title: `“${group[0].name}” is charged ${group.length} times`,
          detail: `The same charge at the same amount appears ${group.length} times. Unless the procedure genuinely repeated, ask for ${money(
            excess
          )} to be removed.`,
          money: excess,
          source: `Lines ${group.map(l => l.id).join(", ")}`,
          ids: group.map(l => l.id)
        });
      }
    }

    // 3. ceiling prices
    for (const l of lines) {
      const cap = findCap(l.name);
      if (!cap) continue;
      const qty = Number(l.qty) || 1;
      const perUnit = (Number(l.amount) || 0) / qty;
      if (perUnit > cap.cap * 1.0001) {
        const excess = (perUnit - cap.cap) * qty;
        flags.push({
          level: "high",
          code: "Ceiling price",
          title: `${cap.label} is billed above the legal ceiling`,
          detail: `Charged ${money(perUnit)} per unit against a ceiling price of ${money(
            cap.cap
          )} (${cap.effective}), exclusive of GST. The cap applies whatever the brand or room category. Excess: ${money(excess)}.`,
          money: excess,
          source: cap.source,
          ids: [l.id]
        });
      }
    }

    // 4. package plus itemised
    const pkg = lines.filter(l => /package/i.test(l.name));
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
      if (findCap(l.name) || !isMarginCapped(l.name)) continue;
      flags.push({
        level: "info",
        code: "Invoice",
        title: `Ask for the invoice for “${l.name}”`,
        detail:
          "This looks like a notified device. It has no fixed ceiling price, but the hospital may add at most 4% over the price at first point of sale. Ask for the invoice and the MRP sticker with the batch number.",
        money: 0,
        source: G.PRICE_CAPS.marginCapped.source,
        ids: [l.id]
      });
    }

    // 6. line that does not multiply out
    for (const l of lines) {
      const qty = Number(l.qty) || 1;
      const rate = Number(l.rate) || 0;
      const amount = Number(l.amount) || 0;
      if (rate > 0 && qty > 0 && Math.abs(qty * rate - amount) > 1) {
        flags.push({
          level: "medium",
          code: "Line maths",
          title: `“${l.name}” does not multiply out`,
          detail: `${qty} × ${money(rate)} is ${money(qty * rate)}, but the line shows ${money(
            amount
          )}. Ask which number is right.`,
          money: 0,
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
    return { flags, sum, contestable, potential };
  }

  /* ---------------- letter ---------------- */
  function buildLetter(meta, flags) {
    const m = meta || {};
    const high = (flags || []).filter(f => f.level !== "info");
    if (!high.length) return "Nothing to dispute on this bill yet. Load a bill or add its lines.";

    const items = high
      .map(
        (f, i) =>
          `${i + 1}. ${f.title}\n   ${f.detail}${f.money ? `\n   Amount in question: ${money(f.money)}` : ""}`
      )
      .join("\n\n");

    return `To
The Medical Superintendent
${m.hospital || "[hospital name]"}

Subject: Request to review bill ${m.billNo || "[bill number]"}${m.date ? ` dated ${m.date}` : ""}${
      m.patient ? ` - patient ${m.patient}` : ""
    }

Sir or Madam,

I am writing about the itemised bill issued to us. On checking it line by line, the following charges do not appear to be in order.

${items}

Under the Drugs (Prices Control) Order, 2013, the ceiling price for a bare metal coronary stent is ₹10,692.69 and for a drug eluting stent ₹38,933.14, exclusive of GST, and the ceiling applies whatever the brand or room category. NPPA's notification of 12 February 2018 requires hospitals that bill patients directly to comply with these ceilings and to show the stent category, brand, manufacturer and batch number separately on the bill.

I request:
(a) a revised itemised bill with the above charges corrected, or explained in writing;
(b) the implant invoice and the MRP sticker with the batch number, where a device is billed;
(c) a written break-up of what the package rate includes, where a package was charged.

If this is not resolved, I will place the matter before the District Registering Authority under the Clinical Establishments (Registration and Regulation) Act, 2010, and the National Consumer Helpline on 1915.

Yours faithfully,
${m.patient || "[your name]"}${m.date ? `\n${m.date}` : ""}`;
  }

  G.Engine = { money, num, norm, findCap, isMarginCapped, parseBillText, auditBill, buildLetter };
})(typeof window !== "undefined" ? window : globalThis);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.Engine;
