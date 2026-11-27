// Warehouse Concept Explorer - Interactive Logic
document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  initThree3D();
  initPlanView();
  initTrussView();
  initPurlinView();
});

// ---------------------------------------------------------------------------
// 1. TAB SWITCHING
// ---------------------------------------------------------------------------
function initTabs() {
  const tabs = document.querySelectorAll(".tab-btn");
  const contents = document.querySelectorAll(".tab-content");

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      tabs.forEach(t => t.classList.remove("active"));
      contents.forEach(c => c.classList.remove("active"));

      tab.classList.add("active");
      const targetId = tab.getAttribute("data-tab");
      document.getElementById(targetId).classList.add("active");

      // Trigger redraws if needed
      if (targetId === "tab-plan") drawPlanView();
      if (targetId === "tab-truss") drawTrussView();
      if (targetId === "tab-purlin") drawPurlinView();
    });
  });
}

// ---------------------------------------------------------------------------
// 2. THREE.JS 3D MODEL
// ---------------------------------------------------------------------------
let scene, camera, renderer, controls;
let purlinGroup, roofMesh, trussGroup, tribPlanesGroup;

function initThree3D() {
  const container = document.getElementById("three-canvas-container");
  if (!container) return;

  const width = container.clientWidth || 800;
  const height = container.clientHeight || 550;

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020617);

  // Camera (Scaled in feet, origin at center of warehouse floor)
  camera = new THREE.PerspectiveCamera(45, width / height, 1, 1000);
  camera.position.set(90, 65, 110);

  // Renderer
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);

  // Orbit Controls
  if (window.THREE && THREE.OrbitControls) {
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.set(0, 10, 0);
  }

  // Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(60, 100, 70);
  scene.add(dirLight);

  // Ground Grid (100' x 60' warehouse footprint)
  const gridHelper = new THREE.GridHelper(140, 28, 0x334155, 0x1e293b);
  gridHelper.position.y = -0.1;
  scene.add(gridHelper);

  // Concrete Slab
  const slabGeo = new THREE.BoxGeometry(60, 0.6, 100);
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  const slab = new THREE.Mesh(slabGeo, slabMat);
  slab.position.y = -0.3;
  scene.add(slab);

  // Build Warehouse Structure
  buildWarehouse3D();

  // Resize handler
  window.addEventListener("resize", () => {
    if (!container) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Toggles
  document.getElementById("toggle-roof").addEventListener("change", (e) => {
    if (roofMesh) roofMesh.visible = e.target.checked;
  });
  document.getElementById("toggle-purlins").addEventListener("change", (e) => {
    if (purlinGroup) purlinGroup.visible = e.target.checked;
  });
  document.getElementById("toggle-trusses").addEventListener("change", (e) => {
    if (trussGroup) trussGroup.visible = e.target.checked;
  });
  document.getElementById("toggle-trib").addEventListener("change", (e) => {
    if (tribPlanesGroup) tribPlanesGroup.visible = e.target.checked;
  });

  // Animation Loop
  function animate() {
    requestAnimationFrame(animate);
    if (controls) controls.update();
    renderer.render(scene, camera);
  }
  animate();
}

function buildWarehouse3D() {
  trussGroup = new THREE.Group();
  purlinGroup = new THREE.Group();
  tribPlanesGroup = new THREE.Group();
  tribPlanesGroup.visible = false;

  const baySpacing = 25; // 4 bays = 100 ft (Z from -50 to +50)
  const span = 60;       // X from -30 to +30
  const clearHeight = 20;
  const eaveDepth = 2.5;
  const peakDepth = 5.0;

  const frameZPositions = [-50, -25, 0, 25, 50];

  // Materials
  const colMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.5 });
  const intTrussMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8 });
  const endTrussMat = new THREE.MeshStandardMaterial({ color: 0xf87171 });
  const purlinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24 });

  frameZPositions.forEach((z, index) => {
    const isEndwall = (index === 0 || index === frameZPositions.length - 1);
    const trussMat = isEndwall ? endTrussMat : intTrussMat;

    // Columns (W-shapes / Tubes at X = -30 and X = +30)
    [-30, 30].forEach(x => {
      const colGeo = new THREE.BoxGeometry(1.2, clearHeight, 1.2);
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(x, clearHeight / 2, z);
      trussGroup.add(col);
    });

    // Truss Bottom Chord (Flat at Y = clearHeight, X from -30 to +30)
    const bcGeo = new THREE.BoxGeometry(span, 0.6, 0.6);
    const bc = new THREE.Mesh(bcGeo, trussMat);
    bc.position.set(0, clearHeight, z);
    trussGroup.add(bc);

    // Truss Top Chords (Pitched 1:12)
    // Left slope from (-30, 22.5) to (0, 25.0)
    const leftLen = Math.sqrt(30 * 30 + 2.5 * 2.5);
    const angle = Math.atan2(2.5, 30);

    const tcLeftGeo = new THREE.BoxGeometry(leftLen, 0.6, 0.6);
    const tcLeft = new THREE.Mesh(tcLeftGeo, trussMat);
    tcLeft.position.set(-15, clearHeight + eaveDepth + 1.25, z);
    tcLeft.rotation.z = angle;
    trussGroup.add(tcLeft);

    // Right slope from (0, 25.0) to (30, 22.5)
    const tcRightGeo = new THREE.BoxGeometry(leftLen, 0.6, 0.6);
    const tcRight = new THREE.Mesh(tcRightGeo, trussMat);
    tcRight.position.set(15, clearHeight + eaveDepth + 1.25, z);
    tcRight.rotation.z = -angle;
    trussGroup.add(tcRight);

    // Truss Web Members (Verticals & Diagonals)
    const nodeXs = [-25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25];
    nodeXs.forEach(x => {
      const topY = clearHeight + eaveDepth + (1 - Math.abs(x) / 30) * 2.5;
      const botY = clearHeight;
      const vHeight = topY - botY;

      const vertGeo = new THREE.BoxGeometry(0.3, vHeight, 0.3);
      const vert = new THREE.Mesh(vertGeo, trussMat);
      vert.position.set(x, botY + vHeight / 2, z);
      trussGroup.add(vert);
    });

    // Tributary Visualizer Plates
    const tribWidth = isEndwall ? 12.5 : 25;
    const tribPlateGeo = new THREE.PlaneGeometry(span, tribWidth);
    const tribPlateMat = new THREE.MeshBasicMaterial({
      color: isEndwall ? 0xf87171 : 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide
    });
    const tribPlate = new THREE.Mesh(tribPlateGeo, tribPlateMat);
    tribPlate.rotation.x = Math.PI / 2;
    // Offset endwall plates so they sit correctly
    const zOffset = (index === 0) ? -43.75 : (index === 4 ? 43.75 : z);
    tribPlate.position.set(0, 0.1, zOffset);
    tribPlanesGroup.add(tribPlate);
  });

  scene.add(trussGroup);
  scene.add(tribPlanesGroup);

  // Continuous Z-Purlins (Spaced roughly 5 ft along the top chord)
  const purlinXs = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];
  purlinXs.forEach(x => {
    const topY = clearHeight + eaveDepth + (1 - Math.abs(x) / 30) * 2.5 + 0.5;
    const purlinGeo = new THREE.BoxGeometry(0.5, 0.7, 100);
    const purlin = new THREE.Mesh(purlinGeo, purlinMat);
    purlin.position.set(x, topY, 0);
    purlinGroup.add(purlin);
  });
  scene.add(purlinGroup);

  // Roof Sheeting (Translucent)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-30.5, clearHeight + eaveDepth + 0.9);
  roofShape.lineTo(0, clearHeight + peakDepth + 0.9);
  roofShape.lineTo(30.5, clearHeight + eaveDepth + 0.9);
  roofShape.lineTo(30.5, clearHeight + eaveDepth + 0.8);
  roofShape.lineTo(0, clearHeight + peakDepth + 0.8);
  roofShape.lineTo(-30.5, clearHeight + eaveDepth + 0.8);
  roofShape.closePath();

  const extrudeSettings = { depth: 101, bevelEnabled: false };
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, extrudeSettings);
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.3,
    roughness: 0.4
  });
  roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, 0, -50.5);
  scene.add(roofMesh);
}

