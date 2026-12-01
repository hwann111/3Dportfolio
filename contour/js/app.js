import {
  createMesh,
  resetMesh,
  applyContour,
  brushWarp,
  renderWarpFast,
} from "./warp.js";

const MAX_EDGE = 900;

const els = {
  emptyState: document.getElementById("emptyState"),
  canvasWrap: document.getElementById("canvasWrap"),
  viewCanvas: document.getElementById("viewCanvas"),
  fileInput: document.getElementById("fileInput"),
  btnSample: document.getElementById("btnSample"),
  btnReset: document.getElementById("btnReset"),
  btnDownload: document.getElementById("btnDownload"),
  btnCompare: document.getElementById("btnCompare"),
  hintPill: document.getElementById("hintPill"),
  faceWidth: document.getElementById("faceWidth"),
  jaw: document.getElementById("jaw"),
  cheek: document.getElementById("cheek"),
  chin: document.getElementById("chin"),
  forehead: document.getElementById("forehead"),
  brushSize: document.getElementById("brushSize"),
  brushStrength: document.getElementById("brushStrength"),
};

const state = {
  ready: false,
  mode: "guide",
  comparing: false,
  width: 0,
  height: 0,
  sourceData: null,
  mesh: null,
  brushBase: null,
  guide: { cx: 0, cy: 0, rx: 0, ry: 0 },
  draggingGuide: null,
  brushing: false,
  lastBrush: null,
  hintHidden: false,
  raf: 0,
  dirty: true,
};

const viewCtx = els.viewCanvas.getContext("2d", { willReadFrequently: true });
const offscreen = document.createElement("canvas");
const offCtx = offscreen.getContext("2d", { willReadFrequently: true });

function setControlsEnabled(on) {
  [
    els.faceWidth,
    els.jaw,
    els.cheek,
    els.chin,
    els.forehead,
    els.brushSize,
    els.brushStrength,
    els.btnReset,
    els.btnDownload,
    els.btnCompare,
  ].forEach((el) => {
    el.disabled = !on;
  });
}

function syncValueLabels() {
  document.querySelectorAll(".value[data-for]").forEach((node) => {
    const id = node.getAttribute("data-for");
    const input = document.getElementById(id);
    if (input) node.textContent = input.value;
  });
}

function paramsFromSliders() {
  return {
    faceWidth: Number(els.faceWidth.value),
    jaw: Number(els.jaw.value),
    cheek: Number(els.cheek.value),
    chin: Number(els.chin.value),
    forehead: Number(els.forehead.value),
  };
}

function hideEmpty() {
  els.emptyState.classList.add("hidden");
  els.canvasWrap.classList.remove("hidden");
}

function showHintOnce() {
  if (state.hintHidden) return;
  els.hintPill.classList.remove("hide");
  window.setTimeout(() => {
    els.hintPill.classList.add("hide");
    state.hintHidden = true;
  }, 4200);
}

function fitImage(img) {
  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  const width = Math.max(2, Math.round(img.width * scale));
  const height = Math.max(2, Math.round(img.height * scale));
  offscreen.width = width;
  offscreen.height = height;
  offCtx.clearRect(0, 0, width, height);
  offCtx.drawImage(img, 0, 0, width, height);
  return { width, height, data: offCtx.getImageData(0, 0, width, height) };
}

function defaultGuide(width, height) {
  return {
    cx: width * 0.5,
    cy: height * 0.46,
    rx: width * 0.22,
    ry: height * 0.3,
  };
}

function loadFromImage(img) {
  const fitted = fitImage(img);
  state.width = fitted.width;
  state.height = fitted.height;
  state.sourceData = fitted.data;
  state.mesh = createMesh(fitted.width, fitted.height);
  state.brushBase = null;
  state.guide = defaultGuide(fitted.width, fitted.height);
  els.viewCanvas.width = fitted.width;
  els.viewCanvas.height = fitted.height;

  els.faceWidth.value = 0;
  els.jaw.value = 0;
  els.cheek.value = 0;
  els.chin.value = 0;
  els.forehead.value = 0;
  syncValueLabels();

  state.ready = true;
  state.comparing = false;
  state.dirty = true;
  hideEmpty();
  setControlsEnabled(true);
  showHintOnce();
  requestRender();
}

function readFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    loadFromImage(img);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

/** Procedural sample portrait so the tool works without a photo */
function createSamplePortrait() {
  const w = 720;
  const h = 900;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#2a3530");
  bg.addColorStop(0.55, "#1a221e");
  bg.addColorStop(1, "#0f1412");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // soft vignette light
  const light = ctx.createRadialGradient(w * 0.55, h * 0.28, 40, w * 0.5, h * 0.4, 420);
  light.addColorStop(0, "rgba(210, 190, 160, 0.35)");
  light.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.46;

  // neck
  ctx.fillStyle = "#c4a07e";
  ctx.beginPath();
  ctx.moveTo(cx - 70, cy + 180);
  ctx.quadraticCurveTo(cx, cy + 320, cx + 70, cy + 180);
  ctx.lineTo(cx + 110, h);
  ctx.lineTo(cx - 110, h);
  ctx.closePath();
  ctx.fill();

  // face
  const faceGrad = ctx.createLinearGradient(cx - 140, cy - 180, cx + 140, cy + 220);
  faceGrad.addColorStop(0, "#e6c4a4");
  faceGrad.addColorStop(0.5, "#d7ae8a");
  faceGrad.addColorStop(1, "#c4926d");
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 145, 195, 0, 0, Math.PI * 2);
  ctx.fill();

  // hair
  ctx.fillStyle = "#1c1814";
  ctx.beginPath();
  ctx.ellipse(cx, cy - 40, 160, 200, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(cx + 150, cy - 210, cx, cy - 230);
  ctx.quadraticCurveTo(cx - 150, cy - 210, cx - 150, cy - 40);
  ctx.fill();

  // eyes
  ctx.fillStyle = "#2b241c";
  ctx.beginPath();
  ctx.ellipse(cx - 48, cy - 20, 14, 8, -0.1, 0, Math.PI * 2);
  ctx.ellipse(cx + 48, cy - 20, 14, 8, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // brows
  ctx.strokeStyle = "#2a2218";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 70, cy - 48);
  ctx.quadraticCurveTo(cx - 48, cy - 58, cx - 24, cy - 48);
  ctx.moveTo(cx + 24, cy - 48);
  ctx.quadraticCurveTo(cx + 48, cy - 58, cx + 70, cy - 48);
  ctx.stroke();

  // nose
  ctx.strokeStyle = "rgba(120, 80, 50, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.quadraticCurveTo(cx + 10, cy + 30, cx - 2, cy + 42);
  ctx.stroke();

  // lips
  ctx.fillStyle = "#b56a68";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 88, 28, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // jaw shadow to show contour effect
  ctx.fillStyle = "rgba(90, 55, 35, 0.18)";
  ctx.beginPath();
  ctx.ellipse(cx - 95, cy + 70, 28, 55, 0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 95, cy + 70, 28, 55, -0.2, 0, Math.PI * 2);
  ctx.fill();

  return c;
}

function rebuildFromSlidersAndBrush() {
  if (!state.mesh) return;
  applyContour(state.mesh, state.guide, paramsFromSliders());
  if (state.brushBase) {
    // Re-apply brush displacements stored as deltas
    for (let i = 0; i < state.mesh.points.length; i += 1) {
      const p = state.mesh.points[i];
      const b = state.brushBase[i];
      p.x += b.dx;
      p.y += b.dy;
    }
  }
}

function ensureBrushBase() {
  if (!state.brushBase) {
    state.brushBase = state.mesh.points.map(() => ({ dx: 0, dy: 0 }));
  }
}

function captureBrushDelta(before) {
  ensureBrushBase();
  for (let i = 0; i < state.mesh.points.length; i += 1) {
    const p = state.mesh.points[i];
    const prev = before[i];
    state.brushBase[i].dx += p.x - prev.x;
    state.brushBase[i].dy += p.y - prev.y;
  }
}

