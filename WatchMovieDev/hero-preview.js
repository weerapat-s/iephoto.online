/* Muted background trailers using the official YouTube IFrame Player API. */
(function (root) {
    'use strict';
    let apiPromise;
    function loadYouTubeAPI() {
        if (root.YT?.Player) return Promise.resolve(root.YT);
        if (apiPromise) return apiPromise;
        apiPromise = new Promise((resolve, reject) => {
            const previous = root.onYouTubeIframeAPIReady;
            const script = root.document.createElement('script');
            let settled = false;
            const finish = error => {
                if (settled) return;
                settled = true; root.clearTimeout(timer);
                if (root.onYouTubeIframeAPIReady === ready) root.onYouTubeIframeAPIReady = previous;
                if (error) { apiPromise = null; script.remove(); reject(error); }
                else resolve(root.YT);
            };
            const ready = () => {
                try { if (typeof previous === 'function') previous(); }
                finally { finish(); }
            };
            const timer = root.setTimeout(() => finish(new Error('Trailer API timeout')), 10000);
            root.onYouTubeIframeAPIReady = ready;
            script.src = 'https://www.youtube.com/iframe_api'; script.async = true;
            script.onerror = () => finish(new Error('Trailer API unavailable'));
            root.document.head.appendChild(script);
        });
        return apiPromise;
    }

    class HeroTrailerPlayer {
        constructor(container, onState, loadAPI = loadYouTubeAPI) {
            this.container = container; this.onState = onState; this.loadAPI = loadAPI;
            this.generation = 0; this.videoId = ''; this.player = null;
            this.ready = false; this.muted = true; this.playRequested = false;
        }
        async load(videoId) {
            if (this.videoId === videoId) return;
            this.stop();
            if (!/^[A-Za-z0-9_-]{11}$/.test(videoId || '')) return;
            this.videoId = videoId; this.playRequested = true;
            const generation = this.generation;
            this.onState('loading');
            this.timer = root.setTimeout(() => {
                if (generation !== this.generation) return;
                this.stop(); this.onState('unavailable');
            }, 15000);
            try {
                const api = await this.loadAPI();
                if (generation !== this.generation) return;
                const mount = this.container.ownerDocument.createElement('div');
                this.container.replaceChildren(mount);
                const current = () => generation === this.generation;
                this.player = new api.Player(mount, {
                    host: 'https://www.youtube-nocookie.com', videoId,
                    width: '100%', height: '100%',
                    playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1,
                        playsinline: 1, loop: 1, playlist: videoId, rel: 0, fs: 0,
                        origin: root.location?.origin || '', hl: 'th' },
                    events: {
                        onReady: event => {
                            if (!current()) { event.target.destroy(); return; }
                            this.ready = true;
                            const frame = event.target.getIframe();
                            frame.title = 'ตัวอย่างหนังบนแบนเนอร์'; frame.tabIndex = -1;
                            frame.setAttribute('aria-hidden', 'true');
                            frame.setAttribute('allow', 'autoplay; encrypted-media');
                            frame.referrerPolicy = 'strict-origin-when-cross-origin';
                            this.setMuted(this.muted);
                            if (this.playRequested) this.play(); else this.pause();
                            this.onState('ready');
                        },
                        onStateChange: event => {
                            if (!current()) return;
                            if (event.data === 1) {
                                if (!this.playRequested) { event.target.pauseVideo(); return; }
                                root.clearTimeout(this.timer); this.onState('playing');
                            } else if (event.data === 0 && this.playRequested) {
                                event.target.seekTo(0, true); event.target.playVideo();
                            }
                        },
                        onAutoplayBlocked: () => {
                            if (!current()) return;
                            root.clearTimeout(this.timer); this.onState('blocked');
                        },
                        onError: () => {
                            if (!current()) return;
                            this.stop(); this.onState('unavailable');
                        }
                    }
                });
            } catch (_) {
                if (generation !== this.generation) return;
                this.stop(); this.onState('unavailable');
            }
        }
        play() { this.playRequested = true; if (this.ready) this.player?.playVideo(); }
        pause() { this.playRequested = false; if (this.ready) this.player?.pauseVideo(); }
        setMuted(muted) {
            this.muted = muted;
            if (!this.ready || !this.player) return;
            if (muted) this.player.mute(); else this.player.unMute();
        }
        stop() {
            this.generation++; root.clearTimeout(this.timer);
            this.playRequested = false; this.ready = false; this.videoId = '';
            try { this.player?.destroy(); } catch (_) { /* An already removed frame is harmless. */ }
            this.player = null; this.container.replaceChildren(); this.onState('idle');
        }
    }
    root.HeroTrailerPlayer = HeroTrailerPlayer;
    if (typeof module !== 'undefined' && module.exports) module.exports = HeroTrailerPlayer;
})(typeof window !== 'undefined' ? window : globalThis);
