import { Player, BANDS, PRESETS } from './audio.js';
import { demoTracks, demoUrl } from './demo.js';
import { saved, allTracks, saveTrack, deleteTrack } from './store.js';
import { activeLine, coverArt, detailsFromName, formatDuration, formatTotal, groupBy, parseId3, parseLrc, searchTracks, shuffledOrder, youtubeId } from './core.js';

const $ = id => document.getElementById(id);
const ICON = { play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zm8 0h4v14h-4z' };
const player = new Player('youtubePlayer');

const state = {
  tracks: [...demoTracks],
  liked: new Set(saved.get('liked', [])),
  playlists: saved.get('playlists', []),
  /** What is playing: the list it came from, the order to play it in, and the place in that order. */
  playing: { list: [], order: [], at: -1 },
  queue: [],
  current: null,
  shuffle: saved.get('shuffle', false),
  repeat: saved.get('repeat', 'off'),
  lyrics: [],
  failures: 0,
};
const urls = new Map();
const covers = new Map();
const byId = id => state.tracks.find(t => t.id === id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Builds an element. Text is always set as text, so song names can never run as code. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(c => c !== null && c !== undefined));
  return node;
}

function coverOf(track) {
  if (track.source === 'youtube') return `https://i.ytimg.com/vi/${track.videoId}/mqdefault.jpg`;
  if (!covers.has(track.id)) covers.set(track.id, track.cover ? URL.createObjectURL(track.cover) : coverArt(track.album === 'Unknown album' ? track.title : track.album + track.artist));
  return covers.get(track.id);
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}

// ---------- Playing ----------

function sourceOf(track) {
  if (track.source === 'demo') return demoUrl(track.id);
  if (!urls.has(track.id)) urls.set(track.id, URL.createObjectURL(track.file));
  return urls.get(track.id);
}

function playFrom(list, index) {
  state.playing.list = [...list];
  state.playing.order = state.shuffle ? shuffledOrder(list.length, index) : list.map((_, i) => i);
  state.playing.at = state.playing.order.indexOf(index);
  start(list[index]);
}

function start(track) {
  state.current = track;
  $('videoCard').hidden = track.source !== 'youtube';
  if (track.source === 'youtube') player.playVideo(track.videoId);
  else player.playUrl(sourceOf(track));
  showCurrent();
}

function next(automatic = false) {
  if (automatic && state.repeat === 'one' && state.current) return start(state.current);
  if (state.queue.length) return start(state.queue.shift());
  const { list, order } = state.playing;
  if (!list.length) return;
  let at = state.playing.at + 1;
  if (at >= order.length) {
    if (automatic && state.repeat === 'off') return drawPlayState();
    if (state.shuffle) state.playing.order = shuffledOrder(list.length, -1);
    at = 0;
  }
  state.playing.at = at;
  start(list[state.playing.order[at]]);
}

function previous() {
  if (player.time > 3 || state.playing.at <= 0) return player.seek(0);
  state.playing.at -= 1;
  start(state.playing.list[state.playing.order[state.playing.at]]);
}

function toggle() {
  if (!state.current) {
    if (state.tracks.length) playFrom(state.tracks, 0);
  } else if (player.playing) player.pause();
  else player.resume();
}

function showCurrent() {
  const t = state.current;
  if (!t) return;
  $('playerTitle').textContent = t.title;
  $('playerArtist').textContent = t.artist;
  $('playerCover').src = coverOf(t);
  $('nowTitle').textContent = t.title;
  $('nowArtist').textContent = t.artist;
  $('eqNote').textContent = t.source === 'youtube' ? 'YouTube plays in its own player, so the equaliser does not change it.' : 'Works with your files and the demo tunes.';
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album });
  }
  showLyrics();
  drawQueue();
  drawLikes();
  drawPlayState();
  drawTime();
}

