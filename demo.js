// Six short original tunes, written as notes and turned into sound in the browser.
// Nothing is downloaded and nobody else's music is used.

const RATE = 44100;
const midi = n => 440 * 2 ** ((n - 69) / 12);

export const SONGS = [
  {
    id: 'demo-night-drive', title: 'Night Drive', album: 'City Lights', genre: 'Synthwave', bpm: 104, bars: 24, wave: 'sawtooth', drums: 'four',
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], lead: [76, 0, 74, 72, 0, 72, 74, 0, 76, 0, 79, 76, 0, 74, 72, 0],
    lyrics: '[00:04.60] Streetlights running down the glass\n[00:13.80] Every mile is made to pass\n[00:23.00] Turn the dial and let it glow\n[00:32.30] There is somewhere left to go\n[00:41.50] Hold the wheel and hold the night\n[00:48.00] We are nearly at the light',
  },
  { id: 'demo-neon-rain', title: 'Neon Rain', album: 'City Lights', genre: 'Synthwave', bpm: 92, bars: 20, wave: 'square', drums: 'half', chords: [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]], lead: [69, 0, 0, 72, 0, 74, 0, 0, 77, 0, 74, 0, 72, 0, 0, 0] },
  { id: 'demo-first-light', title: 'First Light', album: 'Quiet Rooms', genre: 'Ambient', bpm: 70, bars: 14, wave: 'sine', drums: 'none', chords: [[48, 55, 64], [45, 52, 60], [53, 60, 69], [43, 50, 59]], lead: [76, 0, 0, 0, 79, 0, 0, 0, 72, 0, 0, 0, 74, 0, 0, 0] },
  { id: 'demo-paper-boats', title: 'Paper Boats', album: 'Quiet Rooms', genre: 'Ambient', bpm: 78, bars: 16, wave: 'triangle', drums: 'none', chords: [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]], lead: [71, 0, 74, 0, 76, 0, 0, 0, 79, 0, 78, 0, 74, 0, 0, 0] },
  { id: 'demo-high-score', title: 'High Score', album: 'Player One', genre: 'Chiptune', bpm: 140, bars: 30, wave: 'square', drums: 'four', chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], lead: [84, 79, 76, 79, 84, 0, 83, 84, 86, 0, 84, 0, 83, 79, 0, 0] },
  { id: 'demo-boss-door', title: 'Boss Door', album: 'Player One', genre: 'Chiptune', bpm: 150, bars: 32, wave: 'sawtooth', drums: 'four', chords: [[45, 48, 52], [45, 48, 52], [41, 45, 48], [44, 47, 52]], lead: [69, 69, 72, 0, 71, 0, 69, 0, 76, 0, 75, 76, 0, 72, 69, 0] },
];

export const demoTracks = SONGS.map(s => ({
  id: s.id, source: 'demo', title: s.title, artist: 'Sonance Originals', album: s.album, genre: s.genre,
  duration: Math.round((s.bars * 240) / s.bpm + 1.5), lyrics: s.lyrics || '',
}));

const cache = new Map();

/** Returns a playable URL for a demo tune, making it the first time it is needed. */
export function demoUrl(id) {
  if (!cache.has(id)) cache.set(id, URL.createObjectURL(toWav(render(SONGS.find(s => s.id === id)))));
  return cache.get(id);
}

const SHAPES = {
  sine: x => Math.sin(2 * Math.PI * x),
  triangle: x => 1 - 4 * Math.abs(x - 0.5),
  square: x => (x < 0.5 ? 0.7 : -0.7),
  sawtooth: x => 2 * x - 1,
};

