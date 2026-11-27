// Strato Archipelago — keyboard input state.
// One shared Keys object: held keys by code, plus edge-triggered presses
// consumed once per frame by the game loop.
'use strict';
window.SA = window.SA || {};

SA.Input = (function () {
  const held = Object.create(null);
  const pressed = Object.create(null);
  let enabled = false;

  window.addEventListener('keydown', function (ev) {
    if (!enabled) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(ev.code) >= 0) ev.preventDefault();
    if (!held[ev.code]) pressed[ev.code] = true;
    held[ev.code] = true;
  });
  window.addEventListener('keyup', function (ev) { held[ev.code] = false; });
  window.addEventListener('blur', function () {
    for (const k in held) held[k] = false;
  });

  function axis(negCodes, posCodes) {
    let v = 0;
    for (let i = 0; i < negCodes.length; i++) if (held[negCodes[i]]) v -= 1;
    for (let i = 0; i < posCodes.length; i++) if (held[posCodes[i]]) v += 1;
    return v;
  }

  return {
    setEnabled: function (v) { enabled = !!v; },
    // pitch: +1 = nose up with W/Up, -1 = nose down with S/Down.
    // (Was flight-stick style, W = push down; Fadil's live playtest
    // 2026-11-27: "kebalik" — he expects W to climb, S to descend.)
    pitch: function () { return axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']); },
    roll: function () { return axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']); },
    rudder: function () { return axis(['KeyQ'], ['KeyE']); },
    throttleHeld: function () {
      let v = 0;
      if (held['ShiftLeft'] || held['ShiftRight']) v += 1;
      if (held['ControlLeft'] || held['ControlRight']) v -= 1;
      return v;
    },
    brake: function () { return !!held['KeyB']; },
    wasPressed: function (code) {
      if (pressed[code]) { pressed[code] = false; return true; }
      return false;
    },
    endFrame: function () { for (const k in pressed) pressed[k] = false; }
  };
})();
