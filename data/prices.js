(function(G){
// Price caps fixed by the National Pharmaceutical Pricing Authority (NPPA) under
// DPCO 2013 / para 19 notifications. Figures are ceiling prices, exclusive of GST.
// Sources: PIB release 13 Feb 2026 (stent ceilings), NPPA knee-implant ceiling
// notification (S.O. 5190(E), 14 Nov 2025), NPPA trade-margin rationalisation order.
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
      source: "NPPA ceiling price notification, revised from 1 April 2026"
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
      source: "NPPA ceiling price notification, revised from 1 April 2026"
    },
    {
      key: "knee",
      label: "Knee implant, femoral component (titanium alloy)",
      cap: 51563,
      effective: "ceiling kept in force to 15 November 2026",
      match: [
        ["femoral", "component"],
        ["femoral", "knee"],
        ["knee", "femoral"]
      ],
      source: "NPPA knee implant ceiling price notification, Nov 2025"
    },
    {
      key: "knee_rev",
      label: "Revision knee replacement system",
      cap: 83547,
      priority: 2,
      effective: "current ceiling",
      match: [
        ["revision", "knee"]
      ],
      source: "NPPA knee implant ceiling price notification, Nov 2025"
    }
  ],
  // Devices under the trade-margin order are not price-capped, but the hospital
  // may add at most 4% over the price at first point of sale.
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
