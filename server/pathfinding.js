// A* sur grille, 8 directions, sans couper les coins.
export function findPath(world, sx, sy, tx, ty, maxNodes = 15000) {
  sx = Math.floor(sx); sy = Math.floor(sy); tx = Math.floor(tx); ty = Math.floor(ty);
  if (!world.walkable(tx, ty)) return null;
  if (sx === tx && sy === ty) return [];
  const W = world.W;
  const key = (x, y) => y * W + x;
  const h = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const open = [{ x: sx, y: sy, g: 0, f: h(sx, sy) }];
  const came = new Map();
  const gScore = new Map([[key(sx, sy), 0]]);
  const closed = new Set();
  let expanded = 0;
  while (open.length && expanded < maxNodes) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open[bi];
    open[bi] = open[open.length - 1]; open.pop();
    const ck = key(cur.x, cur.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    expanded++;
    if (cur.x === tx && cur.y === ty) {
      const out = [];
      let k = ck;
      while (k !== key(sx, sy)) { out.push({ x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 }); k = came.get(k); }
      return out.reverse();
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!world.walkable(nx, ny)) continue;
      if (dx && dy && (!world.walkable(cur.x + dx, cur.y) || !world.walkable(cur.x, cur.y + dy))) continue;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      const g = cur.g + (dx && dy ? 1.414 : 1);
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g); came.set(nk, ck);
        open.push({ x: nx, y: ny, g, f: g + h(nx, ny) });
      }
    }
  }
  return null;
}

// Case praticable la plus proche d'un point (utile pour viser une cible).
export function nearestWalkable(world, x, y, radius = 3) {
  const fx = Math.floor(x), fy = Math.floor(y);
  if (world.walkable(fx, fy)) return { x: fx, y: fy };
  for (let r = 1; r <= radius; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (world.walkable(fx + dx, fy + dy)) return { x: fx + dx, y: fy + dy };
  }
  return null;
}
