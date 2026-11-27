// StructLab — Module 2: 2D DSM FEA, Stages 4–6, Seismic ELF, Lean-To & Warehouse Extras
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

  return { nodes, members, rLeft, rRight, u };
}

const STAGE4_CASES = ['gravity', 'snow', 'unbalanced', 'uplift', 'upliftR', 'combo'];
const STAGE4_CASE_LABELS = {
  gravity: 'D + Lr', snow: 'D + S', unbalanced: 'D + S_unbal',
  uplift: '0.6D + 0.6W (\u2192)', upliftR: '0.6D + 0.6W (\u2190)', combo: 'D + 0.75(0.6W) + 0.75S'
};

function computeStage4(opts = {}) {
  const m = getMetrics();
  const topSec = HSS_TOP[state.s4Top] || HSS_TOP['4x4x1/4'];
  const botSec = HSS_BOT[state.s4Bot] || HSS_BOT['4x4x3/16'];
  const webSec = HSS_WEB[state.s4Web] || HSS_WEB['2.5x2.5x3/16'];

  const rawCase = opts.loadCase || state.loadCase; const loadCase = rawCase === 'drift' ? 'unbalanced' : rawCase;
  const isUplift = loadCase === 'uplift' || loadCase === 'upliftR';
  const isGravity = !isUplift;
  const L = state.span;
  const fIdx = Math.min(opts.frame || state.selectedFrame, m.frameCount);
  const isEndwall = (fIdx === 1 || fIdx === m.frameCount);
  const trib = isEndwall ? state.baySpacing / 2 : state.baySpacing;
  // RTU / hoist weight is gravity-only; it may not be counted on to resist uplift
  const rtuKips = isUplift ? 0 : (state.frameRtuLoads[fIdx] || 0);

  const loads = computeRoofLoads(undefined, trib);
  const D = loads.dTrussTotal;
  const snowAt = (x) => {
    if (loadCase === 'unbalanced') return loads.unbalSnowAt(x);
    return loads.psBal;
  };
  // [total psf, live/snow-only psf] at x (ft from left eave)
  const psfAt = (x) => {
    switch (loadCase) {
      case 'snow': return [D + loads.psBal, loads.psBal];
      case 'unbalanced': { const sn = snowAt(x); return [D + sn, sn]; }
      case 'uplift': { const p = loads.upliftPsfAt(x); return [p, p]; }
      case 'upliftR': { const p = loads.upliftPsfAt(L - x); return [p, p]; }
      case 'combo': {
        const lv = 0.75 * Math.max(loads.LrTruss, loads.psBal) + 0.75 * loads.roofDownWindPsf;
        return [D + lv, lv];
      }
      default: return [D + loads.LrTruss, loads.LrTruss];
    }
  };

  const panelLen = L / m.panels;
  const nodeLoadsY = [], liveLoadsY = [], psfNodes = [], snowNodePsf = [];
  for (let i = 0; i <= m.panels; i++) {
    const endFactor = (i === 0 || i === m.panels) ? 0.5 : 1.0;
    const x = i * panelLen;
    const [tot, live] = psfAt(x);
    psfNodes.push(tot);
    snowNodePsf.push(loadCase === 'snow' || loadCase === 'unbalanced' ? snowAt(x) : 0);
    nodeLoadsY.push((tot * trib * panelLen * endFactor) / 1000);
    liveLoadsY.push((live * trib * panelLen * endFactor) / 1000);
  }
  const psf = psfNodes.reduce((a, b) => a + b, 0) / psfNodes.length;

  // True 2D Direct Stiffness FEA (total load) + live-only run for IBC deflection
  const fea = solveTrussFEA(m, topSec, botSec, webSec, trib, nodeLoadsY, rtuKips);
  const feaLive = isUplift ? fea : solveTrussFEA(m, topSec, botSec, webSec, trib, liveLoadsY, 0);

  const wKlf = (psf * trib) / 1000;
  const totalLoadKips = nodeLoadsY.reduce((a, b) => a + b, 0) + rtuKips;
  const reactionKips = isUplift
    ? Math.min(fea.rLeft, fea.rRight)
    : Math.max(fea.rLeft, fea.rRight);
  const panelLoadKips = nodeLoadsY[Math.floor(m.panels / 2)];

  const topMems = fea.members.filter(x => x.kind === 'Top Chord');
  const botMems = fea.members.filter(x => x.kind === 'Bottom Chord');
  const diagMems = fea.members.filter(x => x.kind === 'Web Diagonal');
  const peakTop = topMems.reduce((a, b) => Math.abs(b.force) > Math.abs(a.force) ? b : a, topMems[0]);
  const peakBot = botMems.reduce((a, b) => Math.abs(b.force) > Math.abs(a.force) ? b : a, botMems[0]);

  // Every web diagonal: AISC E3 buckling (compression) or D2 yield 0.6Fy*Ag (tension)
  const webTensCap = 0.60 * 50 * webSec.Ag;
  let peakDiag = diagMems[0], webUtil = 0, webCap = webTensCap, webKLr = 0;
  diagMems.forEach(dm => {
    const comp = calcAiscCompCap(webSec.Ag, webSec.r, dm.lenFt * 12, 50);
    const cap = dm.force < 0 ? comp.cap : webTensCap;
    const u = Math.abs(dm.force) / Math.max(0.1, cap);
    if (u > webUtil) { webUtil = u; peakDiag = dm; webCap = cap; webKLr = comp.KLr; }
  });

  const topForce = peakTop.force;
  const botForce = peakBot.force;
  const topForceMag = Math.abs(topForce);
  const botForceMag = Math.abs(botForce);
  const endDiagForce = peakDiag.force;
  const endDiagMag = Math.abs(endDiagForce);
  const mMax = (Math.abs(wKlf) * L * L) / 8 + (rtuKips * L) / 4;

  const topComp = calcAiscCompCap(topSec.Ag, topSec.r, peakTop.lenFt * 12, 50);
  const topKLr = topComp.KLr;
  const topCap = topForce < 0 ? topComp.cap : (0.60 * 50 * topSec.Ag);
  const topUtil = topForceMag / Math.max(0.1, topCap);

  const botUnbracedFt = state.s4Braced ? 15.0 : L;
  const botComp = calcAiscCompCap(botSec.Ag, botSec.r, botUnbracedFt * 12, 50);
  const botKLr = botComp.KLr;
  const botCompCap = botComp.cap;
  const botCap = botForce < 0 ? botCompCap : botSec.tensCap;
  const botUtil = botForceMag / Math.max(0.1, botCap);
  const upliftBucklingFail = botForce < 0 && (botKLr > 200 || botUtil > 1.0);

  // IBC Table 1604.3 truss deflection (bottom chord nodes) + scissor horizontal spread at roller
  const P = m.panels;
  let deflTotal = 0, deflLive = 0;
  for (let i = 0; i <= P; i++) {
    deflTotal = Math.max(deflTotal, Math.abs(fea.u[i * 2 + 1]));
    deflLive = Math.max(deflLive, Math.abs(feaLive.u[i * 2 + 1]));
  }
  const Lin = L * 12;
  const liveLim = Lin / (state.ceiling ? 240 : 180);
  const totalLim = Lin / (state.ceiling ? 180 : 120);
  const deflUtil = isUplift ? 0 : Math.max(deflLive / liveLim, deflTotal / totalLim);
  const spread = Math.abs(fea.u[P * 2]);
  const spreadLimit = 1.0; // in, typical limit so columns aren't pushed out
  const spreadUtil = (state.trussType === 'scissor' && isGravity) ? spread / spreadLimit : 0;

  const overallPass = topUtil <= 1.0 && botUtil <= 1.0 && webUtil <= 1.0 && !upliftBucklingFail
    && deflUtil <= 1.0 && spreadUtil <= 1.0;

  return {
    topSec, botSec, webSec, loadCase, isGravity, isUplift, L, trib, isEndwall, fIdx, rtuKips,
    loads, psf, pfSnow: loads.psBal, wKlf, psfNodes, snowNodePsf,
    totalLoadKips, reactionKips, panelLoadKips, mMax,
    topForce, botForce, topForceMag, botForceMag,
    peakDiag, endDiagForce, endDiagMag, webCap, webKLr,
    topKLr, topCap, topUtil,
    botUnbracedFt, botKLr, botCompCap, botCap, botUtil, upliftBucklingFail,
    deflTotal, deflLive, liveLim, totalLim, deflUtil, spread, spreadLimit, spreadUtil,
    webUtil, overallPass, fea, nodeLoadsY
  };
}

