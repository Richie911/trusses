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
  loadCase: 'gravity',// 'gravity' | 'uplift'
  // Stage 3: Secondary Framing (Purlins & Girts)
  s3Mode: 'purlin',      // 'purlin' | 'girt'
  s3Cont: 'continuous',  // 'continuous' | 'simple'
  // Stage 4: Primary Truss (AISC 360-16)
  s4Top: '4x4x1/4',
  s4Bot: '4x4x3/16',
  s4Web: '2.5x2.5x3/16',
  s4Braced: false,
  hoveredTrussMember: null,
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

function computeStage3(depthOverride) {
  const depthKey = String(depthOverride !== undefined ? depthOverride : state.purlinDepth);
  const sec = Z_CATALOG[depthKey] || Z_CATALOG['9.5'];
  const L = state.baySpacing; // ft (20, 25, 30)
  const s = state.purlinSpacing; // ft (4, 5, 6)
  const isGirt = state.s3Mode === 'girt';
  const isCont = state.s3Cont === 'continuous';

  // Design pressure (psf): Roof Gravity = 5.5 D + 20 Lr = 25.5 psf; Wall Girt Wind = 22.0 psf
  const psf = isGirt ? 22.0 : 25.5;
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
    sec, L, s, isGirt, isCont, psf, wPlf,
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
  const roofRise = (halfSpan * state.pitch) / 12;
  const eaveDepth = Math.max(2.0, +(state.span / 24).toFixed(1));
  const peakDepth = +(eaveDepth + roofRise).toFixed(2);
  const panels = Math.max(6, Math.round(state.span / state.purlinSpacing / 2) * 2);
  const purlinLines = panels + 1;
  const area = state.span * length;
  return { length, frameCount, interiorCount, halfSpan, roofRise, eaveDepth, peakDepth, panels, purlinLines, area };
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
  '2.5x2.5x3/16': { name: 'HSS 2.5×2.5×3/16', Ag: 1.55, cap: 32.0 },
  '3x3x1/8':      { name: 'HSS 3×3×1/8',      Ag: 1.34, cap: 26.5 }
};

