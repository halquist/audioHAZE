// Phone orientation as the viewing angle. Reports how far the screen has been
// turned from the pose it is being held in, as x (left/right) and y (up/down)
// in -1..1. `active` stays false until real sensor data arrives, so desktops
// keep the automatic drift.
import * as THREE from 'three';

const RANGE = THREE.MathUtils.degToRad(25); // turn giving about 3/4 of full effect
const RECENTRE = 10; // seconds for a new holding pose to become neutral

export function createMotion() {
  const current = new THREE.Quaternion();
  const neutral = new THREE.Quaternion();
  const delta = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const motion = { active: false, x: 0, y: 0, readings: 0, stop: () => {} };
  let seen = ''; // the last reading, to count only new ones

  function onOrientation({ alpha, beta, gamma }) {
    if (beta === null || gamma === null) return;
    if (`${beta},${gamma}` !== seen) motion.readings += 1;
    seen = `${beta},${gamma}`;
    const rad = THREE.MathUtils.degToRad;
    // quaternions avoid the angle flips beta/gamma have with an upright phone
    current.setFromEuler(euler.set(rad(beta), rad(gamma), rad(alpha ?? 0), 'ZXY'));
    if (!motion.active) neutral.copy(current);
    motion.active = true;
  }

  motion.update = (dt) => {
    if (!motion.active) return;
    neutral.slerp(current, 1 - Math.exp(-dt / RECENTRE));
    // rotation since the neutral pose, in the phone's own axes
    delta.copy(neutral).invert().multiply(current);
    const k = delta.w < 0 ? -2 : 2; // small-angle rotation vector
    const pitch = delta.x * k;
    const turn = delta.y * k;
    // follow the page when it is rotated to landscape
    const a = THREE.MathUtils.degToRad(window.screen.orientation?.angle ?? 0);
    const x = turn * Math.cos(a) + pitch * Math.sin(a);
    const y = pitch * Math.cos(a) - turn * Math.sin(a);
    // ease off toward the limit by distance, not per axis, so that circling the
    // phone gives a circle and never runs into a flat edge
    const r = Math.hypot(x, y) / RANGE;
    const s = r > 1e-4 ? Math.tanh(r) / r / RANGE : 1 / RANGE;
    motion.x = x * s;
    motion.y = y * s;
  };

  const Orientation = window.DeviceOrientationEvent;
  if (!Orientation) return motion;
  // listen straight away; browsers that gate the sensor just stay silent
  window.addEventListener('deviceorientation', onOrientation);
  motion.stop = () => window.removeEventListener('deviceorientation', onOrientation);
  if (typeof Orientation.requestPermission === 'function') {
    // iOS only grants it from a tap. It does not report a click on plain page, so
    // listen for the touch ending too, and ask again if that did not count as one
    // (the end of a scroll does not).
    const taps = ['touchend', 'click'];
    let asking = false;
    let quiet = () => {};
    const ask = () => {
      if (asking) return;
      asking = true;
      Orientation.requestPermission()
        .then(() => quiet())
        .catch(() => { asking = false; });
    };
    quiet = () => taps.forEach((tap) => window.removeEventListener(tap, ask, true));
    taps.forEach((tap) => window.addEventListener(tap, ask, true));
    motion.stop = () => {
      window.removeEventListener('deviceorientation', onOrientation);
      quiet();
    };
  }
  return motion;
}
