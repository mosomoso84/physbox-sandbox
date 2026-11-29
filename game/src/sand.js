// Physbox cellular sand: powders, liquids, fire chain-reactions, acid, explosions.

const CELL = 4; // pixel size of one sand cell

// Material ids — these double as the tool/paint keys used across the game.
const EMPTY = 0, SAND = 1, WATER = 2, STONE = 3, WOOD = 4, FIRE = 5, ACID = 6, OIL = 7, ICE = 8, SMOKE = 9;

// Display metadata per material (name shown in the HUD, RGB fill colour).
const MAT = {
  [EMPTY]: { name: 'Eraser', color: null },
  [SAND]:  { name: 'Sand',   color: [214, 178, 92] },
  [WATER]: { name: 'Water',  color: [52, 118, 196] },
  [STONE]: { name: 'Stone',  color: [120, 126, 134] },
  [WOOD]:  { name: 'Wood',   color: [128, 88, 46] },
  [FIRE]:  { name: 'Fire',   color: [255, 150, 45] },
  [ACID]:  { name: 'Acid',   color: [112, 216, 84] },
  [OIL]:   { name: 'Oil',    color: [64, 58, 52] },
  [ICE]:   { name: 'Ice',    color: [158, 208, 238] },
  [SMOKE]: { name: 'Smoke',  color: [90, 92, 96] },
};

// Material behaviour classes.
const POWDER = new Set([SAND]);
const LIQUID = new Set([WATER, ACID, OIL]);
const SOLID  = new Set([STONE, WOOD, ICE]);
// Flammable materials -> burn duration in steps.
const FLAMM = { [WOOD]: 60, [OIL]: 14 };

class SandWorld {
  constructor(gw, gh) {
    this.gw = gw; this.gh = gh;
    this.g = new Uint8Array(gw * gh);    // material id per cell
    this.life = new Uint8Array(gw * gh); // countdown for FIRE / SMOKE
    this.flip = 0;                       // scan-direction parity, toggled per step
  }

  idx(x, y) { return y * this.gw + x; }

  // Reads outside the grid return STONE so nothing leaks past the walls.
  at(x, y) { return (x < 0 || y < 0 || x >= this.gw || y >= this.gh) ? STONE : this.g[y * this.gw + x]; }

  // Writes a material and seeds its lifetime (fire burns 20-35 steps, smoke lasts 60).
  set(x, y, m) {
    if (x >= 0 && y >= 0 && x < this.gw && y < this.gh) {
      this.g[y * this.gw + x] = m;
      this.life[y * this.gw + x] = m === FIRE ? 20 + (Math.random() * 15 | 0) : m === SMOKE ? 60 : 0;
    }
  }

  // Swaps both material and lifetime so fire/smoke state travels with the cell.
  swap(a, b) {
    const g = this.g, l = this.life;
    const t = g[a]; g[a] = g[b]; g[b] = t;
    const u = l[a]; l[a] = l[b]; l[b] = u;
  }

