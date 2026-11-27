// Strato Archipelago — synthesized sound: engine, wind, chimes, thuds.
// No audio files; everything is WebAudio oscillators and filtered noise.
'use strict';
window.SA = window.SA || {};

SA.Audio = (function () {
  let ctx = null, engineOsc = null, engineOsc2 = null, engineGain = null,
    windSrc = null, windGain = null, windFilter = null, master = null;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);

    engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'square'; engineOsc2.frequency.value = 27.5;
    const eg = ctx.createGain(); eg.gain.value = 0.0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineOsc.connect(lp); engineOsc2.connect(lp); lp.connect(eg); eg.connect(master);
    engineOsc.start(); engineOsc2.start();
    engineGain = eg;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 600; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    windSrc.start();
  }

  function update(throttle, speedKts, onGround) {
    if (!ctx) return;
    const rpm = 50 + throttle * 65 + (onGround ? 0 : 6);
    engineOsc.frequency.value = rpm;
    engineOsc2.frequency.value = rpm * 0.5;
    engineGain.gain.value = 0.015 + throttle * 0.05;
    const w = Math.max(0, (speedKts - 25) / 190);
    windGain.gain.value = w * 0.14;
    windFilter.frequency.value = 380 + speedKts * 3.4;
  }

  function blip(freq, dur, type, vol, when) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    const t0 = ctx.currentTime + (when || 0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.16, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function ringChime() { blip(880, 0.22, 'sine', 0.18); blip(1318, 0.3, 'sine', 0.14, 0.07); }
  function thud(strength) {
    if (!ctx) return;
    blip(68, 0.28, 'sine', Math.min(0.4, 0.12 + strength * 0.05));
    blip(44, 0.4, 'triangle', 0.2, 0.02);
  }
  function alarm() { blip(620, 0.14, 'square', 0.05); }
  function fanfare() {
    const seq = [523, 659, 784, 1046];
    for (let i = 0; i < seq.length; i++) blip(seq[i], 0.32, 'triangle', 0.16, i * 0.13);
  }
  return { init: init, update: update, ringChime: ringChime, thud: thud, alarm: alarm, fanfare: fanfare };
})();