// Envelope of every ASCE 7 ASD combination x every frame (memoized on state)
let _envCacheKey = null, _envCache = null;
function computeStage4Envelope() {
  const key = JSON.stringify(state, (k, v) => (k === 'hoveredTrussMember' || k === 'activeTab' || k === 'selectedFrame' || k === 'loadCase') ? undefined : v);
  if (key === _envCacheKey && _envCache) return _envCache;

  const m = getMetrics();
  const env = {
    top: { u: 0 }, bot: { u: 0 }, web: { u: 0 }, defl: { u: 0 }, spread: { u: 0 },
    maxGravReact: 0, maxUpliftReact: 0, buckleFail: false, govUtil: 0, gov: null, rows: []
  };
  const seen = new Map();
  for (let f = 1; f <= m.frameCount; f++) {
    const isEnd = (f === 1 || f === m.frameCount);
    const sig = `${isEnd}|${state.frameRtuLoads[f] || 0}`;
    if (seen.has(sig)) continue;
    seen.set(sig, f);
    STAGE4_CASES.forEach(c => {
      if ((c === 'snow' || c === 'unbalanced') && state.snowPg <= 0) return;
      const r = computeStage4({ loadCase: c, frame: f });
      const bump = (slot, u) => { if (u > env[slot].u) env[slot] = { u, case: c, frame: f }; };
      bump('top', r.topUtil);
      bump('bot', r.upliftBucklingFail ? Math.max(1.01, r.botUtil) : r.botUtil);
      bump('web', r.webUtil);
      bump('defl', r.deflUtil);
      bump('spread', r.spreadUtil);
      if (r.upliftBucklingFail) env.buckleFail = true;
      if (r.isGravity) env.maxGravReact = Math.max(env.maxGravReact, r.fea.rLeft, r.fea.rRight);
      else env.maxUpliftReact = Math.max(env.maxUpliftReact, -Math.min(r.fea.rLeft, r.fea.rRight));
      env.rows.push({ c, f, util: Math.max(r.topUtil, r.botUtil, r.webUtil, r.deflUtil, r.spreadUtil) });
    });
  }
  ['top', 'bot', 'web', 'defl', 'spread'].forEach(k => {
    if (env[k].u > env.govUtil) { env.govUtil = env[k].u; env.gov = { check: k, ...env[k] }; }
  });
  env.pass = env.govUtil <= 1.0 && !env.buckleFail;
  _envCacheKey = key;
  _envCache = env;
  return env;
}

// AISC A992 Wide-Flange Catalog (AISC Manual Table 1-1)
const COL_CATALOG = {
  'W8x24':  { name: 'W8 × 24',  Ag: 7.08, Ix: 82.7, Sx: 20.9, Zx: 23.1, rx: 3.42, ry: 1.61, rts: 1.84, J: 0.346, ho: 7.77, bf2tf: 8.12 },
  'W10x33': { name: 'W10 × 33', Ag: 9.71, Ix: 171,  Sx: 35.0, Zx: 38.8, rx: 4.19, ry: 1.94, rts: 2.20, J: 0.583, ho: 9.36, bf2tf: 9.15 },
  'W12x26': { name: 'W12 × 26', Ag: 7.65, Ix: 204,  Sx: 33.4, Zx: 37.2, rx: 5.17, ry: 1.51, rts: 1.75, J: 0.300, ho: 11.8, bf2tf: 8.54 },
  'W12x35': { name: 'W12 × 35', Ag: 10.3, Ix: 285,  Sx: 45.6, Zx: 51.2, rx: 5.25, ry: 1.54, rts: 1.79, J: 0.741, ho: 11.9, bf2tf: 6.31 },
  'W14x30': { name: 'W14 × 30', Ag: 8.85, Ix: 291,  Sx: 42.0, Zx: 47.3, rx: 5.73, ry: 1.49, rts: 1.74, J: 0.380, ho: 13.5, bf2tf: 8.74 }
};
const RAFTER_CATALOG = {
  'W8x10':  { name: 'W8 × 10',  Ag: 2.96, Ix: 30.8, Sx: 7.81, Zx: 8.87, rx: 3.22, ry: 0.841, rts: 0.988, J: 0.0426, ho: 7.89, bf2tf: 9.61, plf: 10 },
  'W10x12': { name: 'W10 × 12', Ag: 3.54, Ix: 53.8, Sx: 10.9, Zx: 12.6, rx: 3.90, ry: 0.785, rts: 0.983, J: 0.0546, ho: 9.66, bf2tf: 9.43, plf: 12 },
  'W12x14': { name: 'W12 × 14', Ag: 4.16, Ix: 88.6, Sx: 14.9, Zx: 17.4, rx: 4.62, ry: 0.753, rts: 0.980, J: 0.0704, ho: 11.7, bf2tf: 8.82, plf: 14 },
  'W12x19': { name: 'W12 × 19', Ag: 5.57, Ix: 130,  Sx: 21.3, Zx: 24.7, rx: 4.82, ry: 0.822, rts: 1.02,  J: 0.180,  ho: 11.9, bf2tf: 7.41, plf: 19 },
  'W14x22': { name: 'W14 × 22', Ag: 6.49, Ix: 199,  Sx: 29.0, Zx: 33.2, rx: 5.54, ry: 1.04,  rts: 1.27,  J: 0.208,  ho: 13.4, bf2tf: 7.46, plf: 22 }
};