/** Works out every sample of a tune. Returns the left and right channels, between -1 and 1. */
export function render(song) {
  const beat = 60 / song.bpm;
  const length = song.bars * 4 * beat;
  const left = new Float32Array(Math.ceil((length + 1.5) * RATE));
  const right = new Float32Array(left.length);
  const wet = new Float32Array(left.length);

  const note = (time, pitch, dur, type, gain, cutoff, pan = 0, echo = false) => {
    const shape = SHAPES[type];
    const from = Math.floor(time * RATE);
    const count = Math.min(Math.floor(dur * RATE), left.length - from);
    const attack = Math.min(0.02 + dur * 0.08, 0.4) * RATE;
    const smooth = 1 - Math.exp((-2 * Math.PI * cutoff) / RATE);
    const step = (midi(pitch) * (1 + pan * 0.004)) / RATE;
    const [l, r] = [gain * (1 - pan), gain * (1 + pan)];
    let phase = 0;
    let low = 0;
    for (let i = 0; i < count; i++) {
      phase = (phase + step) % 1;
      low += smooth * (shape(phase) - low);
      const v = low * (i < attack ? i / attack : 1 - (i - attack) / (count - attack));
      left[from + i] += v * l;
      right[from + i] += v * r;
      if (echo) wet[from + i] += v * gain;
    }
  };
  let seed = 1234;
  const hit = (time, gain, dur, dark) => {
    const from = Math.floor(time * RATE);
    let last = 0;
    for (let i = 0; i < dur * RATE && from + i < left.length; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = seed / 1073741823.5 - 1;
      const v = (white - last * (dark ? 0.2 : 0.95)) * gain * Math.exp((-i / RATE / dur) * 5);
      last = white;
      left[from + i] += v;
      right[from + i] += v;
    }
  };
  const kick = time => {
    const from = Math.floor(time * RATE);
    let phase = 0;
    for (let i = 0; i < 0.25 * RATE && from + i < left.length; i++) {
      const t = i / RATE;
      phase += (42 + 100 * Math.exp(-t * 28)) / RATE;
      const v = Math.sin(2 * Math.PI * phase) * 0.6 * Math.exp(-t * 14);
      left[from + i] += v;
      right[from + i] += v;
    }
  };

  const calm = song.drums === 'none';
  for (let bar = 0; bar < song.bars; bar++) {
    const start = bar * 4 * beat;
    const chord = song.chords[bar % song.chords.length];
    chord.forEach((p, i) => note(start, p + 12, 4 * beat, song.wave === 'square' ? 'triangle' : song.wave, 0.09, 1100, (i - 1) * 0.6));
    const steps = calm ? 2 : 8;
    for (let i = 0; i < steps; i++) note(start + (i * 4 * beat) / steps, chord[0] - 12, (3.4 * beat) / steps, 'triangle', 0.26, 500);
    // The tune joins after two bars and rests for the last one
    if (bar >= 2 && bar < song.bars - 1) {
      song.lead.forEach((p, i) => p && note(start + (i * beat) / 4, p, beat * (calm ? 1.6 : 0.42), song.wave, song.wave === 'sine' ? 0.16 : 0.1, 3200, 0.15, true));
    }
    if (!calm && bar >= 1) {
      for (let b = 0; b < 4; b++) {
        if (song.drums === 'four' || b % 2 === 0) kick(start + b * beat);
        if (b % 2 === 1) hit(start + b * beat, 0.13, 0.18, true);
        hit(start + (b + 0.5) * beat, 0.05, 0.05, false);
      }
    }
  }

  const delay = Math.floor(beat * 0.75 * RATE);
  const fade = 2 * RATE;
  for (let i = 0; i < left.length; i++) {
    if (i >= delay) wet[i] += wet[i - delay] * 0.35;
    const echo = i >= delay ? wet[i - delay] * 0.35 : 0;
    const end = Math.min(1, (left.length - i) / fade);
    // tanh keeps loud moments from crackling
    left[i] = Math.tanh((left[i] + echo) * 1.3) * 0.85 * end;
    right[i] = Math.tanh((right[i] + echo) * 1.3) * 0.85 * end;
  }
  return [left, right];
}

function toWav([left, right]) {
  const view = new DataView(new ArrayBuffer(44 + left.length * 4));
  const text = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + left.length * 4, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, left.length * 4, true);
  for (let i = 0, o = 44; i < left.length; i++, o += 4) {
    view.setInt16(o, Math.max(-1, Math.min(1, left[i])) * 32767, true);
    view.setInt16(o + 2, Math.max(-1, Math.min(1, right[i])) * 32767, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}
