// Deterministic Flywheel + 2-DOF Centrifugal Governor Weight Physics Invariant Check.
import assert from 'node:assert/strict';

const R_LUG = 0.476;
const L_CORD = 0.255;
const MAX_OMEGA = 18.0;
const G_EFF = 30.0;
const FLYWHEEL_VISC = 0.128;
const FLYWHEEL_AERO = 0.0042;
const FLYWHEEL_DRY = 0.086;

function createSim() {
  const st = {
    wheelAngle: -0.73,
    wheelOmega: 0.0,
    beadElev: 0.0,
    beadElevVel: 0.0,
    beadLag: 0.0,
    beadLagVel: 0.0,
    held: false,
    pointerTargetOmega: 0.0
  };

  function step(dt, lockOmega = null) {
    if (!Number.isFinite(dt)) return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (clampedDt <= 0) return;

    const substeps = Math.max(8, Math.ceil(clampedDt / 0.0018));
    const h = clampedDt / substeps;

    for (let s = 0; s < substeps; s++) {
      let alphaW = 0;
      if (lockOmega !== null) {
        st.wheelOmega = lockOmega;
        alphaW = 0;
      } else if (st.held) {
        const diff = st.pointerTargetOmega - st.wheelOmega;
        alphaW = diff * 36.0;
        st.wheelOmega += alphaW * h;
        st.pointerTargetOmega *= Math.exp(-h * 26.0);
      } else {
        const w = st.wheelOmega;
        if (w !== 0) {
          const drySign = w > 0 ? 1 : -1;
          alphaW = -FLYWHEEL_VISC * w - FLYWHEEL_AERO * w * Math.abs(w) - FLYWHEEL_DRY * drySign;
          const nextW = w + alphaW * h;
          st.wheelOmega = (w > 0 && nextW <= 0) || (w < 0 && nextW >= 0) ? 0 : nextW;
        }
      }

      st.wheelOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, st.wheelOmega));
      st.wheelAngle += st.wheelOmega * h;

      const sp = Math.sin(st.beadElev);
      const cp = Math.cos(st.beadElev);
      const sf = Math.sin(st.beadLag);
      const cf = Math.cos(st.beadLag);

      const effAzRate = st.wheelOmega + 0.35 * st.beadLagVel;
      const rOrbit = R_LUG + L_CORD * sp * cf;
      const accElev = ((effAzRate * effAzRate * rOrbit * cp - G_EFF * sp) * cf) / L_CORD - 4.6 * st.beadElevVel;
      st.beadElevVel += accElev * h;
      st.beadElev += st.beadElevVel * h;

      if (st.beadElev < 0) {
        st.beadElev = 0;
        st.beadElevVel = st.beadElevVel < -0.18 ? -st.beadElevVel * 0.16 : 0;
      } else if (st.beadElev > 1.46) {
        st.beadElev = 1.46;
        if (st.beadElevVel > 0) st.beadElevVel = 0;
      }

      const w2 = st.wheelOmega * st.wheelOmega;
      const restorePhi = (G_EFF / L_CORD) * cp + w2 * (R_LUG / L_CORD) * sp + 7.5 * w2 * sp * sp;
      const accLag = -((R_LUG + L_CORD * sp) / L_CORD) * 0.55 * alphaW - restorePhi * sf - 2.65 * st.beadLagVel;
      st.beadLagVel += accLag * h;
      st.beadLag += st.beadLagVel * h;
      if (st.beadLag > 0.92) {
        st.beadLag = 0.92;
        if (st.beadLagVel > 0) st.beadLagVel *= -0.25;
      } else if (st.beadLag < -0.92) {
        st.beadLag = -0.92;
        if (st.beadLagVel < 0) st.beadLagVel *= -0.25;
      }
    }

    if (lockOmega === null && !st.held &&
        Math.abs(st.wheelOmega) < 0.0012 &&
        st.beadElev < 0.0008 &&
        Math.abs(st.beadElevVel) < 0.0012 &&
        Math.abs(st.beadLag) < 0.0008 &&
        Math.abs(st.beadLagVel) < 0.0012) {
      st.wheelOmega = 0;
      st.beadElev = 0;
      st.beadElevVel = 0;
      st.beadLag = 0;
      st.beadLagVel = 0;
    }

    for (const k of ['wheelAngle', 'wheelOmega', 'beadElev', 'beadElevVel', 'beadLag', 'beadLagVel']) {
      assert.ok(Number.isFinite(st[k]), `Non-finite state ${k}=${st[k]}`);
    }
  }

  return { st, step };
}