function computeStage4() {
  const m = getMetrics();
  const topSec = HSS_TOP[state.s4Top] || HSS_TOP['4x4x1/4'];
  const botSec = HSS_BOT[state.s4Bot] || HSS_BOT['4x4x3/16'];
  const webSec = HSS_WEB[state.s4Web] || HSS_WEB['2.5x2.5x3/16'];

  const isGravity = state.loadCase === 'gravity';
  const L = state.span;
  const trib = state.baySpacing; // Interior frame tributary width
  const pitchRad = Math.atan(state.pitch / 12);

  // Gravity: 9.0 Dead + 12.0 Reduced Live = 21.0 psf -> 525 plf (0.525 klf) @ 25' bay
  // Uplift: net -8.4 psf -> -210 plf (-0.210 klf) @ 25' bay (-12.6 kips total on 60' truss)
  const psf = isGravity ? 21.0 : -8.4;
  const wKlf = (psf * trib) / 1000;
  const totalLoadKips = wKlf * L;
  const reactionKips = totalLoadKips / 2;
  const panelLoadKips = wKlf * (L / m.panels);

  // Method of Sections max moment & chord forces
  const mMax = (Math.abs(wKlf) * L * L) / 8; // kip-ft
  const botForceMag = mMax / m.peakDepth;
  const topForceMag = botForceMag / Math.cos(pitchRad);

  // Signed forces (- = Compression, + = Tension)
  const topForce = isGravity ? -topForceMag : +topForceMag;
  const botForce = isGravity ? +botForceMag : -botForceMag;

  // End diagonal shear force
  const panelLen = L / m.panels;
  const diagAngle = Math.atan2(m.eaveDepth + (m.roofRise / (m.panels / 2)), panelLen);
  const endDiagMag = Math.abs(reactionKips) / Math.sin(diagAngle);
  const endDiagForce = isGravity ? +endDiagMag : -endDiagMag;

  // Top chord slenderness & capacity (braced by purlins every panelLen)
  const topUnbracedIn = panelLen * 12;
  const topKLr = topUnbracedIn / topSec.r;
  const topCap = isGravity ? topSec.cap : (0.60 * 50 * topSec.Ag);
  const topUtil = topForceMag / topCap;

  // Bottom chord capacity (Tension under Gravity; Buckling under Wind Uplift!)
  const botUnbracedFt = state.s4Braced ? 15.0 : L;
  const botKLr = (botUnbracedFt * 12) / botSec.r;
  // AISC E3 Euler critical buckling stress (ASD Omega = 1.67)
  const Fe = (Math.PI * Math.PI * 29000) / (botKLr * botKLr);
  const Fcr = botKLr <= 4.71 * Math.sqrt(29000 / 50)
    ? Math.pow(0.658, 50 / Fe) * 50
    : 0.877 * Fe;
  const botCompCap = (Fcr / 1.67) * botSec.Ag;
  const botCap = isGravity ? botSec.tensCap : botCompCap;
  const botUtil = botForceMag / Math.max(0.1, botCap);
  const upliftBucklingFail = !isGravity && (botKLr > 200 || botUtil > 1.0);

  // Web diagonal utilization
  const webUtil = endDiagMag / webSec.cap;

  const overallPass = topUtil <= 1.0 && botUtil <= 1.0 && webUtil <= 1.0 && !upliftBucklingFail;

  return {
    topSec, botSec, webSec, isGravity, L, trib, psf, wKlf,
    totalLoadKips, reactionKips, panelLoadKips, mMax,
    topForce, botForce, topForceMag, botForceMag,
    endDiagForce, endDiagMag,
    topKLr, topCap, topUtil,
    botUnbracedFt, botKLr, botCompCap, botCap, botUtil, upliftBucklingFail,
    webUtil, overallPass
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

  // 1. Concrete Slab & Footing Piers
  if (state.layers.slab) {
    const slabGeo = new THREE.BoxGeometry(m.length + 4, 0.6, state.span + 4);
    const slab = new THREE.Mesh(slabGeo, matSlab);
    slab.position.set(0, -0.3, 0);
    slab.receiveShadow = true;
    buildingGroup.add(slab);
  }

  // 2. Primary Frames (Columns + Pitched Pratt Trusses)
  const frameXPositions = [];
  for (let f = 0; f < m.frameCount; f++) {
    const x = -halfL + f * state.baySpacing;
    frameXPositions.push(x);

    if (!state.layers.trusses) continue;

    const isEnd = (f === 0 || f === m.frameCount - 1);
    const isSel = (f + 1 === state.selectedFrame);
    const mat = isSel ? matSelected : (isEnd ? matEndwall : matInterior);

    // Footing piers
    if (state.layers.slab) {
      [-halfS, halfS].forEach(z => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.2), matPier);
        pier.position.set(x, 0.2, z);
        pier.receiveShadow = true;
        buildingGroup.add(pier);
      });
    }

    // Left & Right Steel Columns
    addBeam3D(buildingGroup, new THREE.Vector3(x, 0, -halfS), new THREE.Vector3(x, H + m.eaveDepth, -halfS), 0.9, mat);
    addBeam3D(buildingGroup, new THREE.Vector3(x, 0, halfS), new THREE.Vector3(x, H + m.eaveDepth, halfS), 0.9, mat);

    // Bottom Chord (Flat at clearHeight)
    addBeam3D(buildingGroup, new THREE.Vector3(x, H, -halfS), new THREE.Vector3(x, H, halfS), 0.55, mat);

    // Top Chord (Sloped to Ridge)
    const pLeftEave = new THREE.Vector3(x, H + m.eaveDepth, -halfS);
    const pRidge = new THREE.Vector3(x, H + m.peakDepth, 0);
    const pRightEave = new THREE.Vector3(x, H + m.eaveDepth, halfS);
    addBeam3D(buildingGroup, pLeftEave, pRidge, 0.55, mat);
    addBeam3D(buildingGroup, pRidge, pRightEave, 0.55, mat);

    // Truss Webs (Verticals + Diagonals)
    const dz = state.span / m.panels;
    for (let i = 0; i <= m.panels; i++) {
      const z = -halfS + i * dz;
      const distFromCenter = Math.abs(z);
      const topY = H + m.peakDepth - (distFromCenter / halfS) * m.roofRise;

      // Vertical web
      if (i > 0 && i < m.panels) {
        addBeam3D(buildingGroup, new THREE.Vector3(x, H, z), new THREE.Vector3(x, topY, z), 0.28, mat);
      }

      // Diagonal web
      if (i < m.panels) {
        const nextZ = z + dz;
        const nextTopY = H + m.peakDepth - (Math.abs(nextZ) / halfS) * m.roofRise;
        if (i < m.panels / 2) {
          addBeam3D(buildingGroup, new THREE.Vector3(x, H, z), new THREE.Vector3(x, nextTopY, nextZ), 0.28, mat);
        } else {
          addBeam3D(buildingGroup, new THREE.Vector3(x, topY, z), new THREE.Vector3(x, H, nextZ), 0.28, mat);
        }
      }
    }
  }

  // 3. Z-Purlins running longitudinally across frames at every truss node
  if (state.layers.purlins) {
    const dz = state.span / m.panels;
    const pHeight = state.purlinDepth / 12; // inches to ft
    for (let i = 0; i <= m.panels; i++) {
      const z = -halfS + i * dz;
      const topY = H + m.peakDepth - (Math.abs(z) / halfS) * m.roofRise;
      const purlinGeo = new THREE.BoxGeometry(m.length + 1.5, pHeight, 0.35);
      const purlin = new THREE.Mesh(purlinGeo, matPurlin);
      purlin.position.set(0, topY + pHeight / 2 + 0.25, z);
      purlin.castShadow = true;
      buildingGroup.add(purlin);
    }
  }

  // 4. Lateral X-Bracing (in first and last bays on side walls + roof)
  if (state.layers.bracing && m.bays >= 1) {
    const bracedBays = m.bays === 1 ? [0] : [0, m.bays - 1];
    bracedBays.forEach(b => {
      const x1 = frameXPositions[b];
      const x2 = frameXPositions[b + 1];
      [-halfS, halfS].forEach(z => {
        addBeam3D(buildingGroup, new THREE.Vector3(x1, 0.5, z), new THREE.Vector3(x2, H, z), 0.18, matBracing);
        addBeam3D(buildingGroup, new THREE.Vector3(x2, 0.5, z), new THREE.Vector3(x1, H, z), 0.18, matBracing);
      });
      // Roof plane X-bracing
      const yEave = H + m.eaveDepth + 0.1;
      const yRidge = H + m.peakDepth + 0.1;
      addBeam3D(buildingGroup, new THREE.Vector3(x1, yEave, -halfS), new THREE.Vector3(x2, yRidge, 0), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x2, yEave, -halfS), new THREE.Vector3(x1, yRidge, 0), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x1, yRidge, 0), new THREE.Vector3(x2, yEave, halfS), 0.16, matBracing);
      addBeam3D(buildingGroup, new THREE.Vector3(x2, yRidge, 0), new THREE.Vector3(x1, yEave, halfS), 0.16, matBracing);
    });
  }

  // 5. Roof Sheeting (Translucent Glass-Like Panels)
  if (state.layers.roof) {
    const slopeLen = Math.hypot(halfS, m.roofRise) + 1.0;
    const slopeAngle = Math.atan2(m.roofRise, halfS);
    const pHeight = state.purlinDepth / 12;

    const leftSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
    leftSheet.position.set(0, H + m.eaveDepth + m.roofRise / 2 + pHeight + 0.35, -halfS / 2);
    leftSheet.rotation.x = -Math.PI / 2 - slopeAngle;
    buildingGroup.add(leftSheet);

    const rightSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
    rightSheet.position.set(0, H + m.eaveDepth + m.roofRise / 2 + pHeight + 0.35, halfS / 2);
    rightSheet.rotation.x = -Math.PI / 2 + slopeAngle;
    buildingGroup.add(rightSheet);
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
  const totalH = state.clearHeight + m.peakDepth;
  const scale = Math.min((w - padX * 2) / state.span, (h - 165) / totalH);

  const drawW = state.span * scale;
  const ox = (w - drawW) / 2;
  const floorY = h - 72;
  const botChordY = floorY - state.clearHeight * scale;
  const eaveTopY = botChordY - m.eaveDepth * scale;
  const peakTopY = botChordY - m.peakDepth * scale;
  const dx = drawW / m.panels;
  const halfP = m.panels / 2;

  // Helper to get top chord Y at panel index i
  const getTopY = i => peakTopY + (Math.abs(i - halfP) / halfP) * (eaveTopY - peakTopY);
  const getDepthFt = i => m.peakDepth - (Math.abs(i - halfP) / halfP) * m.roofRise;

  // Concrete Floor Slab
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(ox - 40, floorY, drawW + 80, 12);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(ox - 40, floorY); ctx.lineTo(ox + drawW + 40, floorY); ctx.stroke();

  // Steel Columns
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(ox, floorY); ctx.lineTo(ox, eaveTopY);
  ctx.moveTo(ox + drawW, floorY); ctx.lineTo(ox + drawW, eaveTopY);
  ctx.stroke();

  // Column Support Reactions (Emerald Upward under Gravity, Amber Downward under Uplift)
  const rColor = s4.isGravity ? '#10b981' : '#f59e0b';
  [ox, ox + drawW].forEach(rx => {
    ctx.strokeStyle = rColor; ctx.fillStyle = rColor; ctx.lineWidth = 2.5;
    const ay1 = floorY - 4, ay2 = floorY - 38;
    ctx.beginPath(); ctx.moveTo(rx, ay1); ctx.lineTo(rx, ay2); ctx.stroke();
    ctx.beginPath();
    if (s4.isGravity) { ctx.moveTo(rx, ay2); ctx.lineTo(rx - 5, ay2 + 9); ctx.lineTo(rx + 5, ay2 + 9); }
    else { ctx.moveTo(rx, ay1); ctx.lineTo(rx - 5, ay1 - 9); ctx.lineTo(rx + 5, ay1 - 9); }
    ctx.closePath(); ctx.fill();
    ctx.font = '700 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`R = ${Math.abs(s4.reactionKips).toFixed(2)}k`, rx, floorY + 26);
  });

  // Build FEA Member List with Per-Panel Axial Forces
  const signG = s4.isGravity ? 1 : -1;
  const L = state.span;
  const pitchCos = Math.cos(Math.atan(state.pitch / 12));

  for (let i = 0; i < m.panels; i++) {
    const x1 = ox + i * dx, x2 = ox + (i + 1) * dx;
    const yT1 = getTopY(i), yT2 = getTopY(i + 1);
    const xMidFt = ((i + 0.5) / m.panels) * L;
    const dMidFt = (getDepthFt(i) + getDepthFt(i + 1)) / 2;
    const M_x = (Math.abs(s4.wKlf) * xMidFt * (L - xMidFt)) / 2; // parabolic moment at panel i
    const chordMag = M_x / dMidFt;

    // Top Chord Segment
    const tcForce = -signG * (chordMag / pitchCos);
    trussMembers.push({
      id: `tc-${i}`, kind: 'Top Chord', name: `Top Chord Panel ${i + 1}`,
      x1, y1: yT1, x2, y2: yT2,
      force: tcForce, cap: s4.topCap, klr: s4.topKLr,
      util: Math.abs(tcForce) / s4.topCap
    });

    // Bottom Chord Segment
    const bcForce = +signG * chordMag;
    trussMembers.push({
      id: `bc-${i}`, kind: 'Bottom Chord', name: `Bottom Chord Panel ${i + 1}`,
      x1, y1: botChordY, x2, y2: botChordY,
      force: bcForce, cap: s4.botCap, klr: s4.botKLr,
      util: Math.abs(bcForce) / Math.max(0.1, s4.botCap)
    });

    // Diagonal Web
    const shearX = Math.abs(s4.wKlf) * Math.abs(L / 2 - xMidFt);
    const diagAng = Math.atan2(dMidFt, L / m.panels);
    const diagMag = shearX / Math.sin(diagAng);
    const isLeft = i < halfP;
    const dForce = +signG * diagMag;
    trussMembers.push({
      id: `dg-${i}`, kind: 'Web Diagonal', name: `Web Diagonal ${i + 1}`,
      x1: isLeft ? x1 : x1, y1: isLeft ? botChordY : yT1,
      x2: isLeft ? x2 : x2, y2: isLeft ? yT2 : botChordY,
      force: dForce, cap: s4.webSec.cap, klr: 52.0,
      util: diagMag / s4.webSec.cap
    });

    // Interior Vertical Web
    if (i > 0) {
      const xNodeFt = (i / m.panels) * L;
      const vShear = Math.abs(s4.wKlf) * Math.abs(L / 2 - xNodeFt) * 0.72;
      const vForce = -signG * vShear;
      trussMembers.push({
        id: `vt-${i}`, kind: 'Web Vertical', name: `Web Vertical ${i}`,
        x1, y1: botChordY, x2: x1, y2: yT1,
        force: vForce, cap: s4.webSec.cap, klr: 44.0,
        util: vShear / s4.webSec.cap
      });
    }
  }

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
    const nBraces = Math.max(1, Math.floor(L / 15) - 1);
    for (let b = 1; b <= nBraces; b++) {
      const bx = ox + (b / (nBraces + 1)) * drawW;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(bx, botChordY - 7); ctx.lineTo(bx + 6, botChordY);
      ctx.lineTo(bx, botChordY + 7); ctx.lineTo(bx - 6, botChordY);
      ctx.closePath(); ctx.fill();
    }
  }

  // Purlin Bearing Nodes + Node Point Load Arrows (P = 2.63k)
  for (let i = 0; i <= m.panels; i++) {
    const px = ox + i * dx;
    const py = getTopY(i);

    // Point load arrow at each purlin node
    const pColor = s4.isGravity ? '#f59e0b' : '#38bdf8';
    ctx.strokeStyle = pColor; ctx.fillStyle = pColor; ctx.lineWidth = 1.4;
    const yA = py - 28, yB = py - 7;
    ctx.beginPath(); ctx.moveTo(px, yA); ctx.lineTo(px, yB); ctx.stroke();
    ctx.beginPath();
    if (s4.isGravity) { ctx.moveTo(px, yB); ctx.lineTo(px - 3.5, yB - 5.5); ctx.lineTo(px + 3.5, yB - 5.5); }
    else { ctx.moveTo(px, yA); ctx.lineTo(px - 3.5, yA + 5.5); ctx.lineTo(px + 3.5, yA + 5.5); }
    ctx.closePath(); ctx.fill();

    // Node dot
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#090d16'; ctx.lineWidth = 1.2; ctx.stroke();
  }

  // Force Labels directly on peak Top Chord, Bottom Chord & End Diagonal
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const tcSign = s4.topForce >= 0 ? '+' : '';
  const bcSign = s4.botForce >= 0 ? '+' : '';
  ctx.fillStyle = s4.topForce < 0 ? '#fca5a5' : '#93c5fd';
  ctx.fillText(`TOP CHORD: ${tcSign}${s4.topForce.toFixed(1)} kips (${s4.topForce < 0 ? 'COMP' : 'TENS'})`, ox + drawW / 2, peakTopY - 38);

  ctx.fillStyle = s4.botForce < 0 ? '#fca5a5' : '#93c5fd';
  const bcStatus = s4.upliftBucklingFail ? ' — BUCKLING FAILURE!' : '';
  ctx.fillText(`BOTTOM CHORD: ${bcSign}${s4.botForce.toFixed(1)} kips (${s4.botForce < 0 ? 'COMP' : 'TENS'})${bcStatus}`, ox + drawW / 2, botChordY + 22);

  // Node load legend at left eave
  ctx.fillStyle = '#fbbf24'; ctx.font = '600 10px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
  ctx.fillText(`P = ${Math.abs(s4.panelLoadKips).toFixed(2)}k / node`, ox + 6, eaveTopY - 36);

  // Dimensions
  drawDimLine(ctx, ox, floorY + 42, ox + drawW, floorY + 42, `Clear Span = ${state.span} ft (${m.panels} panels @ ${(L / m.panels).toFixed(1)}')`, '#cbd5e1');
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
// UI SYNC & INTERACTIONS
// ============================================================
function updateUI() {
  const m = getMetrics();
  if (state.selectedFrame > m.frameCount) state.selectedFrame = Math.min(2, m.frameCount);

  // Header & Sliders
  document.getElementById('header-project-dim').innerHTML = `${state.span}' &times; ${m.length}' Warehouse`;
  document.getElementById('val-span').textContent = `${state.span} ft`;
  document.getElementById('val-bays').textContent = `${state.bays} bays`;
  document.getElementById('val-bay-spacing').textContent = `${state.baySpacing} ft`;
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
  document.getElementById('s4-web-sub').textContent = `${s4.endDiagMag.toFixed(1)}k / ${s4.webSec.cap.toFixed(1)}k (V = ${Math.abs(s4.reactionKips).toFixed(2)}k)`;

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
  document.getElementById('s3-stress-sub').textContent = `f_b = ${c3.fb.toFixed(1)} ksi ${c3.stressPass ? '≤' : '>'} 30.0 ksi (M+ = ${c3.mPos.toFixed(2)} kip-ft)`;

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
    ? "Bay Economy: Optimal (25' Sweet Spot)"
    : state.baySpacing === 20
      ? "Bay Economy: Conservative (More Frames)"
      : "Bay Economy: Long-Span Purlins (Heavier Z)";
  document.getElementById('status-economy').textContent = econText;
  document.getElementById('status-purlins').textContent = `Purlin Lines: ${m.purlinLines} • Nodes/Truss: ${m.purlinLines}`;

  // Contextual Concept Card
  const conceptEl = document.getElementById('concept-content');
  if (state.activeTab === '3d') {
    conceptEl.innerHTML = `<h4>Load Path Overview</h4><p>Roof sheeting transfers gravity &amp; wind loads into <strong>Z-purlins</strong>, which bear directly on <strong>truss nodes</strong>, down the <strong>columns</strong>, and into the concrete piers. <strong>X-bracing</strong> resists lateral wind sway.</p>`;
  } else if (state.activeTab === 'plan') {
    conceptEl.innerHTML = `<h4>Tributary Width</h4><p>Each bay splits its roof weight equally between its left and right frames. That is why Interior Frames support <strong>${state.baySpacing}'</strong> of roof while Endwall Frames support <strong>${state.baySpacing / 2}'</strong>.</p>`;
  } else if (state.activeTab === 'truss') {
    conceptEl.innerHTML = `<h4>Golden Rule &amp; Uplift</h4><p>Place purlins directly over truss nodes to avoid local chord bending. Toggle <strong>Wind Uplift</strong> on the left to see how suction reverses forces—putting the bottom chord into compression!</p>`;
  } else {
    conceptEl.innerHTML = `<h4>Why Z-Shaped Purlins?</h4><p>Unlike C-channels, Z-purlins nest inside each other over interior frames. Bolting the 2–3 ft lap creates a <strong>continuous multi-span beam</strong>, cutting bending moment and deflection dramatically.</p>`;
  }

  // Redraw active viewport
  if (state.activeTab === '3d') rebuild3DModel();
  else if (state.activeTab === 'plan') drawPlan();
  else if (state.activeTab === 'truss') drawTruss();
  else if (state.activeTab === 'purlin') drawPurlin();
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
  document.getElementById('inspector-stage4-card').classList.toggle('hidden', tab !== 'truss');
  document.getElementById('inspector-stage3-card').classList.toggle('hidden', tab !== 'purlin');
  document.getElementById('inspector-frame-card').classList.toggle('hidden', tab === 'purlin' || tab === 'truss');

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

  bindSegmented('bay-spacing-group', val => { state.baySpacing = +val; });
  bindSegmented('pitch-group', val => { state.pitch = +val; });
  bindSegmented('purlin-depth-group', val => { state.purlinDepth = +val; });
  bindSegmented('load-case-group', val => {
    state.loadCase = val;
    document.getElementById('load-case-note').innerHTML = val === 'gravity'
      ? 'Downward dead &amp; snow loads put the top chord in <strong>compression</strong> and bottom chord in <strong>tension</strong>.'
      : 'Severe wind suction pulls the roof UP, causing <strong>force reversal</strong>: the bottom chord goes into compression and can buckle without bracing!';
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
    document.getElementById('param-span').value = 60;
    document.getElementById('param-bays').value = 4;
    document.getElementById('param-height').value = 20;
    document.querySelectorAll('#bay-spacing-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '25'));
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
