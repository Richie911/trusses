/**
 * StructLab — Warehouse Structural & Aerodynamics Studio
 * Interactive parametric 3D & 2D CAD visualizer + ASCE 7 Storm Simulation Engine.
 */

const state = {
  activeTab: '3d',
  span: 60,            // ft (building width)
  bays: 4,             // count
  baySpacing: 25,      // ft (20, 25, 30)
  clearHeight: 20,     // ft
  pitch: 1,            // rise per 12 run (1:12, 2:12, 3:12)
  purlinDepth: 9.5,    // inches (8, 9.5, 10, 12)
  purlinSpacing: 5,    // ft on-center across span
  selectedFrame: 2,    // 1-indexed frame
  loadCase: 'gravity', // 'gravity' | 'uplift'
  nestProgress: 0,     // 0 to 100
  // Stage 2: Storm & Aerodynamics state
  windSpeed: 112,      // mph (0..150)
  exposure: 'C',       // 'B' | 'C' | 'D'
  windTunnel: true,
  exaggeratedSway: true,
  purlinBowing: true,
  antiSagStraps: false,
  layers: {
    trusses: true,
    purlins: true,
    bracing: true,
    roof: true,
    trib: false,
    slab: true
  }
};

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

// ASCE 7-16/22 Aerodynamics & Load Calculation Engine
function getAeroMetrics() {
  const m = getMetrics();
  const V = state.windSpeed;
  const Kz = state.exposure === 'B' ? 0.70 : (state.exposure === 'D' ? 1.08 : 0.90);
  const Kd = 0.85;
  const Kzt = 1.0;

  // Velocity pressure qz (psf)
  const qz = 0.00256 * Kz * Kzt * Kd * V * V;

  // C&C Low-Slope Roof Suction Zones (psf, negative = upward suction)
  const pZone1 = -0.9 * qz; // Field
  const pZone2 = -1.7 * qz; // Edge / Eave
  const pZone3 = -2.8 * qz; // Corner Vortex

  // Purlin loads (D_purlin = 5.5 psf, Lr = 20 psf)
  const Dp = 5.5;
  const Lr = 20.0;
  // Blend seamlessly across Storm Slider (0 mph = full gravity; >=40 mph = wind combination 0.6D + 0.6W)
  const gravityPsf = Dp + Lr; // +25.5 psf downward
  const upliftPsf = 0.6 * Dp + 0.6 * pZone1; // net psf (positive down, negative up)
  const upliftEdgePsf = 0.6 * Dp + 0.6 * pZone2;

  // For smooth Storm Slider transition:
  // At 0 mph -> full gravity (+25.5 psf). As storm rises -> transitions into 0.6D + 0.6W
  const stormBlend = Math.min(1, V / 35);
  const activePsf = (1 - stormBlend) * gravityPsf + stormBlend * upliftPsf;
  const netPurlinPlf = activePsf * state.purlinSpacing; // + downward, - upward

  // MWFRS Lateral Wind Shear (windward Cp=+0.8, leeward Cp=-0.5, gust G=0.85)
  const lateralPsf = 0.85 * (0.8 + 0.5) * qz;
  const wallH = state.clearHeight + m.eaveDepth;
  const wallArea = m.length * wallH;
  const baseShearKips = (lateralPsf * wallArea) / 1000;
  const overturningKipFt = baseShearKips * (wallH * 0.55);

  // Uplift per windward interior column pier (kips)
  const colOverturningKips = overturningKipFt / (m.frameCount * state.span);
  const roofNetUpKips = Math.max(0, -upliftPsf) * (state.baySpacing * (state.span / 2)) / 1000;
  const anchorUpliftKips = Math.max(0, colOverturningKips + roofNetUpKips);

  // Fastener Checks
  const screwDemandLbs = Math.max(0.1, -netPurlinPlf); // 1 ft screw spacing
  const screwSF = netPurlinPlf < 0 ? 350 / screwDemandLbs : 99;
  const clipDemandLbs = Math.max(0.1, -netPurlinPlf * state.baySpacing);
  const boltSF = netPurlinPlf < 0 ? 16000 / clipDemandLbs : 99;

  // Bottom Flange Buckling State
  const isUpliftReversal = netPurlinPlf < -2.0;
  const bucklingCritical = isUpliftReversal && !state.antiSagStraps;

  return {
    V, qz, pZone1, pZone2, pZone3,
    activePsf, netPurlinPlf, upliftPsf, upliftEdgePsf,
    baseShearKips, overturningKipFt, anchorUpliftKips,
    screwDemandLbs, screwSF, clipDemandLbs, boltSF,
    isUpliftReversal, bucklingCritical
  };
}

// ============================================================
// THREE.JS 3D STUDIO ENGINE + WIND TUNNEL PARTICLES
// ============================================================
let scene, camera, renderer, controls;
let staticGroup, dynamicSwayGroup, windParticlePoints, upliftArrowGroup;
let tensionBraces = [];
let slackBraces = [];
let threeInitialized = false;
let clockTime = 0;

// Wind Tunnel Particle Pool (450 particles)
const PARTICLE_COUNT = 460;
let pPositions, pVelocities, pPhases;

