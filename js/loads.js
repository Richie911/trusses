// StructLab — Module 1: State, Catalogs, ASCE 7 Load Engine & Stage 3 (AISI S100)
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
  exposure: 'C',      // ASCE 7 wind exposure: 'B' | 'C' | 'D'
  enclosure: 'enclosed', // 'enclosed' (GCpi=±0.18) | 'partial' (GCpi=±0.55)
  unheated: false,    // ASCE 7 Table 7.3-2 thermal factor Ct (1.2 unheated vs 1.0 heated)
  ceiling: false,     // IBC Table 1604.3 ceiling attached? (L/240 vs L/180)
  sds: 0.35,          // ASCE 7 Ch. 11 short-period design spectral acceleration (g)
  sd1: 0.15,          // ASCE 7 Ch. 11 1-sec design spectral acceleration (g)
  roofPanel: 'pbr',   // 'pbr' (screw-down, min 1/2:12 w/ sealant) | 'standing' (min 1/4:12)
  rainRateInHr: 3.0,  // 100-yr 1-hr rainfall intensity (in/hr, ASCE 7 Ch. 8)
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
  s5ColBrace: 'every',   // girt flange bracing: 'every' | 'alt' | 'none'
  s5DriftLim: 100,       // H/60 | H/100 | H/180 | H/240 (AISC Design Guide 3 / MBMA)
  s5FrostIn: 36,         // IBC 1809.4 frost depth (inches, 12..60)
  s5SoilQa: 2500,        // psf
  s5FootB: 4.5,          // ft (B x B square footing, 1.5' thick)
  // Phase D: Warehouse Slab & IBC Occupancy
  slabThk: 6,            // inches (5, 6, 7, 8)
  rackPostKips: 10,      // kips per pallet rack post (ACI 360)
  forkliftKips: 12,      // kips forklift front axle load (ACI 360)
  subgradeK: 150,        // pci subgrade reaction modulus
  occType: 'S-1',        // 'S-1' (moderate hazard) | 'S-2' (low hazard)
  sprinklered: true,     // NFPA 13 automatic sprinkler system (IBC 903.2.9)
  // Framed Openings, IECC Energy & Bridge Crane
  overheadDoorSize: '12x12', // '12x12' | '14x14'
  overheadDoorCount: 2,      // 0..4 roll-up doors
  walkDoorCount: 2,          // 1..4 3x7 steel man doors
  climateZone: 5,            // IECC C402 / ASHRAE 90.1 climate zone (2..7)
  craneTons: 0,              // 0 | 5 | 10 ton overhead bridge crane (AISC DG7)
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
const COL_PLF = { 'W12x26': 26.0, 'W10x33': 33.0, 'W8x24': 24.0, 'W12x35': 35.0, 'W14x30': 30.0 };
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

// ASCE 7-16 Exposure constants (Table 26.11-1)
const EXPOSURE = { B: { a: 7.0, zg: 1200 }, C: { a: 9.5, zg: 900 }, D: { a: 11.5, zg: 700 } };

// Log-linear interpolation used by ASCE 7 C&C GCp charts (effective wind area, ft^2)
function logInterp(A, A1, v1, A2, v2) {
  if (A <= A1) return v1;
  if (A >= A2) return v2;
  return v1 + (v2 - v1) * Math.log10(A / A1) / Math.log10(A2 / A1);
}

