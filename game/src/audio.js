// All sound is synthesized with the Web Audio API: short oscillator blips
// and filtered noise, no audio files and no network. The context is created
// lazily on the first user gesture (browsers block audio before one), and
// every call is a no-op until then, so the game never crashes on a silent
// machine. M toggles mute.
export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.25;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (!context || muted) return;
    try {
      const now = context.currentTime;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + seconds);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + seconds + 0.02);
    } catch {
      // A sound failing must never break the game.
    }
  }

  function noise(seconds, volume, cutoff) {
    if (!context || muted) return;
    try {
      const now = context.currentTime;
      const length = Math.max(1, Math.floor(context.sampleRate * seconds));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = context.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(now);
    } catch {
      // A sound failing must never break the game.
    }
  }

  return {
    ensure,
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    /** A core pickup: the pitch climbs with the combo chain. */
    pickup(combo) {
      const base = 520 * Math.pow(1.059463, Math.min(combo, 12));
      tone(base, 0.12, 'sine', 0.5);
      tone(base * 1.5, 0.1, 'sine', 0.25);
    },
    /** A near-miss graze: a quick high tick. */
    graze() {
      tone(1400, 0.06, 'triangle', 0.3, 1900);
    },
    /** A dash: a short rush of filtered noise. */
    dash() {
      noise(0.18, 0.35, 2400);
    },
    /** Shattering a rock, mine or drone: a low crunch. */
    shatter() {
      noise(0.22, 0.5, 900);
      tone(160, 0.2, 'square', 0.25, 60);
    },
    /** Taking a hit: a dull thud plus a falling tone. */
    hit() {
      tone(220, 0.3, 'sawtooth', 0.4, 55);
      noise(0.25, 0.4, 500);
    },
    /** A wave cleared: a rising three-note fanfare. */
    wave() {
      tone(392, 0.12, 'triangle', 0.4);
      setTimeout(() => tone(523, 0.12, 'triangle', 0.4), 110);
      setTimeout(() => tone(659, 0.2, 'triangle', 0.4), 220);
    },
    /** Game over: a slow descending line. */
    over() {
      tone(330, 0.25, 'triangle', 0.4, 262);
      setTimeout(() => tone(262, 0.25, 'triangle', 0.4, 196), 240);
      setTimeout(() => tone(196, 0.5, 'triangle', 0.4, 98), 480);
    },
  };
}
