// Small pure helpers. No page access here, so they can be tested with Node.

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function formatTotal(tracks) {
  const minutes = Math.round(tracks.reduce((sum, t) => sum + (t.duration || 0), 0) / 60);
  return minutes < 1 ? 'under 1 min' : `${minutes} min`;
}

/** Reads LRC lyrics: "[01:23.45] words". A line may carry several times. */
export function parseLrc(text) {
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const words = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, m, s, f] of times) {
      if (words) lines.push({ time: Number(m) * 60 + Number(s) + (f ? Number(`0.${f}`) : 0), text: words });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

/** Index of the line being sung, or -1 before the first one. */
export function activeLine(lines, time) {
  let active = -1;
  for (let i = 0; i < lines.length && lines[i].time <= time; i++) active = i;
  return active;
}

/** The video id from any common YouTube link, or null. */
export function youtubeId(input) {
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  }
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}

/** Title, artist, album and cover from an MP3's ID3v2.3 or v2.4 tag. */
export function parseId3(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 10 || String.fromCharCode(...bytes.subarray(0, 3)) !== 'ID3') return {};
  const version = bytes[3];
  if (version !== 3 && version !== 4) return {};
  const syncsafe = o => (bytes[o] << 21) | (bytes[o + 1] << 14) | (bytes[o + 2] << 7) | bytes[o + 3];
  const plain = o => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  const end = Math.min(bytes.length, 10 + syncsafe(6));
  const names = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TCON: 'genre' };
  const encodings = ['iso-8859-1', 'utf-16', 'utf-16be', 'utf-8'];
  const tag = {};
  let at = 10;
  if (bytes[5] & 0x40) at += version === 4 ? syncsafe(10) : plain(10) + 4;
  while (at + 10 <= end && bytes[at]) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4));
    const size = version === 4 ? syncsafe(at + 4) : plain(at + 4);
    const start = at + 10;
    if (!size || start + size > end) break;
    const body = bytes.subarray(start, start + size);
    if (names[id]) {
      const text = new TextDecoder(encodings[body[0]] || 'utf-8').decode(body.subarray(1));
      tag[names[id]] = text.split('\0')[0].trim();
    } else if (id === 'APIC') {
      const mimeEnd = body.indexOf(0, 1);
      const mime = new TextDecoder().decode(body.subarray(1, mimeEnd));
      const wide = body[0] === 1 || body[0] === 2;
      let i = mimeEnd + 2;
      while (i < body.length && !(body[i] === 0 && (!wide || body[i + 1] === 0))) i += wide ? 2 : 1;
      if (/^image\/(jpe?g|png|webp)$/.test(mime)) tag.cover = { mime, data: body.slice(i + (wide ? 2 : 1)) };
    }
    at = start + size;
  }
  return tag;
}

/** Fallback details from a file name such as "Artist - Title.mp3". */
export function detailsFromName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const [artist, ...rest] = base.split(' - ');
  return rest.length ? { artist: artist.trim(), title: rest.join(' - ').trim() } : { artist: 'Unknown artist', title: base };
}

/** Every index once, in random order, starting with `first`. */
export function shuffledOrder(length, first, random = Math.random) {
  const rest = [...Array(length).keys()].filter(i => i !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first >= 0 && first < length ? [first, ...rest] : rest;
}

export function searchTracks(tracks, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return tracks.filter(t => {
    const text = `${t.title} ${t.artist} ${t.album} ${t.genre}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
}

/** Groups tracks by album or artist, keeping their order. */
export function groupBy(tracks, key) {
  const groups = new Map();
  for (const t of tracks) {
    const name = t[key] || 'Unknown';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(t);
  }
  return [...groups].map(([name, items]) => ({ name, tracks: items }));
}

/** A cover drawn from the name, so the app needs no stock photos. */
export function coverArt(seed) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const next = max => {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return h % max;
  };
  const [hue, hue2] = [[14, 330], [262, 200], [338, 268], [204, 250], [286, 20], [176, 220], [32, 350], [232, 300]][next(8)];
  const rings = Array.from({ length: 5 }, (_, i) => {
    const r = 26 + i * (16 + next(12));
    return `<circle cx="${70 + next(160)}" cy="${70 + next(160)}" r="${r}" fill="none" stroke="hsl(${hue2} 90% ${60 + i * 6}%)" stroke-opacity="${0.75 - i * 0.12}" stroke-width="${3 + next(9)}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 75% 42%)"/><stop offset="1" stop-color="hsl(${hue2} 80% 16%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/>${rings}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
