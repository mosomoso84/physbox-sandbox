// Physbox rigid bodies: circles + oriented boxes, sequential-impulse solver,
// distance/pin joints, wheel motors, buoyancy, sand-field contacts.

class Body {
  constructor(o) {
    Object.assign(this, o);
    this.vx = 0; this.vy = 0; this.va = 0;
    this.ang = o.ang || 0;
    this.restitution = o.restitution ?? 0.15;
    this.friction = o.friction ?? 0.6;
    this.gravScale = o.gravScale ?? 1; // balloons use a negative scale
    this.kind = o.kind || 'box';       // gameplay tag (crate, wheel, rocket...)
    this.alive = true; this.flash = 0; this.hp = o.hp ?? 100;
    // Area and moment of inertia from the shape (2D disc / rectangle formulas).
    if (this.type === 'circle') { this.area = Math.PI * o.r * o.r; this.I = 0.5 * this.area * o.r * o.r; }
    else { this.area = 4 * o.hw * o.hh; this.I = this.area * (o.hw * o.hw + o.hh * o.hh) / 3; }
    this.mass = this.static ? 0 : this.area * (o.density ?? 1) * 0.01;
    this.invMass = this.static ? 0 : 1 / this.mass;
    this.invI = this.static ? 0 : 1 / this.I;
  }
  normal() { return Math.cos(this.ang); }
  // World-space corners of the oriented box.
  corners() {
    const c = Math.cos(this.ang), s = Math.sin(this.ang), hw = this.hw, hh = this.hh;
    return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [this.x + x * c - y * s, this.y + x * s + y * c]);
  }
}

const dot = (a, b, c, d) => a * c + b * d;

// Dispatch by shape pair; returns contacts [{x,y,nx,ny,depth}] with the
// normal pointing from a towards b, or null when not overlapping.
function collide(a, b) {
  if (a.type === 'circle' && b.type === 'circle') return circleCircle(a, b);
  if (a.type === 'box' && b.type === 'box') return boxBox(a, b);
  // Mixed: solve as circle-vs-box, then flip the normal if a was the box.
  const [c, bx] = a.type === 'circle' ? [a, b] : [b, a];
  const cs = satCircleBox(c, bx);
  if (!cs) return null;
  if (a.type !== 'circle') cs.forEach(k => { k.nx = -k.nx; k.ny = -k.ny; });
  return cs;
}

function circleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, r = a.r + b.r, d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  const d = Math.sqrt(d2) || 0.0001, nx = dx / d, ny = dy / d;
  return [{ x: a.x + nx * (a.r - (r - d) / 2), y: a.y + ny * (a.r - (r - d) / 2), nx, ny, depth: r - d }];
}

// Circle vs oriented box via the box's local frame (clamped closest point).
function satCircleBox(c, bx) {
  const cos = Math.cos(bx.ang), sin = Math.sin(bx.ang);
  const lx = dot(c.x - bx.x, c.y - bx.y, cos, sin), ly = dot(c.x - bx.x, c.y - bx.y, -sin, cos);
  const cx = Math.max(-bx.hw, Math.min(bx.hw, lx)), cy = Math.max(-bx.hh, Math.min(bx.hh, ly));
  let nx, ny, d2;
  if (cx === lx && cy === ly) { // circle centre inside the box: exit via nearest face
    const px = bx.hw - Math.abs(lx), py = bx.hh - Math.abs(ly);
    if (px < py) { nx = Math.sign(lx) || 1; ny = 0; d2 = px + Math.sqrt(Math.max(0, c.r * c.r - ly * ly)); }
    else { nx = 0; ny = Math.sign(ly) || 1; d2 = py + Math.sqrt(Math.max(0, c.r * c.r - lx * lx)); }
    const wx = bx.x + (lx + (nx * c.r)) * cos - (ly + (ny * c.r)) * sin, wy = bx.y + (lx + (nx * c.r)) * sin + (ly + (ny * c.r)) * cos;
    const ddx = wx - c.x, ddy = wy - c.y, dd = Math.hypot(ddx, ddy) || 1;
    return [{ x: c.x + ddx / dd * c.r, y: c.y + ddy / dd * c.r, nx: -ddx / dd, ny: -ddy / dd, depth: c.r + (Math.min(px, py)) }];
  }
  const dx = lx - cx, dy = ly - cy; d2 = dx * dx + dy * dy;
  if (d2 >= c.r * c.r) return null;
  const d = Math.sqrt(d2);
  // Contact sits on the circle surface facing the box's closest corner/edge.
  const qx = bx.x + cx * cos - cy * sin, qy = bx.y + cx * sin + cy * cos;
  const ddx = qx - c.x, ddy = qy - c.y, dd = Math.hypot(ddx, ddy) || 1;
  return [{ x: c.x + (ddx / dd) * c.r, y: c.y + (ddy / dd) * c.r, nx: -ddx / dd, ny: -ddy / dd, depth: c.r - d }];
}

