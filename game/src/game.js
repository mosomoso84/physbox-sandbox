// Physbox — a physics sandbox: cellular sand + rigid bodies + joints + vehicles.

const W = 1280, H = 720;
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const GW = W / CELL | 0, GH = H / CELL | 0;

const sand = new SandWorld(GW, GH);
const rw = new RigidWorld(W, H);
const fx = []; // flame/spark particles

// Tool state: `tool` is a material id (paint), `objMode` an object/tool id.
let tool = SAND, objMode = null, brush = 4;
let paused = false, mouse = { x: W / 2, y: H / 2, down: false, button: 0 };
let linkA = null, gunMode = false, fps = 60, frame = 0;
let driving = 0, thrust = false;

// Object tools and their hotkeys.
const OBJ_TOOLS = [
  { key: 'Q', name: 'Crate',   id: 'crate' },
  { key: 'N', name: 'Ball',    id: 'ball' },
  { key: 'L', name: 'Plank',   id: 'plank' },
  { key: 'W', name: 'Wheel',   id: 'wheel' },
  { key: 'R', name: 'Rocket',  id: 'rocket' },
  { key: 'U', name: 'Balloon', id: 'balloon' },
  { key: 'C', name: 'Connect', id: 'connect' },
  { key: 'G', name: 'Gun',     id: 'gun' },
];

// ---------- spawning ----------
function spawn(id, x, y, ang = 0) {
  switch (id) {
    case 'crate': return rw.add(new Body({ type: 'box', x, y, hw: 18, hh: 18, ang, density: 0.9, kind: 'crate', friction: 0.7, breakable: true, hp: 140 }));
    case 'ball': return rw.add(new Body({ type: 'circle', x, y, r: 12, density: 1.1, kind: 'ball' }));
    case 'plank': return rw.add(new Body({ type: 'box', x, y, hw: 48, hh: 7, ang, density: 0.75, kind: 'plank', friction: 0.6, breakable: true, hp: 90 }));
    case 'wheel': return rw.add(new Body({ type: 'circle', x, y, r: 15, density: 1.3, kind: 'wheel', friction: 0.95 }));
    case 'rocket': return rw.add(new Body({ type: 'box', x, y, hw: 11, hh: 26, ang, density: 0.8, kind: 'rocket', friction: 0.4 }));
    case 'balloon': return rw.add(new Body({ type: 'circle', x, y, r: 17, density: 0.25, kind: 'balloon', gravScale: -0.45, friction: 0.3 }));
  }
}

// ---------- gun ----------
// Fixed turret in the bottom-left corner; firing has a short heat cooldown.
const turret = { x: 40, y: H - 46, cool: 0 };
function fireGun(tx, ty) {
  if (turret.cool > 0) return;
  turret.cool = 0.12;
  const dx = tx - turret.x, dy = ty - turret.y, d = Math.hypot(dx, dy) || 1, sp = 950;
  const b = rw.add(new Body({ type: 'circle', x: turret.x + dx / d * 22, y: turret.y + dy / d * 22, r: 3.2, density: 5, kind: 'bullet', restitution: 0.2, friction: 0.3 }));
  b.vx = dx / d * sp; b.vy = dy / d * sp; b.life = 6; b.drill = true;
  puff(turret.x + dx / d * 26, turret.y + dy / d * 26, 3, [255, 220, 120]);
}

// Spray `n` short-lived coloured particles (muzzle flash, dust, smoke).
function puff(x, y, n, col, spd = 60, life = 0.5) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random());
    fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: life * (0.6 + Math.random() * 0.8), col });
  }
}