function initThree() {
  const container = document.getElementById('three-container');
  if (!container) return;

  if (typeof THREE === 'undefined') {
    container.innerHTML = `
      <div style="display:grid;place-items:center;height:100%;color:#94a3b8;text-align:center;padding:24px;">
        <div>
          <p style="font-size:14px;color:#f1f5f9;margin-bottom:6px;">3D Engine Offline</p>
          <p style="font-size:12px;">Connect to the internet to load Three.js, or switch to the 2D CAD &amp; Storm Lab tabs which work 100% offline.</p>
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
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85));

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.95);
  dirLight.position.set(70, 110, 65);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  const d = 120;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.28);
  fillLight.position.set(-80, 40, -60);
  scene.add(fillLight);

  const grid = new THREE.GridHelper(260, 52, 0x1e293b, 0x131c2e);
  grid.position.y = -0.05;
  scene.add(grid);

  staticGroup = new THREE.Group();
  dynamicSwayGroup = new THREE.Group();
  upliftArrowGroup = new THREE.Group();
  scene.add(staticGroup);
  scene.add(dynamicSwayGroup);
  scene.add(upliftArrowGroup);

  initWindParticles();
  threeInitialized = true;
  rebuild3DModel();
  animateLoop();
}

function initWindParticles() {
  pPositions = new Float32Array(PARTICLE_COUNT * 3);
  pVelocities = new Float32Array(PARTICLE_COUNT);
  pPhases = new Float32Array(PARTICLE_COUNT);
  const colors = new Float32Array(PARTICLE_COUNT * 3);

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    resetParticle(i, true);
    const c = new THREE.Color(i % 4 === 0 ? 0xf59e0b : 0x38bdf8);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 1.65,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  windParticlePoints = new THREE.Points(geom, mat);
  scene.add(windParticlePoints);
}

function resetParticle(i, randomZ = false) {
  const m = getMetrics();
  const halfL = m.length / 2 + 12;
  pPositions[i * 3] = (Math.random() * 2 - 1) * halfL; // X along building length
  pPositions[i * 3 + 1] = 2 + Math.random() * (state.clearHeight + m.peakDepth + 12); // Y height
  pPositions[i * 3 + 2] = randomZ
    ? -95 + Math.random() * 190
    : -85 - Math.random() * 25; // Start upwind (-Z)
  pVelocities[i] = 0.75 + Math.random() * 0.55;
  pPhases[i] = Math.random() * Math.PI * 2;
}

function updateWindParticles(dt) {
  if (!windParticlePoints) return;
  const active = state.windTunnel && state.windSpeed > 5 && state.activeTab === '3d';
  windParticlePoints.visible = active;
  if (!active) return;

  const m = getMetrics();
  const halfL = m.length / 2;
  const halfS = m.halfSpan;
  const H = state.clearHeight;
  const roofEaveY = H + m.eaveDepth;
  const roofPeakY = H + m.peakDepth;
  const speedScale = (state.windSpeed / 112) * 1.45;

  const posArr = windParticlePoints.geometry.attributes.position.array;
  const colArr = windParticlePoints.geometry.attributes.color.array;

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    let x = posArr[i * 3];
    let y = posArr[i * 3 + 1];
    let z = posArr[i * 3 + 2];

    const dz = pVelocities[i] * speedScale * dt * 60;
    const inX = Math.abs(x) <= halfL + 4;
    const nearCorner = Math.abs(Math.abs(x) - halfL) < 10 && z > -halfS - 6 && z < halfS + 6;

    // Aerodynamic interaction with warehouse box (wind blows from -Z toward +Z)
    if (inX && z > -halfS - 18 && z < -halfS + 2 && y < roofEaveY + 2) {
      // Windward wall stagnation & sharp upward deflection over eave
      z += dz * 0.45;
      y += dz * 0.95;
      // Amber tint for positive windward wall pressure
      colArr[i * 3] = 0.96; colArr[i * 3 + 1] = 0.62; colArr[i * 3 + 2] = 0.04;
    } else if (inX && z >= -halfS && z <= halfS) {
      // Over the roof: accelerate & form separation suction vortex!
      const roofY = roofPeakY - (Math.abs(z) / halfS) * m.roofRise;
      z += dz * 1.45;
      if (y < roofY + 9) {
        // Separation bubble lifts particles upward with wave eddy
        y = Math.max(y + dz * 0.18, roofY + 1.8 + Math.sin(clockTime * 6 + pPhases[i]) * 1.6);
      }
      if (nearCorner) {
        // Spiraling Zone 3 Corner Vortex!
        x += Math.cos(clockTime * 9 + pPhases[i]) * 0.55 * speedScale;
        y += Math.sin(clockTime * 9 + pPhases[i]) * 0.55 * speedScale + 0.12;
        colArr[i * 3] = 0.94; colArr[i * 3 + 1] = 0.27; colArr[i * 3 + 2] = 0.27; // crimson corner vortex
      } else {
        colArr[i * 3] = 0.22; colArr[i * 3 + 1] = 0.74; colArr[i * 3 + 2] = 0.97; // cyan suction
      }
    } else if (inX && z > halfS && z < halfS + 24 && y < roofEaveY + 4) {
      // Leeward wake turbulence behind back wall
      z += dz * 0.55;
      y += Math.sin(clockTime * 5 + pPhases[i]) * 0.35;
      colArr[i * 3] = 0.58; colArr[i * 3 + 1] = 0.64; colArr[i * 3 + 2] = 0.72;
    } else {
      // Free stream
      z += dz;
      colArr[i * 3] = 0.22; colArr[i * 3 + 1] = 0.74; colArr[i * 3 + 2] = 0.97;
    }

    if (z > halfS + 45 || y > roofPeakY + 35) {
      resetParticle(i, false);
    } else {
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
    }
  }

  windParticlePoints.geometry.attributes.position.needsUpdate = true;
  windParticlePoints.geometry.attributes.color.needsUpdate = true;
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
  if (len < 0.01) return null;
  const geom = new THREE.BoxGeometry(radius, len, radius);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function rebuild3DModel() {
  if (!threeInitialized || !staticGroup || !dynamicSwayGroup) return;
  disposeGroup(staticGroup);
  disposeGroup(dynamicSwayGroup);
  disposeGroup(upliftArrowGroup);
  tensionBraces = [];
  slackBraces = [];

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
  const matBraceTension = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.3, metalness: 0.5, emissive: 0x059669, emissiveIntensity: 0.35 });
  const matBraceSlack = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.4 });
  const matRoof = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.18,
    roughness: 0.25,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false
  });

  // 1. Concrete Slab (Static)
  if (state.layers.slab) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(m.length + 4, 0.6, state.span + 4), matSlab);
    slab.position.set(0, -0.3, 0);
    slab.receiveShadow = true;
    staticGroup.add(slab);
  }

  // 2. Primary Frames (inside dynamicSwayGroup so wind sway animates smoothly)
  const frameXPositions = [];
  for (let f = 0; f < m.frameCount; f++) {
    const x = -halfL + f * state.baySpacing;
    frameXPositions.push(x);

    if (state.layers.slab) {
      [-halfS, halfS].forEach(z => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.2), matPier);
        pier.position.set(x, 0.2, z);
        pier.receiveShadow = true;
        staticGroup.add(pier);
      });
    }

    if (!state.layers.trusses) continue;

    const isEnd = (f === 0 || f === m.frameCount - 1);
    const isSel = (f + 1 === state.selectedFrame);
    const mat = isSel ? matSelected : (isEnd ? matEndwall : matInterior);

    addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, 0, -halfS), new THREE.Vector3(x, H + m.eaveDepth, -halfS), 0.9, mat);
    addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, 0, halfS), new THREE.Vector3(x, H + m.eaveDepth, halfS), 0.9, mat);
    addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, H, -halfS), new THREE.Vector3(x, H, halfS), 0.55, mat);

    const pLeftEave = new THREE.Vector3(x, H + m.eaveDepth, -halfS);
    const pRidge = new THREE.Vector3(x, H + m.peakDepth, 0);
    const pRightEave = new THREE.Vector3(x, H + m.eaveDepth, halfS);
    addBeam3D(dynamicSwayGroup, pLeftEave, pRidge, 0.55, mat);
    addBeam3D(dynamicSwayGroup, pRidge, pRightEave, 0.55, mat);

    const dz = state.span / m.panels;
    for (let i = 0; i <= m.panels; i++) {
      const z = -halfS + i * dz;
      const topY = H + m.peakDepth - (Math.abs(z) / halfS) * m.roofRise;
      if (i > 0 && i < m.panels) {
        addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, H, z), new THREE.Vector3(x, topY, z), 0.28, mat);
      }
      if (i < m.panels) {
        const nextZ = z + dz;
        const nextTopY = H + m.peakDepth - (Math.abs(nextZ) / halfS) * m.roofRise;
        if (i < m.panels / 2) {
          addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, H, z), new THREE.Vector3(x, nextTopY, nextZ), 0.28, mat);
        } else {
          addBeam3D(dynamicSwayGroup, new THREE.Vector3(x, topY, z), new THREE.Vector3(x, H, nextZ), 0.28, mat);
        }
      }
    }
  }

  // 3. Z-Purlins
  if (state.layers.purlins) {
    const dz = state.span / m.panels;
    const pHeight = state.purlinDepth / 12;
    for (let i = 0; i <= m.panels; i++) {
      const z = -halfS + i * dz;
      const topY = H + m.peakDepth - (Math.abs(z) / halfS) * m.roofRise;
      const purlin = new THREE.Mesh(new THREE.BoxGeometry(m.length + 1.5, pHeight, 0.35), matPurlin);
      purlin.position.set(0, topY + pHeight / 2 + 0.25, z);
      purlin.castShadow = true;
      dynamicSwayGroup.add(purlin);
    }
  }

  // 4. Lateral X-Bracing (Tension rod vs Slack rod tracked for live storm highlighting!)
  if (state.layers.bracing && m.bays >= 1) {
    const bracedBays = m.bays === 1 ? [0] : [0, m.bays - 1];
    bracedBays.forEach(b => {
      const x1 = frameXPositions[b];
      const x2 = frameXPositions[b + 1];
      [-halfS, halfS].forEach(z => {
        const bTens = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x1, 0.5, z), new THREE.Vector3(x2, H, z), 0.22, matBraceTension.clone());
        const bSlack = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x2, 0.5, z), new THREE.Vector3(x1, H, z), 0.16, matBraceSlack.clone());
        if (bTens) tensionBraces.push(bTens);
        if (bSlack) slackBraces.push(bSlack);
      });
      // Roof X-bracing
      const yEave = H + m.eaveDepth + 0.1;
      const yRidge = H + m.peakDepth + 0.1;
      const r1 = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x1, yEave, -halfS), new THREE.Vector3(x2, yRidge, 0), 0.18, matBraceTension.clone());
      const r2 = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x2, yEave, -halfS), new THREE.Vector3(x1, yRidge, 0), 0.14, matBraceSlack.clone());
      const r3 = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x1, yRidge, 0), new THREE.Vector3(x2, yEave, halfS), 0.18, matBraceTension.clone());
      const r4 = addBeam3D(dynamicSwayGroup, new THREE.Vector3(x2, yRidge, 0), new THREE.Vector3(x1, yEave, halfS), 0.14, matBraceSlack.clone());
      [r1, r3].forEach(r => r && tensionBraces.push(r));
      [r2, r4].forEach(r => r && slackBraces.push(r));
    });
  }

  // 5. Roof Sheeting
  if (state.layers.roof) {
    const slopeLen = Math.hypot(halfS, m.roofRise) + 1.0;
    const slopeAngle = Math.atan2(m.roofRise, halfS);
    const pHeight = state.purlinDepth / 12;

    const leftSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
    leftSheet.position.set(0, H + m.eaveDepth + m.roofRise / 2 + pHeight + 0.35, -halfS / 2);
    leftSheet.rotation.x = -Math.PI / 2 - slopeAngle;
    dynamicSwayGroup.add(leftSheet);

    const rightSheet = new THREE.Mesh(new THREE.PlaneGeometry(m.length + 2, slopeLen), matRoof);
    rightSheet.position.set(0, H + m.eaveDepth + m.roofRise / 2 + pHeight + 0.35, halfS / 2);
    rightSheet.rotation.x = -Math.PI / 2 + slopeAngle;
    dynamicSwayGroup.add(rightSheet);
  }

  // 6. 3D Roof Uplift Suction Arrows (shown during storm)
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 });
  const cornerArrowMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 });
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      const ax = ix * (halfL * 0.72);
      const az = iz * (halfS * 0.72);
      const isCorner = (ix !== 0 && iz !== 0);
      const roofY = H + m.peakDepth - (Math.abs(az) / halfS) * m.roofRise + 2.5;
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 5.0, 8), isCorner ? cornerArrowMat : arrowMat);
      shaft.position.y = 2.5;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.0, 10), isCorner ? cornerArrowMat : arrowMat);
      cone.position.y = 5.5;
      g.add(shaft, cone);
      g.position.set(ax, roofY, az);
      upliftArrowGroup.add(g);
    }
  }

  // 7. Tributary Zone Highlight on Floor
  if (state.layers.trib) {
    const fIdx = Math.min(state.selectedFrame, m.frameCount) - 1;
    const x = frameXPositions[fIdx];
    const leftW = fIdx === 0 ? 0 : state.baySpacing / 2;
    const rightW = fIdx === m.frameCount - 1 ? 0 : state.baySpacing / 2;
    const tribW = leftW + rightW;
    const centerX = x - leftW + tribW / 2;
    const isEnd = (fIdx === 0 || fIdx === m.frameCount - 1);

    const tribPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(tribW, state.span),
      new THREE.MeshBasicMaterial({ color: isEnd ? 0xf59e0b : 0x38bdf8, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
    );
    tribPlane.rotation.x = -Math.PI / 2;
    tribPlane.position.set(centerX, 0.08, 0);
    staticGroup.add(tribPlane);
  }
}

function update3DPhysics(dt) {
  if (!threeInitialized) return;
  const aero = getAeroMetrics();

  // 1. Exaggerated Lateral Frame Sway (shear tilt along +Z as wind hits -Z wall)
  if (state.exaggeratedSway && state.windSpeed > 5) {
    const intensity = Math.pow(state.windSpeed / 112, 2);
    const gust = 1 + 0.16 * Math.sin(clockTime * 3.8) + 0.08 * Math.sin(clockTime * 7.3);
    const swayAngle = Math.min(0.065, 0.028 * intensity * gust);
    dynamicSwayGroup.rotation.x = swayAngle; // tilts top toward +Z
  } else {
    dynamicSwayGroup.rotation.x *= 0.85;
  }

  // 2. X-Bracing Dynamic Tension Glow
  const windNorm = Math.min(1, state.windSpeed / 112);
  tensionBraces.forEach(mesh => {
    mesh.material.emissiveIntensity = 0.15 + windNorm * 0.95 * (0.85 + 0.15 * Math.sin(clockTime * 6));
  });
  slackBraces.forEach(mesh => {
    mesh.material.opacity = 1 - windNorm * 0.45;
    mesh.material.transparent = true;
  });

  // 3. Roof Uplift Suction Arrows pulse upward
  const showArrows = state.windTunnel && aero.isUpliftReversal;
  upliftArrowGroup.visible = showArrows;
  if (showArrows) {
    upliftArrowGroup.position.y = Math.sin(clockTime * 4.5) * 1.1;
  }

  updateWindParticles(dt);
}

let lastFrameTime = performance.now();
function animateLoop() {
  requestAnimationFrame(animateLoop);
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  clockTime += dt;

  if (threeInitialized && state.activeTab === '3d') {
    update3DPhysics(dt);
    controls.update();
    renderer.render(scene, camera);
  }

  if (state.activeTab === 'storm') {
    drawStormLab();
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
  const rect = canvas.getBoundingClientRect();
  const w = Math.floor(rect.width || parent.clientWidth);
  const h = Math.floor(rect.height || parent.clientHeight);
  if (w < 10 || h < 10) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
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

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const tick = 5;
  [[x1, y1], [x2, y2]].forEach(([px, py]) => {
    ctx.beginPath();
    ctx.moveTo(px - Math.sin(angle) * tick, py + Math.cos(angle) * tick);
    ctx.lineTo(px + Math.sin(angle) * tick, py - Math.cos(angle) * tick);
    ctx.stroke();
  });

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
  const scale = Math.min((w - padX * 2) / m.length, (h - padY * 2) / state.span);
  const drawW = m.length * scale;
  const drawH = state.span * scale;
  const ox = (w - drawW) / 2;
  const oy = (h - drawH) / 2;
  planBounds = { ox, oy, drawW, drawH, scale };

  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.fillRect(ox, oy, drawW, drawH);

  const dz = drawH / m.panels;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 1; i < m.panels; i++) {
    ctx.beginPath(); ctx.moveTo(ox, oy + i * dz); ctx.lineTo(ox + drawW, oy + i * dz); ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(ox, oy + drawH / 2); ctx.lineTo(ox + drawW, oy + drawH / 2); ctx.stroke();
  ctx.setLineDash([]);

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

  const tribFt = isEnd ? state.baySpacing / 2 : state.baySpacing;
  drawDimLine(ctx, fx - leftW, oy + drawH * 0.25, fx + rightW, oy + drawH * 0.25, `Tributary = ${tribFt.toFixed(1)}'`, isEnd ? '#f59e0b' : '#38bdf8');

  ctx.strokeStyle = '#475569'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, drawW, drawH);

  for (let i = 0; i < m.frameCount; i++) {
    const x = ox + i * state.baySpacing * scale;
    const sel = (i === fIdx);
    const end = (i === 0 || i === m.frameCount - 1);

    ctx.strokeStyle = sel ? (end ? '#f59e0b' : '#38bdf8') : '#64748b';
    ctx.lineWidth = sel ? 3.5 : 1.8;
    ctx.beginPath(); ctx.moveTo(x, oy); ctx.lineTo(x, oy + drawH); ctx.stroke();

    ctx.fillStyle = sel ? '#ffffff' : '#94a3b8';
    ctx.fillRect(x - 4, oy - 4, 8, 8);
    ctx.fillRect(x - 4, oy + drawH - 4, 8, 8);

    const by = oy + drawH + 34;
    ctx.beginPath(); ctx.arc(x, by, 13, 0, Math.PI * 2);
    ctx.fillStyle = sel ? (end ? '#f59e0b' : '#38bdf8') : '#161f33'; ctx.fill();
    ctx.strokeStyle = sel ? '#ffffff' : '#475569'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = sel ? '#090d16' : '#cbd5e1';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`${i + 1}`, x, by);

    if (i < m.frameCount - 1) {
      const nextX = ox + (i + 1) * state.baySpacing * scale;
      ctx.fillStyle = '#64748b'; ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText(`Bay ${i + 1} (${state.baySpacing}')`, (x + nextX) / 2, oy + drawH - 14);
    }
  }

  drawDimLine(ctx, ox, oy - 32, ox + drawW, oy - 32, `Total Length = ${m.length} ft (${state.bays} bays @ ${state.baySpacing}')`, '#cbd5e1');
}

