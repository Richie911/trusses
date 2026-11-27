/**
 * StructLab — Warehouse Structural Studio
 * Interactive parametric 3D & 2D CAD visualizer for American-standard warehouses.
 */

const state = {
  activeTab: '3d',
  span: 60,           // ft (building width)
  bays: 4,            // count
  baySpacing: 25,     // ft (20, 25, 30)
  clearHeight: 20,    // ft
  pitch: 1,           // rise per 12 run (1:12, 2:12, 3:12)
  purlinDepth: 9.5,   // inches (8, 9.5, 10, 12)
  purlinSpacing: 5,   // ft on-center across span
  selectedFrame: 2,   // 1-indexed frame
  loadCase: 'gravity',// 'gravity' | 'uplift' | 'snow' | 'drift'
  // StructLab v2: Multi-Truss, Monitor Lean-Tos, Snow & Per-Frame Overrides
  trussType: 'pratt', // 'pratt' | 'howe' | 'warren' | 'scissor' | 'monoslope'
  leanLeft: false,
  leanRight: false,
  leanWidth: 20,      // ft (15, 20, 25)
  leanEaveH: 13,      // ft
  snowPg: 35,         // psf ground snow load (ASCE 7 Ch. 7)
  collateralPsf: 3,   // psf hanging fittings, MEP, lights, sprinklers, solar (Dc)
  roofLivePsf: 20,    // psf unreduced roof live load (Lr0, IBC/ASCE 7 §4.8)
  windSpeedMph: 115,  // mph basic ultimate wind speed (ASCE 7-16 Exp C)
  frameRtuLoads: {},  // { [frameNum]: kips } per-frame mid-span point load
  // Stage 3: Secondary Framing (Purlins & Girts)
  s3Mode: 'purlin',      // 'purlin' | 'girt'
  s3Cont: 'continuous',  // 'continuous' | 'simple'
  // Stage 4: Primary Truss (AISC 360-16)
  s4Top: '4x4x1/4',
  s4Bot: '4x4x3/16',
  s4Web: '2.5x2.5x3/16',
  s4Braced: false,
  hoveredTrussMember: null,
  // Stage 5: Columns, X-Bracing & Foundations
  s5Col: 'W12x26',
  s5Rod: '7/8',
  s5SoilQa: 2500,     // psf
  s5FootB: 4.0,       // ft (B x B square footing, 1.5' thick)
  // Stage 6: Connections & Joint Detailing (AISC Ch. J & K)
  s6JointMode: 'truss-node', // 'truss-node' | 'col-cap' | 'purlin-clip'
  s6WeldSize: 0.1875,        // inches (3/16" = 0.1875)
  s6BoltDia: '3/4',          // inches ('5/8', '3/4', '7/8')
  s6CapThk: 0.75,            // inches (1/2"=0.5, 3/4"=0.75, 1.0"=1.0)
  // Stage 7: Bill of Materials (BOM), Steel Tonnage & Cost Take-Off
  s7RegionMult: 1.0,         // 0.90 Midwest, 1.00 US Avg, 1.25 Coastal
  s7PrimRate: 3800,          // $/ton fabricated primary steel
  s7SecRate: 2600,           // $/ton secondary cold-formed steel
  s7ConcRate: 285,           // $/CY ready-mix + rebar + placement
  s7ErectRate: 1050,         // $/ton crane + ironworker crew
  s7IncludeSlab: true,       // include 6" reinforced slab-on-grade
  // Stage 8: 2D DXF / CAD Blueprint Exporting
  s8Sheet: 'S-101',          // 'S-101' | 'S-201' | 'S-301'
  s8Units: 'ft',             // 'ft' | 'in'
  s8ShowGrid: true,
  s8ShowDims: true,
  s8ShowTitle: true,
  // Stage 9: Building Dept Permitting & IBC Ch. 17 Special Inspections
  s9Code: '2021',            // '2021' | '2024'
  s9Risk: 'II',              // 'II' | 'III'
  s9Sdc: 'B',                // 'B' | 'C' | 'D'
  s9Seal: 'PE',              // 'PE' | 'SE'
  s9AiscCert: true,          // AISC Certified Fabricator waiver (IBC 1704.2.5.1)
  s9Checks: {
    geotech: true,
    calcBook: true,
    drawings: true,
    oshaPlan: true,
    specialInsp: true,
    planFees: true
  },
  layers: {
    trusses: true,
    purlins: true,
    bracing: true,
    roof: true,
    trib: false,
    slab: true
  }
};

// AISI S100 Cold-Formed 14-Gauge Z-Section Catalog (Grade 50: Fy = 50 ksi, Fb = 30 ksi)
const Z_CATALOG = {
  '8':   { name: 'Z8 × 14ga',   d: 8.0,  Ix: 13.0, Sx: 3.20, wt: 4.2 },
  '9.5': { name: 'Z9.5 × 14ga', d: 9.5,  Ix: 22.8, Sx: 4.85, wt: 4.8 },
  '10':  { name: 'Z10 × 14ga',  d: 10.0, Ix: 26.5, Sx: 5.30, wt: 5.1 },
  '12':  { name: 'Z12 × 14ga',  d: 12.0, Ix: 42.0, Sx: 7.00, wt: 6.2 }
};

// Primary Steel Linear Weights (plf) — shared by Self-Weight Load Engine & Stage 7 BOM
const HSS_PLF = {
  '4x4x1/4': 12.21, '4x4x3/16': 9.42, '5x5x3/16': 11.97,
  '3x3x3/16': 6.87, '2.5x2.5x3/16': 5.59, '3x3x1/8': 4.75
};
const COL_PLF = { 'W12x26': 26.0, 'W10x33': 33.0, 'W8x24': 24.0 };
const ROD_PLF = { '5/8': 1.04, '3/4': 1.50, '7/8': 2.04, '1': 2.67 };

// AISC 360-16 Eq. E3-2 / E3-3 Flexural Buckling Allowable Axial Capacity (ASD, Omega = 1.67)
function calcAiscCompCap(Ag, r, unbracedIn, Fy = 50) {
  const KLr = unbracedIn / Math.max(0.1, r);
  const E = 29000;
  const Fe = (Math.PI * Math.PI * E) / (KLr * KLr);
  const Fcr = KLr <= 4.71 * Math.sqrt(E / Fy)
    ? Math.pow(0.658, Fy / Fe) * Fy
    : 0.877 * Fe;
  return { KLr, Fcr, cap: (Fcr / 1.67) * Ag };
}

// Unified ASCE 7-16 Design Load Engine (feeds Stages 3, 4, 5 & 6)
function computeRoofLoads(purlinSecOverride, tribOverride) {
  const purlinSec = purlinSecOverride || Z_CATALOG[String(state.purlinDepth)] || Z_CATALOG['9.5'];
  const s = state.purlinSpacing;
  const Lbay = state.baySpacing;
  const trib = tribOverride !== undefined ? tribOverride : Lbay;

  // 1. Permanent Structural Dead Loads (psf)
  const roofingPsf = 2.0; // 24ga PBR roof panel + fasteners + 4" blanket insulation
  const purlinSelfPsf = purlinSec.wt / s; // actual Z-purlin self-weight (psf)
  const dPurlinStruct = roofingPsf + purlinSelfPsf;

  // Estimate actual truss self-weight (psf) from selected HSS chords & webs
  const topPlf = HSS_PLF[state.s4Top] || 12.21;
  const botPlf = HSS_PLF[state.s4Bot] || 9.42;
  const webPlf = HSS_PLF[state.s4Web] || 5.59;
  const trussWeightPerFtSpan = topPlf * 1.02 + botPlf + webPlf * 1.45;
  const trussSelfPsf = trussWeightPerFtSpan / Math.max(10, Lbay);
  const dTrussStruct = dPurlinStruct + trussSelfPsf + 0.5; // +0.5 psf bracing/clips

  // Collateral Dead Load (Dc): hanging fittings, lights, sprinklers, MEP, solar
  const Dc = state.collateralPsf;
  const dPurlinTotal = dPurlinStruct + Dc;
  const dTrussTotal = dTrussStruct + Dc;

  // 2. ASCE 7 §4.8 Roof Live Load Reduction: Lr = Lr0 * R1 * R2 (>= 12 psf)
  const Lr0 = state.roofLivePsf;
  const calcR1 = (At) => At <= 200 ? 1.0 : (At >= 600 ? 0.6 : 1.2 - 0.001 * At);
  const R2 = state.pitch <= 4 ? 1.0 : Math.max(0.6, 1.2 - 0.05 * state.pitch);

  const AtPurlin = s * Lbay;
  const LrPurlin = Math.max(12, Lr0 * calcR1(AtPurlin) * R2);

  const AtTruss = state.span * trib;
  const LrTruss = Math.max(12, Lr0 * calcR1(AtTruss) * R2);

  // 3. ASCE 7 Ch. 7 Snow Load: pf = 0.7 * Ce * Ct * Is * pg
  const pfSnow = 0.7 * state.snowPg;

  // 4. ASCE 7-16 Wind Pressures (Exposure C, Kz=0.90, Kd=0.85, ASD 0.6W)
  const V = state.windSpeedMph;
  const qh = 0.00256 * 0.90 * 1.0 * 0.85 * V * V; // psf ultimate velocity pressure
  const windGirtPsf = 0.6 * qh * 1.40;    // C&C wall girt pressure (ASD)
  const windColPsf = 0.6 * qh * 1.05;     // MWFRS sidewall column pressure (ASD)
  const windEndPsf = 0.6 * qh * 0.90;     // MWFRS endwall longitudinal shear (ASD)
  const windUpliftPsf = -0.6 * qh * 0.62; // MWFRS full-span roof suction (ASCE 7 Fig. 28.3-1, ASD)

  // ASCE 7 §2.4.1 Uplift Combination: 0.6D_struct + 0.6W (Collateral Dc EXCLUDED from stabilizing weight!)
  const netUpliftPsf = 0.6 * dTrussStruct + windUpliftPsf;

  // Governing Gravity Loads (D + max(Lr, S))
  const purlinGovLiveOrSnow = Math.max(LrPurlin, pfSnow);
  const purlinGovLabel = pfSnow > LrPurlin ? 'D + S' : 'D + Lr';
  const purlinTotalPsf = dPurlinTotal + purlinGovLiveOrSnow;

  const trussGravityPsf = dTrussTotal + LrTruss;
  const trussSnowPsf = dTrussTotal + pfSnow;
  const trussGovGravityPsf = Math.max(trussGravityPsf, trussSnowPsf);

  return {
    roofingPsf, purlinSelfPsf, trussSelfPsf,
    dPurlinStruct, dTrussStruct, Dc, dPurlinTotal, dTrussTotal,
    Lr0, LrPurlin, LrTruss, AtPurlin, AtTruss, pfSnow,
    V, qh, windGirtPsf, windColPsf, windEndPsf, windUpliftPsf, netUpliftPsf,
    purlinGovLiveOrSnow, purlinGovLabel, purlinTotalPsf,
    trussGravityPsf, trussSnowPsf, trussGovGravityPsf
  };
}

function computeStage3(depthOverride) {
  const depthKey = String(depthOverride !== undefined ? depthOverride : state.purlinDepth);
  const sec = Z_CATALOG[depthKey] || Z_CATALOG['9.5'];
  const L = state.baySpacing; // ft (15..35)
  const s = state.purlinSpacing; // ft (4, 5, 6)
  const isGirt = state.s3Mode === 'girt';
  const isCont = state.s3Cont === 'continuous';

  const loads = computeRoofLoads(sec);
  // Roof Purlin governs by max(D + Dc + Lr, D + Dc + S); Wall Girt governs by ASCE 7 C&C Wind
  const psf = isGirt ? loads.windGirtPsf : loads.purlinTotalPsf;
  const govCase = isGirt ? `0.6W (${loads.V} mph)` : loads.purlinGovLabel;
  const wPlf = psf * s; // lb/ft
  const wIn = wPlf / 12; // lb/in
  const Lin = L * 12;    // in
  const E = 29500000;    // psi
  const Fb = 30.0;       // ksi (0.60 * 50 ksi)

  // Bending Moments (kip-ft)
  const mPos = isCont ? (wPlf * L * L) / 12000 : (wPlf * L * L) / 8000;
  const mNeg = isCont ? (wPlf * L * L) / 10000 : 0;

  // Bending Stress (ksi)
  const fb = (mPos * 12) / sec.Sx;
  const stressRatio = fb / Fb;

  // Deflection (inches) using AISI S100 effective Ix (~0.855 * Ix for thin 14ga flanges)
  const Ieff = sec.Ix * 0.855;
  const defl = isCont
    ? (wIn * Math.pow(Lin, 4)) / (185 * E * Ieff)
    : (5 * wIn * Math.pow(Lin, 4)) / (384 * E * Ieff);

  // IBC Table 1604.3 Limits
  const lim240 = Lin / 240;
  const lim180 = Lin / 180;
  const activeLimit = isGirt ? lim180 : lim240;
  const deflRatio = defl / activeLimit;
  const lOver = Math.round(Lin / Math.max(0.01, defl));

  return {
    sec, L, s, isGirt, isCont, psf, govCase, loads, wPlf,
    mPos, mNeg, fb, Fb, stressRatio,
    defl, lim240, lim180, activeLimit, deflRatio, lOver,
    stressPass: stressRatio <= 1.0,
    deflPass: deflRatio <= 1.0
  };
}

// Derived structural geometry helpers
function getMetrics() {
  const length = state.bays * state.baySpacing;
  const frameCount = state.bays + 1;
  const interiorCount = Math.max(0, frameCount - 2);
  const halfSpan = state.span / 2;
  const roofRise = state.trussType === 'monoslope'
    ? (state.span * state.pitch) / 12
    : (halfSpan * state.pitch) / 12;
  const eaveDepth = Math.max(2.0, +(state.span / 24).toFixed(1));
  const peakDepth = +(eaveDepth + roofRise).toFixed(2);
  const panels = Math.max(6, Math.round(state.span / state.purlinSpacing / 2) * 2);
  const purlinLines = panels + 1;
  const leanSpanTotal = (state.leanLeft ? state.leanWidth : 0) + (state.leanRight ? state.leanWidth : 0);
  const totalSpan = state.span + leanSpanTotal;
  const area = totalSpan * length;
  return { length, frameCount, interiorCount, halfSpan, roofRise, eaveDepth, peakDepth, panels, purlinLines, leanSpanTotal, totalSpan, area };
}

// AISC 360-16 Hollow Structural Section (HSS) Catalogs (ASTM A500 Gr C, Fy = 50 ksi)
const HSS_TOP = {
  '4x4x1/4':  { name: 'HSS 4×4×1/4',  Ag: 3.37, r: 1.51, cap: 96.0 },
  '4x4x3/16': { name: 'HSS 4×4×3/16', Ag: 2.58, r: 1.54, cap: 71.2 },
  '5x5x3/16': { name: 'HSS 5×5×3/16', Ag: 3.32, r: 1.95, cap: 104.5 }
};
const HSS_BOT = {
  '4x4x3/16': { name: 'HSS 4×4×3/16', Ag: 2.58, r: 1.54, tensCap: 77.4 },
  '4x4x1/4':  { name: 'HSS 4×4×1/4',  Ag: 3.37, r: 1.51, tensCap: 101.1 },
  '3x3x3/16': { name: 'HSS 3×3×3/16', Ag: 1.89, r: 1.13, tensCap: 56.7 }
};
const HSS_WEB = {
  '2.5x2.5x3/16': { name: 'HSS 2.5×2.5×3/16', Ag: 1.55, r: 0.937, cap: 32.0 },
  '3x3x1/8':      { name: 'HSS 3×3×1/8',      Ag: 1.34, r: 1.17,  cap: 26.5 }
};

// ============================================================
// TRUE 2D DIRECT STIFFNESS MATRIX (DSM) TRUSS FEA SOLVER
// Supports: Pratt, Howe, Warren, Scissor, Mono-Slope
// ============================================================
function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];
    const piv = M[col][col];
    if (Math.abs(piv) < 1e-12) continue;
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / piv;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) sum -= M[i][j] * x[j];
    x[i] = Math.abs(M[i][i]) > 1e-12 ? sum / M[i][i] : 0;
  }
  return x;
}

function getTrussNodeY(i, panels, m, type) {
  const frac = i / panels; // 0..1 across span
  const distFromCenter = Math.abs(frac - 0.5) * 2; // 0 at center, 1 at ends
  let topY, botY;
  if (type === 'monoslope') {
    topY = m.eaveDepth + (1 - frac) * m.roofRise;
    botY = 0;
  } else if (type === 'scissor') {
    topY = m.eaveDepth + (1 - distFromCenter) * (m.roofRise * 1.45);
    botY = (1 - distFromCenter) * (m.roofRise * 0.72);
  } else {
    topY = m.eaveDepth + (1 - distFromCenter) * m.roofRise;
    botY = 0;
  }
  return { topY, botY };
}

function solveTrussFEA(m, topSec, botSec, webSec, trib, nodeLoadsY, rtuMidKips) {
  const P = m.panels;
  const halfP = P / 2;
  const L = state.span;
  const dx = L / P;
  const type = state.trussType;

  // Build nodes: 0..P = Bottom Chord, (P+1)..(2P+1) = Top Chord
  const nodes = [];
  for (let i = 0; i <= P; i++) {
    const { botY } = getTrussNodeY(i, P, m, type);
    nodes.push({ x: i * dx, y: botY, isTop: false, idx: i });
  }
  for (let i = 0; i <= P; i++) {
    const { topY } = getTrussNodeY(i, P, m, type);
    nodes.push({ x: i * dx, y: topY, isTop: true, idx: i });
  }
  const botIdx = i => i;
  const topIdx = i => P + 1 + i;

  // Build members based on selected Truss Topology
  const members = [];
  const addMem = (id, kind, name, n1, n2, A) => members.push({ id, kind, name, n1, n2, A });

  for (let i = 0; i < P; i++) {
    addMem(`tc-${i}`, 'Top Chord', `Top Chord Panel ${i + 1}`, topIdx(i), topIdx(i + 1), topSec.Ag);
    addMem(`bc-${i}`, 'Bottom Chord', `Bottom Chord Panel ${i + 1}`, botIdx(i), botIdx(i + 1), botSec.Ag);
  }
  // End verticals (at supports 0 and P)
  addMem('vt-0', 'Web Vertical', 'End Post Left', botIdx(0), topIdx(0), webSec.Ag);
  addMem(`vt-${P}`, 'Web Vertical', 'End Post Right', botIdx(P), topIdx(P), webSec.Ag);

  if (type === 'warren') {
    // True Warren / Open-Web Joist: alternating diagonals, no interior verticals (except center if needed for stability)
    for (let i = 0; i < P; i++) {
      if (i % 2 === 0) addMem(`dg-${i}`, 'Web Diagonal', `Warren Diagonal ${i + 1}`, botIdx(i), topIdx(i + 1), webSec.Ag);
      else addMem(`dg-${i}`, 'Web Diagonal', `Warren Diagonal ${i + 1}`, topIdx(i), botIdx(i + 1), webSec.Ag);
    }
    // Add light verticals at every even interior node only to prevent mechanism at unloaded top nodes
    for (let i = 1; i < P; i++) {
      addMem(`vt-${i}`, 'Web Vertical', `Warren Stabilizer ${i}`, botIdx(i), topIdx(i), webSec.Ag * 0.65);
    }
  } else {
    // Pratt, Howe, Scissor, Mono-Slope
    for (let i = 1; i < P; i++) {
      addMem(`vt-${i}`, 'Web Vertical', `Web Vertical ${i}`, botIdx(i), topIdx(i), webSec.Ag);
    }
    for (let i = 0; i < P; i++) {
      const isLeft = i < halfP;
      let bToT;
      if (type === 'howe') {
        // Howe: diagonals slope UP toward center (/ / | \ \) -> compression under gravity, tension under uplift!
        bToT = !isLeft;
      } else if (type === 'monoslope') {
        // Mono-slope Pratt: diagonals slope down from high left to low right
        bToT = false;
      } else {
        // Pratt & Scissor: diagonals slope DOWN toward center (\ \ | / /) -> tension under gravity!
        bToT = isLeft;
      }
      if (bToT) addMem(`dg-${i}`, 'Web Diagonal', `Web Diagonal ${i + 1}`, botIdx(i), topIdx(i + 1), webSec.Ag);
      else addMem(`dg-${i}`, 'Web Diagonal', `Web Diagonal ${i + 1}`, topIdx(i), botIdx(i + 1), webSec.Ag);
    }
  }

  // Assemble Global Stiffness Matrix K (2*N x 2*N)
  const E = 29000; // ksi
  const nDof = nodes.length * 2;
  const K = Array.from({ length: nDof }, () => new Array(nDof).fill(0));
  const F = new Array(nDof).fill(0);

  members.forEach(mem => {
    const p1 = nodes[mem.n1], p2 = nodes[mem.n2];
    const dX = p2.x - p1.x, dY = p2.y - p1.y;
    const len = Math.hypot(dX, dY);
    mem.lenFt = len;
    const c = dX / len, s = dY / len;
    const kVal = (E * mem.A) / (len * 12); // kips/in
    const ke = [
      [ c*c,  c*s, -c*c, -c*s],
      [ c*s,  s*s, -c*s, -s*s],
      [-c*c, -c*s,  c*c,  c*s],
      [-c*s, -s*s,  c*s,  s*s]
    ];
    const dofs = [mem.n1 * 2, mem.n1 * 2 + 1, mem.n2 * 2, mem.n2 * 2 + 1];
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        K[dofs[r]][dofs[col]] += kVal * ke[r][col];
      }
    }
  });

  // Apply nodal vertical loads on top chord nodes (negative Y = downward gravity)
  for (let i = 0; i <= P; i++) {
    const tNode = topIdx(i);
    F[tNode * 2 + 1] += -nodeLoadsY[i];
  }
  // Apply optional per-frame localized point load (HVAC RTU / Hoist) at mid-span top node
  if (rtuMidKips > 0) {
    F[topIdx(halfP) * 2 + 1] += -rtuMidKips;
  }

  // Boundary conditions: Pin at left bottom (0: ux=0, uy=0), Roller at right bottom (P: uy=0)
  const fixedDofs = new Set([botIdx(0) * 2, botIdx(0) * 2 + 1, botIdx(P) * 2 + 1]);
  const freeDofs = [];
  for (let d = 0; d < nDof; d++) if (!fixedDofs.has(d)) freeDofs.push(d);

  const Kr = freeDofs.map(r => freeDofs.map(c => K[r][c]));
  const Fr = freeDofs.map(r => F[r]);
  const ur = solveLinearSystem(Kr, Fr);

  const u = new Array(nDof).fill(0);
  freeDofs.forEach((d, idx) => { u[d] = ur[idx]; });

  // Recover exact axial forces (+ = Tension, - = Compression)
  members.forEach(mem => {
    const p1 = nodes[mem.n1], p2 = nodes[mem.n2];
    const dX = p2.x - p1.x, dY = p2.y - p1.y;
    const len = mem.lenFt;
    const c = dX / len, s = dY / len;
    const kVal = (E * mem.A) / (len * 12);
    const du = (u[mem.n2 * 2] - u[mem.n1 * 2]) * c + (u[mem.n2 * 2 + 1] - u[mem.n1 * 2 + 1]) * s;
    mem.force = kVal * du; // kips (+ Tension, - Compression)
  });

  // Support reactions (vertical)
  let rLeft = 0, rRight = 0;
  for (let j = 0; j < nDof; j++) {
    rLeft += K[botIdx(0) * 2 + 1][j] * u[j];
    rRight += K[botIdx(P) * 2 + 1][j] * u[j];
  }
  rLeft -= F[botIdx(0) * 2 + 1];
  rRight -= F[botIdx(P) * 2 + 1];

  return { nodes, members, rLeft, rRight };
}

