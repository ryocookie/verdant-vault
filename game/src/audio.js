// Tiny WebAudio sound effects for The Verdant Vault, all synthesised in
// code: a soft leaf-rustle step, a moonseed chime, a hedge bump, a click
// and a short gate fanfare. The context is created only after the first
// user gesture (ensure), and M mutes everything.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      context = new AudioCtor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      context = null;
    }
  }

  function tone(freqFrom, freqTo, seconds, type, gainValue, delay) {
    if (context === null || muted) return;
    const start = context.currentTime + (delay || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + seconds);
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  /** A short filtered noise puff: boots on leaves and stone. */
  function rustle() {
    if (context === null || muted) return;
    const seconds = 0.07;
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.value = 0.10;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }

  return {
    ensure,
    step() {
      rustle();
      tone(150, 110, 0.05, 'triangle', 0.05, 0);
    },
    seed() {
      tone(880, 880, 0.14, 'sine', 0.16, 0);
      tone(1318, 1318, 0.22, 'sine', 0.12, 0.07);
    },
    gate() {
      tone(523, 523, 0.16, 'triangle', 0.16, 0);
      tone(659, 659, 0.16, 'triangle', 0.16, 0.11);
      tone(784, 784, 0.16, 'triangle', 0.16, 0.22);
      tone(1046, 1046, 0.34, 'triangle', 0.18, 0.33);
    },
    bump() {
      tone(95, 70, 0.08, 'sine', 0.10, 0);
    },
    click() {
      tone(620, 520, 0.05, 'triangle', 0.08, 0);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
