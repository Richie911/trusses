// StructLab — Module 3: Stage 7 BOM, Stage 8 DXF/SVG Exporter, Stage 9 Permitting & PDF Reports
// ============================================================
// STAGE 9: PERMITTING, SUBMITTAL CHECKLIST & IBC CH. 17 ENGINE
// ============================================================
function computeStage9() {
  const m = getMetrics();
  const c3 = computeStage3();
  const env = computeStage4Envelope();
  const s5 = computeStage5();
  const s6 = computeStage6();
  const s7 = computeStage7();
  const wh = computeWarehouseExtras();

  const s3Pass = c3.stressPass && c3.upliftPass && c3.deflPass;
  const s4Pass = env.pass;
  const s5Pass = s5.overallPass && (!s5.lean || s5.lean.pass);
  const s6Pass = s6.overallPass;
  const allEngPass = s3Pass && s4Pass && s5Pass && s6Pass && wh.slabPass && wh.pondingPass;

  const effSdc = s5.seis.sdc;
  const isHighSeismic = effSdc === 'C' || effSdc === 'D' || state.s9Sdc === 'C' || state.s9Sdc === 'D';
  const seRecommended = effSdc === 'D' || state.s9Sdc === 'D' || state.s9Risk === 'III';

  // 8-Item Municipal Plan Review Submittal Checklist
  const checklist = [
    { id: 'engGate', auto: true, checked: allEngPass, title: 'Live Code Compliance (Stages 3–6)', desc: allEngPass ? 'Purlins, Trusses, Columns, Footings & HSS Joints all PASS.' : 'One or more structural checks are currently FAILING — resolve before stamping!' },
    { id: 'calcBook', auto: false, checked: state.s9Checks.calcBook, title: `${state.s9Seal}-Stamped Structural Calculation Book`, desc: `IBC ${state.s9Code} / ASCE 7 / AISC 360-16 / AISI S100 / ACI 318 complete package.` },
    { id: 'drawings', auto: false, checked: state.s9Checks.drawings, title: 'Stamped CAD Blueprint Set (S-101, S-201, S-301)', desc: 'GA Roof Plan, Truss Shop Elevation & Anchor Bolt Setting Plan exported from Stage 8.' },
    { id: 'geotech', auto: false, checked: state.s9Checks.geotech, title: `Geotechnical Soils Report (q_a = ${state.s5SoilQa.toLocaleString()} psf)`, desc: 'Boring logs, frost depth (36"+), allowable bearing & lateral earth pressure.' },
    { id: 'specialInsp', auto: false, checked: state.s9Checks.specialInsp, title: 'IBC §1704.3 Statement of Special Inspections', desc: 'Signed by Owner, Engineer of Record (EOR) & approved 3rd-party agency.' },
    { id: 'oshaPlan', auto: false, checked: state.s9Checks.oshaPlan, title: 'OSHA 1926.755 Erection & Anchor Stability Plan', desc: `4-anchor bolt pattern per column verified; temporary erection bracing noted.` },
    { id: 'aiscFab', auto: true, checked: true, title: state.s9AiscCert ? 'AISC Certified Fabricator Certificate (IBC §1704.2.5.1)' : 'Shop Fabrication Special Inspection Contract', desc: state.s9AiscCert ? 'Waives continuous shop weld inspection; fabricator submits Certificate of Compliance.' : 'Non-certified shop requires 3rd-party CWI shop weld inspection.' },
    { id: 'planFees', auto: false, checked: state.s9Checks.planFees, title: 'Building Dept Application & Plan Check Fee', desc: `Valuation basis: ~$${Math.round(s7.totalCost).toLocaleString()} structural shell (${m.area.toLocaleString()} ft²).` }
  ];

  const readyCount = checklist.filter(c => c.checked).length;
  const pctReady = readyCount / checklist.length;
  const submittalReady = allEngPass && readyCount === checklist.length;

  // Dynamic IBC Chapter 17 Statement of Special Inspections Matrix
  const inspections = [
    {
      ref: 'IBC 1705.2.1',
      task: `High-Strength Bolting — (4) ${s6.bolt.name} Cap & Purlin Lap Bolts (Turn-of-Nut / Torque)`,
      freq: 'Periodic',
      agency: 'ICC Structural Steel / Bolting',
      status: 'REQUIRED'
    },
    {
      ref: 'IBC 1705.2.1',
      task: `HSS Truss K-Joint Fillet Welds (${s6.weldSizeFrac} E70XX Visual & MT/UT per AWS D1.1)`,
      freq: state.s9Sdc === 'D' ? 'Continuous' : 'Periodic',
      agency: 'AWS Certified Welding Inspector (CWI)',
      status: state.s9AiscCert ? 'FIELD ONLY (SHOP WAIVED)' : 'SHOP + FIELD'
    },
    {
      ref: 'IBC 1705.2.2',
      task: `Cold-Formed Z${state.purlinDepth}×14ga Purlin 3.5' Laps, Clips & Anti-Sag Bracing`,
      freq: 'Periodic',
      agency: 'ICC Structural Steel Inspector',
      status: 'REQUIRED'
    },
    {
      ref: 'IBC Table 1705.3',
      task: `Concrete Placement, Slump & 28-Day Cylinder Break Tests (4,000 psi, ${Math.round(s7.totalConcreteCy)} CY)`,
      freq: 'Continuous',
      agency: 'ACI Field Testing Tech Grade I',
      status: 'REQUIRED'
    },
    {
      ref: 'IBC Table 1705.3',
      task: `Footing #5 Rebar Mat (${s5.B.toFixed(1)}'×${s5.B.toFixed(1)}') & OSHA (4) 3/4"∅ Anchor Bolt Embedment`,
      freq: 'Periodic',
      agency: 'ICC Reinforced Concrete Inspector',
      status: 'REQUIRED'
    },
    {
      ref: 'IBC Table 1705.6',
      task: `Footing Subgrade Bearing Verification (q_a ≥ ${state.s5SoilQa.toLocaleString()} psf) & Slab Compaction`,
      freq: 'Periodic',
      agency: 'Geotechnical Engineer / Soils Tech',
      status: 'REQUIRED'
    }
  ];

  if (isHighSeismic) {
    inspections.push({
      ref: 'IBC 1705.12',
      task: `Seismic LFRS X-Bracing (${s5.rod.name}), Column Base Shear & AISC 341 Demand-Critical Welds`,
      freq: 'Continuous',
      agency: 'Seismic Special Inspector (SDC ' + state.s9Sdc + ')',
      status: 'MANDATORY (SDC ' + state.s9Sdc + ')'
    });
  }

  return {
    m, s3Pass, s4Pass, s5Pass, s6Pass, allEngPass,
    isHighSeismic, seRecommended,
    checklist, readyCount, pctReady, submittalReady,
    inspections
  };
}