function computeStage4() {
  const m = getMetrics();
  const topSec = HSS_TOP[state.s4Top] || HSS_TOP['4x4x1/4'];
  const botSec = HSS_BOT[state.s4Bot] || HSS_BOT['4x4x3/16'];
  const webSec = HSS_WEB[state.s4Web] || HSS_WEB['2.5x2.5x3/16'];

  const isUplift = state.loadCase === 'uplift';
  const isGravity = !isUplift;
  const L = state.span;
  const fIdx = Math.min(state.selectedFrame, m.frameCount);
  const isEndwall = (fIdx === 1 || fIdx === m.frameCount);
  const trib = isEndwall ? state.baySpacing / 2 : state.baySpacing;
  const rtuKips = state.frameRtuLoads[fIdx] || 0;

  // Compute ASCE 7 Roof Design Pressures (psf) via unified load engine
  const loads = computeRoofLoads(undefined, trib);
  const pfSnow = loads.pfSnow;
  const driftPeakPsf = pfSnow > 0
    ? pfSnow + Math.min(65, 0.43 * Math.pow(L, 1 / 3) * Math.pow(state.snowPg + 10, 0.25) * 18)
    : 0;

  let psf = loads.trussGravityPsf; // D_struct + Dc + Lr(reduced)
  if (state.loadCase === 'uplift') psf = loads.netUpliftPsf; // 0.6*D_struct + 0.6W (Dc excluded!)
  else if (state.loadCase === 'snow') psf = loads.trussSnowPsf; // D_struct + Dc + pf
  else if (state.loadCase === 'drift') psf = loads.dTrussTotal + (pfSnow + driftPeakPsf) / 2;

  const panelLen = L / m.panels;
  const nodeLoadsY = [];
  for (let i = 0; i <= m.panels; i++) {
    const endFactor = (i === 0 || i === m.panels) ? 0.5 : 1.0;
    let localPsf = psf;
    if (state.loadCase === 'drift') {
      // Windward left half = balanced snow; Leeward right half = triangular ASCE 7 drift surcharge!
      const frac = i / m.panels;
      const surcharge = frac >= 0.5 ? (driftPeakPsf - pfSnow) * ((frac - 0.5) * 2) : 0;
      localPsf = loads.dTrussTotal + pfSnow + surcharge;
    }
    nodeLoadsY.push((localPsf * trib * panelLen * endFactor) / 1000); // kips
  }

  // Run True 2D Direct Stiffness FEA Solver
  const fea = solveTrussFEA(m, topSec, botSec, webSec, trib, nodeLoadsY, rtuKips);

  const wKlf = (psf * trib) / 1000;
  const totalLoadKips = nodeLoadsY.reduce((a, b) => a + b, 0) + rtuKips;
  const reactionKips = Math.max(Math.abs(fea.rLeft), Math.abs(fea.rRight)) * (isUplift ? -1 : 1);
  const panelLoadKips = nodeLoadsY[Math.floor(m.panels / 2)];

  // Extract governing peak forces from exact FEA solution
  const topMems = fea.members.filter(x => x.kind === 'Top Chord');
  const botMems = fea.members.filter(x => x.kind === 'Bottom Chord');
  const diagMems = fea.members.filter(x => x.kind === 'Web Diagonal');

  const peakTop = topMems.reduce((a, b) => Math.abs(b.force) > Math.abs(a.force) ? b : a, topMems[0]);
  const peakBot = botMems.reduce((a, b) => Math.abs(b.force) > Math.abs(a.force) ? b : a, botMems[0]);

  // Evaluate EVERY web diagonal against exact AISC E3 buckling (compression) or 0.6Fy*Ag (tension)
  const webTensCap = 0.60 * 50 * webSec.Ag;
  let peakDiag = diagMems[0];
  let webUtil = 0;
  let webCap = webTensCap;
  let webKLr = 0;
  diagMems.forEach(dm => {
    const comp = calcAiscCompCap(webSec.Ag, webSec.r, dm.lenFt * 12, 50);
    const cap = dm.force < 0 ? comp.cap : webTensCap;
    const u = Math.abs(dm.force) / Math.max(0.1, cap);
    if (u > webUtil) {
      webUtil = u;
      peakDiag = dm;
      webCap = cap;
      webKLr = comp.KLr;
    }
  });

  const topForce = peakTop.force;
  const botForce = peakBot.force;
  const topForceMag = Math.abs(topForce);
  const botForceMag = Math.abs(botForce);
  const endDiagForce = peakDiag.force;
  const endDiagMag = Math.abs(endDiagForce);
  const mMax = (Math.abs(wKlf) * L * L) / 8 + (rtuKips * L) / 4;

  // Top chord exact AISC E3 buckling (braced laterally by purlins at every panel point)
  const topComp = calcAiscCompCap(topSec.Ag, topSec.r, peakTop.lenFt * 12, 50);
  const topKLr = topComp.KLr;
  const topCap = topForce < 0 ? topComp.cap : (0.60 * 50 * topSec.Ag);
  const topUtil = topForceMag / Math.max(0.1, topCap);

  // Bottom chord capacity (Tension under Gravity/Snow; Buckling under Wind Uplift!)
  const botUnbracedFt = state.s4Braced ? 15.0 : L;
  const botComp = calcAiscCompCap(botSec.Ag, botSec.r, botUnbracedFt * 12, 50);
  const botKLr = botComp.KLr;
  const botCompCap = botComp.cap;
  const botCap = botForce < 0 ? botCompCap : botSec.tensCap;
  const botUtil = botForceMag / Math.max(0.1, botCap);
  const upliftBucklingFail = botForce < 0 && (botKLr > 200 || botUtil > 1.0);

  const overallPass = topUtil <= 1.0 && botUtil <= 1.0 && webUtil <= 1.0 && !upliftBucklingFail;

  return {
    topSec, botSec, webSec, isGravity, isUplift, L, trib, isEndwall, fIdx, rtuKips,
    loads, psf, pfSnow, driftPeakPsf, wKlf,
    totalLoadKips, reactionKips, panelLoadKips, mMax,
    topForce, botForce, topForceMag, botForceMag,
    peakDiag, endDiagForce, endDiagMag, webCap, webKLr,
    topKLr, topCap, topUtil,
    botUnbracedFt, botKLr, botCompCap, botCap, botUtil, upliftBucklingFail,
    webUtil, overallPass, fea, nodeLoadsY
  };
}

// AISC A992 Wide-Flange Columns & F1554 Gr.36 Bracing Rod Catalogs
const COL_CATALOG = {
  'W12x26': { name: 'W12 × 26', Ag: 7.65, Sx: 33.4, Ix: 204,  Pa: 145.0, Ma: 83.5 },
  'W10x33': { name: 'W10 × 33', Ag: 9.71, Sx: 35.0, Ix: 171,  Pa: 185.0, Ma: 87.5 },
  'W8x24':  { name: 'W8 × 24',  Ag: 7.08, Sx: 20.9, Ix: 82.7, Pa: 112.0, Ma: 52.3 }
};
const ROD_CATALOG = {
  '5/8': { name: '5/8"∅ Rod', cap: 9.2 },
  '3/4': { name: '3/4"∅ Rod', cap: 13.3 },
  '7/8': { name: '7/8"∅ Rod', cap: 18.0 },
  '1':   { name: '1"∅ Rod',   cap: 23.6 }
};

function computeStage5() {
  const m = getMetrics();
  const s4 = computeStage4();
  const col = COL_CATALOG[state.s5Col] || COL_CATALOG['W12x26'];
  const rod = ROD_CATALOG[state.s5Rod] || ROD_CATALOG['7/8'];

  const H = state.clearHeight; // ft
  const bay = state.baySpacing; // ft

  const loads = computeRoofLoads(undefined, bay);

  // 1. Column Axial + Strong-Axis Wind Bending (AISC Ch. H)
  // Always check governing downward gravity reaction (max of active gravity/snow/drift or D+max(Lr,S))
  const govGravityReact = (loads.trussGovGravityPsf * bay * (state.span / 2)) / 1000 + (s4.rtuKips / 2);
  const trussReact = s4.isGravity ? Math.max(Math.abs(s4.reactionKips), govGravityReact) : govGravityReact;
  const wallDead = (state.baySpacing * H * 3.5) / 1000; // ~1.75 kips
  const P = trussReact + wallDead;
  const pwPsf = loads.windColPsf; // ASCE 7-16 ASD 0.6W sidewall pressure
  const wColPlf = pwPsf * bay;
  const wColKlf = wColPlf / 1000;
  const Mwind = (wColKlf * H * H) / 8;

  const axialRatio = P / col.Pa;
  const bendRatio = Mwind / col.Ma;
  const interRatio = axialRatio + bendRatio;

  // 2. Column Lateral Wind Drift (H / 240 limit)
  const wIn = wColPlf / 12;
  const Hin = H * 12;
  const E = 29000000;
  const driftIn = (5 * wIn * Math.pow(Hin, 4)) / (384 * E * col.Ix);
  const driftLimit = Hin / 240; // 1.00" for 20'
  const driftRatio = driftIn / driftLimit;

  // 3. Longitudinal Endwall Wind Shear -> X-Bracing Rod Tension
  const endArea = state.span * (H + m.eaveDepth);
  const vSidewall = (loads.windEndPsf * endArea) / 2000; // kips per sidewall
  const braceAngle = Math.atan2(H, bay);
  const tRod = vSidewall / Math.cos(braceAngle);
  const rodRatio = tRod / rod.cap;

  // 4. Concrete Spread Footing (B x B x 1.5' thick) + Soil Bearing + Uplift Ballast
  const B = state.s5FootB;
  const footArea = B * B;
  const footVol = footArea * 1.5; // ft^3
  const footWtKips = (footVol * 150) / 1000; // concrete 150 pcf
  const soilOverburdenKips = (footArea * 1.5 * 100) / 1000; // 1.5' frost-depth soil @ 100 pcf
  const totalBallastKips = footWtKips + soilOverburdenKips;
  // Dynamic net uplift at column base (0.6D_struct + 0.6W, excluding collateral load Dc!)
  const netUpliftReact = Math.max(0, -loads.netUpliftPsf) * bay * (state.span / 2) / 1000;
  const stormUpliftKips = Math.max(0.5, netUpliftReact - 0.6 * wallDead);
  const upliftSF = totalBallastKips / stormUpliftKips;

  const qActualPsf = ((P + footWtKips) * 1000) / footArea;
  const soilRatio = qActualPsf / state.s5SoilQa;

  const overallPass = interRatio <= 1.0 && driftRatio <= 1.0 && rodRatio <= 1.0 && soilRatio <= 1.0 && upliftSF >= 1.4;

  return {
    col, rod, H, bay, P, wColPlf, Mwind,
    axialRatio, bendRatio, interRatio,
    driftIn, driftLimit, driftRatio,
    vSidewall, braceAngle, tRod, rodRatio,
    B, footArea, footWtKips, totalBallastKips, stormUpliftKips, upliftSF,
    qActualPsf, soilRatio, overallPass
  };
}

// ============================================================
// THREE.JS 3D STUDIO ENGINE
// ============================================================
let scene, camera, renderer, controls, buildingGroup;
let threeInitialized = false;

function initThree() {
  const container = document.getElementById('three-container');
  if (!container) return;

  if (typeof THREE === 'undefined') {
    container.innerHTML = `
      <div style="display:grid;place-items:center;height:100%;color:#94a3b8;text-align:center;padding:24px;">
        <div>
          <p style="font-size:14px;color:#f1f5f9;margin-bottom:6px;">3D Engine Offline</p>
          <p style="font-size:12px;">Connect to the internet to load Three.js, or switch to the 2D CAD tabs (Plan, Truss, Z-Purlin) which work 100% offline.</p>
        </div>
      </div>`;
    return;
  }

  scene = new THREE.Scene();

  const w = container.clientWidth || 800;
  const h = container.clientHeight || 500;

  camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 1000);
  camera.position.set(85, 58, 95);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.target.set(0, 10, 0);

  // Studio lighting
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.95);
  dirLight.position.set(70, 110, 65);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 10;
  dirLight.shadow.camera.far = 300;
  const d = 120;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.25);
  fillLight.position.set(-80, 40, -60);
  scene.add(fillLight);

  // Subtle ground grid
  const grid = new THREE.GridHelper(260, 52, 0x1e293b, 0x131c2e);
  grid.position.y = -0.05;
  scene.add(grid);

  buildingGroup = new THREE.Group();
  scene.add(buildingGroup);

  threeInitialized = true;
  rebuild3DModel();
  animateThree();
}

function animateThree() {
  if (!threeInitialized) return;
  requestAnimationFrame(animateThree);
  controls.update();
  renderer.render(scene, camera);
}

function disposeGroup(group) {
  while (group.children.length > 0) {
    const obj = group.children[0];
    group.remove(obj);
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
      else obj.material.dispose();
    }
  }
}

function addBeam3D(parent, p1, p2, radius, material) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 0.01) return;
  const geom = new THREE.BoxGeometry(radius, len, radius);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

