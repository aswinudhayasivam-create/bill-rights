const assert = require("assert");
require("../data/prices.js");
const E = require("../engine.js");

let pass = 0;
const t = (name, fn) => {
  try {
    fn();
    pass++;
    console.log("ok   " + name);
  } catch (e) {
    console.log("FAIL " + name + "\n     " + e.message);
    process.exitCode = 1;
  }
};

const A = [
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
].map(([name, qty, rate, amount], i) => ({ id: "l" + (i + 1), name, qty, rate, amount }));

t("sample A: three high flags and the exact contestable total", () => {
  const r = E.auditBill(A, 289350);
  const high = r.flags.filter(f => f.level === "high");
  assert.strictEqual(high.length, 3);
  assert.strictEqual(Math.round(r.contestable * 100) / 100, 133466.86);
  assert.strictEqual(Math.round(r.sum), 284350);
});

t("drug eluting stent matches the DES ceiling, not BMS", () => {
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  assert.strictEqual(cap.key, "des");
  assert.strictEqual(cap.cap, 38933.14);
});

t("revision knee beats the primary knee cap", () => {
  assert.strictEqual(E.findCap("Revision knee replacement system").key, "knee_rev");
  assert.strictEqual(E.findCap("Knee implant - titanium").key, "knee");
});

t("package plus itemised room, OT and surgeon is flagged with the amount", () => {
  const B = [
    ["Package - Laparoscopic cholecystectomy (3 days)", 1, 85000, 85000],
    ["Room charge - Twin sharing (3 days)", 3, 3500, 10500],
    ["OT charges", 1, 12000, 12000],
    ["Surgeon fee", 1, 25000, 25000],
    ["Nursing care", 3, 700, 2100],
    ["Pharmacy (outside package)", 1, 4200, 4200],
    ["Investigations - pre-operative", 1, 3800, 3800]
  ].map(([name, qty, rate, amount], i) => ({ id: "b" + i, name, qty, rate, amount }));
  const r = E.auditBill(B, 142600);
  const pkg = r.flags.find(f => f.code === "Package");
  assert.ok(pkg, "package flag missing");
  assert.strictEqual(pkg.potential, 49600);
  assert.strictEqual(r.contestable, 0);
});

t("a clean bill raises nothing", () => {
  const C = [
    ["Consultation", 1, 800, 800],
    ["Medicines", 1, 1200, 1200]
  ].map(([name, qty, rate, amount], i) => ({ id: "c" + i, name, qty, rate, amount }));
  const r = E.auditBill(C, 2000);
  assert.strictEqual(r.flags.length, 0);
  assert.strictEqual(r.contestable, 0);
});

t("a line that does not multiply out is flagged", () => {
  const r = E.auditBill([{ id: "x", name: "Dressing", qty: 4, rate: 100, amount: 900 }], 900);
  assert.ok(r.flags.some(f => f.code === "Line maths"));
});

t("bill text parses into lines and a total", () => {
  const p = E.parseBillText(`Sunrise Hospital
Bill No: SMH/2026/118342
Room charge 3 4500 13500
Nursing care 3 800 2400
Coronary stent - Drug Eluting (DES) 1 165000 165000
Total 180900`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(p.statedTotal, 180900);
  assert.strictEqual(p.lines[0].amount, 13500);
  assert.strictEqual(p.meta.billNo, "SMH/2026/118342");
});

t("letter quotes the ceiling and the hospital", () => {
  const r = E.auditBill(A, 289350);
  const letter = E.buildLetter({ hospital: "Sunrise Hospital", patient: "R. Kumar", billNo: "X1" }, r.flags);
  assert.ok(letter.includes("Sunrise Hospital"));
  assert.ok(letter.includes("38,933.14"));
  assert.ok(letter.includes("1915"));
});

console.log(`\n${pass} passing`);
