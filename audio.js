// Plays files and demo tunes through an equaliser, and YouTube links in YouTube's own visible player.

export const BANDS = [60, 250, 1000, 4000, 12000];
export const PRESETS = { Flat: [0, 0, 0, 0, 0], Bass: [7, 4, 0, 0, 1], Vocal: [-3, 0, 4, 3, 0], Bright: [-1, 0, 1, 4, 6], Night: [-6, -2, 2, 0, -4] };

export class Player extends EventTarget {
  constructor(videoHostId) {
    super();
    this.audio = new Audio();
    this.videoHostId = videoHostId;
    this.mode = 'audio';
    this.volume = 0.8;
    this.gains = [0, 0, 0, 0, 0];
    this.request = 0;
    this.audio.volume = this.volume;
    for (const [from, to] of [['play', 'state'], ['pause', 'state'], ['timeupdate', 'time'], ['durationchange', 'time'], ['ended', 'ended'], ['error', 'failed']]) {
      this.audio.addEventListener(from, () => this.mode === 'audio' && this.audio.src && this.emit(to));
    }
  }

  emit(name) {
    this.dispatchEvent(new Event(name));
  }

  /** Sound processing may only start after a click, so it is set up on first play. */
  connect() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.filters = BANDS.map((frequency, i) => {
        const f = this.ctx.createBiquadFilter();
        f.type = i === 0 ? 'lowshelf' : i === BANDS.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = frequency;
        f.gain.value = this.gains[i];
        return f;
      });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      const chain = [this.ctx.createMediaElementSource(this.audio), ...this.filters, this.analyser, this.ctx.destination];
      chain.reduce((a, b) => a.connect(b));
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setGains(gains) {
    this.gains = gains;
    this.filters?.forEach((f, i) => (f.gain.value = gains[i]));
  }

  /** `url` may be a promise. A newer request always wins over a slow older one. */
  async playUrl(url) {
    const request = ++this.request;
    this.stopVideo();
    this.mode = 'audio';
    this.connect();
    this.audio.pause();
    try {
      const ready = await url;
      if (request !== this.request) return;
      this.audio.src = ready;
      await this.audio.play();
    } catch (error) {
      if (request === this.request && error.name !== 'AbortError') this.emit('failed');
    }
  }

  async playVideo(id) {
    const request = ++this.request;
    this.audio.pause();
    this.mode = 'video';
    try {
      await this.loadVideo();
    } catch {
      if (request === this.request) this.emit('failed');
      return;
    }
    if (request !== this.request) return;
    this.video.setVolume(this.volume * 100);
    this.video.loadVideoById(id);
  }

  loadVideo() {
    this.videoReady ??= new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => {
        this.video = new YT.Player(this.videoHostId, {
          width: '100%', height: '100%', host: 'https://www.youtube-nocookie.com', playerVars: { rel: 0, playsinline: 1 },
          events: {
            onReady: resolve,
            onError: () => this.emit('failed'),
            onStateChange: e => {
              this.videoState = e.data;
              if (this.mode !== 'video') return;
              if (e.data === 1) this.emit('info');
              this.emit(e.data === 0 ? 'ended' : 'state');
            },
          },
        });
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => {
        this.videoReady = null;
        reject(new Error('YouTube could not be reached'));
      };
      document.head.append(script);
    });
    return this.videoReady;
  }

  stopVideo() {
    this.video?.stopVideo?.();
    this.videoState = null;
  }

  get playing() {
    return this.mode === 'video' ? this.videoState === 1 || this.videoState === 3 : !this.audio.paused;
  }
  get time() {
    return (this.mode === 'video' ? this.video?.getCurrentTime?.() : this.audio.currentTime) || 0;
  }
  get duration() {
    const d = this.mode === 'video' ? this.video?.getDuration?.() : this.audio.duration;
    return Number.isFinite(d) ? d : 0;
  }
  resume() {
    if (this.mode === 'video') this.video?.playVideo();
    else {
      this.connect();
      this.audio.play().catch(() => this.emit('failed'));
    }
  }
  pause() {
    if (this.mode === 'video') this.video?.pauseVideo();
    else this.audio.pause();
  }
  seek(seconds) {
    if (this.mode === 'video') this.video?.seekTo(seconds, true);
    else this.audio.currentTime = seconds;
    this.emit('time');
  }
  setVolume(volume) {
    this.volume = volume;
    this.audio.volume = volume;
    this.video?.setVolume?.(volume * 100);
  }
  /** Sound levels for the visualiser. Null for YouTube, which does not share its sound. */
  levels() {
    if (!this.analyser || this.mode === 'video') return null;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    return data;
  }
}
