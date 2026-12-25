import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SONGS, demoTracks, render } from '../demo.js';
import { activeLine, coverArt, detailsFromName, formatDuration, groupBy, parseId3, parseLrc, searchTracks, shuffledOrder, youtubeId } from '../core.js';

test('formats song lengths', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(NaN), '0:00');
  assert.equal(formatDuration(65.9), '1:05');
  assert.equal(formatDuration(3725), '1:02:05');
});

test('reads synced lyrics, including repeated and unordered times', () => {
  const lines = parseLrc('[ti:Test]\n[00:10.50] Second\r\n[00:02][00:20.25] Chorus\nno time here');
  assert.deepEqual(lines, [{ time: 2, text: 'Chorus' }, { time: 10.5, text: 'Second' }, { time: 20.25, text: 'Chorus' }]);
  assert.equal(activeLine(lines, 1), -1);
  assert.equal(activeLine(lines, 10.5), 1);
  assert.equal(activeLine(lines, 99), 2);
});

test('accepts YouTube links and nothing else', () => {
  for (const link of ['https://www.youtube.com/watch?v=abcdefghijk&t=3', 'https://youtu.be/abcdefghijk?si=x', 'https://music.youtube.com/watch?v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk']) {
    assert.equal(youtubeId(link), 'abcdefghijk', link);
  }
  for (const link of ['', 'abcdefghijk', 'https://evil.example/watch?v=abcdefghijk', 'https://youtube.com.evil.example/watch?v=abcdefghijk', 'https://youtube.com/watch?v=short', 'javascript:alert(1)']) {
    assert.equal(youtubeId(link), null, link);
  }
});

function id3(frames) {
  const body = frames.flatMap(([id, data]) => [...Buffer.from(id), 0, 0, data.length >> 8, data.length & 255, 0, 0, ...data]);
  return new Uint8Array([...Buffer.from('ID3'), 3, 0, 0, 0, 0, body.length >> 7, body.length & 127, ...body]).buffer;
}

test('reads title, artist and cover from MP3 tags', () => {
  const utf16 = [1, 0xff, 0xfe, ...Buffer.from('Añil', 'utf16le')];
  const tag = parseId3(id3([['TIT2', [0, ...Buffer.from('Title')]], ['TPE1', utf16], ['APIC', [0, ...Buffer.from('image/png'), 0, 3, 0, 9, 8, 7]]]));
  assert.equal(tag.title, 'Title');
  assert.equal(tag.artist, 'Añil');
  assert.equal(tag.cover.mime, 'image/png');
  assert.deepEqual([...tag.cover.data], [9, 8, 7]);
});

test('ignores missing or broken tags', () => {
  assert.deepEqual(parseId3(new ArrayBuffer(4)), {});
  assert.deepEqual(parseId3(Buffer.from('not a tag at all').buffer), {});
  const cut = id3([['TIT2', [0, ...Buffer.from('Title')]]]).slice(0, 16);
  assert.deepEqual(parseId3(cut), {});
});

test('takes details from the file name when there is no tag', () => {
  assert.deepEqual(detailsFromName('Some Artist - A Song - Live.mp3'), { artist: 'Some Artist', title: 'A Song - Live' });
  assert.deepEqual(detailsFromName('my_song.wav'), { artist: 'Unknown artist', title: 'my song' });
});

test('shuffle plays every song once, starting with the chosen one', () => {
  const order = shuffledOrder(20, 7);
  assert.equal(order[0], 7);
  assert.deepEqual([...order].sort((a, b) => a - b), [...Array(20).keys()]);
  assert.equal(shuffledOrder(3, -1).length, 3);
});

test('searches all words and groups by album', () => {
  const tracks = [{ title: 'Blue Sky', artist: 'Ann', album: 'One', genre: '' }, { title: 'Red', artist: 'Bob', album: 'Two', genre: 'Rock' }, { title: 'Blue', artist: 'Bob', album: 'One', genre: '' }];
  assert.deepEqual(searchTracks(tracks, 'blue bob').map(t => t.title), ['Blue']);
  assert.deepEqual(groupBy(tracks, 'album').map(g => [g.name, g.tracks.length]), [['One', 2], ['Two', 1]]);
});

test('covers are the same every time and never contain the name', () => {
  assert.equal(coverArt('A'), coverArt('A'));
  assert.notEqual(coverArt('A'), coverArt('B'));
  assert.ok(!decodeURIComponent(coverArt('<script>')).includes('<script>'));
});

test('every demo tune is quick to make, audible, never too loud and as long as shown', () => {
  for (const song of SONGS) {
    const started = performance.now();
    const [left, right] = render(song);
    assert.ok(performance.now() - started < 3000, `${song.title} took too long`);
    let peak = 0;
    let sum = 0;
    for (const v of left) {
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    assert.ok(peak <= 0.85 && Math.sqrt(sum / left.length) > 0.03, `${song.title} peak ${peak}`);
    assert.equal(left.length, right.length);
    assert.ok(Math.abs(left.length / 44100 - demoTracks.find(t => t.id === song.id).duration) <= 1);
  }
});