function rebuild3DModel() {
  if (!threeInitialized || !buildingGroup) return;
  disposeGroup(buildingGroup);

  const m = getMetrics();
  const halfL = m.length / 2;
  const halfS = m.halfSpan;
  const H = state.clearHeight;

  // Materials
  const matSlab = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9, metalness: 0.05 });
  const matPier = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.1 });
  const matInterior = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.65 });
  const matEndwall = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.65 });
  const matSelected = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.25, metalness: 0.7, emissive: 0x831843, emissiveIntensity: 0.35 });
  const matPurlin = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.75 });
  const matBracing = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4, metalness: 0.5 });
  const matRoof = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.18,
    roughness: 0.25,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // 1. Concrete Slab & Footing Piers (expanded for Left / Right Lean-To wings!)
  const leanL = state.leanLeft ? state.leanWidth : 0;
  const leanR = state.leanRight ? state.leanWidth : 0;
  const zMin = -halfS - leanL;
  const zMax = halfS + leanR;
  const zCenter = (zMin + zMax) / 2;
  const totalSlabW = (zMax - zMin) + 4;
  if (state.layers.slab) {
    const slabGeo = new THREE.BoxGeometry(m.length + 4, 0.6, totalSlabW);
    const slab = new THREE.Mesh(slabGeo, matSlab);
    slab.position.set(0, -0.3, zCenter);
    slab.receiveShadow = true;
    buildingGroup.add(slab);
  }

  // 2. Primary Frames (Multi-Truss Topologies + Optional Monitor Lean-To Wings)
  const frameXPositions = [];
  const dz = state.span / m.panels;
  const halfP = m.panels / 2;
  const tType = state.trussType;
  const leanHighY = Math.min(H - 1.5, state.leanEaveH + (state.leanWidth * 3) / 12);

  for (let f = 0; f < m.frameCount; f++) {
    const x = -halfL + f * state.baySpacing;
    frameXPositions.push(x);

    if (!state.layers.trusses) continue;

    const isEnd = (f === 0 || f === m.frameCount - 1);
    const isSel = (f + 1 === state.selectedFrame);
    const mat = isSel ? matSelected : (isEnd ? matEndwall : matInterior);

    // Footing piers (Main + Lean-To outer columns)
    if (state.layers.slab) {
      const pierZs = [-halfS, halfS];
      if (state.leanLeft) pierZs.push(-halfS - leanL);
      if (state.leanRight) pierZs.push(halfS + leanR);
      pierZs.forEach(z => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.2), matPier);
        pier.position.set(x, 0.2, z);
        pier.receiveShadow = true;
        buildingGroup.add(pier);
      });
    }

    // Left & Right Main Steel Columns
    const leftTopH = H + getTrussNodeY(0, m.panels, m, tType).topY;
    const rightTopH = H + getTrussNodeY(m.panels, m.panels, m, tType).topY;
    addBeam3D(buildingGroup, new THREE.Vector3(x, 0, -halfS), new THREE.Vector3(x, leftTopH, -halfS), 0.9, mat);
    addBeam3D(buildingGroup, new THREE.Vector3(x, 0, halfS), new THREE.Vector3(x, rightTopH, halfS), 0.9, mat);

    // Truss Chords & Webs driven by getTrussNodeY() for all 5 truss types
    for (let i = 0; i < m.panels; i++) {
      const z1 = -halfS + i * dz, z2 = z1 + dz;
      const n1 = getTrussNodeY(i, m.panels, m, tType);
      const n2 = getTrussNodeY(i + 1, m.panels, m, tType);

      // Top & Bottom Chord segments
      addBeam3D(buildingGroup, new THREE.Vector3(x, H + n1.topY, z1), new THREE.Vector3(x, H + n2.topY, z2), 0.52, mat);
      addBeam3D(buildingGroup, new THREE.Vector3(x, H + n1.botY, z1), new THREE.Vector3(x, H + n2.botY, z2), 0.52, mat);

      // Interior Vertical Webs (omitted on pure Warren visual for clean open-web look)
      if (i > 0 && tType !== 'warren') {
        addBeam3D(buildingGroup, new THREE.Vector3(x, H + n1.botY, z1), new THREE.Vector3(x, H + n1.topY, z1), 0.26, mat);
      }

      // Diagonal Webs
      let bToT;
      if (tType === 'warren') bToT = (i % 2 === 0);
      else if (tType === 'howe') bToT = !(i < halfP);
      else if (tType === 'monoslope') bToT = false;
      else bToT = (i < halfP); // pratt & scissor

      if (bToT) addBeam3D(buildingGroup, new THREE.Vector3(x, H + n1.botY, z1), new THREE.Vector3(x, H + n2.topY, z2), 0.28, mat);
      else addBeam3D(buildingGroup, new THREE.Vector3(x, H + n1.topY, z1), new THREE.Vector3(x, H + n2.botY, z2), 0.28, mat);
    }

    // Optional Left & Right Monitor Lean-To Wings (General Steel Monitor Architecture!)
    if (state.leanLeft) {
      const zOut = -halfS - leanL;
      addBeam3D(buildingGroup, new THREE.Vector3(x, 0, zOut), new THREE.Vector3(x, state.leanEaveH, zOut), 0.72, mat);
      addBeam3D(buildingGroup, new THREE.Vector3(x, state.leanEaveH, zOut), new THREE.Vector3(x, leanHighY, -halfS), 0.55, mat);
    }
    if (state.leanRight) {
      const zOut = halfS + leanR;
      addBeam3D(buildingGroup, new THREE.Vector3(x, 0, zOut), new THREE.Vector3(x, state.leanEaveH, zOut), 0.72, mat);
      addBeam3D(buildingGroup, new THREE.Vector3(x, state.leanEaveH, zOut), new THREE.Vector3(x, leanHighY, halfS), 0.55, mat);
    }
  }

  // Lean-To Roof Sheeting & Purlins
  if (state.layers.roof || state.layers.purlins) {
    const leanSlopeLen = Math.hypot(state.leanWidth, leanHighY - state.leanEaveH) + 0.8;
    const leanSlopeAng = Math.atan2(leanHighY - state.leanEaveH, state.leanWidth);
    const leanMidY = (state.leanEaveH + leanHighY) / 2 + 0.45;
    if (state.leanLeft && state.layers.roof) {
      const sL = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, leanSlopeLen), matRoof);
      sL.position.set(0, leanMidY, -halfS - leanL / 2);
      sL.rotation.x = -Math.PI / 2 - leanSlopeAng;
      buildingGroup.add(sL);
    }
    if (state.leanRight && state.layers.roof) {
      const sR = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, leanSlopeLen), matRoof);
      sR.position.set(0, leanMidY, halfS + leanR / 2);
      sR.rotation.x = -Math.PI / 2 + leanSlopeAng;
      buildingGroup.add(sR);
    }
  }

  // 3. Z-Purlins running longitudinally across frames at every truss node (aligned to ALL 5 truss types!)
  const yTopLeft = H + getTrussNodeY(0, m.panels, m, tType).topY;
  const yTopMid = H + getTrussNodeY(halfP, m.panels, m, tType).topY;
  const yTopRight = H + getTrussNodeY(m.panels, m.panels, m, tType).topY;
  const pHeight = state.purlinDepth / 12; // inches to ft

  if (state.layers.purlins) {
    for (let i = 0; i <= m.panels; i++) {
      const z = -halfS + i * dz;
      const topY = H + getTrussNodeY(i, m.panels, m, tType).topY;
      const purlinGeo = new THREE.BoxGeometry(m.length + 1.5, pHeight, 0.35);
      const purlin = new THREE.Mesh(purlinGeo, matPurlin);
      purlin.position.set(0, topY + pHeight / 2 + 0.25, z);
      purlin.castShadow = true;
      buildingGroup.add(purlin);
    }
  }

  // 4. Lateral X-Bracing (in first and last bays on side walls + roof plane matching active truss profile)
  if (state.layers.bracing && m.bays >= 1) {
    const bracedBays = m.bays === 1 ? [0] : [0, m.bays - 1];
    bracedBays.forEach(b => {
      const x1 = frameXPositions[b];
      const x2 = frameXPositions[b + 1];
      [-halfS, halfS].forEach(z => {
        addBeam3D(buildingGroup, new THREE.Vector3(x1, 0.5, z), new THREE.Vector3(x2, H, z), 0.18, matBracing);
        addBeam3D(buildingGroup, new THREE.Vector3(x2, 0.5, z), new THREE.Vector3(x1, H, z), 0.18, matBracing);
      });
      // Roof plane X-bracing aligned to actual top chord endpoints
      addBeam3D(buildingGroup, new THREE.Vector3(x1, yTopLeft + 0.1, -halfS), new THREE.Vector3(x2, yTopMid + 0.1, 0), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x2, yTopLeft + 0.1, -halfS), new THREE.Vector3(x1, yTopMid + 0.1, 0), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x1, yTopMid + 0.1, 0), new THREE.Vector3(x2, yTopRight + 0.1, halfS), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x2, yTopMid + 0.1, 0), new THREE.Vector3(x1, yTopRight + 0.1, halfS), 0.16, matBracing);
    });
  }

  // 5. Roof Sheeting (Translucent Glass-Like Panels — single plane for Mono-Slope, dual plane for Gable/Scissor)
  if (state.layers.roof) {
    if (tType === 'monoslope') {
      const monoRise = yTopLeft - yTopRight;
      const monoLen = Math.hypot(state.span, monoRise) + 1.5;
      const monoAng = Math.atan2(monoRise, state.span);
      const monoSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, monoLen), matRoof);
      monoSheet.position.set(0, (yTopLeft + yTopRight) / 2 + pHeight + 0.35, 0);
      monoSheet.rotation.x = -Math.PI / 2 + monoAng;
      buildingGroup.add(monoSheet);
    } else {
      const actualRise = yTopMid - yTopLeft;
      const slopeLen = Math.hypot(halfS, actualRise) + 1.0;
      const slopeAngle = Math.atan2(actualRise, halfS);
      const midY = (yTopLeft + yTopMid) / 2 + pHeight + 0.35;

      const leftSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
      leftSheet.position.set(0, midY, -halfS / 2);
      leftSheet.rotation.x = -Math.PI / 2 - slopeAngle;
      buildingGroup.add(leftSheet);

      const rightSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
      rightSheet.position.set(0, midY, halfS / 2);
      rightSheet.rotation.x = -Math.PI / 2 + slopeAngle;
      buildingGroup.add(rightSheet);
    }
  }

  // 6. Tributary Zone Highlight on Floor
  if (state.layers.trib) {
    const fIdx = Math.min(state.selectedFrame, m.frameCount) - 1;
    const x = frameXPositions[fIdx];
    const leftW = fIdx === 0 ? 0 : state.baySpacing / 2;
    const rightW = fIdx === m.frameCount - 1 ? 0 : state.baySpacing / 2;
    const tribW = leftW + rightW;
    const centerX = x - leftW + tribW / 2;
    const isEnd = (fIdx === 0 || fIdx === m.frameCount - 1);

    const tribMat = new THREE.MeshBasicMaterial({
      color: isEnd ? 0xf59e0b : 0x38bdf8,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide
    });
    const tribPlane = new THREE.Mesh(new THREE.PlaneGeometry(tribW, state.span), tribMat);
    tribPlane.rotation.x = -Math.PI / 2;
    tribPlane.position.set(centerX, 0.08, 0);
    buildingGroup.add(tribPlane);
  }
}

function setCameraPreset(preset) {
  if (!threeInitialized) return;
  const m = getMetrics();
  const dist = Math.max(m.length, state.span) * 1.15;
  controls.target.set(0, state.clearHeight * 0.5, 0);

  if (preset === 'iso') camera.position.set(dist * 0.78, dist * 0.52, dist * 0.85);
  else if (preset === 'front') camera.position.set(dist * 1.15, state.clearHeight * 0.65, 0.01);
  else if (preset === 'side') camera.position.set(0.01, state.clearHeight * 0.65, dist * 1.15);
  else if (preset === 'top') camera.position.set(0.01, dist * 1.35, 0.01);
  controls.update();
}

// ============================================================
// HIGH-DPI 2D CAD CANVAS HELPER
// ============================================================
function prepCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  const parent = canvas.parentElement;
  const w = parent.clientWidth;
  const h = parent.clientHeight;
  if (w === 0 || h === 0) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { canvas, ctx, w, h };
}

function drawDimLine(ctx, x1, y1, x2, y2, label, color = '#94a3b8', offset = 0) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Ticks
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const tick = 5;
  [[x1, y1], [x2, y2]].forEach(([px, py]) => {
    ctx.beginPath();
    ctx.moveTo(px - Math.sin(angle) * tick, py + Math.cos(angle) * tick);
    ctx.lineTo(px + Math.sin(angle) * tick, py - Math.cos(angle) * tick);
    ctx.stroke();
  });

  // Label pill
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2 + offset;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(mx - tw / 2 - 6, my - 9, tw + 12, 18);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, mx, my);
  ctx.restore();
}

// ============================================================
// TAB 2: PLAN & TRIBUTARY WIDTHS (2D CAD)
// ============================================================
let planBounds = null;

function drawPlan() {
  const prep = prepCanvas('plan-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const m = getMetrics();

  const padX = 95, padY = 85;
  const availW = w - padX * 2;
  const availH = h - padY * 2;
  const scale = Math.min(availW / m.length, availH / state.span);
  const drawW = m.length * scale;
  const drawH = state.span * scale;
  const ox = (w - drawW) / 2;
  const oy = (h - drawH) / 2;

  planBounds = { ox, oy, drawW, drawH, scale };

  // Subtle floor fill
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fillRect(ox, oy, drawW, drawH);

  // Horizontal purlin lines (faint)
  const dz = drawH / m.panels;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 1; i < m.panels; i++) {
    const y = oy + i * dz;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + drawW, y);
    ctx.stroke();
  }

  // Ridge centerline
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(ox, oy + drawH / 2);
  ctx.lineTo(ox + drawW, oy + drawH / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Highlight selected frame tributary area
  const fIdx = Math.min(state.selectedFrame, m.frameCount) - 1;
  const fx = ox + fIdx * state.baySpacing * scale;
  const leftW = fIdx === 0 ? 0 : (state.baySpacing / 2) * scale;
  const rightW = fIdx === m.frameCount - 1 ? 0 : (state.baySpacing / 2) * scale;
  const isEnd = (fIdx === 0 || fIdx === m.frameCount - 1);

  ctx.fillStyle = isEnd ? 'rgba(245, 158, 11, 0.18)' : 'rgba(56, 189, 248, 0.18)';
  ctx.fillRect(fx - leftW, oy, leftW + rightW, drawH);

  ctx.strokeStyle = isEnd ? '#f59e0b' : '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(fx - leftW, oy, leftW + rightW, drawH);
  ctx.setLineDash([]);

  // Tributary dimension callout inside highlighted zone
  const tribFt = (fIdx === 0 || fIdx === m.frameCount - 1) ? state.baySpacing / 2 : state.baySpacing;
  drawDimLine(
    ctx,
    fx - leftW,
    oy + drawH * 0.25,
    fx + rightW,
    oy + drawH * 0.25,
    `Tributary = ${tribFt.toFixed(1)}'`,
    isEnd ? '#f59e0b' : '#38bdf8'
  );

  // Outer building boundary
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox, oy, drawW, drawH);

  // Frames, columns & CAD grid bubbles
  for (let i = 0; i < m.frameCount; i++) {
    const x = ox + i * state.baySpacing * scale;
    const sel = (i === fIdx);
    const end = (i === 0 || i === m.frameCount - 1);

    // Truss line
    ctx.strokeStyle = sel ? (end ? '#f59e0b' : '#38bdf8') : '#64748b';
    ctx.lineWidth = sel ? 3.5 : 1.8;
    ctx.beginPath();
    ctx.moveTo(x, oy);
    ctx.lineTo(x, oy + drawH);
    ctx.stroke();

    // Steel column squares
    ctx.fillStyle = sel ? '#ffffff' : '#94a3b8';
    ctx.fillRect(x - 4, oy - 4, 8, 8);
    ctx.fillRect(x - 4, oy + drawH - 4, 8, 8);

    // CAD Grid Bubble at bottom
    const by = oy + drawH + 34;
    ctx.beginPath();
    ctx.arc(x, by, 13, 0, Math.PI * 2);
    ctx.fillStyle = sel ? (end ? '#f59e0b' : '#38bdf8') : '#161f33';
    ctx.fill();
    ctx.strokeStyle = sel ? '#ffffff' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = sel ? '#090d16' : '#cbd5e1';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${i + 1}`, x, by);

    // Bay spacing label between frames
    if (i < m.frameCount - 1) {
      const nextX = ox + (i + 1) * state.baySpacing * scale;
      ctx.fillStyle = '#64748b';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(`Bay ${i + 1} (${state.baySpacing}')`, (x + nextX) / 2, oy + drawH - 14);
    }
  }

  // Overall dimensions
  drawDimLine(ctx, ox, oy - 32, ox + drawW, oy - 32, `Total Length = ${m.length} ft (${state.bays} bays @ ${state.baySpacing}')`, '#cbd5e1');

  // Vertical Span dimension
  ctx.save();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  const dx = ox - 36;
  ctx.beginPath();
  ctx.moveTo(dx, oy);
  ctx.lineTo(dx, oy + drawH);
  ctx.stroke();
  ctx.translate(dx, oy + drawH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-52, -9, 104, 18);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Span = ${state.span} ft`, 0, 0);
  ctx.restore();
}

// ============================================================
// TAB 3: STAGE 4 — FEA-STYLE TRUSS FORCE DIAGRAM (2D CAD)
// ============================================================
let trussMembers = [];

function drawTruss() {
  const prep = prepCanvas('truss-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const m = getMetrics();
  const s4 = computeStage4();
  trussMembers = [];

  const padX = 88;
  const maxTopYFt = Math.max(...s4.fea.nodes.map(n => n.y));
  const totalH = state.clearHeight + maxTopYFt;
  const scale = Math.min((w - padX * 2) / state.span, (h - 165) / totalH);

  const drawW = state.span * scale;
  const ox = (w - drawW) / 2;
  const floorY = h - 72;
  const botChordY = floorY - state.clearHeight * scale;
  const toPxX = xFt => ox + xFt * scale;
  const toPxY = yFt => botChordY - yFt * scale;

  const leftTopPx = toPxY(s4.fea.nodes[m.panels + 1].y);
  const rightTopPx = toPxY(s4.fea.nodes[2 * m.panels + 1].y);
  const peakTopY = toPxY(maxTopYFt);

  // Concrete Floor Slab
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(ox - 40, floorY, drawW + 80, 12);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(ox - 40, floorY); ctx.lineTo(ox + drawW + 40, floorY); ctx.stroke();

  // Steel Columns
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(ox, floorY); ctx.lineTo(ox, leftTopPx);
  ctx.moveTo(ox + drawW, floorY); ctx.lineTo(ox + drawW, rightTopPx);
  ctx.stroke();

  // Optional ASCE 7 Snow Drift Blanket Overlay when Snow / Drift case is active
  if (state.loadCase === 'snow' || state.loadCase === 'drift') {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= m.panels; i++) {
      const nd = s4.fea.nodes[m.panels + 1 + i];
      const px = toPxX(nd.x), py = toPxY(nd.y);
      if (i === 0) ctx.moveTo(px, py - 4);
      else ctx.lineTo(px, py - 4);
    }
    for (let i = m.panels; i >= 0; i--) {
      const nd = s4.fea.nodes[m.panels + 1 + i];
      const px = toPxX(nd.x), py = toPxY(nd.y);
      const frac = i / m.panels;
      const snowH = state.loadCase === 'drift'
        ? 10 + (frac >= 0.5 ? (frac - 0.5) * 52 : 0)
        : 14;
      ctx.lineTo(px, py - 4 - snowH);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // Exact Column Support Reactions (Left & Right can differ under Asymmetric Snow Drift!)
  const rColor = s4.isGravity ? '#10b981' : '#f59e0b';
  [[ox, s4.fea.rLeft], [ox + drawW, s4.fea.rRight]].forEach(([rx, rVal]) => {
    const upward = rVal >= 0;
    ctx.strokeStyle = rColor; ctx.fillStyle = rColor; ctx.lineWidth = 2.5;
    const ay1 = floorY - 4, ay2 = floorY - 38;
    ctx.beginPath(); ctx.moveTo(rx, ay1); ctx.lineTo(rx, ay2); ctx.stroke();
    ctx.beginPath();
    if (upward) { ctx.moveTo(rx, ay2); ctx.lineTo(rx - 5, ay2 + 9); ctx.lineTo(rx + 5, ay2 + 9); }
    else { ctx.moveTo(rx, ay1); ctx.lineTo(rx - 5, ay1 - 9); ctx.lineTo(rx + 5, ay1 - 9); }
    ctx.closePath(); ctx.fill();
    ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`R = ${Math.abs(rVal).toFixed(2)}k`, rx, floorY + 26);
  });

  // Map Exact Solved 2D DSM FEA Members into Canvas Coordinates
  s4.fea.members.forEach(mem => {
    const p1 = s4.fea.nodes[mem.n1], p2 = s4.fea.nodes[mem.n2];
    const isTop = mem.kind === 'Top Chord';
    const isBot = mem.kind === 'Bottom Chord';
    const cap = isTop ? s4.topCap : (isBot ? s4.botCap : s4.webSec.cap);
    const klr = isTop ? s4.topKLr : (isBot ? s4.botKLr : (mem.lenFt * 12) / 0.94);
    trussMembers.push({
      id: mem.id, kind: mem.kind, name: mem.name,
      x1: toPxX(p1.x), y1: toPxY(p1.y), x2: toPxX(p2.x), y2: toPxY(p2.y),
      force: mem.force, cap, klr,
      util: Math.abs(mem.force) / Math.max(0.1, cap)
    });
  });

  // Draw All Truss Members (Color = Red Comp / Blue Tens; Width scaled by utilization)
  trussMembers.forEach(mem => {
    const isHovered = state.hoveredTrussMember && state.hoveredTrussMember.id === mem.id;
    const isComp = mem.force < -0.05;
    const baseColor = isComp ? '#ef4444' : '#3b82f6';
    const isChord = mem.kind.includes('Chord');
    const baseW = isChord ? 3.2 : 1.8;
    const scaledW = baseW + Math.min(3.5, mem.util * 3.2);

    ctx.save();
    ctx.strokeStyle = isHovered ? '#fbbf24' : baseColor;
    ctx.lineWidth = isHovered ? scaledW + 2.5 : scaledW;
    ctx.lineCap = 'round';
    if (isHovered) {
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.moveTo(mem.x1, mem.y1);
    ctx.lineTo(mem.x2, mem.y2);
    ctx.stroke();
    ctx.restore();
  });

  // Bottom-Chord Fly Brace Markers (when Braced @ 15' O.C. is ON)
  if (state.s4Braced) {
    const nBraces = Math.max(1, Math.floor(state.span / 15) - 1);
    for (let b = 1; b <= nBraces; b++) {
      const bx = ox + (b / (nBraces + 1)) * drawW;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(bx, botChordY - 7); ctx.lineTo(bx + 6, botChordY);
      ctx.lineTo(bx, botChordY + 7); ctx.lineTo(bx - 6, botChordY);
      ctx.closePath(); ctx.fill();
    }
  }

  // Purlin Bearing Nodes + Per-Node Load Arrows (scaled by local drift load!)
  for (let i = 0; i <= m.panels; i++) {
    const nd = s4.fea.nodes[m.panels + 1 + i];
    const px = toPxX(nd.x), py = toPxY(nd.y);
    const localP = s4.nodeLoadsY[i];
    const arrowLen = Math.min(38, Math.max(14, Math.abs(localP) * 5.5));
    const pColor = s4.isGravity ? (state.loadCase === 'drift' || state.loadCase === 'snow' ? '#7dd3fc' : '#f59e0b') : '#38bdf8';

    ctx.strokeStyle = pColor; ctx.fillStyle = pColor; ctx.lineWidth = 1.4;
    const yA = py - 7 - arrowLen, yB = py - 7;
    ctx.beginPath(); ctx.moveTo(px, yA); ctx.lineTo(px, yB); ctx.stroke();
    ctx.beginPath();
    if (s4.isGravity) { ctx.moveTo(px, yB); ctx.lineTo(px - 3.5, yB - 5.5); ctx.lineTo(px + 3.5, yB - 5.5); }
    else { ctx.moveTo(px, yA); ctx.lineTo(px - 3.5, yA + 5.5); ctx.lineTo(px + 3.5, yA + 5.5); }
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(px, py, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#090d16'; ctx.lineWidth = 1.1; ctx.stroke();
  }

  // Per-Frame Localized Point Load (HVAC RTU / Hoist) Arrow at Mid-Span
  if (s4.rtuKips > 0) {
    const midNd = s4.fea.nodes[m.panels + 1 + Math.floor(m.panels / 2)];
    const mx = toPxX(midNd.x), my = toPxY(midNd.y);
    ctx.strokeStyle = '#f472b6'; ctx.fillStyle = '#f472b6'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(mx, my - 56); ctx.lineTo(mx, my - 10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx, my - 8); ctx.lineTo(mx - 6, my - 19); ctx.lineTo(mx + 6, my - 19); ctx.closePath(); ctx.fill();
    ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`RTU POINT LOAD: ${s4.rtuKips.toFixed(1)}k (Frame ${s4.fIdx})`, mx, my - 62);
  }

  // Force Labels directly on peak Top Chord & Bottom Chord
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const tcSign = s4.topForce >= 0 ? '+' : '';
  const bcSign = s4.botForce >= 0 ? '+' : '';
  ctx.fillStyle = s4.topForce < 0 ? '#fca5a5' : '#93c5fd';
  ctx.fillText(`[${state.trussType.toUpperCase()} • FRAME ${s4.fIdx}] TOP: ${tcSign}${s4.topForce.toFixed(1)}k (${s4.topForce < 0 ? 'COMP' : 'TENS'})`, ox + drawW / 2, peakTopY - 40);

  ctx.fillStyle = s4.botForce < 0 ? '#fca5a5' : '#93c5fd';
  const bcStatus = s4.upliftBucklingFail ? ' — BUCKLING FAILURE!' : '';
  ctx.fillText(`BOTTOM CHORD: ${bcSign}${s4.botForce.toFixed(1)} kips (${s4.botForce < 0 ? 'COMP' : 'TENS'})${bcStatus}`, ox + drawW / 2, botChordY + 22);

  // Dimensions
  drawDimLine(ctx, ox, floorY + 42, ox + drawW, floorY + 42, `Clear Span = ${state.span} ft (${m.panels} panels • Frame ${s4.fIdx} Trib = ${s4.trib}')`, '#cbd5e1');
  drawDimLine(ctx, ox + 36, botChordY, ox + 36, floorY, `Clear = ${state.clearHeight}'`, '#38bdf8');
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
}