// ============================================================
// TAB 3: TRUSS ELEVATION & FORCE REVERSAL (2D CAD)
// ============================================================
function drawTruss() {
  const prep = prepCanvas('truss-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const m = getMetrics();
  const aero = getAeroMetrics();

  const padX = 85;
  const totalH = state.clearHeight + m.peakDepth;
  const scale = Math.min((w - padX * 2) / state.span, (h - 150) / totalH);

  const drawW = state.span * scale;
  const ox = (w - drawW) / 2;
  const floorY = h - 65;
  const botChordY = floorY - state.clearHeight * scale;
  const eaveTopY = botChordY - m.eaveDepth * scale;
  const peakTopY = botChordY - m.peakDepth * scale;

  // Sync automatically with loadCase OR storm reversal
  const isGravity = state.loadCase === 'gravity' && !aero.isUpliftReversal;
  const topColor = isGravity ? '#ef4444' : '#3b82f6';
  const botColor = isGravity ? '#3b82f6' : '#ef4444';

  ctx.fillStyle = '#1e293b'; ctx.fillRect(ox - 40, floorY, drawW + 80, 12);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(ox - 40, floorY); ctx.lineTo(ox + drawW + 40, floorY); ctx.stroke();

  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(ox, floorY); ctx.lineTo(ox, eaveTopY);
  ctx.moveTo(ox + drawW, floorY); ctx.lineTo(ox + drawW, eaveTopY);
  ctx.stroke();

  // Load Arrows
  const arrowCount = 9;
  ctx.strokeStyle = isGravity ? 'rgba(239, 68, 68, 0.7)' : 'rgba(56, 189, 248, 0.85)';
  ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.5;
  for (let i = 1; i < arrowCount; i++) {
    const frac = i / arrowCount;
    const ax = ox + frac * drawW;
    const roofY = peakTopY + Math.abs(frac - 0.5) * 2 * (eaveTopY - peakTopY);
    const yTop = roofY - 36, yBot = roofY - 12;
    ctx.beginPath(); ctx.moveTo(ax, yTop); ctx.lineTo(ax, yBot); ctx.stroke();
    ctx.beginPath();
    if (isGravity) { ctx.moveTo(ax, yBot); ctx.lineTo(ax - 4, yBot - 6); ctx.lineTo(ax + 4, yBot - 6); }
    else { ctx.moveTo(ax, yTop); ctx.lineTo(ax - 4, yTop + 6); ctx.lineTo(ax + 4, yTop + 6); }
    ctx.closePath(); ctx.fill();
  }

  const dx = drawW / m.panels;
  for (let i = 0; i <= m.panels; i++) {
    const x = ox + i * dx;
    const topY = peakTopY + (Math.abs(i - m.panels / 2) / (m.panels / 2)) * (eaveTopY - peakTopY);
    if (i > 0 && i < m.panels) {
      ctx.strokeStyle = isGravity ? 'rgba(239, 68, 68, 0.55)' : 'rgba(59, 130, 246, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, botChordY); ctx.lineTo(x, topY); ctx.stroke();
    }
    if (i < m.panels) {
      const nextTopY = peakTopY + (Math.abs(i + 1 - m.panels / 2) / (m.panels / 2)) * (eaveTopY - peakTopY);
      ctx.strokeStyle = isGravity ? 'rgba(59, 130, 246, 0.65)' : 'rgba(239, 68, 68, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (i < m.panels / 2) { ctx.moveTo(x, botChordY); ctx.lineTo(x + dx, nextTopY); }
      else { ctx.moveTo(x, topY); ctx.lineTo(x + dx, botChordY); }
      ctx.stroke();
    }
  }

  ctx.strokeStyle = botColor; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(ox, botChordY); ctx.lineTo(ox + drawW, botChordY); ctx.stroke();
  ctx.strokeStyle = topColor; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(ox, eaveTopY); ctx.lineTo(ox + drawW / 2, peakTopY); ctx.lineTo(ox + drawW, eaveTopY); ctx.stroke();

  for (let i = 0; i <= m.panels; i++) {
    const x = ox + i * dx;
    const topY = peakTopY + (Math.abs(i - m.panels / 2) / (m.panels / 2)) * (eaveTopY - peakTopY);
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(x, topY, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#090d16'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  drawDimLine(ctx, ox, floorY + 26, ox + drawW, floorY + 26, `Clear Span = ${state.span} ft (${m.panels} panels)`, '#cbd5e1');
  drawDimLine(ctx, ox + 36, botChordY, ox + 36, floorY, `Clear = ${state.clearHeight}'`, '#38bdf8');
  ctx.fillStyle = '#f1f5f9'; ctx.font = '600 11px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText(`Ridge Depth: ${m.peakDepth} ft  |  Pitch: ${state.pitch}:12  |  Wind: ${state.windSpeed} mph`, ox + drawW / 2, peakTopY - 48);
  ctx.font = '700 11px "Inter", sans-serif'; ctx.fillStyle = botColor;
  ctx.fillText(isGravity ? 'BOTTOM CHORD: TENSION (STRETCHING)' : 'BOTTOM CHORD: COMPRESSION — FORCE REVERSAL UNDER WIND SUCTION!', ox + drawW / 2, botChordY + 20);
}

// ============================================================
// TAB 4: Z-PURLIN CROSS-SECTION & NESTING (2D CAD)
// ============================================================
function drawPurlin() {
  const prep = prepCanvas('purlin-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;

  const dInches = state.purlinDepth;
  const scale = 16;
  const webH = dInches * scale;
  const flangeW = 3.0 * scale;
  const lipL = 0.85 * scale;
  const cx = w / 2, cy = h / 2 + 12;

  ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
  ctx.fillRect(cx - 170, cy + webH / 2 + 6, 340, 18);
  ctx.strokeRect(cx - 170, cy + webH / 2 + 6, 340, 18);
  ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText('PRIMARY TRUSS TOP CHORD SUPPORT', cx, cy + webH / 2 + 19);

  function strokeZ(offsetX, offsetY, color, label) {
    const x = cx + offsetX, y = cy + offsetY;
    const topY = y - webH / 2, botY = y + webH / 2;
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - flangeW - 6, topY + lipL); ctx.lineTo(x - flangeW, topY); ctx.lineTo(x, topY);
    ctx.lineTo(x, botY); ctx.lineTo(x + flangeW, botY); ctx.lineTo(x + flangeW + 6, botY - lipL);
    ctx.stroke();
    if (label) {
      ctx.fillStyle = color; ctx.font = '600 11px "Inter", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(label, x, topY - 18);
    }
    ctx.restore();
  }

  const t = state.nestProgress / 100;
  const sepX = (1 - t) * 115;
  strokeZ(-sepX / 2, 0, '#38bdf8', t < 0.7 ? 'Bay 1 Z-Purlin' : '');
  strokeZ(sepX / 2 + 7, -t * 5, '#f59e0b', t < 0.7 ? 'Bay 2 Z-Purlin' : '');

  if (t > 0.8) {
    ctx.fillStyle = '#10b981'; ctx.font = '700 12px "Inter", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('NESTED CONTINUOUS LAP (BOLTED THROUGH WEB)', cx, cy - webH / 2 - 28);
    [-webH * 0.25, webH * 0.25].forEach(by => {
      ctx.strokeStyle = '#10b981'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx - 16, cy + by); ctx.lineTo(cx + 22, cy + by); ctx.stroke();
    });
  }

  const dimX = cx - sepX / 2 - flangeW - 44;
  drawDimLine(ctx, dimX, cy - webH / 2, dimX, cy + webH / 2, `d = ${dInches}"`, '#38bdf8');

  ctx.fillStyle = '#94a3b8'; ctx.font = '500 11px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  ctx.fillText(
    t > 0.8 ? 'Continuous Beam Action: Peak Moment reduced from wL²/8 → ~wL²/12 (~33-40% lighter!)'
            : 'Simple Span Mode: Slide "Nesting" to see how two 25\' Z-purlins lock into a continuous beam',
    cx, h - 26
  );
}

// ============================================================
// TAB 5: STORM & WIND AERODYNAMICS LAB (3 LIVE ANIMATED CANVASES)
// ============================================================
function drawStormLab() {
  drawStormPurlinBowing();
  drawStormWindZones();
  drawStormAnchorTension();
}

// Panel A: Purlin Upward Bowing + Bottom-Flange Twisting + Anti-Sag Straps
function drawStormPurlinBowing() {
  const prep = prepCanvas('storm-purlin-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const aero = getAeroMetrics();

  // Left 62% = Longitudinal 25-ft Purlin Elevation Bowing; Right 38% = Mid-span Z-Flange Buckling Inset
  const splitX = w * 0.62;
  const cy = h * 0.54;

  // Divider
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.beginPath(); ctx.moveTo(splitX, 12); ctx.lineTo(splitX, h - 12); ctx.stroke();

  // Longitudinal span
  const x1 = 36, x2 = splitX - 28;
  const spanPx = x2 - x1;
  const gust = 1 + 0.08 * Math.sin(clockTime * 5.2);
  // Deflection sign: positive netPurlinPlf = downward (+Y), negative = upward (-Y)
  const rawDefl = state.purlinBowing ? (aero.netPurlinPlf / 110) * 32 * gust : 0;
  const defl = Math.max(-36, Math.min(36, rawDefl));

  // Support triangles (Frames 2 & 3)
  [x1, x2].forEach((sx, idx) => {
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.moveTo(sx, cy + 4); ctx.lineTo(sx - 9, cy + 20); ctx.lineTo(sx + 9, cy + 20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#94a3b8'; ctx.font = '500 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`Frame ${idx + 2}`, sx, cy + 34);
  });

  // Neutral dashed reference line
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)'; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(x1, cy); ctx.lineTo(x2, cy); ctx.stroke(); ctx.setLineDash([]);

  // Bowed purlin curve (quadratic bezier)
  const isUp = aero.netPurlinPlf < -2;
  const purlinColor = isUp ? (state.antiSagStraps ? '#10b981' : '#f59e0b') : '#38bdf8';
  ctx.strokeStyle = purlinColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x1, cy);
  ctx.quadraticCurveTo((x1 + x2) / 2, cy + defl * 1.8, x2, cy);
  ctx.stroke();

  // Distributed Load Arrows along purlin
  const nArrows = 7;
  ctx.strokeStyle = isUp ? '#38bdf8' : '#ef4444';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 1.5;
  if (Math.abs(aero.netPurlinPlf) > 3) {
    for (let i = 1; i < nArrows; i++) {
      const frac = i / nArrows;
      const ax = x1 + frac * spanPx;
      const curveY = cy + 4 * frac * (1 - frac) * defl * 0.9;
      const len = Math.min(30, 10 + Math.abs(aero.netPurlinPlf) * 0.18);
      if (isUp) {
        // Pulling UP
        ctx.beginPath(); ctx.moveTo(ax, curveY - 6); ctx.lineTo(ax, curveY - 6 - len); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax, curveY - 6 - len); ctx.lineTo(ax - 3.5, curveY - len); ctx.lineTo(ax + 3.5, curveY - len); ctx.closePath(); ctx.fill();
      } else {
        // Pushing DOWN
        ctx.beginPath(); ctx.moveTo(ax, curveY - 6 - len); ctx.lineTo(ax, curveY - 6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax, curveY - 6); ctx.lineTo(ax - 3.5, curveY - 12); ctx.lineTo(ax + 3.5, curveY - 12); ctx.closePath(); ctx.fill();
      }
    }
  }

  // Mid-span Anti-Sag Strap indicator on elevation
  if (state.antiSagStraps) {
    const mx = (x1 + x2) / 2;
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mx, cy + defl * 0.9 - 14); ctx.lineTo(mx, cy + defl * 0.9 + 14); ctx.stroke();
    ctx.fillStyle = '#10b981'; ctx.font = '600 9.5px "Inter", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Anti-Sag Brace', mx, cy + defl * 0.9 + 26);
  }

  // Caption
  ctx.fillStyle = '#cbd5e1'; ctx.font = '600 10.5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
  const modeStr = aero.netPurlinPlf > 3 ? `GRAVITY SAG (+${aero.netPurlinPlf.toFixed(1)} plf)`
                : aero.netPurlinPlf < -3 ? `UPLIFT BOWING (${aero.netPurlinPlf.toFixed(1)} plf)`
                : 'NEUTRAL WEIGHTLESS BALANCE (~0 plf)';
  ctx.fillText(modeStr, (x1 + x2) / 2, h - 14);

  // RIGHT INSET: Z-Purlin Mid-Span Flange Buckling Cross-Section
  const ix = splitX + (w - splitX) / 2;
  const iy = h * 0.50;
  const zH = Math.min(72, h * 0.36);
  const fW = 22;

  // Roof deck screwed to top flange
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(ix - 42, iy - zH / 2 - 4); ctx.lineTo(ix + 42, iy - zH / 2 - 4); ctx.stroke();

  // Compute bottom flange lateral buckling twist!
  const buckleAmt = (isUp && !state.antiSagStraps && state.purlinBowing)
    ? Math.min(22, Math.abs(aero.netPurlinPlf) * 0.24) * (0.85 + 0.15 * Math.sin(clockTime * 7))
    : 0;

  ctx.strokeStyle = buckleAmt > 2 ? '#ef4444' : (state.antiSagStraps && isUp ? '#10b981' : '#38bdf8');
  ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  // Top flange (braced by roof)
  ctx.moveTo(ix - fW, iy - zH / 2);
  ctx.lineTo(ix, iy - zH / 2);
  // Web curves sideways if bottom flange buckles!
  ctx.quadraticCurveTo(ix + buckleAmt * 0.5, iy, ix + buckleAmt, iy + zH / 2);
  // Bottom flange shifted by buckleAmt
  ctx.lineTo(ix + buckleAmt + fW, iy + zH / 2);
  ctx.stroke();

  // Anti-Sag Diagonal Strap locking bottom flange to roof deck!
  if (state.antiSagStraps) {
    ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2; ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.moveTo(ix + fW * 0.6, iy + zH / 2); ctx.lineTo(ix + 32, iy - zH / 2 - 4); ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = buckleAmt > 2 ? '#f87171' : '#34d399';
  ctx.font = '700 10px "Inter", sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(buckleAmt > 2 ? 'FLANGE BUCKLING!' : (isUp ? 'STRAP LOCKED' : 'TOP BRACED'), ix, h - 14);
}