// AISC 360-16 Ch. F (F2 lateral-torsional buckling + F3 flange local buckling), ASD Omega = 1.67
function calcAiscFlexCap(sec, LbIn, Cb = 1.0, Fy = 50) {
  const E = 29000;
  const Mp = Fy * sec.Zx; // kip-in
  const Lp = 1.76 * sec.ry * Math.sqrt(E / Fy);
  const jc = sec.J / (sec.Sx * sec.ho);
  const Lr = 1.95 * sec.rts * (E / (0.7 * Fy)) * Math.sqrt(jc + Math.sqrt(jc * jc + 6.76 * Math.pow(0.7 * Fy / E, 2)));
  let Mn;
  if (LbIn <= Lp) Mn = Mp;
  else if (LbIn <= Lr) Mn = Math.min(Mp, Cb * (Mp - (Mp - 0.7 * Fy * sec.Sx) * ((LbIn - Lp) / (Lr - Lp))));
  else {
    const lr = LbIn / sec.rts;
    const Fcr = (Cb * Math.PI * Math.PI * E) / (lr * lr) * Math.sqrt(1 + 0.078 * jc * lr * lr);
    Mn = Math.min(Mp, Fcr * sec.Sx);
  }
  // F3 noncompact flange
  const lamP = 0.38 * Math.sqrt(E / Fy), lamR = 1.0 * Math.sqrt(E / Fy);
  if (sec.bf2tf > lamP) {
    const Mflb = Mp - (Mp - 0.7 * Fy * sec.Sx) * ((sec.bf2tf - lamP) / (lamR - lamP));
    Mn = Math.min(Mn, Mflb);
  }
  return { Mn, Ma: Mn / 1.67 / 12, Lp: Lp / 12, Lr: Lr / 12 };
}

// F1554 Gr.36 threaded rods: ASD tension = min(Fy*Ag/1.67, 0.75*Fu*Ab/2.00)
const ROD_CATALOG = {};
[['5/8', 0.307], ['3/4', 0.442], ['7/8', 0.601], ['1', 0.785]].forEach(([k, Ab]) => {
  ROD_CATALOG[k] = { name: `${k}"\u2205 Rod`, Ab, cap: Math.min((36 * Ab) / 1.67, (0.75 * 58 * Ab) / 2.0) };
});

// ASCE 7-16 Ch. 11-12 Seismic: SDC + Equivalent Lateral Force coefficient
function computeSeismic() {
  const m = getMetrics();
  const SDS = state.sds, SD1 = state.sd1;
  const riskIII = state.s9Risk === 'III';
  const Ie = riskIII ? 1.25 : 1.0;
  const sdcOf = (v, t) => v < t[0] ? 'A' : (v < t[1] ? 'B' : (v < t[2] ? 'C' : 'D'));
  const order = { A: 0, B: 1, C: 2, D: 3 };
  const sdcS = sdcOf(SDS, [0.167, 0.33, 0.50]);
  const sdc1 = sdcOf(SD1, [0.067, 0.133, 0.20]);
  const sdc = order[sdcS] >= order[sdc1] ? sdcS : sdc1;
  const highSdc = sdc === 'D';
  // Table 12.2-1: SDC A-C "steel not specifically detailed" R=3, Cd=3; SDC D: OCBF (R=3.25, Cd=3.25) / OMF (R=3.5, Cd=3)
  const Rlong = highSdc ? 3.25 : 3.0, CdLong = highSdc ? 3.25 : 3.0;
  const Rtrans = highSdc ? 3.5 : 3.0, CdTrans = 3.0;
  const hn = state.clearHeight + m.eaveDepth + m.roofRise / 2;
  const T = 0.02 * Math.pow(hn, 0.75);           // Table 12.8-2 "all other"
  const csOf = (R) => {
    const cs = SDS / (R / Ie);
    const csMax = SD1 / (T * (R / Ie));
    const csMin = Math.max(0.044 * SDS * Ie, 0.01);
    return Math.max(csMin, Math.min(cs, csMax));
  };
  const CsLong = csOf(Rlong), CsTrans = csOf(Rtrans);
  const loads = computeRoofLoads();
  // §12.7.2 effective seismic weight: roof D + collateral + 20% pf if pf > 30 psf + half the walls
  const snowW = loads.pf > 30 ? 0.2 * loads.pf : 0;
  const roofPsfW = loads.dTrussTotal + snowW;
  const wallPsf = 3.5;
  const perim = 2 * (m.length + state.span);
  const Wtotal = (roofPsfW * state.span * m.length + wallPsf * perim * (state.clearHeight / 2)) / 1000; // kips
  const Wframe = (roofPsfW * state.span * state.baySpacing + wallPsf * 2 * state.baySpacing * (state.clearHeight / 2)) / 1000;
  return {
    SDS, SD1, Ie, sdc, highSdc, Rlong, Rtrans, CdLong, CdTrans, hn, T,
    CsLong, CsTrans, Wtotal, Wframe,
    VlongKips: CsLong * Wtotal,      // strength-level E
    VframeKips: CsTrans * Wframe
  };
}