// ---------- input ----------
const keys = new Set();
function keyboard(ev) {
  const k = (ev.key || '').toLowerCase();
  keys.add(k);
  // Number keys paint materials, E erases.
  if (k >= '1' && k <= '8') { tool = +k; objMode = null; gunMode = false; }
  if (k === 'e') { tool = EMPTY; objMode = null; gunMode = false; }
  // Letter keys select object tools (W spawns a wheel, but also thrusts below).
  for (const t of OBJ_TOOLS) if (k === t.key.toLowerCase() && (t.id !== 'wheel' || !ev.shiftKey)) {
    if (t.id === 'wheel' && ev.shiftKey) continue;
    objMode = t.id; gunMode = t.id === 'gun'; tool = null;
  }
  if (k === ' ') paused = !paused;
  if (k === 'f') { rw.clear(); }
  if (k === 'a' || k === 'arrowleft') driving = -1;
  if (k === 'd' || k === 'arrowright') driving = 1;
  if (k === 'w' && !objMode) thrust = true;
}
function keyboardUp(ev) {
  const k = (ev.key || '').toLowerCase();
  keys.delete(k);
  if (k === 'a' || k === 'arrowleft' || k === 'd' || k === 'arrowright') driving = 0;
  if (k === 'w') thrust = false;
}
// Topmost body under the cursor (with a 4px grab margin).
function bodyAt(x, y) {
  for (let i = rw.bodies.length - 1; i >= 0; i--) {
    const b = rw.bodies[i];
    if (b.type === 'circle') { if ((x - b.x) ** 2 + (y - b.y) ** 2 <= (b.r + 4) ** 2) return b; }
    else {
      const lx = (x - b.x) * Math.cos(-b.ang) - (y - b.y) * Math.sin(-b.ang);
      const ly = (x - b.x) * Math.sin(-b.ang) + (y - b.y) * Math.cos(-b.ang);
      if (Math.abs(lx) <= b.hw + 4 && Math.abs(ly) <= b.hh + 4) return b;
    }
  }
  return null;
}
function mouseDown(ev) {
  const x = ev.x, y = ev.y;
  mouse.down = true; mouse.button = ev.button || 0;
  // Right-click (or X held): hand grenade — dig sand + impulse blast.
  if (ev.button === 2 || keys.has('x')) { sand.explode(x / CELL | 0, y / CELL | 0, 14, 0.9); rw.blast(x, y, 90, 260); puff(x, y, 26, [255, 160, 60], 220); return; }
  if (gunMode) { fireGun(x, y); return; }
  if (objMode === 'connect') {
    const b = bodyAt(x, y);
    if (b) { if (!linkA) linkA = b; else { if (linkA !== b) rw.joint(linkA, b); linkA = null; } }
    return;
  }
  if (objMode) { spawn(objMode, x, y, Math.atan2(y - H / 2, x - W / 2) * 0.1); return; }
}
function mouseMove(ev) {
  mouse.x = ev.x; mouse.y = ev.y;
  if (!mouse.down || gunMode || objMode) return;
  paint(ev.x, ev.y);
}
function mouseUp() { mouse.down = false; }
function paint(x, y) { sand.paint(x / CELL | 0, y / CELL | 0, tool, brush); }

canvas.addEventListener('mousedown', e => { e.preventDefault(); mouseDown({ x: e.offsetX, y: e.offsetY, button: e.button }); });
canvas.addEventListener('mousemove', e => mouseMove({ x: e.offsetX, y: e.offsetY }));
window.addEventListener('mouseup', () => mouseUp());
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { brush = Math.max(1, Math.min(12, brush - Math.sign(e.deltaY))); e.preventDefault(); });
window.addEventListener('keydown', e => keyboard(e));
window.addEventListener('keyup', e => keyboardUp(e));
if (typeof document !== 'undefined') { document.addEventListener('keydown', e => keyboard(e)); }