// ============================================================
// TAB 4: STAGE 3 — PURLINS & GIRTS BMD, DEFLECTION & WALL GIRTS
// ============================================================
function drawPurlin() {
  const c3 = computeStage3();
  if (c3.isGirt) {
    drawWallGirtElevation(c3);
  } else {
    drawStage3BMD(c3);
  }
  drawStage3Deflection(c3);
}

function drawStage3BMD(c3) {
  const prep = prepCanvas('s3-bmd-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const padX = 56, cy = h * 0.52;
  const totalW = w - padX * 2;
  const bayW = totalW / 2;
  const x0 = padX, x1 = padX + bayW, x2 = padX + totalW;

  // Baseline (Zero Moment)
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0, cy); ctx.lineTo(x2, cy); ctx.stroke();

  // Highlight 3.5-ft Double-Steel Lap Zone over interior support (x1)
  if (c3.isCont) {
    const lapPx = (3.5 / c3.L) * bayW;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(x1 - lapPx / 2, 18, lapPx, h - 36);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x1 - lapPx / 2, 18, lapPx, h - 36);
    ctx.setLineDash([]);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText("3.5' Lap (2× Steel)", x1, 30);
  }

  // Draw Bending Moment Curve across Bay 1 & Bay 2
  const maxScaleM = Math.max(10, c3.mPos, c3.mNeg) * 1.15;
  const amp = (h * 0.36) / maxScaleM;

  // Positive Moment (downward on BMD = sagging tension on bottom)
  // Negative Moment (upward on BMD = hogging over support)
  ctx.beginPath();
  const steps = 100;
  for (let bay = 0; bay < 2; bay++) {
    const bx = bay === 0 ? x0 : x1;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps; // 0..1 along bay
      let M;
      if (!c3.isCont) {
        // Simple span parabola: 4 * u * (1-u) * M+
        M = 4 * u * (1 - u) * c3.mPos;
      } else {
        // Continuous 2-span moment curve: zero at outer support, -mNeg at interior support
        const xFromOuter = bay === 0 ? u : (1 - u);
        M = (4 * xFromOuter * (1 - xFromOuter) * (c3.mPos + c3.mNeg * 0.5)) - (xFromOuter * c3.mNeg);
      }
      const px = bx + u * bayW;
      const py = cy + M * amp; // +M goes down, -M goes up
      if (bay === 0 && i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Fill under curve
  ctx.lineTo(x2, cy);
  ctx.lineTo(x0, cy);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.fill();

  // Support Triangles & Labels
  [x0, x1, x2].forEach((sx, idx) => {
    ctx.fillStyle = idx === 1 ? '#f59e0b' : '#64748b';
    ctx.beginPath(); ctx.moveTo(sx, cy + 2); ctx.lineTo(sx - 7, cy + 14); ctx.lineTo(sx + 7, cy + 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#94a3b8'; ctx.font = '600 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`Frame ${idx + 1}`, sx, h - 10);
  });

  // Moment Callout Badges
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`M+ = +${c3.mPos.toFixed(2)} kip-ft`, x0 + bayW * 0.45, cy + c3.mPos * amp + 16);
  ctx.fillText(`M+ = +${c3.mPos.toFixed(2)} kip-ft`, x1 + bayW * 0.55, cy + c3.mPos * amp + 16);

  if (c3.isCont) {
    ctx.fillStyle = '#f87171';
    ctx.fillText(`M− = -${c3.mNeg.toFixed(2)} kip-ft`, x1, cy - c3.mNeg * amp - 10);
  }
}

function drawWallGirtElevation(c3) {
  const prep = prepCanvas('s3-bmd-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const padX = 70, padY = 26;
  const colW = w - padX * 2;
  const wallH = h - padY * 2 - 14;
  const x1 = padX, x2 = padX + colW;
  const topY = padY, botY = padY + wallH;

  // Translucent wall sheeting panel
  ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.fillRect(x1, topY, colW, wallH);

  // Exterior Columns (20' Clear Height)
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x1, topY); ctx.lineTo(x1, botY);
  ctx.moveTo(x2, topY); ctx.lineTo(x2, botY);
  ctx.stroke();

  // Horizontal Z-Girts spaced vertically at c3.s (4', 5', or 6')
  const numGirts = Math.max(2, Math.floor(state.clearHeight / c3.s));
  for (let i = 1; i <= numGirts; i++) {
    const frac = (i * c3.s) / state.clearHeight;
    if (frac > 0.98) continue;
    const gy = botY - frac * wallH;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x1, gy); ctx.lineTo(x2, gy); ctx.stroke();

    // Horizontal wind push arrows hitting the girt
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`Girt ${i} @ ${(i * c3.s).toFixed(0)}'`, x1 + 10, gy - 7);
  }

  // Eave strut & concrete slab
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x1, topY); ctx.lineTo(x2, topY); ctx.stroke();
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x1 - 24, botY); ctx.lineTo(x2 + 24, botY); ctx.stroke();

  ctx.fillStyle = '#cbd5e1'; ctx.font = '600 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText(`Wall Bay Span = ${c3.L} ft  |  Clear Height = ${state.clearHeight} ft  |  Wind Push = ${c3.psf.toFixed(1)} psf (${c3.wPlf.toFixed(0)} plf)`, w / 2, h - 8);
}

function drawStage3Deflection(c3) {
  const prep = prepCanvas('s3-defl-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const padX = 56, topY = 34;
  const spanPx = w - padX * 2;
  const x1 = padX, x2 = padX + spanPx;

  // Vertical scale: map 2.2 inches to available height
  const maxIn = Math.max(2.2, c3.defl * 1.25, c3.activeLimit * 1.4);
  const pxPerIn = (h - topY - 36) / maxIn;

  // IBC Code Limit Line (L/240 for purlins, L/180 for girts)
  const limY = topY + c3.activeLimit * pxPerIn;

  // Red Ponding / Fail Zone below limit line
  ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
  ctx.fillRect(x1, limY, spanPx, h - limY - 22);

  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(x1, limY); ctx.lineTo(x2, limY); ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#f87171';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  const limLabel = c3.isGirt ? `IBC Wall Limit L/180 = ${c3.lim180.toFixed(2)}"` : `IBC Roof Limit L/240 = ${c3.lim240.toFixed(2)}"`;
  ctx.fillText(limLabel, x2 - 6, limY - 7);

  // Neutral straight purlin reference line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x1, topY); ctx.lineTo(x2, topY); ctx.stroke();

  // Ghost Comparison Curve: show Z8 vs Z9.5 so user sees why Z8 fails!
  const altKey = state.purlinDepth === 8 ? '9.5' : '8';
  const alt = computeStage3(altKey);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, topY);
  ctx.quadraticCurveTo((x1 + x2) / 2, topY + alt.defl * pxPerIn * 2, x2, topY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Compare ${alt.sec.name}: Δ = ${alt.defl.toFixed(2)}"`, x1 + 12, topY + alt.defl * pxPerIn + 12);

  // Active Selected Member Deflection Curve
  const sagPx = c3.defl * pxPerIn;
  // Rainwater ponding fill if Roof Purlin fails deflection!
  if (!c3.isGirt && !c3.deflPass) {
    ctx.beginPath();
    ctx.moveTo(x1, topY);
    ctx.quadraticCurveTo((x1 + x2) / 2, topY + sagPx * 2, x2, topY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
  }

  ctx.strokeStyle = c3.deflPass ? '#10b981' : '#ef4444';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x1, topY);
  ctx.quadraticCurveTo((x1 + x2) / 2, topY + sagPx * 2, x2, topY);
  ctx.stroke();

  // Support Triangles
  [x1, x2].forEach(sx => {
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.moveTo(sx, topY + 2); ctx.lineTo(sx - 7, topY + 14); ctx.lineTo(sx + 7, topY + 14); ctx.closePath(); ctx.fill();
  });

  // Active Sag Callout
  ctx.fillStyle = c3.deflPass ? '#34d399' : '#f87171';
  ctx.font = '700 11.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const statusTag = c3.deflPass ? 'PASS' : 'FAIL — PONDING RISK!';
  ctx.fillText(`${c3.sec.name}: Δ = ${c3.defl.toFixed(2)}" (L/${c3.lOver}) — ${statusTag}`, (x1 + x2) / 2, Math.min(h - 10, topY + sagPx + 18));
}

// ============================================================
// STAGE 9: PERMITTING, SUBMITTAL CHECKLIST & IBC CH. 17 ENGINE
// ============================================================
function computeStage9() {
  const m = getMetrics();
  const c3 = computeStage3();
  const s4 = computeStage4();
  const s5 = computeStage5();
  const s6 = computeStage6();
  const s7 = computeStage7();

  const s3Pass = c3.stressPass && c3.deflPass;
  const s4Pass = s4.overallPass;
  const s5Pass = s5.overallPass;
  const s6Pass = s6.overallPass;
  const allEngPass = s3Pass && s4Pass && s5Pass && s6Pass;

  const isHighSeismic = state.s9Sdc === 'C' || state.s9Sdc === 'D';
  const seRecommended = state.s9Sdc === 'D' || state.s9Risk === 'III';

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

  // 1. Primary Structural Steel (Trusses + Columns)
  const topPlf = HSS_PLF[state.s4Top] || 12.21;
  const botPlf = HSS_PLF[state.s4Bot] || 9.42;
  const webPlf = HSS_PLF[state.s4Web] || 5.59;
  const colPlf = COL_PLF[state.s5Col] || 26.0;
  const rodPlf = ROD_PLF[state.s5Rod] || 2.04;

  // Truss top chords (sloped length * 2 halves * frameCount)
  const halfSlopeLen = Math.hypot(state.span / 2, m.roofRise);
  const topChordLf = m.frameCount * 2 * halfSlopeLen;
  const topChordLbs = topChordLf * topPlf;

  // Truss bottom chords (flat span * frameCount)
  const botChordLf = m.frameCount * state.span;
  const botChordLbs = botChordLf * botPlf;

  // Truss webs (sum of actual vertical + diagonal lengths per truss)
  const dz = state.span / m.panels;
  let webLfPerTruss = 0;
  for (let i = 0; i <= m.panels; i++) {
    const z = -state.span / 2 + i * dz;
    const hHere = m.peakDepth - (Math.abs(z) / (state.span / 2)) * m.roofRise;
    if (i > 0 && i < m.panels) webLfPerTruss += hHere;
    if (i < m.panels) {
      const nextZ = z + dz;
      const hNext = m.peakDepth - (Math.abs(nextZ) / (state.span / 2)) * m.roofRise;
      const diagH = i < m.panels / 2 ? hNext : hHere;
      webLfPerTruss += Math.hypot(dz, diagH);
    }
  }
  const webLf = m.frameCount * webLfPerTruss;
  const webLbs = webLf * webPlf;

  const trussLbs = topChordLbs + botChordLbs + webLbs;

  // Perimeter Columns (2 per frame * (clearHeight + eaveDepth))
  const colCount = m.frameCount * 2;
  const colLenEach = state.clearHeight + m.eaveDepth;
  const colLf = colCount * colLenEach;
  const colLbs = colLf * colPlf;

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
// STAGE 6: CONNECTIONS & JOINT DETAILING (AISC 360-16 CH. J & K)
// ============================================================
const BOLT_SPECS = {
  '5/8': { name: '5/8" A325-N', dia: 0.625, shearCap: 7.4,  bearingCap: 18.0, holeDia: '11/16"', slotW: '11/16"', slotL: '1-1/4"' },
  '3/4': { name: '3/4" A325-N', dia: 0.750, shearCap: 10.5, bearingCap: 21.6, holeDia: '13/16"', slotW: '13/16"', slotL: '1-1/2"' },
  '7/8': { name: '7/8" A325-N', dia: 0.875, shearCap: 14.4, bearingCap: 25.2, holeDia: '15/16"', slotW: '15/16"', slotL: '1-3/4"' }
};

function computeStage6() {
  const s4 = computeStage4();
  const s5 = computeStage5();
  const bolt = BOLT_SPECS[state.s6BoltDia] || BOLT_SPECS['3/4'];
  const tw = state.s6WeldSize; // weld leg size (inches)
  const capThk = state.s6CapThk; // cap plate thickness (inches)

  // 1. Fillet Weld Check at Angled HSS Web-to-Chord (E70XX Electrodes, Fexx = 70 ksi)
  // AISC Section J2.4: ASD Allowable weld shear strength = 0.30 * 70 ksi * (0.707 * tw) = 14.85 * tw (kips/linear inch)
  const m = getMetrics();
  const panelLen = state.span / m.panels;
  let diagAngle = Math.atan2(m.eaveDepth + (m.roofRise / (m.panels / 2)), panelLen);
  if (s4.peakDiag && s4.fea && s4.fea.nodes) {
    const p1 = s4.fea.nodes[s4.peakDiag.n1];
    const p2 = s4.fea.nodes[s4.peakDiag.n2];
    if (p1 && p2) diagAngle = Math.atan2(Math.abs(p2.y - p1.y), Math.max(0.01, Math.abs(p2.x - p1.x)));
  }
  const sinTheta = Math.max(0.35, Math.sin(diagAngle));

  const weldUnitCap = 14.85 * tw; // ASD kip/in (e.g. 3/16" -> 2.784 kip/in)
  const bb = parseFloat(state.s4Web.split('x')[0]) || 2.5;
  const webForce = Math.abs(s4.endDiagMag); // kips (axial demand in end diagonal)
  // Angled HSS branch perimeter along chord face = 2*bb (transverse) + 2*(bb / sinTheta) (sloped sides), capped by AISC K5 effective length factor (0.90)
  const totalWeldLength = (2 * bb + 2 * (bb / sinTheta)) * 0.90; // inches (~13.4 in for 2.5" HSS @ 30 deg)
  const weldTotalCap = weldUnitCap * totalWeldLength; // kips
  const weldDemandUnit = webForce / totalWeldLength; // kip/in
  const weldRatio = webForce / Math.max(0.01, weldTotalCap);

  // 2. AISC Chapter K2: Rectangular HSS-to-HSS Welded K-Connections
  const B = parseFloat(state.s4Top.split('x')[0]) || 4.0;
  const chordT = (state.s4Top.includes('1/4') ? 0.233 : 0.174);
  const beta = bb / B; // width ratio: 2.5 / 4.0 = 0.625
  const gamma = B / (2 * chordT); // chord wall slenderness B / (2t)
  const FyChord = 50.0; // ksi (ASTM A500 Grade C)
  const Omega = 1.67; // ASD safety factor for Chapter K

  // Limit State 1: Chord Wall Plastification (AISC Table K2.2 Gapped K-Connection):
  // P_n * sin(theta) = Fy * t^2 * 9.8 * beta_eff * sqrt(gamma) * Qf -> P_n = (...) / sin(theta)
  const Pn_plast_nominal = (FyChord * Math.pow(chordT, 2) * 9.8 * beta * Math.sqrt(gamma)) / sinTheta;
  const Pn_plast_asd = Pn_plast_nominal / Omega; // allowable axial branch capacity (kips)
  const plastRatio = webForce / Math.max(0.01, Pn_plast_asd);

  // Limit State 2: Punching Shear of Chord Face (AISC Table K2.2)
  // Perpendicular force component V = webForce * sinTheta acts on chord wall shear perimeter
  const shearArea = totalWeldLength * chordT; // in^2
  const shearDemandKsi = (webForce * sinTheta) / Math.max(0.01, shearArea);
  const shearCapKsi = (0.60 * FyChord) / Omega; // 0.60 * 50 / 1.67 = 17.96 ksi
  const punchRatio = shearDemandKsi / shearCapKsi;

  // 3. Truss-to-Column Seating (AISC Chapter J3):
  const reactionR = Math.abs(s4.reactionKips); // kips (15.75 kips gravity, 6.3 kips uplift)
  const boltCount = 4;
  const boltGroupShearCap = boltCount * bolt.shearCap;
  const boltRatio = reactionR / boltGroupShearCap;

  // 4. Stiffened Cap Plate Bending (AISC Chapter J4)
  const capArm = 1.75; // inches
  const M_cap = (reactionR / 2) * capArm; // kip-in
  const capWidth = 10.0; // inches
  const Z_cap = (capWidth * Math.pow(capThk, 2)) / 4; // in^3
  const capAllowM = (0.66 * 36.0 * Z_cap); // kip-in (A36 steel ASD)
  const capRatio = M_cap / Math.max(0.01, capAllowM);

  const overallPass = weldRatio <= 1.0 && plastRatio <= 1.0 && punchRatio <= 1.0 && boltRatio <= 1.0 && capRatio <= 1.0;

  return {
    weldSize: tw,
    weldSizeFrac: tw === 0.125 ? '1/8"' : (tw === 0.1875 ? '3/16"' : (tw === 0.25 ? '1/4"' : '5/16"')),
    weldUnitCap, totalWeldLength, weldTotalCap, weldDemandUnit, weldRatio,
    B, bb, beta, chordT,
    Pn_plast_nominal, Pn_plast_asd, plastRatio,
    shearDemandKsi, shearCapKsi, punchRatio,
    bolt, boltCount, reactionR, boltGroupShearCap, boltRatio,
    capThk, capArm, M_cap, capRatio,
    overallPass
  };
}

function drawConnectionsAndJoints() {
  const s6 = computeStage6();
  drawStage6JointDetail(s6);
  drawStage6LimitStates(s6);
}

function drawStage6JointDetail(s6) {
  const prep = prepCanvas('s6-detail-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const mode = state.s6JointMode;

  if (mode === 'truss-node') {
    // Mode 1: HSS Welded Truss Joint
    const cx = w * 0.44;
    const chordY = h * 0.68;
    const chordH = 64;
    const chordW = w * 0.72;

    // Bottom Chord HSS 4x4
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
    ctx.fillRect(cx - chordW / 2, chordY, chordW, chordH);
    ctx.strokeRect(cx - chordW / 2, chordY, chordW, chordH);

    // Wall thickness dashed lines
    const tPx = 5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
    ctx.strokeRect(cx - chordW / 2, chordY + tPx, chordW, chordH - 2 * tPx);
    ctx.setLineDash([]);

    // Vertical Web HSS 2.5x2.5
    const vertW = 40;
    const vertH = chordY - 40;
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
    ctx.fillRect(cx - vertW / 2, 40, vertW, vertH);
    ctx.strokeRect(cx - vertW / 2, 40, vertW, vertH);

    // Diagonal Web HSS 2.5x2.5 angled at 45 deg
    ctx.save();
    ctx.translate(cx, chordY);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
    ctx.fillRect(-vertW / 2, -145, vertW, 145);
    ctx.strokeRect(-vertW / 2, -145, vertW, 145);
    ctx.restore();

    // Fillet Welds (Triangular beads)
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(cx - vertW / 2, chordY);
    ctx.lineTo(cx - vertW / 2 - 8, chordY);
    ctx.lineTo(cx - vertW / 2, chordY - 8);
    ctx.closePath(); ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx + vertW / 2, chordY);
    ctx.lineTo(cx + vertW / 2 + 8, chordY);
    ctx.lineTo(cx + vertW / 2, chordY - 8);
    ctx.closePath(); ctx.fill();

    // AISC Weld Symbol Flag & Tail
    const flagX = cx - 70;
    const flagY = chordY - 26;
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - vertW / 2 - 4, chordY - 4);
    ctx.lineTo(flagX, flagY);
    ctx.lineTo(flagX - 55, flagY);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(flagX - 25, flagY);
    ctx.lineTo(flagX - 15, flagY);
    ctx.lineTo(flagX - 25, flagY - 10);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'right';
    ctx.fillText(`${s6.weldSizeFrac} E70XX`, flagX - 5, flagY - 5);
    ctx.fillText(`TYP (ALL AROUND)`, flagX - 5, flagY + 12);

    // Callouts & Dimensions
    ctx.textAlign = 'left'; ctx.fillStyle = '#38bdf8'; ctx.font = '700 11px "Inter", sans-serif';
    ctx.fillText(`DIAGONAL HSS ${state.s4Web}`, cx + 75, chordY - 85);
    ctx.fillText(`VERTICAL HSS ${state.s4Web}`, cx - vertW / 2, 28);
    ctx.fillStyle = '#94a3b8'; ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`CHORD: HSS ${state.s4Top} (Fy = 50 ksi, β = ${s6.beta.toFixed(3)})`, cx - chordW / 2 + 10, chordY + chordH + 18);

    // Right Side Spec Summary Table
    const tx = w * 0.74;
    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif';
    ctx.fillText('Truss Node Shop Detail', tx, 30);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(`• Weld Size:    ${s6.weldSizeFrac} Fillet`, tx, 50);
    ctx.fillText(`• Electrode:    E70XX (70 ksi)`, tx, 68);
    ctx.fillText(`• Unit Cap:     ${s6.weldUnitCap.toFixed(2)} kip/in`, tx, 86);
    ctx.fillText(`• Demand:       ${s6.weldDemandUnit.toFixed(2)} kip/in`, tx, 104);
    ctx.fillStyle = s6.weldRatio <= 1.0 ? '#34d399' : '#f87171';
    ctx.fillText(`• Weld Status:  ${(s6.weldRatio * 100).toFixed(1)}% ${s6.weldRatio <= 1.0 ? 'SAFE' : 'FAIL'}`, tx, 122);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`• Direct Weld (No Gusset)`, tx, 140);

  } else if (mode === 'col-cap') {
    // Mode 2: Column Cap Seating & Slotted Expansion Holes
    const cx = w * 0.42;
    const capY = h * 0.50;
    const colW = 60;
    const capW = 150;
    const capH = s6.capThk * 20;

    // Steel W12 Column Flanges & Web
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
    ctx.fillRect(cx - colW / 2, capY + capH, colW, h - capY - capH - 20);
    ctx.strokeRect(cx - colW / 2, capY + capH, colW, h - capY - capH - 20);

    // Cap Plate
    ctx.fillStyle = '#475569'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5;
    ctx.fillRect(cx - capW / 2, capY, capW, capH);
    ctx.strokeRect(cx - capW / 2, capY, capW, capH);

    // Stiffener Gussets
    ctx.fillStyle = '#334155'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - colW / 2, capY + capH);
    ctx.lineTo(cx - capW / 2 + 10, capY + capH);
    ctx.lineTo(cx - colW / 2, capY + capH + 45);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + colW / 2, capY + capH);
    ctx.lineTo(cx + capW / 2 - 10, capY + capH);
    ctx.lineTo(cx + colW / 2, capY + capH + 45);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // Truss Bottom Chord resting atop cap plate
    const trussW = 90;
    const trussH = 50;
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.8;
    ctx.fillRect(cx - trussW / 2, capY - trussH, trussW, trussH);
    ctx.strokeRect(cx - trussW / 2, capY - trussH, trussW, trussH);

    // 2 Visible High-Strength Bolts with slotted hole
    [-34, 34].forEach((bx, idx) => {
      const isSlotted = (idx === 1);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx + bx - 4, capY - trussH + 12, 8, trussH + capH + 16);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx + bx - 7, capY + capH + 10, 14, 8);
      ctx.fillRect(cx + bx - 7, capY - trussH + 8, 14, 8);

      if (isSlotted) {
        ctx.strokeStyle = '#f87171'; ctx.lineWidth = 1.2;
        ctx.strokeRect(cx + bx - 10, capY - 2, 20, capH + 4);
        ctx.fillStyle = '#fca5a5'; ctx.font = '600 9.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
        ctx.fillText(`Slotted ${s6.bolt.slotW}×${s6.bolt.slotL}`, cx + bx + 16, capY + 6);
        ctx.fillText(`(±0.38" Expansion)`, cx + bx + 16, capY + 18);
      }
    });

    ctx.textAlign = 'left'; ctx.fillStyle = '#38bdf8'; ctx.font = '700 11px "Inter", sans-serif';
    ctx.fillText(`TRUSS BOTTOM CHORD (HSS ${state.s4Bot})`, cx - trussW / 2, capY - trussH - 10);
    ctx.fillText(`COLUMN CAP: ${s6.capThk.toFixed(2)}" A36 STIFFENED`, cx - capW / 2, capY + capH + 60);

    const tx = w * 0.74;
    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif';
    ctx.fillText('Truss-to-Column Seating', tx, 30);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(`• End Reaction: ${s6.reactionR.toFixed(1)} kips`, tx, 50);
    ctx.fillText(`• Bolts:        (4) ${s6.bolt.name}`, tx, 68);
    ctx.fillText(`• Group Cap:    ${s6.boltGroupShearCap.toFixed(1)} kips`, tx, 86);
    ctx.fillStyle = s6.boltRatio <= 1.0 ? '#34d399' : '#f87171';
    ctx.fillText(`• Bolt Util:    ${(s6.boltRatio * 100).toFixed(1)}% ${s6.boltRatio <= 1.0 ? 'SAFE' : 'FAIL'}`, tx, 104);
    ctx.fillStyle = s6.capRatio <= 1.0 ? '#34d399' : '#f87171';
    ctx.fillText(`• Cap Bending:  ${(s6.capRatio * 100).toFixed(1)}% ${s6.capRatio <= 1.0 ? 'SAFE' : 'FAIL'}`, tx, 122);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`• Thermal Slot: ${s6.bolt.slotL} Stroke`, tx, 140);

  } else {
    // Mode 3: Z-Purlin Clip Connection Over Truss Top Chord
    const cx = w * 0.44;
    const topY = h * 0.62;
    const chordW = 200;
    const chordH = 50;

    // Truss Top Chord
    ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
    ctx.fillRect(cx - chordW / 2, topY, chordW, chordH);
    ctx.strokeRect(cx - chordW / 2, topY, chordW, chordH);

    // Purlin Clip Angle (L4x3x1/4 x 8" long)
    const clipW = 8;
    const clipH = 75;
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx - 4, topY - clipH, clipW, clipH);
    ctx.fillRect(cx - 30, topY - 8, 34, 8);

    // Fillet weld at base
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(cx - 30, topY); ctx.lineTo(cx - 38, topY); ctx.lineTo(cx - 30, topY - 8); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 4, topY); ctx.lineTo(cx + 12, topY); ctx.lineTo(cx + 4, topY - 8); ctx.closePath(); ctx.fill();

    // Nested Continuous Z-Purlins (Left & Right 14-ga sheets overlapping)
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx + 45, topY - clipH - 20);
    ctx.lineTo(cx + 8, topY - clipH - 20);
    ctx.lineTo(cx + 8, topY - 4);
    ctx.lineTo(cx - 35, topY - 4);
    ctx.stroke();

    ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 43, topY - clipH - 18);
    ctx.lineTo(cx + 12, topY - clipH - 18);
    ctx.lineTo(cx + 12, topY - 2);
    ctx.lineTo(cx - 33, topY - 2);
    ctx.stroke();

    // 2x 5/8" A325 Through-Bolts
    [-42, -18].forEach(by => {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - 10, topY + by - 3, 28, 6);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(cx - 12, topY + by - 5, 5, 10);
      ctx.fillRect(cx + 16, topY + by - 5, 5, 10);
    });

    ctx.textAlign = 'left'; ctx.fillStyle = '#38bdf8'; ctx.font = '700 11px "Inter", sans-serif';
    ctx.fillText('PURLIN CLIP: L4×3×1/4 (SHOP WELDED)', cx - 80, topY - clipH - 32);
    ctx.fillStyle = '#10b981';
    ctx.fillText(`3.5' NESTED Z${state.purlinDepth}×14ga PURLIN LAP`, cx + 22, topY - clipH + 10);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('(2) 5/8" A325 CLAMP BOLTS', cx + 22, topY - 24);

    const tx = w * 0.74;
    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif';
    ctx.fillText('Purlin Clip & Lap Detail', tx, 30);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(`• Clip:         L4×3×1/4×8" A36`, tx, 50);
    ctx.fillText(`• Weld to HSS:  3/16" Fillet`, tx, 68);
    ctx.fillText(`• Lap Bolts:    (2) 5/8" A325`, tx, 86);
    ctx.fillText(`• Lap Length:   3.5 ft Over Frame`, tx, 104);
    ctx.fillText(`• Shear Cap:    14.8 kips (Dual)`, tx, 122);
    ctx.fillStyle = '#34d399';
    ctx.fillText(`• Resists Ponding Sag`, tx, 140);
  }
}

