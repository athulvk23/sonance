# Testing REA on Sonance

[REA](https://github.com/morluto/rea) 6.7.0 can read a JavaScript app without running it and list what the app talks to and where it stores data. I ran it on two versions of my own app:

```sh
rea analyze-javascript-application ./sonance --format json
```

| What REA found | First version | This version |
|---|---|---|
| Script files | 2 | 6 |
| Addresses on its own server | 9, all used by the page | 0 |
| Calls to other websites | 1 (a YouTube search page) | 1 (YouTube's official link details) |
| Browser storage | localStorage | localStorage and IndexedDB |

## What I changed because of it

- The first version needed a server for everything, including songs and playlists. This version needs none, so it can be hosted anywhere.
- The first version's server read YouTube's search page. This version only looks up links that you paste, through YouTube's official endpoint.

## What REA got wrong

It listed seven more network addresses in this version, such as `volume` and `theme`. They are names of saved settings, read by a function called `saved.get()`, which REA mistook for a web request. Its results are a starting point to check, not a final answer.
