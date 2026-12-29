/* Bill Rights - page behaviour. All logic lives in engine.js. */
const E = window.Engine;
const $ = (sel, root = document) => root.querySelector(sel);

const state = {
  lines: [],
  sections: [],
  statedTotal: 0,
  credits: 0,
  meta: { hospital: "", patient: "", billNo: "", date: "" },
  flags: [],
  contestable: 0,
  sum: 0,
  potential: 0,
  limitations: [],
  // the rows are only confirmed once someone has checked them against the paper
  rowsConfirmed: false
};

// one way into the audit. What a stent line leaves out is listed after the flags.
function audit() {
  const res = E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date, {
    sections: state.sections,
    rowsConfirmed: state.rowsConfirmed
  });
  Object.assign(state, res, { flags: [...res.flags, ...res.details] });
}

let uid = 0;
const nextId = () => `l${++uid}`;

const escapeHtml = s =>
  String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------------- line classifier ---------------- */
const CAT_LABEL = {
  coronaryStentDES: "stent, drug eluting",
  coronaryStentBMS: "stent, bare metal",
  kneeComponent: "knee implant",
  hipImplant: "hip implant",
  otherDevice: "device",
  room: "room",
  nursing: "nursing",
  consultation: "consultation",
  investigation: "investigation",
  pharmacy: "pharmacy",
  procedure: "procedure",
  consumable: "consumable",
  package: "package",
  other: "other"
};

function setClassStatus(text) {
  const el = $("#classStatus");
  if (!el) return;
  el.hidden = !text;
  el.textContent = text || "";
}

let classifySeq = 0;
let classifyTimer = 0;

async function classifyLines() {
  const C = window.LineClassifier;
  if (!C || !state.lines.length) return;
  const seq = ++classifySeq;
  const names = state.lines.map(l => l.name || "");
  if (C.status().status !== "ready") setClassStatus("Loading the line model, about 20 MB, once per browser…");
  const results = await C.classifyMany(names);
  if (seq !== classifySeq) return;
  state.lines.forEach((l, i) => {
    const r = results[i];
    if (!r) return;
    l.cat = r.category;
    l.catConfidence = r.confidence;
    l.catSource = r.source;
  });
  await suggestAnswers(C, seq);
  if (seq !== classifySeq) return;
  const info = C.status();
  setClassStatus(
    info.status === "ready"
      ? "Each line is read by a sentence-embedding model (all-MiniLM-L6-v2) in this browser. Rows under 60% are marked for you to check. It names and suggests; it never decides a flag."
      : "The line model could not be downloaded, so a keyword reader is naming the lines instead. Its confidence stays below 60%. It never decides a flag."
  );
  render();
}

/* ---------------- what an unclear line means ---------------- */
// The model suggests, the family confirms, and only the confirmed answer
// (line.confirmed) is read by the rules.
const ANSWERS = {
  stent: [
    ["coronaryStentDES", "Drug eluting stent"],
    ["coronaryStentBMS", "Bare metal stent"],
    ["notStent", "Not a heart stent"]
  ],
  knee: [
    ["knee:femoral", "Femoral component"],
    ["knee:tibial", "Tibial component"],
    ["knee:trayWithInsert", "Tibial tray with insert"],
    ["knee:insert", "Insert"],
    ["knee:patella", "Patella"],
    ["knee:whole", "The whole set"]
  ],
  kind: [
    ["dose", "Medicine or consumable"],
    ["device", "Implant or device"],
    ["test", "Test or scan"],
    ["service", "Room, doctor or service"]
  ]
};
const ASK = { stent: "Which stent is this?", knee: "Which knee component is this?", kind: "What is this?" };
const WHERE = {
  stent: "Check the stent sticker or the discharge summary before you answer.",
  knee: "Check the implant stickers or the operation note before you answer.",
  kind: "Check the pharmacy slip or ask the ward before you answer."
};

const isKneeBill = () => E.kneeBillOf(state.lines);

async function suggestAnswers(C, seq) {
  const kneeBill = isKneeBill();
  for (const l of state.lines) {
    const about = E.unclear(l, kneeBill);
    let ask = about, hint = null;
    if (about === "kind") {
      // a brand name alone ("Xience Alpine") may be a stent
      hint = await C.suggest(l.name, "stent");
      if (hint && hint.value !== "notStent") ask = "stent";
      else hint = await C.suggest(l.name, "kind");
    } else if (about) hint = await C.suggest(l.name, about);
    if (seq !== classifySeq) return;
    l.ask = ask;
    l.hint = hint;
  }
}

