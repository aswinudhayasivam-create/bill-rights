/* Bill Rights - page behaviour. All logic lives in engine.js. */
const E = window.Engine;
const $ = (sel, root = document) => root.querySelector(sel);

const state = {
  lines: [],
  statedTotal: 0,
  credits: 0,
  meta: { hospital: "", patient: "", billNo: "", date: "" },
  flags: [],
  contestable: 0,
  sum: 0,
  potential: 0
};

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
  const info = C.status();
  setClassStatus(
    info.status === "ready"
      ? "Each line is read by a sentence-embedding model (all-MiniLM-L6-v2) in this browser. Rows under 60% are marked for you to check."
      : "The line model could not be downloaded, so a keyword reader is naming the lines instead. Its confidence stays below 60%, so it never puts a price ceiling on a line."
  );
  render();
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
    const chip = l.cat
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

  if (state.credits) {
    const tr = document.createElement("tr");
    tr.className = "creditRow";
    tr.innerHTML = `<td><em>Less: advances, discounts and credits</em></td><td class="num"></td><td class="num"></td><td class="num"><input data-credit="1" value="${state.credits}" inputmode="decimal"></td><td></td>`;
    body.appendChild(tr);
  }

  $("#lineSum").textContent = E.money(state.sum || 0);
  $("#statedTotal").value = state.statedTotal ? state.statedTotal : "";
}

function renderAudit() {
  const v = $("#verdict");
  // the letter lists the disputed charges only; paperwork requests are not charges
  const dispute = state.flags.filter(f => f.level !== "info");

  if (!state.lines.length) {
    v.className = "verdict";
    v.innerHTML = `<p class="empty">Load a bill to see what does not add up.</p>`;
    $("#flags").innerHTML = "";
    $("#letter").textContent = "The dispute letter appears here once there is something to dispute.";
    return;
  }

  if (!state.flags.length) {
    v.className = "verdict clean";
    v.innerHTML = state.statedTotal
      ? `<p class="label">Audit result</p><p class="amount">Nothing flagged</p>
      <p class="sub">The lines add up, nothing repeats, and no line I recognised is billed above its ceiling. Still check the room rate and consumables against the tariff the hospital is required to display.</p>`
      : `<p class="label">Audit result</p><p class="amount">Nothing flagged</p>
      <p class="sub">Nothing repeats and no device is above its ceiling. There is no stated total on these lines, so type the total from the paper to check the arithmetic.</p>`;
  } else if (!state.contestable && state.potential) {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Potentially contestable on this bill</p>
      <p class="amount">${E.money(state.potential)}</p>
      <p class="sub">${dispute.length} charge${dispute.length > 1 ? "s" : ""} to question, none of them a clear overcharge on its own.</p>`;
  } else if (!state.contestable && !state.potential) {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Documents to request</p>
      <p class="amount">${state.flags.length} charge${state.flags.length > 1 ? "s" : ""}</p>
      <p class="sub">Nothing here is a clear overcharge, but ask the hospital for the paperwork behind ${state.flags.length > 1 ? "these charges" : "this charge"} before you pay.</p>`;
  } else {
    v.className = "verdict";
    v.innerHTML = `<p class="label">Contestable on this bill</p>
      <p class="amount">${E.money(state.contestable)}</p>
      <p class="sub">${dispute.length} charge${dispute.length > 1 ? "s" : ""} to question${
      state.potential ? `, plus ${E.money(state.potential)} inside a package that may already be paid for` : ""
    }.</p>`;
  }

  $("#flags").innerHTML = state.flags
    .map(
      f => `<li class="flag ${f.level}">
        <h3><span>${escapeHtml(f.title)}</span>${f.money ? `<span class="amt">${E.money(f.money)}</span>` : ""}</h3>
        <p>${escapeHtml(f.detail)}</p>
        <p class="src">${escapeHtml(f.code)} · ${escapeHtml(f.source)}</p>
      </li>`
    )
    .join("");

  $("#letter").textContent = E.buildLetter(state.meta, state.flags);
}

