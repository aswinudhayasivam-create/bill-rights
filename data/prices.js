(function(G){
// Price caps fixed by the National Pharmaceutical Pricing Authority (NPPA) under
// DPCO 2013 / para 19 notifications. Figures are ceiling prices, exclusive of GST.
// Stents: NPPA order S.O. 1587(E) of 25 March 2026, which revised the coronary
// stent ceiling prices with effect from 1 April 2026.
// Knee: ceilings first notified by S.O. 2668(E) of 16 August 2017, later revised, kept in force
// to 15 January 2027 by S.O. 6222(E) of 13 November 2026.
// Trade margin: NPPA's trade margin rationalisation order of 2018. This file
// carries no margin figure, because the order does not name every device.
G.PRICE_CAPS = {
  updated: "2026-12",
  // GST on notified medical devices is 5% (CBIC notification 9/2025-CT(R),
  // effective 22 September 2025). Ceilings are exclusive of GST. A bill dated
  // before that rate came in is not compared against it: the rate that applied
  // then was different, so no ceiling figure is claimed for it.
  gstPct: 5,
  gstFrom: "2025-09-22",
  devices: [
    {
      key: "bms",
      label: "Bare metal coronary stent (BMS)",
      cap: 10762.15,
      effective: "from 1 April 2026",
      validFrom: "2026-04-01",
      match: [
        ["stent", "bare"],
        ["bms"],
        ["stent", "metal"]
      ],
      source: "NPPA order S.O. 1587(E) of 25 March 2026, ceiling revised from 1 April 2026"
    },
    {
      key: "des",
      label: "Drug eluting / bioresorbable coronary stent (DES)",
      cap: 39186.03,
      effective: "from 1 April 2026",
      validFrom: "2026-04-01",
      match: [
        ["stent", "eluting"],
        ["stent", "drug"],
        ["des"],
        ["stent", "bioresorbable"],
        ["stent", "coated"]
      ],
      source: "NPPA order S.O. 1587(E) of 25 March 2026, ceiling revised from 1 April 2026"
    }
  ],
  // Knee ceilings are fixed component by component. The fifteen rows below are
  // NPPA's table for 16 September 2024, which the later orders keep in force.
  // "other" covers cobalt-chromium and every material the table does not name.
  knee: {
    validUntil: "2027-01-15",
    effective: "ceiling kept in force to 15 January 2027",
    source: "NPPA order S.O. 6222(E) of 13 November 2026, keeping the earlier knee ceilings in force",
    primary: {
      femoral: { titanium: 51562.94, zirconium: 51562.94, hiflex: 34419.66, other: 32063.79 },
      tibial: { titanium: 32316.68, zirconium: 32316.68, other: 22613.69 },
      insert: { any: 12711.05 },
      patella: { any: 5443.79 },
      trayWithInsert: { metal: 35332.73, polyethylene: 17249.76 }
    },
    revision: {
      femoral: { any: 83546.87 },
      tibial: { any: 41553.82 },
      insert: { any: 21122.97 },
      patella: { any: 5443.79 }
    }
  },
  // Devices with no fixed ceiling: the flag asks for the invoice and the MRP
  // sticker rather than asserting a margin figure.
  marginCapped: {
    hospitalPct: 4,
    distributorPct: 12,
    match: [
      ["implant"], ["lens"], ["iol"], ["pacemaker"], ["valve"], ["graft"],
      ["mesh"], ["catheter"], ["balloon"], ["orthopaedic"], ["orthopedic"],
      ["prosthesis"], ["femoral", "component"], ["tibial", "component"], ["plate"], ["screw"], ["stent"]
    ],
    source: "NPPA trade margin rationalisation order"
  }
};
})(typeof window!=="undefined"?window:globalThis);