// ---------- per-frame gameplay ----------
function gameplay(dt) {
  turret.cool -= dt;
  for (const b of rw.bodies) {
    // Drive every wheel while A/D is held.
    if (b.kind === 'wheel' && driving) b.motor = driving * 14; else if (b.kind === 'wheel') b.motor = 0;
    // Rockets: thrust along the body axis + exhaust particle trail.
    if (b.kind === 'rocket' && thrust) {
      const ux = -Math.sin(b.ang), uy = -Math.cos(b.ang);
      b.vx += ux * 3000 * dt; b.vy += uy * 3000 * dt;
      const ex = b.x + Math.sin(b.ang) * b.hh, ey = b.y + Math.cos(b.ang) * b.hh;
      fx.push({ x: ex, y: ey, vx: Math.sin(b.ang) * 260 + (Math.random() - .5) * 60, vy: Math.cos(b.ang) * 260 + (Math.random() - .5) * 60, life: 0.45, col: [255, 170, 60] });
    }
    // Bullets: age out, drill holes in sand, die on stone or low energy.
    if (b.kind === 'bullet') {
      b.life -= dt;
      if (b.life <= 0) b.alive = false;
      const cx = b.x / CELL | 0, cy = b.y / CELL | 0, m = sand.at(cx, cy);
      if (m !== EMPTY && m !== FIRE && m !== SMOKE) {
        const ke = (b.vx * b.vx + b.vy * b.vy) * b.mass;
        sand.dig(cx, cy, 2);
        puff(b.x, b.y, 4, [230, 200, 120], 120, 0.3);
        b.vx *= 0.55; b.vy *= 0.55;
        if (m === STONE || ke < 900) b.alive = false;
      }
    }
    if (b.breakable && b.hp <= 0) { b.alive = false; puff(b.x, b.y, 10, [180, 120, 70], 140, 0.5); }
  }
  // Bullets damaging bodies handled by contacts + hp drain via strong impulses
  for (const b of rw.bodies) if (b.breakable && b.flash > 0.1) b.hp -= 26;
  // Particle integrate: fade, drift, light gravity.
  for (let i = fx.length - 1; i >= 0; i--) {
    const p = fx[i];
    p.life -= dt; if (p.life <= 0) { fx.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 100 * dt;
  }
}

// ---------- rendering ----------
const img = ctx.createImageData(GW, GH);
// Per-cell colour: base material colour with a cheap hash shimmer; fire flickers.
function shade(m, x, y) {
  const c = MAT[m].color; if (!c) return [16, 20, 26];
  let v = ((x * 7 + y * 13 + (frame >> 3)) * 2654435761 % 256) / 256 * 0.14 + 0.86;
  if (m === FIRE) v = 0.8 + Math.random() * 0.5;
  return [Math.min(255, c[0] * v), Math.min(255, c[1] * v), Math.min(255, c[2] * v)];
}
function renderSand() {
  const d = img.data, g = sand.g;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const p = (y * GW + x) * 4;
    const [r, gr, b] = shade(g[y * GW + x] || 0, x, y);
    d[p] = r; d[p + 1] = gr; d[p + 2] = b; d[p + 3] = 255;
  }
  const off = document.createElement('canvas'); off.width = GW; off.height = GH;
  off.getContext('2d').putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(off, 0, 0, W, H); // nearest-neighbour upscale, chunky pixels
}
function drawBody(b) {
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ang);
  const hot = b.flash > 0;
  const col = { crate: '#8a5a2b', plank: '#a1743f', ball: '#b8433f', wheel: '#2c2f36', rocket: '#cfd6de', balloon: '#e2708f', bullet: '#f5d76e' }[b.kind] || '#9aa';
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
  if (b.type === 'circle') {
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7);
    if (b.kind === 'balloon') { const gr = ctx.createRadialGradient(-b.r * .3, -b.r * .3, 2, 0, 0, b.r); gr.addColorStop(0, '#f6a8bd'); gr.addColorStop(1, '#c8496c'); ctx.fillStyle = gr; }
    else { ctx.fillStyle = col; }
    ctx.fill();
    if (b.kind === 'wheel') { // hub ring + four spokes so spinning reads
      ctx.shadowBlur = 0; ctx.strokeStyle = '#c8ccd2'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, b.r * 0.45, 0, 7); ctx.stroke();
      ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(b.r * 0.85, 0); ctx.stroke(); }
    }
  } else {
    ctx.fillStyle = col; ctx.fillRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2);
    ctx.shadowBlur = 0;
    if (b.kind === 'crate') { ctx.strokeStyle = '#5c3b17'; ctx.lineWidth = 2.5; ctx.strokeRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2); ctx.beginPath(); ctx.moveTo(-b.hw, -b.hh); ctx.lineTo(b.hw, b.hh); ctx.moveTo(b.hw, -b.hh); ctx.lineTo(-b.hw, b.hh); ctx.stroke(); }
    if (b.kind === 'plank') { ctx.strokeStyle = '#71512b'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = -b.hh + 2; k < b.hh; k += 3) { ctx.moveTo(-b.hw, k); ctx.lineTo(b.hw, k); } ctx.stroke(); }
    if (b.kind === 'rocket') {
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.moveTo(-b.hw, -b.hh); ctx.lineTo(0, -b.hh - 10); ctx.lineTo(b.hw, -b.hh); ctx.fill(); // nose cone
      ctx.fillStyle = '#2d3436'; ctx.fillRect(-b.hw, b.hh - 6, b.hw * 2, 6); // nozzle
      ctx.fillStyle = '#dfe6ee'; ctx.beginPath(); ctx.arc(0, -b.hh * 0.2, 5, 0, 7); ctx.fill(); // porthole
    }
  }
  if (hot) { ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff'; if (b.type === 'circle') { ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill(); } else ctx.fillRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2); ctx.globalAlpha = 1; }
  ctx.restore();
}
function renderJoints() {
  ctx.strokeStyle = '#d8dde4'; ctx.lineWidth = 2.5;
  for (const j of rw.joints) {
    const [ax, ay] = j.stiff ? [j.a.x, j.a.y] : rw.anchorW(j.a, j.lax, j.lay);
    const [bx, by] = j.stiff ? [j.b.x, j.b.y] : rw.anchorW(j.b, j.lbx, j.lby);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#98a1ab'; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(bx, by, 3, 0, 7); ctx.fill();
  }
  // Pending connect link follows the cursor.
  if (linkA) { ctx.strokeStyle = '#7fd0ff'; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(linkA.x, linkA.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); ctx.setLineDash([]); }
}
// HUD palette: materials first, then object tools, then eraser.
const TOOLS = [
  ...[SAND, WATER, STONE, WOOD, FIRE, ACID, OIL, ICE].map((m, i) => ({ name: MAT[m].name, color: `rgb(${MAT[m].color})`, key: i + 1, mat: m })),
  ...OBJ_TOOLS.map(t => ({ name: t.name, color: ['#9a6b3a', '#c05050', '#b08247', '#3a3f48', '#c9ccd2', '#e2708f', '#7fd0ff', '#f5d76e'][OBJ_TOOLS.indexOf(t)], key: t.key, obj: t.id })),
  { name: 'Erase', color: '#4a5058', key: 'E', mat: EMPTY },
];
function hud() {
  ctx.save();
  const bw = 46, x0 = 12, y0 = 10;
  ctx.fillStyle = 'rgba(12,15,20,.78)';
  roundRect(x0 - 4, y0 - 4, TOOLS.length * (bw + 4) + 8, 46, 8); ctx.fill();
  TOOLS.forEach((t, i) => {
    const x = x0 + i * (bw + 4);
    const active = (t.mat != null && tool === t.mat) || (t.obj && objMode === t.obj);
    ctx.fillStyle = active ? t.color : 'rgba(255,255,255,.08)';
    roundRect(x, y0, bw, 26, 5); ctx.fill();
    if (active) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; roundRect(x, y0, bw, 26, 5); ctx.stroke(); }
    ctx.fillStyle = active ? '#10141c' : '#c8ccd4';
    ctx.font = '10px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(t.name, x + bw / 2, y0 + 11);
    ctx.fillText('[' + t.key + ']', x + bw / 2, y0 + 22);
  });
  ctx.fillStyle = 'rgba(12,15,20,.78)'; roundRect(10, H - 30, W - 20, 22, 6); ctx.fill();
  ctx.fillStyle = '#aeb6c2'; ctx.font = '11px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`Physbox  ·  tools [1-8] paint · [Q N L W R U C G] objects · hold A/D drive wheels · hold W rockets · right-click explode · scroll = brush · space = pause`, 20, H - 15);
  ctx.textAlign = 'right';
  ctx.fillText(`${fps.toFixed(0)} fps · ${rw.bodies.length} bodies · ${rw.joints.length} joints`, W - 20, H - 15);
  ctx.restore();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function render() {
  renderSand();
  for (const p of fx) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.2)); ctx.fillStyle = `rgb(${p.col})`; ctx.beginPath(); ctx.arc(p.x, p.y, 2 + p.life * 5, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  renderJoints();
  for (const b of rw.bodies) drawBody(b);
  // Turret: base block + barrel aiming at the cursor.
  ctx.save(); ctx.translate(turret.x, turret.y);
  ctx.fillStyle = '#3a4048'; ctx.fillRect(-14, -8, 28, 16);
  const a = Math.atan2(mouse.y - turret.y, mouse.x - turret.x);
  ctx.rotate(a); ctx.fillStyle = '#828a94'; ctx.fillRect(0, -4, 26, 8); ctx.restore();
  hud();
}

