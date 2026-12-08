/* Playback adapter: media events are the only source of playback state. */
(function () {
    'use strict';
    const CHANNEL = 'watchmovie-player';
    class MoviePlayer {
        constructor({ video, iframe, onState, onStatus, onEnded }) {
            Object.assign(this, { video, iframe, onState, onStatus, onEnded });
            this.session = ''; this.mode = null; this.ready = false;
            this.volume = 1; this.muted = false; this.speed = 1;
            this.snapshot = { currentTime: 0, duration: 0, paused: true, buffered: 0 };
            window.addEventListener('message', e => {
                if (this.mode !== 'embed' || e.source !== this.iframe.contentWindow || e.origin !== this.origin) return;
                const d = e.data;
                if (!d || d.channel !== CHANNEL || d.session !== this.session) return;
                if (d.type === 'STATE') this.receive(d.state);
                if (d.type === 'STATUS') this.status(d.status, d.message);
                if (d.type === 'ENDED' && !this.ended) { this.ended = true; this.onEnded(); }
            });
            ['loadedmetadata', 'durationchange', 'timeupdate', 'progress', 'play', 'pause', 'playing', 'volumechange', 'ratechange', 'seeked'].forEach(name => {
                video.addEventListener(name, () => {
                    if (this.mode !== 'native') return;
                    let buffered = 0;
                    for (let i = 0; i < video.buffered.length; i++) {
                        if (video.buffered.start(i) <= video.currentTime) buffered = video.buffered.end(i);
                    }
                    this.receive({ currentTime: video.currentTime, duration: video.duration, paused: video.paused, buffered, volume: video.volume, muted: video.muted, speed: video.playbackRate });
                    if (name === 'playing') this.status('playing');
                    else if (name === 'pause' && !video.ended) this.status('paused');
                });
            });
            video.addEventListener('waiting', () => { if (this.mode === 'native') this.status('buffering'); });
            video.addEventListener('error', () => { if (this.mode === 'native') this.status('error', 'โหลดวิดีโอไม่ได้ กรุณาลองใหม่หรือเปลี่ยนเซิร์ฟเวอร์'); });
            video.addEventListener('ended', () => { if (this.mode === 'native' && !this.ended) { this.ended = true; this.onEnded(); } });
        }
        status(status, message = '') {
            if (this.pendingResume > 0 && ['playing', 'ready'].includes(status)) status = 'loading';
            if (['playing', 'paused', 'ready', 'error', 'unsupported'].includes(status)) clearTimeout(this.timeout);
            if (status === 'error') { this.ready = false; this.onState({ ...this.snapshot, paused: true, ready: false }); }
            this.onStatus(status, message);
        }
        receive(data) {
            if (!data || !Number.isFinite(data.currentTime)) return;
            let restored = false;
            if (this.pendingResume > 0) {
                const target = data.duration > 0 ? Math.min(this.pendingResume, Math.max(0, data.duration - 1)) : this.pendingResume;
                if (Math.abs(data.currentTime - target) > 3) return;
                this.pendingResume = 0;
                restored = true;
            }
            this.ready = Number.isFinite(data.duration) && data.duration > 0;
            this.snapshot = {
                currentTime: Math.max(0, data.currentTime), duration: Number.isFinite(data.duration) ? Math.max(0, data.duration) : 0,
                paused: !!data.paused, buffered: Number.isFinite(data.buffered) ? data.buffered : 0,
                volume: Number.isFinite(data.volume) ? Math.min(1, Math.max(0, data.volume)) : this.volume,
                muted: !!data.muted, speed: Number.isFinite(data.speed) ? data.speed : this.speed
            };
            this.onState({ ...this.snapshot, ready: this.ready });
            if (restored) this.status('ready');
        }
        load(source, { resume = 0, autoplay = true, direct = false, hls = false, preferHls = false } = {}) {
            this.stop();
            this.session = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            this.ended = false;
            this.pendingResume = Math.max(0, Number(resume) || 0);
            this.snapshot = { currentTime: 0, duration: 0, paused: true, buffered: 0 };
            this.onState({ ...this.snapshot, ready: false });
            let url;
            try { url = new URL(source, location.href); } catch (_) { this.status('error', 'ไม่พบลิงก์วิดีโอ'); return; }
            if (!source || !['http:', 'https:'].includes(url.protocol)) { this.status('error', 'ไม่พบลิงก์วิดีโอที่ใช้งานได้'); return; }
            if (/youtu\.be|youtube\.com/i.test(url.hostname)) {
                let vid = '';
                if (url.hostname === 'youtu.be') vid = url.pathname.replace(/^\//, '').split('/')[0];
                else if (url.pathname.startsWith('/embed/')) vid = url.pathname.replace('/embed/', '').split('/')[0];
                else vid = url.searchParams.get('v') || '';
                if (vid) {
                    url = new URL(`https://www.youtube.com/embed/${vid}?autoplay=1&enablejsapi=1&rel=0`);
                }
            }
            this.status('loading');
            this.timeout = setTimeout(() => this.status('error', 'วิดีโอใช้เวลาโหลดนาน กรุณาลองใหม่หรือเปลี่ยนเซิร์ฟเวอร์'), 30000);
            if (direct || hls || /\.(mp4|webm|m4v|m3u8)(?:$|\?)/i.test(url.href)) {
                this.mode = 'native';
                this.video.hidden = false;
                this.video.volume = this.volume; this.video.muted = this.muted; this.video.playbackRate = this.speed;
                this.video.onloadedmetadata = () => {
                    if (resume > 0 && Number.isFinite(this.video.duration)) this.video.currentTime = Math.min(resume, Math.max(0, this.video.duration - 1));
                    this.status('ready');
                    if (autoplay) this.play();
                };
                if ((hls || /\.m3u8(?:$|\?)/i.test(url.href)) && (!this.video.canPlayType('application/vnd.apple.mpegurl') || (preferHls && window.Hls && Hls.isSupported()))) {
                    if (!window.Hls || !Hls.isSupported()) { this.status('error', 'เบราว์เซอร์นี้ไม่รองรับสตรีม HLS'); return; }
                    this.video.disableRemotePlayback = true;
                    this.hls = new Hls();
                    this.hls.loadSource(url.href); this.hls.attachMedia(this.video);
                    this.hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) this.status('error', 'ไม่สามารถโหลดสตรีมได้ กรุณาลองใหม่'); });
                } else { this.video.src = url.href; this.video.load(); }
            } else {
                this.mode = 'embed';
                this.origin = url.origin;
                if (url.origin === location.origin) url.searchParams.set('_wm_session', this.session);
                this.iframe.onload = () => {
                    if (this.mode !== 'embed') return;
                    if (this.origin === location.origin) this.send('INIT', { resume, autoplay, volume: this.volume, muted: this.muted, speed: this.speed });
                    else this.status('unsupported', 'ใช้ปุ่มภายในวิดีโอเพื่อควบคุมการเล่น แหล่งนี้ไม่รองรับปุ่มควบคุมภายนอก');
                };
                this.iframe.src = url.href; this.iframe.style.display = 'block';
            }
        }
        send(command, args = {}) {
            if (this.mode === 'embed') this.iframe.contentWindow?.postMessage({ channel: CHANNEL, session: this.session, command, ...args }, this.origin);
        }
        play() {
            if (this.mode === 'native') this.video.play().catch(() => this.status('paused', 'แตะปุ่มเล่นเพื่อเริ่มรับชม'));
            else this.send('PLAY');
        }
        toggle() { if (!this.ready) return; if (this.snapshot.paused) this.play(); else this.pause(); }
        pause() { if (this.mode === 'native') this.video.pause(); else this.send('PAUSE'); }
        seek(time) {
            if (!this.ready || !this.snapshot.duration) return;
            const target = Math.max(0, Math.min(this.snapshot.duration, time));
            this.ended = false;
            this.pendingResume = 0;
            if (this.mode === 'native') this.video.currentTime = target; else this.send('SEEK', { time: target });
        }
        relative(seconds) { this.seek(this.snapshot.currentTime + seconds); }
        setVolume(value) {
            this.volume = Math.min(1, Math.max(0, value)); this.muted = this.volume === 0;
            if (this.mode === 'native') { this.video.volume = this.volume; this.video.muted = this.muted; }
            else this.send('VOLUME', { volume: this.volume, muted: this.muted });
        }
        mute() {
            this.muted = !this.snapshot.muted;
            if (this.mode === 'native') this.video.muted = this.muted;
            else this.send('VOLUME', { volume: this.volume, muted: this.muted });
        }
        setSpeed(speed) { this.speed = speed; if (this.mode === 'native') this.video.playbackRate = speed; else this.send('SPEED', { speed }); }
        stop() {
            clearTimeout(this.timeout);
            this.mode = null; this.ready = false;
            this.hls?.destroy(); this.hls = null;
            this.video.onloadedmetadata = null;
            this.video.pause(); this.video.removeAttribute('src'); this.video.load(); this.video.hidden = true;
            this.iframe.onload = null; this.iframe.src = 'about:blank'; this.iframe.style.display = 'none';
        }
    }
    window.MoviePlayer = MoviePlayer;
})();