function requestRender() {
  state.dirty = true;
  if (state.raf) return;
  state.raf = requestAnimationFrame(draw);
}

function draw() {
  state.raf = 0;
  if (!state.ready || !state.dirty) return;
  state.dirty = false;

  if (state.comparing) {
    viewCtx.putImageData(state.sourceData, 0, 0);
    drawGuideOverlay(false);
    return;
  }

  rebuildFromSlidersAndBrush();
  renderWarpFast(state.sourceData, state.mesh, viewCtx);
  drawGuideOverlay(state.mode === "guide");
}

function drawGuideOverlay(show) {
  if (!show) return;
  const { cx, cy, rx, ry } = state.guide;
  viewCtx.save();
  viewCtx.strokeStyle = "rgba(127, 212, 162, 0.85)";
  viewCtx.lineWidth = Math.max(2, state.width * 0.003);
  viewCtx.setLineDash([8, 6]);
  viewCtx.beginPath();
  viewCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  viewCtx.stroke();

  viewCtx.setLineDash([]);
  viewCtx.fillStyle = "rgba(127, 212, 162, 0.95)";
  const handles = guideHandles();
  for (const h of handles) {
    viewCtx.beginPath();
    viewCtx.arc(h.x, h.y, Math.max(5, state.width * 0.008), 0, Math.PI * 2);
    viewCtx.fill();
  }
  viewCtx.restore();
}

function guideHandles() {
  const { cx, cy, rx, ry } = state.guide;
  return [
    { id: "move", x: cx, y: cy },
    { id: "right", x: cx + rx, y: cy },
    { id: "left", x: cx - rx, y: cy },
    { id: "top", x: cx, y: cy - ry },
    { id: "bottom", x: cx, y: cy + ry },
  ];
}