// ---------- main loop ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000); last = now; frame++;
  fps = fps * 0.95 + (1 / Math.max(0.001, dt)) * 0.05; // smoothed fps
  if (!paused) { gameplay(dt); sand.step(); rw.step(sand, dt); if (mouse.down) paint(mouse.x, mouse.y); }
  render();
  requestAnimationFrame(loop);
}

// ---------- demo scene ----------
// Builds the showcase world: stone-pillar bridge, crate castle, linked cart,
// a rocket, balloons over a pond.
function buildScene(name) {
  sand.randomize();
  const gy = (x) => { for (let y = 0; y < GH; y++) if (sand.solid(x, y)) return y; return GH; };
  // Stone pillars + wooden bridge
  const bx1 = 90, bx2 = 170;
  for (const bx of [bx1, bx2]) for (let x = bx; x < bx + 6; x++) for (let y = gy(x) - 14; y < gy(x); y++) sand.set(x, y, STONE);
  const deckY = (gy(bx1) - 15) * CELL;
  spawn('plank', bx1 * CELL, deckY - 8); rw.bodies[rw.bodies.length - 1].static = false;
  for (let i = 0; i < 6; i++) spawn('plank', (bx1 + 14) * CELL + i * 96, deckY - 8);
  // Connect the bridge planks into a chain.
  const planks = rw.bodies.filter(b => b.kind === 'plank');
  for (let i = 0; i + 1 < planks.length; i++) rw.joint(planks[i], planks[i + 1]);
  // Crate castle: 3x3 stack against the right pillar.
  const cx0 = (bx2 + 14) * CELL, baseY = gy(bx2 + 14) * CELL - 18;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) spawn('crate', cx0 + c * 38, baseY - r * 38);
  // Cart: plank chassis + 2 wheels, jointed.
  const chassis = spawn('plank', 380, H - 260);
  const w1 = spawn('wheel', 345, H - 230), w2 = spawn('wheel', 415, H - 230);
  rw.joint(chassis, w1); rw.joint(chassis, w2);
  // Rocket beside it.
  spawn('rocket', 560, H - 300);
  // Balloons over a pond.
  sand.paint(220, 120, WATER, 16);
  spawn('balloon', 900, 180); spawn('balloon', 940, 200);
}

