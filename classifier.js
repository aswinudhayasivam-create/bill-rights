/* Bill Rights line classifier.
   Reads a charge line and says what kind of charge it is, with a confidence.
   The model is a sentence-embedding model (all-MiniLM-L6-v2) run in the browser
   by transformers.js: each category has a handful of example lines, a new line
   is embedded, and the closest category wins. Nothing leaves the device.
   If the model cannot be downloaded, a keyword reader takes over and says so.
   Nothing here decides anything: a category is a label on the row, and suggest()
   proposes an answer for a person to confirm. The rules in engine.js read only the
   bill's own wording and what the family confirmed. */
(function (G) {
  const MODEL_URL = "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";
  const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

  const PROTOTYPES = {
    coronaryStentDES: [
      "drug eluting coronary stent",
      "DES stent placed in the left anterior descending artery",
      "Xience Alpine everolimus eluting stent",
      "Promus Premier platinum chromium everolimus eluting stent system",
      "bioresorbable vascular scaffold in coronary artery"
    ],
    coronaryStentBMS: [
      "bare metal coronary stent",
      "BMS coronary stent without drug coating",
      "cobalt chromium bare metal stent",
      "coronary stent non drug eluting"
    ],
    kneeComponent: [
      "knee femoral component",
      "tibial tray with insert for total knee replacement",
      "patellar button component",
      "total knee replacement implant system",
      "cruciate retaining polyethylene insert",
      "attune knee system femoral component"
    ],
    hipImplant: [
      "hip stem femoral component",
      "acetabular cup with liner",
      "total hip replacement implant",
      "bipolar hip prosthesis"
    ],
    otherDevice: [
      "permanent pacemaker implantation device",
      "mechanical heart valve",
      "intraocular lens",
      "IVC filter",
      "orthopaedic plate and screws",
      "surgical mesh for hernia repair",
      "vascular graft",
      "ureteric stent double J"
    ],
    room: ["deluxe room charge per day", "ICU bed charges", "ward bed charge", "private room rent per day"],
    nursing: ["nursing care charges per day", "nursing service charges", "nursing staff charges"],
    consultation: ["cardiologist consultation fee", "doctor visit charges", "specialist consultation", "follow up consultation"],
    investigation: [
      "complete blood count",
      "total leucocyte count",
      "ECG twelve lead",
      "echocardiogram",
      "CT scan abdomen",
      "MRI brain plain",
      "urine culture and sensitivity",
      "liver function test",
      "chest X-ray PA view",
      "biopsy histopathology"
    ],
    pharmacy: ["pharmacy and consumables", "medicines dispensed", "injection vials", "IV fluids and antibiotics", "tablets and capsules"],
    procedure: [
      "cath lab procedure charges",
      "operation theatre charges",
      "anaesthesia charges",
      "coronary angioplasty procedure",
      "surgical procedure charges"
    ],
    consumable: ["surgical gloves and syringes", "dressing material", "catheter consumables", "disposable drapes"],
    package: ["package rate for angioplasty", "surgical package charge", "package inclusive of room and procedure"],
    other: ["service charge", "miscellaneous charges", "ambulance charges", "diet charges", "attendant charges"]
  };

  const KEYWORDS = [
    [/stent/i, s => (/eluting|drug|\bdes\b|everolimus|zotarolimus|biolimus/i.test(s) ? "coronaryStentDES" : /bare|\bbms\b|metal/i.test(s) ? "coronaryStentBMS" : "otherDevice")],
    [/\bknee|tkr\b|\btka\b/i, () => "kneeComponent"],
    [/\bhip\b|acetabular/i, () => "hipImplant"],
    [/pacemaker|valve\b|\biol\b|lens|mesh|graft|filter|plate\b|screw/i, () => "otherDevice"],
    [/\broom\b|\bbeds?\b|\bicu\b|\bward\b/i, () => "room"],
    [/nursing/i, () => "nursing"],
    [/consult|doctor|surgeon visit|\bvisit\b/i, () => "consultation"],
    [/scan\b|\bmri\b|\bct\b|x-?ray|ecg\b|echo|ultrasound|sonograph|biopsy|test\b|profile|count\b|culture|assay/i, () => "investigation"],
    [/pharmacy|medicine|tablet|capsule|injection|vial|fluid/i, () => "pharmacy"],
    [/package/i, () => "package"],
    [/procedure|theatre|anaesth|anesth|surgery|surgical/i, () => "procedure"],
    [/consumable|glove|syringe|dressing|drape/i, () => "consumable"]
  ];

  // Names an unclear line is compared with when the app asks what it is. The
  // nearest one is shown next to the suggestion, so a person can see why it was
  // made. Kept apart from PROTOTYPES, so the measured categories do not move.
  const REFERENCES = {
    stent: {
      coronaryStentDES: [
        "Xience Alpine", "Xience Xpedition", "Xience Prime", "Xience Sierra", "Promus Premier", "Promus Element", "Synergy",
        "Resolute Onyx", "Resolute Integrity", "Endeavor Sprint", "Ultimaster Tansei", "Orsiro", "Supraflex Cruz", "BioMime", "Yukon Choice PC",
        "BioFreedom", "BioMatrix Flex", "Nobori", "Coroflex ISAR", "Firehawk", "Taxus Liberte", "Cypher Select", "Tetriflex"
      ],
      coronaryStentBMS: ["Multi-Link Vision", "Multi-Link 8", "Driver Sprint", "Integrity bare metal", "Rebel platinum chromium", "Veriflex", "PRO-Kinetic Energy", "Coroflex Blue", "Omega bare metal", "Kaname"],
      notStent: [
        "guide wire", "guiding catheter", "balloon catheter", "sheath introducer", "inflation device", "contrast dye", "closure device",
        "Foley catheter", "antibiotic injection", "tablet", "syringe", "gloves", "service charge", "lab test", "mesh", "suture"
      ]
    },
    knee: {
      "knee:femoral": ["knee femoral component", "femoral knee component cobalt chromium"],
      "knee:tibial": ["knee tibial component", "tibial knee component titanium"],
      "knee:trayWithInsert": ["tibial tray with insert", "tibial base plate and insert"],
      "knee:insert": ["articulating surface", "polyethylene knee insert"],
      "knee:patella": ["patella button", "patellar component"],
      "knee:whole": ["complete knee system", "total knee implant set", "knee implant system"]
    },
    kind: {
      dose: ["injection vial", "tablet", "capsule", "antibiotic", "IV fluid", "syringe", "gloves", "dressing pad", "cannula", "medicine brand name"],
      device: ["implant", "surgical mesh", "pacemaker", "orthopaedic screw", "intraocular lens"],
      test: ["blood test", "scan", "culture and sensitivity", "x-ray", "liver function test"],
      service: ["nursing charges", "room rent", "doctor visit", "procedure charges", "administration charges", "equipment usage charge"]
    }
  };
  // Under this similarity the nearest name is not near enough to be worth saying
  const NEAR_ENOUGH = 0.55;

  const KEYWORD_CONFIDENCE = 0.45;
  const state = { status: "idle", extractor: null, vectors: null, error: "" };
  const cache = new Map();

  const norm = s =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  function keywordClassify(name) {
    const s = String(name || "");
    for (const [re, pick] of KEYWORDS) if (re.test(s)) return { category: pick(s), confidence: KEYWORD_CONFIDENCE, source: "keyword" };
    return { category: "other", confidence: 0.3, source: "keyword" };
  }

  async function embed(texts) {
    const out = await state.extractor(texts, { pooling: "mean", normalize: true });
    const dim = out.dims[out.dims.length - 1];
    const data = Array.from(out.data);
    const rows = [];
    for (let i = 0; i < texts.length; i++) rows.push(data.slice(i * dim, (i + 1) * dim));
    return rows;
  }

  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  async function ensure(onStatus) {
    if (state.status === "ready") return true;
    if (state.status === "loading") return state.promise;
    state.status = "loading";
    if (onStatus) onStatus("loading");
    state.promise = (async () => {
      try {
        const { pipeline, env } = await import(MODEL_URL);
        env.allowLocalModels = false;
        state.extractor = await pipeline("feature-extraction", MODEL_ID, { quantized: true });
        const names = [];
        const owners = [];
        for (const [category, lines] of Object.entries(PROTOTYPES)) {
          for (const line of lines) {
            names.push(line);
            owners.push(category);
          }
        }
        const rows = await embed(names);
        const byCat = {};
        owners.forEach((c, i) => {
          (byCat[c] = byCat[c] || []).push(rows[i]);
        });
        state.vectors = byCat;
        state.status = "ready";
        if (onStatus) onStatus("ready");
        return true;
      } catch (err) {
        state.error = String((err && err.message) || err);
        state.status = "failed";
        if (onStatus) onStatus("failed");
        return false;
      }
    })();
    return state.promise;
  }

  // One line, read by the model. Confidence is a softmax over the categories,
  // so a line that sits between two categories comes back unsure on purpose.
  async function classifyOne(name) {
    const key = norm(name);
    if (!key) return { category: "other", confidence: 0.3, source: "keyword" };
    if (cache.has(key)) return cache.get(key);
    let result;
    if (state.status === "ready" && state.extractor) {
      try {
        const [row] = await embed([String(name)]);
        const scores = [];
        for (const [category, vectors] of Object.entries(state.vectors)) {
          const sims = vectors.map(v => dot(row, v)).sort((a, b) => b - a);
          scores.push([category, (sims[0] + (sims[1] ?? sims[0])) / 2]);
        }
        const T = 0.02;
        const max = Math.max(...scores.map(s => s[1]));
        const exps = scores.map(([c, s]) => [c, Math.exp((s - max) / T)]);
        const total = exps.reduce((a, [, e]) => a + e, 0);
        exps.sort((a, b) => b[1] - a[1]);
        result = { category: exps[0][0], confidence: Math.round((exps[0][1] / total) * 100) / 100, source: "model" };
      } catch (err) {
        result = keywordClassify(name);
      }
    } else {
      result = keywordClassify(name);
    }
    // where the bill prints the answer itself ("drug eluting", "bare metal"),
    // that wording outranks the model's reading of the same line
    const explicit = /stent/i.test(String(name))
      ? /eluting|drug|\bdes\b|everolimus|zotarolimus|biolimus|bioresorbable/i.test(String(name))
        ? "coronaryStentDES"
        : /bare|\bbms\b|metal/i.test(String(name))
        ? "coronaryStentBMS"
        : null
      : null;
    if (explicit) result = { category: explicit, confidence: Math.max(result.confidence, 0.9), source: "wording" };
    cache.set(key, result);
    return result;
  }

  // sizes, counts and the word "stent" itself say nothing about which product a
  // line is, and would pull it towards any listed name that shares them
  const bareName = s =>
    String(s || "")
      .replace(/\b(?:coronary|cardiac|stents?|system|device)\b/gi, " ")
      .replace(/\d+(?:\.\d+)?\s*(?:[x\u00d7]\s*\d+(?:\.\d+)?)?\s*(?:mm|cm)?/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Without the model, only a name printed the way the list has it is recognised
  function listSuggest(name, about) {
    const words = ` ${norm(name)} `;
    const rows = Object.entries(REFERENCES[about] || {}).flatMap(([value, names]) => names.map(nearest => ({ value, nearest })));
    const whole = rows.filter(r => words.includes(` ${norm(r.nearest)} `)).sort((a, b) => b.nearest.length - a.nearest.length)[0];
    // a family name ("Xience") is enough only when every product in it is one type
    const family = about === "stent" ? rows.filter(r => r.value !== "notStent" && norm(r.nearest).split(" ")[0].length > 5 && words.includes(` ${norm(r.nearest).split(" ")[0]} `)) : [];
    const hit = whole || (new Set(family.map(r => r.value)).size === 1 ? family[0] : null);
    return hit ? { ...hit, similarity: 0, source: "list" } : null;
  }

  // A proposed answer to "what is this line?", or null when nothing is near
  // enough. The caller shows it to a person. It is never passed to the audit.
  async function suggest(name, about) {
    const set = REFERENCES[about];
    const text = about === "stent" ? bareName(name) : String(name || "").trim();
    if (!set || !text) return null;
    if (!(state.status === "ready" && state.extractor)) return listSuggest(name, about);
    const key = `${about}|${norm(text)}`;
    if (cache.has(key)) return cache.get(key);
    let result = null;
    try {
      if (!state.references) state.references = {};
      if (!state.references[about]) {
        const rows = Object.entries(set).flatMap(([value, names]) => names.map(n => ({ value, nearest: n })));
        const vectors = await embed(rows.map(r => r.nearest));
        state.references[about] = rows.map((r, i) => ({ ...r, vector: vectors[i] }));
      }
      const [row] = await embed([text]);
      let best = null;
      for (const r of state.references[about]) {
        const similarity = dot(row, r.vector);
        if (!best || similarity > best.similarity) best = { value: r.value, nearest: r.nearest, similarity, source: "model" };
      }
      if (best && best.similarity >= NEAR_ENOUGH) result = { ...best, similarity: Math.round(best.similarity * 100) / 100 };
    } catch (err) {
      return listSuggest(name, about);
    }
    cache.set(key, result);
    return result;
  }

  async function classifyMany(names, onStatus) {
    await ensure(onStatus);
    const out = [];
    for (const name of names) out.push(await classifyOne(name));
    return out;
  }

  G.LineClassifier = {
    ensure,
    classifyMany,
    classifyOne,
    keywordClassify,
    suggest,
    references: REFERENCES,
    status: () => ({ status: state.status, error: state.error, model: MODEL_ID }),
    categories: Object.keys(PROTOTYPES)
  };
})(typeof window !== "undefined" ? window : globalThis);