function computeStage5() {
  const m = getMetrics();
  const env = computeStage4Envelope();
  const seis = computeSeismic();
  const lean = computeLeanTo();
  const col = COL_CATALOG[state.s5Col] || COL_CATALOG['W12x26'];
  const rod = ROD_CATALOG[state.s5Rod] || ROD_CATALOG['7/8'];
  const H = state.clearHeight;
  const bay = state.baySpacing;
  const span = state.span;
  const loads = computeRoofLoads(undefined, bay);
  const E = 29000;
  const Hin = H * 12;

  // 1. Gravity axial: governing envelope truss reaction + lean-to rafter + wall + column self-weight + bridge crane
  const colSelfKips = ((COL_PLF[state.s5Col] || 26) * (H + m.eaveDepth)) / 1000;
  const wallDead = (bay * H * 3.5) / 1000;
  const leanReact = lean ? lean.highReactKips : 0;
  // AISC Design Guide 7: Overhead Bridge Crane vertical wheel load (with 25% CMAA impact) + 1.5' bracket eccentricity
  const craneTons = state.craneTons || 0;
  const craneVertKips = craneTons > 0 ? (craneTons * 2.0 * 1.25 * 0.85 + (craneTons === 10 ? 5.5 : 3.2)) : 0;
  const craneLatKips = craneTons > 0 ? (craneTons * 2.0 * 0.10) : 0;
  const craneEccMom = craneVertKips * 1.5; // kip-ft bracket eccentricity moment
  const P = env.maxGravReact + leanReact + wallDead + colSelfKips + craneVertKips;

  // 2. Transverse frame: truss moment-connected to columns (portal), pinned column bases.
  //    Windward/leeward wall loads per ASCE 7 Fig. 27.3-1, both internal pressure signs.
  const q6 = loads.q6, G = loads.G;
  let gov = null, maxDriftAsd = 0;
  [loads.GCpi, -loads.GCpi].forEach(gi => {
    const w1 = (q6 * (G * 0.8 - gi) * bay) / 1000;                   // klf, windward column
    const w2 = (q6 * (G * Math.abs(loads.CpLwT) + gi) * bay) / 1000; // klf, leeward column
    const Ptop = (w1 + w2) * m.eaveDepth;                            // kips, wall strip at truss depth
    const V1 = ((w1 + w2) * H) / 2 + (3 * H * (w1 - w2)) / 16 + Ptop / 2;
    const V2 = (w1 + w2) * H + Ptop - V1;
    const colM = (V, w) => {
      const top = V * H - (w * H * H) / 2;
      const y = w > 0 ? V / w : Infinity;
      const inner = (y > 0 && y < H) ? (V * V) / (2 * w) : 0;
      return Math.max(Math.abs(top), Math.abs(inner));
    };
    const Mmax = Math.max(colM(V1, w1), colM(V2, w2));
    const EI = E * col.Ix;
    const drift = (V1 * Math.pow(Hin, 3)) / (3 * EI) - ((w1 / 12) * Math.pow(Hin, 4)) / (8 * EI);
    const Hlat = (w1 + w2) * H + Ptop;
    const kneeShear = Math.max(Math.abs(V1 - w1 * H), Math.abs(V2 - w2 * H));
    const baseShear = Math.max(V1, V2);
    const ot = (((w1 + w2) * H * H) / 2 + Ptop * (H + m.eaveDepth / 2)) / span;
    maxDriftAsd = Math.max(maxDriftAsd, Math.abs(drift));
    const cand = { gi, w1, w2, Ptop, V1, V2, Mmax, drift: Math.abs(drift), Hlat, kneeShear, baseShear, ot };
    if (!gov || Mmax > gov.Mmax) gov = cand;
  });

  // Seismic transverse (ASD 0.7E at roof level, rigid truss): each column shear Vs/2
  const VsAsd = 0.7 * seis.VframeKips;
  const Meq = (VsAsd / 2) * H;
  const seismicGoverns = Meq > gov.Mmax;
  const Mlat = Math.max(gov.Mmax, Meq);
  const Hlat = Math.max(gov.Hlat, VsAsd);
  const driftAsd = seismicGoverns
    ? ((VsAsd / 2) * Math.pow(Hin, 3)) / (3 * E * col.Ix)
    : maxDriftAsd;

  // Serviceability drift at 0.42W (= 0.7 x ASD wind), limit H/60..H/200 (AISC Design Guide 3)
  const driftIn = 0.7 * maxDriftAsd;
  const driftLimit = Hin / state.s5DriftLim;
  // Seismic story drift: Cd * delta_xe / Ie <= 0.025 hsx (Table 12.12-1)
  const deltaXe = ((seis.VframeKips / 2) * Math.pow(Hin, 3)) / (3 * E * col.Ix);
  const seisDrift = (seis.CdTrans * deltaXe) / seis.Ie;
  const seisDriftLimit = 0.025 * Hin;
  const driftRatio = Math.max(driftIn / driftLimit, seisDrift / seisDriftLimit);

  // AISC App. 8 B2 (P-Delta) amplification, ASD alpha = 1.6
  const Pstory = 2 * P;
  const PeStory = (0.85 * Hlat * Hin) / Math.max(0.01, driftAsd);
  const b2Den = 1 - (1.6 * Pstory) / PeStory;
  const B2 = b2Den > 0.05 ? Math.max(1, 1 / b2Den) : 20;
  const Mr = B2 * (Mlat + craneLatKips * (H * 0.75) * 0.5) + craneEccMom;

  // Column capacity: strong axis K = 2.0 (sway frame, pinned base); weak axis & LTB braced by girt flange braces
  const girtSp = H / Math.max(3, Math.round(H / 5));
  const braceFt = state.s5ColBrace === 'every' ? girtSp : (state.s5ColBrace === 'alt' ? 2 * girtSp : H);
  const strong = calcAiscCompCap(col.Ag, col.rx, 2.0 * Hin);
  const weak = calcAiscCompCap(col.Ag, col.ry, braceFt * 12);
  const Pc = Math.min(strong.cap, weak.cap);
  const flex = calcAiscFlexCap(col, braceFt * 12, 1.0);
  const Mc = flex.Ma;
  const pr = P / Pc;
  // Combined gravity + lateral: D + 0.75L + 0.75(0.6W) vs gravity-only, conservatively full P with full Mr
  const axialRatio = pr;
  const bendRatio = Mr / Mc;
  const interRatio = pr >= 0.2 ? pr + (8 / 9) * bendRatio : pr / 2 + bendRatio;
  const Mwind = Mr;

  // 3. Longitudinal wind on endwall -> roof/sidewall X-bracing (half the wall height spans to eave)
  const Aend = span * (H / 2 + m.eaveDepth) + (span * m.roofRise) / 2;
  const pEnd = q6 * G * (0.8 + Math.abs(loads.CpLwL));
  const bracedBays = state.bays === 1 ? 1 : 2;
  const vWindSidewall = (pEnd * Aend) / 2000;                 // kips per sidewall
  const vSeisSidewall = (0.7 * seis.VlongKips) / 2;           // ASD 0.7E per sidewall
  const vSidewall = Math.max(vWindSidewall, vSeisSidewall);
  const braceAngle = Math.atan2(H, bay);
  const tRod = (vSidewall / bracedBays) / Math.cos(braceAngle);
  const rodRatio = tRod / rod.cap;
  const rodGov = vSeisSidewall > vWindSidewall ? 'Seismic 0.7E' : 'Wind 0.6W';

  // 4. Spread footing: bottom at frost depth, gross bearing, uplift ballast (0.6D >= W)
  const B = state.s5FootB;
  const T = 1.5;
  const footArea = B * B;
  const footWtKips = (footArea * T * 150) / 1000;
  const frostFt = state.s5FrostIn / 12;
  const soilDepth = Math.max(0, frostFt - T);
  const soilOverburdenKips = (footArea * soilDepth * 100) / 1000;
  const totalBallastKips = footWtKips + soilOverburdenKips;
  const stormUpliftKips = Math.max(0, env.maxUpliftReact + gov.ot - 0.6 * (wallDead + colSelfKips));
  const upliftResist = 0.6 * totalBallastKips;
  const upliftSF = stormUpliftKips > 0.01 ? upliftResist / stormUpliftKips : 99;
  const qActualPsf = ((P + footWtKips + soilOverburdenKips) * 1000) / footArea;
  const soilRatio = qActualPsf / state.s5SoilQa;

  // 5. ACI 318-19 Ch. 13 footing design (fc' = 3000 psi, fy = 60 ksi, 3" cover, #5 bars)
  const fc = 3000, fyR = 60000;
  const hIn = T * 12, dIn = hIn - 3 - 0.625;
  const cIn = 14; // base plate
  const deadFrac = Math.min(1, (loads.dTrussTotal / Math.max(1, loads.trussGovGravityPsf)));
  const Pdead = env.maxGravReact * deadFrac + wallDead + colSelfKips + leanReact * 0.4;
  const Plive = Math.max(0, P - Pdead);
  const Pu = 1.2 * Pdead + 1.6 * Plive;                       // kips
  const qu = Pu / footArea;                                   // ksf (net)
  const bo = 4 * (cIn + dIn);
  const VuPunch = qu * (footArea - Math.pow((cIn + dIn) / 12, 2)) * 1000; // lb
  const phiVcPunch = 0.75 * 4 * Math.sqrt(fc) * bo * dIn;
  const punchRatio = VuPunch / phiVcPunch;
  const cant = (B - cIn / 12) / 2;                            // ft
  const VuOne = qu * B * Math.max(0, cant - dIn / 12) * 1000;
  const phiVcOne = 0.75 * 2 * Math.sqrt(fc) * B * 12 * dIn;
  const oneWayRatio = VuOne / phiVcOne;
  const Mu = (qu * B * cant * cant) / 2;                      // kip-ft
  const bIn = B * 12;
  const Rn = (Mu * 12000) / (0.9 * bIn * dIn * dIn);
  const rho = (0.85 * fc / fyR) * (1 - Math.sqrt(Math.max(0, 1 - (2 * Rn) / (0.85 * fc))));
  const AsReq = Math.max(rho * bIn * dIn, 0.0018 * bIn * hIn);
  const nBars = Math.max(2, Math.ceil(AsReq / 0.31));
  const barSp = Math.min(18, 3 * hIn, Math.floor(((bIn - 6) / (nBars - 1)) * 2) / 2);
  const footShearRatio = Math.max(punchRatio, oneWayRatio);
  const rebarText = `#5 @ ${barSp.toFixed(1)}" O.C. E.W. (${nBars} bars)`;

  // 6. ACI 318-19 Ch. 17 anchor rods under uplift: (4) 3/4" F1554 Gr.36, hef = 12", heavy hex nut
  const nRod = 4, Ase = 0.334, futa = 58;
  const hef = Math.min(12, hIn - 3);
  const sRod = 10; // in, rod square in base plate
  const phiNsa = 0.75 * nRod * Ase * futa;                    // kips (steel, ductile)
  const Nb = (24 * Math.sqrt(fc) * Math.pow(hef, 1.5)) / 1000;
  const edge = (bIn - sRod) / 2;
  const ANcSide = sRod + Math.min(1.5 * hef, edge) * 2;
  const ANc = ANcSide * ANcSide, ANco = 9 * hef * hef;
  const psiEd = edge >= 1.5 * hef ? 1.0 : 0.7 + 0.3 * edge / (1.5 * hef);
  const phiNcbg = 0.70 * (ANc / ANco) * psiEd * Nb;           // concrete breakout, Condition B
  const phiNpn = 0.70 * nRod * 8 * 0.654 * fc / 1000;         // pull-out, heavy hex nut Abrg = 0.654 in^2
  const anchorCap = Math.min(phiNsa, phiNcbg, phiNpn);
  const Tu = stormUpliftKips / 0.6;                           // ASD 0.6W -> strength-level W
  const anchorRatio = Tu / anchorCap;

  // 7. Endwall wind columns (spaced <= 25 ft, simple span base-to-rafter, center column tallest)
  const nEndSpaces = Math.max(2, Math.ceil(span / 25));
  const endColSp = span / nEndSpaces;
  const endColH = H + m.eaveDepth + (state.trussType === 'monoslope' ? m.roofRise : m.roofRise);
  const wEnd = (q6 * ((G * 0.8 + loads.GCpi)) * endColSp) / 1000; // klf
  const Mend = (wEnd * endColH * endColH) / 8;
  const endDeflOf = (sec) => (5 * (0.7 * wEnd / 12) * Math.pow(endColH * 12, 4)) / (384 * E * sec.Ix);
  const endLimit = (endColH * 12) / 120;
  let endCol = null;
  ['W8x24', 'W10x33', 'W12x26', 'W12x35', 'W14x30'].some(k => {
    const sec = COL_CATALOG[k];
    const Ma = calcAiscFlexCap(sec, girtSp * 12, 1.0).Ma;
    const r = Math.max(Mend / Ma, endDeflOf(sec) / endLimit);
    endCol = { key: k, sec, Ma, ratio: r, defl: endDeflOf(sec) };
    return r <= 1.0;
  });

  const overallPass = interRatio <= 1.0 && driftRatio <= 1.0 && rodRatio <= 1.0 && soilRatio <= 1.0
    && upliftSF >= 1.0 && footShearRatio <= 1.0 && anchorRatio <= 1.0 && endCol.ratio <= 1.0;

  return {
    col, rod, H, bay, P, Pdead, Plive, colSelfKips, wallDead, leanReact, Mwind, Mlat, Meq, seismicGoverns,
    gov, B2, Mr, Pc, Mc, braceFt, flex, strong, weak,
    axialRatio, bendRatio, interRatio,
    driftIn, driftLimit, driftRatio, seisDrift, seisDriftLimit, maxDriftAsd,
    vSidewall, vWindSidewall, vSeisSidewall, bracedBays, braceAngle, tRod, rodRatio, rodGov,
    B, footArea, footWtKips, soilOverburdenKips, frostFt, totalBallastKips, stormUpliftKips, upliftResist, upliftSF,
    qActualPsf, soilRatio,
    Pu, punchRatio, oneWayRatio, footShearRatio, AsReq, barSp, rebarText,
    hef, phiNsa, phiNcbg, phiNpn, anchorCap, Tu, anchorRatio,
    endColSp, endColH, Mend, endCol, nEndSpaces,
    kneeShear: gov.kneeShear, baseShear: Math.max(gov.baseShear, VsAsd / 2),
    seis, lean, overallPass
  };
}