// ---------------------------------------------------------------------------
// 3. 2D PLAN VIEW (TRIBUTARY WIDTHS)
// ---------------------------------------------------------------------------
let planCanvas, planCtx;
let activeFrameHover = null;

function initPlanView() {
  planCanvas = document.getElementById("plan-canvas");
  if (!planCanvas) return;
  planCtx = planCanvas.getContext("2d");

  planCanvas.addEventListener("mousemove", (e) => {
    const rect = planCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Detect which frame is hovered
    // Scale: canvas width 800 (margin 80 on left/right -> 640px for 100ft)
    const originX = 80;
    const originY = 60;
    const wPx = 640;
    const hPx = 380; // 60 ft span

    const bayWidthPx = wPx / 4; // 160px per 25ft
    const framePositions = [
      originX,
      originX + bayWidthPx,
      originX + bayWidthPx * 2,
      originX + bayWidthPx * 3,
      originX + wPx
    ];

    let found = null;
    framePositions.forEach((fx, idx) => {
      if (Math.abs(x - fx) < 25 && y >= originY - 20 && y <= originY + hPx + 20) {
        found = idx + 1;
      }
    });

    if (found !== activeFrameHover) {
      activeFrameHover = found;
      drawPlanView();
      updateFrameInfo(found);
    }
  });

  planCanvas.addEventListener("mouseleave", () => {
    activeFrameHover = null;
    drawPlanView();
    updateFrameInfo(null);
  });

  drawPlanView();
}