  // Paint a disc of `mat` at (cx,cy) radius r. Powders paint sparsely so
  // brush strokes look granular; liquids drop out 15% of cells.
  paint(cx, cy, mat, r) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) continue;
      if (mat === EMPTY || this.at(x, y) === EMPTY || (POWDER.has(mat) && Math.random() < 0.5)) {
        if (Math.random() < (LIQUID.has(mat) || POWDER.has(mat) ? 0.85 : 1)) this.set(x, y, mat);
      }
    }
  }

  // Clear a disc of cells (used by bullets and rockets ploughing through).
  dig(cx, cy, r) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r) {
        const x = cx + dx, y = cy + dy;
        if (x > 0 && y > 0 && x < this.gw - 1 && y < this.gh - 1) this.set(x, y, EMPTY);
      }
    }
  }

  // "Solid" from the rigid-body point of view: static materials plus sand piles.
  solid(cx, cy) { const m = this.at(cx, cy); return SOLID.has(m) || m === SAND; }

  // Average fluid density in a 3x3 window, for buoyancy/drag on bodies.
  fluidDensity(cx, cy) {
    let d = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const m = this.at(cx + dx, cy + dy);
      if (m === WATER) d += 1.0;
      else if (m === ACID) d += 1.2;
      else if (m === OIL) d += 0.7;
    }
    return d / 9;
  }

  // One cellular-automaton step. Bottom-up scan; alternate rows scan
  // left-to-right / right-to-left (parity flips each step) to avoid bias.
  step() {
    const { gw, gh, g } = this;
    this.flip ^= 1;
    for (let y = gh - 1; y >= 0; y--) {
      const ltr = (y & 1) === this.flip;
      for (let i = 0; i < gw; i++) {
        const x = ltr ? i : gw - 1 - i;
        const p = y * gw + x;
        const m = g[p];
        if (m === EMPTY) continue;

        if (POWDER.has(m)) {
          // Sand: fall straight down, swap into liquids, else slide diagonally.
          const d = p + gw;
          if (g[d] === EMPTY) { this.swap(p, d); continue; }
          if (LIQUID.has(g[d])) { this.swap(p, d); continue; }
          const sx = Math.random() < 0.5 ? 1 : -1;
          for (const s of [sx, -sx]) {
            const dd = d + s;
            if (x + s >= 0 && x + s < gw && (g[dd] === EMPTY || LIQUID.has(g[dd]))) { this.swap(p, dd); break; }
          }
        } else if (LIQUID.has(m)) {
          // Liquids: fall, then diagonal, then a slow sideways creep.
          const d = p + gw;
          if (g[d] === EMPTY) { this.swap(p, d); continue; }
          const sx = Math.random() < 0.5 ? 1 : -1;
          let moved = false;
          for (const s of [sx, -sx]) {
            const dd = d + s;
            if (x + s >= 0 && x + s < gw && g[dd] === EMPTY) { this.swap(p, dd); moved = true; break; }
          }
          if (!moved) {
            const s = Math.random() < 0.5 ? 1 : -1;
            const dd = p + s;
            if (x + s >= 0 && x + s < gw && g[dd] === EMPTY && Math.random() < 0.7) this.swap(p, dd);
          }
        } else if (m === FIRE) {
          // Fire: countdown, ignite flammable neighbours, quench in water,
          // melt ice, occasionally leap upward.
          if (--this.life[p] <= 0) { if (Math.random() < 0.4) g[p] = SMOKE; else g[p] = EMPTY; continue; }
          for (let k = 0; k < 4; k++) {
            const nx = x + (k & 1 ? (k === 1 ? 1 : -1) : 0), ny = y + (k & 1 ? 0 : (k === 2 ? -1 : 1));
            const q = this.idx(nx, ny), nm = g[q];
            if (FLAMM[nm] !== undefined && Math.random() < (nm === OIL ? 0.8 : 0.12)) { g[q] = FIRE; this.life[q] = FLAMM[nm]; }
            else if (nm === WATER && Math.random() < 0.3) { g[q] = SMOKE; this.life[q] = 50; g[p] = WATER; this.life[p] = 0; }
            else if (nm === ICE && Math.random() < 0.06) g[q] = WATER;
          }
          if (Math.random() < 0.35) { const up = p - gw; if (y > 0 && g[up] === EMPTY) { g[up] = FIRE; this.life[up] = 6; g[p] = EMPTY; } }
        } else if (m === SMOKE) {
          // Smoke: rises, fades on countdown.
          if (--this.life[p] <= 0) { g[p] = EMPTY; continue; }
          const up = p - gw;
          if (y > 0 && g[up] === EMPTY && Math.random() < 0.7) this.swap(p, up);
        } else if (m === ACID) {
          // Acid: dissolves adjacent solids (sometimes leaving more acid),
          // then flows like a liquid.
          let gone = false;
          for (let k = 0; k < 4 && !gone; k++) {
            const nx = x + (k & 1 ? (k === 1 ? 1 : -1) : 0), ny = y + (k & 1 ? 0 : (k === 2 ? -1 : 1));
            const q = this.idx(nx, ny), nm = g[q];
            if (SOLID.has(nm) && Math.random() < 0.10) { g[q] = Math.random() < 0.3 ? ACID : EMPTY; gone = true; }
          }
          if (gone) { if (Math.random() < 0.5) g[p] = EMPTY; continue; }
          const d = p + gw;
          if (g[d] === EMPTY) { this.swap(p, d); continue; }
          const s = Math.random() < 0.5 ? 1 : -1, dd = d + s;
          if (x + s >= 0 && x + s < gw && g[dd] === EMPTY) this.swap(p, dd);
        }
      }
    }
  }

  // Blast a disc (px,py in cells): stone/ice resist, everything else is
  // cleared or set alight with probability scaled by distance.
  explode(px, py, rad, power) {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const d2 = dx * dx + dy * dy; if (d2 > rad * rad) continue;
      const x = px + dx, y = py + dy, p = this.idx(x, y);
      if (x <= 0 || y <= 0 || x >= this.gw - 1 || y >= this.gh - 1) continue;
      const m = this.g[p]; if (m === EMPTY) continue;
      const f = 1 - Math.sqrt(d2) / rad;
      if (m === STONE || m === ICE) { if (Math.random() < f * power * 0.7) this.set(x, y, EMPTY); }
      else if (Math.random() < f * power) { this.set(x, y, Math.random() < 0.25 ? FIRE : EMPTY); }
    }
  }

  // Terrain filler: sand dunes with a stone floor strip at the bottom.
  randomize() {
    const { gw, gh } = this;
    for (let x = 0; x < gw; x++) {
      for (let y = gh - 6; y < gh; y++) if (Math.random() < 0.55) this.set(x, y, SAND);
      for (let y = gh - 2; y < gh; y++) this.set(x, y, STONE);
    }
    let h = 0;
    for (let x = 0; x < gw; x++) {
      h += (Math.random() - 0.5) * 3;
      h = Math.max(gh - 40, Math.min(gh - 8, h));
      for (let y = h | 0; y < gh - 2; y++) if (Math.random() < 0.8) this.set(x, y, Math.random() < 0.15 ? WOOD : SAND);
    }
  }
}
