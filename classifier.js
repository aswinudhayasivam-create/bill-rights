/* Bill Rights line classifier.
   Reads a charge line and says what kind of charge it is, with a confidence.
   The model is a sentence-embedding model (all-MiniLM-L6-v2) run in the browser
   by transformers.js: each category has a handful of example lines, a new line
   is embedded, and the closest category wins. Nothing leaves the device.
   If the model cannot be downloaded, a keyword reader takes over and says so,
   and its confidence is kept low so it never drives a price ceiling. */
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
    status: () => ({ status: state.status, error: state.error, model: MODEL_ID }),
    categories: Object.keys(PROTOTYPES)
  };
})(typeof window !== "undefined" ? window : globalThis);