// Seeded PRNG so shot replays are deterministic when it replaces Math.random.
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot'), shotSeed = parseInt(params.get('seed') || '1', 10);

buildScene('default');

// ---------- deterministic shot modes ----------
// ?shot=start|play|end&seed=N — scripted choreography, then a freeze so the
// screenshot harness can capture a stable frame (window.__shotDone).
function freeze() { paused = true; window.__shotDone = true; }
if (shotMode) {
  Math.random = mulberry32(shotSeed);
  sand.g.fill(0); sand.life.fill(0); rw.clear();
  buildScene(shotSeed);
  const T = (ms, fn) => setTimeout(fn, ms);
  if (shotMode === 'start') {
    // Built world at rest.
    T(2600, freeze);
  } else if (shotMode === 'play') {
    // Drive the cart, ignite the rocket, shoot the castle, blow the bridge.
    T(1500, () => driving = 1);
    T(3100, () => { driving = 0; thrust = true; });
    T(3700, () => fireGun(700, 430));
    T(3950, () => fireGun(715, 400));
    T(4200, () => { sand.explode(430 / CELL | 0, 470 / CELL | 0, 16, 0.95); rw.blast(430, 470, 110, 320); puff(430, 470, 30, [255, 160, 60], 240); });
    T(4550, () => thrust = false);
    T(4620, () => { sand.paint(430 / CELL | 0, 470 / CELL | 0, FIRE, 7); puff(430, 470, 24, [255, 150, 55], 150, 1.0); });
    T(4850, freeze);
  } else if (shotMode === 'end') {
    // Acid rain on the castle, chain detonations, rocket fly-through.
    T(1500, () => { tool = ACID; objMode = null; });
    for (let i = 0; i < 5; i++) T(1600 + i * 150, () => sand.paint((700 + i * 9) / CELL | 0, 380 / CELL | 0, ACID, 4));
    T(2900, () => { sand.explode(680 / CELL | 0, 460 / CELL | 0, 14, 0.95); rw.blast(680, 460, 100, 300); puff(680, 460, 26, [255, 160, 60], 230); });
    T(3400, () => { sand.explode(740 / CELL | 0, 500 / CELL | 0, 15, 0.95); rw.blast(740, 500, 105, 300); puff(740, 500, 26, [255, 190, 80], 230); });
    T(4050, () => { sand.paint(700 / CELL | 0, 480 / CELL | 0, FIRE, 6); sand.paint(740 / CELL | 0, 500 / CELL | 0, SMOKE, 4); puff(710, 480, 22, [255, 150, 55], 150, 1.0); });
    T(3700, () => thrust = true);
    T(4500, freeze);
  }
}

// ---------- harness façade ----------
// Scripted-control surface for shots.js and the make.fun screenshot kit.
window.App = {
  mouseDown, mouseUp, mouseMove, keyboard, keyboardUp, pressKey: k => keyboard({ key: k }),
  snapshot: () => ({ tool: objMode || MAT[tool]?.name || 'none', bodies: rw.bodies.length, joints: rw.joints.length, paused, cells: sand.g.reduce ? 0 : 0 }),
};
window.Physbox = { buildScene, spawn, fire: (x, y) => fireGun(x, y), explode: (x, y, r = 14) => { sand.explode(x / CELL | 0, y / CELL | 0, r, 0.95); rw.blast(x, y, r * CELL + 30, 300); puff(x, y, 30, [255, 160, 60], 240); }, drive: d => driving = d, ignite: t => thrust = t, pause: p => paused = p, debug: () => ({ bodies: rw.bodies.map(b => ({ k: b.kind, x: Math.round(b.x), y: Math.round(b.y), a: +b.ang.toFixed(2), v: Math.round(Math.hypot(b.vx, b.vy)) })), joints: rw.joints.length, nonEmptyCells: sand.g.reduce ? [...sand.g].filter(v => v).length : 0 }) };

requestAnimationFrame(loop);