function drawStage6LimitStates(s6) {
  const prep = prepCanvas('s6-stress-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const colW = (w - 60) / 3;
  const topY = 14;
  const panelH = h - 24;

  const states = [
    {
      title: '1. Chord Wall Plastification',
      code: 'AISC Eq. K2-1',
      demand: `P_demand = ${(s6.weldDemandUnit * s6.totalWeldLength).toFixed(1)} kips`,
      cap: `P_allow = ${s6.Pn_plast_asd.toFixed(1)} kips`,
      ratio: s6.plastRatio,
      desc: `Flexural bending of chord wall (t = ${s6.chordT}") under diagonal branch force.`,
      color: '#38bdf8'
    },
    {
      title: '2. Punching Shear Failure',
      code: 'AISC Eq. K2-2',
      demand: `f_v = ${s6.shearDemandKsi.toFixed(1)} ksi`,
      cap: `F_v = ${s6.shearCapKsi.toFixed(1)} ksi`,
      ratio: s6.punchRatio,
      desc: `Shear tear-out around branch perimeter (β = ${s6.beta.toFixed(2)} ≤ 0.85).`,
      color: '#10b981'
    },
    {
      title: '3. Fillet Weld Throat Shear',
      code: 'AISC Section J2.4',
      demand: `Demand = ${s6.weldDemandUnit.toFixed(2)} kip/in`,
      cap: `Cap = ${s6.weldUnitCap.toFixed(2)} kip/in`,
      ratio: s6.weldRatio,
      desc: `${s6.weldSizeFrac} E70XX fillet weld around all 4 faces (${s6.totalWeldLength.toFixed(1)}" total).`,
      color: '#f59e0b'
    }
  ];

  states.forEach((st, i) => {
    const x = 20 + i * (colW + 10);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
    ctx.fillRect(x, topY, colW, panelH);
    ctx.strokeStyle = st.ratio <= 1.0 ? '#334155' : '#ef4444';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, topY, colW, panelH);

    ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11px "Inter", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(st.title, x + 10, topY + 20);
    ctx.fillStyle = st.color; ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(st.code, x + 10, topY + 35);

    const gx = x + colW / 2;
    const gy = topY + 72;
    ctx.save();
    if (i === 0) {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(gx - 38, gy, 76, 22);
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.strokeRect(gx - 38, gy, 76, 22);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(gx - 33, gy); ctx.quadraticCurveTo(gx, gy + 11, gx + 33, gy); ctx.stroke();
      ctx.strokeStyle = '#ef4444'; ctx.fillStyle = '#ef4444'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(gx, gy - 18); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 4, gy - 6); ctx.lineTo(gx + 4, gy - 6); ctx.closePath(); ctx.fill();
    } else if (i === 1) {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(gx - 36, gy - 10, 72, 32);
      ctx.strokeStyle = '#64748b'; ctx.strokeRect(gx - 36, gy - 10, 72, 32);
      ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2; ctx.setLineDash([3, 2]);
      ctx.strokeRect(gx - 20, gy - 3, 40, 18); ctx.setLineDash([]);
      ctx.fillStyle = '#34d399'; ctx.font = '500 8.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText('Shear Perimeter', gx, gy + 10);
    } else {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(gx - 36, gy - 4, 72, 26);
      ctx.strokeStyle = '#64748b'; ctx.strokeRect(gx - 36, gy - 4, 72, 26);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath(); ctx.moveTo(gx - 18, gy - 4); ctx.lineTo(gx - 26, gy - 4); ctx.lineTo(gx - 18, gy - 12); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(gx + 18, gy - 4); ctx.lineTo(gx + 26, gy - 4); ctx.lineTo(gx + 18, gy - 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f1f5f9'; ctx.fillRect(gx - 18, gy - 22, 36, 18);
    }
    ctx.restore();

    const barY = topY + 108;
    const barW = colW - 20;
    const pct = Math.round(st.ratio * 100);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(x + 10, barY, barW, 7);
    ctx.fillStyle = st.ratio <= 1.0 ? '#10b981' : '#ef4444';
    ctx.fillRect(x + 10, barY, Math.min(barW, (st.ratio * barW)), 7);

    ctx.textAlign = 'left'; ctx.fillStyle = st.ratio <= 1.0 ? '#f1f5f9' : '#fca5a5'; ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(`Util: ${pct}% (${st.ratio <= 1.0 ? 'SAFE' : 'FAIL'})`, x + 10, barY + 21);
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillText(st.demand, x + 10, barY + 34);
    ctx.fillText(st.cap, x + 10, barY + 46);

    if (panelH > 175) {
      ctx.fillStyle = '#64748b'; ctx.font = '400 9px "Inter", sans-serif';
      wrapText(ctx, st.desc, x + 10, barY + 60, colW - 20, 12);
    }
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line, x, y);
      line = words[n] + ' ';
      y += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, x, y);
}

// ============================================================
// TAB 5: STAGE 5 — COLUMNS, X-BRACING & FOUNDATIONS (2D CAD)
// ============================================================
function drawColumnsAndFootings() {
  const s5 = computeStage5();
  drawStage5Column(s5);
  drawStage5Footing(s5);
}