function exportPermitPackage() {
  const s9 = computeStage9();
  const s7 = computeStage7();
  const win = window.open('', '_blank', 'width=920,height=800');
  if (!win) return;

  const badge = ok => `<span style="padding:2px 8px;border-radius:4px;font-weight:700;font-size:11px;background:${ok ? '#dcfce7' : '#fee2e2'};color:${ok ? '#166534' : '#991b1b'};">${ok ? 'PASS / READY' : 'ACTION NEEDED'}</span>`;

  win.document.write(`<!DOCTYPE html>
<html><head><title>IBC Chapter 17 Statement of Special Inspections &amp; Permit Cover</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; padding: 32px; max-width: 860px; margin: 0 auto; line-height: 1.5; }
  h1 { font-size: 19px; border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 6px; }
  h2 { font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #0369a1; margin: 22px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { font-size: 12px; color: #475569; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  .mono { font-family: ui-monospace, Menlo, monospace; }
  .seal-box { margin-top: 24px; display: flex; justify-content: space-between; gap: 20px; border: 1px solid #94a3b8; padding: 16px; border-radius: 6px; background: #f8fafc; }
  .seal-circle { width: 92px; height: 92px; border: 3px double #0f172a; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; font-weight: 700; font-size: 11px; text-align: center; }
  .print-btn { float: right; background: #0284c7; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
  @media print { .print-btn { display: none; } }
</style></head><body>
  <button class="print-btn" onclick="window.print()">Print / Save Permit Package PDF</button>
  <h1>Building Department Submittal Cover &amp; Statement of Special Inspections</h1>
  <div class="meta">Project: <strong>${state.span}' &times; ${s9.m.length}' &times; ${state.clearHeight}' Industrial Steel Warehouse (${s9.m.area.toLocaleString()} ft&sup2;)</strong> &bull; Code: <strong>${state.s9Code} IBC</strong> &bull; Risk Category <strong>${state.s9Risk}</strong> &bull; Seismic Design Category <strong>${state.s9Sdc}</strong></div>

  <h2>1. Structural Design Verification Gate Audit</h2>
  <table>
    <tr><th>Design Stage</th><th>Governing Standard</th><th>Status</th></tr>
    <tr><td>Stage 3 — Secondary Framing (Z-Purlins &amp; Wall Girts)</td><td>AISI S100 / IBC Table 1604.3</td><td>${badge(s9.s3Pass)}</td></tr>
    <tr><td>Stage 4 — Primary Steel Trusses (Chords, Webs &amp; Uplift)</td><td>AISC 360-16 ASD / LRFD</td><td>${badge(s9.s4Pass)}</td></tr>
    <tr><td>Stage 5 — Columns, Lateral X-Bracing &amp; Spread Footings</td><td>AISC Ch. H / ACI 318 / OSHA 1926.755</td><td>${badge(s9.s5Pass)}</td></tr>
    <tr><td>Stage 6 — Steel Connections &amp; HSS Welded Joints</td><td>AISC 360-16 Ch. J &amp; K</td><td>${badge(s9.s6Pass)}</td></tr>
  </table>

  <h2>2. IBC Chapter 17 Statement of Special Inspections (§1704.3)</h2>
  <table>
    <tr><th>IBC Section</th><th>Required Inspection &amp; Verification Scope</th><th>Frequency</th><th>Approved Agency</th><th>Scope</th></tr>
    ${s9.inspections.map(i => `<tr><td class="mono">${i.ref}</td><td>${i.task}</td><td><strong>${i.freq}</strong></td><td>${i.agency}</td><td class="mono">${i.status}</td></tr>`).join('')}
  </table>

  <h2>3. Submittal Package Transmittal &amp; Engineer of Record Seal</h2>
  <div class="seal-box">
    <div>
      <p style="margin:0 0 6px;"><strong>Included Documents:</strong></p>
      <p style="margin:0;font-size:12px;">&bull; Structural Calculation Book (Stages 1&ndash;7, Est. Shell Valuation: $${Math.round(s7.totalCost).toLocaleString()})<br>
      &bull; CAD Blueprints: Sheet S-101 (Roof Plan), S-201 (Truss Elevation), S-301 (Foundation &amp; Anchor Plan)<br>
      &bull; Geotechnical Report (q_a = ${state.s5SoilQa.toLocaleString()} psf) &amp; IBC Ch. 17 Statement of Special Inspections</p>
      <p style="margin:12px 0 0;font-size:12px;"><strong>Engineer of Record Signature:</strong> ___________________________ &nbsp; <strong>Date:</strong> ______________</p>
    </div>
    <div class="seal-circle">
      <span style="font-size:8px;">STATE LICENSED</span>
      <span style="font-size:18px;margin:2px 0;">${state.s9Seal}</span>
      <span style="font-size:8px;">STRUCTURAL</span>
    </div>
  </div>
</body></html>`);
  win.document.close();
}

// ============================================================
// STAGE 8: 2D DXF / SVG CAD BLUEPRINT EXPORT ENGINE (AC1009 R12)
// ============================================================
const CAD_LAYERS = {
  'S-GRID':   { aci: 8, hex: '#64748b', desc: 'Structural Grid & Bubbles' },
  'S-FRAME':  { aci: 4, hex: '#38bdf8', desc: 'Primary Steel Frames / Chords' },
  'S-PURLIN': { aci: 3, hex: '#10b981', desc: 'Secondary Purlins & Webs' },
  'S-BRACE':  { aci: 2, hex: '#f59e0b', desc: 'Lateral X-Bracing & Nodes' },
  'S-FOOT':   { aci: 6, hex: '#c084fc', desc: 'Concrete Spread Footings' },
  'S-ANCHOR': { aci: 1, hex: '#f87171', desc: 'OSHA Anchor Bolts & Piers' },
  'S-DIMS':   { aci: 7, hex: '#cbd5e1', desc: 'Dimensions & Annotations' },
  'S-TITLE':  { aci: 7, hex: '#94a3b8', desc: 'ANSI Sheet Border & Title' }
};

