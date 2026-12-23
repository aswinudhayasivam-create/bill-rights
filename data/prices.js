(function(G){
// Price caps fixed by the National Pharmaceutical Pricing Authority (NPPA) under
// DPCO 2013 / para 19 notifications. Figures are ceiling prices, exclusive of GST.
// Stents: NPPA order S.O. 1587(E) of 25 March 2026, which revised the coronary
// stent ceiling prices with effect from 1 April 2026.
// Knee: the ceilings notified by S.O. 2668(E) of 16 August 2017, kept in force
// to 15 January 2027 by S.O. 6222(E) of 13 November 2026.
// Trade margin: NPPA's trade margin rationalisation order of 2018. This file
// carries no margin figure, because the order does not name every device.
G.PRICE_CAPS = {
  updated: "2026-12",
  // GST on notified medical devices is 5% (CBIC notification 9/2025-CT(R),
  // effective 22 September 2025). Ceilings are exclusive of GST.
  gstPct: 5,
  devices: [
    {
      key: "bms",
      label: "Bare metal coronary stent (BMS)",
      cap: 10762.15,
      effective: "from 1 April 2026",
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
      match: [
        ["stent", "eluting"],
        ["stent", "drug"],
        ["des"],
        ["stent", "bioresorbable"],
        ["stent", "coated"]
      ],
      source: "NPPA order S.O. 1587(E) of 25 March 2026, ceiling revised from 1 April 2026"
    },
    {
      key: "knee",
      label: "Knee implant, femoral component (titanium alloy)",
      cap: 51563,
      effective: "ceiling kept in force to 15 January 2027",
      validUntil: "2027-01-15",
      match: [
        ["femoral", "component"],
        ["femoral", "knee"],
        ["knee", "femoral"]
      ],
      source: "NPPA order S.O. 6222(E) of 13 November 2026, keeping the 2017 ceilings in force"
    },
    {
      key: "knee_rev",
      label: "Revision knee, femoral component",
      cap: 83547,
      priority: 2,
      effective: "ceiling kept in force to 15 January 2027",
      validUntil: "2027-01-15",
      match: [
        ["revision", "femoral"],
        ["femoral", "revision"]
      ],
      source: "NPPA order S.O. 6222(E) of 13 November 2026, keeping the 2017 ceilings in force"
    }
  ],
  // Devices with no fixed ceiling: the flag asks for the invoice and the MRP
  // sticker rather than asserting a margin figure.
  marginCapped: {
    hospitalPct: 4,
    distributorPct: 12,
    match: [
      ["implant"], ["lens"], ["iol"], ["pacemaker"], ["valve"], ["graft"],
      ["mesh"], ["catheter"], ["balloon"], ["orthopaedic"], ["orthopedic"],
      ["prosthesis"], ["plate"], ["screw"], ["stent"]
    ],
    source: "NPPA trade margin rationalisation order"
  }
};
})(typeof window!=="undefined"?window:globalThis);