// Panel B: ASCE 7 Roof Wind Zones Heatmap (Zones 1, 2, 3)
function drawStormWindZones() {
  const prep = prepCanvas('storm-zone-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const m = getMetrics();
  const aero = getAeroMetrics();

  const pad = 28;
  const scale = Math.min((w - pad * 2) / m.length, (h - pad * 2 - 18) / state.span);
  const rw = m.length * scale;
  const rh = state.span * scale;
  const ox = (w - rw) / 2;
  const oy = (h - rh) / 2 - 6;

  // ASCE 7 edge strip width a = max(3 ft, min(0.1*span, 0.4*H))
  const aFt = Math.max(3, Math.min(0.1 * state.span, 0.4 * state.clearHeight));
  const aPx = Math.max(14, aFt * scale);

  const vFactor = Math.min(1, state.windSpeed / 120);

  // Zone 1 (Interior Field)
  ctx.fillStyle = `rgba(56, 189, 248, ${0.12 + vFactor * 0.28})`;
  ctx.fillRect(ox, oy, rw, rh);

  // Zone 2 (Perimeter Edges)
  ctx.fillStyle = `rgba(245, 158, 11, ${0.16 + vFactor * 0.36})`;
  ctx.fillRect(ox, oy, rw, aPx);
  ctx.fillRect(ox, oy + rh - aPx, rw, aPx);
  ctx.fillRect(ox, oy + aPx, aPx, rh - aPx * 2);
  ctx.fillRect(ox + rw - aPx, oy + aPx, aPx, rh - aPx * 2);

  // Zone 3 (4 High-Suction Vortex Corners)
  const pulse = 0.85 + 0.15 * Math.sin(clockTime * 6);
  ctx.fillStyle = `rgba(239, 68, 68, ${(0.22 + vFactor * 0.58) * pulse})`;
  [[ox, oy], [ox + rw - aPx, oy], [ox, oy + rh - aPx], [ox + rw - aPx, oy + rh - aPx]].forEach(([cx, cy]) => {
    ctx.fillRect(cx, cy, aPx, aPx);
  });

  // Outline & inner zone dashed line
  ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5; ctx.strokeRect(ox, oy, rw, rh);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.setLineDash([4, 3]);
  ctx.strokeRect(ox + aPx, oy + aPx, rw - aPx * 2, rh - aPx * 2);
  ctx.setLineDash([]);

  // Zone Labels
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f2fe'; ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText(`ZONE 1 (FIELD): ${aero.pZone1.toFixed(1)} psf`, ox + rw / 2, oy + rh / 2);

  ctx.fillStyle = '#fde68a'; ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillText(`ZONE 2 (EAVE EDGE): ${aero.pZone2.toFixed(1)} psf`, ox + rw / 2, oy + aPx / 2);

  // Legend at bottom
  ctx.fillStyle = '#fca5a5'; ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillText(`Zone 3 Corner Vortex (a = ${aFt.toFixed(1)}'): ${aero.pZone3.toFixed(1)} psf`, w / 2, h - 12);
}

// Panel C: Foundation Base Plate & Anchor Rod Overturning Tension Detail
function drawStormAnchorTension() {
  const prep = prepCanvas('storm-anchor-canvas');
  if (!prep) return;
  const { ctx, w, h } = prep;
  const aero = getAeroMetrics();

  const cx = w * 0.42;
  const gradeY = h * 0.54;
  const upliftNorm = Math.min(1, aero.anchorUpliftKips / 8);
  const liftGap = upliftNorm * 5.5 * (0.9 + 0.1 * Math.sin(clockTime * 5));

  // Soil / Ground line
  ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.fillRect(0, gradeY, w, h - gradeY);
  ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, gradeY); ctx.lineTo(w, gradeY); ctx.stroke();

  // Concrete Pier + Spread Footing
  ctx.fillStyle = '#1e293b'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.5;
  // Pier
  ctx.fillRect(cx - 56, gradeY - 6, 112, 34);
  ctx.strokeRect(cx - 56, gradeY - 6, 112, 34);
  // Spread Footing Pad
  ctx.fillRect(cx - 120, gradeY + 28, 240, 32);
  ctx.strokeRect(cx - 120, gradeY + 28, 240, 32);

  // Expanding Tension Stress Rings inside Concrete Pier under Uplift!
  if (aero.anchorUpliftKips > 0.3) {
    const rPhase = (clockTime * 1.4) % 1;
    [-34, 34].forEach(bx => {
      for (let ring = 0; ring < 2; ring++) {
        const p = (rPhase + ring * 0.5) % 1;
        const rad = 8 + p * 36 * upliftNorm;
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - p) * 0.65 * upliftNorm})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(cx + bx, gradeY + 34, rad, 0, Math.PI * 2); ctx.stroke();
      }
    });
  }

  // Embedded J-Hook Steel Anchor Rods (4 total, 2 shown in elevation)
  [-34, 34].forEach(bx => {
    const ax = cx + bx;
    ctx.strokeStyle = aero.anchorUpliftKips > 0.5 ? '#ef4444' : '#10b981';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ax, gradeY - 22 - liftGap);
    ctx.lineTo(ax, gradeY + 46);
    ctx.lineTo(ax + (bx < 0 ? -12 : 12), gradeY + 46); // J-hook embedded in footing
    ctx.stroke();

    // Heavy Hex Anchor Nut on top of Base Plate
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(ax - 7, gradeY - 22 - liftGap, 14, 7);
  });

  // Steel Base Plate (lifts subtly by liftGap under extreme overturning)
  ctx.fillStyle = '#64748b'; ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5;
  ctx.fillRect(cx - 48, gradeY - 15 - liftGap, 96, 9);
  ctx.strokeRect(cx - 48, gradeY - 15 - liftGap, 96, 9);

  // Steel Wide-Flange Column Shaft pulling UP
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(cx - 20, 14 - liftGap, 40, gradeY - 29);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - 20, 14 - liftGap, 40, gradeY - 29);

  // Upward Tension Vector Arrow inside Column
  if (aero.anchorUpliftKips > 0.2) {
    ctx.strokeStyle = '#f59e0b'; ctx.fillStyle = '#f59e0b'; ctx.lineWidth = 2.5;
    const ay1 = gradeY - 30 - liftGap, ay2 = 24 - liftGap;
    ctx.beginPath(); ctx.moveTo(cx, ay1); ctx.lineTo(cx, ay2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, ay2); ctx.lineTo(cx - 6, ay2 + 10); ctx.lineTo(cx + 6, ay2 + 10); ctx.closePath(); ctx.fill();
  }

  // Right-side Engineering Callouts
  const rx = cx + 150;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f1f5f9'; ctx.font = '700 11.5px "Inter", sans-serif';
  ctx.fillText('Windward Column Uplift & Overturning', rx, 26);

  ctx.fillStyle = '#94a3b8'; ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.fillText(`• Base Shear (V):      ${aero.baseShearKips.toFixed(1)} kips`, rx, 48);
  ctx.fillText(`• Overturning (Mot):   ${aero.overturningKipFt.toFixed(0)} kip-ft`, rx, 66);
  ctx.fillStyle = aero.anchorUpliftKips > 0.5 ? '#fca5a5' : '#6ee7b7';
  ctx.fillText(`• Net Anchor Uplift:   ${aero.anchorUpliftKips.toFixed(2)} kips / pier`, rx, 84);
  ctx.fillStyle = '#94a3b8'; ctx.font = '400 11px "Inter", sans-serif';
  ctx.fillText('Concrete spread footing dead weight + embedded J-hook anchor', rx, 108);
  ctx.fillText('rods resist overturning so the warehouse cannot tip or lift off.', rx, 124);
}

