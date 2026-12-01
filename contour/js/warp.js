/**
 * Mesh-based facial contour warp.
 * Source image is sampled through a displaced grid.
 */

const COLS = 48;
const ROWS = 64;

export function createMesh(width, height) {
  const points = [];
  for (let y = 0; y <= ROWS; y += 1) {
    for (let x = 0; x <= COLS; x += 1) {
      const u = x / COLS;
      const v = y / ROWS;
      points.push({
        x: u * width,
        y: v * height,
        ox: u * width,
        oy: v * height,
        u,
        v,
      });
    }
  }
  return { cols: COLS, rows: ROWS, width, height, points };
}

export function resetMesh(mesh) {
  for (const p of mesh.points) {
    p.x = p.ox;
    p.y = p.oy;
  }
}

function falloff(dx, dy, rx, ry) {
  const nx = dx / Math.max(rx, 1);
  const ny = dy / Math.max(ry, 1);
  const d = nx * nx + ny * ny;
  if (d >= 1) return 0;
  const t = 1 - d;
  return t * t;
}

/**
 * Apply slider-based contour deformations relative to a face guide ellipse.
 * guide: { cx, cy, rx, ry } in image pixels
 * params: 0..100
 */
export function applyContour(mesh, guide, params) {
  resetMesh(mesh);
  const { cx, cy, rx, ry } = guide;
  const face = (params.faceWidth || 0) / 100;
  const jaw = (params.jaw || 0) / 100;
  const cheek = (params.cheek || 0) / 100;
  const chin = (params.chin || 0) / 100;
  const forehead = (params.forehead || 0) / 100;

  for (const p of mesh.points) {
    let dx = 0;
    let dy = 0;
    const relX = p.ox - cx;
    const relY = p.oy - cy;
    const side = Math.sign(relX) || 1;

    // Face width — pull mid-face cheeks inward
    if (face > 0) {
      const w = falloff(relX, relY + ry * 0.05, rx * 1.05, ry * 0.55);
      dx -= side * face * rx * 0.22 * w;
    }

    // Jaw / V-line — pull lower outer corners inward & slightly up
    if (jaw > 0) {
      const jy = relY - ry * 0.35;
      const w = falloff(relX, jy, rx * 1.15, ry * 0.55);
      const lower = Math.max(0, (relY + ry * 0.1) / (ry * 1.1));
      dx -= side * jaw * rx * 0.28 * w * (0.35 + lower);
      dy -= jaw * ry * 0.06 * w * lower;
    }

    // Cheeks — gentle vertical lift + slight inward
    if (cheek > 0) {
      const w = falloff(relX, relY + ry * 0.08, rx * 0.95, ry * 0.42);
      dx -= side * cheek * rx * 0.1 * w;
      dy -= cheek * ry * 0.08 * w;
    }

    // Chin — narrow & lift tip
    if (chin > 0) {
      const w = falloff(relX, relY - ry * 0.72, rx * 0.55, ry * 0.38);
      dx -= side * chin * rx * 0.16 * w;
      dy -= chin * ry * 0.12 * w;
    }

    // Forehead — soft compress from top
    if (forehead > 0) {
      const w = falloff(relX, relY + ry * 0.7, rx * 0.9, ry * 0.45);
      dy += forehead * ry * 0.1 * w;
      dx -= side * forehead * rx * 0.04 * w;
    }

    p.x = p.ox + dx;
    p.y = p.oy + dy;
  }
}

/** Freehand brush: push along drag direction or pinch toward center */
export function brushWarp(mesh, x0, y0, x1, y1, radius, strength, mode) {
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const vx = x1 - x0;
  const vy = y1 - y0;
  const amount = strength / 100;

  for (const p of mesh.points) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const dist = Math.hypot(dx, dy);
    if (dist > radius || dist < 0.001) continue;
    const w = (1 - dist / radius) ** 2;

    if (mode === "push") {
      p.x += vx * amount * w;
      p.y += vy * amount * w;
    } else if (mode === "pinch") {
      p.x -= dx * amount * 0.35 * w;
      p.y -= dy * amount * 0.35 * w;
    }
  }
}

