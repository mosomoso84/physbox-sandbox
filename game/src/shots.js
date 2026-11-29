// Physbox shot script — three screenshots for judging.
// shot1: the built world (bridge, castle, cart, balloons)
// shot2: live mayhem (car + rocket + gun + big blast)
// shot3: destruction (acid rain + chain explosions collapse the castle)

// Poll `predicate` every 50ms until it is truthy, or reject after `timeout`.
function waitFor(predicate, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let ok = false;
      try { ok = !!predicate(); } catch { ok = false; }
      if (ok) return resolve(true);
      if (Date.now() > started + timeout) return reject(new Error('timed out'));
      setTimeout(tick, 50);
    };
    tick();
  });
}

const P = () => window.Physbox;
const CW = 1280, CH = 720;

// Shot 1: let the auto-built scene settle, then grab the full view.
async function shot1() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2500));
  return { x: CW / 2, y: CH / 2 };
}

// Shot 2: drive the cart, ignite the rocket, shoot the castle,
// then blow the bridge apart.
async function shot2() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2000));

  // Drive the cart to the right.
  P().drive(1);
  await new Promise(r => setTimeout(r, 1600));

  // Release the throttle and ignite the rocket.
  P().drive(0);
  P().ignite(true);
  await new Promise(r => setTimeout(r, 1200));

  // Two gun shots at the castle.
  window.App.mouseDown({ x: 700, y: 430, button: 0 });
  window.App.mouseUp();
  await new Promise(r => setTimeout(r, 180));
  window.App.mouseDown({ x: 715, y: 400, button: 0 });
  window.App.mouseUp();

  // Big explosion under the bridge.
  P().explode(430, 470, 16);
  P().ignite(false);
  await new Promise(r => setTimeout(r, 700));
  return { x: CW / 2, y: CH / 2 };
}

// Shot 3: acid rain on the castle, chain explosions, and a rocket
// fly-through for the money shot.
async function shot3() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2000));

  // Switch to the acid brush and drip along the castle wall.
  window.App.keyboard({ key: '6' });
  for (let i = 0; i < 5; i++) {
    window.App.mouseDown({ x: 700 + i * 8, y: 380, button: 0 });
    window.App.mouseUp();
    await new Promise(r => setTimeout(r, 120));
  }

  // Chain-detonate beneath the castle.
  P().explode(680, 460, 14);
  await new Promise(r => setTimeout(r, 500));
  P().explode(740, 500, 15);
  await new Promise(r => setTimeout(r, 900));

  // Rocket fly-through.
  P().ignite(true);
  await new Promise(r => setTimeout(r, 1100));
  P().ignite(false);
  return { x: CW / 2, y: CH / 2 };
}

window.PhysboxShots = { shot1, shot2, shot3, waitFor };
