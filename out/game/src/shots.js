// Physbox shot script — three screenshots for judging.
// shot1: built world (bridge castle cart balloons)  shot2: live mayhem (car + rockets + gun + blast)
// shot3: destruction (acid + explosions collapse the castle)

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


async function shot1() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2500)); // let the built scene settle
  return { x: CW / 2, y: CH / 2 };
}

async function shot2() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2000));
  // drive the cart right
  P().drive(1);
  await new Promise(r => setTimeout(r, 1600));
  // ignite the rocket
  P().drive(0); P().ignite(true);
  await new Promise(r => setTimeout(r, 1200));
  // gun shots at the castle
  window.App.mouseDown({ x: 700, y: 430, button: 0 }); window.App.mouseUp();
  await new Promise(r => setTimeout(r, 180));
  window.App.mouseDown({ x: 715, y: 400, button: 0 }); window.App.mouseUp();
  // big explosion under the bridge
  P().explode(430, 470, 16);
  P().ignite(false);
  await new Promise(r => setTimeout(r, 700));
  return { x: CW / 2, y: CH / 2 };
}

async function shot3() {
  await waitFor(() => window.App && window.Physbox);
  await new Promise(r => setTimeout(r, 2000));
  // acid rain on the castle + chain explosions
  window.App.keyboard({ key: '6' });
  for (let i = 0; i < 5; i++) {
    window.App.mouseDown({ x: 700 + i * 8, y: 380, button: 0 });
    window.App.mouseUp();
    await new Promise(r => setTimeout(r, 120));
  }
  P().explode(680, 460, 14);
  await new Promise(r => setTimeout(r, 500));
  P().explode(740, 500, 15);
  await new Promise(r => setTimeout(r, 900));
  // rocket fly-through for the money shot
  P().ignite(true);
  await new Promise(r => setTimeout(r, 1100));
  P().ignite(false);
  return { x: CW / 2, y: CH / 2 };
}

window.PhysboxShots = { shot1, shot2, shot3, waitFor };