// Unified ASCE 7-16 Design Load Engine (feeds Stages 3, 4, 5 & 6)
function computeRoofLoads(purlinSecOverride, tribOverride) {
  const m = getMetrics();
  const purlinSec = purlinSecOverride || Z_CATALOG[String(state.purlinDepth)] || Z_CATALOG['9.5'];
  const s = state.purlinSpacing;
  const Lbay = state.baySpacing;
  const trib = tribOverride !== undefined ? tribOverride : Lbay;

  // 1. Permanent Structural Dead Loads (psf)
  const roofingPsf = 2.0; // 24ga PBR roof panel + fasteners + 4" blanket insulation
  const purlinSelfPsf = purlinSec.wt / s; // actual Z-purlin self-weight (psf)
  const dPurlinStruct = roofingPsf + purlinSelfPsf;

  // Truss self-weight (psf) from selected HSS chords & webs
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

  // 3. ASCE 7-16 Ch. 7 Snow
  const pg = state.snowPg;
  const Is = state.s9Risk === 'III' ? 1.10 : 1.00;    // Table 1.5-2
  const Ce = 1.0;                                      // Table 7.3-1 (partially exposed)
  const Ct = state.unheated ? 1.2 : 1.0;               // Table 7.3-2
  const thetaDeg = Math.atan(state.pitch / 12) * 180 / Math.PI;
  const pf = 0.7 * Ce * Ct * Is * pg;                  // Eq. 7.3-1
  // Fig. 7.4-1 slippery (metal) unobstructed roof slope factor
  const csStart = Ct >= 1.2 ? 15 : (Ct > 1.0 ? 10 : 5);
  const Cs = thetaDeg <= csStart ? 1.0 : Math.max(0, 1 - (thetaDeg - csStart) / (70 - csStart));
  const ps = Cs * pf;                                  // Eq. 7.4-1
  const pm = (pg > 0 && thetaDeg < 15) ? (pg <= 20 ? Is * pg : 20 * Is) : 0; // §7.3.4 minimum
  const Wridge = state.trussType === 'monoslope' ? state.span : state.span / 2;
  const rainOnSnow = (pg > 0 && pg <= 20 && thetaDeg < Wridge / 50) ? 5 : 0; // §7.10
  const psBal = Math.max(ps + rainOnSnow, pm);
  const snowGovLabel = pm > ps + rainOnSnow ? 'p_m min (§7.3.4)' : (rainOnSnow > 0 ? 'p_s + rain-on-snow' : 'p_s');
  const gammaSnow = Math.min(30, 0.13 * pg + 14);      // Eq. 7.7-1 (pcf)
  const calcHd = (lu) => pg > 0
    ? Math.max(0, 0.43 * Math.cbrt(Math.max(20, lu)) * Math.pow(pg + 10, 0.25) - 1.5) // Fig. 7.6-1
    : 0;

  // §7.6.1 Unbalanced snow (hip & gable roofs, 1/2:12 to 7:12). Not required for mono-slope.
  const unbalApplies = state.trussType !== 'monoslope' && pg > 0 && thetaDeg >= 2.38 && thetaDeg <= 30.2;
  const Sslope = 12 / Math.max(0.01, state.pitch);
  let unbal = null;
  if (unbalApplies) {
    const W = state.span / 2;
    if (W <= 20) {
      unbal = { windward: 0, leeward: Is * pg, surcharge: 0, surLen: 0, hd: 0 };
    } else {
      const hd = calcHd(W);
      unbal = {
        windward: 0.3 * ps,
        leeward: ps,
        surcharge: (hd * gammaSnow) / Math.sqrt(Sslope),
        surLen: (8 * Math.sqrt(Sslope) * hd) / 3,
        hd
      };
    }
  }
  // Snow at x (ft from left eave) for wind-from-left unbalanced case
  const unbalSnowAt = (x) => {
    if (!unbal) return psBal;
    const mid = state.span / 2;
    if (x < mid) return unbal.windward;
    return unbal.leeward + ((x - mid) <= unbal.surLen ? unbal.surcharge : 0);
  };
  const snowPeakPsf = unbal ? Math.max(psBal, unbal.leeward + unbal.surcharge) : psBal;

  // 4. ASCE 7-16 Wind (Ch. 26-27 MWFRS, Ch. 30 C&C), ASD = 0.6W
  const V = state.windSpeedMph;
  const exp = EXPOSURE[state.exposure] || EXPOSURE.C;
  const hMean = state.clearHeight + m.eaveDepth + m.roofRise / 2;
  const Kz = 2.01 * Math.pow(Math.max(15, hMean) / exp.zg, 2 / exp.a); // Table 26.10-1
  const Kd = 0.85, Kzt = 1.0, G = 0.85;
  const qh = 0.00256 * Kz * Kzt * Kd * V * V;          // Eq. 26.10-1
  const q6 = 0.6 * qh;
  const GCpi = state.enclosure === 'partial' ? 0.55 : 0.18; // Table 26.13-1

  // Leeward wall Cp vs L/B (Fig. 27.3-1)
  const leewardCp = (lb) => lb <= 1 ? -0.5 : (lb <= 2 ? -0.5 + 0.2 * (lb - 1) : (lb <= 4 ? -0.3 + 0.05 * (lb - 2) : -0.2));
  const CpLwT = leewardCp(state.span / Math.max(1, m.length)); // wind normal to ridge
  const CpLwL = leewardCp(m.length / Math.max(1, state.span)); // wind parallel to ridge

  // Roof Cp, wind normal to ridge, theta < 10 deg (Fig. 27.3-1), x measured from windward eave
  const hL = hMean / state.span;
  const roofCpAt = (x) => {
    const cpA = x <= hMean ? -0.9 : (x <= 2 * hMean ? -0.5 : -0.3); // h/L <= 0.5
    const cpB = x <= hMean / 2 ? -1.3 : -0.7;                         // h/L >= 1.0
    if (hL <= 0.5) return cpA;
    if (hL >= 1.0) return cpB;
    return cpA + (cpB - cpA) * ((hL - 0.5) / 0.5);
  };
  // Net truss uplift (psf, negative = upward): 0.6 D_struct + 0.6W. Collateral Dc is EXCLUDED (§2.4.1).
  const upliftPsfAt = (xFromWindward) => 0.6 * dTrussStruct + q6 * (G * roofCpAt(xFromWindward) - GCpi);
  let upSum = 0;
  for (let i = 0; i < 60; i++) upSum += upliftPsfAt(((i + 0.5) / 60) * state.span);
  const netUpliftPsf = upSum / 60;
  const windUpliftPsf = netUpliftPsf - 0.6 * dTrussStruct;
  // Small downward roof pressure for D + 0.75(0.6W) + 0.75S (Cp = -0.18 with internal suction)
  const roofDownWindPsf = Math.max(0, q6 * (G * -0.18 + GCpi));

  // C&C roof (Fig. 30.3-2A, theta <= 7 deg). Purlin effective area = max(L*s, L^2/3)
  const Apurlin = Math.max(Lbay * s, (Lbay * Lbay) / 3);
  const gcpRoofZ1 = logInterp(Apurlin, 10, 1.7, 500, 1.0);
  const gcpRoofZ2 = logInterp(Apurlin, 10, 2.3, 500, 1.4);
  const gcpRoofZ3 = logInterp(Apurlin, 10, 3.2, 500, 1.4);
  const purlinUpliftGross = q6 * (gcpRoofZ2 + GCpi);  // edge zone governs typical purlin lines
  const purlinUpliftNet = purlinUpliftGross - 0.6 * dPurlinStruct;

  // C&C walls (Fig. 30.3-1), 10% reduction for roof slope <= 10 deg
  const girtLines = Math.max(3, Math.round(state.clearHeight / 5));
  const girtSp = state.clearHeight / girtLines;
  const Agirt = Math.max(Lbay * girtSp, (Lbay * Lbay) / 3);
  const wallRed = thetaDeg <= 10 ? 0.9 : 1.0;
  const gcpWall4Pos = logInterp(Agirt, 10, 1.0, 500, 0.7) * wallRed;
  const gcpWall5Neg = logInterp(Agirt, 10, 1.4, 500, 0.8) * wallRed;
  const girtPressPsf = q6 * (gcpWall4Pos + GCpi);
  const girtSuctPsf = q6 * (gcpWall5Neg + GCpi);
  const windGirtPsf = Math.max(girtPressPsf, girtSuctPsf);

  // Governing gravity (D + max(Lr, S)). Purlins near the ridge see the unbalanced surcharge.
  const purlinGovLiveOrSnow = Math.max(LrPurlin, snowPeakPsf);
  const purlinGovLabel = snowPeakPsf > LrPurlin ? (unbal && snowPeakPsf > psBal ? 'D + S_unbal' : 'D + S') : 'D + Lr';
  const purlinTotalPsf = dPurlinTotal + purlinGovLiveOrSnow;

  const trussGravityPsf = dTrussTotal + LrTruss;
  const trussSnowPsf = dTrussTotal + psBal;
  const trussGovGravityPsf = Math.max(trussGravityPsf, trussSnowPsf);
  const pfSnow = psBal; // legacy name used across UI

  return {
    roofingPsf, purlinSelfPsf, trussSelfPsf,
    dPurlinStruct, dTrussStruct, Dc, dPurlinTotal, dTrussTotal,
    Lr0, LrPurlin, LrTruss, AtPurlin, AtTruss,
    pg, Is, Ce, Ct, Cs, thetaDeg, pf, ps, pm, rainOnSnow, psBal, pfSnow, snowGovLabel,
    gammaSnow, calcHd, unbal, unbalSnowAt, snowPeakPsf,
    V, Kz, hMean, qh, q6, G, GCpi, CpLwT, CpLwL, roofCpAt, upliftPsfAt,
    netUpliftPsf, windUpliftPsf, roofDownWindPsf,
    Apurlin, gcpRoofZ1, gcpRoofZ2, gcpRoofZ3, purlinUpliftGross, purlinUpliftNet,
    girtSp, Agirt, girtPressPsf, girtSuctPsf, windGirtPsf,
    purlinGovLiveOrSnow, purlinGovLabel, purlinTotalPsf,
    trussGravityPsf, trussSnowPsf, trussGovGravityPsf
  };
}

