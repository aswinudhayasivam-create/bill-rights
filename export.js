/* Bill Rights - the complaint file.
   Draws the dossier from engine.js as one PDF, in this browser, with no library
   and no upload. Each page is drawn on a canvas, because the fonts already on
   the device can print Tamil and Hindi and the standard PDF fonts cannot. The
   Latin text is laid invisibly over the picture so it can be searched and copied. */
(function (G) {
  const PAGE_W = 1240, PAGE_H = 1754; // A4 at 150 dpi
  const PT_W = 595.28, PT_H = 841.89;
  const LEFT = 104, RIGHT = PAGE_W - 104, TOP = 110, BOTTOM = PAGE_H - 120;
  const SANS = '"Helvetica Neue", Helvetica, Arial, "Noto Sans", "Noto Sans Tamil", "Noto Sans Devanagari", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", "Noto Serif", "Noto Sans Tamil", "Noto Sans Devanagari", serif';
  const INK = "#14171c", SOFT = "#575e68", ACCENT = "#9a1c1f", RULE = "#cdcdc7";

  // the standard PDF fonts hold Latin letters only
  const latin = s =>
    String(s)
      .replace(/\u20b9/g, "Rs ")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/\u00d7/g, "x")
      .replace(/\u00b7/g, "-")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  // pages: [{ jpeg: Uint8Array, width, height, text: [{ s, x, y, size }] }]
  function pdfFromPages(pages, title) {
    const enc = new TextEncoder();
    const chunks = [];
    const offsets = [];
    let length = 0;
    const put = x => {
      const bytes = typeof x === "string" ? enc.encode(x) : x;
      chunks.push(bytes);
      length += bytes.length;
    };
    const object = (n, head, stream) => {
      offsets[n] = length;
      put(`${n} 0 obj\n${head}\n`);
      if (stream) {
        put("stream\n");
        put(stream);
        put("\nendstream\n");
      }
      put("endobj\n");
    };
    const str = s => `(${latin(s).replace(/([\\()])/g, "\\$1")})`;
    put("%PDF-1.4\n");
    const kids = pages.map((_, i) => `${5 + i * 3} 0 R`).join(" ");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    object(4, `<< /Title ${str(title || "Bill Rights")} /Producer (Bill Rights) >>`);
    pages.forEach((p, i) => {
      const n = 5 + i * 3;
      const k = PT_W / p.width;
      const text = (p.text || [])
        .filter(t => latin(t.s))
        .map(t => `BT 3 Tr /F1 ${(t.size * k).toFixed(2)} Tf ${(t.x * k).toFixed(2)} ${(PT_H - t.y * k).toFixed(2)} Td ${str(t.s)} Tj ET`)
        .join("\n");
      const content = enc.encode(`q ${PT_W} 0 0 ${PT_H} 0 0 cm /Im Do Q\n${text}`);
      object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PT_W} ${PT_H}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      object(n + 1, `<< /Length ${content.length} >>`, content);
      object(
        n + 2,
        `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`,
        p.jpeg
      );
    });
    const start = length;
    put(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) put(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    put(`trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }

  /* ---------------- drawing ---------------- */
  function draw(dossier) {
    const pages = [];
    let page, c, y;
    const newPage = () => {
      const canvas = document.createElement("canvas");
      canvas.width = PAGE_W;
      canvas.height = PAGE_H;
      c = canvas.getContext("2d");
      c.fillStyle = "#fff";
      c.fillRect(0, 0, PAGE_W, PAGE_H);
      c.textBaseline = "alphabetic";
      page = { canvas, text: [] };
      pages.push(page);
      y = TOP;
    };
    const room = h => {
      if (y + h > BOTTOM) newPage();
    };
    const at = (s, x, size, color, align) => {
      c.fillStyle = color || INK;
      const w = c.measureText(s).width;
      const left = align === "right" ? x - w : x;
      c.fillText(s, left, y);
      page.text.push({ s, x: left, y, size });
    };
    const wrap = (s, width) => {
      const rows = [];
      let row = "";
      for (let word of String(s).split(/\s+/).filter(Boolean)) {
        // a single word wider than the column is cut rather than run off the page
        while (c.measureText(word).width > width) {
          let n = word.length;
          while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--;
          if (row) rows.push(row);
          row = "";
          rows.push(word.slice(0, n));
          word = word.slice(n);
        }
        const next = row ? `${row} ${word}` : word;
        if (row && c.measureText(next).width > width) {
          rows.push(row);
          row = word;
        } else row = next;
      }
      if (row) rows.push(row);
      return rows;
    };
    const para = (s, { size = 21, weight = 400, color = INK, x = LEFT, width = RIGHT - LEFT, lead = 1.5, after = 10, family = SANS } = {}) => {
      const font = `${weight} ${size}px ${family}`;
      c.font = font;
      for (const row of wrap(s, width)) {
        room(size * lead);
        c.font = font;
        y += size * lead;
        at(row, x, size, color);
      }
      y += after;
    };
    const rule = () => {
      c.strokeStyle = RULE;
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(LEFT, y);
      c.lineTo(RIGHT, y);
      c.stroke();
    };
    const heading = s => {
      room(190);
      y += 26;
      para(s, { size: 28, weight: 700, after: 8 });
      rule();
      y += 10;
    };

    newPage();
    para(dossier.title, { size: 38, weight: 700, lead: 1.2, after: 18 });
    for (const [k, v] of dossier.facts) {
      const top = y;
      para(k, { size: 20, color: SOFT, width: 230, after: 0 });
      const under = y;
      y = top;
      para(v, { size: 20, x: LEFT + 250, width: RIGHT - LEFT - 250, after: 0 });
      y = Math.max(y, under) + 2;
    }

    heading("1. Lines in question");
    if (!dossier.flagged.length) para("No line was flagged on this bill.");
    dossier.flagged.forEach((f, i) => {
      room(150);
      y += 6;
      const top = y;
      c.font = `700 22px ${SANS}`;
      const amountW = f.amount ? c.measureText(f.amount).width + 30 : 0;
      para(`${i + 1}. ${f.title}`, { size: 22, weight: 700, width: RIGHT - LEFT - amountW, after: 4 });
      if (f.amount && y > top) {
        const end = y;
        y = top + 33;
        c.font = `700 22px ${SANS}`;
        at(f.amount, RIGHT, 22, ACCENT, "right");
        y = end;
      }
      for (const l of f.lines) {
        room(34);
        const start = y;
        para(l.name, { size: 19, x: LEFT + 28, width: 560, after: 0 });
        const end = y;
        y = start + 28.5;
        c.font = `400 19px ${SANS}`;
        at(`${l.qty} × ${l.rate}`, 960, 19, SOFT, "right");
        at(l.amount, RIGHT, 19, INK, "right");
        y = Math.max(end, y) + 2;
      }
      para(f.detail, { size: 20, x: LEFT + 28, width: RIGHT - LEFT - 28, after: 2 });
      para(f.rule, { size: 17, color: SOFT, x: LEFT + 28, width: RIGHT - LEFT - 28, after: 14 });
    });

    heading("2. Price orders relied on");
    if (!dossier.orders.length) para("No price order was needed for the points above. They come from the bill's own numbers and wording.");
    for (const o of dossier.orders) {
      room(110);
      para(o.name, { size: 21, weight: 700, after: 2 });
      para(o.says, { size: 20, after: o.used.length ? 2 : 14 });
      o.used.forEach((u, i) => para(`Ceiling used: ${u}`, { size: 20, x: LEFT + 28, width: RIGHT - LEFT - 28, after: i === o.used.length - 1 ? 14 : 0 }));
    }

    heading("About this file");
    for (const n of dossier.notes) para(n, { size: 19, color: SOFT, after: 4 });

    // the letter starts on its own page, so it can be signed and handed over
    newPage();
    para("3. The letter", { size: 20, color: SOFT, after: 20 });
    for (const row of dossier.letter.split("\n")) {
      if (!row.trim()) {
        y += 16;
        continue;
      }
      const indent = /^\s/.test(row) ? 34 : 0;
      para(row, { size: 21, family: SERIF, x: LEFT + indent, width: RIGHT - LEFT - indent, after: 0 });
    }

    pages.forEach((p, i) => {
      page = p;
      c = p.canvas.getContext("2d");
      c.font = `400 17px ${SANS}`;
      y = PAGE_H - 60;
      at(`Bill Rights · page ${i + 1} of ${pages.length}`, LEFT, 17, SOFT);
    });
    return pages;
  }

  const jpegOf = canvas =>
    new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? b.arrayBuffer().then(a => resolve(new Uint8Array(a)), reject) : reject(new Error("no page image"))), "image/jpeg", 0.86)
    );

  async function toPdf(dossier) {
    const pages = [];
    for (const p of draw(dossier)) pages.push({ jpeg: await jpegOf(p.canvas), width: PAGE_W, height: PAGE_H, text: p.text });
    return new Blob([pdfFromPages(pages, dossier.title)], { type: "application/pdf" });
  }

  const fileName = billNo => `bill-rights-complaint${billNo ? `-${String(billNo).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}` : ""}.pdf`;

  G.ComplaintFile = { toPdf, pdfFromPages, fileName };
})(typeof window !== "undefined" ? window : globalThis);