// Box vs box: SAT over the four face normals, deepest axis wins; then
// collect the deepest vertices of b as individual contact points.
function boxBox(a, b) {
  const ca = Math.cos(a.ang), sa = Math.sin(a.ang), cb = Math.cos(b.ang), sb = Math.sin(b.ang);
  const axes = [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]];
  const A = a.corners(), B = b.corners();
  let best = Infinity, bn = null;
  for (const [ax, ay] of axes) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const [x, y] of A) { const p = dot(x, y, ax, ay); if (p < minA) minA = p; if (p > maxA) maxA = p; }
    for (const [x, y] of B) { const p = dot(x, y, ax, ay); if (p < minB) minB = p; if (p > maxB) maxB = p; }
    const o = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (o <= 0) return null; // separating axis found
    if (o < best) { best = o; bn = [ax, ay]; }
  }
  let [nx, ny] = bn;
  if (dot(b.x - a.x, b.y - a.y, nx, ny) < 0) { nx = -nx; ny = -ny; }
  const cs = [];
  for (const [x, y] of B) {
    let pen = best;
    for (const [ax, ay] of [[ca, sa], [-sa, ca]]) {
      const o = dot(x - a.x, y - a.y, ax, ay);
      const e = Math.abs(dot(a.hw, a.hh, Math.abs(ax), Math.abs(ay)));
      pen = Math.min(pen, e - o);
    }
    if (pen > -0.2) cs.push({ x, y, nx, ny, depth: Math.max(0, pen) });
  }
  if (!cs.length) cs.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, nx, ny, depth: best });
  return cs;
}

class RigidWorld {
  constructor(w, h) { this.w = w; this.h = h; this.bodies = []; this.joints = []; this.gravity = 900; this.iter = 9; }
  add(b) { this.bodies.push(b); return b; }
  remove(b) { b.alive = false; }
  clear() { this.bodies.length = 0; this.joints.length = 0; }

  // Create a distance joint. `stiff` joints pin body centres together
  // (chains); otherwise the given world anchors are stored in local space.
  joint(a, b, ax, ay, bx, by, stiff = true) {
    const jx = (ax ?? a.x) - (bx ?? b.x), jy = (ay ?? a.y) - (by ?? b.y), len = Math.hypot(jx, jy);
    this.joints.push({ a, b, len: len || 20, ox: (a.x + (ax ?? 0)), oy: (a.y + (ay ?? 0)), pin: false, stiff });
    const j = this.joints[this.joints.length - 1];
    const ca = Math.cos(a.ang), sa = Math.sin(a.ang);
    j.lax = j.stiff ? 0 : dot(ax - a.x, ay - a.y, ca, sa);
    j.lay = j.stiff ? 0 : dot(ax - a.x, ay - a.y, -sa, ca);
    const cb = Math.cos(b.ang), sb = Math.sin(b.ang);
    j.lbx = j.stiff ? 0 : dot(bx - b.x, by - b.y, cb, sb);
    j.lby = j.stiff ? 0 : dot(bx - b.x, by - b.y, -sb, cb);
    j.ax = ax ?? a.x; j.ay = ay ?? a.y; j.bx = bx ?? b.x; j.by = by ?? b.y;
    return j;
  }

  // Local anchor -> world point for a rotated body.
  anchorW(b, lx, ly) { const c = Math.cos(b.ang), s = Math.sin(b.ang); return [b.x + lx * c - ly * s, b.y + lx * s + ly * c]; }