// ============================================================
// UI SYNC & INTERACTIONS
// ============================================================
function updateUI() {
  const m = getMetrics();
  const aero = getAeroMetrics();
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

  // Storm Readouts
  document.getElementById('val-wind').textContent = `${state.windSpeed} mph`;
  document.getElementById('storm-cat-badge').textContent =
    state.windSpeed === 0 ? 'Calm' : state.windSpeed < 74 ? 'Gale' : state.windSpeed < 111 ? 'Cat 1-2' : 'Cat 3+';
  document.getElementById('val-exposure').textContent = `Exp ${state.exposure}`;

  document.getElementById('tel-base-shear').textContent = `${aero.baseShearKips.toFixed(1)} kips`;
  document.getElementById('tel-overturning').textContent = `${aero.overturningKipFt.toFixed(0)} kip-ft`;
  document.getElementById('tel-corner-suction').textContent = `${aero.pZone3.toFixed(1)} psf`;

  const plfSign = aero.netPurlinPlf >= 0 ? '+' : '';
  const netEl = document.getElementById('tel-purlin-net');
  netEl.textContent = `${plfSign}${aero.netPurlinPlf.toFixed(1)} plf`;
  netEl.className = `mono-val ${aero.netPurlinPlf < 0 ? 'text-sky' : 'text-amber'}`;

  document.getElementById('tel-screw-sf').innerHTML =
    aero.netPurlinPlf < 0 ? `${aero.screwSF.toFixed(1)}&times; PASS` : 'Gravity Only';
  document.getElementById('tel-bolt-sf').innerHTML =
    aero.netPurlinPlf < 0 ? `${Math.min(99, aero.boltSF).toFixed(1)}&times; PASS` : 'Gravity Only';

  // Storm Lab panel badges
  document.getElementById('storm-net-plf-badge').textContent = `${plfSign}${aero.netPurlinPlf.toFixed(1)} plf`;
  document.getElementById('storm-corner-badge').textContent = `Corner: ${aero.pZone3.toFixed(1)} psf`;
  document.getElementById('storm-anchor-badge').textContent = `Uplift / Pier: ${aero.anchorUpliftKips.toFixed(2)} kips`;

  // Flange Buckling Risk Alert
  const bBadge = document.getElementById('insp-buckling-badge');
  const bBox = document.getElementById('buckling-alert-box');
  const bText = document.getElementById('buckling-alert-text');
  if (aero.bucklingCritical) {
    bBadge.textContent = 'CRITICAL';
    bBadge.className = 'badge-mini critical';
    bBox.className = 'buckling-alert critical';
    bText.textContent = 'CRITICAL — ANTI-SAG STRAPS REQUIRED! Bottom flange is in unbraced compression.';
  } else {
    bBadge.textContent = 'STABLE';
    bBadge.className = 'badge-mini stable';
    bBox.className = 'buckling-alert';
    bText.textContent = aero.isUpliftReversal
      ? 'STABLE — Anti-sag straps installed; bottom flange laterally restrained.'
      : 'STABLE — Top flange continuously braced by roof sheeting.';
  }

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

  // Stiffness Meter
  const relIx = Math.pow(state.purlinDepth / 8, 3);
  document.getElementById('stiffness-val').innerHTML = `${relIx.toFixed(2)}&times;`;
  document.getElementById('stiffness-bar').style.width = `${Math.min(100, (relIx / Math.pow(12 / 8, 3)) * 100)}%`;

  // Status bar
  document.getElementById('status-economy').textContent =
    state.baySpacing === 25 ? "Bay Economy: Optimal (25' Sweet Spot)"
    : state.baySpacing === 20 ? "Bay Economy: Conservative (More Frames)"
    : "Bay Economy: Long-Span Purlins (Heavier Z)";
  document.getElementById('status-purlins').textContent = `Purlin Lines: ${m.purlinLines} • Nodes/Truss: ${m.purlinLines}`;

  // Contextual Concept Card
  const conceptEl = document.getElementById('concept-content');
  if (state.activeTab === '3d') {
    conceptEl.innerHTML = `<h4>3D Wind Tunnel &amp; Bracing</h4><p>At <strong>${state.windSpeed} mph</strong>, streamlines deflect up over the eaves creating suction vortices. Glowing emerald <strong>X-bracing</strong> transfers lateral wall shear straight into the concrete piers.</p>`;
  } else if (state.activeTab === 'storm') {
    conceptEl.innerHTML = `<h4>ASCE 7 Uplift Reversal</h4><p>Slide Storm Intensity from <strong>0 mph &rarr; 55 mph &rarr; 112 mph</strong> to watch gravity sag flip into upward suction! Toggle <strong>Anti-Sag Straps</strong> to arrest bottom-flange buckling.</p>`;
  } else if (state.activeTab === 'plan') {
    conceptEl.innerHTML = `<h4>Tributary Width</h4><p>Each bay splits its roof weight equally between its left and right frames. That is why Interior Frames support <strong>${state.baySpacing}'</strong> of roof while Endwall Frames support <strong>${state.baySpacing / 2}'</strong>.</p>`;
  } else if (state.activeTab === 'truss') {
    conceptEl.innerHTML = `<h4>Golden Rule &amp; Uplift</h4><p>Place purlins directly over truss nodes to avoid local chord bending. Raise Storm Wind Speed or toggle <strong>Wind Uplift</strong> to see bottom chord force reversal!</p>`;
  } else {
    conceptEl.innerHTML = `<h4>Why Z-Shaped Purlins?</h4><p>Unlike C-channels, Z-purlins nest inside each other over interior frames. Bolting the 3–4 ft lap creates a <strong>continuous multi-span beam</strong>, cutting bending moment and deflection dramatically.</p>`;
  }

  // Redraw active viewport
  if (state.activeTab === '3d') rebuild3DModel();
  else if (state.activeTab === 'plan') drawPlan();
  else if (state.activeTab === 'truss') drawTruss();
  else if (state.activeTab === 'purlin') drawPurlin();
  else if (state.activeTab === 'storm') drawStormLab();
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

  document.getElementById('section-3d-layers').classList.toggle('hidden', tab !== '3d');
  document.getElementById('section-truss-loads').classList.toggle('hidden', tab !== 'truss');
  document.getElementById('section-purlin-nest').classList.toggle('hidden', tab !== 'purlin');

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
  if (state.activeTab === 'storm') drawStormLab();
}

