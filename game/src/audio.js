// Procedural sound: every effect is synthesized with WebAudio oscillators and
// filtered noise, so the game ships no audio files at all. Nothing plays until
// the first user gesture unlocks the AudioContext.
export function createSoundBank() {
  return {
    ctx: null,
    enabled: true,
    crackleTimer: 0,
  };
}

export function unlockAudio(bank) {
  if (!bank.ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      bank.ctx = new AC();
    } catch {
      bank.ctx = null;
    }
  }
  if (bank.ctx && bank.ctx.state === 'suspended') bank.ctx.resume();
}

function tone(bank, freq, dur, type, gain, slideTo) {
  if (!bank.ctx || !bank.enabled) return;
  const t = bank.ctx.currentTime;
  const osc = bank.ctx.createOscillator();
  const g = bank.ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(gain || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(bank.ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(bank, dur, filterFreq, gain) {
  if (!bank.ctx || !bank.enabled) return;
  const t = bank.ctx.currentTime;
  const len = Math.max(1, Math.floor(bank.ctx.sampleRate * dur));
  const buf = bank.ctx.createBuffer(1, len, bank.ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = bank.ctx.createBufferSource();
  src.buffer = buf;
  const filter = bank.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = bank.ctx.createGain();
  g.gain.setValueAtTime(gain || 0.15, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(bank.ctx.destination);
  src.start(t);
}

// One named sound per game event. Keep the names verbs the game already uses.
export function playSound(bank, name) {
  if (!bank.ctx || !bank.enabled) return;
  switch (name) {
    case 'chop': // axe biting wood
      noiseBurst(bank, 0.09, 900, 0.22);
      tone(bank, 140, 0.08, 'triangle', 0.1, 70);
      break;
    case 'mine': // pick on stone
      tone(bank, 1180, 0.07, 'square', 0.05, 700);
      noiseBurst(bank, 0.06, 2400, 0.12);
      break;
    case 'pick': // berry pluck
      tone(bank, 660, 0.09, 'sine', 0.12, 990);
      break;
    case 'swing': // axe through air
      noiseBurst(bank, 0.12, 1600, 0.08);
      break;
    case 'hit': // axe landing on a wolf
      noiseBurst(bank, 0.12, 700, 0.25);
      tone(bank, 180, 0.12, 'sawtooth', 0.1, 60);
      break;
    case 'hurt': // the player takes a bite
      tone(bank, 220, 0.18, 'sawtooth', 0.14, 90);
      break;
    case 'eat':
      tone(bank, 420, 0.07, 'sine', 0.12, 300);
      setTimeout(() => tone(bank, 520, 0.07, 'sine', 0.1, 340), 90);
      break;
    case 'build': // timber thunk
      tone(bank, 120, 0.16, 'triangle', 0.2, 60);
      noiseBurst(bank, 0.08, 500, 0.15);
      break;
    case 'torch':
      noiseBurst(bank, 0.25, 3200, 0.1);
      tone(bank, 880, 0.12, 'sine', 0.06, 1320);
      break;
    case 'howl': // a wolf calls in the dark
      tone(bank, 520, 0.9, 'sine', 0.05, 780);
      setTimeout(() => tone(bank, 700, 0.7, 'sine', 0.04, 460), 500);
      break;
    case 'night': // dusk bell: danger is coming
      tone(bank, 196, 0.7, 'triangle', 0.12, 185);
      setTimeout(() => tone(bank, 147, 0.9, 'triangle', 0.1, 140), 350);
      break;
    case 'dawn': // morning chime
      tone(bank, 523, 0.25, 'sine', 0.1);
      setTimeout(() => tone(bank, 659, 0.25, 'sine', 0.1), 140);
      setTimeout(() => tone(bank, 784, 0.4, 'sine', 0.1), 280);
      break;
    case 'death':
      tone(bank, 330, 1.1, 'sawtooth', 0.1, 55);
      break;
    case 'click':
      tone(bank, 740, 0.05, 'sine', 0.08);
      break;
    default:
      break;
  }
}

// Fire crackle: called every frame while a campfire is on screen; it pops at
// random intervals instead of looping a sample.
export function updateFireCrackle(bank, campfireOnScreen, dt) {
  if (!bank.ctx || !bank.enabled) return;
  bank.crackleTimer -= dt;
  if (campfireOnScreen && bank.crackleTimer <= 0) {
    bank.crackleTimer = 0.12 + Math.random() * 0.35;
    noiseBurst(bank, 0.05, 2800 + Math.random() * 1500, 0.05 + Math.random() * 0.05);
  }
}