// (a) Monotonic flywheel angular-momentum decay & coast duration (15-25s) to complete stillness
{
  const sim = createSim();
  sim.st.wheelOmega = 13.5;
  let prevAbsW = Math.abs(sim.st.wheelOmega);
  let stopTime = -1;

  for (let frame = 1; frame <= 60 * 30; frame++) {
    sim.step(1 / 60);
    const curAbsW = Math.abs(sim.st.wheelOmega);
    assert.ok(curAbsW <= prevAbsW + 1e-12, `Non-monotonic omega: ${curAbsW} > ${prevAbsW}`);
    prevAbsW = curAbsW;
    if (curAbsW === 0 && stopTime < 0) {
      stopTime = frame / 60;
    }
  }

  assert.ok(stopTime >= 15 && stopTime <= 25, `Expected silky 15-25s flywheel coast, got ${stopTime.toFixed(2)}s`);
  assert.equal(sim.st.wheelOmega, 0, 'Flywheel did not converge to exact rest');
  assert.ok(sim.st.beadElev < 0.01, `Governor weight did not return to vertical 0 deg: ${sim.st.beadElev}`);
  assert.ok(Math.abs(sim.st.beadLag) < 0.01, `Governor tangential lag did not settle: ${sim.st.beadLag}`);
}

// (b) Centrifugal governor elevation increases monotonically with |omega| (> 50 deg at high speed, ~0 deg at rest)
{
  const testSpeeds = [0, 2.0, 4.5, 7.0, 9.5, 13.5, -13.5];
  const steadyElevDeg = [];

  for (const w of [0, 2.0, 4.5, 7.0, 9.5, 13.5]) {
    const sim = createSim();
    for (let f = 0; f < 240; f++) sim.step(1 / 60, w);
    steadyElevDeg.push((sim.st.beadElev * 180) / Math.PI);
  }

  for (let i = 1; i < steadyElevDeg.length; i++) {
    assert.ok(
      steadyElevDeg[i] > steadyElevDeg[i - 1] || (i === 1 && steadyElevDeg[i] > 0),
      `Expected governor elevation to increase monotonically with |omega|: ${steadyElevDeg.join(', ')}`
    );
  }
  assert.ok(steadyElevDeg[0] < 0.5, `Expected ~0 deg vertical hang at rest, got ${steadyElevDeg[0].toFixed(2)} deg`);
  assert.ok(
    steadyElevDeg[steadyElevDeg.length - 1] > 50,
    `Expected > 50 deg centrifugal lift at high speed, got ${steadyElevDeg[steadyElevDeg.length - 1].toFixed(2)} deg`
  );

  // Verify symmetric outward lift for counter-clockwise spin (-13.5 rad/s) as well
  const ccwSim = createSim();
  for (let f = 0; f < 240; f++) ccwSim.step(1 / 60, -13.5);
  const ccwDeg = (ccwSim.st.beadElev * 180) / Math.PI;
  assert.ok(Math.abs(ccwDeg - steadyElevDeg[steadyElevDeg.length - 1]) < 0.5, 'Asymmetric CW vs CCW centrifugal lift');
  void testSpeeds;
}

// (c) 40-round forward/reverse grab-and-flick fuzz + long background-tab dt clamp (zero NaN/Infinity)
{
  let seed = 0x7a4e29c3;
  const rand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };

  const sim = createSim();
  for (let round = 0; round < 40; round++) {
    // Grab drum mid-spin
    sim.st.held = true;
    sim.st.pointerTargetOmega = (rand() * 2 - 1) * 24.0;
    for (let k = 0; k < 6; k++) {
      sim.step(0.016);
      sim.st.pointerTargetOmega = (rand() * 2 - 1) * 22.0;
    }
    // Release flick
    sim.st.held = false;
    sim.st.wheelOmega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, (rand() * 2 - 1) * 18.0));
    for (let k = 0; k < 20; k++) sim.step(0.016);

    // Simulate sudden background tab suspension & wakeup spike (e.g. 120 seconds, NaN, negative)
    sim.step(120.0);
    sim.step(0.0);
    sim.step(-5.0);
    sim.step(Number.NaN);

    assert.ok(sim.st.beadElev >= 0 && sim.st.beadElev <= 1.4601, `Bead elevation out of bounds: ${sim.st.beadElev}`);
    assert.ok(Math.abs(sim.st.wheelOmega) <= MAX_OMEGA + 1e-9, `Wheel omega exceeded cap: ${sim.st.wheelOmega}`);
  }
}

console.log('PASS state-test prayer-wheel: monotonic 15-25s coast, centrifugal lift > 50 deg, 40-round bidirectional grab/flick & dt spike fuzz');