function openQuestions() {
  const kneeBill = isKneeBill();
  const unclearRepeats = new Set(state.flags.filter(f => f.code === "Repeat (unclear)").flatMap(f => f.ids));
  const asked = new Map();
  for (const l of state.lines) {
    const about = E.unclear(l, kneeBill);
    if (!about) continue;
    const ask = about === "kind" ? l.ask || "kind" : about;
    // "what is this?" is asked only where the answer changes a rule
    if (ask === "kind" && !l.confirmed && !unclearRepeats.has(l.id)) continue;
    const key = `${ask}|${E.norm(l.name)}`;
    if (!asked.has(key)) asked.set(key, { ask, line: l, ids: [] });
    asked.get(key).ids.push(l.id);
  }
  return [...asked.values()];
}

function renderQuestions() {
  const questions = openQuestions();
  $("#questions").hidden = !questions.length;
  $("#questionList").innerHTML = questions
    .map(({ ask, line, ids }) => {
      const label = v => (ANSWERS[ask].find(([value]) => value === v) || [])[1];
      const ref = `data-ids="${ids.join(",")}"`;
      if (line.confirmed && line.confirmed !== "unsure" && label(line.confirmed))
        return `<li><p><b>${escapeHtml(line.name)}</b></p><p>You confirmed: ${escapeHtml(label(line.confirmed))}. <button class="link" ${ref} data-answer="">Change</button></p></li>`;
      const hint = line.hint && label(line.hint.value) ? line.hint : null;
      const says = hint
        ? `${hint.source === "model" ? "The model on this device" : "The built-in list"} suggests: ${label(hint.value).toLowerCase()} (closest name it knows: ${hint.nearest}). `
        : "";
      return `<li><p><b>${escapeHtml(line.name)}</b> ${ASK[ask]}</p>
        <p class="hint">${escapeHtml(says + WHERE[ask])}</p>
        <div class="answers">${ANSWERS[ask]
          .filter(([v]) => !(v === "notStent" && /coronary|cardiac/i.test(line.name)))
          .map(([v, text]) => `<button class="btn${hint && hint.value === v ? " suggested" : ""}" ${ref} data-answer="${v}">${escapeHtml(text)}</button>`)
          .join("")}<button class="btn" ${ref} data-answer="unsure"${line.confirmed === "unsure" ? " disabled" : ""}>Not sure</button></div></li>`;
    })
    .join("");
}

function queueClassify() {
  clearTimeout(classifyTimer);
  classifyTimer = setTimeout(classifyLines, 500);
}

/* ---------------- rendering ---------------- */
function renderTable() {
  const body = $("#linesBody");
  body.innerHTML = "";
  const flagged = new Set(state.flags.flatMap(f => f.ids || []));

  state.lines.forEach((l, i) => {
    const tr = document.createElement("tr");
    if (flagged.has(l.id)) tr.className = "flagged";
    const sure = Number(l.catConfidence) || 0;
    const told = Object.values(ANSWERS).flat().find(([v]) => v === l.confirmed);
    const chip = told
      ? `<span class="cat">${escapeHtml(told[1].toLowerCase())} · confirmed by you</span>`
      : l.cat
      ? `<span class="cat${sure >= 0.6 ? "" : " unsure"}" title="Read by ${l.catSource === "model" ? "the in-browser model" : "the keyword fallback"}">${escapeHtml(
          CAT_LABEL[l.cat] || l.cat
        )}${l.catSource === "model" ? ` · ${Math.round(sure * 100)}%` : ""}${sure >= 0.6 ? "" : " · check"}</span>`
      : "";
    tr.innerHTML = `
      <td class="chargeCell"><input data-i="${i}" data-k="name" value="${escapeHtml(l.name)}" placeholder="Charge" aria-label="Charge, line ${i + 1}">${chip}</td>
      <td class="num"><input data-i="${i}" data-k="qty" value="${l.qty}" inputmode="decimal" aria-label="Quantity, line ${i + 1}"></td>
      <td class="num"><input data-i="${i}" data-k="rate" value="${l.rate}" inputmode="decimal" aria-label="Rate, line ${i + 1}"></td>
      <td class="num"><input data-i="${i}" data-k="amount" value="${l.amount}" inputmode="decimal" aria-label="Amount, line ${i + 1}"></td>
      <td><button class="del" data-del="${i}" title="Remove line" aria-label="Remove line"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td>`;
    body.appendChild(tr);
  });

  // section totals are shown so they can be checked against the paper, but they
  // are not charges and are not added up
  state.sections.forEach(s => {
    const tr = document.createElement("tr");
    tr.className = "sectionRow";
    tr.innerHTML = `<td><em>${escapeHtml(s.name)}</em> <span class="cat">section total, not a charge</span></td><td class="num"></td><td class="num"></td><td class="num">${E.money(s.amount)}</td><td></td>`;
    body.appendChild(tr);
  });

  if (state.credits) {
    const tr = document.createElement("tr");
    tr.className = "creditRow";
    tr.innerHTML = `<td><em>Less: payments, advances, discounts and credits</em></td><td class="num"></td><td class="num"></td><td class="num"><input data-credit="1" value="${state.credits}" inputmode="decimal"></td><td></td>`;
    body.appendChild(tr);
  }

  $("#lineSum").textContent = E.money(state.sum || 0);
  $("#statedTotal").value = state.statedTotal ? state.statedTotal : "";
}

