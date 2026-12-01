import {
  createMesh,
  resetMesh,
  applyVolume,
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
  bust: document.getElementById("bust"),
  waist: document.getElementById("waist"),
  hip: document.getElementById("hip"),
  thigh: document.getElementById("thigh"),
  overall: document.getElementById("overall"),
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
  guide: { cx: 0, cy: 0, hw: 0, hh: 0 },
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

const SLIDER_IDS = ["bust", "waist", "hip", "thigh", "overall", "brushSize", "brushStrength"];

function setControlsEnabled(on) {
  [...SLIDER_IDS.map((id) => els[id]), els.btnReset, els.btnDownload, els.btnCompare].forEach((el) => {
    el.disabled = !on;
  });
}

function syncValueLabels() {
  document.querySelectorAll(".value[data-for]").forEach((node) => {
    const input = document.getElementById(node.getAttribute("data-for"));
    if (input) node.textContent = input.value;
  });
}

function paramsFromSliders() {
  return {
    bust: Number(els.bust.value),
    waist: Number(els.waist.value),
    hip: Number(els.hip.value),
    thigh: Number(els.thigh.value),
    overall: Number(els.overall.value),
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
    cy: height * 0.52,
    hw: width * 0.18,
    hh: height * 0.28,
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

  els.bust.value = 0;
  els.waist.value = 0;
  els.hip.value = 0;
  els.thigh.value = 0;
  els.overall.value = 0;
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

/** Clothed figure sample so volume under clothing is visible */
function createSamplePortrait() {
  const w = 640;
  const h = 960;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#24302a");
  bg.addColorStop(0.5, "#161c19");
  bg.addColorStop(1, "#0d1210");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.35, 20, w * 0.5, h * 0.45, 380);
  glow.addColorStop(0, "rgba(180, 200, 170, 0.2)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const skin = "#d7b394";
  const dress = "#5f7d6a";
  const dressDark = "#3f5648";

  // Legs / shoes
  ctx.fillStyle = "#2a2420";
  ctx.fillRect(cx - 48, h * 0.78, 36, h * 0.18);
  ctx.fillRect(cx + 12, h * 0.78, 36, h * 0.18);

  // Dress body — intentionally flat silhouette so volume adds read clearly
  ctx.fillStyle = dress;
  ctx.beginPath();
  ctx.moveTo(cx - 70, h * 0.28);
  ctx.quadraticCurveTo(cx - 95, h * 0.42, cx - 78, h * 0.52);
  ctx.quadraticCurveTo(cx - 100, h * 0.62, cx - 88, h * 0.78);
  ctx.lineTo(cx + 88, h * 0.78);
  ctx.quadraticCurveTo(cx + 100, h * 0.62, cx + 78, h * 0.52);
  ctx.quadraticCurveTo(cx + 95, h * 0.42, cx + 70, h * 0.28);
  ctx.closePath();
  ctx.fill();

  // Neckline shadow
  ctx.fillStyle = dressDark;
  ctx.beginPath();
  ctx.moveTo(cx - 55, h * 0.3);
  ctx.quadraticCurveTo(cx, h * 0.36, cx + 55, h * 0.3);
  ctx.lineTo(cx + 70, h * 0.28);
  ctx.lineTo(cx - 70, h * 0.28);
  ctx.closePath();
  ctx.fill();

  // Soft fabric folds
  ctx.strokeStyle = "rgba(20, 30, 24, 0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 20, h * 0.34);
  ctx.quadraticCurveTo(cx - 35, h * 0.5, cx - 18, h * 0.7);
  ctx.moveTo(cx + 22, h * 0.35);
  ctx.quadraticCurveTo(cx + 38, h * 0.52, cx + 20, h * 0.72);
  ctx.stroke();

  // Arms
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(cx - 92, h * 0.48, 18, 70, 0.15, 0, Math.PI * 2);
  ctx.ellipse(cx + 92, h * 0.48, 18, 70, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Neck + head
  ctx.fillStyle = skin;
  ctx.fillRect(cx - 18, h * 0.2, 36, 55);
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.16, 48, 58, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = "#1b1714";
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.13, 54, 58, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.fill();

  // Belt line hint
  ctx.strokeStyle = "rgba(250, 240, 220, 0.2)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 72, h * 0.52);
  ctx.quadraticCurveTo(cx, h * 0.54, cx + 72, h * 0.52);
  ctx.stroke();

  return c;
}

function rebuildFromSlidersAndBrush() {
  if (!state.mesh) return;
  applyVolume(state.mesh, state.guide, paramsFromSliders());
  if (state.brushBase) {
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
    return;
  }

  rebuildFromSlidersAndBrush();
  renderWarpFast(state.sourceData, state.mesh, viewCtx);
  drawGuideOverlay(state.mode === "guide");
}

function drawGuideOverlay(show) {
  if (!show) return;
  const { cx, cy, hw, hh } = state.guide;
  viewCtx.save();
  viewCtx.strokeStyle = "rgba(127, 212, 162, 0.85)";
  viewCtx.lineWidth = Math.max(2, state.width * 0.003);
  viewCtx.setLineDash([8, 6]);
  // Torso rounded rect
  const x = cx - hw;
  const y = cy - hh;
  const r = Math.min(hw, hh) * 0.35;
  roundRect(viewCtx, x, y, hw * 2, hh * 2, r);
  viewCtx.stroke();

  // Zone labels
  viewCtx.setLineDash([]);
  viewCtx.fillStyle = "rgba(127, 212, 162, 0.75)";
  viewCtx.font = `${Math.max(11, state.width * 0.022)}px "Noto Sans KR", sans-serif`;
  viewCtx.textAlign = "center";
  viewCtx.fillText("가슴", cx, cy - hh * 0.55);
  viewCtx.fillText("허리", cx, cy + hh * 0.05);
  viewCtx.fillText("힙", cx, cy + hh * 0.62);

  viewCtx.fillStyle = "rgba(127, 212, 162, 0.95)";
  for (const h of guideHandles()) {
    viewCtx.beginPath();
    viewCtx.arc(h.x, h.y, Math.max(5, state.width * 0.008), 0, Math.PI * 2);
    viewCtx.fill();
  }
  viewCtx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function guideHandles() {
  const { cx, cy, hw, hh } = state.guide;
  return [
    { id: "move", x: cx, y: cy },
    { id: "right", x: cx + hw, y: cy },
    { id: "left", x: cx - hw, y: cy },
    { id: "top", x: cx, y: cy - hh },
    { id: "bottom", x: cx, y: cy + hh },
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
  const { cx, cy, hw, hh } = state.guide;
  if (Math.abs(pt.x - cx) <= hw && Math.abs(pt.y - cy) <= hh) return "move";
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
      state.guide.cx = clamp(guide.cx + dx, state.guide.hw, state.width - state.guide.hw);
      state.guide.cy = clamp(guide.cy + dy, state.guide.hh, state.height - state.guide.hh);
    } else if (id === "right" || id === "left") {
      const edge = id === "right" ? guide.cx + guide.hw + dx : guide.cx - guide.hw + dx;
      state.guide.hw = clamp(Math.abs(edge - state.guide.cx), state.width * 0.06, state.width * 0.4);
    } else if (id === "top" || id === "bottom") {
      const edge = id === "bottom" ? guide.cy + guide.hh + dy : guide.cy - guide.hh + dy;
      state.guide.hh = clamp(Math.abs(edge - state.guide.cy), state.height * 0.08, state.height * 0.45);
    }
    requestRender();
    return;
  }

  if (state.brushing && state.lastBrush && (state.mode === "inflate" || state.mode === "push")) {
    evt.preventDefault();
    const before = state.mesh.points.map((p) => ({ x: p.x, y: p.y }));
    brushWarp(
      state.mesh,
      state.lastBrush.x,
      state.lastBrush.y,
      pt.x,
      pt.y,
      Number(els.brushSize.value),
      Math.min(100, Number(els.brushStrength.value) * 1.35),
      state.mode
    );
    captureBrushDelta(before);
    rebuildFromSlidersAndBrush();
    state.lastBrush = pt;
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
  els.bust.value = 0;
  els.waist.value = 0;
  els.hip.value = 0;
  els.thigh.value = 0;
  els.overall.value = 0;
  syncValueLabels();
  state.brushBase = null;
  state.guide = defaultGuide(state.width, state.height);
  state.comparing = false;
  resetMesh(state.mesh);
  requestRender();
}

function downloadResult() {
  if (!state.ready) return;
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = state.width;
  exportCanvas.height = state.height;
  const exportCtx = exportCanvas.getContext("2d");
  rebuildFromSlidersAndBrush();
  renderWarpFast(state.sourceData, state.mesh, exportCtx);
  const a = document.createElement("a");
  a.download = `yungwak-volume-${Date.now()}.png`;
  a.href = exportCanvas.toDataURL("image/png");
  a.click();
}

els.fileInput.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  readFile(file);
  e.target.value = "";
});

els.btnSample.addEventListener("click", () => {
  loadFromImage(createSamplePortrait());
  els.bust.value = 42;
  els.waist.value = 28;
  els.hip.value = 36;
  syncValueLabels();
  requestRender();
});

els.btnReset.addEventListener("click", resetAll);
els.btnDownload.addEventListener("click", downloadResult);

els.btnCompare.addEventListener("pointerdown", () => {
  state.comparing = true;
  requestRender();
});
els.btnCompare.addEventListener("pointerup", () => {
  state.comparing = false;
  requestRender();
});
els.btnCompare.addEventListener("pointerleave", () => {
  if (!state.comparing) return;
  state.comparing = false;
  requestRender();
});

SLIDER_IDS.forEach((id) => {
  els[id].addEventListener("input", () => {
    syncValueLabels();
    requestRender();
  });
});

document.querySelectorAll(".mode-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".mode-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.mode = tab.dataset.mode;
    requestRender();
  });
});

els.viewCanvas.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
els.viewCanvas.addEventListener("touchstart", onPointerDown, { passive: false });
window.addEventListener("touchmove", onPointerMove, { passive: false });
window.addEventListener("touchend", onPointerUp);

const viewport = document.getElementById("viewport");
viewport.addEventListener("dragover", (e) => e.preventDefault());
viewport.addEventListener("drop", (e) => {
  e.preventDefault();
  readFile(e.dataTransfer.files && e.dataTransfer.files[0]);
});

syncValueLabels();
setControlsEnabled(false);
