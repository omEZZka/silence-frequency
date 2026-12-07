export function resolveCircle(pos, r, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.off) continue;
    if (pos.x + r < c.x0 || pos.x - r > c.x1 || pos.z + r < c.z0 || pos.z - r > c.z1) continue;
    const dx0 = pos.x - c.x0;
    const dx1 = c.x1 - pos.x;
    const dz0 = pos.z - c.z0;
    const dz1 = c.z1 - pos.z;
    const mx = Math.min(dx0, dx1);
    const mz = Math.min(dz0, dz1);
    if (mx < mz) pos.x = dx0 < dx1 ? c.x0 - r : c.x1 + r;
    else pos.z = dz0 < dz1 ? c.z0 - r : c.z1 + r;
  }
}

export function segmentHit(ax, az, bx, bz, colliders, y = 1.5) {
  let best = 1;
  const dx = bx - ax;
  const dz = bz - az;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.off || c.h < y) continue;
    let t0 = 0;
    let t1 = best;
    if (Math.abs(dx) < 1e-9) {
      if (ax < c.x0 || ax > c.x1) continue;
    } else {
      let a = (c.x0 - ax) / dx;
      let b = (c.x1 - ax) / dx;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) continue;
    }
    if (Math.abs(dz) < 1e-9) {
      if (az < c.z0 || az > c.z1) continue;
    } else {
      let a = (c.z0 - az) / dz;
      let b = (c.z1 - az) / dz;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) continue;
    }
    if (t0 < best) best = t0;
  }
  return best;
}

export function camClip(tx, ty, tz, cx, cy, cz, colliders) {
  const dx = cx - tx;
  const dy = cy - ty;
  const dz = cz - tz;
  const len = Math.hypot(dx, dy, dz);
  const steps = Math.max(2, Math.ceil(len / 0.4));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const x = tx + dx * t;
    const y = ty + dy * t;
    const z = tz + dz * t;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.off || c.h < y || c.noCam) continue;
      if (x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3) return Math.max(0.12, (s - 1) / steps);
    }
  }
  return 1;
}

export const angleDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};