function sampleBilinear(src, sw, sh, x, y) {
  if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) {
    const cx = Math.max(0, Math.min(sw - 1, Math.floor(x)));
    const cy = Math.max(0, Math.min(sh - 1, Math.floor(y)));
    const i = (cy * sw + cx) * 4;
    return [src[i], src[i + 1], src[i + 2], src[i + 3]];
  }

  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const fx = x - x0;
  const fy = y - y0;

  const i00 = (y0 * sw + x0) * 4;
  const i10 = (y0 * sw + x1) * 4;
  const i01 = (y1 * sw + x0) * 4;
  const i11 = (y1 * sw + x1) * 4;

  return [
    src[i00] * (1 - fx) * (1 - fy) + src[i10] * fx * (1 - fy) + src[i01] * (1 - fx) * fy + src[i11] * fx * fy,
    src[i00 + 1] * (1 - fx) * (1 - fy) + src[i10 + 1] * fx * (1 - fy) + src[i01 + 1] * (1 - fx) * fy + src[i11 + 1] * fx * fy,
    src[i00 + 2] * (1 - fx) * (1 - fy) + src[i10 + 2] * fx * (1 - fy) + src[i01 + 2] * (1 - fx) * fy + src[i11 + 2] * fx * fy,
    src[i00 + 3] * (1 - fx) * (1 - fy) + src[i10 + 3] * fx * (1 - fy) + src[i01 + 3] * (1 - fx) * fy + src[i11 + 3] * fx * fy,
  ];
}

/** Destination-grid sampling through displaced mesh */
export function renderWarpFast(sourceData, mesh, outCtx) {
  const { width, height, cols, rows, points } = mesh;
  const out = outCtx.createImageData(width, height);
  const dst = out.data;
  const src = sourceData.data;
  const sw = sourceData.width;
  const sh = sourceData.height;
  const idx = (c, r) => r * (cols + 1) + c;

  for (let y = 0; y < height; y += 1) {
    const v = y / height;
    const rf = v * rows;
    const r0 = Math.min(rows - 1, Math.floor(rf));
    const r1 = Math.min(rows, r0 + 1);
    const fr = rf - r0;

    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const cf = u * cols;
      const c0 = Math.min(cols - 1, Math.floor(cf));
      const c1 = Math.min(cols, c0 + 1);
      const fc = cf - c0;

      const p00 = points[idx(c0, r0)];
      const p10 = points[idx(c1, r0)];
      const p01 = points[idx(c0, r1)];
      const p11 = points[idx(c1, r1)];

      const mx =
        (1 - fc) * (1 - fr) * p00.x +
        fc * (1 - fr) * p10.x +
        (1 - fc) * fr * p01.x +
        fc * fr * p11.x;
      const my =
        (1 - fc) * (1 - fr) * p00.y +
        fc * (1 - fr) * p10.y +
        (1 - fc) * fr * p01.y +
        fc * fr * p11.y;

      // displacement from original grid position
      const ox =
        (1 - fc) * (1 - fr) * p00.ox +
        fc * (1 - fr) * p10.ox +
        (1 - fc) * fr * p01.ox +
        fc * fr * p11.ox;
      const oy =
        (1 - fc) * (1 - fr) * p00.oy +
        fc * (1 - fr) * p10.oy +
        (1 - fc) * fr * p01.oy +
        fc * fr * p11.oy;

      const sampleX = x - (mx - ox);
      const sampleY = y - (my - oy);
      const [sr, sg, sb, sa] = sampleBilinear(src, sw, sh, sampleX, sampleY);
      const di = (y * width + x) * 4;
      dst[di] = sr;
      dst[di + 1] = sg;
      dst[di + 2] = sb;
      dst[di + 3] = sa;
    }
  }

  outCtx.putImageData(out, 0, 0);
}