  step(sand, dt) {
    const bs = this.bodies;
    for (const b of bs) {
      if (b.static) continue;
      b.vy += this.gravity * b.gravScale * dt;
      // Fluid buoyancy & drag from the nearby sand-field liquid density.
      if (sand) {
        const gx = b.x / 4 | 0, gy = b.y / 4 | 0;
        const fd = sand.fluidDensity(gx, gy);
        if (fd > 0) {
          const dens = (b.density ?? 1);
          b.vy -= this.gravity * fd * dt * (1.02 / Math.max(0.15, dens)) * 0.9;
          const drag = 1 - Math.min(0.9, fd * 1.6 * dt * 3);
          b.vx *= drag; b.vy *= drag; b.va *= drag * 0.995;
        }
        // Wheel motors: spin towards the motor's target rad/s.
        if (b.motor !== undefined && b.type === 'circle') {
          const t = b.motor;
          b.va += Math.max(-8, Math.min(8, (t - b.va))) * dt * 10;
        }
        // Rocket thrust is applied by game.js; this hook is a placeholder.
        if (b.thrust && b.type === 'box') {
          const f = b.thrust * b.mass;
          b.vx -= Math.sin(b.ang) * f * dt / b.mass; b.vy -= Math.cos(b.ang) * 0;
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.ang += b.va * dt;
      if (b.flash > 0) b.flash -= dt;
    }
    // Sand field contacts act directly on velocities (cheap voxel probing).
    if (sand) this.sandContacts(sand);
    // Broad phase: circle-of-influence reject, then narrow phase.
    const contacts = [];
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.static && b.static) continue;
      const ra = a.type === 'circle' ? a.r : Math.hypot(a.hw, a.hh);
      const rb = b.type === 'circle' ? b.r : Math.hypot(b.hw, b.hh);
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy > (ra + rb + 4) ** 2) continue;
      const cs = collide(a, b);
      if (cs) for (const c of cs) { c.a = a; c.b = b; c.jn = 0; c.jt = 0; contacts.push(c); }
    }
    // Sequential impulses: interleave contact and joint solving.
    for (let k = 0; k < this.iter; k++) {
      for (const c of contacts) this.solveContact(c);
      for (const j of this.joints) this.solveJoint(j);
    }
    for (const c of contacts) { // positional correction (Baumgarte-style)
      const a = c.a, b = c.b, im = a.invMass + b.invMass; if (!im) continue;
      const corr = Math.max(0, c.depth - 0.4) / im * 0.35;
      a.x -= c.nx * corr * a.invMass; a.y -= c.ny * corr * a.invMass;
      b.x += c.nx * corr * b.invMass; b.y += c.ny * corr * b.invMass;
    }
    // Cull bodies that left the arena or were killed (crates bursting etc.).
    for (const b of bs) if (b.y > this.h + 300 || b.x < -400 || b.x > this.w + 400) b.alive = false;
    this.bodies = bs.filter(b => b.alive);
    this.joints = this.joints.filter(j => j.a.alive && j.b.alive);
  }

  // Probe shape outlines against solid sand cells; bounce off, add ground
  // friction / drive, and let fast heavy bodies dig through the pile.
  sandContacts(sand) {
    for (const b of this.bodies) {
      if (b.static) continue;
      const pts = b.type === 'circle' ? null : b.corners();
      const cell = 4;
      const probe = (px, py, push) => {
        const cx = px / cell | 0, cy = py / cell | 0;
        if (!sand.solid(cx, cy)) return;
        // Find the nearest open side to push out towards.
        let dx = 0, dy = 0;
        for (let r = 1; r <= 4; r++) {
          if (!sand.solid(cx, cy - r)) { dy = -1; break; }
          if (!sand.solid(cx - r, cy)) { dx = -1; break; }
          if (!sand.solid(cx + r, cy)) { dx = 1; break; }
          if (dy === 0 && !sand.solid(cx, cy + r)) { dy = 1; }
        }
        if (!dx && !dy) { dy = -1; } // fully buried: pop upwards
        const nx = dx, ny = dy;
        const vn = (b.vx * nx + b.vy * ny);
        if (vn < 0) {
          const j = -vn * (1 + b.restitution);
          b.vx += nx * j; b.vy += ny * j;
          // Coulomb-clamped friction along the contact tangent.
          const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty + (b.type === 'circle' ? -b.va * b.r : 0);
          const jt = Math.max(-Math.abs(j) * b.friction, Math.min(Math.abs(j) * b.friction, -vt * 0.6));
          b.vx += tx * jt; b.vy += ty * jt;
          if (b.type === 'circle') b.va += jt * 2 / b.r * (b.brake ? 3 : 1);
          // Driven wheels gain a kick along the tangent while slipping slowly.
          if (b.motor !== undefined && Math.abs(vt) < 400) { const drv = b.motor; if ((b.vx * tx + b.vy * ty) * (tx * Math.sign(drv || 1)) < 0) { b.vx += tx * Math.abs(j) * 0.5 * Math.sign(drv); } }
        }
        // Heavy bodies crush/dig sand when moving fast (stone is immune).
        if (push && Math.abs(b.vx) + Math.abs(b.vy) > 220 && sand.at(cx, cy) !== 3) sand.set(cx, cy, 0);
        // Nudge the body out of the cell.
        const sep = 0.6;
        b.x += nx * sep; b.y += ny * sep;
      };
      if (b.type === 'circle') {
        for (let a = 0; a < 8; a++) { const th = a / 8 * Math.PI * 2; probe(b.x + Math.cos(th) * b.r * 0.98, b.y + Math.sin(th) * b.r * 0.98, true); }
      } else {
        for (const [px, py] of pts) {
          probe(px, py, true);
          const mx = (px + b.x) / 2, my = (py + b.y) / 2; probe(mx, my, false);
        }
      }
    }
  }

  // One normal + one clamped friction impulse per contact, warm-started
  // via accumulated c.jn / c.jt.
  solveContact(c) {
    const a = c.a, b = c.b, { nx, ny, x, y } = c;
    const rax = x - a.x, ray = y - a.y, rbx = x - b.x, rby = y - b.y;
    let vx = b.vx - b.va * rby - (a.vx - a.va * ray);
    let vy = b.vy + b.va * rbx - (a.vy + a.va * rax);
    const vn = dot(vx, vy, nx, ny);
    const rnA = rax * ny - ray * nx, rnB = rbx * ny - rby * nx;
    const kn = a.invMass + b.invMass + rnA * rnA * a.invI + rnB * rnB * b.invI;
    if (kn > 0) {
      let j = -(1 + Math.min(a.restitution, b.restitution)) * vn / kn * 0.8;
      const old = c.jn; c.jn = Math.max(old + j, 0); j = c.jn - old;
      a.vx -= nx * j * a.invMass; a.vy -= ny * j * a.invMass; a.va -= rnA * j * a.invI;
      b.vx += nx * j * b.invMass; b.vy += ny * j * b.invMass; b.va += rnB * j * b.invI;
    }
    vx = b.vx - b.va * rby - (a.vx - a.va * ray);
    vy = b.vy + b.va * rbx - (a.vy + a.va * rax);
    const tx = vx - dot(vx, vy, nx, ny) * nx, ty = vy - dot(vx, vy, nx, ny) * ny;
    const tl = Math.hypot(tx, ty);
    if (tl > 0.001) {
      const tnx = tx / tl, tny = ty / tl;
      const rtA = rax * tny - ray * tnx, rtB = rbx * tny - rby * tnx;
      const kt = a.invMass + b.invMass + rtA * rtA * a.invI + rtB * rtB * b.invI;
      let jt = -dot(vx, vy, tnx, tny) / kt;
      const max = c.jn * Math.max(a.friction, b.friction);
      const old = c.jt; c.jt = Math.max(-max, Math.min(max, old + jt)); jt = c.jt - old;
      a.vx -= tnx * jt * a.invMass; a.vy -= tny * jt * a.invMass; a.va -= rtA * jt * a.invI;
      b.vx += tnx * jt * b.invMass; b.vy += tny * jt * b.invMass; b.va += rtB * jt * b.invI;
    }
  }

  // Soft distance constraint with a positional bias term and an impulse cap
  // so chains and bridges stretch slightly instead of exploding.
  solveJoint(j) {
    const a = j.a, b = j.b;
    const [ax, ay] = j.stiff ? [a.x, a.y] : this.anchorW(a, j.lax, j.lay);
    const [bx, by] = j.stiff ? [b.x, b.y] : this.anchorW(b, j.lbx, j.lby);
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / d, ny = dy / d;
    const rax = ax - a.x, ray = ay - a.y, rbx = bx - b.x, rby = by - b.y;
    const vn = (b.vx - b.va * rby - a.vx + a.va * ray) * nx + (b.vy + b.va * rbx - a.vy - a.va * rax) * ny;
    const rnA = rax * ny - ray * nx, rnB = rbx * ny - rby * nx;
    const kn = a.invMass + b.invMass + rnA * rnA * a.invI + rnB * rnB * b.invI;
    if (kn > 0) {
      let jm = (-(vn) + (j.len - d) * 12) / kn * 0.6;
      const cap = 60 * Math.max(a.mass, b.mass, 0.1);
      jm = Math.max(-cap, Math.min(cap, jm));
      a.vx -= nx * jm * a.invMass; a.vy -= ny * jm * a.invMass; a.va -= rnA * jm * a.invI;
      b.vx += nx * jm * b.invMass; b.vy += ny * jm * b.invMass; b.va += rnB * jm * b.invI;
    }
  }

  // Radial impulse blast on every body in range; breakables take HP damage.
  blast(x, y, r, power) {
    for (const b of this.bodies) {
      const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy);
      if (d < r + (b.type === 'circle' ? b.r : Math.hypot(b.hw, b.hh))) {
        const f = (1 - Math.min(1, d / r)) * power / Math.max(0.1, b.mass);
        const dd = d || 1;
        b.vx += dx / dd * f; b.vy += dy / dd * f; b.va += (Math.random() - 0.5) * f * 0.02;
        b.flash = 0.15;
        if (b.breakable && f > b.hp) b.hp -= f;
      }
    }
  }
}