// ============================================================
// EVENT WIRING
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.view-tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Geometry sliders
  document.getElementById('param-span').addEventListener('input', e => { state.span = +e.target.value; updateUI(); });
  document.getElementById('param-bays').addEventListener('input', e => { state.bays = +e.target.value; updateUI(); });
  document.getElementById('param-height').addEventListener('input', e => { state.clearHeight = +e.target.value; updateUI(); });

  // Storm Intensity Slider & Presets
  const windSlider = document.getElementById('param-wind');
  windSlider.addEventListener('input', e => {
    state.windSpeed = +e.target.value;
    document.querySelectorAll('#wind-preset-group .seg-btn').forEach(b => b.classList.toggle('active', +b.dataset.val === state.windSpeed));
    updateUI();
  });

  function bindSegmented(groupId, onSelect) {
    const group = document.getElementById(groupId);
    if (!group) return;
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
  bindSegmented('wind-preset-group', val => {
    state.windSpeed = +val;
    windSlider.value = state.windSpeed;
  });
  bindSegmented('exposure-group', val => { state.exposure = val; });
  bindSegmented('load-case-group', val => {
    state.loadCase = val;
    if (val === 'gravity') { state.windSpeed = 0; windSlider.value = 0; }
    else if (state.windSpeed < 100) { state.windSpeed = 112; windSlider.value = 112; }
    document.getElementById('load-case-note').innerHTML = val === 'gravity'
      ? 'Downward dead &amp; snow loads put the top chord in <strong>compression</strong> and bottom chord in <strong>tension</strong>.'
      : 'Severe wind suction pulls the roof UP, causing <strong>force reversal</strong>: the bottom chord goes into compression and can buckle without bracing!';
  });

  // Storm Toggles
  document.getElementById('toggle-wind-tunnel').addEventListener('change', e => { state.windTunnel = e.target.checked; updateUI(); });
  document.getElementById('toggle-sway').addEventListener('change', e => { state.exaggeratedSway = e.target.checked; updateUI(); });
  document.getElementById('toggle-bowing').addEventListener('change', e => { state.purlinBowing = e.target.checked; updateUI(); });
  document.getElementById('toggle-sag-straps').addEventListener('change', e => { state.antiSagStraps = e.target.checked; updateUI(); });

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

  // Nesting slider & animation
  const nestSlider = document.getElementById('param-nest');
  nestSlider.addEventListener('input', e => {
    state.nestProgress = +e.target.value;
    document.getElementById('val-nest').textContent = `${state.nestProgress}%`;
    drawPurlin();
  });

  document.getElementById('btn-animate-nest').addEventListener('click', () => {
    const target = state.nestProgress < 50 ? 100 : 0;
    const step = () => {
      if (state.nestProgress === target) return;
      state.nestProgress += target > state.nestProgress ? 4 : -4;
      state.nestProgress = Math.max(0, Math.min(100, state.nestProgress));
      nestSlider.value = state.nestProgress;
      document.getElementById('val-nest').textContent = `${state.nestProgress}%`;
      drawPurlin();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  // Reset button
  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    state.span = 60; state.bays = 4; state.baySpacing = 25; state.clearHeight = 20;
    state.pitch = 1; state.purlinDepth = 9.5; state.selectedFrame = 2; state.windSpeed = 112;
    state.exposure = 'C'; state.antiSagStraps = false;
    document.getElementById('param-span').value = 60;
    document.getElementById('param-bays').value = 4;
    document.getElementById('param-height').value = 20;
    windSlider.value = 112;
    document.getElementById('toggle-sag-straps').checked = false;
    document.querySelectorAll('#bay-spacing-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '25'));
    document.querySelectorAll('#pitch-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '1'));
    document.querySelectorAll('#purlin-depth-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '9.5'));
    document.querySelectorAll('#wind-preset-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === '112'));
    document.querySelectorAll('#exposure-group .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === 'C'));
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

  initThree();
  updateUI();
});