function buildStage8Geometry() {
  const m = getMetrics();
  const s5 = computeStage5();
  const sheet = state.s8Sheet;
  const ents = [];

  const addLine = (layer, x1, y1, x2, y2, dashed = false) =>
    ents.push({ type: 'LINE', layer, x1, y1, x2, y2, dashed });
  const addRect = (layer, x, y, w, h, dashed = false) => {
    addLine(layer, x, y, x + w, y, dashed);
    addLine(layer, x + w, y, x + w, y + h, dashed);
    addLine(layer, x + w, y + h, x, y + h, dashed);
    addLine(layer, x, y + h, x, y, dashed);
  };
  const addCircle = (layer, cx, cy, r) =>
    ents.push({ type: 'CIRCLE', layer, cx, cy, r });
  const addText = (layer, x, y, text, h = 1.6, align = 'left') =>
    ents.push({ type: 'TEXT', layer, x, y, text, h, align });

  let minX = -12, maxX = m.length + 12, minY = -14, maxY = state.span + 14;
  let title = '';
  let scaleLabel = '1/8" = 1\'-0"';

  if (sheet === 'S-101') {
    // SHEET S-101: GENERAL ARRANGEMENT (GA) ROOF FRAMING PLAN
    title = `SHEET S-101 — GENERAL ARRANGEMENT (GA) ROOF FRAMING PLAN (${state.span}'×${m.length}')`;
    const L = m.length, S = state.span;
    minX = -12; maxX = L + 12; minY = -14; maxY = S + 14;

    // Building perimeter
    addRect('S-FRAME', 0, 0, L, S);

    // Z-Purlin lines running longitudinally along X
    const dy = S / m.panels;
    for (let i = 1; i < m.panels; i++) {
      const y = i * dy;
      addLine('S-PURLIN', 0, y, L, y);
    }

    // Primary Frames (Grid lines 1..N)
    for (let f = 0; f < m.frameCount; f++) {
      const x = f * state.baySpacing;
      addLine('S-FRAME', x, 0, x, S);
      if (state.s8ShowGrid) {
        addLine('S-GRID', x, -6, x, 0, true);
        addLine('S-GRID', x, S, x, S + 6, true);
        addCircle('S-GRID', x, S + 8.2, 2.2);
        addText('S-DIMS', x, S + 7.5, String(f + 1), 1.6, 'center');
      }
    }

    // Sidewall Grid Bubbles A & B
    if (state.s8ShowGrid) {
      [['A', 0], ['B', S]].forEach(([lbl, y]) => {
        addLine('S-GRID', -6, y, 0, y, true);
        addCircle('S-GRID', -8.2, y, 2.2);
        addText('S-DIMS', -8.2, y - 0.7, lbl, 1.6, 'center');
      });
    }

    // Roof Plane Lateral X-Bracing (End Bays)
    const bracedBays = state.bays === 1 ? [0] : [0, state.bays - 1];
    bracedBays.forEach(b => {
      const x1 = b * state.baySpacing, x2 = (b + 1) * state.baySpacing;
      addLine('S-BRACE', x1, 0, x2, S / 2, true);
      addLine('S-BRACE', x2, 0, x1, S / 2, true);
      addLine('S-BRACE', x1, S / 2, x2, S, true);
      addLine('S-BRACE', x2, S / 2, x1, S, true);
    });

    // Dimensions & Annotations
    if (state.s8ShowDims) {
      addLine('S-DIMS', 0, -9.5, L, -9.5);
      addText('S-DIMS', L / 2, -12.0, `OVERALL LENGTH = ${L}'-0" (${state.bays} BAYS @ ${state.baySpacing}'-0")`, 1.7, 'center');
      addLine('S-DIMS', L + 6, 0, L + 6, S);
      addText('S-DIMS', L + 8, S / 2, `SPAN = ${S}'-0"`, 1.6, 'left');
      addText('S-DIMS', L / 2, S / 2 + 1.2, `RIDGE LINE (${state.pitch}:12 PITCH) — ${m.purlinLines} LINES Z${state.purlinDepth}x14ga @ ${state.purlinSpacing}' O.C.`, 1.4, 'center');
    }

  } else if (sheet === 'S-201') {
    // SHEET S-201: PRIMARY STEEL TRUSS ELEVATION SHOP DRAWING
    title = `SHEET S-201 — PRIMARY STEEL TRUSS ELEVATION (${state.span}' CLEAR SPAN)`;
    scaleLabel = '3/16" = 1\'-0"';
    const S = state.span, H = state.clearHeight;
    minX = -10; maxX = S + 12; minY = -6; maxY = H + m.peakDepth + 9;

    // Concrete Floor Slab Grade Line
    addLine('S-GRID', -6, 0, S + 6, 0, true);

    // Left & Right W-Columns
    addLine('S-FRAME', 0, 0, 0, H + m.eaveDepth);
    addLine('S-FRAME', S, 0, S, H + m.eaveDepth);
    addRect('S-FOOT', -s5.B / 2, -1.5, s5.B, 1.5);
    addRect('S-FOOT', S - s5.B / 2, -1.5, s5.B, 1.5);

    // Truss Bottom & Top Chords
    addLine('S-FRAME', 0, H, S, H);
    addLine('S-FRAME', 0, H + m.eaveDepth, S / 2, H + m.peakDepth);
    addLine('S-FRAME', S / 2, H + m.peakDepth, S, H + m.eaveDepth);

    // Truss Webs & Purlin Work-Points
    const dx = S / m.panels;
    for (let i = 0; i <= m.panels; i++) {
      const x = i * dx;
      const distC = Math.abs(x - S / 2);
      const topY = H + m.peakDepth - (distC / (S / 2)) * m.roofRise;
      addCircle('S-BRACE', x, topY, 0.35);

      if (i > 0 && i < m.panels) {
        addLine('S-PURLIN', x, H, x, topY);
      }
      if (i < m.panels) {
        const nextX = x + dx;
        const nextTopY = H + m.peakDepth - (Math.abs(nextX - S / 2) / (S / 2)) * m.roofRise;
        if (i < m.panels / 2) addLine('S-PURLIN', x, H, nextX, nextTopY);
        else addLine('S-PURLIN', x, topY, nextX, H);
      }
    }

    if (state.s8ShowGrid) {
      [['A', 0], ['B', S]].forEach(([lbl, x]) => {
        addLine('S-GRID', x, H + m.eaveDepth, x, H + m.peakDepth + 4, true);
        addCircle('S-GRID', x, H + m.peakDepth + 5.8, 1.8);
        addText('S-DIMS', x, H + m.peakDepth + 5.2, lbl, 1.4, 'center');
      });
    }

    if (state.s8ShowDims) {
      addLine('S-DIMS', 0, -4.0, S, -4.0);
      addText('S-DIMS', S / 2, -5.6, `CLEAR SPAN = ${S}'-0" (${m.panels} PANELS @ ${dx.toFixed(1)}')`, 1.4, 'center');
      addLine('S-DIMS', -5.5, 0, -5.5, H);
      addText('S-DIMS', -6.2, H / 2, `CLR H=${H}'`, 1.2, 'right');
      addText('S-DIMS', S / 2, H + m.peakDepth + 2.2, `TOP: HSS ${state.s4Top} | BOT: HSS ${state.s4Bot} | WEB: HSS ${state.s4Web}`, 1.25, 'center');
      addText('S-DIMS', S / 2, H - 2.2, `EAVE DEPTH = ${m.eaveDepth}'  •  RIDGE DEPTH = ${m.peakDepth}'  •  COL = ${s5.col.name}`, 1.2, 'center');
    }

  } else {
    // SHEET S-301: FOUNDATION & OSHA ANCHOR BOLT SETTING PLAN
    title = `SHEET S-301 — FOUNDATION & ANCHOR BOLT SETTING PLAN (${s5.B.toFixed(1)}'×${s5.B.toFixed(1)}' FOOTINGS)`;
    const L = m.length, S = state.span, B = s5.B;
    minX = -12; maxX = L + 12; minY = -14; maxY = S + 14;

    // 6" Concrete Slab Perimeter
    addRect('S-GRID', -1, -1, L + 2, S + 2, true);

    for (let f = 0; f < m.frameCount; f++) {
      const x = f * state.baySpacing;
      if (state.s8ShowGrid) {
        addLine('S-GRID', x, -6, x, S + 6, true);
        addCircle('S-GRID', x, S + 8.2, 2.2);
        addText('S-DIMS', x, S + 7.5, String(f + 1), 1.6, 'center');
      }

      [0, S].forEach(y => {
        // Spread Footing Square (B x B)
        addRect('S-FOOT', x - B / 2, y - B / 2, B, B);
        // Concrete Pier (1.5' x 1.5')
        addRect('S-ANCHOR', x - 0.75, y - 0.75, 1.5, 1.5);
        // 4x OSHA Anchor Bolts (0.45' offset from column center)
        [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([dx, dy]) => {
          addCircle('S-ANCHOR', x + dx, y + dy, 0.16);
        });
      });
    }

    if (state.s8ShowGrid) {
      [['A', 0], ['B', S]].forEach(([lbl, y]) => {
        addLine('S-GRID', -6, y, L + 6, y, true);
        addCircle('S-GRID', -8.2, y, 2.2);
        addText('S-DIMS', -8.2, y - 0.7, lbl, 1.6, 'center');
      });
    }

    if (state.s8ShowDims) {
      addText('S-DIMS', L / 2, S / 2 + 2.0, `TYP. FOOTING F1: ${B.toFixed(1)}'-0" × ${B.toFixed(1)}'-0" × 1'-6" THK (#5 @ 10" O.C. E.W.)`, 1.55, 'center');
      addText('S-DIMS', L / 2, S / 2 - 2.0, `ANCHORS: (4) 3/4" DIA F1554 GR.36 PER COL (OSHA 1926.755) • 6" SLAB 4,000 PSI`, 1.4, 'center');
      addLine('S-DIMS', 0, -9.5, L, -9.5);
      addText('S-DIMS', L / 2, -12.0, `COL CENTERLINE TOTAL = ${L}'-0" (${m.frameCount * 2} SPREAD FOOTINGS)`, 1.6, 'center');
    }
  }

  // Optional ANSI Sheet Border & Title Block in World Coordinates
  const padB = 3;
  const bx1 = minX - padB, bx2 = maxX + padB, by1 = minY - padB, by2 = maxY + padB;
  if (state.s8ShowTitle) {
    addRect('S-TITLE', bx1, by1, bx2 - bx1, by2 - by1);
    const tbW = (bx2 - bx1) * 0.30;
    const tbH = (by2 - by1) * 0.13;
    addRect('S-TITLE', bx2 - tbW, by1, tbW, tbH);
    addText('S-TITLE', bx2 - tbW + 1.2, by1 + tbH * 0.62, `STRUCTLAB CAD — ${sheet}`, Math.max(1.1, tbH * 0.22), 'left');
    addText('S-TITLE', bx2 - tbW + 1.2, by1 + tbH * 0.24, `${state.span}'x${m.length}' WAREHOUSE | SCALE: ${scaleLabel}`, Math.max(0.85, tbH * 0.15), 'left');
  }

  // Unique active layers
  const usedLayers = [...new Set(ents.map(e => e.layer))];

  return { sheet, title, scaleLabel, ents, usedLayers, bounds: { minX: bx1, maxX: bx2, minY: by1, maxY: by2 } };
}

