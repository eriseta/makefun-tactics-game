// Emberfall Tactics — procedural WebAudio sound. No audio files: every
// effect is a short oscillator/noise envelope, and the title screen gets a
// slow two-oscillator dusk drone. The context is created lazily on the
// first user gesture so browsers never block it, and M toggles mute.

let ctx = null;
let muted = false;
let droneNodes = null;

function ensureCtx() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (muted) stopDrone();
  return muted;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const env = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, gain = 0.1, filterFreq = 1200, delay = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const env = ac.createGain();
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(env).connect(ac.destination);
  src.start(t0);
}

// Named effects the game logic triggers. Each is a tiny composed gesture:
// a sword is a noise swish plus a metallic ping, a bow is a plucked string
// arpeggio, fire is filtered noise under a falling saw.
export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.06); },
  move() { noise(0.12, 0.03, 600); tone(220, 0.1, 'sine', 0.03, 180); },
  sword() { noise(0.16, 0.12, 3200); tone(1400, 0.18, 'square', 0.03, 700); },
  bow() { tone(880, 0.14, 'triangle', 0.09, 440); noise(0.2, 0.04, 2400, 0.03); },
  fire() { noise(0.4, 0.14, 900); tone(320, 0.38, 'sawtooth', 0.05, 90); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, 0.3, 'sine', 0.07, null, i * 0.09)); },
  shield() { tone(392, 0.25, 'triangle', 0.09); tone(587, 0.3, 'triangle', 0.06, null, 0.08); },
  hit() { noise(0.12, 0.14, 700); tone(140, 0.14, 'sine', 0.12, 70); },
  miss() { noise(0.18, 0.05, 4000); },
  death() { tone(300, 0.5, 'sawtooth', 0.07, 55); noise(0.4, 0.08, 500, 0.05); },
  levelup() { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.28, 'triangle', 0.08, null, i * 0.1)); },
  turn() { tone(494, 0.16, 'triangle', 0.07); tone(740, 0.2, 'triangle', 0.07, null, 0.12); },
  enemyTurn() { tone(370, 0.2, 'triangle', 0.07); tone(262, 0.26, 'triangle', 0.07, null, 0.13); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.09, null, i * 0.16)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, null, i * 0.2)); },
  click() { tone(520, 0.05, 'triangle', 0.05); },
  error() { tone(180, 0.16, 'square', 0.05, 140); },
};

// A quiet ambient drone for the title screen: two detuned triangles through
// a slow gain LFO, like wind over embers. Started on first interaction.
export function startDrone() {
  if (muted || droneNodes) return;
  const ac = ensureCtx();
  if (!ac) return;
  const gain = ac.createGain();
  gain.gain.value = 0.035;
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 0.015;
  lfo.connect(lfoGain).connect(gain.gain);
  const oscs = [110, 164.8, 220.5].map((f) => {
    const o = ac.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    o.connect(gain);
    o.start();
    return o;
  });
  gain.connect(ac.destination);
  lfo.start();
  droneNodes = { gain, oscs, lfo };
}

export function stopDrone() {
  if (!droneNodes) return;
  const { gain, oscs, lfo } = droneNodes;
  droneNodes = null;
  const ac = ctx;
  if (ac) gain.gain.linearRampToValueAtTime(0.0001, ac.currentTime + 0.4);
  setTimeout(() => { oscs.forEach((o) => o.stop()); lfo.stop(); }, 500);
}
