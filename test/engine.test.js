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
  assert.strictEqual(Math.round(r.contestable * 100) / 100, 131254.67);
  assert.strictEqual(Math.round(r.sum), 284350);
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

t("a confident classifier reading puts a brand-name stent against the DES ceiling", () => {
  const lines = [{ id: "l1", name: "Xience Alpine stent", qty: 1, rate: 165000, amount: 165000, hasQty: true, cat: "coronaryStentDES", catConfidence: 0.82 }];
  const r = E.auditBill(lines, 165000);
  const ceiling = r.flags.find(f => f.code === "Ceiling price");
  assert.ok(ceiling, "the ceiling flag is raised from the classifier reading");
  assert.strictEqual(Math.round(ceiling.money * 100) / 100, 123854.67);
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

console.log(`\n${pass} passing`);