// ============================================================
// LEAN-TO WING DESIGN (ASCE 7 §7.7 drift, §7.9 sliding snow, AISC Ch. F rafter, Ch. H post)
// ============================================================
function computeLeanTo() {
  if (!state.leanLeft && !state.leanRight) return null;
  const m = getMetrics();
  const loads = computeRoofLoads();
  const Wl = state.leanWidth;
  const bay = state.baySpacing;
  const highRoof = state.clearHeight + m.eaveDepth;           // top of main truss at eave
  const attachH = state.clearHeight - 1.0;                    // lean-to rafter bears 1 ft below main bottom chord
  const lowH = Math.min(state.leanEaveH, attachH - 0.5);
  const leanPitch = ((attachH - lowH) / Wl) * 12;             // in/ft
  const hr = highRoof - attachH;                              // roof step height (ft)

  // Snow on the lower roof
  const pg = state.snowPg;
  const ps = loads.psBal;
  const gamma = loads.gammaSnow;
  const hb = gamma > 0 ? ps / gamma : 0;
  const hc = Math.max(0, hr - hb);
  let drift = { hd: 0, w: 0, pd: 0, applies: false };
  if (pg > 0 && hc / Math.max(0.01, hb) >= 0.2) {
    const hdLee = loads.calcHd(state.span);                   // upper roof upwind length
    const hdWind = 0.75 * loads.calcHd(Wl);                   // lower roof upwind length
    let hd = Math.max(hdLee, hdWind);
    let w;
    if (hd <= hc) w = 4 * hd;
    else { w = Math.min(8 * hc, (4 * hd * hd) / hc); hd = hc; }
    const pd = hd * gamma;
    drift = { hd, w: Math.min(w, Wl), wFull: w, pd, applies: true };
  }
  // §7.9 sliding snow from slippery upper roof (> 1/4:12) onto the lean-to
  const Wupper = state.trussType === 'monoslope' ? state.span : state.span / 2;
  const slideTotalPlf = (pg > 0 && state.pitch > 0.25) ? 0.4 * loads.pf * Wupper : 0;
  const slideWidth = Math.min(15, Wl);
  const slidePsf = slideTotalPlf / slideWidth;

  // Loads along lean-to (x = 0 at high wall), psf
  const D = loads.dPurlinTotal + 0.6;                         // roofing + purlins + Dc + rafter self
  const Lr = loads.LrPurlin;
  const cases = [
    { key: 'D + Lr', fn: () => D + Lr },
    { key: 'D + S + drift', fn: (x) => D + ps + (drift.applies && x <= drift.w ? drift.pd * (1 - x / drift.w) : 0) },
    { key: 'D + S + sliding', fn: (x) => D + ps + (x <= slideWidth ? slidePsf : 0) }
  ];

  // Simple-span rafter, numerical integration of shear/moment
  const nSeg = 120, dx = Wl / nSeg;
  let govCase = null;
  cases.forEach(c => {
    const w = []; for (let i = 0; i <= nSeg; i++) w.push((c.fn(i * dx) * bay) / 1000); // klf
    let Wsum = 0, Wx = 0;
    for (let i = 0; i < nSeg; i++) { const wi = (w[i] + w[i + 1]) / 2 * dx; Wsum += wi; Wx += wi * (i + 0.5) * dx; }
    const Rlow = Wx / Wl, Rhigh = Wsum - Rlow;
    let V = Rhigh, M = 0, Mmax = 0;
    for (let i = 0; i < nSeg; i++) { const wi = (w[i] + w[i + 1]) / 2 * dx; M += V * dx - wi * dx / 2; V -= wi; Mmax = Math.max(Mmax, M); }
    const wEq = (8 * Mmax) / (Wl * Wl);
    if (!govCase || Mmax > govCase.Mmax) govCase = { key: c.key, Mmax, Rhigh, Rlow, wEq, Wsum };
  });

  // Auto-size lightest rafter: Ch. F with Lb = purlin spacing, deflection L/180 (live) at equivalent load
  let rafter = null;
  Object.keys(RAFTER_CATALOG).some(k => {
    const sec = RAFTER_CATALOG[k];
    const Ma = calcAiscFlexCap(sec, state.purlinSpacing * 12, 1.0).Ma;
    const liveFrac = Math.max(0.3, 1 - (D * bay / 1000) / Math.max(0.01, govCase.wEq));
    const defl = (5 * (govCase.wEq * liveFrac / 12) * Math.pow(Wl * 12, 4)) / (384 * 29000 * sec.Ix);
    const lim = (Wl * 12) / 180;
    const ratio = Math.max(govCase.Mmax / Ma, defl / lim);
    rafter = { key: k, sec, Ma, defl, lim, ratio };
    return ratio <= 1.0;
  });

  // Outer lean-to post: W8x24, pinned-pinned (braced by lean-to roof to main frame), wind wL^2/8
  const post = COL_CATALOG['W8x24'];
  const postP = govCase.Rlow + (bay * lowH * 3.5) / 1000;
  const wPost = (loads.q6 * (loads.G * 0.8 + loads.GCpi) * bay) / 1000;
  const postM = (wPost * lowH * lowH) / 8;
  const postPc = Math.min(calcAiscCompCap(post.Ag, post.rx, lowH * 12).cap, calcAiscCompCap(post.Ag, post.ry, Math.min(lowH, 10) * 12).cap);
  const postMc = calcAiscFlexCap(post, Math.min(lowH, 10) * 12, 1.0).Ma;
  const postPr = postP / postPc;
  const postRatio = postPr >= 0.2 ? postPr + (8 / 9) * (postM / postMc) : postPr / 2 + postM / postMc;

  const pass = rafter.ratio <= 1.0 && postRatio <= 1.0;
  return {
    Wl, bay, highRoof, attachH, lowH, leanPitch, hr, hb, hc, drift, slidePsf, slideWidth, slideTotalPlf,
    D, Lr, ps, govCase, rafter, post, postP, postM, postRatio,
    highReactKips: govCase.Rhigh, pass
  };
}