function canvasPoint(evt) {
  const rect = els.viewCanvas.getBoundingClientRect();
  const scaleX = els.viewCanvas.width / rect.width;
  const scaleY = els.viewCanvas.height / rect.height;
  const clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
  const clientY = evt.touches ? evt.touches[0].clientY : evt.clientY;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

function hitHandle(pt) {
  const threshold = Math.max(14, state.width * 0.025);
  for (const h of guideHandles()) {
    if (Math.hypot(pt.x - h.x, pt.y - h.y) <= threshold) return h.id;
  }
  // inside ellipse => move
  const { cx, cy, rx, ry } = state.guide;
  const nx = (pt.x - cx) / rx;
  const ny = (pt.y - cy) / ry;
  if (nx * nx + ny * ny <= 1) return "move";
  return null;
}

function onPointerDown(evt) {
  if (!state.ready || state.comparing) return;
  evt.preventDefault();
  const pt = canvasPoint(evt);

  if (state.mode === "guide") {
    const hit = hitHandle(pt);
    if (!hit) return;
    state.draggingGuide = { id: hit, start: pt, guide: { ...state.guide } };
    return;
  }

  state.brushing = true;
  state.lastBrush = pt;
  // snapshot positions before stroke segment
  rebuildFromSlidersAndBrush();
}

function onPointerMove(evt) {
  if (!state.ready) return;
  const pt = canvasPoint(evt);

  if (state.draggingGuide) {
    evt.preventDefault();
    const { id, start, guide } = state.draggingGuide;
    const dx = pt.x - start.x;
    const dy = pt.y - start.y;
    if (id === "move") {
      state.guide.cx = clamp(guide.cx + dx, state.guide.rx, state.width - state.guide.rx);
      state.guide.cy = clamp(guide.cy + dy, state.guide.ry, state.height - state.guide.ry);
    } else if (id === "right" || id === "left") {
      const next = Math.abs((id === "right" ? guide.cx + guide.rx + dx : guide.cx - guide.rx + dx) - state.guide.cx);
      state.guide.rx = clamp(next, state.width * 0.08, state.width * 0.48);
    } else if (id === "top" || id === "bottom") {
      const next = Math.abs((id === "bottom" ? guide.cy + guide.ry + dy : guide.cy - guide.ry + dy) - state.guide.cy);
      state.guide.ry = clamp(next, state.height * 0.1, state.height * 0.48);
    }
    state.dirty = true;
    requestRender();
    return;
  }

  if (state.brushing && state.lastBrush && (state.mode === "push" || state.mode === "pinch")) {
    evt.preventDefault();
    const before = state.mesh.points.map((p) => ({ x: p.x, y: p.y }));
    brushWarp(
      state.mesh,
      state.lastBrush.x,
      state.lastBrush.y,
      pt.x,
      pt.y,
          Number(els.brushSize.value),
          Math.min(100, Number(els.brushStrength.value) * 1.45),
          state.mode
        );
    captureBrushDelta(before);
    // After capturing delta into brushBase, rebuild from sliders+brush for consistency
    rebuildFromSlidersAndBrush();
    state.lastBrush = pt;
    state.dirty = true;
    requestRender();
  }
}

function onPointerUp() {
  state.draggingGuide = null;
  state.brushing = false;
  state.lastBrush = null;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function resetAll() {
  if (!state.ready) return;
  els.faceWidth.value = 0;
  els.jaw.value = 0;
  els.cheek.value = 0;
  els.chin.value = 0;
  els.forehead.value = 0;
  syncValueLabels();
  state.brushBase = null;
  state.guide = defaultGuide(state.width, state.height);
  state.comparing = false;
  resetMesh(state.mesh);
  state.dirty = true;
  requestRender();
}

function downloadResult() {
  if (!state.ready) return;
  // export without overlay
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = state.width;
  exportCanvas.height = state.height;
  const exportCtx = exportCanvas.getContext("2d");
  rebuildFromSlidersAndBrush();
  renderWarpFast(state.sourceData, state.mesh, exportCtx);
  const a = document.createElement("a");
  a.download = `yungwak-contour-${Date.now()}.png`;
  a.href = exportCanvas.toDataURL("image/png");
  a.click();
}

// Events
els.fileInput.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  readFile(file);
  e.target.value = "";
});

els.btnSample.addEventListener("click", () => {
  loadFromImage(createSamplePortrait());
  // demo values so effect is obvious
  els.faceWidth.value = 35;
  els.jaw.value = 48;
  els.cheek.value = 22;
  syncValueLabels();
  state.dirty = true;
  requestRender();
});

els.btnReset.addEventListener("click", resetAll);
els.btnDownload.addEventListener("click", downloadResult);

els.btnCompare.addEventListener("pointerdown", () => {
  state.comparing = true;
  state.dirty = true;
  requestRender();
});
els.btnCompare.addEventListener("pointerup", () => {
  state.comparing = false;
  state.dirty = true;
  requestRender();
});
els.btnCompare.addEventListener("pointerleave", () => {
  if (!state.comparing) return;
  state.comparing = false;
  state.dirty = true;
  requestRender();
});

["faceWidth", "jaw", "cheek", "chin", "forehead", "brushSize", "brushStrength"].forEach((id) => {
  els[id].addEventListener("input", () => {
    syncValueLabels();
    state.dirty = true;
    requestRender();
  });
});

document.querySelectorAll(".mode-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".mode-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.mode = tab.dataset.mode;
    state.dirty = true;
    requestRender();
  });
});

els.viewCanvas.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
els.viewCanvas.addEventListener("touchstart", onPointerDown, { passive: false });
window.addEventListener("touchmove", onPointerMove, { passive: false });
window.addEventListener("touchend", onPointerUp);

// Drag & drop onto viewport
const viewport = document.getElementById("viewport");
viewport.addEventListener("dragover", (e) => {
  e.preventDefault();
});
viewport.addEventListener("drop", (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files && e.dataTransfer.files[0];
  readFile(file);
});

syncValueLabels();
setControlsEnabled(false);
