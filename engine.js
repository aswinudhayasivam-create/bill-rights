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
      // letters of any script are kept, or two different Tamil lines would look the same
      .replace(/[^\p{L}\p{M}\p{N} ]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  const tokens = s =>
    norm(s)
      .split(" ")
      .filter(Boolean)
      .map(w => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));

  const caps = () => (G.PRICE_CAPS && G.PRICE_CAPS.devices) || [];

  // Words that describe the work done with a device - the procedure, the
  // insertion, the implantation, the deployment, the surgeon's, the doctor's
  // or the hospital's fee - rather than the price of the device itself. A
  // ceiling price is the price of the implant, so a line carrying any of these
  // words is never priced against one: pricing a procedure charge against a
  // device ceiling accuses the hospital of overcharging on a charge that is not
  // the device at all. One list, read by the stent rule below and by the
  // general device rule, so a wording cannot pass one and be priced as a device
  // by the other.
  const SERVICE_WORD_RE = /(insertion|inserted|implant(?:ation|ed)|implant\s*(?:charge|fee)s?|deployment|deploy(?:ed|ment)|procedure|surgery|surgical|surgeon|operation|operative|stenting|placement|placed|\bpci\b|package|bundle|physiotherap|rehabilitation|replacement|\bfees?\b|service\s*charges?|professional\s*charges?|consultation)/i;

  // a package or a procedure is not the device itself, so a device ceiling
  // does not apply to its price. PTCA and angioplasty stay out of the list
  // above: "PTCA stent (DES)" and "angioplasty stent - drug eluting" are the
  // stent, and only a line that says the stent was used with them is a
  // procedure, which STENT_INCLUDED_RE below catches.
  const NOT_DEVICE_RE = new RegExp(SERVICE_WORD_RE.source + "|balloon|\\bptca\\b|angioplasty|cabg|bypass", "i");

  // "vascular" alone is not a site: Abbott Vascular and Vascular Concepts are
  // makers of coronary stents, and "bioresorbable vascular scaffold" is NPPA's
  // own name for a coronary stent. The sites below are the ones a coronary
  // ceiling must not be put on.
  const OTHER_SITE_RE = /(biliary|ureter|urethr|oesophag|esophag|bronch|trache|duoden|colonic|intestinal|renal|hepatic|peripheral|aortic|carotid|iliac|airway|enteral|prostat|self[\s-]?expand|non[\s-]?vascular|hip\b|thr\b|shoulder|ankle|elbow|wrist)/i;

  /* ---------------- is this line the stent itself? ---------------- */
  // A stent line is checked before the procedure filter, because "PTCA stent"
  // and "angioplasty stent - drug eluting" are the stent, while "PTCA with a
  // drug eluting stent" bills the procedure that used one.
  const STENT_WORD_RE = /\bstents?\b/i;
  const SCAFFOLD_RE = /\bscaffold\b/i;
  // the stent is included in something else, so the line is not its price
  const STENT_INCLUDED_RE = /\b(with|including|incl\.?|plus|along\s*with)\b[^|]{0,48}\bstents?\b/i;
  function stentLine(name) {
    const s = String(name || "");
    if (OTHER_SITE_RE.test(s)) return false;
    if (/\bcovered\b|\bgraft\b|\bballoon\b/i.test(s)) return false;
    if (!STENT_WORD_RE.test(s) && !SCAFFOLD_RE.test(s)) return false;
    if (STENT_INCLUDED_RE.test(s)) return false;
    // a service: the stent is named, the charge is for putting it in. The same
    // list gates the ceiling check, so a line rejected here for being a service
    // is never priced against a device ceiling.
    if (SERVICE_WORD_RE.test(s)) return false;
    return true;
  }

  // parts, tools and other work around a knee that are not one of NPPA's components
  const NOT_KNEE_PART_RE = /(nail|plate|screw|wire|brace|immobili|x-?ray|\bmri\b|\bct\b|scan|fractur|fixation|tunnel|hinge|augment|wedge|\bstem|block|cement|spacer|\btrial|drill|\bsaw|extension|tendon|ligament|osteotomy|\bset\b|system)/i;

  // Which knee ceiling applies to this line, or null if the line is not one
  // component. Where the material is not printed, the highest ceiling for that
  // component is used, so a doubt never becomes an accusation.
  const KNEE_RE = /(\bknee|\btkr\b|\btka\b)/i;

  // A bill is a knee bill only when a line names the knee as the thing being
  // replaced or implanted. A knee brace, a knee X-ray or knee physiotherapy is
  // not the knee implant, and must not switch the knee ceiling on for another
  // line: a hip implant printed on the same bill would then be priced against
  // the knee ceiling, which is an accusation about a charge that is not real.
  const KNEE_IMPLANT_RE = /(replacement|arthroplast|implant|prosthe|component|\btkr\b|\btka\b)/i;
  const KNEE_IMPLANT_KEEP_RE = /(replacement|arthroplast|implant|prosthe)/i;

  function kneeBillLine(name) {
    const s = String(name || "");
    if (!KNEE_RE.test(s)) return false;
    if (!KNEE_IMPLANT_RE.test(s)) return false;
    // a knee plate, brace, nail or X-ray is not the implant, but "knee
    // replacement system" and "knee implant set" are
    if (NOT_KNEE_PART_RE.test(s) && !KNEE_IMPLANT_KEEP_RE.test(s)) return false;
    return true;
  }

  const kneeBillOf = lines => (lines || []).some(l => kneeBillLine(l && l.name));

  // A whole knee implant billed as one line, however the biller words it:
  // "Knee implant", "Attune knee system", "Total knee replacement", "Knee
  // replacement prosthesis", "TKR". "replacement" is a service word for every
  // other device ("stent replacement"), but in a knee line it names the device:
  // the commonest way a hospital prints a whole knee implant is "Total knee
  // replacement", and a whole knee implant billed as a single line has to show
  // what each component costs.
  const KNEE_WHOLE_RE = /(replacement|arthroplast|implant|prosthe|component|\bset\b|system|\btkr\b|\btka\b)/i;
  // Words that make the line the operation done with the implant rather than the
  // implant itself. "replacement" is deliberately absent: a biller who means the
  // operation writes surgery, procedure, insertion, the surgeon's fee.
  const KNEE_WORK_RE = /(surgery|surgical|surgeon|operation|operative|procedure|insertion|inserted|implant(?:ation|ed)\b|implant\s*(?:charge|fee)s?|deployment|deploy(?:ed|ment)|\bplacement|\bplaced\b|\bpci\b|package|bundle|physiotherap|rehabilitation|\bfees?\b|service\s*charges?|professional|consultation|follow\s*up)/i;

  function kneeWholeLine(name) {
    const s = String(name || "");
    if (!KNEE_RE.test(s)) return false;
    if (!KNEE_WHOLE_RE.test(s)) return false;
    // the work done around the knee is not the implant's price
    if (KNEE_WORK_RE.test(s)) return false;
    // a knee brace, a knee X-ray or a knee immobiliser is not the implant
    if (/(brace|immobili|x-?ray)/i.test(s)) return false;
    return true;
  }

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
    const component = femoral ? "femoral" : patella ? "patella" : trayWord ? "trayWithInsert" : insert ? "insert" : "tibial";
    return kneeCeiling(component, system, name);
  }

  // The ceiling for one named component, by the material the line prints
  function kneeCeiling(component, system, name) {
    const table = G.PRICE_CAPS && G.PRICE_CAPS.knee;
    const prices = table && table[system][component];
    if (!prices) return null;
    const has = re => re.test(name);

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
    // A bioresorbable vascular scaffold is NPPA's own name for a coronary stent
    // of the drug eluting row, and a bill may print it without the word stent
    if (SCAFFOLD_RE.test(name) && !/covered|graft/i.test(name)) {
      const des = caps().find(c => c.key === "des");
      if (des)
        return {
          ...des,
          note: "A bioresorbable vascular scaffold is a coronary stent of the drug eluting row, so that ceiling applies."
        };
    }
    // A coronary stent with no type printed. The drug-eluting ceiling is the
    // higher of the two, so a price above it is too high whichever type it is.
    // PTCA and angioplasty name the coronary artery work, so a line that says
    // only "PTCA stent" is still a coronary stent with the type left out.
    if (t.includes("stent") && /coronary|cardiac|\bptca\b|angioplasty/i.test(name) && !/covered|graft/i.test(name)) {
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

  /* ---------------- what the family confirmed ---------------- */
  // A model may suggest what an unclear line means. Nothing in this file reads
  // that suggestion: only the wording on the bill, or an answer the family gave
  // (line.confirmed), reaches a rule.
  // "not sure" is not an answer
  const given = l => (l.confirmed && l.confirmed !== "unsure" ? l.confirmed : "");
  const STENT_ANSWERS = { coronaryStentDES: "des", coronaryStentBMS: "bms" };

  function capFor(l, kneeBill) {
    const name = l.name || "";
    const printed = findCap(name, kneeBill);
    const answer = given(l);
    // where the bill prints the type, the bill's own wording stands
    if (STENT_ANSWERS[answer] && (!printed || printed.key === "stent_untyped") && !OTHER_SITE_RE.test(name)) {
      const cap = caps().find(c => c.key === STENT_ANSWERS[answer]);
      if (cap)
        return {
          ...cap,
          note: `The bill does not print the type. The family confirmed it as ${
            answer === "coronaryStentDES" ? "drug eluting" : "bare metal"
          }, so please state the type in writing.`
        };
    }
    if (/^knee:/.test(answer) && !printed) {
      const cap = kneeCeiling(answer.slice(5), /revision/i.test(name) ? "revision" : "primary", name);
      if (cap)
        return { ...cap, note: `The bill does not name the component. The family confirmed it, so please state it in writing. ${cap.note}`.trim() };
    }
    return printed;
  }

  // Lines whose own wording leaves the rule short of an answer
  const saysStent = stentLine;
  const saysKneeDevice = kneeWholeLine;

  // What a person has to be asked about this line before a rule can use it:
  // "stent" (which type), "knee" (which component), "kind" (what is it at all)
  function unclear(l, kneeBill) {
    const name = l.name || "";
    if (!name.trim() || l.tax) return null;
    // a stent line is asked about before the procedure filter, so "PTCA stent"
    // with no type printed still asks which stent it is
    if (stentLine(name)) {
      const cap = findCap(name, kneeBill);
      return !cap || cap.key === "stent_untyped" ? "stent" : null;
    }
    // a whole knee implant is asked about even when its wording carries a
    // service word: "replacement" in "Total knee replacement" names the device,
    // and kneeWholeLine has already ruled out the wordings that mean the work
    if (!NOT_DEVICE_RE.test(name) || saysKneeDevice(name)) {
      const cap = findCap(name, kneeBill);
      if (cap && cap.key === "stent_untyped") return "stent";
      if (cap) return null;
      if (saysStent(name)) return "stent";
      if (saysKneeDevice(name)) return "knee";
    }
    return chargeKind({ name }) === "unclear" ? "kind" : null;
  }

  /* ---------------- what a stent line has to show ---------------- */
  // Names seen on Indian bills. They are used to recognise that a brand or a
  // maker is printed, never to decide which ceiling applies.
  const STENT_BRAND_RE = /\b(xience|promus|synergy|resolute|onyx|endeavor|ultimaster|orsiro|supraflex|biomime|tetriflex|tetrilimus|evermine|meres|yukon|biofreedom|biomatrix|nobori|coroflex|cre8|firehawk|abluminus|mistent|absorb|taxus|cypher|multi[\s-]?link|integrity|driver|rebel|liberte|veriflex|pro[\s-]?kinetic|omega|tsunami|kaname|combo)\b/i;
  const STENT_MAKER_RE = /\b(abbott|boston\s*scientific|medtronic|terumo|biotronik|meril|sahajanand|smt|translumina|biosensors|b\.?\s*braun|concept\s*medical|relisys|vascular\s*concepts|opto\s*circuits|eurocor|alvimedica|micro\s*port|envision\s*scientific|cordis|kaneka|lepu)\b/i;
  // a line whose words are only a stent maker's name is not called a stent on
  // that alone: the app asks, and only a price above the ceiling raises it
  const stentMaker = name => STENT_MAKER_RE.test(String(name || "")) && !stentLine(name);
  const STENT_WORDS = new Set(
    ("coronary cardiac stent stents drug eluting coated des bms bare metal metallic bioresorbable vascular scaffold system size mm with and the for " +
      "sirolimus everolimus zotarolimus biolimus paclitaxel cobalt chromium platinum steel polymer free artery left right anterior descending " +
      "circumflex lad lcx rca main implant device charge charges cost price qty nos unit units hsn sac code non number batch lot type brand name " +
      "angioplasty ptca pci stenting implantation procedure insertion deployment " +
      "manufacturer manufactured maker make mfr mfg mfd importer imported exp expiry date gst inr rs not mentioned available nil").split(" ")
  );

  const isCoronaryStent = (l, kneeBill) => {
    const name = l.name || "";
    if (STENT_ANSWERS[l.confirmed]) return true;
    if (given(l)) return false;
    // the stent path runs first: "PTCA stent (DES)" is the stent, and the words
    // that make a line a procedure are already handled by stentLine
    if (stentLine(name)) {
      const cap = findCap(name, kneeBill);
      return !cap || /^(des|bms|stent_untyped)$/.test(cap.key) || STENT_BRAND_RE.test(name);
    }
    if (NOT_DEVICE_RE.test(name) || OTHER_SITE_RE.test(name)) return false;
    return saysStent(name) && STENT_BRAND_RE.test(name);
  };

  // Reads the four things off the line as printed and any detail rows under it
  function stentDetails(l) {
    const text = [l.name, l.raw, ...(l.details || [])].filter(Boolean).join(" | ");
    const blank = "(?!\\s*(?:nil|n\\/?a|not|none)\\b)";
    const labelled = word => new RegExp(`\\b(?:${word})\\s*[:.\\-]+\\s*${blank}[\\p{L}\\p{N}]{2,}`, "iu").test(text);
    const type = /eluting|\bdes\b|bare\s*metal|\bbms\b|bioresorbable|\bbvs\b|drug[\s-]*coated/i.test(text);
    const manufacturer =
      STENT_MAKER_RE.test(text) || labelled("manufacturer(?:\\s*name)?|manufactured\\s*by|mfr|mfd\\s*by|mfg\\s*by|maker|importer|imported\\s*by|marketed\\s*by");
    const batch = /\b(?:batch|lot|b\.\s*no|serial\s*no|s\/n)\b\s*(?:no\.?|number)?\s*[:.#\-]*\s*(?=[a-z\/-]*\d)[a-z0-9][a-z0-9\/-]+/i.test(text);
    let brand = STENT_BRAND_RE.test(text) || labelled("brand(?:\\s*name)?|make|model");
    let maybeBrand = "";
    if (!brand) {
      // a word this file does not know may well be the brand, so it is not
      // reported as missing. The family is told which word was taken for it.
      const rest = String(l.name || "").replace(/\([^)]*[\u0900-\u0BFF][^)]*\)/g, " ").replace(STENT_MAKER_RE, " ").match(/\p{L}[\p{L}\p{M}]{2,}/gu) || [];
      maybeBrand = rest.find(w => !STENT_WORDS.has(w.toLowerCase())) || "";
      brand = Boolean(maybeBrand);
    }
    return { type, brand, manufacturer, batch, maybeBrand };
  }

  function stentDetailFlags(lines, kneeBill) {
    const groups = new Map();
    for (const l of lines || []) {
      if (l.tax || (Number(l.amount) || 0) <= 0 || !isCoronaryStent(l, kneeBill)) continue;
      const d = stentDetails(l);
      const missing = [
        ["type", "type (bare metal or drug eluting)"],
        ["brand", "brand"],
        ["manufacturer", "manufacturer"],
        ["batch", "batch number"]
      ].filter(([k]) => !d[k]);
      if (!missing.length) continue;
      const key = `${norm(l.name)}|${missing.map(m => m[0]).join()}`;
      if (!groups.has(key)) groups.set(key, { l, d, missing, ids: [] });
      groups.get(key).ids.push(l.id);
    }
    const list = a => (a.length > 1 ? `${a.slice(0, -1).join(", ")}${a.length > 2 ? "," : ""} and ${a[a.length - 1]}` : a[0]);
    return [...groups.values()].map(({ l, d, missing, ids }) => ({
      level: "medium",
      code: "Stent details",
      title: `“${l.name}” does not show the ${list(missing.map(m => m[1]))}`,
      detail:
        `NPPA requires a hospital that bills the patient directly to show the stent's type, brand, manufacturer or importer and batch number separately on the bill. ` +
        `As read here, this line does not show the ${list(missing.map(m => m[1]))}. ` +
        (d.maybeBrand ? `“${d.maybeBrand}” was taken as the brand. ` : "") +
        `Please issue the bill with these details and the sticker for each stent.`,
      money: 0,
      missing: missing.map(m => m[0]),
      source: "NPPA notification of 12 February 2018, details a stent bill must show",
      ids
    }));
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
  const GRAND_TOTAL_RE = /(grand\s*total|total\s*hospital\s*(?:bill|charges?|amount)|net\s*amount\s*payable|total\s*bill\s*amount|final\s*bill\s*amount|bill\s*total)/i;
  const TOTAL_RE = /(net\s*amount|net\s*payable|net\s*total|balance\s*payable|balance\s*amount|gross\s*amount|gross\s*bill|amount\s*payable|total\s*amount|sub\s*total|gross\s*total|total\s*charges|balance\s*due|amount\s*due|remaining\s*amount|^total\b)/i;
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

  // "500mg", "1 g", "0.9%", "5000 IU": what tells two strengths of one drug apart
  const STRENGTH_RE = /\b\d+(?:\.\d+)?\s*(?:mcg|mg|gms?|g|kg|ml|ltr|iu|mm|cm|meq|%)(?:\s*\/\s*\d*(?:\.\d+)?\s*(?:mg|ml|g))?(?![a-z0-9])/gi;
  const BATCH_TOKEN_RE = /\b(?:(?:batch|lot)\s*(?:no\.?|number)?|serial\s*(?:no\.?|number)|s\/n|b\.\s*no\.?)\s*[:.#-]*\s*(?=[a-z\/-]*\d)[a-z0-9][a-z0-9\/-]*/gi;
  const DETAIL_ROW_RE = /^\s*[-\u2022*]?\s*(?:(?:brand(?:\s*name)?|make|model|type|category|stent\s*type|manufacturer(?:\s*name)?|manufactured\s*by|mfr|mfg|mfd|maker|importer|imported\s*by|marketed\s*by|batch|lot|expiry|exp)\s*(?:no\.?|number|by|date)?\s*:|(?:batch|lot|serial)\s*(?:no\.?|number)\b)/i;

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
    // "Total" followed by a word the glossary does not know is not the bill's total
    if (/[\u0900-\u0BFF]/.test(label) && !GRAND_TOTAL_RE.test(label)) return false;
    if (/\b(paid|received|refund|discount)\b/.test(norm(label))) return false;
    if (GRAND_TOTAL_RE.test(label)) return true;
    if (!TOTAL_RE.test(label)) return false;
    const words = norm(label).split(" ").filter(Boolean);
    if (words[0] === "total" && words.length > 3) return false;
    return true;
  }

  // "Total Room Charges", "Pharmacy Total" and "Sub total - Investigations" are
  // the total of one section. Every word besides "total" has to be the name of a
  // section, so "Total knee replacement" and "Total Protein" stay charges.
  const SECTION_WORD_RE = /^(rooms?|rent|ward|bed|icu|iccu|nicu|stay|accommodation|nursing|pharmacy|medicines?|medications?|medical|drugs?|consumables?|disposables?|investigations?|lab|laboratory|pathology|radiology|imaging|diagnostics?|tests?|procedures?|surgery|surgical|surgeons?|operation|theatre|theater|ot|cath|anaesthesia|anesthesia|anaesthetist|doctors?|doctor s|consultants?|consultations?|visits?|professional|implants?|devices?|equipment|materials?|diet|food|ambulance|physiotherapy|blood|bank|oxygen|monitoring|emergency|miscellaneous|misc|others?|services?|package)$/;
  const SECTION_FILL_RE = /^(total|sub|subtotal|charges?|fees?|bill|amount|cost|section|for|of|and|the|care|s)$/;
  const CLINICAL_TOTAL_RE = /(knee|\bhip\b|replacement|arthro|protein|leu[ck]ocyte|\bcount\b|bilirubin|cholesterol|thyro|ectomy|plasty|scopy|\biron\b|\bige\b|parenteral)/i;

  // which charge lines belong to a section
  const SECTION_TOPICS = [
    [/room|rent|ward|\bbed|icu|stay|accommodation/i, n => /room|\brent\b|\bward\b|\bbeds?\b|\bicu\b/i.test(n)],
    [/nursing/i, n => /nursing/i.test(n)],
    [/pharmacy|medic(?:ine|ation|al)|drug|consumable|disposable/i, n => /pharmacy|medicine/i.test(n) || chargeKind({ name: n }) === "dose"],
    [/investigat|\blab|patholog|radiolog|imaging|diagnos|\btest/i, n => /investigat|\blab\b/i.test(n) || chargeKind({ name: n }) === "test"],
    [/consult|doctor|visit|professional/i, n => /consult|doctor|visit|surgeon|\bfee/i.test(n)],
    [/implant|device/i, n => chargeKind({ name: n }) === "device"],
    [/surg|operation|theat|\bot\b|procedure|\bcath\b|ana?esth/i, n => /surg|operation|theat|\bot\b|procedure|\bcath\b|ana?esth|plasty|ectomy|scopy|replacement/i.test(n)]
  ];

  function isSectionTotal(line) {
    const label = norm(labelOf(line));
    if (!/\b(sub ?)?total\b/.test(label) || CLINICAL_TOTAL_RE.test(label)) return false;
    if (/\b(paid|received|refund|discount)\b/.test(label) || GRAND_TOTAL_RE.test(labelOf(line))) return false;
    const words = label.split(" ");
    const named = words.filter(w => !SECTION_FILL_RE.test(w));
    if (named.length && named.every(w => SECTION_WORD_RE.test(w))) return true;
    return words[0] === "total" && named.length > 0 && /^charges?$/.test(words[words.length - 1]);
  }

  // Money paid by the patient, an insurer or a scheme settles the bill. It is
  // never a charge. An insurer's desk or processing fee is a charge.
  const PAYER_RE = /\b(insurance|insurers?|tpa|mediclaim|cashless|pm ?jay|ayushman|cghs|echs|esic?|cmchis|aarogyasri|scheme|corporate)\b/;
  const METHOD_RE = /\b(card|cash|upi|cheque|neft|rtgs|imps|online|gpay|google pay|phonepe|paytm|net ?banking|bank transfer|patient|attendant|relative|family|self)\b/;
  const PAID_RE = /\b(paid|payments?|received|settled|settlement|remitted|collected|reimbursed)\b/;
  const FEE_RE = /\b(fees?|charges?|form|processing|desk)\b/;
  const PATIENT_SHARE_RE = /\b(co ?pay(ment)?|patient share|patient portion|patient payable|payable by (the )?patient)\b/;

  function isPaymentRow(line) {
    const label = norm(labelOf(line));
    if (!label || /\b(parking|visit)\b/.test(label) || PATIENT_SHARE_RE.test(label)) return false;
    const starts = /^(less |amount |total |cash |card )?(paid|payments?|received)\b/.test(label);
    if (FEE_RE.test(label) && !starts) return false;
    if (PAID_RE.test(label) && (PAYER_RE.test(label) || METHOD_RE.test(label))) return true;
    if (/^((advance|part|final|interim) )?payments?$/.test(label)) return true;
    if (!PAYER_RE.test(label) || /\b(approved|sanctioned|pre ?auth|eligible|limit|sum insured|policy)\b/.test(label)) return false;
    // "Insurance 4,000", "Insurance amount", "Covered by insurance", "TPA share"
    return /\b(amount|share|portion|contribution|cover(ed|age)?|claim|payable)\b/.test(label) || label.split(" ").every(w => PAYER_RE.test(w) || w === "company");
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
          // of two readings that balance, the one nearer the amount wins, so a
          // number inside the name ("Dolo 650", "3 days") stays in the name
          if (score && (!best || score > best.score || (score === best.score && score === 3 && i > best.at))) {
            best = { qty, rate, amount: last, hasQty: true, discount: hasDiscount ? diff : 0, score, at: i };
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
    // rows that are not charges: section totals and money already paid
    const sections = [];
    const payments = [];
    let sectionStart = 0;
    let statedTotal = 0;
    // a sub total is the figure before tax or before a payment, so it is the
    // bill's total only when nothing better is printed; a balance due is what
    // the family is asked to pay and beats it
    let subTotal = 0;
    let payableTotal = 0;
    let credits = 0;
    let firstNamed = "";
    let id = 0;

    for (const raw of String(text || "").split(/\r?\n/)) {
      const printed = raw.replace(/\s+/g, " ").trim();
      if (!printed) continue;
      // a Tamil or Hindi row is read through the glossary, so the rules below see
      // the same words they see on an English bill
      const heard = G.BillLang ? G.BillLang.toEnglish(printed) : { text: printed, changed: false };
      const line = heard.text;
      if (PAGE_RE.test(line)) continue;

      // header facts, wherever they appear
      const billNo = line.match(/bill\s*(?:no\.?|number)\s*[:#-]?\s*([A-Za-z0-9\/-]+)/i);
      if (billNo) meta.billNo = billNo[1];
      const date = line.match(/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/);
      if (date && !meta.date) meta.date = date[1];
      const patient = line.match(/patient\s*(?:name)?\s*[:\-]\s*([\p{L}\p{M} .]{3,40})/iu);
      if (patient) meta.patient = patient[1].replace(/\s+(ip|uhid|age|sex|gender)\b.*$/i, "").trim();

      // a quantity printed as "(2 nos)" or "x2" is a quantity, not a rate
      const qtyMatch =
        line.match(/\(\s*(\d{1,3})\s*(?:nos?|no\.?|units?|pcs?)\s*\)/i) ||
        line.match(/\b(\d{1,3})\s*(?:nos?|no\.?|units?|pcs?)\b/i) ||
        line.match(/[\u00d7x]\s*(\d{1,3})\b/i);
      const qtyHint = qtyMatch ? Number(qtyMatch[1]) : 0;

      // a strength, a size or a test code is part of the name, not an amount. It is
      // held aside while the numbers are read and put back into the name after.
      const kept = [];
      const hold = m => (kept.push(m.trim()), ` ${String.fromCharCode(0xe000 + kept.length - 1)} `);
      const restore = s => s.replace(/[\ue000-\uf8ff]/g, c => kept[c.charCodeAt(0) - 0xe000]);
      const serialAt = line.match(/^\s*(\d{1,3})(?:\s*[.)]\s+|\s+(?=\p{L}))/u);

      // numbers, after dropping a leading serial number and any dosage tokens
      const body = line
        .replace(/^\s*\d{1,3}\s*[.)]\s+/, " ")
        .replace(/^\s*\d{1,3}\s+(?=\p{L})/u, " ")
        .replace(BATCH_TOKEN_RE, " ")
        .replace(/\bexp(?:iry)?\.?\s*(?:date)?\s*[:.-]*\s*\d{1,2}[\/-]\d{2,4}\b/gi, " ")
        .replace(/\(\s*\d{1,3}\s*(?:nos?|no\.?|units?|pcs?)\s*\)/gi, " ")
        .replace(/\b\d{1,3}\s*(?:nos?|pcs?)\b/gi, " ")
        .replace(STRENGTH_RE, hold)
        .replace(/\b\d+(?:\.\d+)?\s*[x\u00d7]\s*\d+(?:\.\d+)?\b/gi, hold)
        .replace(/\b(?!rs|inr)[A-Za-z]{1,3}\d{1,3}\b/gi, hold)
        .replace(/\b\d{1,3}[A-Za-z]{1,2}\b/g, hold)
        .replace(/\b(?:hsn|sac)(?:\s*code)?\s*[:#-]?\s*\d{4,8}\b/gi, " ")
        .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, " ")
        .replace(/\b\d{1,2}[\s\/.-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s\/.,-]*\d{2,4}\b/gi, " ")
        .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{2,4}\b/gi, " ")
        .replace(/\(\s*\d{1,3}\s*(?:nos?|no\.?|units?|pcs?)\s*\)/gi, " ")
        .replace(/\b\d{1,3}\s*(?:nos?|no\.?|units?|pcs?)\b/gi, " ")
        .replace(/[\u00d7x]\s*\d{1,3}\b/gi, " ")
        .replace(/\b\d{8}\b/g, " ")
        .replace(/\b\d+(?:\.\d+)?\s*(?:mg|ml|mcg|gm|g|mm|cm|iu|%)\b/gi, " ");
      const found = [...body.matchAll(NUMBER_RE)].filter(m => Number.isFinite(num(m[0])));
      const numbers = found.map(m => num(m[0]));

      // "Brand: ...", "Batch No: ..." printed under a device belongs to the line
      // above it. A batch number is never an amount.
      if (DETAIL_ROW_RE.test(line) && !/\d,\d{2,3}|\.\d{2}\s*$/.test(line)) {
        const above = lines[lines.length - 1];
        if (above) (above.details = above.details || []).push(line);
        continue;
      }

      if (!firstNamed && !numbers.length && line.length > 3 && !HEADER_RE.test(line)) firstNamed = G.BillLang ? G.BillLang.mendTamil(printed).replace(/[\u200B-\u200D\uFEFF]/g, "") : printed;

      // money already paid, by anyone, settles the bill. It is not a charge.
      if (numbers.length && isPaymentRow(line)) {
        const amount = Math.abs(numbers[numbers.length - 1]);
        payments.push({ name: labelOf(line), amount });
        credits += amount;
        continue;
      }
      // a payer's approved figure is a note about cover, not a charge
      if (/\b(tpa|approved\s*amount|sanctioned\s*amount)\b/i.test(line) && numbers.length && !FEE_RE.test(norm(labelOf(line)))) continue;
      // the patient's share is what is left to pay, so it is not a charge either
      if (numbers.length && PATIENT_SHARE_RE.test(norm(labelOf(line)))) {
        if (/payable/i.test(line)) statedTotal = statedTotal || numbers[numbers.length - 1];
        continue;
      }
      // the total of one section, never a charge
      if (numbers.length && isSectionTotal(line)) {
        const amount = numbers[numbers.length - 1];
        // do the lines just above it add up to it?
        let run = 0;
        const matched = lines.slice(sectionStart).reverse().some(l => Math.abs((run += Number(l.amount) || 0) - amount) < 1);
        sections.push({ name: labelOf(line), amount, matched, alone: lines.length === sectionStart });
        sectionStart = lines.length;
        continue;
      }

      if (numbers.length && GRAND_TOTAL_RE.test(labelOf(line))) {
        statedTotal = numbers[numbers.length - 1];
        continue;
      }
      if (numbers.length && isTotalRow(line)) {
        const label = labelOf(line);
        // a balance due is the payable figure, so it never replaces a stated total
        const bal = /(balance\s*due|amount\s*due|net\s*payable)/i.test(label);
        const sub = /^\s*sub\s*-?\s*total\b|^\s*subtotal\b/i.test(label);
        if (bal) payableTotal = payableTotal || numbers[numbers.length - 1];
        else if (sub) subTotal = subTotal || numbers[numbers.length - 1];
        else statedTotal = numbers[numbers.length - 1];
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

      // header lines carry at most one number, charge lines carry rate and amount
      const idLike = /\d{2,}\s*\/\s*\d{2,}/.test(line);
      if (HEADER_RE.test(line) && (numbers.length < 2 || idLike)) continue;
      if (!numbers.length) continue;

      const read = readAmounts(numbers, qtyHint);
      const nameEnd = found[read.score === 3 ? read.at : 0].index;
      const tidy = s => restore(s).replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/[\s.:\-–—(]+$/, "").trim();
      let name = tidy(body.slice(0, nameEnd));
      if (name.length < 3) name = line;
      // a strength printed after the quantity still tells two medicines apart
      for (const c of body.slice(nameEnd).match(/[\ue000-\uf8ff]/g) || []) {
        const token = restore(c);
        if (new RegExp(STRENGTH_RE.source, "i").test(token)) name += ` ${token}`;
      }
      // the hospital has to recognise its own line, so the printed words stay
      if (heard.changed) {
        const own = labelOf(G.BillLang.mendTamil(G.BillLang.digits(printed)).replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/^\s*\d{1,3}\s*[.)]?\s+(?=\p{L})/u, ""));
        if (own && own !== name) name = `${name} (${own})`;
      }

      // an address, phone or GST line read as a charge is noise, not a charge
      const contactLike = /\bgstin\b|\b[a-z]{5}\d{4}[a-z]\b|\b\d{7,}\b|\bph\b\s*[:.-]?\s*\d|\btel\b\s*[:.-]?\s*\d|\bmob(?:ile)?\b\s*[:.-]?\s*\d/i.test(line);
      const medicalLike = /(charge|fee|room|nursing|stent|implant|medicine|pharmacy|investigat|test|scan|procedure|consumable|diet|consult|icu|ot\b|surg)/i.test(name);
      if (contactLike && !medicalLike) continue;

      let qty = read.qty, rate = read.rate, amount = read.amount, hasQty = read.hasQty;
      const discount = read.discount || 0;
      if (qty > 10000) { qty = 1; hasQty = false; }

      if (NEG_RE.test(line)) {
        amount = -Math.abs(amount);
        rate = -Math.abs(rate);
      }

      const lineDate = (line.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})\b/) || [])[1] || "";
      lines.push({ id: `l${++id}`, name, qty, rate, amount, hasQty, date: lineDate, raw: line, ...(serialAt ? { serial: Number(serialAt[1]) } : {}), ...(discount ? { discount } : {}) });

    }

    if (firstNamed && !meta.hospital) meta.hospital = firstNamed;
    // `bare` marks a section the hospital has not itemised: no line on the bill
    // belongs to it
    for (const s of sections) {
      const topic = SECTION_TOPICS.find(([re]) => re.test(s.name));
      s.bare = !s.matched && (topic ? !lines.some(l => !l.tax && topic[1](l.name)) : s.alone);
      delete s.matched;
      delete s.alone;
    }
    return { lines, statedTotal: statedTotal || payableTotal || subTotal, credits, meta, sections, payments };
  }

  /* ---------------- audit ---------------- */
  const DAILY_RE = /(room|nursing|bed|doctor|consultation|visit|diet|attendant|monitor|oxygen|dressing|physio)/i;
  // a device or a test can legitimately appear twice on one bill, so a repeat
  // there is a question with no money attached, not an overcharge
  const UNIT_RE = /(stent|implant|component|prosthe|pacemaker|valve\b|balloon|catheter|\blead\b|plate\b|screw|\bnail\b|mesh|graft|filter\b|coil\b|\biol\b|lens)/i;
  const TEST_RE = /(\bscan\b|\bmri\b|\bct\b|x-?ray|\becg\b|echo|ultrasound|sonograph|biopsy|\btest\b|profile|\bcount\b|culture|assay|histopath|haematolog|hematolog)/i;
  // a medicine or a consumable is billed dose by dose and piece by piece, so the
  // same line again is another dose, not the same charge printed twice
  const CONSUMABLE_RE = /(syringe|needle|glove|gauze|bandage|plaster\b|cotton|cannula|venflon|stop\s?cock|\b(?:3|three)[\s-]?way|(?:iv|infusion|drip|transfusion|extension|dressing)\s*(?:set|line|kit|pad|material)|suture|vicryl|prolene|ethilon|\bmask\b|gown|drape|under\s?pad|diaper|uro\s?bag|urine\s*bag|ryles|electrode|lancet|tegaderm|micropore|betadine|swab|\bppe\b|foley|suction\s*catheter|iv\s*catheter|(?:hme|bacterial)\s*filter|disposable|consumable|\bprbc\b|packed\s*(?:red\s*)?cell|\bffp\b|plasma)/i;
  const DRUG_RE = /(\binj(?:ection)?s?\b|\btab(?:let)?s?\b|\bcap(?:sule)?s?\b|\bsyp\b|syrup|suspension|\bvials?\b|\bamp(?:oule)?s?\b|\binfusion\b(?!\s*pump)|\bdrops\b|ointment|\bcream\b|\bgel\b|lotion|inhaler|respule|\bneb\b|sachet|suppositor|\biv\s*fluids?\b|\bns\b|\brl\b|\bdns\b|ringer|saline|dextrose|insulin|heparin|albumin|adrenaline|atropine|\bcef[a-z]+|\b[a-z]+(?:cillin|mycin|micin|floxacin|nidazole|conazole|prazole|penem|setron)\b|paracetamol|tramadol|diclofenac|furosemide)/i;
  const SERVICE_RE = /(charge|\bfees?\b|\brent\b|nursing|\broom|\bbeds?\b|\bward\b|\bicu\b|consult|\bvisit|doctor|surgeon|surgery|surgical|procedure|theatre|\bot\b|anaesth|anesth|ambulance|\bdiet|\bfood\b|service|package|pharmacy|medicines?\b|investigation|physio|therapy|dialysis|monitor|oxygen|dressing|attendant|registration|miscellaneous|operation|plasty|ectomy|scopy|delivery|transfusion|laundry|housekeeping|waste|\bcath\b|equipment|ventilator|parking|pump|certificate)/i;
  // words that make a medicine or a consumable line a service or a lump sum
  const LUMP_RE = /(charge|\bfees?\b|administration|pharmacy|\bpump\b)/i;

  const CONFIRMED_KIND = {
    coronaryStentDES: "device", coronaryStentBMS: "device", device: "device",
    dose: "dose", test: "test", service: "service"
  };

  // What a repeat of this line can mean. The model's reading is not used here:
  // only the wording, or what the family confirmed.
  function chargeKind(l) {
    const name = l.name || "";
    const told = CONFIRMED_KIND[l.confirmed] || (/^knee:/.test(l.confirmed || "") ? "device" : "");
    if (told) return told;
    const strong = new RegExp(STRENGTH_RE.source.replace("|mm|cm", ""), "i").test(name);
    if (CONSUMABLE_RE.test(name)) return LUMP_RE.test(name) ? (/pharmacy/i.test(name) ? "service" : "unclear") : "dose";
    if (UNIT_RE.test(name)) return "device";
    if (DRUG_RE.test(name)) return LUMP_RE.test(name) && !strong ? "unclear" : "dose";
    if (TEST_RE.test(name)) return "test";
    if (strong && !/(charge|\bfees?\b)/i.test(name)) return "dose";
    return SERVICE_RE.test(name) ? "service" : "unclear";
  }

  // The one mark on paper that tells a re-printed medicine row from a second
  // dose is the row number. It counts only when the bill really numbers its rows:
  // three or more different numbers, never going back. A quantity printed first,
  // or numbering that restarts on every page or day, proves nothing.
  function numbersItsRows(lines) {
    const seen = lines.map(l => Number(l.serial) || 0).filter(Boolean);
    return new Set(seen).size >= 3 && seen.every((n, i) => !i || n >= seen[i - 1]);
  }

  // "500 mg" and "500mg", "1 gm" and "1g" are the same strength
  const sameName = s =>
    norm(
      String(s || "")
        .toLowerCase()
        .replace(/(\d)\.(\d)/g, "$1p$2")
        .replace(/(\d)\s*gms?\b/g, "$1g")
        .replace(/(\d)\s+(mcg|mg|g|ml|iu|mm|cm|%)(?![a-z])/g, "$1$2")
    );

  function auditBill(inputLines, statedTotal, credits, billDate, summary) {
    const sections = (summary && summary.sections) || [];
    // the caller says whether the rows were checked against the paper. Until it
    // does, a bill whose rows do not reconcile is a question, not an accusation:
    // a row missed by the reader looks exactly like a charge with no line.
    const rowsConfirmed = !(summary && summary.rowsConfirmed === false);
    const day = billDay(billDate) || new Date().toISOString().slice(0, 10);
    const all = (inputLines || []).filter(l => (Number(l.amount) || 0) !== 0 || l.name);
    const lines = all.filter(l => !l.tax);
    const tax = all.filter(l => l.tax).reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const flags = [];
    const kneeBill = kneeBillOf(lines);
    const sum = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
    const net = sum - (Number(credits) || 0) + tax;

    // Sections printed only as a total. They are never charges, but they are part
    // of what the stated total adds up, so they are not "a lump sum with no line".
    const bare = sections.filter(s => s.bare);
    const bareSum = bare.reduce((a, s) => a + (Number(s.amount) || 0), 0);
    const owed = Number(credits) || 0;
    const agrees = total => Math.abs(statedTotal - total) < 1;

    // 1. lines against the stated total. A bill may state the gross total or the
    // balance left after an advance, so either one counts as a match.
    const fromLines = [sum + tax, net];
    const withSections = bareSum ? fromLines.map(n => n + bareSum) : [];
    const linesExplain = statedTotal > 0 && fromLines.some(agrees);
    if (statedTotal > 0 && (lines.length || bareSum) && ![...fromLines, ...withSections].some(agrees)) {
      // compare with whichever figure the bill is closest to
      const options = lines.length ? [...fromLines, ...withSections] : withSections;
      const base = options.reduce((a, n) => (Math.abs(statedTotal - n) < Math.abs(statedTotal - a) ? n : a));
      const diff = statedTotal - base;
      const what = !lines.length ? "section totals" : withSections.includes(base) && !fromLines.includes(base) ? "itemised lines and section totals" : "itemised lines";
      if (!rowsConfirmed) {
        // the rows have not been checked against the paper, so the gap is asked
        // about instead of being written into the letter as a charge
        flags.push({
          level: "info",
          code: "Unread row",
          needsRows: true,
          title:
            diff > 0
              ? `The rows read from this bill are ${money(diff)} short of its total`
              : `The rows read from this bill are ${money(Math.abs(diff))} more than its total`,
          detail:
            `The ${what} add up to ${money(base)}, but the bill states ${money(statedTotal)}. ` +
            (diff > 0
              ? `${money(diff)} is not on any row read from this bill. A photo can miss a line, and a line the reader missed looks the same as a charge with no line behind it. `
              : `The bill states ${money(Math.abs(diff))} less than the rows, so something was taken off that is not on the rows. `) +
            `Check the paper against the rows above: add the line if it is there, and correct it if it was read wrongly. If the paper has no such line, that is a question to put to the hospital. Nothing is claimed about this amount until you confirm the rows match the paper.`,
          money: 0,
          source: "Arithmetic check on the bill's own numbers",
          ids: []
        });
      } else {
        flags.push({
          level: "high",
          code: "Arithmetic",
          title: lines.length ? "The lines do not add up to the stated total" : "The section totals do not add up to the stated total",
          detail:
            `The ${what} add up to ${money(base)}, but the bill states ${money(statedTotal)}. ` +
            (diff > 0
              ? `${money(diff)} is charged with no line to explain it.`
              : `The total is ${money(Math.abs(diff))} lower than the lines, so check what was removed.`),
          money: diff > 0 ? diff : 0,
          source: "Arithmetic check on the bill's own numbers"
        });
      }
    }
    if ((bare.length && !linesExplain) || (!lines.length && statedTotal > 0)) {
      flags.push({
        level: "info",
        code: "Summary bill",
        title: lines.length ? "Part of this bill is not itemised" : "This is a summary, not an itemised bill",
        detail:
          (bare.length
            ? `${bare.map(s => `${s.name} (${money(s.amount)})`).join(", ")} ${bare.length > 1 ? "are" : "is"} printed only as a total. `
            : `Only the total of ${money(statedTotal)} is printed. `) +
          "A section total is not a charge that can be checked. Ask for the itemised bill, with every room day, medicine, test and device on its own line with its quantity and rate.",
        money: 0,
        source: "Summary rows on the bill, which are not counted as charges",
        ids: []
      });
    }

    // 2. repeated charges
    const groups = new Map();
    for (const l of lines) {
      const key = `${sameName(l.name)}|${Math.round((Number(l.amount) || 0) * 100)}|${l.date || ""}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(l);
    }
    const numbered = numbersItsRows(lines);
    for (const [, group] of groups) {
      if (group.length < 2) continue;
      if (Number(group[0].amount || 0) <= 0) continue;
      const kind = chargeKind(group[0]);
      if (kind === "dose") {
        // each line is its own dose, unless the same numbered row is on the bill twice
        const rows = new Map();
        for (const l of numbered ? group.filter(x => x.serial) : []) rows.set(l.serial, [...(rows.get(l.serial) || []), l]);
        for (const [serial, copies] of rows) {
          if (copies.length < 2) continue;
          const over = copies.slice(1).reduce((a, l) => a + Number(l.amount || 0), 0);
          flags.push({
            level: "high",
            code: "Repeat",
            title: `Row ${serial}, “${copies[0].name}”, is printed ${copies.length} times`,
            detail: `Separate doses carry separate row numbers. Row ${serial} appears ${copies.length} times with the same number, name, strength and amount, so the same row has been printed again. Ask for ${money(over)} to be removed.`,
            money: over,
            potential: 0,
            source: `Lines ${copies.map(l => l.id).join(", ")}`,
            ids: copies.map(l => l.id)
          });
        }
        continue;
      }
      if (kind === "unclear") {
        flags.push({
          level: "info",
          code: "Repeat (unclear)",
          title: `“${group[0].name}” appears ${group.length} times`,
          detail: "The line does not say what it is. If it is a medicine or a consumable, each line can be a separate dose or piece. Nothing is claimed against it: ask what it is and for the record of each issue.",
          money: 0,
          source: `Lines ${group.map(l => l.id).join(", ")}`,
          ids: group.map(l => l.id)
        });
        continue;
      }
      const excess = group.slice(1).reduce((a, l) => a + Number(l.amount || 0), 0);
      const unit = kind === "device";
      const test = kind === "test";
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
      // a line that names a stent is checked even when it also says PTCA or
      // angioplasty: those words name the work, and the stent is still a device.
      // A line whose own wording is the work - the insertion, the implantation,
      // the deployment, the procedure, the fee - is never priced against a
      // ceiling, however the biller words it. stentLine reads the same list, so
      // a service line cannot fall through both checks.
      // A whole knee implant is checked before the service-word filter for the
      // same reason: "Total knee replacement" is the implant, and kneeWholeLine
      // has already ruled out the wordings that bill the operation.
      const stent = stentLine(l.name);
      if (!stent && !saysKneeDevice(l.name) && NOT_DEVICE_RE.test(l.name)) continue;
      const cap = capFor(l, kneeBill);
      const gstPct = (G.PRICE_CAPS && G.PRICE_CAPS.gstPct) || 0;
      const perUnit0 = (Number(l.amount) || 0) / (Number(l.qty) || 1);
      // a brand name ("Xience Alpine stent") does not say which ceiling applies, so
      // the app asks which stent it is instead of putting money on a guess. The
      // wording on the line raises this question, never the model's reading.
      if (!cap) {
        if (!given(l) && saysStent(l.name)) {
          flags.push({
            level: "info",
            code: "Ceiling category",
            title: `Which stent is “${l.name}”?`,
            detail:
              "The line says stent, but not whether it is drug eluting or bare metal, and the two ceilings are far apart. Ask for the sticker and the brand, then the right ceiling applies.",
            money: 0,
            source: "NPPA coronary stent ceilings, S.O. 1587(E) of 25 March 2026",
            ids: [l.id]
          });
        } else if (!given(l) && stentMaker(l.name)) {
          // a line that only names a maker: the price alone cannot say the line
          // is a stent, so the app asks instead of asserting a ceiling
          const des = caps().find(c => c.key === "des");
          if (des && perUnit0 > des.cap * (1 + gstPct / 100) * 1.0001)
            flags.push({
              level: "info",
              code: "Ceiling category",
              title: `Is “${l.name}” a coronary stent?`,
              detail:
                `“${l.name}” is the name of a company that makes coronary stents, and ${money(
                  perUnit0
                )} is above the drug eluting ceiling of ${money(
                  des.cap
                )} plus GST, which is the highest of the two stent ceilings. If this line is a stent, the ceiling applies to it. Ask for the sticker, the invoice and the batch number, and what the device is.`,
              money: 0,
              source: "NPPA coronary stent ceilings, S.O. 1587(E) of 25 March 2026",
              ids: [l.id]
            });
        }
        if ((!given(l) || given(l) === "knee:whole") && saysKneeDevice(l.name)) {
          flags.push({
            level: "info",
            code: "Ceiling category",
            title: `Which knee component is “${l.name}”?`,
            detail:
              "The line names a knee implant but not one component. NPPA fixes the knee ceiling component by component, so ask for the component-wise break-up, the brand and the sticker before questioning the price.",
            money: 0,
            source: "NPPA knee ceilings, S.O. 6222(E) of 13 November 2026",
            ids: [l.id]
          });
        }
        continue;
      }
      const qty = Number(l.qty) || 1;
      const perUnit = perUnit0;
      // the ceiling is exclusive of GST, so a bill that adds GST on the capped
      // price is not over the ceiling
      const capWithTax = cap.cap * (1 + gstPct / 100);
      const gstFrom = (G.PRICE_CAPS && G.PRICE_CAPS.gstFrom) || "";
      const over = perUnit > capWithTax * 1.0001;
      if (over && cap.validUntil && day > cap.validUntil) {
        flags.push({
          level: "info",
          code: "Ceiling expired",
          title: `Check the current ceiling for “${l.name}”`,
          detail: `The ceiling this app holds ran to ${cap.validUntil.split("-").reverse().join("/")} and this bill is later. Look up the current NPPA order before questioning this price.`,
          money: 0,
          source: cap.source,
          ids: [l.id]
        });
      } else if (over && cap.validFrom && day < cap.validFrom) {
        // the order this build holds was not in force on the bill's date, so no
        // figure from it goes into a claim: the ceiling may have been different
        flags.push({
          level: "info",
          code: "Ceiling not in force",
          title: `Check the ceiling that applied on the bill date for “${l.name}”`,
          detail: `The ceiling this app holds came into force on ${cap.validFrom
            .split("-")
            .reverse()
            .join("/")} and this bill is earlier. No ceiling figure is put in the letter. Look up the order that was in force on the bill date before questioning this price.`,
          money: 0,
          source: cap.source,
          ids: [l.id]
        });
      } else if (over && gstFrom && day < gstFrom) {
        // the GST added on top of a ceiling changed on this date, so a
        // comparison against the rate in this build would be a guess
        flags.push({
          level: "info",
          code: "Ceiling GST date",
          title: `Check the GST that applied on the bill date for “${l.name}”`,
          detail: `This build compares a ceiling price with ${gstPct}% GST, the rate in force from ${gstFrom
            .split("-")
            .reverse()
            .join("/")}, and this bill is earlier. No ceiling figure is put in the letter. Check the rate in force on the bill date before questioning this price.`,
          money: 0,
          source: cap.source,
          ids: [l.id]
        });
      } else if (over) {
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
          cap: cap.cap,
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
      if (capFor(l, kneeBill) || !isMarginCapped(l.name)) continue;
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
    // `details` is kept beside the flags: a detail missing from a stent line is a
    // billing requirement not met, not a charge in dispute
    const details = stentDetailFlags(lines, kneeBill);
    // the knee ceilings in this build are time-limited and there is no way to
    // fetch a later order, so the limit is stated instead of failing quietly
    const kneeTable = G.PRICE_CAPS && G.PRICE_CAPS.knee;
    const limitations = [];
    if (kneeTable && kneeTable.validUntil && lines.some(l => KNEE_RE.test(l.name || ""))) {
      const until = kneeTable.validUntil.split("-").reverse().join("/");
      limitations.push(
        day > kneeTable.validUntil
          ? `The knee implant ceilings held by this build ran to ${until} (${kneeTable.source}). This bill is dated after that and the build holds no later order, so no knee ceiling was applied to it. Check NPPA's current order before questioning a knee implant price.`
          : `The knee implant ceilings held by this build run to ${until} (${kneeTable.source}), and a bill dated after that is not checked against them.`
      );
    }
    return {
      flags,
      details,
      sum: net,
      grossSum: sum,
      tax,
      credits: owed,
      contestable,
      potential,
      limitations,
      needsRows: flags.some(f => f.needsRows),
      // rows that add up can still be misread, so agreeing with the total does
      // not open the gate. Only a person who checked them against the paper does.
      held: !rowsConfirmed && (all.length > 0 || sections.length > 0)
    };
  }

  /* ---------------- letter ---------------- */
  function buildLetter(meta, flags, unchecked) {
    const m = meta || {};
    // the bill date goes in the subject; the letter itself is dated the day it
    // is written, not the day of the bill
    const today = new Date().toLocaleDateString("en-GB");
    // a bill whose rows have not been checked against the paper cannot be
    // written about: a row the reader missed would be claimed as a charge with
    // no line, which is the family's word against the hospital's
    const held = (flags || []).find(f => f.needsRows);
    if (held)
      return `The letter is held until the rows are checked against the paper.\n\n${held.title}. ${held.detail}\n\nOpen the bill above, check every line against the paper, and add any line that was missed. Then the letter is written from the rows you have confirmed.`;
    if (unchecked)
      return "The letter is held until the rows are checked against the paper.\n\nThe rows were read from this bill, and nobody has compared them with it yet. A photo can misread a digit and still add up. Check every row, correct any that is wrong, then confirm the rows. The letter is written from the rows you have confirmed.";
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
    const deviceAsked = high.some(f => f.capKey || f.code === "Invoice" || f.code === "Stent details");
    const asks = ["a revised itemised bill with the above charges corrected, or explained in writing"];
    if (deviceAsked) asks.push("the implant invoice and the MRP sticker with the batch number, where a device is billed");
    if (high.some(f => f.code === "Package")) asks.push("a written break-up of what the package rate includes");
    if (info.some(f => f.code === "Summary bill")) asks.push("the itemised bill behind every section printed only as a total");
    const askList = asks.map((a, i) => `(${"abcdef"[i]}) ${a}${i === asks.length - 1 ? "." : ";"}`).join("\n");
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

  /* ---------------- the complaint file ---------------- */
  // The orders a set of flags relies on, with the figure each one was used for.
  // Only orders that a flag cites are listed.
  function ordersFor(flags) {
    const P = G.PRICE_CAPS || {};
    const out = [];
    const cited = (re, codes) => (flags || []).filter(f => re.test(f.capKey || "") || (codes.includes(f.code) && re.test(f.source || "")));
    const priced = list => [...new Set(list.filter(f => f.cap).map(f => `${f.capLabel}: ${money(f.cap)}, exclusive of GST`))];
    const ceilingCodes = ["Ceiling category", "Ceiling expired", "Ceiling not in force", "Ceiling GST date"];
    const stent = cited(/^(des|bms|stent_untyped)$|coronary stent ceiling|S\.O\. 1587/, ceilingCodes);
    const knee = cited(/^knee|S\.O\. 6222/, ceilingCodes);
    if (stent.length)
      out.push({
        name: "NPPA order S.O. 1587(E) of 25 March 2026",
        says: "Ceiling prices for coronary stents, in force from 1 April 2026.",
        used: priced(stent).length ? priced(stent) : (P.devices || []).map(d => `${d.label}: ${money(d.cap)}, exclusive of GST`)
      });
    if (knee.length)
      out.push({
        name: "NPPA order S.O. 6222(E) of 13 November 2026",
        says: "Keeps in force, to 15 January 2027, the knee implant ceilings first notified by S.O. 2668(E) of 16 August 2017. They apply component by component.",
        used: priced(knee)
      });
    if ((flags || []).some(f => f.code === "Ceiling price"))
      out.push({
        name: "CBIC notification 9/2025-CT(R), in force from 22 September 2025",
        says: `GST on these devices is ${P.gstPct}%. The ceilings exclude GST, so an amount is questioned only above the ceiling plus ${P.gstPct}%.`,
        used: []
      });
    if ((flags || []).some(f => f.code === "Stent details" || /^(des|bms|stent_untyped)$/.test(f.capKey || "")))
      out.push({
        name: "NPPA notification of 12 February 2018",
        says: "Hospitals that bill patients directly must keep to the stent ceilings and show the stent's category, brand, manufacturer or importer and batch number separately on the bill.",
        used: []
      });
    return out;
  }

  // Everything a complaint needs, in one plain structure: the flagged lines, the
  // price orders relied on, and the letter. export.js draws it as one PDF.
  function buildDossier(bill) {
    const { meta = {}, flags = [], lines = [], sum = 0, statedTotal = 0, contestable = 0 } = bill || {};
    const byId = new Map(lines.map(l => [l.id, l]));
    const confirmed = lines.filter(l => given(l) && flags.some(f => (f.ids || []).includes(l.id)));
    return {
      title: "Hospital bill: charges in question",
      facts: [
        ["Hospital", meta.hospital], ["Patient", meta.patient], ["Bill number", meta.billNo], ["Bill date", meta.date],
        ["Stated total", statedTotal ? money(statedTotal) : ""], ["Lines add up to", lines.length ? money(sum) : ""],
        ["Contestable", contestable ? money(contestable) : ""]
      ].filter(([, v]) => v),
      flagged: flags.map(f => ({
        title: f.title,
        rule: `${f.code} · ${f.source}`,
        detail: f.detail,
        amount: f.money ? money(f.money) : "",
        lines: (f.ids || []).map(id => byId.get(id)).filter(Boolean).map(l => ({ name: l.name, qty: Number(l.qty) || 0, rate: money(l.rate), amount: money(l.amount) }))
      })),
      orders: ordersFor(flags),
      letter: buildLetter(meta, flags),
      notes: [
        "Each flag is a question to put to the hospital, not a finding of fraud.",
        "This file was made on the patient's own device from the bill as read there. Attach a copy of the bill itself.",
        ...confirmed.map(l => `The bill does not say what “${l.name}” is. The family confirmed it.`)
      ]
    };
  }

  G.Engine = { money, num, norm, findCap, isMarginCapped, kneeBillOf, parseBillText, auditBill, buildLetter, chargeKind, unclear, stentDetails, ordersFor, buildDossier };
})(typeof window !== "undefined" ? window : globalThis);
if (typeof module !== "undefined" && module.exports) module.exports = globalThis.Engine;