// ============================================================
// PHASE D: WAREHOUSE SPECIFICS (ACI 360 SLAB, RAIN/PONDING, IBC OCCUPANCY)
// ============================================================
function computeWarehouseExtras() {
  const m = getMetrics();
  const c3 = computeStage3();
  const s4 = computeStage4();

  // 1. ACI 360 Slab-on-Grade (Westergaard interior elastic stress, fc' = 4000 psi, fr = 9*sqrt(fc') = 569 psi)
  const h = state.slabThk || 6; // in
  const E = 3600000; // psi (57000*sqrt(4000))
  const mu = 0.15;
  const k = state.subgradeK || 150; // pci
  const lRad = Math.pow((E * Math.pow(h, 3)) / (12 * (1 - mu * mu) * k), 0.25); // radius of relative stiffness (in)
  const fr = 9 * Math.sqrt(4000); // 569.2 psi modulus of rupture
  const fAllow = fr / 1.7;        // 334.8 psi (ACI 360 SF = 1.7 for industrial traffic)

  // Rack post load (6"x6" base plate -> equivalent radius a = sqrt(36/pi) = 3.385 in)
  const aRack = 3.385;
  const bRack = aRack < 1.724 * h ? Math.sqrt(1.6 * aRack * aRack + h * h) - 0.675 * h : aRack;
  const rackStress = (0.316 * (state.rackPostKips * 1000) / (h * h)) * (4 * Math.log10(lRad / bRack) + 1.069);
  const rackRatio = rackStress / fAllow;

  // Forklift single front wheel = half of front axle load (tire contact area ~ 25 in^2 -> a = 2.82 in)
  const pWheel = (state.forkliftKips * 1000) / 2;
  const aWheel = 2.82;
  const bWheel = aWheel < 1.724 * h ? Math.sqrt(1.6 * aWheel * aWheel + h * h) - 0.675 * h : aWheel;
  const forkStress = (0.316 * pWheel / (h * h)) * (4 * Math.log10(lRad / bWheel) + 1.069);
  const forkRatio = forkStress / fAllow;
  const jointSpacingFt = +(h * 2.25).toFixed(1); // ACI 360 rule: 24-30x slab thickness in inches -> 2.0-2.5*h in ft
  const slabPass = rackRatio <= 1.0 && forkRatio <= 1.0;

  // 2. ASCE 7 Ch. 8 Rain Load & AISC Appendix 2 Ponding Stability (Cp + 0.9*Cs <= 0.25)
  const ds = state.pitch >= 1 ? 0 : 2.0; // static head at scupper if flat
  const dh = Math.min(3.5, 0.45 * (state.rainRateInHr || 3.0)); // hydraulic head (in)
  const rainPsf = 5.2 * (ds + dh);
  // AISC App. 2: Cp = 32*Lp*Ls^4 / (10^7 * Ip), Cs = 32*S*Lp^4 / (10^7 * Is)
  const Ls = state.span; // primary truss span (ft)
  const Lp = state.baySpacing; // purlin span (ft)
  const S = state.purlinSpacing; // purlin spacing (ft)
  const Ip = Math.max(400, 0.85 * s4.topSec.Ag * Math.pow(m.eaveDepth * 12 / 2, 2) * 2); // equivalent truss I (in^4)
  const Is = c3.sec.Ix * 0.855; // effective Z-purlin I (in^4)
  const Cp = (32 * Lp * Math.pow(Ls, 4)) / (1e7 * Ip);
  const Cs = (32 * S * Math.pow(Lp, 4)) / (1e7 * Is);
  const pondingIdx = Cp + 0.9 * Cs;
  const pondingPass = state.pitch >= 0.5 ? true : pondingIdx <= 0.25; // sloped roofs >= 1/2:12 drain positively; App.2 checked for low-slope

  // 3. IBC 1507.4.2 Roof Panel Minimum Slope Check
  const isPbr = state.roofPanel !== 'standing';
  const panelSlopeOk = isPbr ? state.pitch >= 0.5 : state.pitch >= 0.25;
  const panelNote = isPbr
    ? (state.pitch < 3 ? 'PBR @ ' + state.pitch + ':12 requires lap sealant (IBC 1507.4.2: min 1/2:12 w/ sealant, 3:12 unsealed)' : 'PBR @ ' + state.pitch + ':12 passes unsealed')
    : 'Standing Seam @ ' + state.pitch + ':12 passes (min 1/4:12)';

  // 4. IBC Ch. 3, 5, 9, 10 Occupancy, Allowable Area (Type IIB), Sprinklers & Egress
  const isS1 = state.occType !== 'S-2';
  const baseArea = isS1 ? 17500 : 26000; // IBC Table 506.2 Type IIB unsprinklered
  const allowArea = state.sprinklered ? baseArea * 4 : baseArea; // SM 300% sprinkler increase
  const ibcAreaPass = m.area <= allowArea;
  const sprinklerReq = isS1 && m.area > 12000; // IBC 903.2.9 S-1 fire area > 12,000 sf
  const sprinklerPass = !sprinklerReq || state.sprinklered;
  const highPiled = state.clearHeight > 14; // IFC Ch. 32 (>12' storage)
  const egressMaxFt = state.sprinklered ? 250 : 200; // IBC Table 1017.2 S-1
  const diagTravelFt = Math.hypot(m.totalSpan / 2, m.length / 2);
  const egressPass = diagTravelFt <= egressMaxFt;
  const expJointNeeded = m.length > 300;

  // 5. Framed Openings (Overhead Roll-Up & Walk Doors — DASMA 108 / MBMA)
  const loads = computeRoofLoads();
  const [doorW, doorH] = (state.overheadDoorSize || '12x12').split('x').map(Number);
  const doorCount = state.overheadDoorCount || 0;
  const walkCount = state.walkDoorCount || 2;
  const dasmaPsf = +(loads.windGirtPsf * 1.05).toFixed(1); // required DASMA 108 ASD wind rating (±psf)
  const jambSec = (doorW >= 14 || state.windSpeedMph >= 130) ? 'HSS 6×4×1/4 Jamb' : 'C8×14ga Back-to-Back Jamb';
  const headerSec = doorW >= 14 ? 'W10×12 Header' : 'C10×14ga Box Header';
  const doorOpenWarn = doorCount > 0 && state.enclosure === 'enclosed' && state.windSpeedMph >= 130;

  // 6. IECC C402 / ASHRAE 90.1 Metal Building Energy Envelope (Climate Zones 2–7)
  const IECC_TABLE = {
    2: { roof: 'R-19 + R-11 Ls', wall: 'R-13', uRoof: 0.035, uWall: 0.079 },
    3: { roof: 'R-19 + R-11 Ls', wall: 'R-13 + R-6.5 ci', uRoof: 0.035, uWall: 0.079 },
    4: { roof: 'R-19 + R-11 Ls', wall: 'R-13 + R-13 ci', uRoof: 0.035, uWall: 0.052 },
    5: { roof: 'R-19 + R-11 Ls', wall: 'R-13 + R-13 ci', uRoof: 0.035, uWall: 0.052 },
    6: { roof: 'R-25 + R-11 Ls', wall: 'R-13 + R-13 ci', uRoof: 0.031, uWall: 0.052 },
    7: { roof: 'R-30 + R-11 Ls', wall: 'R-13 + R-19.5 ci', uRoof: 0.029, uWall: 0.052 }
  };
  const cz = state.climateZone || 5;
  const iecc = { cz, ...(IECC_TABLE[cz] || IECC_TABLE[5]) };

  // 7. Overhead Bridge Crane Runway (AISC Design Guide 7, CMAA Class C)
  const craneTons = state.craneTons || 0;
  let crane = null;
  if (craneTons > 0) {
    const wheelKips = craneTons === 10 ? 15.2 : 8.4; // single max wheel load w/ 25% impact
    const wheelSp = 8.0; // ft truck wheelbase
    const Lrwy = state.baySpacing;
    const Mmax = (wheelKips / (2 * Lrwy)) * Math.pow(Lrwy - wheelSp / 2, 2); // kip-ft (2 moving wheels)
    const girder = craneTons === 10
      ? { name: 'W24×62 + C15×33.9', Sx: 145, Ix: 1620, Ma: 362 }
      : { name: 'W18×40 + C12×20.7', Sx: 74,  Ix: 650,  Ma: 185 };
    const deflIn = (wheelKips * Math.pow(Lrwy * 12, 3)) / (36 * 29000 * girder.Ix);
    const limIn = (Lrwy * 12) / 600; // AISC DG7 L/600 runway deflection limit
    const ratio = Math.max(Mmax / girder.Ma, deflIn / limIn);
    crane = { tons: craneTons, wheelKips, Mmax, girder, deflIn, limIn, ratio, pass: ratio <= 1.0 };
  }

  return {
    h, k, lRad, fr, fAllow, rackStress, rackRatio, forkStress, forkRatio, jointSpacingFt, slabPass,
    rainPsf, Cp, Cs, pondingIdx, pondingPass,
    isPbr, panelSlopeOk, panelNote,
    isS1, baseArea, allowArea, ibcAreaPass, sprinklerReq, sprinklerPass, highPiled,
    egressMaxFt, diagTravelFt, egressPass, expJointNeeded,
    doors: { doorW, doorH, doorCount, walkCount, dasmaPsf, jambSec, headerSec, doorOpenWarn },
    iecc, crane
  };
}