function drawStage5Column(s5) {
  const prep = prepCanvas('s5-col-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const padY = 34;
  const colH = h - padY * 2;
  const topY = padY, botY = padY + colH;
  const colX = w * 0.32;

  // Vertical wide-flange column
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(colX - 8, topY, 16, colH);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5;
  ctx.strokeRect(colX - 8, topY, 16, colH);

  // Pin supports at top (Truss Seat) & bottom (Base Plate)
  [topY, botY].forEach(py => {
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath(); ctx.arc(colX, py, 5, 0, Math.PI * 2); ctx.fill();
  });

  // Vertical Axial Compression Arrow (P = 17.5k) at top
  ctx.strokeStyle = '#ef4444'; ctx.fillStyle = '#ef4444'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(colX, topY - 26); ctx.lineTo(colX, topY - 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(colX, topY - 5); ctx.lineTo(colX - 5, topY - 13); ctx.lineTo(colX + 5, topY - 13); ctx.closePath(); ctx.fill();
  ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
  ctx.fillText(`P = ${s5.P.toFixed(1)} kips (Axial)`, colX + 14, topY - 14);

  // Horizontal Distributed Wind Push Arrows (Left side of column)
  ctx.strokeStyle = '#f59e0b'; ctx.fillStyle = '#f59e0b'; ctx.lineWidth = 1.5;
  for (let i = 1; i <= 5; i++) {
    const ay = topY + (i / 6) * colH;
    ctx.beginPath(); ctx.moveTo(colX - 58, ay); ctx.lineTo(colX - 14, ay); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(colX - 13, ay); ctx.lineTo(colX - 21, ay - 4); ctx.lineTo(colX - 21, ay + 4); ctx.closePath(); ctx.fill();
  }
  ctx.textAlign = 'right';
  ctx.fillText(`Wind w = ${s5.wColPlf.toFixed(0)} plf`, colX - 66, topY + colH * 0.5);

  // Weak-axis Wall Girt Brace markers every 5 ft
  const nGirts = Math.floor(s5.H / 5);
  for (let g = 1; g < nGirts; g++) {
    const gy = botY - ((g * 5) / s5.H) * colH;
    ctx.fillStyle = '#10b981';
    ctx.fillRect(colX + 10, gy - 3, 10, 6);
  }

  // Right Side 1: Parabolic Wind Bending Moment Diagram (M_wind)
  const bmdX = w * 0.54;
  const maxM = 95;
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(bmdX, topY); ctx.lineTo(bmdX, botY); ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(bmdX, topY);
  ctx.quadraticCurveTo(bmdX + maxM * 1.4, topY + colH / 2, bmdX, botY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(245, 158, 11, 0.16)'; ctx.fill();
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5; ctx.stroke();

  ctx.fillStyle = '#fbbf24'; ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
  ctx.fillText(`M_wind = ${s5.Mwind.toFixed(1)} kip-ft`, bmdX + 12, topY + colH / 2 - 6);
  ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "Inter", sans-serif';
  ctx.fillText(`Cap: ${s5.col.Ma.toFixed(1)} kip-ft`, bmdX + 12, topY + colH / 2 + 10);

  // Right Side 2: Lateral Drift Curve vs H/240
  const drX = w * 0.80;
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(drX, topY); ctx.lineTo(drX, botY); ctx.stroke();

  const limPx = 42;
  const deflPx = Math.min(75, (s5.driftIn / s5.driftLimit) * limPx);
  ctx.strokeStyle = '#ef4444'; ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(drX + limPx, topY); ctx.lineTo(drX + limPx, botY); ctx.stroke(); ctx.setLineDash([]);

  ctx.strokeStyle = s5.driftRatio <= 1 ? '#10b981' : '#ef4444'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(drX, topY); ctx.quadraticCurveTo(drX + deflPx * 1.6, topY + colH / 2, drX, botY); ctx.stroke();

  ctx.fillStyle = s5.driftRatio <= 1 ? '#34d399' : '#f87171';
  ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText(`Δ = ${s5.driftIn.toFixed(2)}"`, drX + deflPx + 24, topY + colH / 2);
  ctx.fillStyle = '#94a3b8'; ctx.font = '500 9.5px "JetBrains Mono", monospace';
  ctx.fillText(`Limit H/240 = ${s5.driftLimit.toFixed(2)}"`, drX + limPx, botY + 15);
}

function drawStage5Footing(s5) {
  const prep = prepCanvas('s5-foot-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const cx = w * 0.38;
  const gradeY = h * 0.38;
  const pxPerFt = Math.min(34, (w * 0.42) / 6.5);
  const footW = s5.B * pxPerFt;
  const footH = 1.5 * pxPerFt;
  const pierW = 1.5 * pxPerFt;
  const pierH = 1.1 * pxPerFt;

  // Soil fill & grade line
  ctx.fillStyle = 'rgba(30, 41, 59, 0.4)';
  ctx.fillRect(0, gradeY, w, h - gradeY);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, gradeY); ctx.lineTo(w, gradeY); ctx.stroke();

  // Concrete Pier & Spread Footing
  const footTopY = gradeY + pierH - 4;
  ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5;
  ctx.fillRect(cx - pierW / 2, gradeY - 4, pierW, pierH);
  ctx.strokeRect(cx - pierW / 2, gradeY - 4, pierW, pierH);
  ctx.fillRect(cx - footW / 2, footTopY, footW, footH);
  ctx.strokeRect(cx - footW / 2, footTopY, footW, footH);

  // #5 Rebar Bottom Mat (3" clear cover)
  const rebY = footTopY + footH - 8;
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(cx - footW / 2 + 8, rebY); ctx.lineTo(cx + footW / 2 - 8, rebY); ctx.stroke();
  for (let rx = cx - footW / 2 + 14; rx <= cx + footW / 2 - 14; rx += 16) {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(rx, rebY - 3, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  // Steel Base Plate (14"x14"x3/4") + Column Stub
  const bpW = pierW * 0.82;
  ctx.fillStyle = '#64748b'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2;
  ctx.fillRect(cx - bpW / 2, gradeY - 12, bpW, 8);
  ctx.strokeRect(cx - bpW / 2, gradeY - 12, bpW, 8);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx - 12, 12, 24, gradeY - 24);

  // 4x OSHA Anchor Rods (2 visible in elevation with J-hooks)
  [-bpW * 0.34, bpW * 0.34].forEach(bx => {
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + bx, gradeY - 16);
    ctx.lineTo(cx + bx, footTopY + 14);
    ctx.lineTo(cx + bx + (bx < 0 ? -7 : 7), footTopY + 14);
    ctx.stroke();
  });

  // Live Soil Bearing Pressure Block underneath footing
  const pressY = footTopY + footH + 4;
  const pressH = Math.min(28, Math.max(8, (s5.qActualPsf / state.s5SoilQa) * 24));
  ctx.fillStyle = s5.soilRatio <= 1 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.3)';
  ctx.fillRect(cx - footW / 2, pressY, footW, pressH);
  ctx.strokeStyle = s5.soilRatio <= 1 ? '#10b981' : '#ef4444'; ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - footW / 2, pressY, footW, pressH);

  ctx.fillStyle = s5.soilRatio <= 1 ? '#6ee7b7' : '#fca5a5';
  ctx.font = '600 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText(`q = ${Math.round(s5.qActualPsf).toLocaleString()} psf / ${state.s5SoilQa.toLocaleString()} psf`, cx, pressY + pressH + 13);

  // Right-side Callout Schedule
  const tx = w * 0.65;
  ctx.textAlign = 'left'; ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif';
  ctx.fillText(`Footing: ${s5.B.toFixed(1)}' × ${s5.B.toFixed(1)}' × 1'-6" Thick`, tx, 28);
  ctx.fillStyle = '#94a3b8'; ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillText(`• Base Plate:   14"×14"×3/4" A36`, tx, 48);
  ctx.fillText(`• Anchors:      (4) 3/4"∅ F1554 (OSHA)`, tx, 66);
  ctx.fillText(`• Rebar Mat:    #5 @ 10" O.C. E.W.`, tx, 84);
  ctx.fillText(`• Ballast Wt:   ${s5.totalBallastKips.toFixed(1)} kips (SF ${s5.upliftSF.toFixed(2)}×)`, tx, 102);
  ctx.fillStyle = '#34d399';
  ctx.fillText(`• Floor Slab:   6" Thick, 4,000 psi`, tx, 120);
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
    <tr><td>Column Lateral Wind Drift</td><td class="mono">${s5.col.name}</td><td class="mono">&Delta; = ${s5.driftIn.toFixed(2)}" &le; ${s5.driftLimit.toFixed(2)}" (H/240)</td><td>${badge(s5.driftRatio <= 1)}</td></tr>
    <tr><td>Longitudinal X-Bracing</td><td class="mono">${s5.rod.name} (F1554)</td><td class="mono">T = ${s5.tRod.toFixed(1)}k / ${s5.rod.cap.toFixed(1)}k</td><td>${badge(s5.rodRatio <= 1)}</td></tr>
    <tr><td>Spread Footing Bearing</td><td class="mono">${s5.B.toFixed(1)}' &times; ${s5.B.toFixed(1)}' &times; 1.5'</td><td class="mono">${Math.round(s5.qActualPsf).toLocaleString()} psf &le; ${state.s5SoilQa.toLocaleString()} psf</td><td>${badge(s5.soilRatio <= 1)}</td></tr>
    <tr><td>Wind Uplift Ballast &amp; Anchors</td><td class="mono">(4) 3/4"&oslash; F1554 (OSHA)</td><td class="mono">Ballast ${s5.totalBallastKips.toFixed(1)}k / ${s5.stormUpliftKips}k (SF ${s5.upliftSF.toFixed(2)}&times;)</td><td>${badge(s5.upliftSF >= 1.4)}</td></tr>
  </table>

  <h2>Stage 6 — Steel Connections &amp; Joint Detailing (AISC 360-16 Ch. J &amp; K)</h2>
  <table>
    <tr><th>Joint / Detail</th><th>Specification</th><th>Demand / Capacity</th><th>Status</th></tr>
    <tr><td>HSS Web Fillet Weld</td><td class="mono">${s6.weldSizeFrac} E70XX (All Around)</td><td class="mono">${s6.weldDemandUnit.toFixed(2)} k/in / ${s6.weldUnitCap.toFixed(2)} k/in (${(s6.weldRatio * 100).toFixed(0)}%)</td><td>${badge(s6.weldRatio <= 1)}</td></tr>
    <tr><td>HSS Chord Plastification (K2-1)</td><td class="mono">Chord Wall t = ${s6.chordT}" (&beta; = ${s6.beta.toFixed(2)})</td><td class="mono">${(s6.weldDemandUnit * s6.totalWeldLength).toFixed(1)}k / ${s6.Pn_plast_asd.toFixed(1)}k (${(s6.plastRatio * 100).toFixed(0)}%)</td><td>${badge(s6.plastRatio <= 1)}</td></tr>
    <tr><td>HSS Punching Shear (K2-2)</td><td class="mono">Perimeter L = ${s6.totalWeldLength.toFixed(1)}"</td><td class="mono">${s6.shearDemandKsi.toFixed(1)} ksi / ${s6.shearCapKsi.toFixed(1)} ksi (${(s6.punchRatio * 100).toFixed(0)}%)</td><td>${badge(s6.punchRatio <= 1)}</td></tr>
    <tr><td>Truss-to-Column Seating</td><td class="mono">(4) ${s6.bolt.name} + ${s6.bolt.slotL} Slot</td><td class="mono">R = ${s6.reactionR.toFixed(1)}k / ${s6.boltGroupShearCap.toFixed(1)}k (${(s6.boltRatio * 100).toFixed(0)}%)</td><td>${badge(s6.boltRatio <= 1)}</td></tr>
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

// ============================================================
// UI SYNC & INTERACTIONS
// ============================================================
function updateUI() {
  const m = getMetrics();
  if (state.selectedFrame > m.frameCount) state.selectedFrame = Math.min(2, m.frameCount);

  // Header & Sliders
  document.getElementById('header-project-dim').innerHTML = `${state.span}' &times; ${m.length}' Warehouse`;
  document.getElementById('val-span').textContent = `${state.span} ft`;
  document.getElementById('val-bays').textContent = `${state.bays} bays`;

  const bayValEl = document.getElementById('val-bay-spacing');
  const bayBadgeEl = document.getElementById('bay-spacing-badge');
  const baySliderEl = document.getElementById('param-bay-spacing');
  const isStdBay = (state.baySpacing === 20 || state.baySpacing === 25 || state.baySpacing === 30);
  const isOverspanBay = state.baySpacing > 30;
  const bayStateClass = isStdBay ? 'is-standard' : (isOverspanBay ? 'is-overspan' : 'is-custom');

  bayValEl.textContent = `${state.baySpacing} ft`;
  bayValEl.className = `mono-val ${bayStateClass}`;
  if (bayBadgeEl) {
    bayBadgeEl.className = `bay-badge ${bayStateClass}`;
    bayBadgeEl.textContent = isStdBay ? 'STD' : (isOverspanBay ? 'LONG' : 'CUSTOM');
  }
  if (baySliderEl) {
    baySliderEl.value = state.baySpacing;
    baySliderEl.className = `bay-slider ${bayStateClass}`;
  }
  document.querySelectorAll('#bay-spacing-ticks .bay-tick').forEach(btn => {
    btn.classList.toggle('active', +btn.dataset.val === state.baySpacing);
  });

  document.getElementById('val-height').textContent = `${state.clearHeight} ft`;
  document.getElementById('val-pitch').textContent = `${state.pitch} : 12`;
  document.getElementById('val-purlin-depth').textContent = `${state.purlinDepth}"`;
  document.getElementById('hud-int-count').textContent = m.interiorCount;

  // KPIs
  document.getElementById('kpi-area').innerHTML = `${m.area.toLocaleString()} ft&sup2;`;
  document.getElementById('kpi-length').textContent = `${m.length} ft`;
  document.getElementById('kpi-peak').textContent = `${m.peakDepth} ft`;
  document.getElementById('kpi-frames').textContent = `${m.frameCount}`;

  // Selected Frame Inspector
  const f = state.selectedFrame;
  const isEnd = (f === 1 || f === m.frameCount);
  const tribW = isEnd ? state.baySpacing / 2 : state.baySpacing;
  const tribArea = tribW * state.span;
  const share = ((tribW / m.length) * 100).toFixed(1);

  document.getElementById('insp-frame-id').textContent = `Frame ${f}`;
  document.getElementById('insp-frame-pos').textContent = `${((f - 1) * state.baySpacing).toFixed(1)} ft`;
  const typeBadge = document.getElementById('insp-frame-type');
  typeBadge.textContent = isEnd ? 'Endwall' : 'Interior';
  typeBadge.className = `badge-mini ${isEnd ? 'endwall' : ''}`;

  const tribEl = document.getElementById('insp-frame-trib');
  tribEl.textContent = `${tribW.toFixed(1)} ft`;
  tribEl.className = `mono-val ${isEnd ? 'text-amber' : 'text-sky'}`;

  document.getElementById('insp-frame-area').innerHTML = `${tribArea.toLocaleString()} ft&sup2;`;
  document.getElementById('insp-frame-share').textContent = `${share}%`;
  document.getElementById('insp-frame-note').textContent = isEnd
    ? `Endwall frame carries half of one adjacent bay (${tribW.toFixed(1)}'). It carries half the roof gravity load of an interior frame, plus direct gable wind pressure.`
    : `Carries half of Bay ${f - 1} (${(state.baySpacing / 2).toFixed(1)}') + half of Bay ${f} (${(state.baySpacing / 2).toFixed(1)}'). Interior frames take 2× the gravity load of endwall frames.`;

  // Stage 4 Live AISC 360-16 Truss Code Verification UI
  const s4 = computeStage4();
  document.getElementById('val-s4-case').textContent = s4.isGravity ? 'D + Lr' : '0.6D + 0.6W';
  document.getElementById('val-s4-brace').textContent = state.s4Braced ? "Braced @ 15'" : `Unbraced (${state.span}')`;

  const s4Badge = document.getElementById('s4-overall-badge');
  s4Badge.textContent = s4.overallPass ? 'SAFE' : 'FAIL';
  s4Badge.className = `badge-mini ${s4.overallPass ? 'pass' : 'fail'}`;

  const setGauge = (valId, barId, ratio) => {
    const pct = Math.round(ratio * 100);
    document.getElementById(valId).textContent = `${pct}%`;
    const bar = document.getElementById(barId);
    bar.style.width = `${Math.min(100, pct)}%`;
    bar.className = `meter-fill ${pct > 100 ? 'fail' : (pct > 80 ? 'warn' : 'pass')}`;
  };

  setGauge('s4-top-util', 's4-top-bar', s4.topUtil);
  document.getElementById('s4-top-sub').textContent = `${s4.topForce >= 0 ? '+' : ''}${s4.topForce.toFixed(1)}k / ${s4.topCap.toFixed(1)}k • KL/r = ${s4.topKLr.toFixed(1)}`;

  setGauge('s4-bot-util', 's4-bot-bar', s4.upliftBucklingFail ? 1.5 : s4.botUtil);
  document.getElementById('s4-bot-sub').textContent = s4.isGravity
    ? `+${s4.botForceMag.toFixed(1)}k / ${s4.botCap.toFixed(1)}k (Pure Tension)`
    : `-${s4.botForceMag.toFixed(1)}k / ${s4.botCap.toFixed(1)}k • KL/r = ${Math.round(s4.botKLr)}`;

  setGauge('s4-web-util', 's4-web-bar', s4.webUtil);
  document.getElementById('s4-web-sub').textContent = `${s4.endDiagForce >= 0 ? '+' : ''}${s4.endDiagForce.toFixed(1)}k / ${s4.webCap.toFixed(1)}k • KL/r = ${Math.round(s4.webKLr)}`;

  const uAlert = document.getElementById('s4-uplift-alert');
  if (s4.isGravity) {
    uAlert.className = 's3-alert';
    uAlert.innerHTML = '<strong>GRAVITY MODE:</strong> Bottom chord is in pure tension. Toggle <em>Wind Uplift</em> to test compression reversal!';
  } else if (s4.upliftBucklingFail) {
    uAlert.className = 's3-alert fail';
    uAlert.innerHTML = `<strong>CRITICAL FAILURE (KL/r = ${Math.round(s4.botKLr)}):</strong> Bottom chord buckles in compression! Turn on <em>Braced @ 15'</em> Fly Braces.`;
  } else {
    uAlert.className = 's3-alert';
    uAlert.innerHTML = `<strong>PASSED UPLIFT (KL/r = ${Math.round(s4.botKLr)}):</strong> Bottom chord restrained by angle fly braces @ 15' O.C.`;
  }

  document.getElementById('s4-shortcut-eq').textContent = `M_max = wL²/8 = ${s4.mMax.toFixed(2)} kip-ft`;
  document.getElementById('s4-shortcut-force').textContent = `Chord Force = M / ${m.peakDepth}' = ${s4.botForceMag.toFixed(2)} kips`;

  // Stage 5 Live Columns, Bracing & Foundations UI
  const s5 = computeStage5();
  // StructLab v2: Multi-Truss, Lean-To, Snow & Per-Frame UI Sync
  const trussNames = { pratt: 'Pratt', howe: 'Howe', warren: 'Warren', scissor: 'Scissor', monoslope: 'Mono-Slope' };
  document.getElementById('val-truss-type').textContent = trussNames[state.trussType] || 'Pratt';
  const leanCount = (state.leanLeft ? 1 : 0) + (state.leanRight ? 1 : 0);
  document.getElementById('val-lean-width').textContent = leanCount > 0 ? `${leanCount}× ${state.leanWidth}' Wing` : `${state.leanWidth}' Wide`;
  document.getElementById('val-snow-pg').textContent = `${state.snowPg} psf`;
  document.getElementById('val-collateral').textContent = `${state.collateralPsf} psf`;
  document.getElementById('val-roof-live').textContent = `${state.roofLivePsf} psf`;
  document.getElementById('val-wind-v').textContent = `${state.windSpeedMph} mph`;
  const caseLabels = {
    gravity: `D+Lr (${s4.psf.toFixed(1)} psf)`,
    uplift: `0.6D+0.6W (${s4.psf.toFixed(1)} psf)`,
    snow: `D+S (${s4.psf.toFixed(1)} psf)`,
    drift: `D+S_drift (${s4.psf.toFixed(1)} psf)`
  };
  document.getElementById('val-s4-case').textContent = caseLabels[state.loadCase] || 'D + Lr';
  document.getElementById('val-s4-frame-trib').textContent = `${s4.trib}' Trib`;
  document.getElementById('val-frame-rtu').textContent = `${s4.rtuKips.toFixed(1)} kips`;
  document.getElementById('param-frame-rtu').value = s4.rtuKips;

  // Populate Per-Frame selector dropdown
  const fSel = document.getElementById('s4-frame-select');
  if (fSel) {
    const curOpts = fSel.options.length;
    if (curOpts !== m.frameCount) {
      fSel.innerHTML = '';
      for (let f = 1; f <= m.frameCount; f++) {
        const opt = document.createElement('option');
        opt.value = String(f);
        const kind = (f === 1 || f === m.frameCount) ? 'Endwall' : 'Interior';
        opt.textContent = `Frame ${f} (${kind})`;
        fSel.appendChild(opt);
      }
    }
    fSel.value = String(Math.min(state.selectedFrame, m.frameCount));
  }

  // Update topbar project header with Monitor dimensions when Lean-Tos are active
  if (m.leanSpanTotal > 0) {
    document.getElementById('header-project-dim').textContent = `${m.totalSpan}' × ${m.length}' Monitor (${state.span}'+${m.leanSpanTotal}')`;
  }

  document.getElementById('val-s5-soil').textContent = `${state.s5SoilQa.toLocaleString()} psf`;
  document.getElementById('val-s5-foot').textContent = `${s5.B.toFixed(1)}' × ${s5.B.toFixed(1)}'`;

  const s5Badge = document.getElementById('s5-overall-badge');
  s5Badge.textContent = s5.overallPass ? 'SAFE' : 'FAIL';
  s5Badge.className = `badge-mini ${s5.overallPass ? 'pass' : 'fail'}`;

  setGauge('s5-inter-val', 's5-inter-bar', s5.interRatio);
  document.getElementById('s5-inter-sub').textContent = `Axial ${Math.round(s5.axialRatio * 100)}% + Bending ${Math.round(s5.bendRatio * 100)}% ≤ 100%`;

  setGauge('s5-drift-val', 's5-drift-bar', s5.driftRatio);
  document.getElementById('s5-drift-sub').textContent = `Δ = ${s5.driftIn.toFixed(2)}" ≤ ${s5.driftLimit.toFixed(2)}" (H/240)`;

  setGauge('s5-rod-val', 's5-rod-bar', s5.rodRatio);
  document.getElementById('s5-rod-sub').textContent = `T = ${s5.tRod.toFixed(1)}k / ${s5.rod.cap.toFixed(1)}k (Bays 1 & 4)`;

  setGauge('s5-soil-val', 's5-soil-bar', s5.soilRatio);
  document.getElementById('s5-soil-sub').textContent = `${Math.round(s5.qActualPsf).toLocaleString()} psf ≤ ${state.s5SoilQa.toLocaleString()} psf (${s5.B.toFixed(1)}'×${s5.B.toFixed(1)}')`;

  const s5UpAlert = document.getElementById('s5-uplift-alert');
  const upOk = s5.upliftSF >= 1.4;
  s5UpAlert.className = `s3-alert ${upOk ? '' : 'fail'}`;
  s5UpAlert.innerHTML = upOk
    ? `<strong>UPLIFT BALLAST PASS (${s5.upliftSF.toFixed(2)}&times;):</strong> Footing + soil weight (${s5.totalBallastKips.toFixed(1)}k) safely resists ${s5.stormUpliftKips.toFixed(1)}k storm uplift.`
    : `<strong>UPLIFT BALLAST LOW (${s5.upliftSF.toFixed(2)}&times; &lt; 1.4&times;):</strong> Increase spread footing width B to add dead-weight ballast!`;

  document.getElementById('s5-col-head-badge').textContent = `P = ${s5.P.toFixed(1)}k • M = ${s5.Mwind.toFixed(1)} kip-ft • Δ = ${s5.driftIn.toFixed(2)}"`;
  document.getElementById('s5-foot-head-badge').textContent = `q = ${Math.round(s5.qActualPsf).toLocaleString()} psf ≤ ${state.s5SoilQa.toLocaleString()} psf • Uplift SF = ${s5.upliftSF.toFixed(2)}×`;

  // Stage 3 Live Code Verification UI
  const c3 = computeStage3();
  const s3Sel = document.getElementById('s3-profile-select');
  if (s3Sel) s3Sel.value = String(state.purlinDepth);
  document.getElementById('val-s3-mode').textContent = c3.isGirt ? 'Wall Girt' : 'Roof Purlin';
  document.getElementById('val-s3-cont').textContent = c3.isCont ? "3.5' Lapped" : 'Simple Span';
  document.getElementById('val-s3-spacing').textContent = `${c3.s.toFixed(1)} ft`;

  const overallPass = c3.stressPass && c3.deflPass;
  const ovBadge = document.getElementById('s3-overall-badge');
  ovBadge.textContent = overallPass ? 'PASS' : 'FAIL';
  ovBadge.className = `badge-mini ${overallPass ? 'pass' : 'fail'}`;

  const sPct = Math.round(c3.stressRatio * 100);
  document.getElementById('s3-stress-val').textContent = `${sPct}%`;
  const sBar = document.getElementById('s3-stress-bar');
  sBar.style.width = `${Math.min(100, sPct)}%`;
  sBar.className = `meter-fill ${sPct > 100 ? 'fail' : (sPct > 80 ? 'warn' : 'pass')}`;
  document.getElementById('s3-stress-sub').textContent = `f_b = ${c3.fb.toFixed(1)} ksi ${c3.stressPass ? '≤' : '>'} 30.0 ksi (${c3.govCase}: ${c3.psf.toFixed(1)} psf)`;

  const dPct = Math.round(c3.deflRatio * 100);
  document.getElementById('s3-defl-val').textContent = `${dPct}%`;
  const dBar = document.getElementById('s3-defl-bar');
  dBar.style.width = `${Math.min(100, dPct)}%`;
  dBar.className = `meter-fill ${dPct > 100 ? 'fail' : (dPct > 85 ? 'warn' : 'pass')}`;
  document.getElementById('s3-defl-sub').textContent = `Δ = ${c3.defl.toFixed(2)}" ${c3.deflPass ? '≤' : '>'} ${c3.activeLimit.toFixed(2)}" (L/${c3.lOver})`;

  const pAlert = document.getElementById('s3-ponding-alert');
  pAlert.className = `s3-alert ${c3.deflPass ? '' : 'fail'}`;
  pAlert.innerHTML = c3.deflPass
    ? `<strong>PASSED DEFLECTION (L/${c3.lOver}):</strong> Optimal stiffness — resists roof ponding &amp; screw leaks.`
    : `<strong>FAILED DEFLECTION (L/${c3.lOver}):</strong> Exceeds ${c3.isGirt ? 'L/180' : 'L/240'} — risk of roof ponding! Upgrade to Z9.5 or deeper.`;

  document.getElementById('s3-load-w').textContent = `${c3.wPlf.toFixed(1)} plf`;
  document.getElementById('s3-limits').textContent = `${c3.lim240.toFixed(2)}" • ${c3.lim180.toFixed(2)}"`;
  document.getElementById('s3-lap-val').textContent = c3.isCont ? "3.5 ft (1.75'/side)" : 'None (Simple)';

  // Viewport panel headers
  document.getElementById('s3-top-title').textContent = c3.isGirt
    ? `20' Perimeter Wall Girt Elevation (Horizontal Wind Push)`
    : `Live Bending Moment Diagram (BMD) — Two Adjacent ${c3.L}' Bays`;
  document.getElementById('s3-top-badge').textContent = c3.isGirt
    ? `Wind Push = ${c3.psf.toFixed(1)} psf (${c3.wPlf.toFixed(0)} plf)`
    : (c3.isCont ? `M+ = +${c3.mPos.toFixed(2)} kip-ft • M− = -${c3.mNeg.toFixed(2)} kip-ft` : `Simple Span M+ = +${c3.mPos.toFixed(2)} kip-ft`);
  document.getElementById('s3-bot-title').textContent = c3.isGirt
    ? 'Horizontal Girt Deflection Curve (IBC L/180 Wall Limit)'
    : 'Elastic Deflection Curve & IBC L/240 Ponding Threshold';
  const botBadge = document.getElementById('s3-bot-badge');
  botBadge.textContent = `Δ = ${c3.defl.toFixed(2)}" (L/${c3.lOver}) — ${c3.deflPass ? 'PASS' : 'FAIL'}`;
  botBadge.className = `mono-val ${c3.deflPass ? 'text-emerald' : 'text-amber'}`;

  // Stiffness Meter (relative to 8" Z-purlin, scaling by d^3)
  const relIx = Math.pow(state.purlinDepth / 8, 3);
  document.getElementById('stiffness-val').innerHTML = `${relIx.toFixed(2)}&times;`;
  const maxIx = Math.pow(12 / 8, 3);
  document.getElementById('stiffness-bar').style.width = `${Math.min(100, (relIx / maxIx) * 100)}%`;

  // Status bar
  const econText = state.baySpacing === 25
    ? "Bay Economy: Optimal (25' Standard Sweet Spot)"
    : state.baySpacing === 20
      ? "Bay Economy: Standard 20' (Conservative / More Frames)"
      : state.baySpacing === 30
        ? "Bay Economy: Standard 30' (Long-Span Z-Purlins)"
        : state.baySpacing < 20
          ? `Bay Economy: Custom Short (${state.baySpacing}') — High Frame/Footing Count`
          : state.baySpacing > 30
            ? `Bay Economy: Over-Span (${state.baySpacing}') — Check Z-Purlin Deflection`
            : `Bay Economy: Custom (${state.baySpacing}') — Non-Standard Mill Cut`;
  const statusEconEl = document.getElementById('status-economy');
  statusEconEl.textContent = econText;
  statusEconEl.style.color = isStdBay ? 'var(--accent-emerald)' : (isOverspanBay ? 'var(--accent-red)' : 'var(--accent-amber)');
  document.getElementById('status-purlins').textContent = `Purlin Lines: ${m.purlinLines} • Nodes/Truss: ${m.purlinLines}`;

  // Contextual Concept Card
  const conceptEl = document.getElementById('concept-content');
  if (state.activeTab === '3d') {
    conceptEl.innerHTML = `<h4>Load Path Overview</h4><p>Roof sheeting transfers gravity &amp; wind loads into <strong>Z-purlins</strong>, which bear directly on <strong>truss nodes</strong>, down the <strong>columns</strong>, and into the concrete piers. <strong>X-bracing</strong> resists lateral wind sway.</p>`;
  } else if (state.activeTab === 'plan') {
    conceptEl.innerHTML = `<h4>Tributary Width</h4><p>Each bay splits its roof weight equally between its left and right frames. That is why Interior Frames support <strong>${state.baySpacing}'</strong> of roof while Endwall Frames support <strong>${state.baySpacing / 2}'</strong>.</p>`;
  } else if (state.activeTab === 'truss') {
    conceptEl.innerHTML = `<h4>Golden Rule &amp; Uplift</h4><p>Place purlins directly over truss nodes to avoid local chord bending. Toggle <strong>Wind Uplift</strong> on the left to see how suction reverses forces—putting the bottom chord into compression!</p>`;
  } else if (state.activeTab === 'columns') {
    conceptEl.innerHTML = `<h4>Columns &amp; Anchors</h4><p>Perimeter W12 columns handle combined axial and wind bending. OSHA 1926.755 mandates a <strong>4-anchor bolt pattern</strong> per column for ironworker erection stability.</p>`;
  } else if (state.activeTab === 'connections') {
    conceptEl.innerHTML = `<h4>Why Direct Welded HSS?</h4><p>AISC 360 Chapter K governs branch-to-chord welded joints. By matching branch width ratio &beta; &le; 0.85 and using 1/4" chord wall thickness, the joint resists <strong>chord plastification</strong> without heavy, expensive gusset plates!</p>`;
  } else if (state.activeTab === 'bom') {
    conceptEl.innerHTML = `<h4>Steel Intensity Benchmark</h4><p>Commercial US steel warehouses typically average <strong>4.5 to 7.5 lbs/ft&sup2;</strong> of structural steel. Try switching Bay Spacing (20' vs 25' vs 30') or Roof Pitch to watch tonnage and cost shift in real time!</p>`;
  } else if (state.activeTab === 'cad') {
    conceptEl.innerHTML = `<h4>AutoCAD R12 DXF Standard</h4><p>DXF files exported here use <strong>AC1009 (R12)</strong> geometry with standard AIA/AISC structural layers (<code>S-FRAME</code>, <code>S-PURLIN</code>, <code>S-FOOT</code>), opening cleanly in AutoCAD, LibreCAD, FreeCAD, and QCAD.</p>`;
  } else if (state.activeTab === 'permit') {
    conceptEl.innerHTML = `<h4>IBC Chapter 17 Inspections</h4><p>A PE/SE stamp gets you the permit, while <strong>IBC Chapter 17 Special Inspections</strong> verify the ironworkers and concrete crew actually built it to spec (weld tests, bolt torque, 4,000 psi concrete cylinders).</p>`;
  } else {
    conceptEl.innerHTML = `<h4>Why Z-Shaped Purlins?</h4><p>Unlike C-channels, Z-purlins nest inside each other over interior frames. Bolting the 2–3 ft lap creates a <strong>continuous multi-span beam</strong>, cutting bending moment and deflection dramatically.</p>`;
  }

  // Stage 6 Live Connection UI
  const s6 = computeStage6();
  document.getElementById('val-s6-weld').textContent = `${s6.weldSizeFrac} (E70XX)`;
  document.getElementById('val-s6-bolt').textContent = `${s6.bolt.name}`;
  document.getElementById('val-s6-cap').textContent = `${s6.capThk.toFixed(2)}" A36`;
  document.getElementById('val-s6-slot').textContent = `${s6.bolt.slotW} × ${s6.bolt.slotL}`;

  const s6Badge = document.getElementById('s6-overall-badge');
  s6Badge.textContent = s6.overallPass ? 'SAFE' : 'FAIL';
  s6Badge.className = `badge-mini ${s6.overallPass ? 'pass' : 'fail'}`;

  setGauge('s6-weld-val', 's6-weld-bar', s6.weldRatio);
  document.getElementById('s6-weld-sub').textContent = `f_v = ${s6.weldDemandUnit.toFixed(2)} k/in ${s6.weldRatio <= 1 ? '≤' : '>'} ${s6.weldUnitCap.toFixed(2)} k/in (${s6.weldSizeFrac} E70XX)`;

  setGauge('s6-plast-val', 's6-plast-bar', s6.plastRatio);
  document.getElementById('s6-plast-sub').textContent = `P_allow = ${s6.Pn_plast_asd.toFixed(1)} kips ${s6.plastRatio <= 1 ? '≥' : '<'} ${(s6.weldDemandUnit * s6.totalWeldLength).toFixed(1)} kips demand`;

  setGauge('s6-punch-val', 's6-punch-bar', s6.punchRatio);
  document.getElementById('s6-punch-sub').textContent = `f_v = ${s6.shearDemandKsi.toFixed(1)} ksi ${s6.punchRatio <= 1 ? '≤' : '>'} ${s6.shearCapKsi.toFixed(1)} ksi (${s6.punchRatio <= 1 ? 'Shear Safe' : 'FAIL'})`;

  setGauge('s6-bolt-val', 's6-bolt-bar', s6.boltRatio);
  document.getElementById('s6-bolt-sub').textContent = `V = ${s6.reactionR.toFixed(1)} kips ${s6.boltRatio <= 1 ? '≤' : '>'} ${s6.boltGroupShearCap.toFixed(1)} kips (${s6.boltCount}× ${s6.bolt.name})`;

  document.getElementById('s6-prop-weld').textContent = `${s6.weldSizeFrac} Fillet E70XX`;
  document.getElementById('s6-prop-wcap').textContent = `${s6.weldUnitCap.toFixed(2)} kip/in (ASD)`;
  document.getElementById('s6-prop-wlen').textContent = `${s6.totalWeldLength.toFixed(1)}" (4 Sides)`;
  document.getElementById('s6-prop-beta').textContent = `${s6.beta.toFixed(3)} (${s6.bb}" / ${s6.B}")`;
  document.getElementById('s6-prop-cap').textContent = `${s6.capThk.toFixed(2)}" A36 Stiffened`;

  const s6Alert = document.getElementById('s6-connection-alert');
  s6Alert.className = `s3-alert ${s6.overallPass ? '' : 'fail'}`;
  s6Alert.innerHTML = s6.overallPass
    ? `<strong>AISC CHAPTER K COMPLIANT:</strong> HSS wall thickness (${s6.chordT}") provides ample plastification stiffness; no internal stiffener plates or gussets required!`
    : `<strong>CONNECTION OVERUTILIZED:</strong> Increase fillet weld size or increase chord wall thickness to satisfy AISC Chapter K!`;

  // Stage 6 panel title / badges
  document.getElementById('s6-top-title').textContent = state.s6JointMode === 'truss-node'
    ? 'HSS Welded Truss Joint (Branch-to-Chord Shop Detail per AISC Ch. K)'
    : state.s6JointMode === 'col-cap'
      ? 'Truss-to-Column Seating, Stiffened Cap Plate & Thermal Expansion Slot'
      : 'Z-Purlin Clip Connection, 3.5\' Nested Lap & Clamp Bolts';
  document.getElementById('s6-top-badge').textContent = state.s6JointMode === 'truss-node'
    ? `Weld Util: ${(s6.weldRatio * 100).toFixed(0)}% • Plastification: ${(s6.plastRatio * 100).toFixed(0)}%`
    : state.s6JointMode === 'col-cap'
      ? `Reaction R = ${s6.reactionR.toFixed(1)}k • Bolt Util: ${(s6.boltRatio * 100).toFixed(0)}%`
      : `Clip L4×3×1/4 • (2) 5/8" A325 Bolts`;
  const s6BotBadge = document.getElementById('s6-bot-badge');
  s6BotBadge.textContent = `Plast: ${(s6.plastRatio * 100).toFixed(0)}% • Punch: ${(s6.punchRatio * 100).toFixed(0)}% • Weld: ${(s6.weldRatio * 100).toFixed(0)}%`;
  s6BotBadge.className = `mono-val ${s6.overallPass ? 'text-emerald' : 'text-amber'}`;

  // Stage 7 Live BOM, Steel Tonnage & Cost UI
  const s7 = computeStage7();
  const regLabel = state.s7RegionMult === 0.9 ? '0.90× (Midwest)' : (state.s7RegionMult === 1.25 ? '1.25× (Coastal)' : '1.00× (US Avg)');
  document.getElementById('val-s7-region').textContent = regLabel;
  document.getElementById('val-s7-prim-rate').textContent = `$${state.s7PrimRate.toLocaleString()}/ton`;
  document.getElementById('val-s7-sec-rate').textContent = `$${state.s7SecRate.toLocaleString()}/ton`;
  document.getElementById('val-s7-conc-rate').textContent = `$${state.s7ConcRate.toLocaleString()}/CY`;
  document.getElementById('val-s7-erect-rate').textContent = `$${state.s7ErectRate.toLocaleString()}/ton`;

  document.getElementById('s7-table-badge').textContent = `${s7.m.area.toLocaleString()} ft² Shell • ${s7.totalSteelTons.toFixed(1)} Tons Steel • ${Math.round(s7.totalConcreteCy)} CY Concrete`;
  document.getElementById('s7-chart-badge').textContent = `Steel Intensity: ${s7.steelPsf.toFixed(2)} lbs/ft² • $${s7.costPerSqFt.toFixed(2)}/ft²`;

  const tbody = document.getElementById('s7-bom-tbody');
  if (tbody) {
    tbody.innerHTML = s7.rows.map(r => `
      <tr>
        <td><span class="bom-cat-pill ${r.cat}">${r.catLabel}</span></td>
        <td><strong>${r.item}</strong></td>
        <td class="num">${r.qty}</td>
        <td class="num">${r.unit}</td>
        <td class="num">${r.total}</td>
        <td class="num">$${Math.round(r.cost).toLocaleString()}</td>
      </tr>
    `).join('');
  }
  document.getElementById('s7-bom-total-steel').textContent = `${s7.totalSteelTons.toFixed(2)} Tons`;
  document.getElementById('s7-bom-total-cost').textContent = `$${Math.round(s7.totalCost).toLocaleString()}`;

  document.getElementById('s7-kpi-tons').textContent = `${s7.totalSteelTons.toFixed(1)} Tons`;
  document.getElementById('s7-kpi-psf').textContent = `${s7.steelPsf.toFixed(2)} psf`;
  document.getElementById('s7-kpi-cy').textContent = `${Math.round(s7.totalConcreteCy)} CY`;
  document.getElementById('s7-kpi-cost-sf').textContent = `$${s7.costPerSqFt.toFixed(2)}/ft²`;

  const effRatio = s7.steelPsf / 7.5;
  const s7Badge = document.getElementById('s7-overall-badge');
  s7Badge.textContent = s7.steelPsf <= 7.5 ? 'OPTIMAL' : 'HEAVY';
  s7Badge.className = `badge-mini ${s7.steelPsf <= 7.5 ? 'pass' : 'fail'}`;

  setGauge('s7-eff-val', 's7-eff-bar', effRatio);
  document.getElementById('s7-eff-sub').textContent = `${s7.steelPsf.toFixed(2)} lbs/ft² ${s7.steelPsf <= 7.5 ? '≤' : '>'} 7.5 lbs/ft² (US Warehouse Norm)`;

  const primShare = s7.primaryLbs / Math.max(1, s7.totalSteelLbs);
  const secShare = 1 - primShare;
  document.getElementById('s7-ratio-val').textContent = `${Math.round(primShare * 100)}% / ${Math.round(secShare * 100)}%`;
  document.getElementById('s7-ratio-bar').style.width = `${Math.round(primShare * 100)}%`;
  document.getElementById('s7-ratio-sub').textContent = `Primary ${s7.primaryTons.toFixed(1)}t • Secondary ${s7.secondaryTons.toFixed(1)}t`;

  const s7Alert = document.getElementById('s7-cost-alert');
  s7Alert.className = `s3-alert ${s7.steelPsf <= 7.5 ? '' : 'fail'}`;
  s7Alert.innerHTML = s7.steelPsf <= 7.5
    ? `<strong>ECONOMICAL SHELL (${s7.steelPsf.toFixed(2)} lbs/ft&sup2;):</strong> Right inside the 4.5&ndash;7.5 lbs/ft&sup2; US industrial steel benchmark!`
    : `<strong>HEAVY STEEL INTENSITY (${s7.steelPsf.toFixed(2)} lbs/ft&sup2;):</strong> Exceeds 7.5 psf norm — consider 25' bays or steeper roof pitch to cut truss tonnage.`;

  document.getElementById('s7-prop-prim').textContent = `$${Math.round(s7.primaryCost).toLocaleString()}`;
  document.getElementById('s7-prop-sec').textContent = `$${Math.round(s7.secondaryCost).toLocaleString()}`;
  document.getElementById('s7-prop-conc').textContent = `$${Math.round(s7.concreteCost).toLocaleString()}`;
  document.getElementById('s7-prop-erect').textContent = `$${Math.round(s7.erectionCost).toLocaleString()}`;
  document.getElementById('s7-prop-total').textContent = `$${Math.round(s7.totalCost).toLocaleString()}`;

  // Stage 8 Live CAD / DXF Blueprint Manifest UI
  const geo8 = buildStage8Geometry();
  const dxfStr = generateDxfString(geo8);
  const sheetShort = state.s8Sheet === 'S-101' ? 'S-101 Plan' : (state.s8Sheet === 'S-201' ? 'S-201 Truss' : 'S-301 Footing');
  document.getElementById('val-s8-sheet').textContent = sheetShort;
  document.getElementById('val-s8-units').textContent = state.s8Units === 'ft' ? 'Feet (1:1)' : 'Inches (1:12)';
  document.getElementById('s8-canvas-title').textContent = geo8.title;
  document.getElementById('s8-canvas-badge').textContent = `AutoCAD R12 DXF • 1:${state.s8Units === 'ft' ? '1 Feet' : '12 Inches'} • ${geo8.usedLayers.length} Active Layers`;

  document.getElementById('s8-prop-sheet').textContent = `${geo8.sheet} (${geo8.scaleLabel})`;
  document.getElementById('s8-prop-entities').textContent = `${geo8.ents.length} Entities`;
  document.getElementById('s8-prop-layers').textContent = `${geo8.usedLayers.length} / ${Object.keys(CAD_LAYERS).length} Layers`;
  document.getElementById('s8-prop-size').textContent = `${(dxfStr.length / 1024).toFixed(1)} KB`;

  const layerListEl = document.getElementById('s8-layer-list');
  if (layerListEl) {
    layerListEl.innerHTML = geo8.usedLayers.map(lName => {
      const info = CAD_LAYERS[lName] || { aci: 7, hex: '#cbd5e1', desc: '' };
      return `<div class="cad-layer-row"><span><span class="cad-layer-swatch" style="background:${info.hex};"></span>${lName}</span><span>ACI ${info.aci}</span></div>`;
    }).join('');
  }
  const dxfPrevEl = document.getElementById('s8-dxf-preview');
  if (dxfPrevEl) {
    dxfPrevEl.textContent = dxfStr.split('\n').slice(0, 26).join('\n') + '\n...';
  }

  // Stage 9 Live Permitting & IBC Chapter 17 UI
  const s9 = computeStage9();
  document.getElementById('val-s9-code').textContent = `${state.s9Code} IBC`;
  document.getElementById('val-s9-risk').textContent = state.s9Risk === 'II' ? 'Cat II (Std)' : 'Cat III (High)';
  document.getElementById('val-s9-sdc').textContent = `SDC ${state.s9Sdc} (${state.s9Sdc === 'B' ? 'Low' : (state.s9Sdc === 'C' ? 'Mod' : 'High')})`;
  document.getElementById('val-s9-seal').textContent = state.s9Seal === 'PE' ? 'PE License' : 'SE License';

  document.getElementById('s9-checklist-badge').textContent = `${s9.readyCount} / ${s9.checklist.length} Submittal Items Ready`;
  document.getElementById('s9-insp-badge').textContent = `${s9.inspections.length} Required Inspections • ${state.s9Code} IBC`;

  const checkBody = document.getElementById('s9-checklist-body');
  if (checkBody) {
    checkBody.innerHTML = s9.checklist.map(item => `
      <label class="permit-item ${item.checked ? 'checked' : (!item.auto ? '' : 'blocked')}">
        <input type="checkbox" data-s9-check="${item.id}" ${item.checked ? 'checked' : ''} ${item.auto ? 'disabled' : ''}>
        <div class="permit-item-body">
          <span class="permit-item-title">${item.title}</span>
          <span class="permit-item-desc">${item.desc}</span>
        </div>
      </label>
    `).join('');
    checkBody.querySelectorAll('input[data-s9-check]:not([disabled])').forEach(cb => {
      cb.addEventListener('change', e => {
        state.s9Checks[e.target.dataset.s9Check] = e.target.checked;
        updateUI();
      });
    });
  }

  const inspTbody = document.getElementById('s9-insp-tbody');
  if (inspTbody) {
    inspTbody.innerHTML = s9.inspections.map(i => `
      <tr>
        <td class="mono-val text-sky">${i.ref}</td>
        <td><strong>${i.task}</strong></td>
        <td><span class="bom-cat-pill ${i.freq === 'Continuous' ? 'misc' : 'primary'}">${i.freq}</span></td>
        <td>${i.agency}</td>
        <td class="mono-val text-emerald">${i.status}</td>
      </tr>
    `).join('');
  }

  const s9Badge = document.getElementById('s9-overall-badge');
  s9Badge.textContent = s9.submittalReady ? 'SUBMITTAL READY' : 'ACTION NEEDED';
  s9Badge.className = `badge-mini ${s9.submittalReady ? 'pass' : 'fail'}`;

  const progPct = Math.round(s9.pctReady * 100);
  document.getElementById('s9-prog-val').textContent = `${progPct}%`;
  const progBar = document.getElementById('s9-prog-bar');
  progBar.style.width = `${progPct}%`;
  progBar.className = `meter-fill ${s9.submittalReady ? 'pass' : (progPct >= 75 ? 'warn' : 'fail')}`;
  document.getElementById('s9-prog-sub').textContent = s9.allEngPass
    ? `${s9.readyCount} of ${s9.checklist.length} submittal package items complete`
    : 'Engineering Gate BLOCKED — fix failing structural check first!';

  const setGate = (id, ok) => {
    const el = document.getElementById(id);
    el.textContent = ok ? 'PASS' : 'FAIL';
    el.className = `mono-val ${ok ? 'text-emerald' : 'text-amber'}`;
  };
  setGate('s9-gate-s3', s9.s3Pass);
  setGate('s9-gate-s4', s9.s4Pass);
  setGate('s9-gate-s5', s9.s5Pass);
  setGate('s9-gate-s6', s9.s6Pass);

  const s9Alert = document.getElementById('s9-permit-alert');
  s9Alert.className = `s3-alert ${s9.submittalReady ? '' : 'fail'}`;
  s9Alert.innerHTML = s9.submittalReady
    ? `<strong>READY FOR PLAN CHECK:</strong> All structural stages PASS and ${s9.inspections.length} IBC Ch. 17 special inspections are scheduled.`
    : (!s9.allEngPass
      ? `<strong>PLAN-CHECK REJECTION RISK:</strong> One or more structural stages (3–6) are currently FAILING. Resolve before PE/SE stamping!`
      : `<strong>INCOMPLETE PACKAGE:</strong> Complete the remaining checklist items before submitting to the Building Department.`);

  document.getElementById('s9-seal-letters').textContent = state.s9Seal === 'PE' ? 'P.E.' : 'S.E.';
  document.getElementById('s9-seal-title').textContent = state.s9Seal === 'SE'
    ? 'SE Structural Seal Active'
    : (s9.seRecommended ? 'PE Selected (SE Recommended)' : 'PE Stamp Required');
  document.getElementById('s9-seal-note').textContent = s9.seRecommended
    ? `High seismic (SDC ${state.s9Sdc}) or Risk Cat ${state.s9Risk} jurisdictions (CA, WA, IL, HI) often mandate an S.E. Structural Engineer stamp.`
    : `Signed & sealed calc book + S-101/S-201/S-301 drawings required by municipal plan checker.`;

  // Redraw active viewport
  if (state.activeTab === '3d') rebuild3DModel();
  else if (state.activeTab === 'plan') drawPlan();
  else if (state.activeTab === 'truss') drawTruss();
  else if (state.activeTab === 'purlin') drawPurlin();
  else if (state.activeTab === 'columns') drawColumnsAndFootings();
  else if (state.activeTab === 'connections') drawConnectionsAndJoints();
  else if (state.activeTab === 'bom') drawStage7Charts();
  else if (state.activeTab === 'cad') drawStage8Blueprint();
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.view-tab').forEach(btn => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active);
  });
  document.querySelectorAll('.viewport-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === `view-${tab}`);
  });

  // Contextual sidebar sections
  document.getElementById('section-3d-layers').classList.toggle('hidden', tab !== '3d');
  document.getElementById('section-truss-loads').classList.toggle('hidden', tab !== 'truss');
  document.getElementById('section-purlin-nest').classList.toggle('hidden', tab !== 'purlin');
  document.getElementById('section-stage5-controls').classList.toggle('hidden', tab !== 'columns');
  document.getElementById('section-stage6-controls').classList.toggle('hidden', tab !== 'connections');
  document.getElementById('section-stage7-controls').classList.toggle('hidden', tab !== 'bom');
  document.getElementById('section-stage8-controls').classList.toggle('hidden', tab !== 'cad');
  document.getElementById('section-stage9-controls').classList.toggle('hidden', tab !== 'permit');
  document.getElementById('inspector-stage9-card').classList.toggle('hidden', tab !== 'permit');
  document.getElementById('inspector-stage8-card').classList.toggle('hidden', tab !== 'cad');
  document.getElementById('inspector-stage7-card').classList.toggle('hidden', tab !== 'bom');
  document.getElementById('inspector-stage6-card').classList.toggle('hidden', tab !== 'connections');
  document.getElementById('inspector-stage5-card').classList.toggle('hidden', tab !== 'columns');
  document.getElementById('inspector-stage4-card').classList.toggle('hidden', tab !== 'truss');
  document.getElementById('inspector-stage3-card').classList.toggle('hidden', tab !== 'purlin');
  document.getElementById('inspector-frame-card').classList.toggle('hidden', tab === 'purlin' || tab === 'truss' || tab === 'columns' || tab === 'connections' || tab === 'bom' || tab === 'cad' || tab === 'permit');

  updateUI();
  if (tab === '3d') handleResize();
}

