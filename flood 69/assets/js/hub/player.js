/**
 * Camera Hub — ตัวเล่นภาพกล้องหนึ่งช่อง (ใช้ทั้งแผงกล้องและผนังกล้อง)
 *
 * หลักการ (ตามแนว SIAHRA):
 * - ขอภาพจากต้นทางเมื่อผู้ใช้เปิดดูเท่านั้น และมีสตรีมเดียวต่อช่องเสมอ (สลับกล้อง = ปิดสตรีมเดิมก่อน)
 * - ภาพนิ่งบอกเวลาเสมอ: "ถ่ายเมื่อ" ถ้าต้นทางบอกเวลาถ่าย, "ดึงภาพเมื่อ" ถ้ารู้แค่เวลาที่เราดึง
 * - ภาพเก่ายังแสดงแต่หรี่ลงพร้อมป้าย ไม่ซ่อน และไม่เรียกภาพนิ่งว่า "สด"
 * - ภาพสดหยุดเองหลัง 5 นาที (กดดูต่อได้) เพื่อไม่ให้แท็บที่เปิดค้างดึงข้อมูลไปเรื่อย ๆ
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const STALE_MS = 45 * 60 * 1000;
    const LIVE_TIMEOUT_MS = 25000;
    let hlsLoading = null;

    function loadHlsJs() {
        if (window.Hls) return Promise.resolve(window.Hls);
        if (!hlsLoading) {
            hlsLoading = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.8/dist/hls.min.js';
                s.onload = () => resolve(window.Hls);
                s.onerror = () => { hlsLoading = null; reject(new Error('hls.js')); };
                document.head.appendChild(s);
            });
        }
        return hlsLoading;
    }

    class Player {
        constructor(root, opts = {}) {
            this.root = root;
            this.opts = { refreshMs: 30000, liveMaxMs: 5 * 60 * 1000, compact: false, onState: () => {}, ...opts };
            this.cam = null;
            this.mode = null;
            this.token = 0;
            root.classList.add('pl');
            if (this.opts.compact) root.classList.add('pl-compact');
            root.innerHTML = `
                <img class="pl-img pl-a" alt="" decoding="async">
                <img class="pl-img pl-b" alt="" decoding="async" hidden>
                <video class="pl-video" muted playsinline hidden></video>
                <iframe class="pl-frame" hidden title="ภาพสดจากต้นทาง" referrerpolicy="strict-origin-when-cross-origin"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"></iframe>
                <div class="pl-msg" hidden><i aria-hidden="true"></i><span class="pl-msg-text"></span><div class="pl-msg-actions"></div></div>
                <span class="pl-badge" hidden></span>
                <span class="pl-stamp" hidden></span>`;
            this.imgA = root.querySelector('.pl-a');
            this.imgB = root.querySelector('.pl-b');
            this.video = root.querySelector('.pl-video');
            this.frame = root.querySelector('.pl-frame');
            this.msg = root.querySelector('.pl-msg');
            this.badge = root.querySelector('.pl-badge');
            this.stamp = root.querySelector('.pl-stamp');
            this.onVisibility = () => { if (!document.hidden && this.mode === 'snapshot' && this.pendingRefresh) this.loadSnapshot(false); };
            document.addEventListener('visibilitychange', this.onVisibility);
        }

        /* ------------ public ------------ */
        load(cam, mode) {
            this.cam = cam;
            const want = mode || (cam.snapshot ? 'snapshot' : (cam.live ? 'live' : null));
            this.setMode(want);
        }
        setMode(mode) {
            this.notice = '';
            this.failStreak = 0;
            this.stopAll();
            this.mode = mode;
            this.lastSnapshot = null;
            this.root.dataset.mode = mode || 'none';
            if (!this.cam || !mode) {
                // ทะเบียนต้นทางบอกว่ากล้องออฟไลน์ (เช่น สถานี ปภ. ที่ไม่ส่งภาพ) ≠ ต้นทางไม่เปิดให้ดึงภาพ
                const off = !!(this.cam && this.cam.offline);
                this.showMessage('offline', off ? 'ต้นทางแจ้งว่ากล้องนี้ออฟไลน์อยู่ — ดูสถานะล่าสุดที่เว็บต้นทาง' : 'กล้องนี้ไม่มีภาพให้ดูในระบบ — เปิดดูที่เว็บต้นทาง', ['source']);
                this.emit('offline', { note: off ? 'ทะเบียนของต้นทางระบุว่ากล้องนี้ไม่ส่งภาพในขณะนี้ — ระบบตรวจทะเบียนใหม่ทุก 6 ชั่วโมง' : 'ระบบนี้มีตำแหน่งของกล้อง แต่ต้นทางไม่เปิดให้ดึงภาพ — กด “เปิดต้นทาง” เพื่อดูที่เว็บของหน่วยงาน' });
                return;
            }
            if (mode === 'snapshot') this.loadSnapshot(false);
            else this.startLive(this.cam.live);
        }
        refresh() {
            if (!this.cam) return;
            this.failStreak = 0;
            if (this.mode === 'snapshot') { this.stopAll(true); this.loadSnapshot(true); } else this.setMode(this.mode);
        }
        fullscreen() {
            const v = this.video;
            if (document.fullscreenElement) { document.exitFullscreen(); return; }
            if (this.root.requestFullscreen) this.root.requestFullscreen().catch(() => this.root.classList.toggle('pl-max'));
            else if (!v.hidden && v.webkitEnterFullscreen) v.webkitEnterFullscreen();
            else this.root.classList.toggle('pl-max');
        }
        destroy() {
            this.stopAll();
            document.removeEventListener('visibilitychange', this.onVisibility);
            this.root.innerHTML = '';
            this.cam = null;
        }

        /* ------------ internals ------------ */
        emit(state, extra = {}) {
            this.state = state;
            this.root.dataset.state = state;
            this.opts.onState({ state, mode: this.mode, cam: this.cam, notice: this.notice || '', ...extra });
        }
        stopAll(keepImage = false) {
            this.token++;
            clearTimeout(this.timer); clearTimeout(this.liveTimeout); clearTimeout(this.liveCap); clearInterval(this.reconnect);
            this.pendingRefresh = false;
            if (this.abort) { this.abort.abort(); this.abort = null; }
            if (this.hls) { this.hls.destroy(); this.hls = null; }
            const v = this.video;
            v.onplaying = v.onerror = v.onwaiting = null;
            if (v.getAttribute('src') || v.srcObject) { v.pause(); v.removeAttribute('src'); v.load(); }
            v.hidden = true;
            if (this.frame.getAttribute('src')) this.frame.removeAttribute('src');   // หยุดหน้าเล่นของต้นทาง
            this.frame.hidden = true; this.frame.onload = null;
            for (const img of [this.imgA, this.imgB]) {
                img.onload = img.onerror = null;
                if (!keepImage || img === this.imgB) { img.removeAttribute('src'); }
            }
            this.imgB.hidden = true;
            if (!keepImage) {
                this.imgA.hidden = false;
                if (this.objectUrl) { URL.revokeObjectURL(this.objectUrl); this.objectUrl = null; }
                this.root.classList.remove('pl-dim');
                this.badge.hidden = true; this.stamp.hidden = true;
            }
            this.msg.hidden = true;
        }
        showMessage(kind, text, actions = []) {
            const icons = { loading: 'fa-solid fa-circle-notch fa-spin', offline: 'fa-solid fa-video-slash', paused: 'fa-solid fa-circle-pause', info: 'fa-solid fa-circle-info' };
            this.msg.hidden = false;
            this.msg.dataset.kind = kind;
            this.msg.querySelector('i').className = icons[kind] || icons.info;
            this.msg.querySelector('.pl-msg-text').textContent = text;
            const box = this.msg.querySelector('.pl-msg-actions');
            box.replaceChildren();
            if (this.opts.compact) return;
            const add = (label, icon, fn) => {
                const b = document.createElement('button');
                b.type = 'button'; b.className = 'btn btn-sm';
                b.innerHTML = `<i class="${icon}"></i> ${label}`;
                b.addEventListener('click', fn);
                box.appendChild(b);
            };
            for (const a of actions) {
                if (a === 'retry') add('ลองใหม่', 'fa-solid fa-rotate-right', () => this.refresh());
                if (a === 'live' && this.cam && this.cam.live) add('ดูสด', 'fa-solid fa-circle-play', () => this.opts.onRequestMode ? this.opts.onRequestMode('live') : this.setMode('live'));
                if (a === 'snapshot' && this.cam && this.cam.snapshot) add('ดูภาพนิ่ง', 'fa-solid fa-camera', () => this.opts.onRequestMode ? this.opts.onRequestMode('snapshot') : this.setMode('snapshot'));
                if (a === 'resume') add('ดูสดต่อ', 'fa-solid fa-play', () => this.setMode('live'));
                if (a === 'source' && this.cam && this.cam.sourceUrl) {
                    const l = document.createElement('a');
                    l.className = 'btn btn-sm'; l.href = this.cam.sourceUrl; l.target = '_blank'; l.rel = 'noopener noreferrer';
                    l.innerHTML = '<i class="fa-solid fa-arrow-up-right-from-square"></i> เปิดต้นทาง';
                    box.appendChild(l);
                }
            }
        }
        setBadge(kind, text) {
            this.badge.hidden = false;
            this.badge.dataset.kind = kind;
            this.badge.innerHTML = kind === 'live' ? '<span class="pl-live-dot"></span>' + H.esc(text) : H.esc(text);
        }

        /* ---- ภาพนิ่ง ---- */
        async loadSnapshot(force) {
            const token = this.token;
            const snap = this.cam.snapshot;
            const hasImage = !!this.imgA.getAttribute('src');
            if (!hasImage) { this.showMessage('loading', this.cam.loadingText || 'กำลังขอภาพจากต้นทาง…'); this.emit('loading'); }
            else this.root.classList.add('pl-refreshing');

            const schedule = () => {
                if (token !== this.token || snap.via === 'img') return;
                // ไม่เคยได้ภาพเลย = ไม่ลองเองซ้ำ (มีปุ่มลองใหม่) · ได้ภาพแล้วแต่รอบล่าสุดพลาด = ถอยห่างขึ้นเรื่อย ๆ
                if (!this.imgA.getAttribute('src')) return;
                const delay = this.failStreak ? Math.min(this.opts.refreshMs * 2 ** this.failStreak, 5 * 60000) : this.opts.refreshMs;
                this.timer = setTimeout(() => {
                    if (token !== this.token) return;
                    if (document.hidden) { this.pendingRefresh = true; return; }
                    this.loadSnapshot(false);
                }, delay);
            };

            if (snap.via === 'img') {
                // ภาพจาก CDN ของระบบเรา — เวลาถ่ายมากับข้อมูลสถานี
                this.imgA.onload = () => {
                    if (token !== this.token) return;
                    this.msg.hidden = true;
                    this.showSnapshotInfo(snap.at, snap.kind || 'capture', false);
                };
                this.imgA.onerror = () => { if (token === this.token) this.snapshotFailed(); };
                this.imgA.src = snap.url;
                return;
            }

            this.abort = new AbortController();
            // proxy ของ กทม. อาจใช้ 2 รอบ × ~10 วินาที
            const timeout = setTimeout(() => this.abort && this.abort.abort(), 32000);
            try {
                const sep = snap.url.includes('?') ? '&' : '?';
                const res = await fetch(snap.url + sep + (force ? 'refresh=true&' : '') + '_=' + Date.now(), { cache: 'no-store', signal: this.abort.signal });
                const type = res.headers.get('Content-Type') || '';
                if (!res.ok || res.headers.get('X-Camera-Status') === 'offline' || !type.startsWith('image/') || type.includes('svg')) throw new Error('offline');
                const blob = await res.blob();
                if (token !== this.token) return;
                const url = URL.createObjectURL(blob);
                const old = this.objectUrl;
                await new Promise((resolve, reject) => { this.imgA.onload = resolve; this.imgA.onerror = reject; this.imgA.src = url; });
                if (token !== this.token) { URL.revokeObjectURL(url); return; }
                this.objectUrl = url;
                if (old) URL.revokeObjectURL(old);
                this.msg.hidden = true;
                this.failStreak = 0;
                this.showSnapshotInfo(res.headers.get('X-Snapshot-At'), res.headers.get('X-Snapshot-Time-Kind') || 'retrieved', res.headers.get('X-Snapshot-Stale') === 'true');
            } catch (e) {
                if (token !== this.token) return;
                this.failStreak = (this.failStreak || 0) + 1;
                if (this.imgA.getAttribute('src')) {
                    this.setBadge('stale', 'รับภาพใหม่ไม่ได้');
                    this.root.classList.add('pl-dim');
                    this.emit('stale', { note: 'รับภาพใหม่ไม่ได้ กำลังแสดงภาพก่อนหน้า' });
                } else this.snapshotFailed();
            } finally {
                clearTimeout(timeout);
                this.root.classList.remove('pl-refreshing');
                schedule();
            }
        }
        snapshotFailed() {
            this.imgA.removeAttribute('src');
            this.badge.hidden = true; this.stamp.hidden = true;
            this.showMessage('offline', 'ต้นทางไม่ส่งภาพในขณะนี้', ['retry', 'live', 'source']);
            this.emit('offline', { note: 'ติดต่อต้นทางไม่สำเร็จ — ไม่ได้แปลว่าพื้นที่ปกติหรือผิดปกติ' });
        }
        showSnapshotInfo(atRaw, kind, staleHeader) {
            const at = atRaw ? Date.parse(atRaw) : NaN;
            const age = Number.isFinite(at) ? Date.now() - at : null;
            const stale = staleHeader || (age !== null && age > STALE_MS);
            this.root.classList.toggle('pl-dim', stale);
            this.setBadge(stale ? 'stale' : 'still', stale ? 'ภาพเก่า' : 'ภาพนิ่ง');
            this.stamp.hidden = false;
            if (Number.isFinite(at)) {
                const verb = kind === 'capture' ? 'ถ่าย' : 'ดึงภาพ';
                this.stamp.textContent = `${verb} ${H.fmtTime(at)} · ${H.fmtAge(age)}`;
            } else this.stamp.textContent = 'ไม่ทราบเวลาถ่าย';
            this.lastSnapshot = { at: Number.isFinite(at) ? at : null, kind, stale };
            this.emit(stale ? 'stale' : 'ready', { at: this.lastSnapshot.at, kind, stale });
        }

        /* ---- ภาพสด ---- */
        startLive(live) {
            const token = this.token;
            if (!live) { this.setMode(this.cam.snapshot ? 'snapshot' : null); return; }
            this.showMessage('loading', 'กำลังเชื่อมต่อภาพสด…');
            this.emit('loading');
            this.liveTimeout = setTimeout(() => { if (token === this.token && this.state !== 'live') this.liveFailed(live); }, live.type === 'mjpeg' ? 15000 : LIVE_TIMEOUT_MS);
            this.liveCap = setTimeout(() => {
                if (token !== this.token) return;
                this.stopAll(true);
                this.video.hidden = !this.video.getAttribute('src');
                this.showMessage('paused', 'หยุดภาพสดอัตโนมัติหลัง 5 นาทีเพื่อประหยัดข้อมูล', ['resume', 'snapshot']);
                this.setBadge('still', 'หยุดชั่วคราว');
                this.emit('paused');
            }, this.opts.liveMaxMs);

            if (live.type === 'mjpeg') this.playMjpeg(live, token);
            else if (live.type === 'embed') this.playEmbed(live, token);
            else if (live.type === 'hls') this.playHls(live, token);
            else this.playVideo(live.url, token, live);
        }
        onLive(token) {
            if (token !== this.token) return;
            clearTimeout(this.liveTimeout);
            this.msg.hidden = true;
            this.root.classList.remove('pl-dim');
            this.setBadge('live', 'สด');
            this.stamp.hidden = true;
            this.emit('live');
        }
        liveFailed(live) {
            const token = this.token;
            if (this.cam.liveFallback && live !== this.cam.liveFallback) {
                this.stopAll();
                this.mode = 'live';
                this.startLive(this.cam.liveFallback);
                return;
            }
            this.stopAll();
            if (token !== this.token - 1) return;
            if (this.cam.snapshot) {
                this.notice = 'ต้นทางไม่ส่งภาพสดในขณะนี้ จึงแสดงภาพนิ่งล่าสุดแทน';
                this.mode = 'snapshot';
                this.root.dataset.mode = 'snapshot';
                this.loadSnapshot(false);
                return;
            }
            this.showMessage('offline', 'เชื่อมต่อภาพสดไม่ได้ในขณะนี้', ['retry', 'source']);
            this.emit('offline', { note: 'ต้นทางไม่ส่งภาพสด ลองใหม่ภายหลังหรือเปิดที่เว็บต้นทาง' });
        }
        /** หน้าเล่นของต้นทางในกรอบ (กล้องเทศบาลที่ส่งภาพแบบ WebRTC, YouTube) — กรอบถูกจำกัดสิทธิ์ด้วย sandbox */
        playEmbed(live, token) {
            const f = this.frame;
            this.imgA.hidden = true;
            f.hidden = false;
            f.onload = () => { if (token === this.token) this.onLive(token); };
            f.src = live.url;
        }
        playMjpeg(live, token) {
            let n = 0, everLive = false;
            let front = this.imgA, back = this.imgB;
            front.hidden = false;
            const connect = (img, first) => {
                img.onload = () => {
                    if (token !== this.token) return;
                    if (!first && img !== front) {
                        // สลับภาพเมื่อได้เฟรมแรกของการเชื่อมต่อใหม่ แล้วปิดการเชื่อมต่อเดิม
                        img.hidden = false; front.hidden = true; front.onload = front.onerror = null; front.removeAttribute('src');
                        [front, back] = [img, front];
                    }
                    if (!everLive) { everLive = true; this.onLive(token); }
                };
                img.onerror = () => {
                    if (token !== this.token) return;
                    if (!everLive) this.liveFailed(live);
                };
                img.src = live.url(++n);
            };
            connect(front, true);
            if (live.reconnectMs) this.reconnect = setInterval(() => { if (token === this.token && !document.hidden) connect(back, false); }, live.reconnectMs);
        }
        async playHls(live, token) {
            const v = this.video;
            v.hidden = false;
            this.imgA.hidden = true;
            v.onplaying = () => this.onLive(token);
            // สตรีมที่ที่อยู่ออกใหม่ทุกครั้ง (หมดอายุในไม่กี่นาที): ถามตัวออกที่อยู่ของต้นทางก่อน — ไม่ได้ที่อยู่ = กล้องไม่ส่งภาพอยู่
            if (live.resolve) {
                let url = '';
                try {
                    const res = await fetch(live.resolve, { cache: 'no-store' });
                    const body = await res.json();
                    const data = typeof body.body === 'string' ? JSON.parse(body.body) : body;
                    url = String(data.live_stream_url || '');
                } catch (e) { url = ''; }
                if (token !== this.token) return;
                if (!/^https:\/\/[a-z0-9.-]+\.amazonaws\.com\//.test(url)) { this.liveFailed(live); return; }
                live = { ...live, url, resolve: null };
            }
            // ใช้ hls.js ก่อนเสมอ (เสถียรกว่าตัวเล่นในเบราว์เซอร์กับสตรีมกล้อง) ตัวเล่นในเครื่องเป็นทางสำรอง
            let Hls = null;
            try { Hls = await loadHlsJs(); } catch (e) { Hls = null; }
            if (token !== this.token) return;
            if (Hls && Hls.isSupported()) {
                const hls = this.hls = new Hls({ enableWorker: true, lowLatencyMode: false, manifestLoadingTimeOut: 12000, fragLoadingTimeOut: 15000 });
                let netRetry = 0, mediaRetry = 0;
                hls.on(Hls.Events.ERROR, (_, d) => {
                    if (!d.fatal || token !== this.token) return;
                    // กล้องสดมักพลาด fragment ชั่วคราว (playlist เลื่อน) — กู้คืนก่อน แล้วค่อยถือว่าล้ม
                    if (d.type === Hls.ErrorTypes.NETWORK_ERROR && netRetry++ < 3 && d.details !== Hls.ErrorDetails.MANIFEST_LOAD_ERROR) { hls.startLoad(); return; }
                    if (d.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetry++ < 2) { hls.recoverMediaError(); return; }
                    this.liveFailed(live);
                });
                hls.on(Hls.Events.MANIFEST_PARSED, () => v.play().catch(() => {}));
                hls.loadSource(live.url);
                hls.attachMedia(v);
                return;
            }
            if (v.canPlayType('application/vnd.apple.mpegurl')) {
                v.onerror = () => { if (token === this.token) this.liveFailed(live); };
                v.src = live.url;
                v.play().catch(() => {});
                return;
            }
            this.liveFailed(live);
        }
        playVideo(url, token, live) {
            const v = this.video;
            v.hidden = false;
            this.imgA.hidden = true;
            v.onplaying = () => this.onLive(token);
            v.onerror = () => { if (token === this.token) this.liveFailed(live); };
            v.src = url;
            v.play().catch(() => {});
        }
    }

    H.Player = Player;
})();