// ============================================================
// ONE-CLICK AUTO-SIZE OPTIMIZER (Lightest Passing Members)
// ============================================================
function autoSizeWarehouse() {
  const changes = [];
  const orig = { ...state };

  // 1. Z-Purlin depth (Stage 3: bending, uplift, deflection)
  for (const d of [8, 9.5, 10, 12]) {
    state.purlinDepth = d;
    const c3 = computeStage3();
    if (c3.stressPass && c3.upliftPass && c3.deflPass) break;
  }
  if (state.purlinDepth !== orig.purlinDepth) changes.push(`Purlin → Z${state.purlinDepth}"`);

  // 2. Truss chords, webs & fly bracing (Stage 4 all-cases envelope)
  const topOrder = ['4x4x3/16', '4x4x1/4', '5x5x3/16'];
  const botOrder = ['3x3x3/16', '4x4x3/16', '4x4x1/4'];
  const webOrder = ['3x3x1/8', '2.5x2.5x3/16'];
  let s4Found = false;
  outer: for (const br of [false, true]) {
    for (const w of webOrder) {
      for (const b of botOrder) {
        for (const t of topOrder) {
          state.s4Braced = br; state.s4Top = t; state.s4Bot = b; state.s4Web = w;
          _envCacheKey = null;
          if (computeStage4Envelope().pass) { s4Found = true; break outer; }
        }
      }
    }
  }
  if (!s4Found) { state.s4Braced = true; state.s4Top = '5x5x3/16'; state.s4Bot = '4x4x1/4'; state.s4Web = '2.5x2.5x3/16'; }
  if (state.s4Top !== orig.s4Top) changes.push(`Top → ${state.s4Top}`);
  if (state.s4Bot !== orig.s4Bot) changes.push(`Bot → ${state.s4Bot}`);
  if (state.s4Web !== orig.s4Web) changes.push(`Web → ${state.s4Web}`);
  if (state.s4Braced !== orig.s4Braced) changes.push(state.s4Braced ? 'Fly Braces ON' : 'Fly Braces OFF');

  // 3. Columns, Bracing Rods, Spread Footing (Stage 5)
  state.s5ColBrace = 'every';
  for (const col of ['W8x24', 'W12x26', 'W10x33', 'W14x30', 'W12x35']) {
    state.s5Col = col;
    const s5 = computeStage5();
    if (s5.interRatio <= 1.0 && s5.driftRatio <= 1.0) break;
  }
  for (const rod of ['5/8', '3/4', '7/8', '1']) {
    state.s5Rod = rod;
    if (computeStage5().rodRatio <= 1.0) break;
  }
  for (let B = 3.5; B <= 8.0; B += 0.5) {
    state.s5FootB = B;
    const s5 = computeStage5();
    if (s5.soilRatio <= 1.0 && s5.upliftSF >= 1.0 && s5.footShearRatio <= 1.0 && s5.anchorRatio <= 1.0) break;
  }
  if (state.s5Col !== orig.s5Col) changes.push(`Col → ${state.s5Col}`);
  if (state.s5Rod !== orig.s5Rod) changes.push(`Rod → ${state.s5Rod}"`);
  if (state.s5FootB !== orig.s5FootB) changes.push(`Footing → ${state.s5FootB.toFixed(1)}'`);

  // 4. Connections (Stage 6)
  for (const w of [0.1875, 0.25, 0.3125]) {
    state.s6WeldSize = w;
    if (computeStage6().weldRatio <= 1.0) break;
  }
  for (const b of ['5/8', '3/4', '7/8']) {
    state.s6BoltDia = b;
    if (computeStage6().boltRatio <= 1.0) break;
  }
  for (const c of [0.5, 0.75, 1.0]) {
    state.s6CapThk = c;
    if (computeStage6().capRatio <= 1.0) break;
  }

  // 5. ACI 360 Industrial Slab thickness
  for (const t of [5, 6, 7, 8]) {
    state.slabThk = t;
    if (computeWarehouseExtras().slabPass) break;
  }
  if (state.slabThk !== orig.slabThk) changes.push(`Slab → ${state.slabThk}"`);

  _envCacheKey = null;
  const s9 = computeStage9();
  return { changes, allPass: s9.allEngPass };
}


