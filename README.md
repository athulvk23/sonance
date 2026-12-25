# Sonance

A music player for your own files that runs in the browser. Nothing is uploaded and there is no account.

**Try it:** https://athulvk23.github.io/sonance/

![Sonance home screen](docs/photos/home.png)

## What it does

- **Plays your files:** drop in MP3, M4A, FLAC, WAV or OGG. Titles, artists and covers are read from MP3 tags.
- **Real equaliser:** five bands and five presets, remembered between visits.
- **Lyrics that follow the song:** add an `.lrc` file with the same name, or paste the words yourself.
- **Visualiser** drawn from the sound that is playing.
- **Playlists, likes, queue, shuffle and repeat.**
- **YouTube links:** paste one and it plays in YouTube's own visible player. The equaliser does not affect these.
- **Works on phones**, with the keyboard and with media keys.

It starts with six short original tunes that the app makes itself, so you can press play straight away.

| Lyrics and visualiser | Equaliser |
|---|---|
| ![Lyrics and visualiser](docs/photos/lyrics.png) | ![Equaliser](docs/photos/equaliser.png) |

| Playlists and queue | Phone |
|---|---|
| ![Playlist and queue](docs/photos/playlist.png) | ![Sonance on a phone](docs/photos/phone.png) |

## How it was made

My first version was modelled on popular streaming apps. I then rebuilt it as an independent player with its own name, look, sounds and artwork.

I also tested [REA](https://github.com/morluto/rea), an open-source reverse engineering toolkit by morluto, on both versions. The findings are in [docs/REA-TEST.md](docs/REA-TEST.md).

Sonance is not connected to any streaming service.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm start
```

Open http://localhost:3000. There is nothing to install.

## Tests

```sh
npm test                # song tags, lyrics, links, shuffle and the demo tunes
npm install
npm run test:browser    # plays through the app in Edge (BROWSER_CHANNEL=chrome for Chrome)
```

## Good to know

- Music is kept in this browser. Clearing site data removes it, so keep your original files.
- Which formats play depends on your browser.
- Only add music you have the right to use.

## AI used

I built this with AI help: Google Antigravity for the first version, and Claude Code to rebuild it, write the tests and prepare this guide.