function updateFrameInfo(frameIndex) {
  const title = document.getElementById("frame-info-title");
  const desc = document.getElementById("frame-info-desc");

  if (!frameIndex) {
    title.innerText = "Hover over or click a Frame";
    desc.innerText = "Move your cursor over Frame 1, 2, 3, 4, or 5 to see why interior frames carry twice as much load as endwall frames.";
    return;
  }

  if (frameIndex === 1 || frameIndex === 5) {
    title.innerText = `Frame ${frameIndex} (Endwall Frame) — 12.5 ft Tributary`;
    desc.innerHTML = `<strong>Tributary Width = 12.5 ft:</strong> As an end frame, it only supports <em>half of Bay ${frameIndex === 1 ? '1' : '4'}</em>. Because it carries half the roof area of an interior frame, its foundation and truss chords take <strong>50% less vertical load</strong>!`;
  } else {
    title.innerText = `Frame ${frameIndex} (Interior Frame) — 25.0 ft Tributary`;
    desc.innerHTML = `<strong>Tributary Width = 25.0 ft:</strong> Carries 12.5 ft from the bay on the left PLUS 12.5 ft from the bay on the right.<br><strong>Governing Design:</strong> This frame carries <strong>100% full design load</strong> (1,500 sq ft of roof) and governs the structural sizing of your warehouse.`;
  }
}