function drawPlayState() {
  const on = player.playing;
  $('playBtn').querySelector('path').setAttribute('d', on ? ICON.pause : ICON.play);
  $('playBtn').setAttribute('aria-label', on ? 'Pause' : 'Play');
  $('playBtn').title = on ? 'Pause' : 'Play';
  document.title = on ? `${state.current.title} · Sonance` : 'Sonance: a player for your own music';
  document.querySelectorAll('.track-row').forEach(r => r.classList.toggle('playing', r.dataset.id === state.current?.id));
}

function drawTime() {
  const total = player.duration || state.current?.duration || 0;
  $('currentTime').textContent = formatDuration(player.time);
  $('totalTime').textContent = formatDuration(total);
  if (!seeking) setSlider($('seekInput'), total ? (player.time / total) * 1000 : 0);
  const line = activeLine(state.lyrics, player.time);
  if (line !== shownLine && $('nowPanel').classList.contains('open')) {
    shownLine = line;
    [...$('lyricsLines').children].forEach((n, i) => n.classList.toggle('active', i === line));
    if (line >= 0) $('lyricsLines').children[line].scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

function setSlider(input, value) {
  input.value = value;
  input.style.setProperty('--at', `${(input.value / input.max) * 100}%`);
}

player.addEventListener('state', () => {
  if (player.playing) state.failures = 0;
  drawPlayState();
});
player.addEventListener('time', drawTime);
player.addEventListener('ended', () => next(true));
player.addEventListener('failed', () => {
  drawPlayState();
  toast(state.current?.source === 'youtube' ? 'YouTube could not play this. Its owner may not allow it here, or you may be offline.' : 'This file could not be played.');
  // Skip one bad song, but never race through a whole list of them
  if (++state.failures < 3 && state.playing.at + 1 < state.playing.order.length) setTimeout(() => next(true), 1500);
});
player.addEventListener('info', async () => {
  const t = state.current;
  const total = Math.round(player.duration);
  if (t?.source === 'youtube' && total && t.duration !== total) {
    t.duration = total;
    await saveTrack(t).catch(() => {});
  }
});
setInterval(() => player.mode === 'video' && player.playing && drawTime(), 500);

// ---------- Queue, likes and playlists ----------

function addToQueue(track) {
  state.queue.push(track);
  drawQueue();
  toast(`Added “${track.title}” to the queue`);
}

function queueText(t) {
  return [el('img', { class: 'queue-thumb', src: coverOf(t), alt: '' }), el('div', { class: 'queue-text' }, t.title, el('small', {}, t.artist))];
}

function drawQueue() {
  $('queueCurrent').replaceChildren(state.current ? el('div', { class: 'queue-current-card' }, ...queueText(state.current)) : el('p', { class: 'empty-small' }, 'Nothing yet.'));
  const { list, order, at } = state.playing;
  const later = order.slice(at + 1, at + 11).map(i => list[i]);
  const items = state.queue.map((t, i) =>
    el('div', { class: 'queue-item' }, ...queueText(t), el('button', { type: 'button', 'aria-label': `Remove ${t.title} from the queue`, onclick: () => { state.queue.splice(i, 1); drawQueue(); } }, '✕')),
  );
  items.push(...later.map(t => el('div', { class: 'queue-item' }, ...queueText(t))));
  $('queueList').replaceChildren(...(items.length ? items : [el('p', { class: 'empty-small' }, 'Use + beside a song to line it up.')]));
}

function toggleLike(track) {
  if (!state.liked.delete(track.id)) state.liked.add(track.id);
  saved.set('liked', [...state.liked]);
  drawLikes();
  if (location.hash === '#/liked') route();
}

function drawLikes() {
  const on = state.current && state.liked.has(state.current.id);
  $('likeBtn').classList.toggle('liked', Boolean(on));
  $('likeBtn').setAttribute('aria-pressed', String(Boolean(on)));
}

function savePlaylists() {
  saved.set('playlists', state.playlists);
  drawPlaylists();
}

function drawPlaylists() {
  $('playlistNavList').replaceChildren(
    ...(state.playlists.length
      ? state.playlists.map(p => el('a', { class: 'playlist-link', href: `#/playlist/${p.id}` }, el('img', { class: 'pl-img', src: coverArt(p.id + p.name), alt: '' }), el('div', { class: 'pl-info' }, el('div', { class: 'pl-name' }, p.name), el('div', { class: 'pl-sub' }, plural(p.trackIds.length, 'song')))))
      : [el('p', { class: 'empty-small' }, 'No playlists yet.')]),
  );
}

async function newPlaylist(trackId) {
  const name = await askText('New playlist', 'Name', '');
  if (!name) return;
  const playlist = { id: crypto.randomUUID(), name, trackIds: trackId ? [trackId] : [] };
  state.playlists.push(playlist);
  savePlaylists();
  if (trackId) toast(`Added to “${name}”`);
  else location.hash = `#/playlist/${playlist.id}`;
}

/** Asks for a line of text, or a long text when `long` is set. Gives null when cancelled. */
function askText(title, label, value, long = false) {
  const [field, other] = long ? [$('textArea'), $('textInput')] : [$('textInput'), $('textArea')];
  $('textTitle').textContent = title;
  $('textLabel').textContent = label;
  $('textLabel').htmlFor = field.id;
  other.hidden = true;
  field.hidden = false;
  field.value = value;
  $('textDialog').returnValue = '';
  $('textDialog').showModal();
  field.focus();
  return new Promise(resolve => {
    $('textDialog').addEventListener('close', () => resolve($('textDialog').returnValue === 'save' ? field.value.trim() : null), { once: true });
  });
}

function openMenu(button, track, playlist) {
  const item = (label, action) => el('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(); action(); } }, label);
  const items = [item('Add to queue', () => addToQueue(track))];
  for (const p of state.playlists) {
    if (p.trackIds.includes(track.id)) continue;
    items.push(item(`Add to ${p.name}`, () => { p.trackIds.push(track.id); savePlaylists(); toast(`Added to “${p.name}”`); }));
  }
  items.push(item('Add to new playlist', () => newPlaylist(track.id)));
  if (playlist) items.push(item('Remove from this playlist', () => { playlist.trackIds = playlist.trackIds.filter(id => id !== track.id); savePlaylists(); route(); }));
  if (track.source !== 'demo') items.push(item('Delete from Sonance', () => removeTrack(track)));
  const menu = $('rowMenu');
  menu.replaceChildren(...items);
  menu.hidden = false;
  const box = button.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(box.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${box.bottom + menu.offsetHeight > innerHeight ? Math.max(8, box.top - menu.offsetHeight) : box.bottom}px`;
  menu.firstChild.focus();
}
const closeMenu = () => ($('rowMenu').hidden = true);

async function removeTrack(track) {
  if (!confirm(`Delete “${track.title}” from Sonance? The original on your device is not touched.`)) return;
  await deleteTrack(track.id);
  state.tracks = state.tracks.filter(t => t.id !== track.id);
  state.queue = state.queue.filter(t => t.id !== track.id);
  state.playlists.forEach(p => (p.trackIds = p.trackIds.filter(id => id !== track.id)));
  state.liked.delete(track.id);
  saved.set('liked', [...state.liked]);
  savePlaylists();
  drawQueue();
  route();
}

// ---------- Adding music ----------

async function addFiles(files) {
  const all = [...files];
  const base = f => f.name.replace(/\.[^.]+$/, '').toLowerCase();
  const words = new Map(await Promise.all(all.filter(f => /\.lrc$/i.test(f.name)).map(async f => [base(f), await f.text()])));
  const music = all.filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(f.name));
  let added = 0;
  let failed = 0;
  for (const file of music) {
    const id = `file-${file.name}-${file.size}`;
    if (byId(id)) continue;
    try {
      const tag = parseId3(await file.slice(0, 8 * 1024 * 1024).arrayBuffer());
      const guess = detailsFromName(file.name);
      const track = {
        id, source: 'file', file,
        title: tag.title || guess.title,
        artist: tag.artist || guess.artist,
        album: tag.album || 'Unknown album',
        genre: tag.genre?.replace(/^\(\d+\)/, '') || '',
        cover: tag.cover ? new Blob([tag.cover.data], { type: tag.cover.mime }) : null,
        duration: await lengthOf(file),
        lyrics: words.get(base(file)) || '',
        added: Date.now(),
      };
      await saveTrack(track);
      state.tracks.push(track);
      added++;
    } catch {
      failed++;
    }
  }
  // Lyrics may also be added later for songs that are already here
  let matched = 0;
  for (const [name, text] of words) {
    const track = state.tracks.find(t => t.source === 'file' && base(t.file) === name);
    if (track && track.lyrics !== text) {
      track.lyrics = text;
      await saveTrack(track);
      matched++;
    }
  }
  if (state.current) showLyrics();
  route();
  if (failed) toast(`${plural(failed, 'file')} could not be added. The browser may be out of space or may not support the format.`);
  else if (added) toast(`Added ${plural(added, 'song')}`);
  else if (matched) toast(`Added lyrics to ${plural(matched, 'song')}`);
  else toast(music.length ? 'Those songs are already here.' : 'No music files were found.');
}

/** Song length in seconds. Fails when the browser cannot read the file. */
function lengthOf(file) {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const done = action => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      action();
    };
    const timer = setTimeout(() => done(() => reject(new Error('Timed out'))), 10000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(() => resolve(Number.isFinite(audio.duration) ? audio.duration : 0));
    audio.onerror = () => done(() => reject(new Error('Unsupported file')));
    audio.src = url;
  });
}

async function addLink(link) {
  const videoId = youtubeId(link);
  if (!videoId) return 'That is not a YouTube video link.';
  const id = `yt-${videoId}`;
  if (byId(id)) return 'That video is already here.';
  let info;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`);
    if (!res.ok) return 'YouTube says this video is private or does not exist.';
    info = await res.json();
  } catch {
    return 'YouTube could not be reached. Check your connection.';
  }
  const track = { id, source: 'youtube', videoId, title: info.title, artist: info.author_name, album: 'YouTube', genre: 'Video', duration: 0, lyrics: '', added: Date.now() };
  await saveTrack(track);
  state.tracks.push(track);
  route();
  toast(`Added “${track.title}”`);
  return null;
}

// ---------- Pages ----------

function trackTable(tracks, playlist) {
  const body = el('div', { class: 'tracks-table-body' });
  tracks.forEach((t, i) => {
    const like = el('button', { type: 'button', class: state.liked.has(t.id) ? 'liked' : '', 'aria-label': `Like ${t.title}`, title: 'Like' }, state.liked.has(t.id) ? '♥' : '♡');
    const more = el('button', { type: 'button', 'aria-label': `More for ${t.title}`, title: 'More' }, '⋯');
    const row = el('div', { class: 'track-row' },
      el('div', { class: 'track-row-num' }, el('button', { type: 'button', 'aria-label': `Play ${t.title}` }, el('span', { class: 'num-text' }, String(i + 1)), el('span', { class: 'play-mark' }, '▶'))),
      el('div', { class: 'track-title-cell' }, el('img', { class: 'track-cover-mini', src: coverOf(t), alt: '', loading: 'lazy' }), el('div', { class: 'track-title-col' }, el('span', { class: 'track-title-text' }, t.title), el('span', { class: 'track-artist-text' }, t.artist))),
      el('div', { class: 'track-album-cell' }, t.album),
      el('div', { class: 'track-genre-cell' }, t.genre),
      el('div', { class: 'track-time-cell' }, t.duration ? formatDuration(t.duration) : ''),
      el('div', { class: 'row-actions' }, like, more),
    );
    row.dataset.id = t.id;
    row.classList.toggle('playing', t.id === state.current?.id);
    row.addEventListener('click', () => playFrom(tracks, i));
    like.addEventListener('click', e => {
      e.stopPropagation();
      toggleLike(t);
      like.classList.toggle('liked', state.liked.has(t.id));
      like.textContent = state.liked.has(t.id) ? '♥' : '♡';
    });
    more.addEventListener('click', e => {
      e.stopPropagation();
      openMenu(more, t, playlist);
    });
    body.append(row);
  });
  const heads = [['num', '#'], ['title', 'Title'], ['album', 'Album'], ['genre', 'Genre'], ['time', 'Time'], ['action', '']];
  return el('section', { class: 'tracks-list-section' }, el('div', { class: 'tracks-table-header' }, ...heads.map(([c, t]) => el('div', { class: `col-${c}` }, t))), body);
}

function listPage({ kicker, title, cover, tracks, empty, playlist, extra = [] }) {
  const hero = el('section', { class: 'playlist-hero' },
    el('div', { class: 'hero-cover-wrapper' }, el('img', { class: 'hero-cover-img', src: cover, alt: '' })),
    el('div', { class: 'hero-text-content' }, el('span', { class: 'hero-kicker' }, kicker), el('h1', { class: 'hero-heading' }, title), el('div', { class: 'hero-meta' }, tracks.length ? `${plural(tracks.length, 'song')} · ${formatTotal(tracks)}` : 'No songs yet')),
  );
  const actions = el('div', { class: 'hero-action-bar' }, tracks.length ? el('button', { class: 'btn btn-primary', type: 'button', id: 'playAllBtn', onclick: () => playFrom(tracks, state.shuffle ? Math.floor(Math.random() * tracks.length) : 0) }, 'Play') : null, ...extra);
  return [hero, actions, tracks.length ? trackTable(tracks, playlist) : emptyState('Nothing here yet', empty)];
}

function emptyState(title, text, button) {
  return el('div', { class: 'empty-state' }, el('h2', {}, title), el('p', {}, text), button);
}
const heading = (title, first) => el('div', { class: `section-title-bar${first ? ' first' : ''}` }, el('h2', {}, title));
const link = (kind, name) => `#/${kind}/${encodeURIComponent(name)}`;

function albumCards(tracks) {
  return el('div', { class: 'card-row' }, ...groupBy(tracks, 'album').map(a => el('a', { class: 'album-card', href: link('album', a.name) }, el('div', { class: 'album-cover-box' }, el('img', { class: 'album-cover-img', src: coverOf(a.tracks[0]), alt: '' })), el('div', { class: 'album-title-text' }, a.name), el('div', { class: 'album-artist-text' }, new Set(a.tracks.map(t => t.artist)).size > 1 ? 'Various artists' : a.tracks[0].artist))));
}

function artistCards(tracks) {
  return el('div', { class: 'card-row' }, ...groupBy(tracks, 'artist').map(a => el('a', { class: 'artist-card', href: link('artist', a.name) }, el('div', { class: 'artist-avatar-box' }, el('img', { class: 'artist-avatar-img', src: coverOf(a.tracks[0]), alt: '' })), el('div', { class: 'artist-name-text' }, a.name), el('div', { class: 'album-artist-text' }, plural(a.tracks.length, 'song')))));
}

const addButton = () => el('button', { class: 'btn btn-secondary', type: 'button', onclick: () => $('addDialog').showModal() }, 'Add your music');

const pages = {
  home() {
    const own = state.tracks.filter(t => t.source !== 'demo').sort((a, b) => b.added - a.added);
    const page = listPage({ kicker: own.length ? 'Recently added' : 'Demo tunes', title: own.length ? 'Your music' : 'Press play', cover: coverOf(own[0] || demoTracks[0]), tracks: own.length ? own.slice(0, 12) : demoTracks, extra: [addButton()] });
    return [...page, heading('Albums'), albumCards(state.tracks)];
  },
  songs: () => listPage({ kicker: 'Library', title: 'All songs', cover: coverArt('all songs'), tracks: state.tracks, extra: [addButton()] }),
  albums: () => [heading('Albums', true), albumCards(state.tracks)],
  artists: () => [heading('Artists', true), artistCards(state.tracks)],
  liked: () => listPage({ kicker: 'Library', title: 'Liked songs', cover: coverArt('liked songs'), tracks: state.tracks.filter(t => state.liked.has(t.id)), empty: 'Use the heart beside a song to keep it here.' }),
  album(name) {
    const tracks = state.tracks.filter(t => t.album === name);
    return tracks.length ? listPage({ kicker: 'Album', title: name, cover: coverOf(tracks[0]), tracks }) : null;
  },
  artist(name) {
    const tracks = state.tracks.filter(t => t.artist === name);
    return tracks.length ? listPage({ kicker: 'Artist', title: name, cover: coverOf(tracks[0]), tracks }) : null;
  },
  playlist(id) {
    const p = state.playlists.find(x => x.id === id);
    if (!p) return null;
    const rename = async () => {
      const name = await askText('Rename playlist', 'Name', p.name);
      if (name) { p.name = name; savePlaylists(); route(); }
    };
    const remove = () => {
      if (!confirm(`Delete the playlist “${p.name}”? Its songs stay in your library.`)) return;
      state.playlists = state.playlists.filter(x => x !== p);
      savePlaylists();
      location.hash = '#/home';
    };
    return listPage({ kicker: 'Playlist', title: p.name, cover: coverArt(p.id + p.name), tracks: p.trackIds.map(byId).filter(Boolean), playlist: p, empty: 'Use ⋯ beside any song to add it to this playlist.', extra: [el('button', { class: 'btn btn-secondary', type: 'button', onclick: rename }, 'Rename'), el('button', { class: 'btn btn-secondary', type: 'button', onclick: remove }, 'Delete')] });
  },
  search(query) {
    const found = searchTracks(state.tracks, query);
    return found.length ? [heading(`Results for “${query}”`, true), trackTable(found)] : [emptyState(`Nothing matches “${query}”`, 'Search looks at song, artist, album and genre names in your own music.', addButton())];
  },
};

function route() {
  closeMenu();
  let [, view, value] = location.hash.match(/^#\/(\w+)(?:\/(.*))?$/) || [null, 'home', ''];
  if (!Object.hasOwn(pages, view)) view = 'home';
  let argument = '';
  try {
    argument = decodeURIComponent(value || '');
  } catch {
    view = 'home';
  }
  $('content').replaceChildren(...(pages[view](argument) || [emptyState('Not found', 'It may have been renamed or deleted.')]));
  $('content').scrollTop = 0;
  if (document.activeElement !== $('searchInput')) $('searchInput').value = view === 'search' ? argument : '';
  else if (view !== 'search') $('searchInput').value = '';
  document.querySelectorAll('.nav-item').forEach(a => {
    const on = a.dataset.view === view;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

// ---------- Lyrics and visualiser ----------

let shownLine = -1;
let seeking = false;

function showLyrics() {
  state.lyrics = parseLrc(state.current?.lyrics || '');
  shownLine = -1;
  const plain = (state.current?.lyrics || '').trim();
  $('lyricsLines').replaceChildren(
    ...(state.lyrics.length
      ? state.lyrics.map(l => el('button', { class: 'lyrics-line', type: 'button', onclick: () => player.seek(l.time) }, l.text))
      : plain
        ? plain.split('\n').map(t => el('p', { class: 'lyrics-line' }, t))
        : [el('p', { class: 'empty-small' }, 'No lyrics for this song. Choose Edit lyrics to paste some.')]),
  );
}

function drawVisualiser() {
  if (!$('nowPanel').classList.contains('open')) return;
  requestAnimationFrame(drawVisualiser);
  const canvas = $('visualiser');
  const width = (canvas.width = canvas.clientWidth * devicePixelRatio);
  const height = (canvas.height = canvas.clientHeight * devicePixelRatio);
  const ctx = canvas.getContext('2d');
  const levels = player.levels();
  const bars = Math.min(64, Math.floor(canvas.clientWidth / 11));
  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--accent-color');
  for (let i = 0; i < bars; i++) {
    // Low notes get more bars, closer to how we hear them
    const level = levels ? levels[Math.floor((i / bars) ** 1.7 * 100)] / 255 : 0;
    const h = Math.max(3 * devicePixelRatio, level * height);
    ctx.globalAlpha = 0.45 + level * 0.55;
    ctx.beginPath();
    ctx.roundRect((i * width) / bars, height - h, (width / bars) * 0.68, h, 4);
    ctx.fill();
  }
}

// ---------- Controls ----------

function togglePanel(id) {
  for (const [panel, button] of [['queuePanel', 'queueBtn'], ['nowPanel', 'nowBtn'], ['eqPanel', 'eqBtn']]) {
    const open = panel === id && !$(panel).classList.contains('open');
    $(panel).classList.toggle('open', open);
    $(button).classList.toggle('active', open);
    $(button).setAttribute('aria-expanded', String(open));
    if (open && panel === 'nowPanel') {
      shownLine = -2;
      drawTime();
      drawVisualiser();
    }
  }
}

function setEqualiser(gains) {
  player.setGains(gains);
  saved.set('eq', gains);
  $('eqBands').querySelectorAll('input').forEach((input, i) => (input.value = gains[i]));
  $('eqPresets').querySelectorAll('button').forEach(b => b.classList.toggle('active', String(PRESETS[b.textContent]) === String(gains)));
}

$('eqPresets').append(...Object.entries(PRESETS).map(([name, gains]) => el('button', { type: 'button', onclick: () => setEqualiser([...gains]) }, name)));
$('eqBands').append(...BANDS.map((hz, i) => el('label', {}, el('input', { type: 'range', min: -12, max: 12, step: 1, value: 0, 'aria-label': `${hz} hertz`, oninput: e => setEqualiser(player.gains.map((g, j) => (j === i ? Number(e.target.value) : g))) }), hz < 1000 ? String(hz) : `${hz / 1000}k`)));

function setVolume(value, keep = true) {
  player.setVolume(value / 100);
  setSlider($('volumeInput'), value);
  $('muteBtn').classList.toggle('muted', value === 0);
  $('muteBtn').setAttribute('aria-label', value === 0 ? 'Unmute' : 'Mute');
  if (keep) saved.set('volume', value);
}
const toggleMute = () => setVolume(player.volume ? 0 : saved.get('volume', 80) || 80, false);

function drawModes() {
  $('shuffleBtn').classList.toggle('active', state.shuffle);
  $('shuffleBtn').setAttribute('aria-pressed', String(state.shuffle));
  $('repeatBtn').classList.toggle('active', state.repeat !== 'off');
  $('repeatBtn').title = `Repeat ${state.repeat}`;
  $('repeatBtn').setAttribute('aria-label', `Repeat ${state.repeat}`);
}

$('shuffleBtn').onclick = () => {
  state.shuffle = !state.shuffle;
  saved.set('shuffle', state.shuffle);
  const p = state.playing;
  const index = p.order[p.at];
  if (p.list.length) {
    p.order = state.shuffle ? shuffledOrder(p.list.length, index) : p.list.map((_, i) => i);
    p.at = p.order.indexOf(index);
  }
  drawModes();
  drawQueue();
};
$('repeatBtn').onclick = () => {
  state.repeat = { off: 'all', all: 'one', one: 'off' }[state.repeat];
  saved.set('repeat', state.repeat);
  drawModes();
  toast(`Repeat ${state.repeat}`);
};
$('playBtn').onclick = toggle;
$('nextBtn').onclick = () => next();
$('prevBtn').onclick = previous;
$('likeBtn').onclick = () => {
  if (!state.current) return;
  toggleLike(state.current);
  route();
};
$('muteBtn').onclick = toggleMute;
$('volumeInput').oninput = e => setVolume(Number(e.target.value));
$('seekInput').oninput = e => {
  seeking = true;
  setSlider(e.target, e.target.value);
};
$('seekInput').onchange = e => {
  seeking = false;
  player.seek((e.target.value / 1000) * (player.duration || 0));
};
$('queueBtn').onclick = () => togglePanel('queuePanel');
$('nowBtn').onclick = () => togglePanel('nowPanel');
$('eqBtn').onclick = () => togglePanel('eqPanel');
for (const id of ['queueCloseBtn', 'nowCloseBtn', 'eqCloseBtn']) $(id).onclick = () => togglePanel(null);
$('videoCloseBtn').onclick = () => {
  player.pause();
  $('videoCard').hidden = true;
};
$('backBtn').onclick = () => history.back();
$('forwardBtn').onclick = () => history.forward();
$('createPlaylistBtn').onclick = () => newPlaylist();
$('addMusicBtn').onclick = () => $('addDialog').showModal();
$('fileInput').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  $('addDialog').close();
  if (files.length) await addFiles(files);
};
$('linkForm').onsubmit = async e => {
  e.preventDefault();
  $('linkError').textContent = 'Looking it up…';
  const problem = await addLink($('linkInput').value);
  $('linkError').textContent = problem || '';
  if (!problem) {
    $('linkForm').reset();
    $('addDialog').close();
  }
};
$('editLyricsBtn').onclick = async () => {
  const track = state.current;
  if (!track) return;
  const text = await askText('Edit lyrics', 'Plain text, or LRC lines such as [00:12.50] Words', track.lyrics || '', true);
  if (text === null) return;
  track.lyrics = text;
  if (track.source !== 'demo') await saveTrack(track);
  showLyrics();
};
$('searchInput').oninput = e => {
  const query = e.target.value.trim();
  // Replace while typing, so Back leaves the search in one step
  const target = query ? `#/search/${encodeURIComponent(query)}` : '#/home';
  if (location.hash.startsWith('#/search')) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  route();
};

$('themeBtn').onclick = e => {
  e.stopPropagation();
  $('themeMenu').classList.toggle('open');
};
document.querySelectorAll('.theme-option').forEach(b => {
  b.onclick = () => {
    document.body.dataset.theme = b.dataset.color;
    saved.set('theme', b.dataset.color);
  };
});
document.addEventListener('click', e => {
  $('themeMenu').classList.remove('open');
  if (!$('rowMenu').contains(e.target)) closeMenu();
});

let dragDepth = 0;
const hasFiles = e => e.dataTransfer?.types.includes('Files');
document.addEventListener('dragenter', e => hasFiles(e) && ++dragDepth && document.body.classList.add('dragging'));
document.addEventListener('dragleave', e => hasFiles(e) && --dragDepth <= 0 && document.body.classList.remove('dragging'));
document.addEventListener('dragover', e => hasFiles(e) && e.preventDefault());
document.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  $('addDialog').close();
  addFiles(e.dataTransfer.files);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeMenu();
    if (!document.querySelector('dialog[open]')) togglePanel(null);
  }
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || e.target.matches('input, textarea')) return;
  const keys = { n: () => next(), p: previous, m: toggleMute, l: () => togglePanel('nowPanel'), q: () => togglePanel('queuePanel'), e: () => togglePanel('eqPanel'), '/': () => $('searchInput').focus() };
  const action = e.key === ' ' && !e.target.closest('button, a') ? toggle : keys[e.key.toLowerCase()];
  if (action) {
    e.preventDefault();
    action();
  }
});

if ('mediaSession' in navigator) {
  const actions = { play: toggle, pause: toggle, nexttrack: () => next(), previoustrack: previous, seekto: d => player.seek(d.seekTime) };
  for (const [name, action] of Object.entries(actions)) navigator.mediaSession.setActionHandler(name, action);
}

window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);

document.body.dataset.theme = saved.get('theme', 'coral');
$('playerCover').src = coverArt('Sonance');
setVolume(saved.get('volume', 80));
setEqualiser(saved.get('eq', [0, 0, 0, 0, 0]));
drawModes();
drawPlaylists();
drawQueue();
try {
  state.tracks.push(...(await allTracks()).sort((a, b) => a.added - b.added));
} catch {
  toast('This browser is not keeping data, so added music lasts until you close the page.');
}
route();
