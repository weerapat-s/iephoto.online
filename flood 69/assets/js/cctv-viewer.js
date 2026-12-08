/** Shared image / MJPEG / HLS / MP4 viewer, with explicit stale and unavailable states. */
window.CctvViewer = (() => {
    let hls, timer, deadline, abort, objectUrl, version = 0, current, previousFocus;
    const el = id => document.getElementById(id);
    const stamp = value => new Date(value).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
    function cleanup() {
        version++;
        clearTimeout(timer); clearTimeout(deadline); abort?.abort(); abort = null;
        hls?.destroy(); hls = null;
        const video = el('cctvViewerVideo'), image = el('cctvViewerImage');
        if (video) { video.onplaying = video.onerror = null; video.pause(); video.removeAttribute('src'); video.load(); video.hidden = true; }
        if (image) { image.onload = image.onerror = null; image.removeAttribute('src'); image.style.display = 'none'; }
        if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = null;
    }
    function close() {
        cleanup(); current = null; el('cctvStreamModal')?.classList.remove('active');
        previousFocus?.focus?.();
    }
    function status(message, state = 'loading') {
        const badge = el('cctvViewerStatus'); badge.textContent = message; badge.dataset.state = state;
    }
    function unavailable() {
        clearTimeout(deadline);
        el('cctvViewerLoader').style.display = 'flex';
        el('cctvViewerLoader').innerHTML = '<i class="fa-solid fa-video-slash fa-2x"></i><span>เชื่อมต่อภาพกล้องไม่ได้ในขณะนี้</span><small>ลองใหม่ หรือเปิดเว็บไซต์ต้นทางด้านล่าง</small>';
        status('ภาพไม่พร้อมใช้งาน', 'offline');
    }
    function configure(source, mode) {
        cleanup(); const token = version;
        const image = el('cctvViewerImage'), video = el('cctvViewerVideo'), loader = el('cctvViewerLoader');
        loader.style.display = 'flex'; loader.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin fa-2x"></i><span>กำลังเชื่อมต่อภาพกล้อง…</span>';
        status('กำลังเชื่อมต่อ');
        const fail = () => {
            if (token !== version) return;
            if (mode !== 'snapshot' && source.snapshot) { configure(source, 'snapshot'); status('สตรีมขัดข้อง กำลังลองภาพนิ่ง', 'loading'); }
            else { cleanup(); unavailable(); }
        };
        deadline = setTimeout(fail, 18000);
        const toggle = el('btnToggleCctvMode');
        toggle.textContent = mode === 'snapshot' ? 'ภาพนิ่ง • อัปเดตทุก 15 วินาที' : mode === 'hls' ? 'วิดีโอ HLS' : mode === 'video' ? 'วิดีโอ MP4' : 'สตรีม MJPEG';
        const loaded = () => {
            if (token !== version) return;
            clearTimeout(deadline); loader.style.display = 'none'; status(mode === 'snapshot' ? 'ภาพจากต้นทาง' : 'กำลังแสดงสตรีม', 'ready');
        };
        if (mode === 'snapshot') {
            const load = async () => {
                if (token !== version || document.hidden) { if (token === version) timer = setTimeout(load, 15000); return; }
                abort = new AbortController();
                const timeout = setTimeout(() => abort?.abort(), 16000);
                try {
                    const response = await fetch(source.snapshot + '&refresh=true&t=' + Date.now(), { signal: abort.signal, cache: 'no-store' });
                    if (!response.ok || response.headers.get('X-Camera-Status') === 'offline' || !(response.headers.get('Content-Type') || '').startsWith('image/') || (response.headers.get('Content-Type') || '').includes('svg')) throw Error('unavailable');
                    const blob = await response.blob(); if (token !== version) return;
                    const old = objectUrl; objectUrl = URL.createObjectURL(blob);
                    image.onload = () => {
                        loaded(); image.style.display = 'block'; if (old) URL.revokeObjectURL(old);
                        const at = response.headers.get('X-Snapshot-At');
                        const stale = response.headers.get('X-Snapshot-Stale') === 'true';
                        status(stale ? 'ภาพเก่า • ' + (at ? stamp(at) : 'ไม่ทราบเวลา') : (response.headers.get('X-Snapshot-Time-Kind') === 'capture' ? 'เวลาภาพ • ' : 'รับภาพจากต้นทาง • ') + (at ? stamp(at) : stamp(Date.now())), stale ? 'stale' : 'ready');
                        window.dispatchEvent(new CustomEvent('cctv:status', { detail: { id: source.id, state: stale ? 'stale' : 'ready' } }));
                    };
                    image.onerror = fail; image.src = objectUrl;
                } catch (error) {
                    if (token !== version) return;
                    if (image.style.display === 'block') status('รับภาพใหม่ไม่ได้ • แสดงภาพก่อนหน้า', 'stale');
                    else unavailable();
                    window.dispatchEvent(new CustomEvent('cctv:status', { detail: { id: source.id, state: image.style.display === 'block' ? 'stale' : 'offline' } }));
                } finally {
                    clearTimeout(timeout);
                    if (token === version) timer = setTimeout(load, 15000);
                }
            };
            load();
        } else if (mode === 'mjpeg') {
            image.onload = () => { loaded(); image.style.display = 'block'; }; image.onerror = fail; image.src = source.mjpeg;
        } else {
            video.hidden = false; video.onplaying = loaded; video.onerror = fail;
            const url = mode === 'hls' ? source.hls : source.video;
            if (mode === 'hls' && window.Hls?.isSupported()) {
                hls = new Hls({ enableWorker: true, manifestLoadingTimeOut: 12000 });
                hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
                hls.loadSource(url); hls.attachMedia(video);
                hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => status('กดเล่นเพื่อดูวิดีโอ', 'ready')));
            } else {
                video.src = url; video.play().catch(() => status('กดเล่นเพื่อดูวิดีโอ', 'ready'));
            }
        }
    }
    function open(source) {
        const modal = el('cctvStreamModal'); if (!modal) return;
        previousFocus = document.activeElement; current = source;
        el('cctvViewerTitle').textContent = source.name;
        el('cctvViewerImage').alt = source.name;
        const link = el('cctvViewerSource'); link.href = /^https?:\/\//.test(source.sourceUrl || '') ? source.sourceUrl : 'https://telemetry.dwr.go.th/';
        link.textContent = 'เปิดต้นทาง • ' + (source.providerName || 'CCTV');
        el('cctvViewerMeta').replaceChildren();
        for (const [label, value] of [['พื้นที่', source.province || 'ไม่ระบุ'], ['แหล่งข้อมูล', source.providerName], ['รหัสกล้อง', source.code], ['พิกัด', Number.isFinite(source.lat) && Number.isFinite(source.lng) ? source.lat.toFixed(5) + ', ' + source.lng.toFixed(5) : 'ไม่มีพิกัด']]) {
            const item = document.createElement('div'), small = document.createElement('small'), strong = document.createElement('strong');
            small.textContent = label; strong.textContent = value || '—'; item.append(small, strong); el('cctvViewerMeta').append(item);
        }
        const modes = ['snapshot','hls','video','mjpeg'].filter(key => source[key]); let modeIndex = 0;
        const toggle = el('btnToggleCctvMode'); toggle.disabled = modes.length < 2;
        toggle.onclick = () => configure(source, modes[(++modeIndex) % modes.length]);
        el('btnRefreshCctvSnap').onclick = () => modes.length ? configure(source, modes[modeIndex % modes.length]) : unavailable();
        const locate = el('btnLocateCctvOnMap'); locate.disabled = !Number.isFinite(source.lat) || !Number.isFinite(source.lng);
        locate.onclick = () => { close(); source.locate?.(); };
        modal.classList.add('active'); el('btnCloseCctvViewerModal').focus();
        if (modes.length) configure(source, modes[0]); else { cleanup(); unavailable(); toggle.textContent = 'ดูภาพในเว็บไซต์ต้นทาง'; }
    }
    document.addEventListener('DOMContentLoaded', () => {
        el('btnCloseCctvViewerModal')?.addEventListener('click', close);
        el('cctvStreamModal')?.addEventListener('click', event => { if (event.target === el('cctvStreamModal')) close(); });
        document.addEventListener('keydown', event => {
            if (!el('cctvStreamModal')?.classList.contains('active')) return;
            if (event.key === 'Escape') { event.stopImmediatePropagation(); close(); }
            if (event.key === 'Tab') {
                const focusable = [...el('cctvStreamModal').querySelectorAll('button:not([disabled]), a[href], video')].filter(node => node.getClientRects().length);
                const first = focusable[0], last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            }
        }, true);
        new MutationObserver(() => { if (current && !el('cctvStreamModal').classList.contains('active')) { cleanup(); current = null; } }).observe(el('cctvStreamModal'), { attributes: true, attributeFilter: ['class'] });
    });
    return { open, close };
})();
