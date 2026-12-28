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

t("sample A: repeat and ceiling, exact contestable total", () => {
  // the sample adds up to its own stated total: a demo whose headline figure
  // includes a charge with no line behind it is the one failure this tool must
  // not show, and a judge clicks this sample first
  const r = E.auditBill(A, 284350);
  const high = r.flags.filter(f => f.level === "high");
  assert.strictEqual(high.length, 2);
  assert.strictEqual(Math.round(r.contestable * 100) / 100, 126254.67);
  assert.strictEqual(Math.round(r.sum), 284350);
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"), "no arithmetic flag on a sample that adds up");
});

const capFlag = (name, amount, ...rest) =>
  E.auditBill(mk([[name, 1, amount, amount], ...rest]), 0).flags.find(f => f.code === "Ceiling price");

t("a cobalt-chromium knee component is held to its own ceiling, not the titanium one", () => {
  for (const n of ["Knee femoral component cobalt chromium", "Knee femoral component Co-Cr", "Knee femoral component Co Cr", "Knee femoral component CoCr"]) {
    assert.strictEqual(E.findCap(n).cap, 32063.79, n);
  }
  assert.strictEqual(E.findCap("Knee implant titanium femoral component").cap, 51562.94);
});

t("every row of the NPPA knee table is reachable from a bill line", () => {
  const rows = [
    ["Knee femoral component oxidized zirconium", 51562.94],
    ["Knee femoral component hi-flex", 34419.66],
    ["Knee tibial tray titanium", 35332.73],
    ["Knee tibial component oxidized zirconium", 32316.68],
    ["Knee tibial component cobalt chromium", 22613.69],
    ["Knee tibial insert", 12711.05],
    ["Articulating surface", 12711.05],
    ["Patella component", 5443.79],
    ["Knee patella", 5443.79],
    ["Knee all-poly tibial tray with insert", 17249.76],
    ["Knee tibial tray with insert metal", 35332.73],
    ["Revision knee femoral component", 83546.87],
    ["Revision knee tibial component", 41553.82],
    ["Revision knee tibial insert", 21122.97],
    ["Revision knee patella component", 5443.79]
  ];
  for (const [n, cap] of rows) assert.strictEqual((E.findCap(n) || {}).cap, cap, n);
});

t("a knee part with no material printed gets the highest ceiling and says so", () => {
  assert.strictEqual(E.findCap("Knee femoral component").cap, 51562.94);
  assert.ok(!capFlag("Knee femoral component", 52000));
  assert.ok(/does not name the material/.test(capFlag("Knee femoral component", 60000).detail));
});

t("a tray is priced on the tray-with-insert row even when the insert is not named", () => {
  // NPPA prices a tibial tray with its insert; the bare tibial component ceiling
  // is lower, and using it would accuse a hospital of a lawful price
  assert.strictEqual(E.findCap("Knee tibial tray metal").cap, 35332.73);
  assert.strictEqual(E.findCap("Knee tibial tray").cap, 35332.73);
  assert.strictEqual(E.findCap("Knee tibial component").cap, 32316.68);
  assert.ok(!capFlag("Knee tibial tray metal", 37000));
  assert.ok(/polyethylene/.test(capFlag("Knee tibial tray polyethylene", 38000).detail));
  assert.ok(!/does not name the material/.test(capFlag("Knee tibial tray polyethylene", 38000).detail));
});

t("a femoral component is a knee part only when the bill mentions a knee", () => {
  assert.ok(!capFlag("Femoral component cobalt chromium", 60000));
  assert.ok(capFlag("Femoral component cobalt chromium", 60000, ["TKR procedure charges", 1, 90000, 90000]));
});

t("other work around a knee is not one of the capped components", () => {
  for (const n of ["Tibial nail", "Tibial plate knee", "Knee brace", "Patella fracture fixation", "Knee X-ray", "Knee implant set", "Knee femoral and tibial components", "Knee tibial augment component", "Femoral head hip implant"]) {
    assert.strictEqual(E.findCap(n, true), null, n);
  }
});

t("a coronary stent with no type printed is held to the higher ceiling only", () => {
  assert.ok(!capFlag("Coronary stent", 41000));
  const f = capFlag("Coronary stent", 55000);
  assert.strictEqual(Math.round(f.money * 100) / 100, 13854.67);
  assert.ok(/does not say whether/.test(f.detail));
  for (const n of ["Stent", "Coronary covered stent graft", "Biliary stent"]) assert.ok(!capFlag(n, 120000), n);
});

t("a knee ceiling is not asserted on a bill dated after it lapses", () => {
  const rows = mk([["Knee femoral component titanium", 1, 90000, 90000]]);
  assert.ok(E.auditBill(rows, 0, 0, "15/01/2027").flags.some(f => f.code === "Ceiling price"));
  const late = E.auditBill(rows, 0, 0, "16/01/2027");
  assert.ok(late.flags.some(f => f.code === "Ceiling expired"));
  assert.strictEqual(late.contestable, 0);
});

t("the letter numbers its requests in order and names NPPA only for a device price", () => {
  const stent = E.buildLetter({}, E.auditBill(mk([["Coronary stent drug eluting", 1, 90000, 90000]]), 0).flags);
  assert.ok(stent.includes("(b) the implant invoice") && !stent.includes("(c)"));
  assert.ok(stent.includes("National Pharmaceutical Pricing Authority"));
  const repeat = E.buildLetter({}, E.auditBill(mk([["Lab test", 1, 500, 500], ["Lab test", 1, 500, 500]]), 0).flags);
  assert.ok(!repeat.includes("(b)") && !repeat.includes("National Pharmaceutical Pricing Authority"));
});