function render() {
  const res = E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date);
  Object.assign(state, res);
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
  state.statedTotal = parsed.statedTotal || 0;
  state.credits = parsed.credits || 0;
  // a parsed header replaces the old one, but a field the user typed is kept
  const fresh = Object.fromEntries(Object.entries(parsed.meta || {}).filter(([, v]) => v));
  state.meta = { hospital: "", patient: "", billNo: "", date: "", ...fresh, ...(state.metaTyped || {}) };
  syncMetaInputs();
  render();
  classifyLines();
  if (narrow) {
    const v = $("#verdict");
    if (v && v.scrollIntoView) v.scrollIntoView({ block: "start", behavior: "smooth" });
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
  statedTotal: 289350,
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

function preprocess(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const targetW = Math.min(2000, Math.max(1400, img.width));
        const scale = targetW / img.width;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = frame.data;
        for (let i = 0; i < d.length; i += 4) {
          const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          const v = Math.max(0, Math.min(255, (g - 128) * 1.35 + 138));
          d[i] = d[i + 1] = d[i + 2] = v;
        }
        ctx.putImageData(frame, 0, 0);
        URL.revokeObjectURL(url);
        resolve(canvas);
      } catch (e) {
        URL.revokeObjectURL(url);
        resolve(blob);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    img.src = url;
  });
}

async function readBillImage(blob) {
  setStatus("Preparing the photo on this device…");
  try {
    await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
    const prepared = await preprocess(blob);
    const { data } = await window.Tesseract.recognize(prepared, "eng", {
      logger: m => {
        if (m.status === "recognizing text") setStatus(`Reading the bill on this device… ${Math.round(m.progress * 100)}%`);
      }
    });
    const parsed = E.parseBillText(data.text, {});
    if (!parsed.lines.length) throw new Error("no lines");
    adopt(parsed);
    setStatus(`Read ${parsed.lines.length} lines on this device. Check them against the paper before relying on the audit.`);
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
    if (!parsed.lines.length) {
      setStatus("That text did not look like a bill, so nothing on screen was changed. Paste the charge lines with their amounts.");
      return;
    }
    adopt(parsed);
  });

  $("#sampleA").addEventListener("click", () => loadSample(SAMPLE_A));
  $("#sampleB").addEventListener("click", () => loadSample(SAMPLE_B));

  $("#samplePhoto").addEventListener("click", async () => {
    if (!window.DemoBill) return;
    setStatus("Drawing a sample bill photo…");
    const canvas = document.createElement("canvas");
    window.DemoBill.draw(canvas);
    canvas.toBlob(blob => readBillImage(blob), "image/png");
  });

  $("#linesBody").addEventListener("input", e => {
    if (e.target.dataset.credit) {
      state.credits = E.num(e.target.value);
      const rc = E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date);
      Object.assign(state, rc);
      $("#lineSum").textContent = E.money(state.sum || 0);
      renderAudit();
      return;
    }
    const i = Number(e.target.dataset.i);
    const k = e.target.dataset.k;
    if (Number.isNaN(i) || !k) return;
    const l = state.lines[i];
    if (!l) return;
    if (k === "name") { l.name = e.target.value; queueClassify(); }
    else {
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
    const res = E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date);
    Object.assign(state, res);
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
    render();
  });

  $("#addLine").addEventListener("click", () => {
    state.lines.push({ id: nextId(), name: "", qty: 1, rate: 0, amount: 0, hasQty: true, manual: true });
    render();
    const inputs = document.querySelectorAll('#linesBody input[data-k="name"]');
    inputs[inputs.length - 1]?.focus();
  });

  $("#statedTotal").addEventListener("input", e => {
    state.statedTotal = E.num(e.target.value);
    const res = E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date);
    Object.assign(state, res);
    $("#lineSum").textContent = E.money(state.sum || 0);
    renderAudit();
  });

  ["hospital", "patient", "billNo", "date"].forEach(k => {
    const el = $("#m" + k[0].toUpperCase() + k.slice(1));
    el.addEventListener("input", () => {
      state.meta[k] = el.value;
      state.metaTyped = { ...(state.metaTyped || {}), [k]: el.value };
      // the bill date decides whether a time-limited ceiling still applies
      Object.assign(state, E.auditBill(state.lines, state.statedTotal, state.credits, state.meta.date));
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
