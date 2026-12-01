/**
 * Mesh warp for under-clothing body volume.
 * Expands silhouette regions outward relative to a torso guide.
 */

const COLS = 48;
const ROWS = 72;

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
 * guide: torso box { cx, cy, hw, hh } center + half width/height
 * params: 0..100 volume amounts
 */
export function applyVolume(mesh, guide, params) {
  resetMesh(mesh);
  const { cx, cy, hw, hh } = guide;
  const bust = (params.bust || 0) / 100;
  const waist = (params.waist || 0) / 100;
  const hip = (params.hip || 0) / 100;
  const thigh = (params.thigh || 0) / 100;
  const overall = (params.overall || 0) / 100;

  for (const p of mesh.points) {
    let dx = 0;
    let dy = 0;
    const relX = p.ox - cx;
    const relY = p.oy - cy;
    const side = Math.sign(relX) || 1;
    const absX = Math.abs(relX);

    // Normalized body coords: y -1 top .. +1 bottom of torso guide
    const ny = relY / Math.max(hh, 1);

    // Bust volume — upper torso, outward + slight lift
    if (bust > 0) {
      const left = falloff(relX + hw * 0.38, relY + hh * 0.42, hw * 0.55, hh * 0.38);
      const right = falloff(relX - hw * 0.38, relY + hh * 0.42, hw * 0.55, hh * 0.38);
      const w = Math.max(left, right);
      dx += side * bust * hw * 0.42 * w;
      dy -= bust * hh * 0.06 * w;
    }

    // Waist cinch — mid torso inward for hourglass contrast
    if (waist > 0) {
      const w = falloff(relX, relY - hh * 0.05, hw * 1.05, hh * 0.28);
      dx -= side * waist * hw * 0.22 * w;
    }

    // Hip volume — lower torso outward
    if (hip > 0) {
      const w = falloff(relX, relY - hh * 0.55, hw * 1.15, hh * 0.42);
      const lower = Math.max(0, Math.min(1, (ny + 0.15) / 0.9));
      dx += side * hip * hw * 0.4 * w * (0.4 + lower);
      dy += hip * hh * 0.04 * w * lower;
    }

    // Thigh volume — below hip line
    if (thigh > 0) {
      const w = falloff(relX, relY - hh * 1.05, hw * 0.95, hh * 0.55);
      dx += side * thigh * hw * 0.28 * w;
    }

    // Overall silhouette soft expand across torso
    if (overall > 0) {
      const w = falloff(relX, relY, hw * 1.2, hh * 1.15);
      const edge = Math.min(1, absX / Math.max(hw * 0.35, 1));
      dx += side * overall * hw * 0.18 * w * edge;
    }

    p.x = p.ox + dx;
    p.y = p.oy + dy;
  }
}

/** Freehand: inflate radially or push along drag */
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
    if (dist > radius) continue;
    const w = (1 - dist / radius) ** 2;

    if (mode === "inflate") {
      if (dist < 0.5) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      p.x += nx * amount * radius * 0.22 * w;
      p.y += ny * amount * radius * 0.22 * w;
    } else if (mode === "push") {
      p.x += vx * amount * w;
      p.y += vy * amount * w;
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

      const [sr, sg, sb, sa] = sampleBilinear(src, sw, sh, x - (mx - ox), y - (my - oy));
      const di = (y * width + x) * 4;
      dst[di] = sr;
      dst[di + 1] = sg;
      dst[di + 2] = sb;
      dst[di + 3] = sa;
    }
  }

  outCtx.putImageData(out, 0, 0);
}
