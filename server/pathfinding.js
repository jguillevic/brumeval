// A* sur grille, 8 directions, sans couper les coins.
// Tas binaire et tableaux typés réutilisés d'un appel à l'autre (marqués par génération) :
// la carte du bourg est grande et beaucoup de villageois cherchent leur chemin.
let cap = 0, gScore, came, stamp, closedStamp, gen = 0;
let heapK = new Int32Array(1024), heapF = new Float64Array(1024), heapN = 0;

function ensure(n) {
  if (n <= cap) return;
  cap = n;
  gScore = new Float64Array(n); came = new Int32Array(n); stamp = new Uint32Array(n); closedStamp = new Uint32Array(n);
}
function push(k, f) {
  if (heapN === heapK.length) {
    const k2 = new Int32Array(heapN * 2), f2 = new Float64Array(heapN * 2);
    k2.set(heapK); f2.set(heapF); heapK = k2; heapF = f2;
  }
  let i = heapN++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heapF[p] <= f) break;
    heapK[i] = heapK[p]; heapF[i] = heapF[p]; i = p;
  }
  heapK[i] = k; heapF[i] = f;
}
function pop() {
  const top = heapK[0];
  const k = heapK[--heapN], f = heapF[heapN];
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= heapN) break;
    if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++;
    if (heapF[c] >= f) break;
    heapK[i] = heapK[c]; heapF[i] = heapF[c]; i = c;
  }
  heapK[i] = k; heapF[i] = f;
  return top;
}

export function findPath(world, sx, sy, tx, ty, maxNodes = 15000) {
  sx = Math.floor(sx); sy = Math.floor(sy); tx = Math.floor(tx); ty = Math.floor(ty);
  if (!world.walkable(tx, ty)) return null;
  if (sx === tx && sy === ty) return [];
  const W = world.W;
  ensure(W * world.H);
  if (++gen === 0xffffffff) { stamp.fill(0); closedStamp.fill(0); gen = 1; }
  const h = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  const start = sy * W + sx, goal = ty * W + tx;
  heapN = 0;
  stamp[start] = gen; gScore[start] = 0; came[start] = -1;
  push(start, h(sx, sy));
  let expanded = 0;
  while (heapN && expanded < maxNodes) {
    const ck = pop();
    if (closedStamp[ck] === gen) continue;
    closedStamp[ck] = gen;
    expanded++;
    if (ck === goal) {
      const out = [];
      for (let k = ck; k !== start; k = came[k]) out.push({ x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 });
      return out.reverse();
    }
    const cx = ck % W, cy = (ck - cx) / W, cg = gScore[ck];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (!world.walkable(nx, ny)) continue;
      if (dx && dy && (!world.walkable(cx + dx, cy) || !world.walkable(cx, cy + dy))) continue;
      const nk = ny * W + nx;
      if (closedStamp[nk] === gen) continue;
      const g = cg + (dx && dy ? 1.414 : 1);
      if (stamp[nk] !== gen || g < gScore[nk]) {
        stamp[nk] = gen; gScore[nk] = g; came[nk] = ck;
        push(nk, g + h(nx, ny));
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