/* ---------------- motion ---------------- */
// Motion only shows what changed: a figure counts to its new value, and a flag
// that was not there before unfolds. Correcting a line does not replay it.
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
let shownAmount = 0;
let shownFlags = new Set();
let countFrame = 0;

function amountHtml(value) {
  // a screen reader hears the final figure once, not every step of the count
  return `<span class="srOnly">${E.money(value)}</span><span aria-hidden="true" data-count>${E.money(value)}</span>`;
}

function countTo(value) {
  cancelAnimationFrame(countFrame);
  const el = $("#verdict [data-count]");
  const from = shownAmount;
  shownAmount = el ? value : 0;
  if (!el || calm.matches || Math.abs(from - value) < 0.005) return;
  $("#verdict").classList.add("landed");
  let start = 0;
  const step = now => {
    start = start || now;
    const p = Math.min(1, (now - start) / 900);
    el.textContent = E.money(p < 1 ? from + (value - from) * (1 - Math.pow(1 - p, 4)) : value);
    if (p < 1) countFrame = requestAnimationFrame(step);
  };
  el.textContent = E.money(from);
  countFrame = requestAnimationFrame(step);
  // a tab in the background draws no frames, and must not be left on a wrong figure
  setTimeout(() => el.isConnected && shownAmount === value && (el.textContent = E.money(value)), 1200);
}

function lightRows(ids, on) {
  const rows = $("#linesBody").rows;
  state.lines.forEach((l, i) => rows[i] && rows[i].classList.toggle("lit", on && ids.includes(l.id)));
}

function renderAudit() {
  drawAudit();
  countTo(state.contestable || state.potential || 0);
}