function drawPlanView() {
  if (!planCtx) return;
  const ctx = planCtx;
  const w = planCanvas.width;
  const h = planCanvas.height;

  ctx.clearRect(0, 0, w, h);

  const originX = 80;
  const originY = 60;
  const boxW = 640;
  const boxH = 380;
  const bayW = boxW / 4;

  // Background grid
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  // Draw Tributary Shading
  const tribColors = [
    "rgba(248, 113, 113, 0.25)", // Endwall 1
    "rgba(56, 189, 248, 0.22)",  // Int 2
    "rgba(56, 189, 248, 0.22)",  // Int 3
    "rgba(56, 189, 248, 0.22)",  // Int 4
    "rgba(248, 113, 113, 0.25)"  // Endwall 5
  ];

  // Draw 5 tributary bands
  const bands = [
    { x: originX, w: bayW / 2, idx: 1 },
    { x: originX + bayW / 2, w: bayW, idx: 2 },
    { x: originX + bayW * 1.5, w: bayW, idx: 3 },
    { x: originX + bayW * 2.5, w: bayW, idx: 4 },
    { x: originX + bayW * 3.5, w: bayW / 2, idx: 5 }
  ];

  bands.forEach((b, i) => {
    ctx.fillStyle = (activeFrameHover === b.idx) ? "rgba(251, 191, 36, 0.4)" : tribColors[i];
    ctx.fillRect(b.x, originY, b.w, boxH);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(b.x, originY, b.w, boxH);
    ctx.setLineDash([]);
  });

  // Draw Purlin lines (horizontal every 5 ft -> 13 purlin lines)
  ctx.strokeStyle = "rgba(251, 191, 36, 0.2)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 12; i++) {
    const py = originY + (boxH / 12) * i;
    ctx.beginPath();
    ctx.moveTo(originX, py);
    ctx.lineTo(originX + boxW, py);
    ctx.stroke();
  }

  // Draw Warehouse Perimeter Boundary
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.strokeRect(originX, originY, boxW, boxH);

  // Draw 5 Frames (Vertical lines)
  for (let i = 0; i <= 4; i++) {
    const fx = originX + bayW * i;
    const isHovered = (activeFrameHover === (i + 1));
    const isEnd = (i === 0 || i === 4);

    ctx.strokeStyle = isHovered ? "#fbbf24" : (isEnd ? "#f87171" : "#38bdf8");
    ctx.lineWidth = isHovered ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(fx, originY);
    ctx.lineTo(fx, originY + boxH);
    ctx.stroke();

    // Column markers (circles at top/bottom)
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(fx, originY, 6, 0, Math.PI * 2);
    ctx.arc(fx, originY + boxH, 6, 0, Math.PI * 2);
    ctx.fill();

    // Frame label text
    ctx.fillStyle = isHovered ? "#fbbf24" : "#f8fafc";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Frame ${i + 1}`, fx, originY - 14);

    const tribLabel = isEnd ? "12.5' Trib" : "25' Trib";
    ctx.font = "11px sans-serif";
    ctx.fillStyle = isEnd ? "#f87171" : "#38bdf8";
    ctx.fillText(tribLabel, fx, originY + boxH + 22);
  }

  // Dimensions & Annotations
  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";

  // Bay Dimensions across bottom
  for (let b = 0; b < 4; b++) {
    const bx = originX + bayW * b + bayW / 2;
    ctx.fillText(`Bay ${b + 1} (25 ft)`, bx, originY + boxH + 42);
  }

  // Overall 100 ft length
  ctx.font = "bold 14px sans-serif";
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("◄─────────────── Total Length: 100 ft ───────────────►", originX + boxW / 2, originY - 34);

  // 60 ft Span along the left
  ctx.save();
  ctx.translate(originX - 35, originY + boxH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("◄──────── Span: 60 ft ────────►", 0, 0);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 4. 2D TRUSS CROSS-SECTION VIEW
// ---------------------------------------------------------------------------
let trussCanvas, trussCtx;

function initTrussView() {
  trussCanvas = document.getElementById("truss-canvas");
  if (!trussCanvas) return;
  trussCtx = trussCanvas.getContext("2d");
  drawTrussView();
}

function drawTrussView() {
  if (!trussCtx) return;
  const ctx = trussCtx;
  const w = trussCanvas.width;
  const h = trussCanvas.height;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  const startX = 100;
  const endX = 750;
  const spanPx = endX - startX; // 650px = 60 ft (~10.83 px/ft)
  const scale = spanPx / 60;

  const floorY = 440;
  const clearH = 20 * scale; // ~216 px
  const botY = floorY - clearH; // 224 px

  const eaveDepthPx = 2.5 * scale; // ~27 px
  const peakDepthPx = 5.0 * scale; // ~54 px
  const midX = (startX + endX) / 2;

  // 1. Concrete Ground Floor
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(startX - 40, floorY);
  ctx.lineTo(endX + 40, floorY);
  ctx.stroke();

  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px sans-serif";
  ctx.fillText("Finished Floor Level (FFL = 0'-0\")", startX + 20, floorY + 20);

  // 2. Columns (Left and Right)
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 6;
  // Left Column
  ctx.beginPath();
  ctx.moveTo(startX, floorY);
  ctx.lineTo(startX, botY);
  ctx.stroke();
  // Right Column
  ctx.beginPath();
  ctx.moveTo(endX, floorY);
  ctx.lineTo(endX, botY);
  ctx.stroke();

  // Clear Height Dimension
  drawDimensionLine(ctx, startX - 35, floorY, startX - 35, botY, "20'-0\" Clear Height");

  // 3. Bottom Chord (Flat, in TENSION)
  ctx.strokeStyle = "#3b82f6";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(startX, botY);
  ctx.lineTo(endX, botY);
  ctx.stroke();

  // Bottom chord tension label
  ctx.fillStyle = "#3b82f6";
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("BOTTOM CHORD: TENSION (Ties the columns together)", midX, botY + 24);

  // 4. Top Chords (Sloped 1:12, in COMPRESSION)
  const leftEaveY = botY - eaveDepthPx;
  const peakY = botY - peakDepthPx;

  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 5;
  // Left slope
  ctx.beginPath();
  ctx.moveTo(startX, leftEaveY);
  ctx.lineTo(midX, peakY);
  ctx.stroke();
  // Right slope
  ctx.beginPath();
  ctx.moveTo(midX, peakY);
  ctx.lineTo(endX, leftEaveY);
  ctx.stroke();

  // Top chord compression label
  ctx.fillStyle = "#ef4444";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText("TOP CHORD: COMPRESSION (Braced by purlins every 5')", midX, peakY - 30);

  // 5. Vertical and Diagonal Webs (Pratt Truss Layout)
  const numPanels = 12; // 6 on each side (5 ft panels)
  const panelWidth = spanPx / numPanels;

  ctx.lineWidth = 2;
  for (let i = 0; i <= numPanels; i++) {
    const px = startX + panelWidth * i;
    const distFromPeak = Math.abs(px - midX);
    const depthAtX = peakDepthPx - (distFromPeak / (spanPx / 2)) * (peakDepthPx - eaveDepthPx);
    const topY = botY - depthAtX;

    // Vertical Web
    ctx.strokeStyle = "#64748b";
    ctx.beginPath();
    ctx.moveTo(px, botY);
    ctx.lineTo(px, topY);
    ctx.stroke();

    // Diagonal Web
    if (i < numPanels / 2) {
      // Slant towards center bottom
      const nextTopY = botY - (peakDepthPx - (Math.abs((px + panelWidth) - midX) / (spanPx / 2)) * (peakDepthPx - eaveDepthPx));
      ctx.beginPath();
      ctx.moveTo(px, botY);
      ctx.lineTo(px + panelWidth, nextTopY);
      ctx.stroke();
    } else if (i > numPanels / 2) {
      // Slant towards center bottom on right side
      const prevTopY = botY - (peakDepthPx - (Math.abs((px - panelWidth) - midX) / (spanPx / 2)) * (peakDepthPx - eaveDepthPx));
      ctx.beginPath();
      ctx.moveTo(px, botY);
      ctx.lineTo(px - panelWidth, prevTopY);
      ctx.stroke();
    }

    // Purlin marker on top of each node!
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(px, topY, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dimension Callouts
  drawDimensionLine(ctx, endX + 35, botY, endX + 35, leftEaveY, "2.5' Eave");
  drawDimensionLine(ctx, midX + 15, botY, midX + 15, peakY, "5.0' Peak Depth");
  drawDimensionLine(ctx, startX, floorY + 40, endX, floorY + 40, "60'-0\" Total Span");

  // Slope annotation
  ctx.fillStyle = "#fbbf24";
  ctx.font = "italic 13px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Slope 1:12 (2.5' rise in 30')", startX + 120, peakY + 10);
}

function drawDimensionLine(ctx, x1, y1, x2, y2, text) {
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1.5;
  ctx.fillStyle = "#38bdf8";
  ctx.font = "11px sans-serif";

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Tick marks
  const tick = 5;
  if (x1 === x2) { // Vertical
    ctx.beginPath();
    ctx.moveTo(x1 - tick, y1); ctx.lineTo(x1 + tick, y1);
    ctx.moveTo(x2 - tick, y2); ctx.lineTo(x2 + tick, y2);
    ctx.stroke();

    ctx.save();
    ctx.translate(x1 + 14, (y1 + y2) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  } else { // Horizontal
    ctx.beginPath();
    ctx.moveTo(x1, y1 - tick); ctx.lineTo(x1, y1 + tick);
    ctx.moveTo(x2, y2 - tick); ctx.lineTo(x2, y2 + tick);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillText(text, (x1 + x2) / 2, y1 + 18);
  }
}

// ---------------------------------------------------------------------------
// 5. 2D Z-PURLIN & NESTING VIEW
// ---------------------------------------------------------------------------
let purlinCanvas, purlinCtx;
let isNested = true;

function initPurlinView() {
  purlinCanvas = document.getElementById("purlin-canvas");
  if (!purlinCanvas) return;
  purlinCtx = purlinCanvas.getContext("2d");

  const btn = document.getElementById("btn-toggle-nest");
  if (btn) {
    btn.addEventListener("click", () => {
      isNested = !isNested;
      btn.innerText = isNested ? "Explode Purlins View" : "Nest Purlins View";
      drawPurlinView();
    });
  }

  drawPurlinView();
}

function drawPurlinView() {
  if (!purlinCtx) return;
  const ctx = purlinCtx;
  const w = purlinCanvas.width;
  const h = purlinCanvas.height;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  // Draw 2 Sections: Left is Cross Section (8" / 9.5" depth); Right is Longitudinal Nesting
  drawZCrossSection(ctx, 160, 260);
  drawZNestingLongitudinal(ctx, 420, 260);
}

function drawZCrossSection(ctx, cx, cy) {
  const depth = 180; // Represents 8" or 9.5" depth
  const flange = 65;  // 2.5" to 3.0" flange
  const lip = 20;     // Stiffening lip

  ctx.strokeStyle = "#fbbf24";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Draw "Z" Shape
  ctx.beginPath();
  // Top lip
  ctx.moveTo(cx - flange + lip, cy - depth / 2 + lip);
  ctx.lineTo(cx - flange, cy - depth / 2 + lip);
  // Top Flange
  ctx.lineTo(cx, cy - depth / 2);
  // Web (Vertical Height)
  ctx.lineTo(cx, cy + depth / 2);
  // Bottom Flange
  ctx.lineTo(cx + flange, cy + depth / 2);
  // Bottom Lip
  ctx.lineTo(cx + flange - lip, cy + depth / 2 - lip);
  ctx.stroke();

  // Dimension of Web Depth (8" or 9.5")
  drawDimensionLine(ctx, cx - 25, cy + depth / 2, cx - 25, cy - depth / 2, "Depth d = 8.0\" or 9.5\"");

  // Flange Dimension
  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Top Flange (Roof Screws)", cx - flange / 2, cy - depth / 2 - 18);
  ctx.fillText("Bottom Flange (Truss Bolt)", cx + flange / 2, cy + depth / 2 + 25);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("Cross-Section of a Z-Purlin", cx, cy + depth / 2 + 65);
}

function drawZNestingLongitudinal(ctx, startX, midY) {
  const trussX = startX + 160;
  const trussTopY = midY + 40;

  // Draw Truss Top Chord Support (Orange Block)
  ctx.fillStyle = "#334155";
  ctx.fillRect(trussX - 30, trussTopY, 60, 25);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.strokeRect(trussX - 30, trussTopY, 60, 25);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Truss Frame Node", trussX, trussTopY + 40);

  // Purlin 1 (From Left Bay)
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 5;
  const overlap = 70; // Represents 2.5 ft lap

  const offset = isNested ? 0 : 35; // Exploded gap

  // Left Purlin (comes from left, laps past truss)
  ctx.beginPath();
  ctx.moveTo(startX - 60, trussTopY - 10);
  ctx.lineTo(trussX + overlap, trussTopY - 10);
  ctx.stroke();

  // Right Purlin (starts to left of truss, continues right)
  ctx.strokeStyle = "#f87171";
  ctx.beginPath();
  ctx.moveTo(trussX - overlap, trussTopY - 10 - offset);
  ctx.lineTo(startX + 350, trussTopY - 10 - offset);
  ctx.stroke();

  // Bolts connecting them over the support
  if (isNested) {
    ctx.fillStyle = "#fbbf24";
    [-35, 0, 35].forEach(bx => {
      ctx.beginPath();
      ctx.arc(trussX + bx, trussTopY - 10, 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Annotations
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(isNested ? "Continuous Nested Lap (Overlapped & Bolted)" : "Exploded View (Two 25' Purlins)", trussX + 30, midY - 60);

  ctx.font = "12px sans-serif";
  ctx.fillStyle = isNested ? "#4ade80" : "#fbbf24";
  const stateDesc = isNested
    ? "✓ Acts as one rigid 100' continuous beam across all 5 frames"
    : "← Two individual 25' purlins slide inside each other at the joint";
  ctx.fillText(stateDesc, trussX + 30, midY - 35);

  // Overlap dimension
  if (isNested) {
    drawDimensionLine(ctx, trussX - overlap, trussTopY + 15, trussX + overlap, trussTopY + 15, "2 to 3 ft Overlap");
  }
}