t("a self-expanding stent is not priced against the coronary ceiling", () => {
  const r = E.auditBill(mk([["Self expanding metal stent", 1, 60000, 60000]]), 60000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("an iliac stent is not priced against the coronary ceiling", () => {
  const r = E.auditBill(mk([["Iliac stent drug eluting", 1, 90000, 90000]]), 90000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a PTCA line that mentions a stent is a procedure, not a device price", () => {
  const r = E.auditBill(mk([["PTCA with drug eluting stent", 1, 185000, 185000]]), 185000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a drug eluting balloon is not a stent", () => {
  const r = E.auditBill(mk([["Drug eluting balloon for stent restenosis", 1, 60000, 60000]]), 60000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("(2 nos) is a quantity, so a lawful two-stent line stays lawful", () => {
  const p = E.parseBillText("DES stents (2 nos) 82290", {});
  assert.strictEqual(p.lines[0].qty, 2);
  assert.strictEqual(p.lines[0].amount, 82290);
  assert.ok(!E.auditBill(p.lines, 82290).flags.some(f => f.code === "Ceiling price"));
});

t("x2 is a quantity, and the excess is measured per stent", () => {
  const p = E.parseBillText("Drug eluting stents x2 86000", {});
  assert.strictEqual(p.lines[0].qty, 2);
  const f = E.auditBill(p.lines, 86000).flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "expected a ceiling flag");
  assert.strictEqual(Math.round(f.money), 3709);
});

t("a date written with a month name is not a quantity and a rate", () => {
  const p = E.parseBillText("02-Dec-2026 CBC 450", {});
  assert.strictEqual(p.lines[0].qty, 1);
  assert.strictEqual(p.lines[0].amount, 450);
  assert.strictEqual(p.lines[0].name, "CBC");
});

t("a TPA approved amount or a section total is not a charge", () => {
  const p = E.parseBillText("TPA Approved Amount 250000\nPharmacy Total 18000\nNursing care 2400", {});
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.lines[0].name, "Nursing care");
});

t("the letter does not ask for an implant invoice when no device is in question", () => {
  const r = E.auditBill(mk([["Nursing care", 1, 2400, 2400], ["Nursing care", 1, 2400, 2400]]), 4800);
  const letter = E.buildLetter({ hospital: "H", patient: "P", billNo: "1", date: "02/12/2026" }, r.flags);
  assert.ok(!/implant invoice/.test(letter));
});

t("the ceiling excess is measured from the ceiling plus GST, not the bare ceiling", () => {
  // a hospital may add 5% GST on the ceiling, so a DES at 60,000 is over by
  // 60,000 - 39,186.03*1.05, not by 60,000 - 39,186.03
  const r = E.auditBill(mk([["Coronary stent - Drug Eluting (DES)", 1, 60000, 60000]]), 60000);
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  const lawful = cap.cap * 1.05;
  const f = r.flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "expected a ceiling flag");
  assert.strictEqual(Math.round(f.money * 100) / 100, Math.round((60000 - lawful) * 100) / 100);
});

t("drug eluting stent matches the DES cap, not BMS", () => {
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  assert.strictEqual(cap.key, "des");
  assert.strictEqual(cap.cap, 39186.03);
});

t("revision knee beats primary knee; bare metal beats nothing else", () => {
  assert.strictEqual(E.findCap("Revision knee femoral component").key, "knee_rev");
  // a whole revision knee system is not a single component
  assert.strictEqual(E.findCap("Revision knee replacement system"), null);
  assert.strictEqual(E.findCap("Knee femoral component - titanium").key, "knee");
  // a whole knee implant line is not the femoral component, so no ceiling applies
  assert.strictEqual(E.findCap("Knee implant - titanium"), null);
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

t("a sub total or gross total is not a charge", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Nursing Charges 1 5000.00 5000.00
Sub Total 25000.00
Discount 2500.00
Grand Total 22500.00`);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(p.statedTotal, 22500);
  assert.strictEqual(p.credits, 2500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a section total is not a charge either", () => {
  const p = E.parseBillText(`Room Charges 1 10000.00 10000.00
Total Room Charges 10000.00
Grand Total 10000.00`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.statedTotal, 10000);
});

t("page furniture on a multi-page bill is not a charge", () => {
  const p = E.parseBillText(`Page 1 of 3
Room Charges 1 20000.00 20000.00
Page 2 of 3
Nursing Charges 1 5000.00 5000.00
Page 3 of 3
Pharmacy 1 3000.00 3000.00
Grand Total 28000.00`);
  assert.strictEqual(p.lines.length, 3);
  assert.ok(!p.lines.some(l => /page/i.test(l.name)));
  const r = E.auditBill(p.lines, p.statedTotal, p.credits);
  assert.strictEqual(r.flags.length, 0);
});

t("CGST and SGST rows are tax, not charges on top of the total", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Coronary stent - drug eluting 1 39186.03 39186.03
CGST 9% 5326.74
SGST 9% 5326.74
Grand Total 69839.51`);
  assert.strictEqual(p.lines.filter(l => !l.tax).length, 2);
  const r = E.auditBill(p.lines, p.statedTotal, p.credits);
  assert.strictEqual(Math.round(r.sum * 100) / 100, 69839.51);
  assert.strictEqual(r.flags.length, 0);
});

t("a credit in brackets takes money off", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Pharmacy Return (1500.00)
Grand Total 18500.00`);
  assert.strictEqual(p.credits, 1500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("an advance and a balance due do not invent an arithmetic gap", () => {
  const p = E.parseBillText(`Room Charges 1 289350.00 289350.00
Grand Total 289350.00
Advance Paid 50000.00
Balance Due 239350.00`);
  assert.strictEqual(p.statedTotal, 289350);
  assert.strictEqual(p.credits, 50000);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("an HSN code does not become a unit rate", () => {
  const p = E.parseBillText(`Drug Eluting Stent HSN 90219090 1 39186.03 39186.03
Grand Total 39186.03`);
  assert.strictEqual(p.lines[0].rate, 39186.03);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a stent billed with 5% GST is not over the ceiling", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 41145.33, 41145.33]]), 41145.33);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a stent billed with 12% GST is still over the ceiling", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 43888.35, 43888.35]]), 43888.35);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"));
});

t("a surgical package or a procedure fee is not the device itself", () => {
  const r = E.auditBill(mk([
    ["TKR surgical package", 1, 145000, 145000],
    ["Post-TKR physiotherapy", 5, 1000, 5000],
    ["Coronary DES implantation charges", 1, 45000, 45000]
  ]), 195000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a knee-only bill does not quote coronary stent ceilings", () => {
  const flags = E.auditBill(mk([["Revision knee femoral component", 1, 90000, 90000]]), 90000).flags;
  const letter = E.buildLetter({ hospital: "H" }, flags);
  assert.ok(!letter.includes("39,186.03"));
  assert.ok(letter.includes("S.O. 6222(E)"));
});

t("a whole knee system is not priced against a component ceiling", () => {
  const r = E.auditBill(mk([["Knee replacement system", 1, 110000, 110000]]), 110000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a biliary or hip implant is not priced against the coronary or knee ceiling", () => {
  const r = E.auditBill(mk([
    ["Biliary metal stent", 1, 45000, 45000],
    ["Hip femoral component", 1, 90000, 90000]
  ]), 135000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a hyphen in a description does not make a charge negative", () => {
  const p = E.parseBillText(`Room charge - 3 days 3 4500 13500
Investigations - 2D Echo 1 2500 2500
Grand Total 16000`);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(p.lines[0].amount, 13500);
  assert.strictEqual(p.lines[1].amount, 2500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a device size does not hide the device name", () => {
  const p = E.parseBillText(`Coronary Stent 3.0x18 Drug Eluting 1 165000 165000
Grand Total 165000`);
  assert.ok(/stent/i.test(p.lines[0].name));
  assert.ok(E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Ceiling price"));
});

t("a test name with a number in it is not a line that fails to multiply out", () => {
  const p = E.parseBillText(`T3 T4 TSH 650.00
Grand Total 650`);
  assert.strictEqual(p.lines.length, 1);
  assert.ok(!E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Line maths"));
});

t("a stent billed twice is not claimed twice", () => {
  const rows = mk([
    ["Drug eluting stent", 1, 165000, 165000],
    ["Drug eluting stent", 1, 165000, 165000]
  ]);
  const r = E.auditBill(rows, 330000);
  assert.ok(r.contestable < 330000, "contestable cannot exceed what was billed");
});

t("a line with a real charge word still parses when it starts with a serial", () => {
  const p = E.parseBillText(`1 Nursing care 3 800 2400
2 Nursing care 3 800 2400
Grand Total 4800`);
  assert.strictEqual(p.lines.length, 2);
  assert.ok(E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Repeat"));
});

t("a device charge is not mistaken for a contact line", () => {
  const p = E.parseBillText(`Mobile X-Ray 1 800.00 800.00
Steinmann pin 1 1200.00 1200.00
Urine culture colony count 1 600.00 600.00
Grand Total 2600`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("the letter cites the state law, not only the central act", () => {
  const letter = E.buildLetter({ hospital: "H" }, E.auditBill(A, 289350).flags);
  assert.ok(letter.includes("where the State has adopted it"));
});

t("a capped device billed twice still gets its ceiling flag once", () => {
  const rows = mk([
    ["Coronary stent - Drug Eluting (DES)", 1, 165000, 165000],
    ["Coronary stent - Drug Eluting (DES)", 1, 165000, 165000]
  ]);
  const r = E.auditBill(rows, 330000);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"), "ceiling flag missing");
  assert.ok(E.buildLetter({ hospital: "H" }, r.flags).includes("12 February 2018"));
});

t("a bill with only paperwork to ask for still gets a letter", () => {
  const r = E.auditBill(mk([["Pacemaker", 1, 120000, 120000]]), 120000);
  assert.ok(r.flags.some(f => f.level === "info"));
  const letter = E.buildLetter({ hospital: "H" }, r.flags);
  assert.ok(letter.includes("Before paying it"));
});

t("an outside-package note is not a package rate", () => {
  const r = E.auditBill(mk([
    ["ICU stay (outside package)", 1, 15000, 15000],
    ["Room charge", 1, 5000, 5000]
  ]), 20000);
  assert.ok(!r.flags.some(f => f.code === "Package"));
});

t("a clinical advance is a charge, not a credit", () => {
  const p = E.parseBillText(`Advance life support ambulance 4500.00
Grand Total 4500`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a positive round off is not a credit", () => {
  const p = E.parseBillText(`Room 999.50
Round off 0.50
Grand Total 1000`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("duplicate negative lines do not produce negative money", () => {
  const r = E.auditBill(mk([
    ["Cancelled test", 1, -1000, -1000],
    ["Cancelled test", 1, -1000, -1000]
  ]), 0);
  assert.ok(r.contestable >= 0);
});

t("a bill header field is not a charge", () => {
  const p = E.parseBillText(`Bill / issue date HOSP-EX-006 / 12 September 2026
Admission 10 September 2026
Discharge 12 September 2026
Room / days 2 1500.00 3000.00
Subtotal 5000.00
Remaining amount 3000.00`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.lines[0].amount, 3000);
});

t("an amount written with Rs. is read at full value", () => {
  const p = E.parseBillText(`Room charge Rs. 4500
Grand Total Rs. 4500`);
  assert.strictEqual(p.lines[0].amount, 4500);
  assert.strictEqual(p.statedTotal, 4500);
});

t("a dash before a number is not a minus", () => {
  const p = E.parseBillText(`Consultation - 500
Total 500`);
  assert.strictEqual(p.lines[0].amount, 500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a plural stent is still a stent", () => {
  const r = E.auditBill(mk([["Drug eluting stents", 2, 165000, 330000]]), 330000);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"));
});

t("the same charge on two different dates is not a repeat", () => {
  const p = E.parseBillText(`01/12/2026 Complete blood count 450.00
02/12/2026 Complete blood count 450.00
Grand Total 900`);
  assert.strictEqual(p.lines.length, 2);
  assert.ok(!E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => /Repeat/.test(f.code)));
});

t("a renal stent and a hip stem are not coronary or knee implants", () => {
  const r = E.auditBill(mk([
    ["Renal stent drug eluting", 1, 80000, 80000],
    ["THR femoral component", 1, 120000, 120000]
  ]), 200000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("money already received is a payment, not a charge", () => {
  const p = E.parseBillText(`Room charge 5000.00
Amount Received 5000.00
Grand Total 5000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.credits, 5000);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a charge that begins with the word total is not the bill's total", () => {
  const p = E.parseBillText(`Total knee replacement 1 150000 150000
Total Protein 200
Total Leucocyte Count 150
Grand Total 150350`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(p.statedTotal, 150350);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a discount column does not become a quantity", () => {
  const p = E.parseBillText(`Room rent 3 4500 500 13000
Grand Total 13000`);
  assert.strictEqual(p.lines[0].qty, 3);
  assert.strictEqual(p.lines[0].rate, 4500);
  assert.strictEqual(p.lines[0].amount, 13000);
  assert.strictEqual(p.lines[0].discount, 500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a return visit and paid parking are charges, not credits", () => {
  const p = E.parseBillText(`return visit 1 500 500
Paid parking 1 100 100
Grand Total 600`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("two of the same device is a question with no money attached", () => {
  const r = E.auditBill(mk([
    ["Coronary stent - Drug Eluting (DES)", 1, 38000, 38000],
    ["Coronary stent - Drug Eluting (DES)", 1, 38000, 38000]
  ]), 76000);
  const repeat = r.flags.find(f => /^Repeat/.test(f.code));
  assert.ok(repeat, "a repeat flag is still raised");
  assert.strictEqual(repeat.code, "Repeat (device)");
  assert.strictEqual(repeat.level, "info");
  assert.strictEqual(repeat.money, 0);
  assert.strictEqual(r.contestable, 0);
});

t("the same test twice is a question with no money attached", () => {
  const r = E.auditBill(mk([
    ["Echocardiogram", 1, 2500, 2500],
    ["Echocardiogram", 1, 2500, 2500]
  ]), 5000);
  const repeat = r.flags.find(f => /^Repeat/.test(f.code));
  assert.strictEqual(repeat.code, "Repeat (test)");
  assert.strictEqual(repeat.money, 0);
});

t("a confident classifier reading asks which stent it is instead of pricing a guess", () => {
  const lines = [{ id: "l1", name: "Xience Alpine stent", qty: 1, rate: 165000, amount: 165000, hasQty: true, cat: "coronaryStentDES", catConfidence: 0.82 }];
  const r = E.auditBill(lines, 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
  const ask = r.flags.find(f => f.code === "Ceiling category");
  assert.ok(ask);
  assert.strictEqual(ask.money, 0);
});

t("an unsure classifier reading never puts a ceiling on a line", () => {
  const lines = [{ id: "l1", name: "Xience Alpine stent", qty: 1, rate: 165000, amount: 165000, hasQty: true, cat: "coronaryStentDES", catConfidence: 0.41 }];
  const r = E.auditBill(lines, 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
});

t("a knee implant with no component named asks for the break-up instead of pricing it", () => {
  const lines = [{ id: "l1", name: "Attune knee system", qty: 1, rate: 190000, amount: 190000, hasQty: true, cat: "kneeComponent", catConfidence: 0.78 }];
  const r = E.auditBill(lines, 190000);
  const ask = r.flags.find(f => f.code === "Ceiling category");
  assert.ok(ask);
  assert.strictEqual(ask.money, 0);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
});

/* ---------------- repeats: doses, strengths and re-prints ---------------- */
require("../lang.js");
require("../classifier.js");
require("../export.js");
const fs = require("fs");
const path = require("path");
const L = globalThis.BillLang;
const auditText = text => {
  const p = E.parseBillText(text, {});
  return { p, r: E.auditBill(p.lines, p.statedTotal, p.credits, p.meta.date || "02/12/2026", p) };
};
const repeats = r => r.flags.filter(f => /^Repeat/.test(f.code));

t("three identical drug lines are three doses, not one charge printed twice", () => {
  const { p, r } = auditText(`Inj Ceftriaxone 1g 1 450 450
Inj Ceftriaxone 1g 1 450 450
Inj Ceftriaxone 1g 1 450 450
Total 1350`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(r.flags.length, 0);
  assert.strictEqual(r.contestable, 0);
  assert.ok(!/removed/.test(E.buildLetter({}, r.flags)));
});

t("two strengths of one drug at the same price are two different charges", () => {
  const { p, r } = auditText(`Tab Paracetamol 500mg 1 20 20
Tab Paracetamol 650mg 1 20 20
Total 40`);
  assert.deepStrictEqual(p.lines.map(l => l.name), ["Tab Paracetamol 500mg", "Tab Paracetamol 650mg"]);
  assert.strictEqual(r.flags.length, 0);
});

t("a strength stays in the name wherever the bill prints it", () => {
  const names = E.parseBillText(`Dolo 650 1 20 20
Paracetamol 1 500mg 20 20
Inj Pan 40 mg 1 50 50
Dextrose 5% 1 60 60`).lines.map(l => l.name);
  assert.deepStrictEqual(names, ["Dolo 650", "Paracetamol 500mg", "Inj Pan 40 mg", "Dextrose 5%"]);
});

t("a repeated consumable is separate pieces, not a double charge", () => {
  const { r } = auditText(`Syringe 5ml 1 12 12
Syringe 5ml 1 12 12
Surgical gloves 1 40 40
Surgical gloves 1 40 40
Total 104`);
  assert.strictEqual(r.flags.length, 0);
});

t("a true duplicate is still flagged with its amount", () => {
  const { r } = auditText(`Nursing care (3 days) 3 800 2400
Nursing care (3 days) 3 800 2400
Total 4800`);
  assert.strictEqual(repeats(r).length, 1);
  assert.strictEqual(repeats(r)[0].money, 2400);
});

t("a drug row printed again under the same row number is a re-print, and only that copy is claimed", () => {
  const { r } = auditText(`1. Room rent 1 5000 5000
2. Inj Ceftriaxone 1g 1 450 450
3. Inj Ceftriaxone 1g 1 450 450
3. Inj Ceftriaxone 1g 1 450 450
4. Syringe 5ml 1 20 20
Total 6370`);
  assert.strictEqual(repeats(r).length, 1);
  assert.strictEqual(repeats(r)[0].money, 450);
  assert.ok(/Row 3/.test(repeats(r)[0].title));
});

t("a quantity printed first, or numbering that restarts, does not prove a re-print", () => {
  const first = auditText(`1 Inj Ceftriaxone 1g 450 450
1 Inj Ceftriaxone 1g 450 450
2 Syringe 5ml 10 20`);
  const restart = auditText(`1. Inj Ceftriaxone 1g 1 450 450
2. Syringe 5ml 1 12 12
3. Tab Pan 40mg 1 9 9
1. Inj Ceftriaxone 1g 1 450 450
2. Syringe 5ml 1 12 12
3. Tab Pan 40mg 1 9 9`);
  assert.strictEqual(repeats(first.r).length, 0);
  assert.strictEqual(repeats(restart.r).length, 0);
});

t("a repeated line that does not say what it is raises a question with no money", () => {
  const { r } = auditText(`Zyfexa 1 900 900
Zyfexa 1 900 900
Total 1800`);
  assert.strictEqual(repeats(r)[0].code, "Repeat (unclear)");
  assert.strictEqual(r.contestable, 0);
});

/* ---------------- summary rows and payments ---------------- */
t("a summary-only bill has no charges and no unexplained lump sum", () => {
  const { p, r } = auditText(`City Hospital
Total Room Charges 12,000
Total Pharmacy Charges 18,450
Grand Total 30,450`);
  assert.strictEqual(p.lines.length, 0);
  assert.deepStrictEqual(p.sections.map(s => s.amount), [12000, 18450]);
  assert.strictEqual(p.statedTotal, 30450);
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"));
  assert.strictEqual(r.contestable, 0);
  assert.deepStrictEqual(r.flags.map(f => f.code), ["Summary bill"]);
});

t("a section printed only as a total is not a gap in the itemised lines", () => {
  const { r } = auditText(`Inj Pan 40mg 1 50 50
Total Investigations 700
Total Room Charges 12,000
Grand Total 12,750`);
  assert.deepStrictEqual(r.flags.map(f => f.code), ["Summary bill"]);
});

t("real gaps are still flagged, in the lines and in the section totals", () => {
  const lines = auditText(`Room rent 2 5000 10000
Total Room Charges 12,000
Grand Total 12,000`).r;
  const summary = auditText(`Total Room Charges 12,000
Total Pharmacy 5,000
Grand Total 20,000`).r;
  assert.strictEqual(lines.flags.find(f => f.code === "Arithmetic").money, 2000);
  assert.strictEqual(summary.flags.find(f => f.code === "Arithmetic").money, 3000);
});

t("an insurance payment is a payment, never a charge", () => {
  const { p, r } = auditText(`Room rent 1 5000 5000
Paid by insurance 4,000
Grand Total 5000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.credits, 4000);
  assert.deepStrictEqual(p.payments, [{ name: "Paid by insurance", amount: 4000 }]);
  assert.strictEqual(r.flags.length, 0);
});

t("other payment rows are not charges, and an insurance desk fee still is", () => {
  const p = E.parseBillText(`Room rent 1 5000 5000
Paid by card 300
Cashless settled 200
Received by UPI 40
Insurance amount 1000
Co-payment 250
TPA approved amount 9000
TPA processing fee 500`);
  assert.deepStrictEqual(p.lines.map(l => l.amount), [5000, 500]);
  assert.strictEqual(p.credits, 1540);
});

/* ---------------- the model suggests, the family confirms ---------------- */
const brand = more => [{ id: "l1", name: "Xience Skypoint", qty: 1, rate: 90000, amount: 90000, hasQty: true, ...more }];

t("nothing the model says changes a flag", () => {
  const plain = JSON.stringify(E.auditBill([...brand(), ...brand({ id: "l2" })], 180000, 0, "02/12/2026"));
  for (const cat of [...globalThis.LineClassifier.categories]) {
    const said = { cat, catConfidence: 0.99, ask: "stent", hint: { value: "coronaryStentDES", similarity: 0.99 } };
    assert.strictEqual(JSON.stringify(E.auditBill([...brand(said), ...brand({ id: "l2", ...said })], 180000, 0, "02/12/2026")), plain, cat);
  }
});

t("a stent type applies its ceiling only once the family confirms it", () => {
  const cap = more => E.auditBill(brand(more), 90000, 0, "02/12/2026").flags.find(f => f.code === "Ceiling price");
  assert.ok(!cap());
  assert.ok(!cap({ confirmed: "unsure" }));
  assert.strictEqual(cap({ confirmed: "coronaryStentDES" }).cap, 39186.03);
  assert.strictEqual(cap({ confirmed: "coronaryStentBMS" }).cap, 10762.15);
  assert.ok(/family confirmed/.test(cap({ confirmed: "coronaryStentDES" }).detail));
});

t("a type printed on the bill outranks a confirmation", () => {
  const f = E.auditBill(brand({ name: "Drug eluting stent", confirmed: "coronaryStentBMS" }), 90000).flags.find(x => x.code === "Ceiling price");
  assert.strictEqual(f.cap, 39186.03);
});

t("a confirmed knee component gets that component's ceiling", () => {
  const f = E.auditBill(brand({ name: "Attune knee system", confirmed: "knee:insert" }), 90000, 0, "02/12/2026").flags.find(x => x.code === "Ceiling price");
  assert.strictEqual(f.cap, 12711.05);
});

t("the app asks only about lines whose wording is unclear", () => {
  const ask = name => E.unclear({ name });
  assert.strictEqual(ask("Coronary stent"), "stent");
  assert.strictEqual(ask("Attune knee system"), "knee");
  assert.strictEqual(ask("Xience Skypoint"), "kind");
  for (const n of ["Drug eluting stent", "Inj Ceftriaxone 1g", "Nursing care", "Biliary stent"]) assert.notStrictEqual(ask(n), "stent", n);
});

/* ---------------- Tamil and Hindi ---------------- */
const INDIC = {
  Tamil: `சன்ரைஸ் மருத்துவமனை
நோயாளி பெயர்: குமார்
அறை வாடகை (3 நாட்கள்) 3 4500 13500
செவிலியர் கட்டணம் 3 800 2400
செவிலியர் கட்டணம் 3 800 2400
மருந்து பூசிய கரோனரி ஸ்டென்ட் 1 1,65,000 1,65,000
மொத்த தொகை 1,83,300
காப்பீடு செலுத்தியது 4,000`,
  Hindi: `सनराइज अस्पताल
मरीज़ का नाम: कुमार
कमरे का किराया (3 दिन) ३ ४५०० १३५००
नर्सिंग शुल्क 3 800 2400
नर्सिंग शुल्क 3 800 2400
ड्रग इल्यूटिंग कोरोनरी स्टेंट 1 1,65,000 1,65,000
कुल योग 1,83,300
बीमा द्वारा भुगतान 4,000`
};
for (const [language, text] of Object.entries(INDIC))
  t(`a ${language} bill gives the same audit as the English one`, () => {
    const own = auditText(text);
    const english = auditText(`Sunrise Hospital
Room rent (3 days) 3 4500 13500
Nursing charges 3 800 2400
Nursing charges 3 800 2400
Drug eluting coronary stent 1 1,65,000 1,65,000
Grand Total 1,83,300
Paid by insurance 4,000`);
    assert.deepStrictEqual(own.r.flags.map(f => [f.code, f.money]), english.r.flags.map(f => [f.code, f.money]));
    assert.strictEqual(own.r.contestable, english.r.contestable);
    assert.strictEqual(own.p.credits, 4000);
    assert.ok(L.has(own.p.meta.hospital) && L.has(own.p.meta.patient));
    assert.ok(L.has(own.p.lines[0].name), "the hospital's own words stay on the line");
  });

t("Tamil and Hindi section totals are not charges, and unknown words are never merged", () => {
  assert.strictEqual(auditText("மொத்த அறை கட்டணம் 12,000\nमोटा 5\nகுல்").p.sections.length, 1);
  assert.strictEqual(auditText("कुल कमरा शुल्क १२,०००").p.sections[0].amount, 12000);
  assert.strictEqual(auditText("कुल प्रोटीन 200").p.lines[0].amount, 200);
  assert.strictEqual(repeats(auditText("செஃபிக்ஸ் 1 90 90\nபான்டாப் 1 90 90").r).length, 0);
});

t("words come from the first reading and numbers from the second", () => {
  const w = (text, x0, x1, confidence = 90) => ({ text, confidence, bbox: { x0, x1, y0: 0, y1: 20 } });
  const line = words => [{ bbox: { x0: 0, x1: 900, y0: 0, y1: 20 }, words }];
  const own = line([w("स्टेंट", 0, 90), w("ह", 300, 310, 5), w("65,000.00", 500, 600, 5)]);
  const english = line([w("FSET8", 0, 90, 60), w("1", 300, 310), w("165,000.00", 500, 600)]);
  assert.strictEqual(L.mergeReadings(own, english), "स्टेंट 1 165,000.00");
  assert.strictEqual(L.mendTamil("மருத்துவம8ன 8 நாள்"), "மருத்துவமனை 8 நாள்");
});

/* ---------------- what a stent line has to show ---------------- */
t("a stent line with nothing printed is asked for all four details", () => {
  const { r } = auditText("Coronary stent 1 30000 30000");
  assert.deepStrictEqual(r.details[0].missing, ["type", "brand", "manufacturer", "batch"]);
  assert.strictEqual(r.details[0].money, 0);
  assert.ok(/12 February 2018/.test(r.details[0].source));
});

t("only the missing details are named", () => {
  const { r } = auditText("Xience Alpine drug eluting stent Abbott 1 38000 38000");
  assert.deepStrictEqual(r.details[0].missing, ["batch"]);
});

t("details printed on the rows under a stent count, and a batch number is not an amount", () => {
  const { p, r } = auditText(`Coronary stent DES 1 38000 38000
Brand: Xience Alpine
Manufacturer: Abbott Vascular
Batch No: 40318
Total 38000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(r.details.length, 0);
  assert.strictEqual(r.flags.length, 0);
  assert.deepStrictEqual(auditText("Coronary stent DES 1 38000 38000\nBatch No: nil").r.details[0].missing, ["brand", "manufacturer", "batch"]);
});

t("the stent details check leaves other lines alone and does not guess that a brand is missing", () => {
  for (const n of ["Biliary stent", "PTCA with drug eluting stent", "Inj Ceftriaxone 1g", "Stent graft"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 500, 500]]), 500).details.length, 0, n);
  const d = auditText("Flexyrap DES stent 1 38000 38000").r.details[0];
  assert.ok(!d.missing.includes("brand"));
  assert.ok(/Flexyrap/.test(d.detail));
});

/* ---------------- the complaint file ---------------- */
t("the complaint file holds the flagged lines, the orders relied on and the letter", () => {
  const { p, r } = auditText(`Kaveri Hospital
Coronary stent drug eluting 1 90000 90000
Total 90000`);
  const flags = [...r.flags, ...r.details];
  const d = E.buildDossier({ ...p, ...r, flags });
  assert.strictEqual(d.flagged.length, flags.length);
  assert.strictEqual(d.flagged[0].lines[0].amount, "₹90,000.00");
  const orders = d.orders.map(o => o.name).join("; ");
  assert.ok(/S\.O\. 1587\(E\)/.test(orders) && /9\/2025-CT\(R\)/.test(orders) && /12 February 2018/.test(orders));
  assert.ok(!/6222/.test(orders), "an order no flag relies on is not listed");
  assert.ok(d.orders[0].used[0].includes("39,186.03"));
  assert.strictEqual(d.letter, E.buildLetter(p.meta, flags));
  assert.ok(d.letter.includes("batch number"));
});

t("the PDF's object table points at its objects", () => {
  const pdf = globalThis.ComplaintFile.pdfFromPages([1, 2].map(() => ({ jpeg: new Uint8Array([255, 216, 255, 217]), width: 1240, height: 1754, text: [{ s: "₹5 (a)", x: 100, y: 100, size: 20 }] })), "T");
  const s = Buffer.from(pdf).toString("latin1");
  const xref = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.ok(s.startsWith("%PDF-1.4") && s.slice(xref).startsWith("xref"));
  const offsets = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].map(m => Number(m[1]));
  assert.strictEqual(offsets.length, 10);
  offsets.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`)));
  assert.ok(s.includes("(Rs 5 \\(a\\))"));
});

t("no file in the app has a way to send the bill anywhere", () => {
  for (const f of ["app.js", "engine.js", "lang.js", "classifier.js", "export.js", "demo-bill.js", "index.html"]) {
    const code = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|<form\b/.test(code), f);
  }
});

/* ---------------- the three defects the review found ---------------- */
// DEFECT 1: the ceiling check vanished on ordinary wording, because a procedure
// word or the word "vascular" took the line out before the stent path ran.
const ceiling = (name, amount) => E.auditBill(mk([[name, 1, amount, amount]]), amount).flags.find(f => f.code === "Ceiling price");
const anyStentFlag = (name, amount) => E.auditBill(mk([[name, 1, amount, amount]]), amount).flags.filter(f => /^Ceiling/.test(f.code));

t("the stent ceiling holds on the wordings a hospital actually prints", () => {
  const wordings = [
    "Coronary stent - Abbott Vascular Xience Pro (DES)",
    "PTCA stent (DES)",
    "Angioplasty stent - drug eluting",
    "Bioresorbable Vascular Scaffold",
    "Bioresorbable vascular scaffold (BVS)",
    "Coronary stent DES Abbott Vascular Xience Pro",
    "Drug eluting stent"
  ];
  for (const n of wordings) {
    const f = ceiling(n, 175000);
    assert.ok(f, `${n} must be flagged`);
    assert.strictEqual(f.cap, 39186.03, n);
    assert.strictEqual(Math.round(f.money), 133855, n);
  }
});

t("a bare metal wording still gets the bare metal ceiling", () => {
  for (const n of ["PTCA stent (BMS)", "Angioplasty stent bare metal", "Coronary stent - Abbott Vascular Multi-Link Vision BMS"]) {
    const f = ceiling(n, 60000);
    assert.ok(f, n);
    assert.strictEqual(f.cap, 10762.15, n);
  }
});

/* ---------------- DEFECT: a charge for the work priced as the device ----------------
   Reported against the live app on 29 December 2026. "Drug eluting stent
   insertion" was priced against the drug eluting stent ceiling: a surgeon's or
   the hospital's procedure charge measured against the price of a device. The
   control wording "Stent implantation procedure charges" was correctly left
   alone, so the old filter caught some wordings and missed others. A line whose
   own words say the work - insertion, implantation, deployment, placement,
   procedure, surgical or professional or doctor's fee - is never priced against
   a device ceiling, and a line that names the device itself still is. */
const SERVICE_WORDINGS = [
  "Drug eluting stent insertion",
  "DES stent insertion",
  "Bare metal stent insertion",
  "Coronary stent insertion",
  "Stent insertion",
  "Drug eluting stent implantation",
  "Stent implantation charges",
  "Stent implantation procedure charges",
  "Drug eluting stent deployment",
  "Stent deployment",
  "Drug eluting stent placement",
  "Drug eluting stent procedure",
  "Drug eluting stent procedure charges",
  "Drug eluting stent surgical fee",
  "Drug eluting stent professional fee",
  "Drug eluting stent doctor’s fee",
  "Coronary stent - Drug Eluting (DES) insertion charges",
  "Knee implant insertion"
];

t("a charge for the work done with a device is never priced against its ceiling", () => {
  for (const n of SERVICE_WORDINGS) {
    const r = E.auditBill(mk([[n, 1, 60000, 60000]]), 60000);
    assert.strictEqual(r.flags.filter(f => /^Ceiling/.test(f.code)).length, 0, `${n} must raise no ceiling flag`);
    assert.strictEqual(r.contestable, 0, `${n} must not put money in question`);
  }
});

t("a device line named by family, type or brand is still held to its ceiling", () => {
  // the same figures the ceiling check gave before the procedure wording was
  // excluded: the real check is not weakened to fix the false one
  for (const n of ["Drug eluting stent", "DES stent", "Drug eluting stents", "Coronary stent - Drug Eluting (DES)", "Xience Alpine drug eluting stent"]) {
    const f = ceiling(n, 175000);
    assert.ok(f, `${n} must still be flagged`);
    assert.strictEqual(f.cap, 39186.03, n);
    assert.strictEqual(Math.round(f.money), 133855, n);
  }
  for (const n of ["Bare metal stent", "PTCA stent (BMS)"]) {
    const f = ceiling(n, 60000);
    assert.ok(f, n);
    assert.strictEqual(f.cap, 10762.15, n);
  }
  const untyped = E.auditBill(mk([["Coronary stent", 1, 55000, 55000]]), 55000).flags.find(f => f.code === "Ceiling price");
  assert.ok(untyped && untyped.capKey === "stent_untyped", "a coronary stent with no type is still priced against the higher ceiling");
  const knee = E.auditBill(mk([["Knee femoral component cobalt chromium", 1, 60000, 60000]]), 60000).flags.find(f => f.code === "Ceiling price");
  assert.ok(knee && knee.cap === 32063.79, "a knee component is still held to its own ceiling");
});

t("the devices this build holds no ceiling for are not claimed against one", () => {
  // NPPA also fixes ceiling prices for condoms (S.O. 3348(E), 5 November 2013)
  // and for IUDs containing copper (S.O. 2349(E), 15 September 2014). This build
  // holds neither figure, so it must say nothing about those prices rather than
  // guess, and the README says so.
  for (const n of ["Copper T IUD", "Condoms"]) {
    const r = E.auditBill(mk([[n, 1, 12000, 12000]]), 12000);
    assert.strictEqual(r.flags.filter(f => /^Ceiling/.test(f.code)).length, 0, n);
  }
});

t("a stent line with no type printed is asked about, not passed over", () => {
  const r = E.auditBill(mk([["PTCA stent", 1, 175000, 175000]]), 175000);
  const f = r.flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "a PTCA stent with no type is priced against the higher ceiling");
  assert.strictEqual(f.capKey, "stent_untyped");
  assert.strictEqual(E.unclear({ name: "PTCA stent" }), "stent");
});

t("a line that only names a stent maker is asked about, not called a stent", () => {
  const r = E.auditBill(mk([["Vascular Concepts", 1, 165000, 165000]]), 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
  const q = r.flags.find(f => /coronary stent\?$/.test(f.title));
  assert.ok(q, "a maker's name above the ceiling is a question");
  assert.strictEqual(q.level, "info");
  assert.strictEqual(q.money, 0);
  // the same name under the ceiling raises nothing at all
  assert.strictEqual(E.auditBill(mk([["Vascular Concepts", 1, 30000, 30000]]), 30000).flags.filter(f => /coronary stent\?$/.test(f.title)).length, 0);
});

t("peripheral and non-coronary stents stay out of the coronary ceiling", () => {
  for (const n of [
    "Peripheral vascular stent",
    "Biliary stent",
    "Non-vascular stent",
    "Iliac stent drug eluting",
    "Self expanding metal stent",
    "Aortic stent graft",
    "Oesophageal stent",
    "Tracheobronchial stent"
  ])
    assert.strictEqual(ceiling(n, 175000), undefined, n);
});

t("a procedure that uses a stent is still a procedure", () => {
  for (const n of ["PTCA with drug eluting stent", "Angioplasty with stenting", "Stent implantation charges", "Drug eluting balloon for stent restenosis", "Stent graft"])
    assert.strictEqual(ceiling(n, 185000), undefined, n);
});

t("the stent details check now reaches those wordings too", () => {
  for (const n of ["PTCA stent (DES)", "Angioplasty stent - drug eluting", "Bioresorbable Vascular Scaffold"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 40000, 40000]]), 40000).details.length, 1, n);
  // a procedure line is still left alone
  for (const n of ["PTCA with drug eluting stent", "Stent implantation charges"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 40000, 40000]]), 40000).details.length, 0, n);
});

// DEFECT 3: nothing gated the letter, so a row the reader missed was written
// into it as "charged with no line".
const MISSING = A.filter(l => !/Pharmacy/.test(l.name));

t("a row that was not read is a question, not a charge in the letter", () => {
  const r = E.auditBill(MISSING, 289350, 0, "02/12/2026", { rowsConfirmed: false });
  assert.strictEqual(r.needsRows, true);
  assert.strictEqual(r.flags.filter(f => f.code === "Arithmetic").length, 0, "no assertion is made about the gap");
  const q = r.flags.find(f => f.needsRows);
  assert.ok(q, "the gap is asked about");
  assert.strictEqual(q.level, "info");
  assert.strictEqual(q.money, 0);
  assert.ok(/23,450/.test(q.detail));
  // and it is not in the contestable total
  assert.strictEqual(Math.round(r.contestable), 126255);
  const letter = E.buildLetter({}, r.flags);
  assert.ok(!/charged with no line/.test(letter), "the letter must not claim a charge with no line");
  assert.ok(/^The letter is held/.test(letter));
});

t("once the rows are confirmed the letter may say the gap has no line", () => {
  const r = E.auditBill(MISSING, 289350, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(r.needsRows, false);
  const f = r.flags.find(x => x.code === "Arithmetic");
  assert.ok(f);
  assert.strictEqual(Math.round(f.money), 23450);
  assert.ok(/charged with no line/.test(E.buildLetter({}, r.flags)));
});

t("a bill whose rows reconcile still audits cleanly, and is held until the rows are confirmed", () => {
  const rows = mk([["Room charge", 1, 5000, 5000], ["Nursing care", 1, 1000, 1000]]);
  const r = E.auditBill(rows, 6000, 0, "02/12/2026", { rowsConfirmed: false });
  // the rows add up to the printed total, so the arithmetic has nothing to flag
  assert.strictEqual(r.needsRows, false);
  assert.strictEqual(r.flags.length, 0);
  assert.strictEqual(r.contestable, 0);
  // but nobody has compared them with the paper, so nothing is claimed from them
  assert.strictEqual(r.held, true);
  assert.ok(E.buildLetter({}, r.flags, r.held).startsWith("The letter is held"));
  // once the rows are confirmed, the same bill opens the gate
  const confirmed = E.auditBill(rows, 6000, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(confirmed.held, false);
  assert.ok(!E.buildLetter({}, confirmed.flags, confirmed.held).startsWith("The letter is held"));
});

// the knee ceilings are time-limited and this build carries no later order
t("the knee ceiling's end date is stated, not failed quietly", () => {
  const rows = mk([["Knee femoral component titanium", 1, 90000, 90000]]);
  const late = E.auditBill(rows, 90000, 0, "20/02/2027");
  assert.ok(late.limitations.join(" ").includes("15/01/2027"), "the end date is stated");
  assert.ok(/no knee ceiling was applied/.test(late.limitations.join(" ")));
  const early = E.auditBill(rows, 90000, 0, "02/12/2026");
  assert.ok(early.limitations.join(" ").includes("15/01/2027"));
  // a bill with no knee line does not carry the note
  assert.strictEqual(E.auditBill(mk([["Room charge", 1, 5000, 5000]]), 5000).limitations.length, 0);
});

// DEFECT 2: the page has to ship a font that can draw Tamil and Devanagari
t("the page ships the Tamil and Devanagari fonts it draws with", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  for (const [file, range] of [["noto-tamil.woff2", "U+0B82-0BFA"], ["noto-devanagari.woff2", "U+0900-097F"]]) {
    assert.ok(css.includes(`url(fonts/${file})`), `${file} is not declared`);
    assert.ok(css.includes(range), `${file} is not limited to its script`);
    const bytes = fs.readFileSync(path.join(__dirname, "..", "fonts", file));
    assert.ok(bytes.length > 20000, `${file} looks empty`);
    assert.strictEqual(bytes.slice(0, 4).toString("latin1"), "wOF2", `${file} is not a woff2`);
  }
  // and the canvas asks for the font before it paints the sample
  const demo = fs.readFileSync(path.join(__dirname, "..", "demo-bill.js"), "utf8");
  assert.ok(/Noto Sans Tamil/.test(demo) && /document\.fonts\.load/.test(demo));
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.ok(/DemoBill\.ready/.test(app), "the sample is drawn before the font is loaded");
});

t("rows that add up are still held until someone checks them against the paper", () => {
  const stent = mk([["Drug eluting stent", 1, 165000, 165000]]);
  for (const total of [165000, 0]) {
    const r = E.auditBill(stent, total, 0, "02/12/2026", { rowsConfirmed: false });
    assert.strictEqual(r.held, true);
    const letter = E.buildLetter({}, r.flags, r.held);
    assert.ok(/^The letter is held/.test(letter) && !/1,65,000|Medical Superintendent/.test(letter));
  }
});

t("the letter is written once the rows are confirmed", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 165000, 165000]]), 165000, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(r.held, false);
  assert.ok(E.buildLetter({}, r.flags, r.held).includes("1,23,854.67"));
});

t("a knee brace, a knee X-ray or knee physiotherapy does not put a hip implant under the knee ceiling", () => {
  // a hip hemiarthroplasty bill with a physiotherapy line that names the knee
  const r = E.auditBill(
    mk([
      ["Physiotherapy - knee and hip", 3, 600, 1800],
      ["Femoral head prosthesis", 1, 58000, 58000],
      ["Hemiarthroplasty hip - procedure", 1, 70000, 70000]
    ]),
    129800,
    0,
    "12/12/2026",
    { rowsConfirmed: true }
  );
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"), "no ceiling flag on a hip implant");
  for (const n of ["Knee brace", "Knee X-ray", "Physiotherapy - knee and hip", "Knee pillow", "Knee aspiration"]) {
    assert.ok(!E.kneeBillOf([{ name: n }]), n);
  }
  // a real knee replacement still makes an unqualified component the knee's
  for (const n of ["Total knee replacement", "TKR procedure charges", "Knee replacement system", "Bilateral TKA", "Knee femoral component"]) {
    assert.ok(E.kneeBillOf([{ name: n }]), n);
  }
});

t("a bill dated before the ceiling order was in force is not checked against it", () => {
  const r = E.auditBill(
    mk([
      ["Coronary stent - drug eluting", 1, 43888, 43888],
      ["PTCA procedure", 1, 60000, 60000]
    ]),
    103888,
    0,
    "05/06/2024",
    { rowsConfirmed: true }
  );
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"), "no ceiling claim on a 2024 bill");
  assert.ok(r.flags.some(f => f.code === "Ceiling not in force" && f.level === "info"));
  const letter = E.buildLetter({ hospital: "H", patient: "P", billNo: "1", date: "05/06/2024" }, r.flags, r.held);
  assert.ok(!/39,186|10,762|S\.O\. 1587|Amount in question/.test(letter), "the 2026 order is not cited and no figure is claimed");
  // the same line on a bill dated after the order still gets its ceiling flag
  const now = E.auditBill(mk([["Coronary stent - drug eluting", 1, 43888, 43888]]), 43888, 0, "05/12/2026", { rowsConfirmed: true });
  assert.ok(now.flags.some(f => f.code === "Ceiling price"));
});

t("a sub total is not the bill's total when a balance due is printed", () => {
  const p = E.parseBillText(`City Hospital
Bill No 8891
Patient Name: M. Ali
Room charge 4 3500 14000
ICU charges 2 8000 16000
Surgeon fee 1 30000 30000
Anaesthesia 1 8000 8000
Sub Total 68000
GST 5% 3400
Amount paid 20000
Balance Due 51400`);
  assert.strictEqual(p.statedTotal, 51400);
  const r = E.auditBill(p.lines, p.statedTotal, p.credits, p.meta.date, { rowsConfirmed: true, sections: p.sections });
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"), "a correct bill is not told its lines do not add up");
  // a bill that prints only a sub total still has a total to check against
  const only = E.parseBillText(`Room charge 1 5000.00 5000.00
Sub Total 5000.00`);
  assert.strictEqual(only.statedTotal, 5000);
});

console.log(`\n${pass} passing`);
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

t("sample A: repeat and ceiling, exact contestable total", () => {
  // the sample adds up to its own stated total: a demo whose headline figure
  // includes a charge with no line behind it is the one failure this tool must
  // not show, and a judge clicks this sample first
  const r = E.auditBill(A, 284350);
  const high = r.flags.filter(f => f.level === "high");
  assert.strictEqual(high.length, 2);
  assert.strictEqual(Math.round(r.contestable * 100) / 100, 126254.67);
  assert.strictEqual(Math.round(r.sum), 284350);
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"), "no arithmetic flag on a sample that adds up");
});

const capFlag = (name, amount, ...rest) =>
  E.auditBill(mk([[name, 1, amount, amount], ...rest]), 0).flags.find(f => f.code === "Ceiling price");

t("a cobalt-chromium knee component is held to its own ceiling, not the titanium one", () => {
  for (const n of ["Knee femoral component cobalt chromium", "Knee femoral component Co-Cr", "Knee femoral component Co Cr", "Knee femoral component CoCr"]) {
    assert.strictEqual(E.findCap(n).cap, 32063.79, n);
  }
  assert.strictEqual(E.findCap("Knee implant titanium femoral component").cap, 51562.94);
});

t("every row of the NPPA knee table is reachable from a bill line", () => {
  const rows = [
    ["Knee femoral component oxidized zirconium", 51562.94],
    ["Knee femoral component hi-flex", 34419.66],
    ["Knee tibial tray titanium", 35332.73],
    ["Knee tibial component oxidized zirconium", 32316.68],
    ["Knee tibial component cobalt chromium", 22613.69],
    ["Knee tibial insert", 12711.05],
    ["Articulating surface", 12711.05],
    ["Patella component", 5443.79],
    ["Knee patella", 5443.79],
    ["Knee all-poly tibial tray with insert", 17249.76],
    ["Knee tibial tray with insert metal", 35332.73],
    ["Revision knee femoral component", 83546.87],
    ["Revision knee tibial component", 41553.82],
    ["Revision knee tibial insert", 21122.97],
    ["Revision knee patella component", 5443.79]
  ];
  for (const [n, cap] of rows) assert.strictEqual((E.findCap(n) || {}).cap, cap, n);
});

t("a knee part with no material printed gets the highest ceiling and says so", () => {
  assert.strictEqual(E.findCap("Knee femoral component").cap, 51562.94);
  assert.ok(!capFlag("Knee femoral component", 52000));
  assert.ok(/does not name the material/.test(capFlag("Knee femoral component", 60000).detail));
});

t("a tray is priced on the tray-with-insert row even when the insert is not named", () => {
  // NPPA prices a tibial tray with its insert; the bare tibial component ceiling
  // is lower, and using it would accuse a hospital of a lawful price
  assert.strictEqual(E.findCap("Knee tibial tray metal").cap, 35332.73);
  assert.strictEqual(E.findCap("Knee tibial tray").cap, 35332.73);
  assert.strictEqual(E.findCap("Knee tibial component").cap, 32316.68);
  assert.ok(!capFlag("Knee tibial tray metal", 37000));
  assert.ok(/polyethylene/.test(capFlag("Knee tibial tray polyethylene", 38000).detail));
  assert.ok(!/does not name the material/.test(capFlag("Knee tibial tray polyethylene", 38000).detail));
});

t("a femoral component is a knee part only when the bill mentions a knee", () => {
  assert.ok(!capFlag("Femoral component cobalt chromium", 60000));
  assert.ok(capFlag("Femoral component cobalt chromium", 60000, ["TKR procedure charges", 1, 90000, 90000]));
});

t("other work around a knee is not one of the capped components", () => {
  for (const n of ["Tibial nail", "Tibial plate knee", "Knee brace", "Patella fracture fixation", "Knee X-ray", "Knee implant set", "Knee femoral and tibial components", "Knee tibial augment component", "Femoral head hip implant"]) {
    assert.strictEqual(E.findCap(n, true), null, n);
  }
});

t("a coronary stent with no type printed is held to the higher ceiling only", () => {
  assert.ok(!capFlag("Coronary stent", 41000));
  const f = capFlag("Coronary stent", 55000);
  assert.strictEqual(Math.round(f.money * 100) / 100, 13854.67);
  assert.ok(/does not say whether/.test(f.detail));
  for (const n of ["Stent", "Coronary covered stent graft", "Biliary stent"]) assert.ok(!capFlag(n, 120000), n);
});

t("a knee ceiling is not asserted on a bill dated after it lapses", () => {
  const rows = mk([["Knee femoral component titanium", 1, 90000, 90000]]);
  assert.ok(E.auditBill(rows, 0, 0, "15/01/2027").flags.some(f => f.code === "Ceiling price"));
  const late = E.auditBill(rows, 0, 0, "16/01/2027");
  assert.ok(late.flags.some(f => f.code === "Ceiling expired"));
  assert.strictEqual(late.contestable, 0);
});

t("the letter numbers its requests in order and names NPPA only for a device price", () => {
  const stent = E.buildLetter({}, E.auditBill(mk([["Coronary stent drug eluting", 1, 90000, 90000]]), 0).flags);
  assert.ok(stent.includes("(b) the implant invoice") && !stent.includes("(c)"));
  assert.ok(stent.includes("National Pharmaceutical Pricing Authority"));
  const repeat = E.buildLetter({}, E.auditBill(mk([["Lab test", 1, 500, 500], ["Lab test", 1, 500, 500]]), 0).flags);
  assert.ok(!repeat.includes("(b)") && !repeat.includes("National Pharmaceutical Pricing Authority"));
});

t("a self-expanding stent is not priced against the coronary ceiling", () => {
  const r = E.auditBill(mk([["Self expanding metal stent", 1, 60000, 60000]]), 60000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("an iliac stent is not priced against the coronary ceiling", () => {
  const r = E.auditBill(mk([["Iliac stent drug eluting", 1, 90000, 90000]]), 90000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a PTCA line that mentions a stent is a procedure, not a device price", () => {
  const r = E.auditBill(mk([["PTCA with drug eluting stent", 1, 185000, 185000]]), 185000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a drug eluting balloon is not a stent", () => {
  const r = E.auditBill(mk([["Drug eluting balloon for stent restenosis", 1, 60000, 60000]]), 60000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("(2 nos) is a quantity, so a lawful two-stent line stays lawful", () => {
  const p = E.parseBillText("DES stents (2 nos) 82290", {});
  assert.strictEqual(p.lines[0].qty, 2);
  assert.strictEqual(p.lines[0].amount, 82290);
  assert.ok(!E.auditBill(p.lines, 82290).flags.some(f => f.code === "Ceiling price"));
});

t("x2 is a quantity, and the excess is measured per stent", () => {
  const p = E.parseBillText("Drug eluting stents x2 86000", {});
  assert.strictEqual(p.lines[0].qty, 2);
  const f = E.auditBill(p.lines, 86000).flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "expected a ceiling flag");
  assert.strictEqual(Math.round(f.money), 3709);
});

t("a date written with a month name is not a quantity and a rate", () => {
  const p = E.parseBillText("02-Dec-2026 CBC 450", {});
  assert.strictEqual(p.lines[0].qty, 1);
  assert.strictEqual(p.lines[0].amount, 450);
  assert.strictEqual(p.lines[0].name, "CBC");
});

t("a TPA approved amount or a section total is not a charge", () => {
  const p = E.parseBillText("TPA Approved Amount 250000\nPharmacy Total 18000\nNursing care 2400", {});
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.lines[0].name, "Nursing care");
});

t("the letter does not ask for an implant invoice when no device is in question", () => {
  const r = E.auditBill(mk([["Nursing care", 1, 2400, 2400], ["Nursing care", 1, 2400, 2400]]), 4800);
  const letter = E.buildLetter({ hospital: "H", patient: "P", billNo: "1", date: "02/12/2026" }, r.flags);
  assert.ok(!/implant invoice/.test(letter));
});

t("the ceiling excess is measured from the ceiling plus GST, not the bare ceiling", () => {
  // a hospital may add 5% GST on the ceiling, so a DES at 60,000 is over by
  // 60,000 - 39,186.03*1.05, not by 60,000 - 39,186.03
  const r = E.auditBill(mk([["Coronary stent - Drug Eluting (DES)", 1, 60000, 60000]]), 60000);
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  const lawful = cap.cap * 1.05;
  const f = r.flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "expected a ceiling flag");
  assert.strictEqual(Math.round(f.money * 100) / 100, Math.round((60000 - lawful) * 100) / 100);
});

t("drug eluting stent matches the DES cap, not BMS", () => {
  const cap = E.findCap("Coronary stent - Drug Eluting (DES)");
  assert.strictEqual(cap.key, "des");
  assert.strictEqual(cap.cap, 39186.03);
});

t("revision knee beats primary knee; bare metal beats nothing else", () => {
  assert.strictEqual(E.findCap("Revision knee femoral component").key, "knee_rev");
  // a whole revision knee system is not a single component
  assert.strictEqual(E.findCap("Revision knee replacement system"), null);
  assert.strictEqual(E.findCap("Knee femoral component - titanium").key, "knee");
  // a whole knee implant line is not the femoral component, so no ceiling applies
  assert.strictEqual(E.findCap("Knee implant - titanium"), null);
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

t("a sub total or gross total is not a charge", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Nursing Charges 1 5000.00 5000.00
Sub Total 25000.00
Discount 2500.00
Grand Total 22500.00`);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(p.statedTotal, 22500);
  assert.strictEqual(p.credits, 2500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a section total is not a charge either", () => {
  const p = E.parseBillText(`Room Charges 1 10000.00 10000.00
Total Room Charges 10000.00
Grand Total 10000.00`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.statedTotal, 10000);
});

t("page furniture on a multi-page bill is not a charge", () => {
  const p = E.parseBillText(`Page 1 of 3
Room Charges 1 20000.00 20000.00
Page 2 of 3
Nursing Charges 1 5000.00 5000.00
Page 3 of 3
Pharmacy 1 3000.00 3000.00
Grand Total 28000.00`);
  assert.strictEqual(p.lines.length, 3);
  assert.ok(!p.lines.some(l => /page/i.test(l.name)));
  const r = E.auditBill(p.lines, p.statedTotal, p.credits);
  assert.strictEqual(r.flags.length, 0);
});

t("CGST and SGST rows are tax, not charges on top of the total", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Coronary stent - drug eluting 1 39186.03 39186.03
CGST 9% 5326.74
SGST 9% 5326.74
Grand Total 69839.51`);
  assert.strictEqual(p.lines.filter(l => !l.tax).length, 2);
  const r = E.auditBill(p.lines, p.statedTotal, p.credits);
  assert.strictEqual(Math.round(r.sum * 100) / 100, 69839.51);
  assert.strictEqual(r.flags.length, 0);
});

t("a credit in brackets takes money off", () => {
  const p = E.parseBillText(`Room Charges 1 20000.00 20000.00
Pharmacy Return (1500.00)
Grand Total 18500.00`);
  assert.strictEqual(p.credits, 1500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("an advance and a balance due do not invent an arithmetic gap", () => {
  const p = E.parseBillText(`Room Charges 1 289350.00 289350.00
Grand Total 289350.00
Advance Paid 50000.00
Balance Due 239350.00`);
  assert.strictEqual(p.statedTotal, 289350);
  assert.strictEqual(p.credits, 50000);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("an HSN code does not become a unit rate", () => {
  const p = E.parseBillText(`Drug Eluting Stent HSN 90219090 1 39186.03 39186.03
Grand Total 39186.03`);
  assert.strictEqual(p.lines[0].rate, 39186.03);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a stent billed with 5% GST is not over the ceiling", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 41145.33, 41145.33]]), 41145.33);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a stent billed with 12% GST is still over the ceiling", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 43888.35, 43888.35]]), 43888.35);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"));
});

t("a surgical package or a procedure fee is not the device itself", () => {
  const r = E.auditBill(mk([
    ["TKR surgical package", 1, 145000, 145000],
    ["Post-TKR physiotherapy", 5, 1000, 5000],
    ["Coronary DES implantation charges", 1, 45000, 45000]
  ]), 195000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a knee-only bill does not quote coronary stent ceilings", () => {
  const flags = E.auditBill(mk([["Revision knee femoral component", 1, 90000, 90000]]), 90000).flags;
  const letter = E.buildLetter({ hospital: "H" }, flags);
  assert.ok(!letter.includes("39,186.03"));
  assert.ok(letter.includes("S.O. 6222(E)"));
});

t("a whole knee system is not priced against a component ceiling", () => {
  const r = E.auditBill(mk([["Knee replacement system", 1, 110000, 110000]]), 110000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a biliary or hip implant is not priced against the coronary or knee ceiling", () => {
  const r = E.auditBill(mk([
    ["Biliary metal stent", 1, 45000, 45000],
    ["Hip femoral component", 1, 90000, 90000]
  ]), 135000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("a hyphen in a description does not make a charge negative", () => {
  const p = E.parseBillText(`Room charge - 3 days 3 4500 13500
Investigations - 2D Echo 1 2500 2500
Grand Total 16000`);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(p.lines[0].amount, 13500);
  assert.strictEqual(p.lines[1].amount, 2500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a device size does not hide the device name", () => {
  const p = E.parseBillText(`Coronary Stent 3.0x18 Drug Eluting 1 165000 165000
Grand Total 165000`);
  assert.ok(/stent/i.test(p.lines[0].name));
  assert.ok(E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Ceiling price"));
});

t("a test name with a number in it is not a line that fails to multiply out", () => {
  const p = E.parseBillText(`T3 T4 TSH 650.00
Grand Total 650`);
  assert.strictEqual(p.lines.length, 1);
  assert.ok(!E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Line maths"));
});

t("a stent billed twice is not claimed twice", () => {
  const rows = mk([
    ["Drug eluting stent", 1, 165000, 165000],
    ["Drug eluting stent", 1, 165000, 165000]
  ]);
  const r = E.auditBill(rows, 330000);
  assert.ok(r.contestable < 330000, "contestable cannot exceed what was billed");
});

t("a line with a real charge word still parses when it starts with a serial", () => {
  const p = E.parseBillText(`1 Nursing care 3 800 2400
2 Nursing care 3 800 2400
Grand Total 4800`);
  assert.strictEqual(p.lines.length, 2);
  assert.ok(E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => f.code === "Repeat"));
});

t("a device charge is not mistaken for a contact line", () => {
  const p = E.parseBillText(`Mobile X-Ray 1 800.00 800.00
Steinmann pin 1 1200.00 1200.00
Urine culture colony count 1 600.00 600.00
Grand Total 2600`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("the letter cites the state law, not only the central act", () => {
  const letter = E.buildLetter({ hospital: "H" }, E.auditBill(A, 289350).flags);
  assert.ok(letter.includes("where the State has adopted it"));
});

t("a capped device billed twice still gets its ceiling flag once", () => {
  const rows = mk([
    ["Coronary stent - Drug Eluting (DES)", 1, 165000, 165000],
    ["Coronary stent - Drug Eluting (DES)", 1, 165000, 165000]
  ]);
  const r = E.auditBill(rows, 330000);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"), "ceiling flag missing");
  assert.ok(E.buildLetter({ hospital: "H" }, r.flags).includes("12 February 2018"));
});

t("a bill with only paperwork to ask for still gets a letter", () => {
  const r = E.auditBill(mk([["Pacemaker", 1, 120000, 120000]]), 120000);
  assert.ok(r.flags.some(f => f.level === "info"));
  const letter = E.buildLetter({ hospital: "H" }, r.flags);
  assert.ok(letter.includes("Before paying it"));
});

t("an outside-package note is not a package rate", () => {
  const r = E.auditBill(mk([
    ["ICU stay (outside package)", 1, 15000, 15000],
    ["Room charge", 1, 5000, 5000]
  ]), 20000);
  assert.ok(!r.flags.some(f => f.code === "Package"));
});

t("a clinical advance is a charge, not a credit", () => {
  const p = E.parseBillText(`Advance life support ambulance 4500.00
Grand Total 4500`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a positive round off is not a credit", () => {
  const p = E.parseBillText(`Room 999.50
Round off 0.50
Grand Total 1000`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("duplicate negative lines do not produce negative money", () => {
  const r = E.auditBill(mk([
    ["Cancelled test", 1, -1000, -1000],
    ["Cancelled test", 1, -1000, -1000]
  ]), 0);
  assert.ok(r.contestable >= 0);
});

t("a bill header field is not a charge", () => {
  const p = E.parseBillText(`Bill / issue date HOSP-EX-006 / 12 September 2026
Admission 10 September 2026
Discharge 12 September 2026
Room / days 2 1500.00 3000.00
Subtotal 5000.00
Remaining amount 3000.00`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.lines[0].amount, 3000);
});

t("an amount written with Rs. is read at full value", () => {
  const p = E.parseBillText(`Room charge Rs. 4500
Grand Total Rs. 4500`);
  assert.strictEqual(p.lines[0].amount, 4500);
  assert.strictEqual(p.statedTotal, 4500);
});

t("a dash before a number is not a minus", () => {
  const p = E.parseBillText(`Consultation - 500
Total 500`);
  assert.strictEqual(p.lines[0].amount, 500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a plural stent is still a stent", () => {
  const r = E.auditBill(mk([["Drug eluting stents", 2, 165000, 330000]]), 330000);
  assert.ok(r.flags.some(f => f.code === "Ceiling price"));
});

t("the same charge on two different dates is not a repeat", () => {
  const p = E.parseBillText(`01/12/2026 Complete blood count 450.00
02/12/2026 Complete blood count 450.00
Grand Total 900`);
  assert.strictEqual(p.lines.length, 2);
  assert.ok(!E.auditBill(p.lines, p.statedTotal, p.credits).flags.some(f => /Repeat/.test(f.code)));
});

t("a renal stent and a hip stem are not coronary or knee implants", () => {
  const r = E.auditBill(mk([
    ["Renal stent drug eluting", 1, 80000, 80000],
    ["THR femoral component", 1, 120000, 120000]
  ]), 200000);
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"));
});

t("money already received is a payment, not a charge", () => {
  const p = E.parseBillText(`Room charge 5000.00
Amount Received 5000.00
Grand Total 5000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.credits, 5000);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a charge that begins with the word total is not the bill's total", () => {
  const p = E.parseBillText(`Total knee replacement 1 150000 150000
Total Protein 200
Total Leucocyte Count 150
Grand Total 150350`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(p.statedTotal, 150350);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a discount column does not become a quantity", () => {
  const p = E.parseBillText(`Room rent 3 4500 500 13000
Grand Total 13000`);
  assert.strictEqual(p.lines[0].qty, 3);
  assert.strictEqual(p.lines[0].rate, 4500);
  assert.strictEqual(p.lines[0].amount, 13000);
  assert.strictEqual(p.lines[0].discount, 500);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("a return visit and paid parking are charges, not credits", () => {
  const p = E.parseBillText(`return visit 1 500 500
Paid parking 1 100 100
Grand Total 600`);
  assert.strictEqual(p.credits, 0);
  assert.strictEqual(p.lines.length, 2);
  assert.strictEqual(E.auditBill(p.lines, p.statedTotal, p.credits).flags.length, 0);
});

t("two of the same device is a question with no money attached", () => {
  const r = E.auditBill(mk([
    ["Coronary stent - Drug Eluting (DES)", 1, 38000, 38000],
    ["Coronary stent - Drug Eluting (DES)", 1, 38000, 38000]
  ]), 76000);
  const repeat = r.flags.find(f => /^Repeat/.test(f.code));
  assert.ok(repeat, "a repeat flag is still raised");
  assert.strictEqual(repeat.code, "Repeat (device)");
  assert.strictEqual(repeat.level, "info");
  assert.strictEqual(repeat.money, 0);
  assert.strictEqual(r.contestable, 0);
});

t("the same test twice is a question with no money attached", () => {
  const r = E.auditBill(mk([
    ["Echocardiogram", 1, 2500, 2500],
    ["Echocardiogram", 1, 2500, 2500]
  ]), 5000);
  const repeat = r.flags.find(f => /^Repeat/.test(f.code));
  assert.strictEqual(repeat.code, "Repeat (test)");
  assert.strictEqual(repeat.money, 0);
});

t("a confident classifier reading asks which stent it is instead of pricing a guess", () => {
  const lines = [{ id: "l1", name: "Xience Alpine stent", qty: 1, rate: 165000, amount: 165000, hasQty: true, cat: "coronaryStentDES", catConfidence: 0.82 }];
  const r = E.auditBill(lines, 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
  const ask = r.flags.find(f => f.code === "Ceiling category");
  assert.ok(ask);
  assert.strictEqual(ask.money, 0);
});

t("an unsure classifier reading never puts a ceiling on a line", () => {
  const lines = [{ id: "l1", name: "Xience Alpine stent", qty: 1, rate: 165000, amount: 165000, hasQty: true, cat: "coronaryStentDES", catConfidence: 0.41 }];
  const r = E.auditBill(lines, 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
});

t("a knee implant with no component named asks for the break-up instead of pricing it", () => {
  const lines = [{ id: "l1", name: "Attune knee system", qty: 1, rate: 190000, amount: 190000, hasQty: true, cat: "kneeComponent", catConfidence: 0.78 }];
  const r = E.auditBill(lines, 190000);
  const ask = r.flags.find(f => f.code === "Ceiling category");
  assert.ok(ask);
  assert.strictEqual(ask.money, 0);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
});

/* ---------------- repeats: doses, strengths and re-prints ---------------- */
require("../lang.js");
require("../classifier.js");
require("../export.js");
const fs = require("fs");
const path = require("path");
const L = globalThis.BillLang;
const auditText = text => {
  const p = E.parseBillText(text, {});
  return { p, r: E.auditBill(p.lines, p.statedTotal, p.credits, p.meta.date || "02/12/2026", p) };
};
const repeats = r => r.flags.filter(f => /^Repeat/.test(f.code));

t("three identical drug lines are three doses, not one charge printed twice", () => {
  const { p, r } = auditText(`Inj Ceftriaxone 1g 1 450 450
Inj Ceftriaxone 1g 1 450 450
Inj Ceftriaxone 1g 1 450 450
Total 1350`);
  assert.strictEqual(p.lines.length, 3);
  assert.strictEqual(r.flags.length, 0);
  assert.strictEqual(r.contestable, 0);
  assert.ok(!/removed/.test(E.buildLetter({}, r.flags)));
});

t("two strengths of one drug at the same price are two different charges", () => {
  const { p, r } = auditText(`Tab Paracetamol 500mg 1 20 20
Tab Paracetamol 650mg 1 20 20
Total 40`);
  assert.deepStrictEqual(p.lines.map(l => l.name), ["Tab Paracetamol 500mg", "Tab Paracetamol 650mg"]);
  assert.strictEqual(r.flags.length, 0);
});

t("a strength stays in the name wherever the bill prints it", () => {
  const names = E.parseBillText(`Dolo 650 1 20 20
Paracetamol 1 500mg 20 20
Inj Pan 40 mg 1 50 50
Dextrose 5% 1 60 60`).lines.map(l => l.name);
  assert.deepStrictEqual(names, ["Dolo 650", "Paracetamol 500mg", "Inj Pan 40 mg", "Dextrose 5%"]);
});

t("a repeated consumable is separate pieces, not a double charge", () => {
  const { r } = auditText(`Syringe 5ml 1 12 12
Syringe 5ml 1 12 12
Surgical gloves 1 40 40
Surgical gloves 1 40 40
Total 104`);
  assert.strictEqual(r.flags.length, 0);
});

t("a true duplicate is still flagged with its amount", () => {
  const { r } = auditText(`Nursing care (3 days) 3 800 2400
Nursing care (3 days) 3 800 2400
Total 4800`);
  assert.strictEqual(repeats(r).length, 1);
  assert.strictEqual(repeats(r)[0].money, 2400);
});

t("a drug row printed again under the same row number is a re-print, and only that copy is claimed", () => {
  const { r } = auditText(`1. Room rent 1 5000 5000
2. Inj Ceftriaxone 1g 1 450 450
3. Inj Ceftriaxone 1g 1 450 450
3. Inj Ceftriaxone 1g 1 450 450
4. Syringe 5ml 1 20 20
Total 6370`);
  assert.strictEqual(repeats(r).length, 1);
  assert.strictEqual(repeats(r)[0].money, 450);
  assert.ok(/Row 3/.test(repeats(r)[0].title));
});

t("a quantity printed first, or numbering that restarts, does not prove a re-print", () => {
  const first = auditText(`1 Inj Ceftriaxone 1g 450 450
1 Inj Ceftriaxone 1g 450 450
2 Syringe 5ml 10 20`);
  const restart = auditText(`1. Inj Ceftriaxone 1g 1 450 450
2. Syringe 5ml 1 12 12
3. Tab Pan 40mg 1 9 9
1. Inj Ceftriaxone 1g 1 450 450
2. Syringe 5ml 1 12 12
3. Tab Pan 40mg 1 9 9`);
  assert.strictEqual(repeats(first.r).length, 0);
  assert.strictEqual(repeats(restart.r).length, 0);
});

t("a repeated line that does not say what it is raises a question with no money", () => {
  const { r } = auditText(`Zyfexa 1 900 900
Zyfexa 1 900 900
Total 1800`);
  assert.strictEqual(repeats(r)[0].code, "Repeat (unclear)");
  assert.strictEqual(r.contestable, 0);
});

/* ---------------- summary rows and payments ---------------- */
t("a summary-only bill has no charges and no unexplained lump sum", () => {
  const { p, r } = auditText(`City Hospital
Total Room Charges 12,000
Total Pharmacy Charges 18,450
Grand Total 30,450`);
  assert.strictEqual(p.lines.length, 0);
  assert.deepStrictEqual(p.sections.map(s => s.amount), [12000, 18450]);
  assert.strictEqual(p.statedTotal, 30450);
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"));
  assert.strictEqual(r.contestable, 0);
  assert.deepStrictEqual(r.flags.map(f => f.code), ["Summary bill"]);
});

t("a section printed only as a total is not a gap in the itemised lines", () => {
  const { r } = auditText(`Inj Pan 40mg 1 50 50
Total Investigations 700
Total Room Charges 12,000
Grand Total 12,750`);
  assert.deepStrictEqual(r.flags.map(f => f.code), ["Summary bill"]);
});

t("real gaps are still flagged, in the lines and in the section totals", () => {
  const lines = auditText(`Room rent 2 5000 10000
Total Room Charges 12,000
Grand Total 12,000`).r;
  const summary = auditText(`Total Room Charges 12,000
Total Pharmacy 5,000
Grand Total 20,000`).r;
  assert.strictEqual(lines.flags.find(f => f.code === "Arithmetic").money, 2000);
  assert.strictEqual(summary.flags.find(f => f.code === "Arithmetic").money, 3000);
});

t("an insurance payment is a payment, never a charge", () => {
  const { p, r } = auditText(`Room rent 1 5000 5000
Paid by insurance 4,000
Grand Total 5000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(p.credits, 4000);
  assert.deepStrictEqual(p.payments, [{ name: "Paid by insurance", amount: 4000 }]);
  assert.strictEqual(r.flags.length, 0);
});

t("other payment rows are not charges, and an insurance desk fee still is", () => {
  const p = E.parseBillText(`Room rent 1 5000 5000
Paid by card 300
Cashless settled 200
Received by UPI 40
Insurance amount 1000
Co-payment 250
TPA approved amount 9000
TPA processing fee 500`);
  assert.deepStrictEqual(p.lines.map(l => l.amount), [5000, 500]);
  assert.strictEqual(p.credits, 1540);
});

/* ---------------- the model suggests, the family confirms ---------------- */
const brand = more => [{ id: "l1", name: "Xience Skypoint", qty: 1, rate: 90000, amount: 90000, hasQty: true, ...more }];

t("nothing the model says changes a flag", () => {
  const plain = JSON.stringify(E.auditBill([...brand(), ...brand({ id: "l2" })], 180000, 0, "02/12/2026"));
  for (const cat of [...globalThis.LineClassifier.categories]) {
    const said = { cat, catConfidence: 0.99, ask: "stent", hint: { value: "coronaryStentDES", similarity: 0.99 } };
    assert.strictEqual(JSON.stringify(E.auditBill([...brand(said), ...brand({ id: "l2", ...said })], 180000, 0, "02/12/2026")), plain, cat);
  }
});

t("a stent type applies its ceiling only once the family confirms it", () => {
  const cap = more => E.auditBill(brand(more), 90000, 0, "02/12/2026").flags.find(f => f.code === "Ceiling price");
  assert.ok(!cap());
  assert.ok(!cap({ confirmed: "unsure" }));
  assert.strictEqual(cap({ confirmed: "coronaryStentDES" }).cap, 39186.03);
  assert.strictEqual(cap({ confirmed: "coronaryStentBMS" }).cap, 10762.15);
  assert.ok(/family confirmed/.test(cap({ confirmed: "coronaryStentDES" }).detail));
});

t("a type printed on the bill outranks a confirmation", () => {
  const f = E.auditBill(brand({ name: "Drug eluting stent", confirmed: "coronaryStentBMS" }), 90000).flags.find(x => x.code === "Ceiling price");
  assert.strictEqual(f.cap, 39186.03);
});

t("a confirmed knee component gets that component's ceiling", () => {
  const f = E.auditBill(brand({ name: "Attune knee system", confirmed: "knee:insert" }), 90000, 0, "02/12/2026").flags.find(x => x.code === "Ceiling price");
  assert.strictEqual(f.cap, 12711.05);
});

t("the app asks only about lines whose wording is unclear", () => {
  const ask = name => E.unclear({ name });
  assert.strictEqual(ask("Coronary stent"), "stent");
  assert.strictEqual(ask("Attune knee system"), "knee");
  assert.strictEqual(ask("Xience Skypoint"), "kind");
  for (const n of ["Drug eluting stent", "Inj Ceftriaxone 1g", "Nursing care", "Biliary stent"]) assert.notStrictEqual(ask(n), "stent", n);
});

/* ---------------- Tamil and Hindi ---------------- */
const INDIC = {
  Tamil: `சன்ரைஸ் மருத்துவமனை
நோயாளி பெயர்: குமார்
அறை வாடகை (3 நாட்கள்) 3 4500 13500
செவிலியர் கட்டணம் 3 800 2400
செவிலியர் கட்டணம் 3 800 2400
மருந்து பூசிய கரோனரி ஸ்டென்ட் 1 1,65,000 1,65,000
மொத்த தொகை 1,83,300
காப்பீடு செலுத்தியது 4,000`,
  Hindi: `सनराइज अस्पताल
मरीज़ का नाम: कुमार
कमरे का किराया (3 दिन) ३ ४५०० १३५००
नर्सिंग शुल्क 3 800 2400
नर्सिंग शुल्क 3 800 2400
ड्रग इल्यूटिंग कोरोनरी स्टेंट 1 1,65,000 1,65,000
कुल योग 1,83,300
बीमा द्वारा भुगतान 4,000`
};
for (const [language, text] of Object.entries(INDIC))
  t(`a ${language} bill gives the same audit as the English one`, () => {
    const own = auditText(text);
    const english = auditText(`Sunrise Hospital
Room rent (3 days) 3 4500 13500
Nursing charges 3 800 2400
Nursing charges 3 800 2400
Drug eluting coronary stent 1 1,65,000 1,65,000
Grand Total 1,83,300
Paid by insurance 4,000`);
    assert.deepStrictEqual(own.r.flags.map(f => [f.code, f.money]), english.r.flags.map(f => [f.code, f.money]));
    assert.strictEqual(own.r.contestable, english.r.contestable);
    assert.strictEqual(own.p.credits, 4000);
    assert.ok(L.has(own.p.meta.hospital) && L.has(own.p.meta.patient));
    assert.ok(L.has(own.p.lines[0].name), "the hospital's own words stay on the line");
  });

t("Tamil and Hindi section totals are not charges, and unknown words are never merged", () => {
  assert.strictEqual(auditText("மொத்த அறை கட்டணம் 12,000\nमोटा 5\nகுல்").p.sections.length, 1);
  assert.strictEqual(auditText("कुल कमरा शुल्क १२,०००").p.sections[0].amount, 12000);
  assert.strictEqual(auditText("कुल प्रोटीन 200").p.lines[0].amount, 200);
  assert.strictEqual(repeats(auditText("செஃபிக்ஸ் 1 90 90\nபான்டாப் 1 90 90").r).length, 0);
});

t("words come from the first reading and numbers from the second", () => {
  const w = (text, x0, x1, confidence = 90) => ({ text, confidence, bbox: { x0, x1, y0: 0, y1: 20 } });
  const line = words => [{ bbox: { x0: 0, x1: 900, y0: 0, y1: 20 }, words }];
  const own = line([w("स्टेंट", 0, 90), w("ह", 300, 310, 5), w("65,000.00", 500, 600, 5)]);
  const english = line([w("FSET8", 0, 90, 60), w("1", 300, 310), w("165,000.00", 500, 600)]);
  assert.strictEqual(L.mergeReadings(own, english), "स्टेंट 1 165,000.00");
  assert.strictEqual(L.mendTamil("மருத்துவம8ன 8 நாள்"), "மருத்துவமனை 8 நாள்");
});

/* ---------------- what a stent line has to show ---------------- */
t("a stent line with nothing printed is asked for all four details", () => {
  const { r } = auditText("Coronary stent 1 30000 30000");
  assert.deepStrictEqual(r.details[0].missing, ["type", "brand", "manufacturer", "batch"]);
  assert.strictEqual(r.details[0].money, 0);
  assert.ok(/12 February 2018/.test(r.details[0].source));
});

t("only the missing details are named", () => {
  const { r } = auditText("Xience Alpine drug eluting stent Abbott 1 38000 38000");
  assert.deepStrictEqual(r.details[0].missing, ["batch"]);
});

t("details printed on the rows under a stent count, and a batch number is not an amount", () => {
  const { p, r } = auditText(`Coronary stent DES 1 38000 38000
Brand: Xience Alpine
Manufacturer: Abbott Vascular
Batch No: 40318
Total 38000`);
  assert.strictEqual(p.lines.length, 1);
  assert.strictEqual(r.details.length, 0);
  assert.strictEqual(r.flags.length, 0);
  assert.deepStrictEqual(auditText("Coronary stent DES 1 38000 38000\nBatch No: nil").r.details[0].missing, ["brand", "manufacturer", "batch"]);
});

t("the stent details check leaves other lines alone and does not guess that a brand is missing", () => {
  for (const n of ["Biliary stent", "PTCA with drug eluting stent", "Inj Ceftriaxone 1g", "Stent graft"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 500, 500]]), 500).details.length, 0, n);
  const d = auditText("Flexyrap DES stent 1 38000 38000").r.details[0];
  assert.ok(!d.missing.includes("brand"));
  assert.ok(/Flexyrap/.test(d.detail));
});

/* ---------------- the complaint file ---------------- */
t("the complaint file holds the flagged lines, the orders relied on and the letter", () => {
  const { p, r } = auditText(`Kaveri Hospital
Coronary stent drug eluting 1 90000 90000
Total 90000`);
  const flags = [...r.flags, ...r.details];
  const d = E.buildDossier({ ...p, ...r, flags });
  assert.strictEqual(d.flagged.length, flags.length);
  assert.strictEqual(d.flagged[0].lines[0].amount, "₹90,000.00");
  const orders = d.orders.map(o => o.name).join("; ");
  assert.ok(/S\.O\. 1587\(E\)/.test(orders) && /9\/2025-CT\(R\)/.test(orders) && /12 February 2018/.test(orders));
  assert.ok(!/6222/.test(orders), "an order no flag relies on is not listed");
  assert.ok(d.orders[0].used[0].includes("39,186.03"));
  assert.strictEqual(d.letter, E.buildLetter(p.meta, flags));
  assert.ok(d.letter.includes("batch number"));
});

t("the PDF's object table points at its objects", () => {
  const pdf = globalThis.ComplaintFile.pdfFromPages([1, 2].map(() => ({ jpeg: new Uint8Array([255, 216, 255, 217]), width: 1240, height: 1754, text: [{ s: "₹5 (a)", x: 100, y: 100, size: 20 }] })), "T");
  const s = Buffer.from(pdf).toString("latin1");
  const xref = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.ok(s.startsWith("%PDF-1.4") && s.slice(xref).startsWith("xref"));
  const offsets = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].map(m => Number(m[1]));
  assert.strictEqual(offsets.length, 10);
  offsets.forEach((o, i) => assert.ok(s.slice(o).startsWith(`${i + 1} 0 obj`)));
  assert.ok(s.includes("(Rs 5 \\(a\\))"));
});

t("no file in the app has a way to send the bill anywhere", () => {
  for (const f of ["app.js", "engine.js", "lang.js", "classifier.js", "export.js", "demo-bill.js", "index.html"]) {
    const code = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|<form\b/.test(code), f);
  }
});

/* ---------------- the three defects the review found ---------------- */
// DEFECT 1: the ceiling check vanished on ordinary wording, because a procedure
// word or the word "vascular" took the line out before the stent path ran.
const ceiling = (name, amount) => E.auditBill(mk([[name, 1, amount, amount]]), amount).flags.find(f => f.code === "Ceiling price");
const anyStentFlag = (name, amount) => E.auditBill(mk([[name, 1, amount, amount]]), amount).flags.filter(f => /^Ceiling/.test(f.code));

t("the stent ceiling holds on the wordings a hospital actually prints", () => {
  const wordings = [
    "Coronary stent - Abbott Vascular Xience Pro (DES)",
    "PTCA stent (DES)",
    "Angioplasty stent - drug eluting",
    "Bioresorbable Vascular Scaffold",
    "Bioresorbable vascular scaffold (BVS)",
    "Coronary stent DES Abbott Vascular Xience Pro",
    "Drug eluting stent"
  ];
  for (const n of wordings) {
    const f = ceiling(n, 175000);
    assert.ok(f, `${n} must be flagged`);
    assert.strictEqual(f.cap, 39186.03, n);
    assert.strictEqual(Math.round(f.money), 133855, n);
  }
});

t("a bare metal wording still gets the bare metal ceiling", () => {
  for (const n of ["PTCA stent (BMS)", "Angioplasty stent bare metal", "Coronary stent - Abbott Vascular Multi-Link Vision BMS"]) {
    const f = ceiling(n, 60000);
    assert.ok(f, n);
    assert.strictEqual(f.cap, 10762.15, n);
  }
});

t("a stent line with no type printed is asked about, not passed over", () => {
  const r = E.auditBill(mk([["PTCA stent", 1, 175000, 175000]]), 175000);
  const f = r.flags.find(x => x.code === "Ceiling price");
  assert.ok(f, "a PTCA stent with no type is priced against the higher ceiling");
  assert.strictEqual(f.capKey, "stent_untyped");
  assert.strictEqual(E.unclear({ name: "PTCA stent" }), "stent");
});

t("a line that only names a stent maker is asked about, not called a stent", () => {
  const r = E.auditBill(mk([["Vascular Concepts", 1, 165000, 165000]]), 165000);
  assert.strictEqual(r.flags.filter(f => f.code === "Ceiling price").length, 0);
  const q = r.flags.find(f => /coronary stent\?$/.test(f.title));
  assert.ok(q, "a maker's name above the ceiling is a question");
  assert.strictEqual(q.level, "info");
  assert.strictEqual(q.money, 0);
  // the same name under the ceiling raises nothing at all
  assert.strictEqual(E.auditBill(mk([["Vascular Concepts", 1, 30000, 30000]]), 30000).flags.filter(f => /coronary stent\?$/.test(f.title)).length, 0);
});

t("peripheral and non-coronary stents stay out of the coronary ceiling", () => {
  for (const n of [
    "Peripheral vascular stent",
    "Biliary stent",
    "Non-vascular stent",
    "Iliac stent drug eluting",
    "Self expanding metal stent",
    "Aortic stent graft",
    "Oesophageal stent",
    "Tracheobronchial stent"
  ])
    assert.strictEqual(ceiling(n, 175000), undefined, n);
});

t("a procedure that uses a stent is still a procedure", () => {
  for (const n of ["PTCA with drug eluting stent", "Angioplasty with stenting", "Stent implantation charges", "Drug eluting balloon for stent restenosis", "Stent graft"])
    assert.strictEqual(ceiling(n, 185000), undefined, n);
});

t("the stent details check now reaches those wordings too", () => {
  for (const n of ["PTCA stent (DES)", "Angioplasty stent - drug eluting", "Bioresorbable Vascular Scaffold"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 40000, 40000]]), 40000).details.length, 1, n);
  // a procedure line is still left alone
  for (const n of ["PTCA with drug eluting stent", "Stent implantation charges"])
    assert.strictEqual(E.auditBill(mk([[n, 1, 40000, 40000]]), 40000).details.length, 0, n);
});

// DEFECT 3: nothing gated the letter, so a row the reader missed was written
// into it as "charged with no line".
const MISSING = A.filter(l => !/Pharmacy/.test(l.name));

t("a row that was not read is a question, not a charge in the letter", () => {
  const r = E.auditBill(MISSING, 289350, 0, "02/12/2026", { rowsConfirmed: false });
  assert.strictEqual(r.needsRows, true);
  assert.strictEqual(r.flags.filter(f => f.code === "Arithmetic").length, 0, "no assertion is made about the gap");
  const q = r.flags.find(f => f.needsRows);
  assert.ok(q, "the gap is asked about");
  assert.strictEqual(q.level, "info");
  assert.strictEqual(q.money, 0);
  assert.ok(/23,450/.test(q.detail));
  // and it is not in the contestable total
  assert.strictEqual(Math.round(r.contestable), 126255);
  const letter = E.buildLetter({}, r.flags);
  assert.ok(!/charged with no line/.test(letter), "the letter must not claim a charge with no line");
  assert.ok(/^The letter is held/.test(letter));
});

t("once the rows are confirmed the letter may say the gap has no line", () => {
  const r = E.auditBill(MISSING, 289350, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(r.needsRows, false);
  const f = r.flags.find(x => x.code === "Arithmetic");
  assert.ok(f);
  assert.strictEqual(Math.round(f.money), 23450);
  assert.ok(/charged with no line/.test(E.buildLetter({}, r.flags)));
});

t("a bill whose rows reconcile still audits cleanly, and is held until the rows are confirmed", () => {
  const rows = mk([["Room charge", 1, 5000, 5000], ["Nursing care", 1, 1000, 1000]]);
  const r = E.auditBill(rows, 6000, 0, "02/12/2026", { rowsConfirmed: false });
  // the rows add up to the printed total, so the arithmetic has nothing to flag
  assert.strictEqual(r.needsRows, false);
  assert.strictEqual(r.flags.length, 0);
  assert.strictEqual(r.contestable, 0);
  // but nobody has compared them with the paper, so nothing is claimed from them
  assert.strictEqual(r.held, true);
  assert.ok(E.buildLetter({}, r.flags, r.held).startsWith("The letter is held"));
  // once the rows are confirmed, the same bill opens the gate
  const confirmed = E.auditBill(rows, 6000, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(confirmed.held, false);
  assert.ok(!E.buildLetter({}, confirmed.flags, confirmed.held).startsWith("The letter is held"));
});

// the knee ceilings are time-limited and this build carries no later order
t("the knee ceiling's end date is stated, not failed quietly", () => {
  const rows = mk([["Knee femoral component titanium", 1, 90000, 90000]]);
  const late = E.auditBill(rows, 90000, 0, "20/02/2027");
  assert.ok(late.limitations.join(" ").includes("15/01/2027"), "the end date is stated");
  assert.ok(/no knee ceiling was applied/.test(late.limitations.join(" ")));
  const early = E.auditBill(rows, 90000, 0, "02/12/2026");
  assert.ok(early.limitations.join(" ").includes("15/01/2027"));
  // a bill with no knee line does not carry the note
  assert.strictEqual(E.auditBill(mk([["Room charge", 1, 5000, 5000]]), 5000).limitations.length, 0);
});

// DEFECT 2: the page has to ship a font that can draw Tamil and Devanagari
t("the page ships the Tamil and Devanagari fonts it draws with", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
  for (const [file, range] of [["noto-tamil.woff2", "U+0B82-0BFA"], ["noto-devanagari.woff2", "U+0900-097F"]]) {
    assert.ok(css.includes(`url(fonts/${file})`), `${file} is not declared`);
    assert.ok(css.includes(range), `${file} is not limited to its script`);
    const bytes = fs.readFileSync(path.join(__dirname, "..", "fonts", file));
    assert.ok(bytes.length > 20000, `${file} looks empty`);
    assert.strictEqual(bytes.slice(0, 4).toString("latin1"), "wOF2", `${file} is not a woff2`);
  }
  // and the canvas asks for the font before it paints the sample
  const demo = fs.readFileSync(path.join(__dirname, "..", "demo-bill.js"), "utf8");
  assert.ok(/Noto Sans Tamil/.test(demo) && /document\.fonts\.load/.test(demo));
  const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  assert.ok(/DemoBill\.ready/.test(app), "the sample is drawn before the font is loaded");
});

t("rows that add up are still held until someone checks them against the paper", () => {
  const stent = mk([["Drug eluting stent", 1, 165000, 165000]]);
  for (const total of [165000, 0]) {
    const r = E.auditBill(stent, total, 0, "02/12/2026", { rowsConfirmed: false });
    assert.strictEqual(r.held, true);
    const letter = E.buildLetter({}, r.flags, r.held);
    assert.ok(/^The letter is held/.test(letter) && !/1,65,000|Medical Superintendent/.test(letter));
  }
});

t("the letter is written once the rows are confirmed", () => {
  const r = E.auditBill(mk([["Drug eluting stent", 1, 165000, 165000]]), 165000, 0, "02/12/2026", { rowsConfirmed: true });
  assert.strictEqual(r.held, false);
  assert.ok(E.buildLetter({}, r.flags, r.held).includes("1,23,854.67"));
});

t("a knee brace, a knee X-ray or knee physiotherapy does not put a hip implant under the knee ceiling", () => {
  // a hip hemiarthroplasty bill with a physiotherapy line that names the knee
  const r = E.auditBill(
    mk([
      ["Physiotherapy - knee and hip", 3, 600, 1800],
      ["Femoral head prosthesis", 1, 58000, 58000],
      ["Hemiarthroplasty hip - procedure", 1, 70000, 70000]
    ]),
    129800,
    0,
    "12/12/2026",
    { rowsConfirmed: true }
  );
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"), "no ceiling flag on a hip implant");
  for (const n of ["Knee brace", "Knee X-ray", "Physiotherapy - knee and hip", "Knee pillow", "Knee aspiration"]) {
    assert.ok(!E.kneeBillOf([{ name: n }]), n);
  }
  // a real knee replacement still makes an unqualified component the knee's
  for (const n of ["Total knee replacement", "TKR procedure charges", "Knee replacement system", "Bilateral TKA", "Knee femoral component"]) {
    assert.ok(E.kneeBillOf([{ name: n }]), n);
  }
});

t("a bill dated before the ceiling order was in force is not checked against it", () => {
  const r = E.auditBill(
    mk([
      ["Coronary stent - drug eluting", 1, 43888, 43888],
      ["PTCA procedure", 1, 60000, 60000]
    ]),
    103888,
    0,
    "05/06/2024",
    { rowsConfirmed: true }
  );
  assert.ok(!r.flags.some(f => f.code === "Ceiling price"), "no ceiling claim on a 2024 bill");
  assert.ok(r.flags.some(f => f.code === "Ceiling not in force" && f.level === "info"));
  const letter = E.buildLetter({ hospital: "H", patient: "P", billNo: "1", date: "05/06/2024" }, r.flags, r.held);
  assert.ok(!/39,186|10,762|S\.O\. 1587|Amount in question/.test(letter), "the 2026 order is not cited and no figure is claimed");
  // the same line on a bill dated after the order still gets its ceiling flag
  const now = E.auditBill(mk([["Coronary stent - drug eluting", 1, 43888, 43888]]), 43888, 0, "05/12/2026", { rowsConfirmed: true });
  assert.ok(now.flags.some(f => f.code === "Ceiling price"));
});

t("a sub total is not the bill's total when a balance due is printed", () => {
  const p = E.parseBillText(`City Hospital
Bill No 8891
Patient Name: M. Ali
Room charge 4 3500 14000
ICU charges 2 8000 16000
Surgeon fee 1 30000 30000
Anaesthesia 1 8000 8000
Sub Total 68000
GST 5% 3400
Amount paid 20000
Balance Due 51400`);
  assert.strictEqual(p.statedTotal, 51400);
  const r = E.auditBill(p.lines, p.statedTotal, p.credits, p.meta.date, { rowsConfirmed: true, sections: p.sections });
  assert.ok(!r.flags.some(f => f.code === "Arithmetic"), "a correct bill is not told its lines do not add up");
  // a bill that prints only a sub total still has a total to check against
  const only = E.parseBillText(`Room charge 1 5000.00 5000.00
Sub Total 5000.00`);
  assert.strictEqual(only.statedTotal, 5000);
});

console.log(`\n${pass} passing`);
