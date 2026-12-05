// audio.js — tiny sound engine. Every sound is synthesised with the Web Audio
// API (no audio files). Browsers only allow sound after the player has pressed
// a key or clicked, so the context is created on the first input.

const Sound = (() => {
  let ac = null;
  let master = null;
  let engine = null; // { src, gain }
  let muted = false;

  function init() {
    if (ac) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.5;
      master.connect(ac.destination);
    } catch { ac = null; }
  }

  // One second of white noise, reused by the engine and the explosion.
  let noiseBuf = null;
  function noise() {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  function engineStart() {
    if (!ac || muted) return;
    engineStop();
    const src = ac.createBufferSource();
    src.buffer = noise();
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0, ac.currentTime);
    gain.gain.linearRampToValueAtTime(0.9, ac.currentTime + 0.08);
    src.connect(filter).connect(gain).connect(master);
    src.start();
    engine = { src, gain };
  }

  function engineStop() {
    if (!engine) return;
    const { src, gain } = engine;
    gain.gain.cancelScheduledValues(ac.currentTime);
    gain.gain.setTargetAtTime(0, ac.currentTime, 0.08);
    src.stop(ac.currentTime + 0.5);
    engine = null;
  }

  function tone(freq, start, dur, type = 'sine', vol = 0.25) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, ac.currentTime + start);
    g.gain.linearRampToValueAtTime(vol, ac.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
    o.connect(g).connect(master);
    o.start(ac.currentTime + start);
    o.stop(ac.currentTime + start + dur + 0.05);
  }

  function success() {
    if (!ac || muted) return;
    tone(523, 0, 0.25); tone(659, 0.1, 0.25); tone(784, 0.2, 0.45);
  }

  function boom() {
    if (!ac || muted) return;
    const src = ac.createBufferSource();
    src.buffer = noise();
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200, ac.currentTime);
    filter.frequency.exponentialRampToValueAtTime(60, ac.currentTime + 0.9);
    const g = ac.createGain();
    g.gain.setValueAtTime(1, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 1);
    src.connect(filter).connect(g).connect(master);
    src.start();
    src.stop(ac.currentTime + 1);
  }

  function click() {
    if (!ac || muted) return;
    tone(880, 0, 0.06, 'square', 0.05);
  }

  function toggleMute() {
    muted = !muted;
    if (muted) engineStop();
    return muted;
  }

  return {
    init, engineStart, engineStop, success, boom, click, toggleMute,
    get muted() { return muted; },
  };
})();
