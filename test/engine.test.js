const assert = require("assert");
require("../data/prices.js");
const E = require("../engine.js");

let pass = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log("ok   " + name); }
  catch (e) { console.log("FAIL " + name + "\n     " + e.message); process.exitCode = 1; }
};

const mk = rows => rows.map(([name, qty, rate, amount], i) => ({ id: "l" + (i + 1), name, qty, rate, amount, hasQty: true }));

const A = mk([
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
]);

t("sample A: arithmetic, repeat and ceiling, exact contestable total", () => {
  const r = E.auditBill(A, 289350);
  const high = r.flags.filter(f => f.level === "high");
  assert.strictEqual(high.length, 3);
  assert.strictEqual(Math.round(r.contestable * 100) / 100, 133213.97);
  assert.strictEqual(Math.round(r.sum), 284350);
});

t("drug eluting stent matches the DES cap, not BMS", () => {
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  assert.strictEqual(cap.key, "des");
  assert.strictEqual(cap.cap, 39186.03);
});

t("revision knee beats primary knee; bare metal beats nothing else", () => {
  assert.strictEqual(E.findCap("Revision knee replacement system").key, "knee_rev");
  assert.strictEqual(E.findCap("Knee implant - titanium").key, "knee");
  assert.strictEqual(E.findCap("Bare metal stent").key, "bms");
});

t("a ureteral stent is not a coronary stent and is not capped", () => {
  assert.strictEqual(E.findCap("Ureteral Double J Stent"), null);
});

t("desflurane is not a DES stent", () => {
  assert.strictEqual(E.findCap("Desflurane 250ml"), null);
});

t("package plus itemised room, OT and surgeon is flagged with the amount", () => {
  const B = mk([
    ["Package - Laparoscopic cholecystectomy (3 days)", 1, 85000, 85000],
    ["Room charge - Twin sharing (3 days)", 3, 3500, 10500],
    ["OT charges", 1, 12000, 12000],
    ["Surgeon fee", 1, 25000, 25000],
    ["Nursing care", 3, 700, 2100],
    ["Pharmacy (outside package)", 1, 4200, 4200],
    ["Investigations - pre-operative", 1, 3800, 3800]
  ]);
  const r = E.auditBill(B, 142600);
  const pkg = r.flags.find(f => f.code === "Package");
  assert.ok(pkg, "package flag missing");
  assert.strictEqual(pkg.potential, 49600);
  assert.strictEqual(r.contestable, 0);
});

t("a clean bill raises nothing", () => {
  const C = mk([["Consultation", 1, 800, 800], ["Medicines", 1, 1200, 1200]]);
  const r = E.auditBill(C, 2000);
  assert.strictEqual(r.flags.length, 0);
});

t("a line that does not multiply out is flagged when a qty was printed", () => {
  const r = E.auditBill(mk([["Dressing", 4, 100, 900]]), 900);
  assert.ok(r.flags.some(f => f.code === "Line maths"));
});

t("bill text: header, dates and totals parse correctly", () => {
  const p = E.parseBillText(`Sunrise Hospital
Bill No: SMH/2026/118342
Room charge 3 4500 13500
Nursing care 3 800 2400
Coronary stent - Drug Eluting (DES) 1 165000 165000
Total 180900`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(p.statedTotal, 180900);
  assert.strictEqual(p.meta.billNo, "SMH/2026/118342");
});

t("rows that print a service date are still read as charges", () => {
  const p = E.parseBillText(`12/04/2026 ICU Bed Charges 2 12000.00 24000.00
Patient Diet Charges 2 450.00 900.00
Total 24900`);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(p.lines[0].amount, 24000);
  assert.strictEqual(p.statedTotal, 24900);
});

t("a leading serial number and a dosage do not corrupt qty or rate", () => {
  const p = E.parseBillText(`1. Drug Eluting Stent 58000.00
Inj Ceftriaxone 650mg 2 450.00 900.00`);
  assert.strictEqual(p.lines[0].amount, 58000);
  assert.strictEqual(p.lines[0].qty, 1);
  const r = E.auditBill(p.lines, 58900);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"), "stent ceiling missed");
});

t("Total Paid does not overwrite the grand total", () => {
  const p = E.parseBillText(`Room Rent 1 50000.00 50000.00
Grand Total 50000.00
Total Paid 20000.00`);
  assert.strictEqual(p.statedTotal, 50000);
  assert.strictEqual(p.credits, 20000);
});

t("a per-day charge repeated is a medium question, not a high overcharge", () => {
  const r = E.auditBill(mk([
    ["Deluxe Room Charges", 1, 6000, 6000],
    ["Deluxe Room Charges", 1, 6000, 6000],
    ["Deluxe Room Charges", 1, 6000, 6000]
  ]), 18000);
  const rep = r.flags.find(f => /Repeat/.test(f.code));
  assert.strictEqual(rep.level, "medium");
  assert.strictEqual(rep.money, 0);
  assert.strictEqual(rep.potential, 12000);
  assert.strictEqual(r.contestable, 0);
});

t("letter quotes the ceiling only when a ceiling flag exists", () => {
  const withStent = E.buildLetter({ hospital: "H" }, E.auditBill(A, 289350).flags);
  assert.ok(withStent.includes("39,186.03"));
  const plain = E.buildLetter({ hospital: "H" }, E.auditBill(mk([["Consultation", 1, 800, 900]]), 800).flags);
  assert.ok(!plain.includes("39,186.03"));
  assert.ok(plain.includes("1915"));
});


t("an address or phone line is not read as a charge", () => {
  const p = E.parseBillText(`12 Anna Salai, Chennai 600002 - Ph 044 4000 1234
Room charge 3 4500 13500
Total 13500`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.lines[0].amount, 13500);
});

console.log(`\n${pass} passing`);
