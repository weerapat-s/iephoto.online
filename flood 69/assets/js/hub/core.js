/**
 * Camera Hub — ข้อมูลกลาง: แหล่งกล้อง การแปลงข้อมูลทุกแหล่งให้เป็นรูปแบบเดียว สถานะ และเครื่องมือทั่วไป
 *
 * กล้องทุกตัวถูกแปลงเป็น:
 *   { key, src, rawId, name, code, province, area, lat, lng, sourceUrl,
 *     snapshot: { url, via: 'fetch'|'img', at } | null,
 *     live: { type: 'hls'|'mjpeg'|'mp4', url, reconnectMs } | null,
 *     stationId?, own? }
 * `key` = `${src}:${rawId}` ใช้เป็นลิงก์แชร์ (#cam=key) และกุญแจของรายการติดตาม
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;

    H.SOURCES = {
        own:   { label: 'สถานีของเรา', color: '#34d399', url: 'dashboard' },
        dwr:   { label: 'กรมทรัพยากรน้ำ', color: '#38bdf8', url: 'https://telemetry.dwr.go.th/' },
        tw:    { label: 'เขื่อน · คลังน้ำแห่งชาติ', color: '#2dd4bf', url: 'https://www.thaiwater.net/water/cctv' },
        ddpm:  { label: 'ปภ. เฝ้าระวังลุ่มน้ำ', color: '#fb923c', url: 'https://cctv.disaster.go.th/' },
        doh:   { label: 'กรมทางหลวง', color: '#f59e0b', url: 'https://traffic.longdo.com/' },
        itic:  { label: 'iTIC', color: '#a78bfa', url: 'https://live.iticfoundation.org/' },
        bkk:   { label: 'กทม.', color: '#f472b6', url: 'https://floodbangkok.bangkok.go.th/' },
        local: { label: 'เทศบาลท้องถิ่น', color: '#a3e635', url: '' },
        web:   { label: 'เว็บแคม · ชายฝั่ง · สวนสัตว์', color: '#f0abfc', url: '' }
    };
    H.SOURCE_ORDER = ['own', 'dwr', 'tw', 'ddpm', 'bkk', 'local', 'doh', 'itic', 'web'];

    // สถานะระดับน้ำ (DWR) — ค่า 0/0 หรือไม่มีเวลา = ไม่มีข้อมูล ไม่ใช่ "น้ำน้อย"
    H.WATER = {
        overflow: { th: 'ล้นตลิ่ง', color: '#ef4444', rank: 5 },
        high:     { th: 'น้ำมาก', color: '#f97316', rank: 4 },
        normal:   { th: 'ปกติ', color: '#22c55e', rank: 3 },
        low:      { th: 'น้ำน้อย', color: '#eab308', rank: 2 },
        crit_low: { th: 'น้ำน้อยวิกฤต', color: '#a16207', rank: 1 },
        nodata:   { th: 'ไม่มีข้อมูล', color: '#64748b', rank: 0 }
    };
    H.OWN_STATUS = {
        CRITICAL: { th: 'วิกฤต', color: '#ef4444', rank: 5 },
        WARNING:  { th: 'เฝ้าระวัง', color: '#f97316', rank: 4 },
        NORMAL:   { th: 'ปกติ', color: '#22c55e', rank: 3 }
    };

    /**
     * ระดับงานวาดตามอุปกรณ์ — โทรศัพท์/แท็บเล็ต (หน้าจอสัมผัสหรือจอแคบ) และเครื่องหน่วยความจำน้อยใช้ชุด "light":
     * ผ้าใบวาดเล็กลง ไม่เบลอพื้นหลังแผง อนิเมชันเส้นแม่น้ำเฉพาะตอนซูมใกล้ หมุดภาพข่าวจำกัดจำนวน
     * (เบราว์เซอร์บนโทรศัพท์ปิดหน้าเว็บทิ้งเมื่อหน่วยความจำกราฟิกเต็ม — เกิดตอนซูมออกเร็ว ๆ ขณะทุกอย่างเคลื่อนไหวพร้อมกัน)
     */
    H.PERF = (() => {
        const light = window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 767px)').matches
            || (navigator.deviceMemory && navigator.deviceMemory <= 4);
        document.documentElement.classList.toggle('perf-light', !!light);
        return {
            light: !!light,
            canvasPadding: light ? 0.12 : 0.3,   // ส่วนที่วาดเผื่อรอบจอ (สัดส่วนของจอ)
            keepBuffer: light ? 1 : 2,            // แถว tile ที่เก็บไว้นอกจอ
            minZoom: light ? 5 : 4,               // ซูมออกได้ถึงระดับภูมิภาค (ไทยและประเทศรอบข้าง)
            flowMinZoom: light ? 11 : 8,          // ลายน้ำไหลของแม่น้ำเริ่มเคลื่อนไหวที่ซูมนี้
            photoPins: light ? 8 : 30,            // จำนวนหมุดข่าวที่แสดงเป็นภาพ
            photoMinZoom: light ? 10 : 8
        };
    })();

    /**
     * ช่วงเวลาที่แสดง (timeline) — เหตุการณ์ที่เก่ากว่าช่วงนี้ถูกซ่อนจากแผนที่และรายการ ลดความรก
     * ใช้กับข้อมูลที่เป็น "เหตุการณ์มีเวลา": ข่าว รายงานของประชาชน เรื่องร้องเรียน ถนนน้ำท่วม เหตุบนถนน แผ่นดินไหว
     * ค่าที่วัดสด (ระดับน้ำ ฝน กล้อง เขื่อน) ไม่ถูกกรอง · ค่าเริ่มต้น 24 ชั่วโมง ผู้ใช้เลือกให้ยาวกว่านั้นได้
     */
    H.Time = (() => {
        const STOPS = [1, 3, 6, 12, 24, 48, 72, 168];
        const saved = () => { try { return JSON.parse(localStorage.getItem('hub.timeWindow')); } catch (e) { return null; } };
        let hours = STOPS.includes(saved()) ? saved() : 24;
        const ms = t => (typeof t === 'number' ? t : Date.parse(t));
        const feeds = {};   // ชั้นข้อมูล → ฟังก์ชันคืนเวลาของทุกรายการ (ก่อนกรอง) ใช้วาดกราฟแท่งบนตัวเลือกช่วงเวลา
        return {
            STOPS,
            get hours() { return hours; },
            set(h) {
                if (!STOPS.includes(h) || h === hours) return;
                hours = h;
                try { localStorage.setItem('hub.timeWindow', JSON.stringify(h)); } catch (e) { /* โหมดส่วนตัว */ }
                H.emit('time:changed', h);
            },
            label: (h = hours) => (h < 48 ? h + ' ชม.' : (h / 24) + ' วัน'),
            /** รายการที่ไม่มีเวลา ถือว่าอยู่ในช่วง (ไม่ซ่อนสิ่งที่บอกอายุไม่ได้) */
            within: t => { const at = ms(t); return !Number.isFinite(at) || Date.now() - at <= hours * 3600000; },
            /** สำเนาของชุดข้อมูลที่เหลือเฉพาะรายการในช่วงเวลา · timeHidden = จำนวนที่ถูกซ่อน */
            clip(data, key = 'items', getT = it => it.t) {
                const all = data[key] || [];
                const kept = all.filter(it => H.Time.within(getT(it)));
                return { ...data, [key]: kept, timeHidden: all.length - kept.length };
            },
            feed: (name, fn) => { feeds[name] = fn; },
            feeds
        };
    })();

    H.AREAS = {
        metro:      { center: [13.86, 100.56], zoom: 10 },
        pathum:     { center: [14.02, 100.58], zoom: 11, provinces: ['ปทุมธานี'] },
        bangkok:    { center: [13.75, 100.54], zoom: 11, provinces: ['กรุงเทพมหานคร'] },
        nonthaburi: { center: [13.88, 100.47], zoom: 12, provinces: ['นนทบุรี'] },
        chachoengsao: { center: [13.69, 101.07], zoom: 11, provinces: ['ฉะเชิงเทรา'] },
        basin:      { center: [15.2, 100.3], zoom: 8 },
        thailand:   { center: [13.2, 101.0], zoom: 6 },
        asean:      { center: [14.5, 103.5], zoom: 5 }
    };

    /* ---------------- state + events ---------------- */
    H.state = {
        cameras: [],
        byKey: new Map(),
        stations: [],          // DWR telemetry
        stationById: new Map(),
        bkkStations: [],       // คลอง กทม.
        own: [],               // สถานีของเรา (raw)
        health: {},            // src -> { status, at, count, note }
        gistda: null,
        radar: null
    };
    const listeners = {};
    H.on = (evt, fn) => { (listeners[evt] = listeners[evt] || []).push(fn); };
    H.emit = (evt, data) => { (listeners[evt] || []).forEach(fn => { try { fn(data); } catch (e) { console.error('[Hub]', evt, e); } }); };

    /* ---------------- utils ---------------- */
    H.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    H.store = {
        get(key, fallback) {
            try { const v = localStorage.getItem('hub.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
        },
        set(key, value) { try { localStorage.setItem('hub.' + key, JSON.stringify(value)); } catch { /* private mode */ } }
    };
    H.km = (a, b) => {
        const R = 6371, rad = Math.PI / 180;
        const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(h));
    };
    H.fmtDist = km => km < 0.015 ? 'จุดเดียวกัน' : km < 1 ? Math.round(km * 1000) + ' ม.' : (km < 100 ? km.toFixed(1) : Math.round(km).toLocaleString('th-TH')) + ' กม.';
    const tz = { timeZone: 'Asia/Bangkok' };
    H.fmtTime = d => new Date(d).toLocaleTimeString('th-TH', { ...tz, hour: '2-digit', minute: '2-digit' });
    H.fmtDateTime = d => new Date(d).toLocaleString('th-TH', { ...tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    H.fmtAge = ms => {
        const m = Math.round(ms / 60000);
        if (m < 1) return 'เมื่อสักครู่';
        if (m < 60) return m + ' นาทีที่แล้ว';
        const h = Math.round(m / 60);
        if (h < 48) return h + ' ชม. ที่แล้ว';
        return Math.round(h / 24) + ' วันที่แล้ว';
    };
    H.norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

    async function getJson(url, timeoutMs = 20000) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            if (res.status === 204) return null;   // ต้นทางบอกว่าไม่มีข้อมูล (เช่น ใช้ Longdo ไม่ได้)
            return await res.json();
        } finally { clearTimeout(t); }
    }
    H.getJson = getJson;

    const validLL = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5 && lat <= 21 && lng >= 97 && lng <= 106;

    function setHealth(src, status, extra = {}) {
        H.state.health[src] = { ...(H.state.health[src] || {}), status, ...extra };
        H.emit('health', H.state.health);
    }

    /* ---------------- water status helpers ---------------- */
    H.stationStatus = st => {
        if (!st) return null;
        const noData = !st.time || ((st.cap || 0) === 0 && (st.wl || 0) === 0);
        return noData ? 'nodata' : (H.WATER[st.statusKey] ? st.statusKey : 'normal');
    };
    H.bkkStatus = st => {
        if (st.offline || typeof st.value !== 'number') return 'nodata';
        if (st.statusCode === 3 || (st.critical != null && st.value >= st.critical)) return 'overflow';
        if (st.statusCode === 1 || (st.warning != null && st.value >= st.warning)) return 'high';
        return 'normal';
    };
    /** ระดับความเสี่ยงของกล้อง (ใช้เรียง "จุดน้ำสูงก่อน") — 0 = ไม่มีข้อมูลน้ำ */
    H.cameraRisk = cam => {
        if (cam.own) return (H.OWN_STATUS[cam.own.status] || {}).rank || 0;
        if (cam.stationId) {
            const key = H.stationStatus(H.state.stationById.get(cam.stationId));
            return key ? H.WATER[key].rank : 0;
        }
        return 0;
    };

    /* ---------------- normalizers ---------------- */
    function fromOwn(st) {
        const lat = Number(st.lat), lng = Number(st.lng);
        if (!validLL(lat, lng)) return null;
        const at = st.last_updated ? new Date(st.last_updated * 1000).toISOString() : null;
        const hls = st.stream_type === 'hls' && st.stream_url;
        return {
            key: 'own:' + st.id, src: 'own', rawId: st.id,
            name: (st.name && st.name.th) || st.id, code: st.id,
            province: 'ปทุมธานี', area: st.waterway || '',
            lat, lng, sourceUrl: './s/' + encodeURIComponent(st.id),
            snapshot: st.latest_image ? { url: st.latest_image, via: 'img', at, kind: 'capture' } : null,
            live: hls ? { type: 'hls', url: './api/hls-proxy.php?url=' + encodeURIComponent(st.stream_url) } : null,
            own: {
                level: st.current_level, warn: st.warning_level, crit: st.critical_level,
                status: st.status, updated: at, waterway: st.waterway
            }
        };
    }
    function fromDwr(c) {
        const lat = Number(c.lat), lng = Number(c.lng);
        if (!validLL(lat, lng) || !c.code) return null;
        const code = encodeURIComponent(c.code);
        return {
            key: 'dwr:' + c.id, src: 'dwr', rawId: c.id,
            name: c.name, code: c.code, province: c.province || '',
            area: [c.district && 'อ.' + c.district, c.basin && 'ลุ่มน้ำ' + c.basin].filter(Boolean).join(' · '),
            lat, lng, sourceUrl: 'https://telemetry.dwr.go.th/',
            snapshot: { url: './api/cctv-proxy.php?action=snapshot&code=' + code + '&stnId=' + encodeURIComponent(c.id), via: 'fetch' },
            // DWR สะท้อน origin ใน CORS และตัดการเชื่อมต่อเองทุก ~15 วินาที จึงต่อใหม่เป็นรอบ
            live: { type: 'mjpeg', url: n => 'https://telemetry.dwr.go.th/api/public/cctv/mjpegStream?stnCode=' + code + '&_=' + n, reconnectMs: 15000 },
            stationId: c.id
        };
    }
    function fromHighway(c) {
        const lat = Number(c.lat), lng = Number(c.lng);
        if (!validLL(lat, lng)) return null;
        const doh = c.organization === 'กรมทางหลวง';
        const usable = u => u && !u.includes('X.X.X.X');
        const id = encodeURIComponent(c.id);
        let live = null;
        if (usable(c.hlsUrl) && c.hlsUrl.startsWith('https://')) live = { type: 'hls', url: c.hlsUrl };
        else if (usable(c.vdoUrl)) live = { type: 'mjpeg', url: () => './api/cctv-proxy.php?action=highway_stream&id=' + id };
        return {
            key: (doh ? 'doh:' : 'itic:') + c.id, src: doh ? 'doh' : 'itic', rawId: c.id,
            name: c.title || c.rawTitle || c.id, code: c.route || c.code || '',
            province: c.province || '', area: c.route || '',
            lat, lng, sourceUrl: usable(c.link) ? c.link : (doh ? 'https://traffic.longdo.com/' : 'https://live.iticfoundation.org/'),
            snapshot: usable(c.imgUrl) ? { url: './api/cctv-proxy.php?action=highway_snap&id=' + id, via: 'fetch' } : null,
            live,
            liveFallback: live && live.type === 'hls' && usable(c.vdoUrl) ? { type: 'mjpeg', url: () => './api/cctv-proxy.php?action=highway_stream&id=' + id } : null
        };
    }
    function fromMetro(c) {
        const lat = Number(c.lat), lng = Number(c.lng);
        if (!validLL(lat, lng)) return null;
        // เทศบาล/เมือง (ปากเกร็ด รังสิต นครศรีฯ อุดรฯ สมุย พัทยา สระบุรี ขอนแก่น) = local · กทม. (ระบายน้ำ + จราจร) = bkk · ปภ. = ddpm · กรมทางหลวง = doh · YouTube/สวนสัตว์ = web
        const src = { floodbangkok: 'bkk', bmatraffic: 'bkk', thaiwater: 'tw', egat: 'tw', ddpm: 'ddpm', dohsite: 'doh', zoodio: 'web', youtube: 'web', gistda: 'web' }[c.provider] || 'local';
        const id = encodeURIComponent(c.id);
        const provider = { floodbangkok: 'Flood Bangkok', bmatraffic: 'BMA Traffic', ddpm: 'ปภ.', hatyai: 'หาดใหญ่', egat: 'กฟผ.', gistda: 'GISTDA', saensuk: 'แสนสุข (บางแสน)', huahin: 'หัวหิน', nan: 'น่าน', loei: 'เลย', pakkret: 'ปากเกร็ด', rangsit: 'นครรังสิต', thaiwater: 'คลังข้อมูลน้ำแห่งชาติ', nst: 'นครศรีธรรมราช', udon: 'อุดรธานี',
            samui: 'เกาะสมุย', dohsite: 'กรมทางหลวง', zoodio: 'Zoodio', youtube: 'YouTube', portal: 'ศูนย์รวมกล้อง' }[c.provider] || c.provider;
        // ภาพสด: HLS ที่ต้นทางเปิดให้เล่นข้ามเว็บ · หน้าเล่นของต้นทางที่ฝังได้ (iframe) · วิดีโอผ่านตัวกลางของเรา (เฉพาะ กทม.)
        const live = c.hlsUrl ? { type: 'hls', url: c.hlsUrl }
            : c.hlsResolve ? { type: 'hls', url: '', resolve: c.hlsResolve }
            : c.embedUrl ? { type: 'embed', url: c.embedUrl }
            : c.videoUrl && c.provider !== 'floodbangkok' ? { type: 'mp4', url: './api/metropolitan-media.php?id=' + id + '&mode=video' } : null;
        return {
            key: src + ':' + c.id, src, rawId: c.id,
            name: c.name || c.code, code: c.code || '', province: c.province || '',
            area: provider + (c.site && c.site !== c.name ? ' · ' + c.site : ''),
            lat, lng, sourceUrl: c.sourceUrl || '',
            approx: !!c.approx,           // พิกัดเป็นจุดของย่าน/สถานที่ ไม่ใช่ตำแหน่งกล้อง
            offline: !!c.offline,         // ทะเบียนต้นทางบอกว่ากล้องไม่ส่งภาพ (หมุดลิงก์ไปต้นทาง)
            dedupe: !!c.dedupe,           // ซ้ำกับกล้องของแหล่งอื่นได้ (ดู replaceSource)
            snapshot: c.snapshotDirect ? { url: c.snapshotDirect, via: 'img', note: c.provider === 'youtube' ? 'ภาพปกของการถ่ายทอดสดจาก YouTube' : 'ภาพตัวอย่างจากต้นทาง' }
                : c.snapshotUrl ? { url: './api/metropolitan-media.php?id=' + id + '&mode=snapshot', via: 'fetch' } : null,
            // วิดีโอของ Flood Bangkok อยู่บนโฮสต์ภายใน กทม. (rtc-bkk-*.larry-cctv.com ไม่มีใน DNS สาธารณะ)
            // เว็บต้นทางเองก็แสดงเป็นภาพนิ่งผ่าน proxy จึงไม่เสนอ "ดูสด" ที่เปิดไม่ได้
            loadingText: c.provider === 'floodbangkok' ? 'กำลังขอภาพจาก Flood Bangkok (มักใช้ 10–20 วินาที)…' : '',
            live,
            liveFallback: c.hlsAlt ? { type: 'hls', url: c.hlsAlt } : null
        };
    }

    function rebuildIndex() {
        const order = src => H.SOURCE_ORDER.indexOf(src);
        H.state.cameras.sort((a, b) => order(a.src) - order(b.src));
        H.state.byKey = new Map(H.state.cameras.map(c => [c.key, c]));
        H.emit('cameras', H.state.cameras);
    }
    function replaceSource(srcs, list) {
        H.state.cameras = H.state.cameras.filter(c => !srcs.includes(c.src)).concat(list.filter(Boolean));
        // จุดของกรมทางหลวงที่ดึงตรง (dedupe) ซ้ำกับกล้องกรมทางหลวงจาก Longdo ซึ่งมีภาพนิ่ง — ห่างกันไม่เกิน 150 ม. เก็บตัวที่มีภาพ
        const keep = H.state.cameras.filter(c => c.src === 'doh' && !c.dedupe);
        if (keep.length) H.state.cameras = H.state.cameras.filter(c => !c.dedupe || !keep.some(k => Math.abs(k.lat - c.lat) < 0.002 && Math.abs(k.lng - c.lng) < 0.002 && H.km([k.lat, k.lng], [c.lat, c.lng]) < 0.15));
        rebuildIndex();
    }

    /* ---------------- loaders ---------------- */
    async function loadOwn() {
        setHealth('own', 'loading');
        try {
            const data = await getJson('./api/stations.php');
            H.state.own = data.stations || [];
            replaceSource(['own'], H.state.own.map(fromOwn));
            setHealth('own', 'ok', { at: new Date().toISOString(), count: H.state.own.length });
        } catch (e) { setHealth('own', 'error', { note: e.message }); }
    }
    async function loadDwr() {
        setHealth('dwr', 'loading');
        const [cams, stns] = await Promise.allSettled([
            getJson('./api/waterwatch.php?endpoint=dwr_cctv'),
            getJson('./api/waterwatch.php?endpoint=dwr_stations', 30000)
        ]);
        if (stns.status === 'fulfilled') {
            H.state.stations = stns.value.stations || [];
            H.state.stationById = new Map(H.state.stations.map(s => [s.id, s]));
            H.state.health.water = { status: 'ok', at: stns.value.timestamp || new Date().toISOString(), count: H.state.stations.length };
            H.emit('stations', H.state.stations);
        } else {
            H.state.health.water = { status: 'error', note: String(stns.reason) };
        }
        if (cams.status === 'fulfilled') {
            const list = (cams.value.cameras || []).map(fromDwr);
            replaceSource(['dwr'], list);
            setHealth('dwr', 'ok', { at: cams.value.timestamp || new Date().toISOString(), count: list.filter(Boolean).length });
        } else {
            setHealth('dwr', 'error', { note: String(cams.reason) });
        }
    }
    async function loadHighway() {
        setHealth('doh', 'loading'); setHealth('itic', 'loading');
        try {
            const data = await getJson('./api/waterwatch.php?endpoint=highway_cctv');
            const list = (data.cameras || []).map(fromHighway).filter(Boolean);
            // จุดของกรมทางหลวงที่มาจากทะเบียนตรง (โหลดแยกใน loadMetro) อยู่ในแหล่ง doh เดียวกัน — เก็บไว้
            replaceSource(['doh', 'itic'], list.concat(H.state.cameras.filter(c => c.src === 'doh' && c.dedupe)));
            const at = data.timestamp || new Date().toISOString();
            setHealth('doh', 'ok', { at, count: list.filter(c => c.src === 'doh').length });
            setHealth('itic', 'ok', { at, count: list.filter(c => c.src === 'itic').length });
        } catch (e) {
            setHealth('doh', 'error', { note: e.message }); setHealth('itic', 'error', { note: e.message });
        }
    }
    async function loadMetro() {
        const all = ['bkk', 'local', 'tw', 'ddpm', 'web'];
        all.forEach(src => setHealth(src, 'loading'));
        try {
            const data = await getJson('./api/metropolitan-cctv.php');
            const list = (data.cameras || []).map(fromMetro).filter(Boolean);
            H.state.externalSources = (data.sources || []).filter(s => !s.mapped);
            // กล้องกรมทางหลวงจาก Longdo (โหลดแยก) อยู่ในแหล่ง doh เดียวกัน — แทนที่เฉพาะจุดที่มาจากทะเบียนนี้
            H.state.cameras = H.state.cameras.filter(c => !(c.src === 'doh' && c.dedupe));
            replaceSource(all, list);
            const p = data.providers || {};
            const stale = id => p[id] && (p[id].stale || p[id].error);
            setHealth('ddpm', stale('ddpm') ? 'stale' : 'ok', { at: p.ddpm && p.ddpm.timestamp, count: list.filter(c => c.src === 'ddpm').length });
            setHealth('bkk', stale('floodbangkok') || stale('bmatraffic') ? 'stale' : 'ok', { at: p.floodbangkok && p.floodbangkok.timestamp, count: list.filter(c => c.src === 'bkk').length });
            setHealth('local', stale('pakkret') || stale('rangsit') ? 'stale' : 'ok', { at: p.pakkret && p.pakkret.timestamp, count: list.filter(c => c.src === 'local').length });
            setHealth('tw', stale('thaiwater') ? 'stale' : 'ok', { at: p.thaiwater && p.thaiwater.timestamp, count: list.filter(c => c.src === 'tw').length });
            setHealth('web', stale('youtube') || stale('zoodio') ? 'stale' : 'ok', { at: p.youtube && p.youtube.timestamp, count: list.filter(c => c.src === 'web').length });
            // กรมทางหลวง: ชื่อจุดและที่อยู่สตรีมเติมทีละชุดที่เซิร์ฟเวอร์ — เรียกเป็นพื้นหลังจนครบ แล้วโหลดทะเบียนใหม่
            enrichDoh((data.cameras || []).some(c => c.provider === 'dohsite' && !c.enriched));
            H.emit('externalSources', H.state.externalSources);
        } catch (e) {
            all.forEach(src => setHealth(src, 'error', { note: e.message }));
        }
    }
    let enriching = false, enrichRuns = 0;
    async function enrichDoh(needed) {
        if (!needed || enriching || enrichRuns >= 2) return;
        enriching = true; enrichRuns++;
        let done = 0;
        try {
            for (let round = 0; round < 30; round++) {
                const res = await getJson('./api/metropolitan-cctv.php?enrich=dohsite', 60000);
                done += res.done || 0;
                if (!(res.pending > 0) || !res.done) break;          // ครบแล้ว / ต้นทางไม่ตอบ / มีคำขออื่นกำลังทำ
                await new Promise(r => setTimeout(r, 4000));
            }
        } catch (e) { /* รอบหน้าเปิดเว็บค่อยทำต่อ */ }
        enriching = false;
        if (done) loadMetro();
    }
    async function loadBkkWater() {
        try {
            const data = await getJson('./api/waterwatch.php?endpoint=bangkok');
            H.state.bkkStations = (data.rows || []).filter(r => validLL(Number(r.lat), Number(r.lng)));
            H.emit('bkkStations', H.state.bkkStations);
        } catch (e) { console.warn('[Hub] bangkok canals', e); }
    }
    // ภาพเรดาร์ออกใหม่ทุก 10 นาที — จำรายการภาพไว้ 5 นาที แล้วถามใหม่ (ชั้นเรดาร์ที่เปิดค้างไว้จึงได้ภาพล่าสุดเอง)
    H.loadRadar = () => cached('radar', 280000, async () => {
        const data = await getJson('./api/waterwatch.php?endpoint=rainviewer');
        H.state.radar = (data.radarFrames || []).filter(f => f.tileUrl);
        return H.state.radar;
    });
    /* ---- ชั้นข้อมูลน้ำท่วม (โหลดเมื่อผู้ใช้เปิดชั้นนั้น) ---- */
    const once = {};
    const cached = (key, ttlMs, loader) => {
        const hit = once[key];
        if (hit && Date.now() - hit.at < ttlMs) return hit.promise;
        const promise = loader().catch(e => { delete once[key]; throw e; });
        once[key] = { at: Date.now(), promise };
        return promise;
    };
    H.gistdaCounts = () => cached('gistdaCounts', 10 * 60000, () => getJson('./api/gistda.php?count=1', 60000));
    /** สรุปพื้นที่น้ำท่วมรายจังหวัด — เซิร์ฟเวอร์สรุปจากทุกแปลงและอาจตอบว่ายังไม่เสร็จ จึงถามซ้ำจน done */
    H.gistdaSummary = async (key, onProgress) => {
        for (let i = 0; i < 40; i++) {
            const res = await getJson('./api/gistda.php?summary=' + key, 60000);
            if (res.done) return res;
            if (res.error && i > 2) throw new Error(res.error);
            if (onProgress) onProgress(res);
            await new Promise(r => setTimeout(r, 800));
        }
        throw new Error('timeout');
    };
    H.gistdaIdentify = (key, lat, lng) => getJson(`./api/gistda.php?identify=${key}&lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, 30000);
    H.loadHyacinth = () => cached('hyacinth', 6 * 3600000, () => getJson('./api/gistda.php?hyacinth=1', 90000));
    H.loadTraffy = hours => cached('traffy' + hours, 170000, () => getJson('./api/floodlayers.php?src=traffy&hours=' + hours, 90000));
    H.loadBmaRisk = () => cached('bmaRisk', 24 * 3600000, () => getJson('./api/floodlayers.php?src=bma_risk', 60000));
    H.loadBmaSensors = () => cached('bmaSensors', 50000, () => getJson('./api/floodlayers.php?src=bma_sensors', 60000));
    H.loadThaiWater = () => cached('thaiwater', 270000, () => getJson('./api/floodlayers.php?src=thaiwater', 60000));
    H.loadCrowd = () => cached('crowd', 50000, () => getJson('./api/floodlayers.php?src=crowd', 60000));
    H.loadBmaInfra = () => cached('bmaInfra', 24 * 3600000, () => getJson('./api/floodlayers.php?src=bma_infra', 90000));
    H.loadNews = () => cached('news', 170000, () => getJson('./api/floodlayers.php?src=news', 60000));
    H.loadBoundaries = () => cached('boundaries', 24 * 3600000, () => getJson('./assets/data/boundaries.json', 60000));
    H.loadRivers = () => cached('rivers', 24 * 3600000, () => getJson('./assets/data/rivers.json', 60000));
    H.loadCanalLines = () => cached('canalLines', 24 * 3600000, () => getJson('./assets/data/canals.json', 60000));
    H.loadCyclones = () => cached('cyclones', 15 * 60000, () => getJson('./api/storm.php?endpoint=cyclones', 60000));
    /** สถานะระดับน้ำของ ThaiWater (1–5) → กุญแจสีเดียวกับสถานีอื่น */
    H.twStatus = it => ({ 5: 'overflow', 4: 'high', 3: 'normal', 2: 'low', 1: 'crit_low' }[it.level] || 'nodata');
    // Floodboard เปิดข้อมูลแบบ open data (CORS) — ขอจากต้นทางโดยตรง ไม่ผ่านเซิร์ฟเวอร์เรา
    // ถนนน้ำท่วม = ช่วงถนนจากรายงานของผู้ใช้เว็บนี้ (วางไว้ท้ายสุดจึงวาดทับอยู่บน) + ชุดข้อมูลเปิดของ Floodboard — แหล่งใดล่มก็ยังแสดงอีกแหล่ง
    H.loadFloodRoads = () => cached('roads', 110000, async () => {
        const [fb, site] = await Promise.allSettled([getJson('https://www.floodboard.org/api/export/roads.geojson', 40000), getJson('./api/report.php?format=roads', 40000)]);
        if (fb.status !== 'fulfilled' && site.status !== 'fulfilled') throw new Error('roads');
        const mine = site.status === 'fulfilled' ? site.value.features || [] : [];
        return { type: 'FeatureCollection', features: [...(fb.status === 'fulfilled' ? fb.value.features || [] : []), ...mine], siteCount: mine.length, floodboardOk: fb.status === 'fulfilled' };
    });

    /* ---- POPNIX Flood (ข้อมูลเปิด) ผ่านแคชของเซิร์ฟเวอร์เรา: คลอง กทม. ฝนรายสถานี แม่น้ำเจ้าพระยา ---- */
    /* แผนผังคลองของ กทม. (ต้นทางทางการ): เครื่องสูบ ประตูน้ำ ระดับน้ำด้านนอก อัตราการไหล — เติมให้ชั้นคลอง และเป็นทางสำรองเมื่อ POPNIX ดึงไม่ได้ */
    H.loadKlong = () => cached('klong', 110000, () => getJson('./api/klong.php?src=stations', 40000));
    const pad2 = n => String(n).padStart(2, '0');
    /** ข้อมูลของ กทม. → รูปแบบเดียวกับ POPNIX (ไม่มีแนวโน้มและกราฟ 6 ชม.) */
    function klongAsCanals(k) {
        const stations = k.stations.map(s => {
            const at = s.t ? new Date(Date.parse(s.t) + 7 * 3600000) : null;   // เวลาไทยแบบไม่มีเขตเวลา ตามรูปแบบของ POPNIX
            return { id: s.id, name: s.name, river: s.river, lat: s.lat, lng: s.lng, warn: s.warn, crit: s.crit, bed: s.bed, bank: s.bank, wl: s.wl,
                max_day: s.maxDay, max_yday: s.maxYesterday, delta: null, trend: null, spark: [],
                measured_at: at ? `${at.getUTCFullYear()}-${pad2(at.getUTCMonth() + 1)}-${pad2(at.getUTCDate())} ${pad2(at.getUTCHours())}:${pad2(at.getUTCMinutes())}:00` : null,
                online: !!s.t && Date.now() - Date.parse(s.t) < 3 * 3600000,
                level: s.wl == null ? 'none' : s.crit != null && s.wl >= s.crit ? 'crit' : s.warn != null && s.wl >= s.warn ? 'warn' : s.warn == null ? 'unk' : 'ok' };
        });
        const latest = stations.reduce((m, s) => (s.measured_at && s.measured_at > m ? s.measured_at : m), '');
        return { stations, summary: { latest }, fetchedAt: k.fetchedAt, stale: !!k.stale, via: 'bma' };
    }
    H.loadCanals = () => cached('canals', 50000, () => getJson('./api/popnix.php?src=canals', 30000).catch(() => H.loadKlong().then(klongAsCanals)));
    /* ---- ฝนทั่วประเทศ: สถานีวัดฝน ~4,700 สถานี (ตารางแบบย่อ → อ็อบเจกต์) และ "ตอนนี้ฝนตกที่ไหน" จากสถานี + เรดาร์ ---- */
    H.loadGauges = () => cached('gauges', 270000, async () => {
        const d = await getJson('./api/rain.php?src=stations', 60000);
        const ix = Object.fromEntries(d.fields.map((f, i) => [f, i]));
        const stations = d.rows.map(r => ({
            code: r[ix.code], name: r[ix.name], lat: r[ix.lat], lng: r[ix.lng], r1h: r[ix.r1h], r3h: r[ix.r3h], r24h: r[ix.r24h],
            measured_at: d.times[r[ix.t]], province: d.provinces[r[ix.prov]], district: r[ix.amp], agency: d.agencies[r[ix.ag]]
        }));
        return { stations, summary: { latest: d.latest, stale: !!d.stale }, stale: !!d.stale, fetchedAt: d.fetchedAt };
    });
    H.loadRainNow = () => cached('rainNow', 100000, () => getJson('./api/rain.php?src=now', 60000));
    H.loadWind = () => cached('wind', 25 * 60000, () => getJson('./api/storm.php?endpoint=wind', 60000));
    /** ข่าวที่ใหม่กว่าเวลาที่ระบุ (ชุดเล็ก) — ใช้ถามเป็นระยะว่ามีข่าวใหม่ไหม */
    H.loadNewsSince = iso => getJson('./api/floodlayers.php?src=news&since=' + encodeURIComponent(iso), 60000);
    /* ---- จุดช่วยเหลือและการเดินทาง: ศูนย์พักพิง · ที่จอดรถ (กทม.) · เหตุบนถนน (Longdo Traffic / iTIC) ---- */
    H.loadShelters = () => cached('shelters', 6 * 3600000, () => getJson('./api/help.php?src=shelters', 90000));
    H.loadParking = () => cached('parking', 6 * 3600000, () => getJson('./api/help.php?src=parking', 90000));
    H.loadIncidents = () => cached('incidents', 110000, () => getJson('./api/help.php?src=incidents', 40000));
    /* ---- ภัยพิบัติ: แผ่นดินไหว (กรมอุตุฯ + USGS) · อุณหภูมิ/ลม (Open-Meteo) · เขื่อน (ThaiWater) ---- */
    H.loadQuakes = () => cached('quakes', 170000, () => getJson('./api/hazards.php?src=quakes', 40000));
    H.loadTemps = () => cached('temps', 25 * 60000, () => getJson('./api/hazards.php?src=temps', 60000));
    H.loadDams = () => cached('dams', 55 * 60000, () => getJson('./api/hazards.php?src=dams', 60000));
    /* ---- ระดับน้ำและระดับเตือนของสถานี ปภ. · คุณภาพอากาศ (Air4Thai) · คาดการณ์ฝน 3 ชม. (สทนช. × กรมอุตุฯ) ---- */
    H.loadDdpmLevels = () => cached('ddpmLevels', 280000, () => getJson('./api/ddpm.php?src=levels', 40000));
    H.loadDdpmStation = code => cached('ddpmSt' + code, 280000, () => getJson('./api/ddpm.php?src=station&code=' + encodeURIComponent(code), 30000));
    H.loadAir = () => cached('air', 14 * 60000, () => getJson('./api/air.php?src=stations', 40000));
    H.loadNowcast = () => cached('nowcast', 280000, () => getJson('./api/nowcast.php?src=provinces', 40000));
    H.loadNowcastPoint = (lat, lng) => cached('nowcastPt' + lat.toFixed(2) + ',' + lng.toFixed(2), 280000, () => getJson(`./api/nowcast.php?src=point&lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`, 30000));
    /* ---- เหตุการณ์และพื้นที่ผลกระทบ (AI อ่านข่าว) · ไฟฟ้า ---- */
    H.loadEvents = () => cached('events', 4.5 * 60000, () => getJson('./api/events.php?src=events', 180000));
    H.loadPower = () => cached('power', 110000, () => getJson('./api/power.php?src=generation', 40000));
    H.loadOutages = () => cached('outages', 14 * 60000, () => getJson('./api/power.php?src=outages', 60000));
    // ภูมิภาคลุ่มน้ำโขง (api/region.php): แม่น้ำโขง การค้า โครงสร้างพื้นฐาน สายส่ง ระเบียงเศรษฐกิจ แสงไฟกลางคืน
    H.loadMekong = () => cached('regionMekong', 30 * 60000, () => getJson('./api/region.php?src=mekong', 90000));
    H.loadRegionTrade = () => cached('regionTrade', 5 * 60000, () => getJson('./api/region.php?src=trade', 90000));
    H.loadRegionCheckpoints = () => cached('regionCheckpoints', 10 * 60000, () => getJson('./api/region.php?src=checkpoints', 90000));
    H.loadRegionInfra = () => cached('infraRegion', 24 * 3600000, () => getJson('./api/region.php?src=infra', 120000));
    H.loadRegionLines = () => cached('linesRegion', 24 * 3600000, () => getJson('./api/region.php?src=lines', 120000));
    H.loadCorridorProfiles = () => cached('regionCorridorProfiles', 20 * 60000, () => getJson('./api/region.php?src=corridors', 60000));
    H.loadRegionCorridors = () => cached('corridorsRegion', 24 * 3600000, () => getJson('./assets/data/region-corridors.json', 60000));
    H.loadRegionNight = () => cached('regionNight', 30 * 60000, () => getJson('./api/region.php?src=night', 120000));
    /** เมืองเคลื่อนไหว: ระดับจราจรจริงของแผ่นซูม 12 (null = ใช้ Longdo ไม่ได้) · โครงข่ายถนน OSM (main = แผ่นซูม 12 · minor = แผ่นซูม 14) · หน่วยฉุกเฉินของแผ่นซูม 10 */
    H.loadFlowTile = (x, y, detail) => cached('flow' + x + '_' + y + (detail ? 'd' : ''), 110000, () => getJson(`./api/longdo.php?src=flow&x=${x}&y=${y}${detail ? '&detail=1' : ''}`, 20000));
    H.loadNetTile = (level, x, y) => cached('net' + level + x + '_' + y, 6 * 3600000, () => getJson(`./api/city.php?src=net&level=${level}&x=${x}&y=${y}`, 60000));
    H.loadUnitsTile = (x, y) => cached('units' + x + '_' + y, 6 * 3600000, () => getJson(`./api/city.php?src=units&x=${x}&y=${y}`, 45000));
    H.loadFires = () => cached('regionFires', 30 * 60000, () => getJson('./api/region.php?src=fires', 120000));
    H.loadRegionAq = () => cached('regionAq', 30 * 60000, () => getJson('./api/region.php?src=aq', 60000));
    // Longdo Map ผ่านเซิร์ฟเวอร์ (key อยู่ฝั่งเซิร์ฟเวอร์) — หมดอายุ/ใช้ไม่ได้ = เซิร์ฟเวอร์ใช้ทางสำรองเอง
    H.loadLongdoStatus = () => cached('longdoStatus', 10 * 60000, () => getJson('./api/longdo.php?src=status', 20000));
    H.loadEmergencyRoutes = (lat, lng) => cached('emRoute' + lat.toFixed(4) + ',' + lng.toFixed(4), 110000, () => getJson(`./api/longdo.php?src=emergency&lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, 60000));
    /** ค้นหาเหตุการณ์ (คลัง + ค้นข่าวใหม่ให้ AI จำแนกและบันทึกเอง) — fresh = บังคับค้นข่าวใหม่ */
    H.loadEventSearch = (q, fresh = false) => cached('evSearch' + (fresh ? '!' : '') + q, fresh ? 1000 : 90000, () => getJson('./api/events.php?src=search&q=' + encodeURIComponent(q) + (fresh ? '&fresh=1' : ''), 100000));
    H.loadEventArchive = (days = 7) => cached('evArchive' + days, 60000, () => getJson('./api/events.php?src=archive&days=' + days, 30000));
    H.loadCascade = id => cached('cascade' + id, 280000, () => getJson('./api/cascade.php?id=' + encodeURIComponent(id), 90000));
    H.loadAddress = (lat, lng) => cached('addr' + lat.toFixed(4) + ',' + lng.toFixed(4), 24 * 3600000, () => getJson(`./api/longdo.php?src=reverse&lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`, 20000));
    H.loadFlights = () => cached('flights', 18000, () => getJson('./api/flights.php?src=live', 30000));
    H.loadFlightDetail = (hex, callsign) => cached('flightDetail' + hex + (callsign || ''), 55000, () => getJson(`./api/flights.php?src=detail&hex=${encodeURIComponent(hex)}${callsign ? '&callsign=' + encodeURIComponent(callsign) : ''}`, 40000));
    /** ระดับเตือนของสถานี ปภ. (status ของ api/ddpm.php) */
    H.DDPM = {
        critical: { th: 'ต้องอพยพ', color: '#dc2626', rank: 5 },
        danger:   { th: 'ให้อพยพ', color: '#f97316', rank: 4 },
        high:     { th: 'เตรียมพร้อม', color: '#f59e0b', rank: 3 },
        medium:   { th: 'เฝ้าระวัง', color: '#facc15', rank: 2 },
        low:      { th: 'ติดตาม', color: '#22c55e', rank: 1 },
        none:     { th: 'ไม่มีค่า', color: '#64748b', rank: 0 }
    };
    /** ชั้นคุณภาพอากาศตามดัชนีของกรมควบคุมมลพิษ (cls ของ api/air.php) */
    H.AQI = [
        { th: 'ไม่มีค่า', color: '#64748b' },
        { th: 'ดีมาก', color: '#38bdf8' }, { th: 'ดี', color: '#4ade80' }, { th: 'ปานกลาง', color: '#facc15' },
        { th: 'เริ่มมีผลกระทบต่อสุขภาพ', color: '#fb923c' }, { th: 'มีผลกระทบต่อสุขภาพ', color: '#ef4444' }
    ];
    /** ระดับความแรงของฝนที่กำลังตก (ตรงกับ level ของ api/rain.php?src=now) */
    H.RAIN_NOW = [
        null,
        { th: 'ฝนเบา', color: '#7dd3fc', range: '< 2.5 มม./ชม.' },
        { th: 'ฝนปานกลาง', color: '#3b82f6', range: '2.5–10 มม./ชม.' },
        { th: 'ฝนหนัก', color: '#f59e0b', range: '10–50 มม./ชม.' },
        { th: 'ฝนหนักมาก', color: '#ef4444', range: '> 50 มม./ชม.' }
    ];
    H.loadChaoPhraya = () => cached('cpy', 110000, () => getJson('./api/popnix.php?src=river', 30000));
    H.loadCanalHistory = (id, hours = 24) => cached('canalHist' + id + '_' + hours, 4 * 60000, () => getJson(`./api/popnix.php?src=history&id=${encodeURIComponent(id)}&h=${hours}`, 30000));
    /** เวลาของ POPNIX เป็นเวลาไทยไม่มีเขตเวลาต่อท้าย ("2026-10-01 13:45:00") → มิลลิวินาที */
    H.thaiTime = str => str ? Date.parse(String(str).replace(' ', 'T') + '+07:00') : NaN;
    H.CANAL = {
        crit: { th: 'วิกฤต', color: '#ef4444', rank: 4 },
        warn: { th: 'เฝ้าระวัง', color: '#f59e0b', rank: 3 },
        ok:   { th: 'ต่ำกว่าเกณฑ์', color: '#22c55e', rank: 2 },
        unk:  { th: 'ไม่มีเกณฑ์เทียบ', color: '#38bdf8', rank: 1 },
        none: { th: 'ไม่มีค่า', color: '#64748b', rank: 0 }
    };
    /** ระดับที่ใช้แสดงจริง: จุดวัดที่ไม่ส่งค่าเกิน 3 ชม. (online: false) ถือว่า "ไม่มีค่า" — ค่าล่าสุดของมันเก่าเกินจะบอกสถานการณ์ตอนนี้ */
    H.canalLevel = st => (st.online === false || !H.CANAL[st.level]) ? 'none' : st.level;
    H.hasLL = it => Number.isFinite(it.lat) && Number.isFinite(it.lng);
    /** ไอคอน: 'ic-*' = สัญลักษณ์ SVG ของเว็บ (<symbol id="ic-*"> ใน map.php) · อื่น ๆ = ชื่อคลาส Font Awesome (fa-*) */
    H.icon = name => String(name).startsWith('ic-') ? `<svg class="ic" aria-hidden="true"><use href="#${name}"></use></svg>` : `<i class="fa-solid ${name}" aria-hidden="true"></i>`;
    /** ล้างผลที่จำไว้ของชั้นข้อมูลที่ระบุ (เช่นหลังผู้ใช้ส่งรายงานเอง) */
    H.forget = (...keys) => { for (const key of keys) delete once[key]; };
    /** ล้างผลที่จำไว้ของชั้นข้อมูลที่เปลี่ยนบ่อย — ใช้เมื่อผู้ใช้กด "ดึงข้อมูลล่าสุดเดี๋ยวนี้" */
    H.forgetLive = () => {
        for (const key of Object.keys(once)) {
            if (/^(traffy|bmaSensors|thaiwater|news|crowd|roads|canals|gauges|rainNow|radar|cpy|cyclones|incidents|quakes|klong|ddpm|nowcast|events|power|flights|regionMekong|regionTrade|regionCheckpoints|regionCorridorProfiles|regionNight|regionFires|regionAq|longdoStatus|emRoute|cascade)/.test(key)) delete once[key];
        }
    };

    /** ภาพย่อ: URL ภาพย่อของ Bing News ขอขนาดได้เอง — ขอเท่าที่ใช้ (px บนจอ × 2) แทนภาพ 640 พิกเซล */
    H.thumbUrl = (url, px) => String(url || '').replace(/&w=640&h=360&c=14$/, `&w=${px * 2}&h=${Math.round(px * 1.5)}&c=14`);

    /** ภาพย่อของรูปเรื่องร้องเรียน Traffy (เซิร์ฟเวอร์ย่อและเก็บไว้) — รูปต้นฉบับใหญ่เกินจะแสดงหลายรูปพร้อมกันบนโทรศัพท์ */
    H.reportThumb = (url, w) => './api/thumb.php?w=' + w + '&u=' + encodeURIComponent(url);

    H.loadAll = () => Promise.allSettled([loadOwn(), loadDwr(), loadHighway(), loadMetro(), loadBkkWater()]);
    H.refreshOwn = loadOwn;
    H.refreshWater = async () => { await loadDwr(); await loadBkkWater(); };

    /* ---------------- search ---------------- */
    H.matchCamera = (cam, tokens) => {
        if (!tokens.length) return true;
        const hay = cam._hay || (cam._hay = H.norm([cam.name, cam.code, cam.province, cam.area, H.SOURCES[cam.src].label].join(' ')));
        return tokens.every(t => hay.includes(t));
    };
    H.tokens = q => H.norm(q).split(' ').filter(Boolean);
})();