function generateDxfString(geoOverride) {
  const geo = geoOverride || buildStage8Geometry();
  const scale = state.s8Units === 'in' ? 12.0 : 1.0;
  const insUnits = state.s8Units === 'in' ? 1 : 2; // 1 = Inches, 2 = Feet
  const f = n => (n * scale).toFixed(4);

  const out = [];
  const push = (code, val) => { out.push(String(code)); out.push(String(val)); };

  // HEADER SECTION (AutoCAD R12 AC1009)
  push(0, 'SECTION'); push(2, 'HEADER');
  push(9, '$ACADVER'); push(1, 'AC1009');
  push(9, '$INSUNITS'); push(70, insUnits);
  push(0, 'ENDSEC');

  // TABLES SECTION (LAYER TABLE)
  push(0, 'SECTION'); push(2, 'TABLES');
  push(0, 'TABLE'); push(2, 'LAYER'); push(70, Object.keys(CAD_LAYERS).length);
  Object.entries(CAD_LAYERS).forEach(([name, info]) => {
    push(0, 'LAYER');
    push(2, name);
    push(70, 0);
    push(62, info.aci);
    push(6, 'CONTINUOUS');
  });
  push(0, 'ENDTAB');
  push(0, 'ENDSEC');

  // ENTITIES SECTION
  push(0, 'SECTION'); push(2, 'ENTITIES');
  geo.ents.forEach(e => {
    if (e.type === 'LINE') {
      push(0, 'LINE'); push(8, e.layer);
      push(10, f(e.x1)); push(20, f(e.y1)); push(30, '0.0');
      push(11, f(e.x2)); push(21, f(e.y2)); push(31, '0.0');
    } else if (e.type === 'CIRCLE') {
      push(0, 'CIRCLE'); push(8, e.layer);
      push(10, f(e.cx)); push(20, f(e.cy)); push(30, '0.0');
      push(40, f(e.r));
    } else if (e.type === 'TEXT') {
      push(0, 'TEXT'); push(8, e.layer);
      push(10, f(e.x)); push(20, f(e.y)); push(30, '0.0');
      push(40, f(e.h));
      push(1, e.text);
    }
  });
  push(0, 'ENDSEC');
  push(0, 'EOF');

  return out.join('\n') + '\n';
}