function computeStage3(depthOverride) {
  const depthKey = String(depthOverride !== undefined ? depthOverride : state.purlinDepth);
  const sec = Z_CATALOG[depthKey] || Z_CATALOG['9.5'];
  const L = state.baySpacing;
  const s = state.purlinSpacing;
  const isGirt = state.s3Mode === 'girt';
  const isCont = state.s3Cont === 'continuous';
  const loads = computeRoofLoads(sec);

  const Lin = L * 12;
  const E = 29500000;  // psi
  const Fy = 50;
  const Fb = 30.0;     // ksi, gravity/pressure with compression flange braced by sheeting
  const Ieff = sec.Ix * 0.855;
  const mCoef = isCont ? 1 / 12 : 1 / 8;
  const momentOf = (p) => (p * s * L * L * mCoef) / 1000; // kip-ft
  const deflOf = (p) => {
    const wIn = (p * s) / 12;
    return isCont
      ? (wIn * Math.pow(Lin, 4)) / (185 * E * Ieff)
      : (5 * wIn * Math.pow(Lin, 4)) / (384 * E * Ieff);
  };

  // AISI S100 §I6.2.1 R-factor: through-fastened panel, compression flange unbraced under uplift/suction
  const R = isCont ? 0.70 : (sec.d <= 6.5 ? 0.70 : (sec.d <= 8.5 ? 0.65 : 0.50));
  const FbUplift = (R * Fy) / 1.67;

  let psf, govCase, upPsf, upCase, liveDefl, totalDefl, liveLim, totalLim, liveLabel, totalLabel;
  if (!isGirt) {
    psf = loads.purlinTotalPsf;
    govCase = loads.purlinGovLabel;
    upPsf = Math.max(0, loads.purlinUpliftNet);
    upCase = '0.6D + 0.6W (C&C Zone 2)';
    liveDefl = deflOf(loads.purlinGovLiveOrSnow);
    totalDefl = deflOf(psf);
    // IBC Table 1604.3 roof members
    liveLim = Lin / (state.ceiling ? 240 : 180);
    totalLim = Lin / (state.ceiling ? 180 : 120);
    liveLabel = state.ceiling ? 'L/240 (Lr/S)' : 'L/180 (Lr/S)';
    totalLabel = state.ceiling ? 'L/180 (D+L)' : 'L/120 (D+L)';
  } else {
    psf = loads.girtPressPsf;
    govCase = '0.6W pressure (Zone 4)';
    upPsf = loads.girtSuctPsf;
    upCase = '0.6W suction (Zone 5)';
    // IBC Table 1604.3 fn (f): wind deflection at 0.42W; metal siding secondary members L/90
    liveDefl = deflOf(0.7 * loads.windGirtPsf);
    totalDefl = liveDefl;
    liveLim = Lin / 90;
    totalLim = Lin / 90;
    liveLabel = 'L/90 @ 0.42W';
    totalLabel = liveLabel;
  }

  const wPlf = psf * s;
  const mPos = momentOf(psf);
  const mNeg = isCont ? (psf * s * L * L) / 10000 : 0;
  const fb = (mPos * 12) / sec.Sx;
  const stressRatio = fb / Fb;

  const mUp = momentOf(upPsf);
  const fbUp = (mUp * 12) / sec.Sx;
  const upliftRatio = fbUp / FbUplift;

  const liveRatio = liveDefl / liveLim;
  const totalRatio = totalDefl / totalLim;
  const liveGov = liveRatio >= totalRatio;
  const defl = liveGov ? liveDefl : totalDefl;
  const activeLimit = liveGov ? liveLim : totalLim;
  const limitLabel = liveGov ? liveLabel : totalLabel;
  const deflRatio = Math.max(liveRatio, totalRatio);
  const lOver = Math.round(Lin / Math.max(0.01, defl));
  const lim240 = Lin / 240;
  const lim180 = Lin / 180;

  return {
    sec, L, s, isGirt, isCont, psf, govCase, loads, wPlf,
    mPos, mNeg, fb, Fb, stressRatio,
    upPsf, upCase, R, FbUplift, mUp, fbUp, upliftRatio,
    defl, liveDefl, totalDefl, liveLim, totalLim, limitLabel,
    lim240, lim180, activeLimit, deflRatio, lOver,
    stressPass: stressRatio <= 1.0,
    upliftPass: upliftRatio <= 1.0,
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