function drawAudit() {
  const v = $("#verdict");
  // the letter lists the disputed charges only; paperwork requests are not charges
  const dispute = state.flags.filter(f => f.level !== "info" && f.code !== "Stent details");
  // nothing goes out as a claim until the rows have been checked against the paper
  $("#exportFile").disabled = !state.flags.length || Boolean(state.held);
  renderQuestions();
  renderRowCheck();

  if (!state.lines.length && !state.sections.length) {
    v.className = "verdict";
    v.innerHTML = `<p class="empty">Load a bill to see what does not add up.</p>`;
    $("#flags").innerHTML = "";
    shownFlags = new Set();
    $("#letter").textContent = "The dispute letter appears here once there is something to dispute.";
    return;
  }

  // a line still waiting for an answer has not been checked against its ceiling
  const waiting = openQuestions().filter(q => q.ask !== "kind" && (!q.line.confirmed || q.line.confirmed === "unsure"));
  const waitingText = waiting.length
    ? `${waiting.length} line${waiting.length > 1 ? "s are" : " is"} not checked against a ceiling yet, because the bill does not say which device it is. Answer the question under the bill.`
    : "";

  if (state.held) {
    // whether or not the rows add up, nobody has compared them with the paper yet
    v.className = "verdict held";
    v.innerHTML = `<p class="label">Held until the rows are checked</p>
      <p class="amount">Not counted yet</p>
      <p class="sub">${
        state.needsRows
          ? "The rows read from this bill do not match the total printed on it. Check every row against the paper, add any line that was missed, then confirm the rows."
          : "Check every row against the paper, correct any that was read wrongly, then confirm the rows."
      } The letter and the contestable total are held until you do.${
        state.flags.some(f => !f.needsRows) ? " The points below are what the app will raise if the rows are right." : ""
      }</p>`;
  } else if (!state.flags.length && waiting.length) {
    v.className = "verdict held";
    v.innerHTML = `<p class="label">Not finished</p><p class="amount">Needs your answer</p><p class="sub">${waitingText}</p>`;
  } else if (!state.flags.length) {
    v.className = "verdict clean";
    v.innerHTML = state.statedTotal
      ? `<p class="label">Audit result</p><p class="amount">Nothing flagged</p>
      <p class="sub">The lines add up, nothing repeats, and no line I recognised is billed above its ceiling. Still check the room rate and consumables against the tariff the hospital is required to display.</p>`
      : `<p class="label">Audit result</p><p class="amount">Nothing flagged</p>
      <p class="sub">Nothing repeats and no device is above its ceiling. There is no stated total on these lines, so type the total from the paper to check the arithmetic.</p>`;
  } else if (!state.contestable && state.potential) {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Potentially contestable on this bill</p>
      <p class="amount">${amountHtml(state.potential)}</p>
      <p class="sub">${dispute.length} charge${dispute.length > 1 ? "s" : ""} to question, none of them a clear overcharge on its own.</p>`;
  } else if (!state.contestable && !state.potential) {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Documents to request</p>
      <p class="amount">${state.flags.length} request${state.flags.length > 1 ? "s" : ""}</p>
      <p class="sub">Nothing here is a clear overcharge, but ask the hospital for the paperwork behind ${state.flags.length > 1 ? "these points" : "this point"} before you pay.</p>`;
  } else {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Contestable on this bill</p>
      <p class="amount">${amountHtml(state.contestable)}</p>
      <p class="sub">${dispute.length} charge${dispute.length > 1 ? "s" : ""} to question${
      state.potential ? `, plus ${E.money(state.potential)} inside a package that may already be paid for` : ""
    }.</p>`;
  }

  if (waitingText && state.flags.length && !state.held) v.insertAdjacentHTML("beforeend", `<p class="sub">${waitingText}</p>`);

  const keyOf = f => `${f.code}|${(f.ids || []).join()}`;
  let fresh = 0;
  // the unread-row question is asked once, in the panel above the audit, so it is
  // not repeated in the list
  $("#flags").innerHTML = state.flags
    .filter(f => !f.needsRows)
    .map(
      f => `<li class="flag ${f.level}${shownFlags.has(keyOf(f)) ? "" : ` fresh" style="--i:${Math.min(fresh++, 8)}`}" data-ids="${(f.ids || []).join(",")}">
        <h3><span>${escapeHtml(f.title)}</span>${f.money ? `<span class="amt">${E.money(f.money)}</span>` : ""}</h3>
        <p>${escapeHtml(f.detail)}</p>
        <p class="src">${escapeHtml(f.code)} · ${escapeHtml(f.source)}</p>
        ${(f.ids || []).length ? `<button class="link find">Show on the bill</button>` : ""}
      </li>`
    )
    .join("");
  shownFlags = new Set(state.flags.map(keyOf));

  // the time limit on the knee ceilings, said out loud rather than failing quietly
  const limit = $("#limitations");
  limit.hidden = !(state.limitations || []).length;
  limit.textContent = (state.limitations || []).join(" ");

  $("#letter").textContent =
    !state.held && !state.flags.length && waiting.length
      ? "Nothing to write yet. One question about this bill is still open."
      : E.buildLetter(state.meta, state.flags, state.held);
}

// The rows the reader produced are shown before anything is claimed about them.
// It asks for the check on every bill that was read or typed in, and says more when
// the rows do not reconcile with the bill's own total.
function renderRowCheck() {
  const box = $("#rowCheck");
  const ask = state.flags.find(f => f.needsRows);
  box.hidden = !state.held;
  if (!state.held) return;
  $("#rowCheckTitle").textContent = ask ? ask.title : "Do these rows match the paper?";
  $("#rowCheckBody").textContent = ask
    ? ask.detail
    : `${state.statedTotal ? "The rows add up to the total on the bill, but a digit can be misread and still add up. " : "No total was read from this bill, so the rows could not be compared with one. "}Check each row against the paper. Nothing is claimed until you confirm.`;
}

function render() {
  audit();
  renderTable();
  renderAudit();
}

function syncMetaInputs() {
  $("#mHospital").value = state.meta.hospital || "";
  $("#mPatient").value = state.meta.patient || "";
  $("#mBillNo").value = state.meta.billNo || "";
  $("#mDate").value = state.meta.date || "";
}

function adopt(parsed) {
  const narrow = typeof window !== "undefined" && window.innerWidth < 700;
  state.lines = parsed.lines.map(l => ({ ...l, id: nextId() }));
  state.sections = parsed.sections || [];
  state.statedTotal = parsed.statedTotal || 0;
  state.credits = parsed.credits || 0;
  // a bill read from a photo or pasted in has not been checked against the
  // paper yet, so nothing is claimed from it until the family confirms the rows
  state.rowsConfirmed = false;
  // a parsed header replaces the old one, but a field the user typed is kept
  const fresh = Object.fromEntries(Object.entries(parsed.meta || {}).filter(([, v]) => v));
  state.meta = { hospital: "", patient: "", billNo: "", date: "", ...fresh, ...(state.metaTyped || {}) };
  syncMetaInputs();
  render();
  classifyLines();
  if (narrow) {
    const v = $("#verdict");
    if (v && v.scrollIntoView) v.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  }
}

/* ---------------- samples ---------------- */
const SAMPLE_A = {
  meta: {
    hospital: "Sunrise Multispeciality Hospital, Chennai",
    patient: "R. Kumar",
    billNo: "SMH/2026/118342",
    date: "02/12/2026"
  },
  statedTotal: 284350,
  lines: [
    ["Room charge - Deluxe (3 days)", 3, 4500, 13500],
    ["Nursing care (3 days)", 3, 800, 2400],
    ["Nursing care (3 days)", 3, 800, 2400],
    ["Cardiologist consultation", 2, 1000, 2000],
    ["Coronary stent - Drug Eluting (DES)", 1, 165000, 165000],
    ["Cath lab procedure charges", 1, 45000, 45000],
    ["Balloon dilatation catheter", 1, 22000, 22000],
    ["Pharmacy and consumables", 1, 18450, 18450],
    ["Investigations - Echo, ECG", 1, 5600, 5600],
    ["Anaesthesia charges", 1, 8000, 8000]
  ]
};

const SAMPLE_B = {
  meta: {
    hospital: "Kaveri Institute of Surgery, Coimbatore",
    patient: "S. Lakshmi",
    billNo: "KIS/88214",
    date: "28/11/2026"
  },
  statedTotal: 142600,
  lines: [
    ["Package - Laparoscopic cholecystectomy (3 days)", 1, 85000, 85000],
    ["Room charge - Twin sharing (3 days)", 3, 3500, 10500],
    ["OT charges", 1, 12000, 12000],
    ["Surgeon fee", 1, 25000, 25000],
    ["Nursing care", 3, 700, 2100],
    ["Pharmacy (outside package)", 1, 4200, 4200],
    ["Investigations - pre-operative", 1, 3800, 3800]
  ]
};

function loadSample(s) {
  state.metaTyped = {};
  state.meta = { ...s.meta };
  state.statedTotal = s.statedTotal;
  state.credits = 0;
  state.sections = [];
  // a sample is our own fixture, complete as written, so its rows are taken as
  // given; anything read or edited is not
  state.rowsConfirmed = true;
  state.lines = s.lines.map(([name, qty, rate, amount]) => ({ id: nextId(), name, qty, rate, amount, hasQty: true }));
  syncMetaInputs();
  render();
  classifyLines();
  setStatus("");
}

/* ---------------- photo reading ---------------- */
function setStatus(text) {
  const el = $("#ocrStatus");
  el.hidden = !text;
  el.textContent = text;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("reader unavailable"));
    document.head.appendChild(s);
  });
}

/* Box mean of the grey image: two separable passes with integer sums, so a
   2600 px photo stays inside a phone's memory. */
function boxMean(g, W, H, r) {
  const tmp = new Uint16Array(W * H);
  const out = new Uint16Array(W * H);
  for (let y = 0; y < H; y++) {
    const off = y * W;
    const hi = Math.min(r, W - 1);
    let sum = 0;
    for (let x = 0; x <= hi; x++) sum += g[off + x];
    for (let x = 0; x < W; x++) {
      const x0 = x < r ? 0 : x - r;
      const x1 = x + r > W - 1 ? W - 1 : x + r;
      tmp[off + x] = sum / (x1 - x0 + 1);
      const add = x + r + 1;
      const rem = x - r;
      if (add < W) sum += g[off + add];
      if (rem >= 0) sum -= g[off + rem];
    }
  }
  for (let x = 0; x < W; x++) {
    const hi = Math.min(r, H - 1);
    let sum = 0;
    for (let y = 0; y <= hi; y++) sum += tmp[y * W + x];
    for (let y = 0; y < H; y++) {
      const y0 = y < r ? 0 : y - r;
      const y1 = y + r > H - 1 ? H - 1 : y + r;
      out[y * W + x] = sum / (y1 - y0 + 1);
      const add = y + r + 1;
      const rem = y - r;
      if (add < H) sum += tmp[add * W + x];
      if (rem >= 0) sum -= tmp[rem * W + x];
    }
  }
  return out;
}

/* A phone photo of a bill is grey paper in uneven light, usually with a shadow
   down one edge. A flat contrast stretch keeps the shadow and loses the thin
   strokes; thresholding against the local mean keeps them. */
function thresholded(g, W, H, r, C) {
  const mean = boxMean(g, W, H, r);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) {
    const v = g[i] > mean[i] - C ? 255 : 0;
    out[p] = out[p + 1] = out[p + 2] = v;
    out[p + 3] = 255;
  }
  return out;
}

// two threshold windows; the better read is chosen after parsing, not before
const thresholdPasses = [
  { r: 12, C: 8, psm: "4" },
  { r: 22, C: 12, psm: "4" },
  { r: 22, C: 12, psm: "6" }
];

function preprocess(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        // a chat copy of a phone photo is 720 px wide, where a line item is
        // about 10 px tall and no reader can resolve it; 3.6x puts it at 2600
        const targetW = Math.round(Math.min(2600, Math.max(1600, img.width * 3.6)));
        const scale = targetW / img.width;
        const W = Math.round(img.width * scale);
        const H = Math.round(img.height * scale);
        const base = document.createElement("canvas");
        base.width = W;
        base.height = H;
        const bctx = base.getContext("2d");
        bctx.drawImage(img, 0, 0, W, H);
        const d = bctx.getImageData(0, 0, W, H).data;
        const g = new Uint8Array(W * H);
        for (let i = 0, p = 0; i < g.length; i++, p += 4) {
          g[i] = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000;
        }
        const out = [];
        for (const pass of thresholdPasses) {
          const canvas = document.createElement("canvas");
          canvas.width = W;
          canvas.height = H;
          canvas.getContext("2d").putImageData(
            new ImageData(thresholded(g, W, H, pass.r, pass.C), W, H),
            0,
            0
          );
          out.push(canvas);
        }
        URL.revokeObjectURL(url);
        resolve(out);
      } catch (e) {
        URL.revokeObjectURL(url);
        resolve([blob]);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve([blob]);
    };
    img.src = url;
  });
}

const readable = parsed => parsed.lines.length || parsed.sections.length;

async function readBillImage(blob, langs) {
  const drop = $("#drop");
  drop.style.setProperty("--sheet", `${drop.offsetHeight}px`);
  drop.classList.add("reading");
  try {
    await readPhoto(blob, langs);
  } finally {
    drop.classList.remove("reading");
  }
}

async function readPhoto(blob, langs) {
  setStatus("Preparing the photo on this device…");
  try {
    await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
    const passes = await preprocess(blob);
    const lang = langs || $("#billLang").value;
    let best = null;
    let pass = 0;
    for (const prepared of passes) {
      const psm = (thresholdPasses[pass++] || { psm: "4" }).psm;
      // the two passes look at the page differently as well as threshold it
      // differently: one as a single column of charges, one as a plain block of
      // text. On a real bill each is better on a different photograph, so both
      // are read and the parse that adds up wins
      const read = async (l, what, psm) => {
        const worker = await window.Tesseract.createWorker(l, 1, {
          logger: m => {
            if (m.status === "recognizing text") setStatus(`Reading ${what} on this device… ${Math.round(m.progress * 100)}%`);
          }
        });
        try {
          await worker.setParameters({ tessedit_pageseg_mode: psm });
          return (await worker.recognize(prepared)).data;
        } finally {
          await worker.terminate();
        }
      };
      let text;
      if (lang === "eng") text = (await read("eng", "the bill", psm)).text;
      else {
        // words from the Tamil or Hindi reader, numbers from the English one
        const own = await read(lang, "the words", psm);
        const english = await read("eng", "the numbers", psm);
        text = window.BillLang.mergeReadings(own.lines, english.lines) || own.text;
      }
      const parsed = E.parseBillText(text, {});
      if (!readable(parsed)) continue;
      // keep the read whose lines reconcile with the total printed on the bill,
      // and otherwise the one that found the most; a second look costs seconds
      const rows = parsed.lines || [];
      const sum = rows.reduce((a, l) => a + (Number(l.amount) || 0), 0);
      const stated = Number(parsed.statedTotal) || 0;
      const reconciles = stated > 0 && Math.abs(sum - stated) <= Math.max(1, stated * 0.005);
      const score = (reconciles ? 1000 : 0) + rows.length + (parsed.sections || []).length;
      if (!best || score > best.score) best = { parsed, score };
      if (lang !== "eng") break;
    }
    if (!best) throw new Error("no lines");
    const parsed = best.parsed;
    adopt(parsed);
    setStatus(
      parsed.lines.length
        ? `Read ${parsed.lines.length} lines on this device. Check them against the paper before relying on the audit.`
        : "Only section totals were read, no charge lines. If the paper has the lines, take a closer photo. If it does not, ask for the itemised bill."
    );
  } catch (err) {
    setStatus("Could not read that image. Whatever bill was already on screen is unchanged; paste the text instead, or type the lines in below.");
    $("#pasteWrap").hidden = false;
  }
}

/* ---------------- events ---------------- */
function wire() {
  const drop = $("#drop");
  const fileInput = $("#file");

  $("#pick").addEventListener("click", e => {
    e.stopPropagation();
    fileInput.click();
  });
  drop.addEventListener("click", e => {
    if (e.target === drop || e.target.classList.contains("dzTitle")) fileInput.click();
  });
  fileInput.addEventListener("change", () => {
    const picked = fileInput.files[0];
    if (picked) readBillImage(picked);
    fileInput.value = "";
  });
  ["dragenter", "dragover"].forEach(ev =>
    drop.addEventListener(ev, e => {
      e.preventDefault();
      drop.classList.add("over");
    })
  );
  ["dragleave", "drop"].forEach(ev =>
    drop.addEventListener(ev, e => {
      e.preventDefault();
      drop.classList.remove("over");
    })
  );
  drop.addEventListener("drop", e => {
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith("image/")) readBillImage(f);
  });

  $("#pasteToggle").addEventListener("click", () => {
    $("#pasteWrap").hidden = !$("#pasteWrap").hidden;
  });

  $("#parsePaste").addEventListener("click", () => {
    const text = $("#pasteBox").value;
    if (!text.trim()) return;
    const parsed = E.parseBillText(text, {});
    if (!readable(parsed)) {
      setStatus("That text did not look like a bill, so nothing on screen was changed. Paste the charge lines with their amounts.");
      return;
    }
    adopt(parsed);
    setStatus("");
  });

  $("#sampleA").addEventListener("click", () => loadSample(SAMPLE_A));
  $("#sampleB").addEventListener("click", () => loadSample(SAMPLE_B));

  const samplePhoto = (lang, langs) => async () => {
    if (!window.DemoBill) return;
    setStatus("Drawing a sample bill photo…");
    // the Tamil and Hindi samples are drawn from the fonts the page ships, so
    // they are loaded before the canvas is painted
    if (window.DemoBill.ready) await window.DemoBill.ready();
    const canvas = document.createElement("canvas");
    window.DemoBill.draw(canvas, lang);
    $("#billLang").value = langs;
    canvas.toBlob(blob => readBillImage(blob, langs), "image/png");
  };
  $("#samplePhoto").addEventListener("click", samplePhoto("en", "eng"));
  $("#samplePhotoTa").addEventListener("click", samplePhoto("ta", "tam+eng"));
  $("#samplePhotoHi").addEventListener("click", samplePhoto("hi", "hin+eng"));

  $("#questionList").addEventListener("click", e => {
    const b = e.target.closest("[data-answer]");
    if (!b) return;
    const ids = new Set(b.dataset.ids.split(","));
    for (const l of state.lines) {
      if (!ids.has(l.id)) continue;
      if (b.dataset.answer) l.confirmed = b.dataset.answer;
      else delete l.confirmed;
    }
    render();
  });

  // pointing at a flag lights its rows on the bill; the button goes to them
  const idsOf = el => (el?.closest(".flag")?.dataset.ids || "").split(",");
  $("#flags").addEventListener("mouseover", e => lightRows(idsOf(e.target), true));
  $("#flags").addEventListener("mouseleave", () => lightRows([], false));
  $("#flags").addEventListener("click", e => {
    if (!e.target.closest(".find")) return;
    const ids = idsOf(e.target);
    const row = $("#linesBody").rows[state.lines.findIndex(l => ids.includes(l.id))];
    if (!row) return;
    lightRows(ids, true);
    row.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
    row.querySelector("input")?.focus({ preventScroll: true });
    setTimeout(() => lightRows([], false), 2600);
  });

  $("#exportFile").addEventListener("click", async () => {
    const button = $("#exportFile");
    button.disabled = true;
    try {
      // the file is drawn on a canvas, so the Tamil and Hindi fonts have to be
      // loaded before the page is painted
      if (window.DemoBill && window.DemoBill.ready) await window.DemoBill.ready();
      const pdf = await window.ComplaintFile.toPdf(E.buildDossier(state));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(pdf);
      a.download = window.ComplaintFile.fileName(state.meta.billNo);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      $("#exportStatus").textContent = "Saved on this device. Attach it to your complaint with a copy of the bill.";
    } catch {
      $("#exportStatus").textContent = "The file could not be made in this browser. Use Print or save PDF for the letter.";
    }
    $("#exportStatus").hidden = false;
    button.disabled = false;
  });

  $("#linesBody").addEventListener("input", e => {
    if (e.target.dataset.credit) {
      state.credits = E.num(e.target.value);
      // the payments figure feeds the arithmetic check, so it re-opens the
      // check on the rows like any other edit does
      state.rowsConfirmed = false;
      audit();
      $("#lineSum").textContent = E.money(state.sum || 0);
      renderAudit();
      return;
    }
    const i = Number(e.target.dataset.i);
    const k = e.target.dataset.k;
    if (Number.isNaN(i) || !k) return;
    const l = state.lines[i];
    if (!l) return;
    // a row changed by hand is no longer the row that was read, so it has to be
    // checked again before anything is claimed from it
    state.rowsConfirmed = false;
    if (k === "name") {
      // an answer given for the old name does not carry over to a new one
      l.name = e.target.value;
      delete l.confirmed;
      delete l.ask;
      delete l.hint;
      queueClassify();
    } else {
      l[k] = E.num(e.target.value);
      // a line typed by hand follows its own qty and rate; a line read off a
      // paper bill keeps the amount that was printed, so a corrected qty or rate
      // still shows up as a line that does not multiply out
      if ((k === "qty" || k === "rate") && l.manual) {
        l.amount = Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * 100) / 100;
        const cell = e.target.closest("tr")?.querySelector('input[data-k="amount"]');
        if (cell) cell.value = l.amount;
      }
    }
    audit();
    $("#lineSum").textContent = E.money(state.sum || 0);
    renderAudit();
    renderTableHighlight();
  });

  function renderTableHighlight() {
    const flagged = new Set(state.flags.flatMap(f => f.ids || []));
    [...$("#linesBody").rows].forEach((tr, i) => {
      tr.classList.toggle("flagged", flagged.has(state.lines[i] && state.lines[i].id));
    });
  }

  $("#linesBody").addEventListener("click", e => {
    const del = e.target.closest("[data-del]")?.dataset.del;
    if (del === undefined) return;
    state.lines.splice(Number(del), 1);
    // removing a row is how a missed line looks, so the rows go back to unchecked
    state.rowsConfirmed = false;
    render();
  });

  $("#addLine").addEventListener("click", () => {
    state.lines.push({ id: nextId(), name: "", qty: 1, rate: 0, amount: 0, hasQty: true, manual: true });
    state.rowsConfirmed = false;
    render();
    const inputs = document.querySelectorAll('#linesBody input[data-k="name"]');
    inputs[inputs.length - 1]?.focus();
  });

  $("#confirmRows").addEventListener("click", () => {
    state.rowsConfirmed = true;
    render();
    $("#verdict")?.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  });

  $("#addMissingRow").addEventListener("click", () => {
    state.lines.push({ id: nextId(), name: "", qty: 1, rate: 0, amount: 0, hasQty: true, manual: true });
    state.rowsConfirmed = false;
    render();
    const inputs = document.querySelectorAll('#linesBody input[data-k="name"]');
    inputs[inputs.length - 1]?.focus();
  });

  $("#statedTotal").addEventListener("input", e => {
    state.statedTotal = E.num(e.target.value);
    state.rowsConfirmed = false;
    audit();
    $("#lineSum").textContent = E.money(state.sum || 0);
    renderAudit();
  });

  ["hospital", "patient", "billNo", "date"].forEach(k => {
    const el = $("#m" + k[0].toUpperCase() + k.slice(1));
    el.addEventListener("input", () => {
      state.meta[k] = el.value;
      state.metaTyped = { ...(state.metaTyped || {}), [k]: el.value };
      // the bill date decides whether a time-limited ceiling still applies, so
      // changing it re-opens the check on the rows
      if (k === "date") state.rowsConfirmed = false;
      audit();
      renderAudit();
    });
  });

  $("#copyLetter").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#letter").textContent);
      $("#copyLetter").textContent = "Copied";
      setTimeout(() => ($("#copyLetter").textContent = "Copy letter"), 1600);
    } catch {
      $("#copyLetter").textContent = "Select and copy";
    }
  });

  $("#printLetter").addEventListener("click", () => window.print());
}

wire();
render();