function generateSvgString(geoOverride) {
  const geo = geoOverride || buildStage8Geometry();
  const { minX, maxX, minY, maxY } = geo.bounds;
  const vbW = maxX - minX, vbH = maxY - minY;
  const mapY = y => (maxY - y).toFixed(3);
  const mapX = x => (x - minX).toFixed(3);

  const elems = geo.ents.map(e => {
    const col = (CAD_LAYERS[e.layer] && CAD_LAYERS[e.layer].hex) || '#cbd5e1';
    if (e.type === 'LINE') {
      const dash = e.dashed ? ' stroke-dasharray="1.2,0.8"' : '';
      return `  <line x1="${mapX(e.x1)}" y1="${mapY(e.y1)}" x2="${mapX(e.x2)}" y2="${mapY(e.y2)}" stroke="${col}" stroke-width="0.22"${dash}/>`;
    }
    if (e.type === 'CIRCLE') {
      return `  <circle cx="${mapX(e.cx)}" cy="${mapY(e.cy)}" r="${e.r.toFixed(3)}" fill="none" stroke="${col}" stroke-width="0.22"/>`;
    }
    if (e.type === 'TEXT') {
      const anchor = e.align === 'center' ? 'middle' : (e.align === 'right' ? 'end' : 'start');
      const safeTxt = e.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return `  <text x="${mapX(e.x)}" y="${mapY(e.y)}" fill="${col}" font-family="monospace" font-size="${e.h.toFixed(2)}" text-anchor="${anchor}">${safeTxt}</text>`;
    }
    return '';
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="1400" height="${Math.round(1400 * vbH / vbW)}">\n  <rect width="100%" height="100%" fill="#0a1222"/>\n${elems}\n</svg>\n`;
}

function drawStage8Blueprint() {
  const geo = buildStage8Geometry();
  const prep = prepCanvas('s8-blueprint-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  // Deep CAD blueprint background
  ctx.fillStyle = '#08101f';
  ctx.fillRect(0, 0, w, h);

  // Subtle CAD paper grid dots
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  for (let gx = 20; gx < w; gx += 28) {
    for (let gy = 20; gy < h; gy += 28) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }

  const { minX, maxX, minY, maxY } = geo.bounds;
  const worldW = maxX - minX;
  const worldH = maxY - minY;
  const pad = 18;
  const scale = Math.min((w - pad * 2) / worldW, (h - pad * 2) / worldH);
  const ox = (w - worldW * scale) / 2;
  const oy = (h - worldH * scale) / 2;

  const toX = x => ox + (x - minX) * scale;
  const toY = y => oy + (maxY - y) * scale;

  geo.ents.forEach(e => {
    const col = (CAD_LAYERS[e.layer] && CAD_LAYERS[e.layer].hex) || '#cbd5e1';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    if (e.type === 'LINE') {
      ctx.lineWidth = e.layer === 'S-FRAME' ? 2.0 : (e.layer === 'S-TITLE' ? 1.4 : 1.15);
      ctx.setLineDash(e.dashed ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(toX(e.x1), toY(e.y1));
      ctx.lineTo(toX(e.x2), toY(e.y2));
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (e.type === 'CIRCLE') {
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(toX(e.cx), toY(e.cy), Math.max(2, e.r * scale), 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.type === 'TEXT') {
      const px = Math.max(8.5, Math.min(13, e.h * scale * 0.92));
      ctx.font = `600 ${px.toFixed(1)}px "JetBrains Mono", monospace`;
      ctx.textAlign = e.align || 'left';
      ctx.fillText(e.text, toX(e.x), toY(e.y));
    }
  });
}

function downloadFileBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportActiveDxf() {
  const geo = buildStage8Geometry();
  const dxf = generateDxfString(geo);
  const m = getMetrics();
  downloadFileBlob(dxf, `StructLab_${geo.sheet}_${state.span}x${m.length}_${state.s8Units}.dxf`, 'application/dxf');
}

function exportActiveSvg() {
  const geo = buildStage8Geometry();
  const svg = generateSvgString(geo);
  const m = getMetrics();
  downloadFileBlob(svg, `StructLab_${geo.sheet}_${state.span}x${m.length}.svg`, 'image/svg+xml;charset=utf-8');
}

// ============================================================
// STAGE 7: BILL OF MATERIALS (BOM), STEEL TONNAGE & COST ENGINE
// ============================================================
function computeStage7() {
  const m = getMetrics();
  const c3 = computeStage3();
  const s5 = computeStage5();
  const mult = state.s7RegionMult;

  const primRate = state.s7PrimRate * mult;
  const secRate = state.s7SecRate * mult;
  const concRate = state.s7ConcRate * mult;
  const erectRate = state.s7ErectRate * mult;

  // 1. Primary Structural Steel (Trusses + Columns) — sum exact FEA member lengths across ALL truss types!
  const s4 = computeStage4();
  const topPlf = HSS_PLF[state.s4Top] || 12.21;
  const botPlf = HSS_PLF[state.s4Bot] || 9.42;
  const webPlf = HSS_PLF[state.s4Web] || 5.59;
  const colPlf = COL_PLF[state.s5Col] || 26.0;
  const rodPlf = ROD_PLF[state.s5Rod] || 2.04;

  let topLfPerTruss = 0, botLfPerTruss = 0, webLfPerTruss = 0;
  s4.fea.members.forEach(mem => {
    if (mem.kind === 'Top Chord') topLfPerTruss += mem.lenFt;
    else if (mem.kind === 'Bottom Chord') botLfPerTruss += mem.lenFt;
    else webLfPerTruss += mem.lenFt;
  });
  const halfSlopeLen = Math.hypot(state.span / 2, m.roofRise);
  const topChordLf = m.frameCount * topLfPerTruss;
  const topChordLbs = topChordLf * topPlf;

  const botChordLf = m.frameCount * botLfPerTruss;
  const botChordLbs = botChordLf * botPlf;

  const webLf = m.frameCount * webLfPerTruss;
  const webLbs = webLf * webPlf;

  // Include Lean-To wing rafters + outer posts when active
  const leanCount = (state.leanLeft ? 1 : 0) + (state.leanRight ? 1 : 0);
  const lean = s5.lean;
  const leanRafterLf = lean ? leanCount * m.frameCount * Math.hypot(lean.Wl, lean.attachH - lean.lowH) : 0;
  const leanRafterLbs = lean ? leanRafterLf * (lean.rafter.sec.plf || 14) : 0;
  const leanPostLf = lean ? leanCount * m.frameCount * lean.lowH : 0;
  const leanPostLbs = lean ? leanPostLf * 24.0 : 0; // W8x24 outer posts

  const trussLbs = topChordLbs + botChordLbs + webLbs + leanRafterLbs;

  // Perimeter Columns (2 per frame * (clearHeight + eaveDepth)) + Lean-To outer posts
  const colCount = m.frameCount * 2 + leanCount * m.frameCount;
  const colLenEach = state.clearHeight + m.eaveDepth;
  const colLf = (m.frameCount * 2) * colLenEach + leanPostLf;
  const colLbs = (m.frameCount * 2) * colLenEach * colPlf + leanPostLbs;

  // Misc Steel: X-Bracing Rods, Base/Cap Plates, Purlin Clips, Fly Braces, 8% Connection Allowance
  const bracedBays = state.bays === 1 ? 1 : 2;
  const wallBraceLen = Math.hypot(state.baySpacing, state.clearHeight);
  const roofBraceLen = Math.hypot(state.baySpacing, halfSlopeLen);
  const rodLf = bracedBays * (4 * wallBraceLen + 4 * roofBraceLen);
  const rodLbs = rodLf * rodPlf;

  const basePlateLbs = colCount * 41.7; // 14"x14"x3/4" A36
  const capPlateLbs = colCount * (10 * 14 * state.s6CapThk * 0.2836);
  const purlinClipCount = m.frameCount * m.purlinLines;
  const purlinClipLbs = purlinClipCount * 3.9;
  const flyBraceLbs = state.s4Braced ? (m.frameCount * Math.floor(state.span / 15) * 2 * 22) : 0;
  const connAllowanceLbs = (trussLbs + colLbs) * 0.08;
  const miscLbs = rodLbs + basePlateLbs + capPlateLbs + purlinClipLbs + flyBraceLbs + connAllowanceLbs;

  const primaryLbs = trussLbs + colLbs + miscLbs;
  const primaryTons = primaryLbs / 2000;

  // 2. Secondary Cold-Formed Steel (Roof Z-Purlins + Wall Girts + Eave Struts)
  const lapAddFt = state.s3Cont === 'continuous' ? m.interiorCount * 3.5 : 0;
  const purlinLf = m.purlinLines * (m.length + lapAddFt);
  const purlinLbs = purlinLf * c3.sec.wt;

  const girtLines = Math.max(3, Math.round(state.clearHeight / 5));
  const perimeterFt = 2 * m.length + 2 * state.span;
  const girtLf = girtLines * perimeterFt;
  const girtLbs = girtLf * Z_CATALOG['8'].wt; // Z8x14ga standard wall girts (4.2 plf)

  const eaveStrutLf = 2 * m.length;
  const eaveStrutLbs = eaveStrutLf * 6.2;

  const secondaryLbs = purlinLbs + girtLbs + eaveStrutLbs;
  const secondaryTons = secondaryLbs / 2000;

  const totalSteelLbs = primaryLbs + secondaryLbs;
  const totalSteelTons = totalSteelLbs / 2000;
  const steelPsf = totalSteelLbs / m.area;

  // 3. Concrete & Rebar (Spread Footings + Piers + Optional 6" Slab-on-Grade)
  const footingFt3Each = (s5.B * s5.B * 1.5) + (1.5 * 1.5 * 1.1);
  const footingCy = (colCount * footingFt3Each) / 27;
  const slabCy = state.s7IncludeSlab ? ((m.area * 0.5) / 27) * 1.05 : 0; // 6" slab + 5% waste
  const totalConcreteCy = footingCy + slabCy;
  const rebarLbs = footingCy * 115 + slabCy * 45;

  // 4. Cost Breakdown (USD)
  const primaryCost = primaryTons * primRate;
  const secondaryCost = secondaryTons * secRate;
  const concreteCost = totalConcreteCy * concRate;
  const erectionCost = totalSteelTons * erectRate;
  const totalCost = primaryCost + secondaryCost + concreteCost + erectionCost;
  const costPerSqFt = totalCost / m.area;

  // Structured BOM rows for Table & CSV Export
  const rows = [
    { cat: 'primary', catLabel: 'Primary', item: `Truss Top Chords (HSS ${state.s4Top})`, qty: `${Math.round(topChordLf).toLocaleString()} LF`, unit: `${topPlf.toFixed(2)} plf`, total: `${Math.round(topChordLbs).toLocaleString()} lb`, cost: (topChordLbs / 2000) * primRate },
    { cat: 'primary', catLabel: 'Primary', item: `Truss Bottom Chords (HSS ${state.s4Bot})`, qty: `${Math.round(botChordLf).toLocaleString()} LF`, unit: `${botPlf.toFixed(2)} plf`, total: `${Math.round(botChordLbs).toLocaleString()} lb`, cost: (botChordLbs / 2000) * primRate },
    { cat: 'primary', catLabel: 'Primary', item: `Truss Webs — Vert & Diag (HSS ${state.s4Web})`, qty: `${Math.round(webLf).toLocaleString()} LF`, unit: `${webPlf.toFixed(2)} plf`, total: `${Math.round(webLbs).toLocaleString()} lb`, cost: (webLbs / 2000) * primRate },
    { cat: 'primary', catLabel: 'Primary', item: `Perimeter Columns (${s5.col.name}, A992)`, qty: `${colCount} ea (${Math.round(colLf)} LF)`, unit: `${colPlf.toFixed(1)} plf`, total: `${Math.round(colLbs).toLocaleString()} lb`, cost: (colLbs / 2000) * primRate },
    { cat: 'secondary', catLabel: 'Secondary', item: `Roof Z-Purlins (${c3.sec.name}, ${state.s3Cont === 'continuous' ? "3.5' Lap" : 'Simple'})`, qty: `${Math.round(purlinLf).toLocaleString()} LF`, unit: `${c3.sec.wt.toFixed(1)} plf`, total: `${Math.round(purlinLbs).toLocaleString()} lb`, cost: (purlinLbs / 2000) * secRate },
    { cat: 'secondary', catLabel: 'Secondary', item: `Wall Girts (Z8×14ga, ${girtLines} Lines) & Eave Struts`, qty: `${Math.round(girtLf + eaveStrutLf).toLocaleString()} LF`, unit: `4.2–6.2 plf`, total: `${Math.round(girtLbs + eaveStrutLbs).toLocaleString()} lb`, cost: ((girtLbs + eaveStrutLbs) / 2000) * secRate },
    { cat: 'misc', catLabel: 'Misc Steel', item: `X-Bracing (${s5.rod.name}), Plates, Clips & Welds`, qty: `${Math.round(rodLf)} LF + ${colCount} Sets`, unit: `8% + Hardware`, total: `${Math.round(miscLbs).toLocaleString()} lb`, cost: (miscLbs / 2000) * primRate },
    { cat: 'concrete', catLabel: 'Concrete', item: `Spread Footings (${s5.B.toFixed(1)}'×${s5.B.toFixed(1)}'×1.5') & Piers`, qty: `${colCount} Footings`, unit: `${(footingFt3Each / 27).toFixed(2)} CY/ea`, total: `${footingCy.toFixed(1)} CY`, cost: footingCy * concRate }
  ];
  if (state.s7IncludeSlab) {
    rows.push({
      cat: 'concrete', catLabel: 'Concrete', item: `6" Reinforced Slab-on-Grade (4,000 psi + #4 Mat)`, qty: `${m.area.toLocaleString()} ft²`, unit: `0.5 ft + 5%`, total: `${slabCy.toFixed(1)} CY`, cost: slabCy * concRate
    });
  }
  rows.push({
    cat: 'labor', catLabel: 'Erection', item: `Crane Rental, Ironworker Crew & Torque QA`, qty: `${totalSteelTons.toFixed(2)} Tons`, unit: `$${Math.round(erectRate).toLocaleString()}/ton`, total: `Field Labor`, cost: erectionCost
  });

  return {
    m, primRate, secRate, concRate, erectRate,
    trussLbs, colLbs, miscLbs, primaryLbs, primaryTons,
    purlinLbs, girtLbs: girtLbs + eaveStrutLbs, secondaryLbs, secondaryTons,
    totalSteelLbs, totalSteelTons, steelPsf,
    footingCy, slabCy, totalConcreteCy, rebarLbs,
    primaryCost, secondaryCost, concreteCost, erectionCost, totalCost, costPerSqFt,
    rows
  };
}

function drawStage7Charts() {
  const s7 = computeStage7();
  const prep = prepCanvas('s7-chart-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  // LEFT HALF: Steel Tonnage Breakdown Horizontal Bar Chart
  const leftW = w * 0.50;
  const padL = 22;
  const topY = 26;

  ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('STEEL TONNAGE BY SYSTEM (LBS & TONS)', padL, topY);

  const bars = [
    { label: 'HSS Roof Trusses', lbs: s7.trussLbs, color: '#38bdf8' },
    { label: 'Z-Purlins & Wall Girts', lbs: s7.secondaryLbs, color: '#10b981' },
    { label: 'Perimeter W-Columns', lbs: s7.colLbs, color: '#818cf8' },
    { label: 'Bracing, Plates & Misc', lbs: s7.miscLbs, color: '#f59e0b' }
  ];
  const maxLbs = Math.max(...bars.map(b => b.lbs), 1);
  const barAreaW = leftW - padL - 120;
  const rowGap = Math.min(36, (h - 85) / 4.2);

  bars.forEach((b, i) => {
    const y = topY + 22 + i * rowGap;
    const bw = (b.lbs / maxLbs) * barAreaW;
    const pct = (b.lbs / s7.totalSteelLbs) * 100;

    ctx.fillStyle = '#cbd5e1'; ctx.font = '600 10.5px "Inter", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(b.label, padL, y);

    ctx.fillStyle = 'rgba(30, 41, 59, 0.75)';
    ctx.fillRect(padL, y + 5, barAreaW, 11);
    ctx.fillStyle = b.color;
    ctx.fillRect(padL, y + 5, Math.max(4, bw), 11);

    ctx.fillStyle = '#f1f5f9'; ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`${(b.lbs / 2000).toFixed(2)}t (${pct.toFixed(0)}%)`, padL + barAreaW + 8, y + 14);
  });

  // Steel Intensity Benchmark Footer on Left Half
  const footY = h - 18;
  ctx.fillStyle = '#94a3b8'; ctx.font = '600 10px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
  ctx.fillText(`Rebar Est: ${Math.round(s7.rebarLbs).toLocaleString()} lbs • US Industrial Norm: 4.5–7.5 lbs/ft²`, padL, footY);

  // RIGHT HALF: Commercial Cost Breakdown Donut Chart
  const donutCx = w * 0.66;
  const donutCy = h * 0.54;
  const outerR = Math.min(h * 0.36, w * 0.13);
  const innerR = outerR * 0.60;

  ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('STRUCTURAL SHELL COST SHARE', w * 0.54, topY);

  const slices = [
    { label: 'Primary Steel', val: s7.primaryCost, color: '#38bdf8' },
    { label: 'Secondary Steel', val: s7.secondaryCost, color: '#10b981' },
    { label: 'Concrete & Rebar', val: s7.concreteCost, color: '#94a3b8' },
    { label: 'Crane & Erection', val: s7.erectionCost, color: '#a855f7' }
  ];

  let startAng = -Math.PI / 2;
  slices.forEach(sl => {
    const frac = sl.val / Math.max(1, s7.totalCost);
    const sweep = frac * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(donutCx, donutCy, outerR, startAng, startAng + sweep);
    ctx.arc(donutCx, donutCy, innerR, startAng + sweep, startAng, true);
    ctx.closePath();
    ctx.fillStyle = sl.color;
    ctx.fill();
    startAng += sweep;
  });

  // Center Total Callout inside Donut
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1f5f9'; ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText(`$${Math.round(s7.totalCost / 1000)}k`, donutCx, donutCy - 1);
  ctx.fillStyle = '#fbbf24'; ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.fillText(`$${s7.costPerSqFt.toFixed(2)}/ft²`, donutCx, donutCy + 13);

  // Donut Legend on Far Right
  const legX = donutCx + outerR + 18;
  slices.forEach((sl, i) => {
    const ly = donutCy - 36 + i * 24;
    const pct = Math.round((sl.val / Math.max(1, s7.totalCost)) * 100);
    ctx.fillStyle = sl.color;
    ctx.fillRect(legX, ly - 8, 9, 9);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbd5e1'; ctx.font = '600 10px "Inter", sans-serif';
    ctx.fillText(sl.label, legX + 14, ly);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillText(`$${Math.round(sl.val).toLocaleString()} (${pct}%)`, legX + 14, ly + 11);
  });
}

function exportBomCsv() {
  const s7 = computeStage7();
  const header = ['Category', 'Item & Specification', 'Quantity', 'Unit Weight/Vol', 'Total Quantity', 'Estimated Cost (USD)'];
  const lines = [header.join(',')];
  s7.rows.forEach(r => {
    lines.push([
      `"${r.catLabel}"`,
      `"${r.item.replace(/"/g, '""')}"`,
      `"${r.qty}"`,
      `"${r.unit}"`,
      `"${r.total}"`,
      r.cost.toFixed(2)
    ].join(','));
  });
  lines.push(`"TOTAL","${state.span}ft x ${s7.m.length}ft Warehouse (${s7.m.area} sq ft)","${s7.totalSteelTons.toFixed(2)} Tons Steel","${s7.totalConcreteCy.toFixed(1)} CY Concrete","${s7.steelPsf.toFixed(2)} lbs/sq ft",${s7.totalCost.toFixed(2)}`);

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `StructLab_BOM_${state.span}x${s7.m.length}_Warehouse.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}


// ============================================================
// EXPORTABLE MASTER ENGINEERING CALCULATION REPORT (PRINT/PDF)
// ============================================================
function exportCalculationReport() {
  const m = getMetrics();
  const c3 = computeStage3();
  const s4 = computeStage4();
  const s5 = computeStage5();
  const s6 = computeStage6();
  const s7 = computeStage7();
  const win = window.open('', '_blank', 'width=920,height=780');
  if (!win) return;

  const badge = ok => `<span style="padding:2px 8px;border-radius:4px;font-weight:700;font-size:11px;background:${ok ? '#dcfce7' : '#fee2e2'};color:${ok ? '#166534' : '#991b1b'};">${ok ? 'PASS' : 'FAIL'}</span>`;

  win.document.write(`<!DOCTYPE html>
<html><head><title>StructLab Engineering Calculation Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; padding: 32px; max-width: 860px; margin: 0 auto; line-height: 1.5; }
  h1 { font-size: 20px; border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 6px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #0369a1; margin: 22px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  .meta { font-size: 12px; color: #475569; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 6px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  th { background: #f1f5f9; font-weight: 600; }
  .mono { font-family: ui-monospace, Menlo, monospace; }
  .print-btn { float: right; background: #0284c7; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
  @media print { .print-btn { display: none; } }
</style></head><body>
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  <h1>StructLab — Warehouse Structural Calculation Package</h1>
  <div class="meta">Building: <strong>${state.span}' Span &times; ${m.length}' Length &times; ${state.clearHeight}' Clear Height</strong> (${m.area.toLocaleString()} ft&sup2;) &bull; Governing Codes: IBC / ASCE 7 / AISI S100 / AISC 360-16 / ACI 318</div>

  <h2>Stage 1 &amp; 2 — Geometry &amp; Design Loads</h2>
  <table>
    <tr><th>Parameter</th><th>Value</th><th>Basis</th></tr>
    <tr><td>Structural Grid</td><td class="mono">${state.bays} Bays @ ${state.baySpacing}' (${m.frameCount} Frames)</td><td>Interior Trib = ${state.baySpacing}', Endwall = ${state.baySpacing / 2}'</td></tr>
    <tr><td>Roof Geometry</td><td class="mono">${state.pitch}:12 Pitch &bull; Eave ${m.eaveDepth}' &rarr; Ridge ${m.peakDepth}'</td><td>${m.purlinLines} Purlin Lines @ ${state.purlinSpacing}' O.C.</td></tr>
    <tr><td>Purlin Gravity Load</td><td class="mono">${c3.wPlf.toFixed(1)} plf (${c3.psf.toFixed(1)} psf)</td><td>Dead (5.5 psf) + Unreduced Live (20 psf)</td></tr>
    <tr><td>Truss Gravity Load</td><td class="mono">${(s4.wKlf * 1000).toFixed(0)} plf (${s4.totalLoadKips.toFixed(1)} kips total)</td><td>Dead (9.0 psf) + Reduced Live (12.0 psf, ASCE 7)</td></tr>
  </table>

  <h2>Stage 3 — Secondary Framing (AISI S100 / IBC)</h2>
  <table>
    <tr><th>Member</th><th>Demand</th><th>Allowable</th><th>Status</th></tr>
    <tr><td>${c3.sec.name} (${c3.isCont ? "3.5' Lapped" : 'Simple'}) — Bending</td><td class="mono">${c3.fb.toFixed(1)} ksi (M+ = ${c3.mPos.toFixed(2)} kip-ft)</td><td class="mono">30.0 ksi (Gr. 50)</td><td>${badge(c3.stressPass)}</td></tr>
    <tr><td>${c3.sec.name} — Deflection</td><td class="mono">${c3.defl.toFixed(2)}" (L/${c3.lOver})</td><td class="mono">${c3.activeLimit.toFixed(2)}" (IBC L/240)</td><td>${badge(c3.deflPass)}</td></tr>
  </table>

  <h2>Stage 4 — Primary Steel Truss (AISC 360-16)</h2>
  <table>
    <tr><th>Component</th><th>Selected Section</th><th>Demand / Capacity</th><th>Status</th></tr>
    <tr><td>Top Chord (Buckling E3)</td><td class="mono">${s4.topSec.name}</td><td class="mono">${Math.abs(s4.topForce).toFixed(1)}k / ${s4.topCap.toFixed(1)}k (KL/r=${s4.topKLr.toFixed(1)})</td><td>${badge(s4.topUtil <= 1)}</td></tr>
    <tr><td>Bottom Chord (Yield D2)</td><td class="mono">${s4.botSec.name}</td><td class="mono">${s4.botForceMag.toFixed(1)}k / ${s4.botCap.toFixed(1)}k (${state.s4Braced ? "Braced @ 15'" : 'Unbraced'})</td><td>${badge(s4.botUtil <= 1 && !s4.upliftBucklingFail)}</td></tr>
    <tr><td>Web Diagonals (Shear)</td><td class="mono">${s4.webSec.name}</td><td class="mono">${s4.endDiagMag.toFixed(1)}k / ${s4.webSec.cap.toFixed(1)}k</td><td>${badge(s4.webUtil <= 1)}</td></tr>
  </table>

  <h2>Stage 5 — Columns, Lateral Bracing &amp; Foundations (AISC Ch. H &amp; ACI 318)</h2>
  <table>
    <tr><th>Component</th><th>Selected Member</th><th>Demand / Limit</th><th>Status</th></tr>
    <tr><td>Perimeter Column Interaction</td><td class="mono">${s5.col.name} (A992)</td><td class="mono">P/Pa + M/Ma = ${(s5.interRatio * 100).toFixed(0)}% &le; 100%</td><td>${badge(s5.interRatio <= 1)}</td></tr>
    <tr><td>Column Lateral Wind Drift</td><td class="mono">${s5.col.name}</td><td class="mono">&Delta; = ${s5.driftIn.toFixed(2)}" &le; ${s5.driftLimit.toFixed(2)}" (H/${state.s5DriftLim} @ 0.42W)</td><td>${badge(s5.driftRatio <= 1)}</td></tr>
    <tr><td>Longitudinal X-Bracing</td><td class="mono">${s5.rod.name} (${s5.rodGov})</td><td class="mono">T = ${s5.tRod.toFixed(1)}k / ${s5.rod.cap.toFixed(1)}k</td><td>${badge(s5.rodRatio <= 1)}</td></tr>
    <tr><td>Spread Footing Bearing &amp; ACI Shear</td><td class="mono">${s5.B.toFixed(1)}' &times; ${s5.B.toFixed(1)}' &times; 1.5'</td><td class="mono">${Math.round(s5.qActualPsf).toLocaleString()} psf &le; ${state.s5SoilQa.toLocaleString()} psf &bull; Shear ${(s5.footShearRatio * 100).toFixed(0)}%</td><td>${badge(s5.soilRatio <= 1 && s5.footShearRatio <= 1)}</td></tr>
    <tr><td>Wind Uplift Ballast &amp; Anchors</td><td class="mono">(4) 3/4"&oslash; F1554 (OSHA)</td><td class="mono">0.6D ${s5.upliftResist.toFixed(1)}k / ${s5.stormUpliftKips.toFixed(1)}k (SF ${s5.upliftSF.toFixed(2)}&times;) &bull; Anch ${(s5.anchorRatio * 100).toFixed(0)}%</td><td>${badge(s5.upliftSF >= 1.0 && s5.anchorRatio <= 1.0)}</td></tr>
  </table>

  <h2>Stage 6 — Steel Connections &amp; Joint Detailing (AISC 360-16 Ch. J &amp; K)</h2>
  <table>
    <tr><th>Joint / Detail</th><th>Specification</th><th>Demand / Capacity</th><th>Status</th></tr>
    <tr><td>HSS Web Fillet Weld</td><td class="mono">${s6.weldSizeFrac} E70XX (All Around)</td><td class="mono">${s6.weldDemandUnit.toFixed(2)} k/in / ${s6.weldUnitCap.toFixed(2)} k/in (${(s6.weldRatio * 100).toFixed(0)}%)</td><td>${badge(s6.weldRatio <= 1)}</td></tr>
    <tr><td>HSS Chord Plastification (K2-1)</td><td class="mono">Chord Wall t = ${s6.chordT}" (&beta; = ${s6.beta.toFixed(2)})</td><td class="mono">${(s6.weldDemandUnit * s6.totalWeldLength).toFixed(1)}k / ${s6.Pn_plast_asd.toFixed(1)}k (${(s6.plastRatio * 100).toFixed(0)}%)</td><td>${badge(s6.plastRatio <= 1)}</td></tr>
    <tr><td>HSS Punching Shear (K2-2)</td><td class="mono">Perimeter L = ${s6.totalWeldLength.toFixed(1)}"</td><td class="mono">${s6.shearDemandKsi.toFixed(1)} ksi / ${s6.shearCapKsi.toFixed(1)} ksi (${(s6.punchRatio * 100).toFixed(0)}%)</td><td>${badge(s6.punchRatio <= 1)}</td></tr>
    <tr><td>Truss-to-Column Seating (J3.7)</td><td class="mono">(4) ${s6.bolt.name} + ${s6.bolt.slotL} Slot</td><td class="mono">T = ${s6.boltTensDemand.toFixed(1)}k, V = ${s6.boltShearDemand.toFixed(1)}k (${(s6.boltRatio * 100).toFixed(0)}%)</td><td>${badge(s6.boltRatio <= 1)}</td></tr>
    <tr><td>Column Cap Plate Bending</td><td class="mono">${s6.capThk.toFixed(2)}" A36 Stiffened</td><td class="mono">M = ${s6.M_cap.toFixed(1)} k-in (${(s6.capRatio * 100).toFixed(0)}% Util)</td><td>${badge(s6.capRatio <= 1)}</td></tr>
  </table>

  <h2>Stage 7 — Bill of Materials (BOM), Steel Tonnage &amp; Cost Take-Off</h2>
  <table>
    <tr><th>Category</th><th>Scope / Summary</th><th>Quantity</th><th>Est. Cost (USD)</th></tr>
    <tr><td>Primary Structural Steel</td><td>HSS Trusses, W-Columns, Bracing &amp; Plates</td><td class="mono">${s7.primaryTons.toFixed(2)} Tons (${Math.round(s7.primaryLbs).toLocaleString()} lb)</td><td class="mono">$${Math.round(s7.primaryCost).toLocaleString()}</td></tr>
    <tr><td>Secondary Cold-Formed Steel</td><td>Z-Purlins, Wall Girts &amp; Eave Struts</td><td class="mono">${s7.secondaryTons.toFixed(2)} Tons (${Math.round(s7.secondaryLbs).toLocaleString()} lb)</td><td class="mono">$${Math.round(s7.secondaryCost).toLocaleString()}</td></tr>
    <tr><td>Concrete &amp; Reinforcing Steel</td><td>Footings, Piers${state.s7IncludeSlab ? ' &amp; 6" Slab-on-Grade' : ''} (~${Math.round(s7.rebarLbs).toLocaleString()} lb Rebar)</td><td class="mono">${s7.totalConcreteCy.toFixed(1)} CY</td><td class="mono">$${Math.round(s7.concreteCost).toLocaleString()}</td></tr>
    <tr><td>Field Erection &amp; Crane</td><td>Ironworker Crew, Rigging &amp; Bolt Torque</td><td class="mono">${s7.totalSteelTons.toFixed(2)} Tons Steel</td><td class="mono">$${Math.round(s7.erectionCost).toLocaleString()}</td></tr>
    <tr><th colspan="2">TOTAL STRUCTURAL SHELL (${s7.steelPsf.toFixed(2)} lbs/ft&sup2; Steel Intensity)</th><th class="mono">$${s7.costPerSqFt.toFixed(2)} / ft&sup2;</th><th class="mono">$${Math.round(s7.totalCost).toLocaleString()}</th></tr>
  </table>
</body></html>`);
  win.document.close();
}

