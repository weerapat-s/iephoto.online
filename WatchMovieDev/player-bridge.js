/* Runs only in locally proxied players. Commands and events stay on this origin. */
(function () {
    'use strict';
    if (parent === window) return;
    const channel = 'watchmovie-player';
    const session = new URL(location.href).searchParams.get('_wm_session');
    if (!session) return;
    let video = null, init = null, applied = false;
    const post = (type, data = {}) => parent.postMessage({ channel, session, type, ...data }, location.origin);
    function findVideo(doc, depth = 0) {
        const found = doc.querySelector('video');
        if (found) return found;
        if (depth > 3) return null;
        for (const frame of doc.querySelectorAll('iframe')) {
            try { const nested = frame.contentDocument && findVideo(frame.contentDocument, depth + 1); if (nested) return nested; } catch (_) {}
        }
        return null;
    }
    function report() {
        if (!video) return;
        let buffered = 0;
        for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= video.currentTime) buffered = video.buffered.end(i);
        post('STATE', { state: { currentTime: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0, paused: video.paused, buffered, volume: video.volume, muted: video.muted, speed: video.playbackRate } });
    }
    function applyInit() {
        if (!video || !init || applied || !Number.isFinite(video.duration) || video.duration <= 0) return;
        applied = true;
        video.volume = Math.min(1, Math.max(0, init.volume)); video.muted = !!init.muted; video.playbackRate = init.speed || 1;
        if (init.resume > 0) video.currentTime = Math.min(init.resume, Math.max(0, video.duration - 1));
        post('STATUS', { status: 'ready' });
        if (init.autoplay) video.play().catch(() => post('STATUS', { status: 'paused', message: 'แตะปุ่มเล่นเพื่อเริ่มรับชม' }));
        report();
    }
    function bind(found) {
        video = found; applied = false;
        ['timeupdate', 'durationchange', 'loadedmetadata', 'progress', 'play', 'pause', 'volumechange', 'ratechange', 'seeked'].forEach(event => video.addEventListener(event, () => { applyInit(); report(); }));
        video.addEventListener('playing', () => post('STATUS', { status: 'playing' }));
        video.addEventListener('waiting', () => post('STATUS', { status: 'buffering' }));
        video.addEventListener('pause', () => post('STATUS', { status: 'paused' }));
        video.addEventListener('error', () => post('STATUS', { status: 'error', message: 'แหล่งวิดีโอโหลดไม่ได้ กรุณาเปลี่ยนเซิร์ฟเวอร์หรือลองใหม่' }));
        video.addEventListener('ended', () => post('ENDED'));
        applyInit(); report();
    }
    window.addEventListener('message', e => {
        const d = e.data;
        if (e.source !== parent || e.origin !== location.origin || !d || d.channel !== channel || d.session !== session) return;
        if (d.command === 'INIT') { init = d; applied = false; applyInit(); return; }
        if (!video) return;
        try {
            if (d.command === 'PLAY') video.play().catch(() => post('STATUS', { status: 'paused', message: 'แตะปุ่มเล่นภายในวิดีโอ' }));
            if (d.command === 'PAUSE') video.pause();
            if (d.command === 'SEEK' && Number.isFinite(d.time) && Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, d.time));
            if (d.command === 'VOLUME') { video.volume = Math.min(1, Math.max(0, d.volume)); video.muted = !!d.muted; }
            if (d.command === 'SPEED' && [0.75, 1, 1.25, 1.5, 2].includes(d.speed)) video.playbackRate = d.speed;
            report();
        } catch (_) { post('STATUS', { status: 'error', message: 'ตัวเล่นไม่สามารถทำตามคำสั่งได้ กรุณาลองใหม่' }); }
    });
    // Some embed engines replace their video element when switching quality.
    setInterval(() => { const found = findVideo(document); if (found && found !== video) bind(found); }, 500);
})();