// ============================================================
// STAGE 6: CONNECTIONS & JOINT DETAILING (AISC 360-16 CH. J & K)
// ============================================================
const BOLT_SPECS = {
  '5/8': { name: '5/8" A325-N', dia: 0.625, Ab: 0.307, shearCap: 7.4,  tensCap: 10.4, bearingCap: 18.0, holeDia: '11/16"', slotW: '11/16"', slotL: '1-1/4"' },
  '3/4': { name: '3/4" A325-N', dia: 0.750, Ab: 0.442, shearCap: 10.5, tensCap: 14.9, bearingCap: 21.6, holeDia: '13/16"', slotW: '13/16"', slotL: '1-1/2"' },
  '7/8': { name: '7/8" A325-N', dia: 0.875, Ab: 0.601, shearCap: 14.4, tensCap: 20.3, bearingCap: 25.2, holeDia: '15/16"', slotW: '15/16"', slotL: '1-3/4"' }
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

  // 3. Truss-to-Column Seating Bolts (AISC J3.7 Combined Uplift Tension + Lateral Knee Shear)
  // Gravity bears directly on cap plate; bolts resist 0.6D+0.6W uplift tension + portal knee shear!
  const env = computeStage4Envelope();
  const reactionR = Math.max(env.maxGravReact, Math.abs(s4.reactionKips)); // bearing reaction for cap plate
  const boltCount = 4;
  const boltGroupShearCap = boltCount * bolt.shearCap;
  const boltGroupTensCap = boltCount * bolt.tensCap;
  const boltTensDemand = env.maxUpliftReact; // kips uplift across 4 bolts
  const boltShearDemand = s5.kneeShear || 0; // kips lateral knee shear across 4 bolts
  const rv = boltShearDemand / boltGroupShearCap;
  const rt = boltTensDemand / boltGroupTensCap;
  // AISC Eq. J3-3b linear interaction (ASD): f_t / F'_nt <= 1.0, approximated cleanly by max(rv, rt, (rv + rt) / 1.3)
  const boltRatio = Math.max(rv, rt, (rv + rt) / 1.3);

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
    bolt, boltCount, reactionR, boltGroupShearCap, boltGroupTensCap, boltTensDemand, boltShearDemand, boltRatio,
    capThk, capArm, M_cap, capRatio,
    overallPass
  };
}