function handleResize() {
  if (threeInitialized && state.activeTab === '3d') {
    const container = document.getElementById('three-container');
    if (container && container.clientWidth > 0) {
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    }
  }
  if (state.activeTab === 'plan') drawPlan();
  if (state.activeTab === 'truss') drawTruss();
  if (state.activeTab === 'purlin') drawPurlin();
  if (state.activeTab === 'columns') drawColumnsAndFootings();
  if (state.activeTab === 'connections') drawConnectionsAndJoints();
  if (state.activeTab === 'bom') drawStage7Charts();
  if (state.activeTab === 'cad') drawStage8Blueprint();
}

// ============================================================
// EVENT WIRING
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  // Tabs
  document.querySelectorAll('.view-tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Range sliders
  document.getElementById('param-span').addEventListener('input', e => {
    state.span = +e.target.value;
    updateUI();
  });
  document.getElementById('param-bays').addEventListener('input', e => {
    state.bays = +e.target.value;
    updateUI();
  });
  document.getElementById('param-height').addEventListener('input', e => {
    state.clearHeight = +e.target.value;
    updateUI();
  });

  // Segmented controls
  function bindSegmented(groupId, onSelect) {
    const group = document.getElementById(groupId);
    group.querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        onSelect(btn.dataset.val);
        updateUI();
      });
    });
  }

  // Parametric Bay Spacing slider + quick-snap ticks
  document.getElementById('param-bay-spacing').addEventListener('input', e => {
    state.baySpacing = +e.target.value;
    updateUI();
  });
  document.querySelectorAll('#bay-spacing-ticks .bay-tick').forEach(btn => {
    btn.addEventListener('click', () => {
      state.baySpacing = +btn.dataset.val;
      updateUI();
    });
  });

  bindSegmented('pitch-group', val => { state.pitch = +val; });
  bindSegmented('purlin-depth-group', val => { state.purlinDepth = +val; });
  bindSegmented('load-case-group', val => {
    state.loadCase = val;
    const notes = {
      gravity: 'Gravity (D + Lr): Top chord in <strong>compression</strong>, bottom chord in <strong>tension</strong>. Hover any FEA member to inspect exact axial forces.',
      uplift: 'Wind Uplift (0.6D + 0.6W): Severe suction causes <strong>force reversal</strong> — bottom chord snaps into compression and requires fly braces!',
      snow: `Balanced Snow (D + S, ASCE 7 Eq. 7.3-1): Flat roof snow p_f = 0.7×p_g adds heavy sustained downward gravity load across all purlin nodes.`,
      drift: 'Roof-Step Snow Drift (ASCE 7 §7.7): Wind sweeps snow off the upper roof into a heavy asymmetric triangular drift on the leeward/lean-to side!'
    };
    document.getElementById('load-case-note').innerHTML = notes[val] || notes.gravity;
  });

  // StructLab v2: Multi-Truss, Monitor Lean-Tos, Snow & Per-Frame Controls
  document.getElementById('s4-truss-type').addEventListener('change', e => { state.trussType = e.target.value; updateUI(); });
  document.getElementById('toggle-lean-left').addEventListener('change', e => { state.leanLeft = e.target.checked; updateUI(); });
  document.getElementById('toggle-lean-right').addEventListener('change', e => { state.leanRight = e.target.checked; updateUI(); });
  bindSegmented('lean-width-group', val => { state.leanWidth = +val; });
  document.getElementById('param-snow-pg').addEventListener('input', e => { state.snowPg = +e.target.value; updateUI(); });
  document.getElementById('param-collateral').addEventListener('input', e => { state.collateralPsf = +e.target.value; updateUI(); });
  document.getElementById('param-roof-live').addEventListener('input', e => { state.roofLivePsf = +e.target.value; updateUI(); });
  document.getElementById('param-wind-v').addEventListener('input', e => { state.windSpeedMph = +e.target.value; updateUI(); });
  document.getElementById('s4-frame-select').addEventListener('change', e => { state.selectedFrame = +e.target.value; updateUI(); });
  document.getElementById('param-frame-rtu').addEventListener('input', e => {
    const fIdx = Math.min(state.selectedFrame, getMetrics().frameCount);
    state.frameRtuLoads[fIdx] = +e.target.value;
    updateUI();
  });

  // 3D Layer toggles
  ['trusses', 'purlins', 'bracing', 'roof', 'trib', 'slab'].forEach(key => {
    document.getElementById(`toggle-${key}`).addEventListener('change', e => {
      state.layers[key] = e.target.checked;
      rebuild3DModel();
    });
  });

  // Camera presets
  document.querySelectorAll('.cam-btn').forEach(btn => {
    btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
  });

  // Stage 5 Controls (Columns, Bracing, Footings & Report Export)
  document.getElementById('s5-col-select').addEventListener('change', e => { state.s5Col = e.target.value; updateUI(); });
  document.getElementById('s5-rod-select').addEventListener('change', e => { state.s5Rod = e.target.value; updateUI(); });
  bindSegmented('s5-soil-group', val => { state.s5SoilQa = +val; });
  document.getElementById('param-footing-b').addEventListener('input', e => { state.s5FootB = +e.target.value; updateUI(); });
  document.getElementById('btn-export-report').addEventListener('click', exportCalculationReport);

  // Stage 6 Controls (Connections & Joints)
  bindSegmented('s6-joint-mode-group', val => { state.s6JointMode = val; });
  bindSegmented('s6-weld-group', val => { state.s6WeldSize = +val; });
  bindSegmented('s6-bolt-group', val => { state.s6BoltDia = val; });
  bindSegmented('s6-cap-group', val => { state.s6CapThk = +val; });

  // Stage 7 Controls (BOM, Steel Tonnage & Cost Take-Off)
  bindSegmented('s7-region-group', val => { state.s7RegionMult = +val; });
  document.getElementById('param-s7-prim-rate').addEventListener('input', e => { state.s7PrimRate = +e.target.value; updateUI(); });
  document.getElementById('param-s7-sec-rate').addEventListener('input', e => { state.s7SecRate = +e.target.value; updateUI(); });
  document.getElementById('param-s7-conc-rate').addEventListener('input', e => { state.s7ConcRate = +e.target.value; updateUI(); });
  document.getElementById('param-s7-erect-rate').addEventListener('input', e => { state.s7ErectRate = +e.target.value; updateUI(); });
  document.getElementById('toggle-s7-slab').addEventListener('change', e => { state.s7IncludeSlab = e.target.checked; updateUI(); });
  document.getElementById('btn-export-bom-csv').addEventListener('click', exportBomCsv);
  document.getElementById('btn-export-report-s7').addEventListener('click', exportCalculationReport);

  // Stage 8 Controls (CAD / DXF Blueprint Export)
  bindSegmented('s8-sheet-group', val => { state.s8Sheet = val; });
  bindSegmented('s8-units-group', val => { state.s8Units = val; });
  document.getElementById('toggle-s8-grid').addEventListener('change', e => { state.s8ShowGrid = e.target.checked; updateUI(); });
  document.getElementById('toggle-s8-dims').addEventListener('change', e => { state.s8ShowDims = e.target.checked; updateUI(); });
  document.getElementById('toggle-s8-title').addEventListener('change', e => { state.s8ShowTitle = e.target.checked; updateUI(); });
  document.getElementById('btn-export-dxf').addEventListener('click', exportActiveDxf);
  document.getElementById('btn-export-svg').addEventListener('click', exportActiveSvg);

  // Stage 9 Controls (Permitting & IBC Ch. 17 Special Inspections)
  bindSegmented('s9-code-group', val => { state.s9Code = val; });
  bindSegmented('s9-risk-group', val => { state.s9Risk = val; });
  bindSegmented('s9-sdc-group', val => { state.s9Sdc = val; });
  bindSegmented('s9-seal-group', val => { state.s9Seal = val; });
  document.getElementById('toggle-s9-aisc').addEventListener('change', e => { state.s9AiscCert = e.target.checked; updateUI(); });
  document.getElementById('btn-export-permit-pkg').addEventListener('click', exportPermitPackage);
  document.getElementById('btn-export-report-s9').addEventListener('click', exportCalculationReport);

  // Stage 4 Truss Controls
  document.getElementById('s4-top-select').addEventListener('change', e => { state.s4Top = e.target.value; updateUI(); });
  document.getElementById('s4-bot-select').addEventListener('change', e => { state.s4Bot = e.target.value; updateUI(); });
  document.getElementById('s4-web-select').addEventListener('change', e => { state.s4Web = e.target.value; updateUI(); });
  bindSegmented('s4-brace-group', val => { state.s4Braced = (val === 'braced'); });

  // Interactive Truss Canvas Member Hover/Click
  const trussCanvas = document.getElementById('truss-canvas');
  function pickTrussMember(e) {
    if (trussMembers.length === 0) return;
    const rect = trussCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best = null, bestD = 12;
    for (const mem of trussMembers) {
      const d = distToSegment(mx, my, mem.x1, mem.y1, mem.x2, mem.y2);
      if (d < bestD) { bestD = d; best = mem; }
    }
    const prevId = state.hoveredTrussMember ? state.hoveredTrussMember.id : null;
    const nextId = best ? best.id : null;
    if (prevId !== nextId) {
      state.hoveredTrussMember = best;
      const hud = document.getElementById('truss-member-hud');
      if (best) {
        const sgn = best.force >= 0 ? '+' : '';
        const mode = best.force < 0 ? 'Comp' : 'Tens';
        const ok = best.util <= 1.0 && !(best.kind === 'Bottom Chord' && best.force < 0 && best.klr > 200);
        hud.innerHTML = `<strong>${best.name}</strong> &nbsp;|&nbsp; Demand: <span style="color:${best.force < 0 ? '#f87171' : '#60a5fa'}">${sgn}${best.force.toFixed(1)} kips (${mode})</span> &nbsp;|&nbsp; Cap: ${best.cap.toFixed(1)}k &nbsp;|&nbsp; KL/r: ${best.klr.toFixed(1)} &nbsp;|&nbsp; Util: <strong>${(best.util * 100).toFixed(1)}%</strong> (${ok ? '<span style="color:#34d399">SAFE</span>' : '<span style="color:#f87171">FAIL</span>'})`;
      } else {
        hud.textContent = 'Hover or click any truss chord or web diagonal to inspect live AISC 360-16 forces & utilization';
      }
      drawTruss();
    }
  }
  trussCanvas.addEventListener('mousemove', pickTrussMember);
  trussCanvas.addEventListener('click', pickTrussMember);

  // Stage 3 Controls
  bindSegmented('s3-mode-group', val => { state.s3Mode = val; });
  bindSegmented('s3-cont-group', val => { state.s3Cont = val; });
  bindSegmented('s3-spacing-group', val => { state.purlinSpacing = +val; });
  document.getElementById('s3-profile-select').addEventListener('change', e => {
    state.purlinDepth = +e.target.value;
    document.querySelectorAll('#purlin-depth-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === e.target.value));
    updateUI();
  });

  // Reset button
  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    state.span = 60;
    state.bays = 4;
    state.baySpacing = 25;
    state.clearHeight = 20;
    state.pitch = 1;
    state.purlinDepth = 9.5;
    state.selectedFrame = 2;
    state.collateralPsf = 3;
    state.roofLivePsf = 20;
    state.snowPg = 35;
    state.windSpeedMph = 115;
    document.getElementById('param-span').value = 60;
    document.getElementById('param-bays').value = 4;
    document.getElementById('param-bay-spacing').value = 25;
    document.getElementById('param-height').value = 20;
    document.getElementById('param-collateral').value = 3;
    document.getElementById('param-roof-live').value = 20;
    document.getElementById('param-snow-pg').value = 35;
    document.getElementById('param-wind-v').value = 115;
    document.querySelectorAll('#pitch-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '1'));
    document.querySelectorAll('#purlin-depth-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '9.5'));
    updateUI();
    setCameraPreset('iso');
  });

  // Interactive Plan Canvas hover/click
  const planCanvas = document.getElementById('plan-canvas');
  function pickPlanFrame(e) {
    if (!planBounds) return;
    const rect = planCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const m = getMetrics();
    const rel = (mx - planBounds.ox) / planBounds.drawW;
    if (rel < -0.05 || rel > 1.05) return;
    const nearest = Math.round(rel * state.bays) + 1;
    const clamped = Math.max(1, Math.min(m.frameCount, nearest));
    if (clamped !== state.selectedFrame) {
      state.selectedFrame = clamped;
      updateUI();
    }
  }
  planCanvas.addEventListener('mousemove', pickPlanFrame);
  planCanvas.addEventListener('click', pickPlanFrame);

  window.addEventListener('resize', handleResize);

  // Boot
  initThree();
  updateUI();
});
