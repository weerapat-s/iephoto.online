/**
 * Camera Hub — เครื่องจำลองเมือง (H.CitySim) สำหรับชั้น "เมืองเคลื่อนไหว"
 *
 * โครงข่าย: เส้นถนนของ OpenStreetMap (api/city.php?src=net) ต่อกันด้วยรหัสจุดของ OSM → ทางแยกจริง ทางเดียวจริง
 *   รถทุกคันวิ่งบนเส้นถนนที่อยู่บนแผนที่ฐาน และวิ่งต่อเนื่องเมื่อเลื่อนจอ (ไม่เกิดใหม่ทั้งหมด — เพิ่มเฉพาะรถในบริเวณที่เพิ่งเข้ามาในจอ)
 *   ระดับจราจรจริงของ Longdo (ถ้ามี) จับคู่กับถนนสายหลักตามระยะและทิศ → รถช้า/ถี่บนช่วงที่ติด
 * รถ: เก๋ง แท็กซี่ จักรยานยนต์ กระบะ รถบรรทุก รถเมล์ สองแถว/ตุ๊กตุ๊ก · รถไฟฟ้า/รถไฟบนทางรถไฟ · เรือบนแม่น้ำ
 * หน่วยฉุกเฉินจำลองประจำสถานีจริง: สายตรวจ (ลาดตระเวนรอบสถานี) · รถพยาบาลและรถดับเพลิง (เตรียมพร้อมที่ฐาน)
 *   เหตุจริงในบริเวณ (อุบัติเหตุ ไฟไหม้ ปิดถนน ชุมนุม) → ส่งหน่วยที่ใกล้ที่สุดตามเส้นทางบนโครงข่าย (A*) → ถึงที่เกิดเหตุ → กลับฐาน
 *   ทุกขั้นส่งข้อความวิทยุจำลองผ่าน H.emit('city:radio') · เลือกคันได้ (pick) · สั่งไปจุดบนแผนที่ (sendTo) · เรียกวิทยุ (call)
 * ทั้งหมดเป็นภาพจำลอง ไม่ใช่ตำแหน่งรถจริง (ป้ายกำกับอยู่ที่ features/city.js)
 */
(() => {
    const H = window.Hub;
    const ACCEL = 6;                                       // เร่งเวลา ให้มองเห็นการเคลื่อนที่
    const CLS_KMH = [0, 85, 65, 50, 42, 36, 30, 22, 14];   // ความเร็วปกติตามชั้นถนน 1–8
    const CLS_W = [0, 7, 6, 5, 4, 3, 2, 1, 0.4];           // น้ำหนักการเกิดรถ/การเลือกเลี้ยว
    const CONG = { g: 1, y: 0.45, r: 0.16 };
    const TYPES = {
        car:   { p: 50, len: 4.5, w: 1.8, kmh: 1, colors: ['#f8fafc', '#cbd5e1', '#94a3b8', '#1f2937', '#dc2626', '#2563eb', '#475569'] },
        taxi:  { p: 10, len: 4.6, w: 1.8, kmh: 1, colors: ['#ec4899', '#84cc16', '#f97316', '#facc15'] },
        moto:  { p: 16, len: 2.0, w: 0.8, kmh: 1.05, colors: ['#e2e8f0', '#0f172a', '#ef4444'] },
        pickup:{ p: 9, len: 5.3, w: 1.9, kmh: 0.95, colors: ['#f8fafc', '#9ca3af', '#1f2937'] },
        truck: { p: 6, len: 10, w: 2.5, kmh: 0.75, colors: ['#f59e0b', '#64748b', '#0ea5e9'], minCls: 4 },
        bus:   { p: 5, len: 12, w: 2.6, kmh: 0.7, colors: ['#dc2626', '#2563eb', '#f8fafc', '#f97316'], minCls: 5 },
        songthaew: { p: 4, len: 4.8, w: 1.9, kmh: 0.85, colors: ['#1d4ed8', '#16a34a', '#b91c1c'], minCls: 7 }
    };
    const EMG = {
        police:    { th: 'สายตรวจ', len: 4.8, w: 1.9, body: '#1e3a8a', light: ['#ef4444', '#3b82f6'], kmh: 40, run: 90 },
        ambulance: { th: 'รถพยาบาล', len: 5.6, w: 2.1, body: '#f8fafc', light: ['#ef4444', '#f8fafc'], kmh: 0, run: 80 },
        fire:      { th: 'รถดับเพลิง', len: 9, w: 2.5, body: '#dc2626', light: ['#facc15', '#ef4444'], kmh: 0, run: 70 }
    };
    const STATUS = { patrol: 'ลาดตระเวน', standby: 'เตรียมพร้อมที่ฐาน', enroute: 'มุ่งหน้าที่เกิดเหตุ', onscene: 'อยู่ที่เกิดเหตุ', tasked: 'ไปตามคำสั่ง', returning: 'กลับฐาน' };
    const RAIL_COLOR = { subway: '#3b82f6', light_rail: '#22c55e', monorail: '#eab308', rail: '#f97316' };

    let map = null, cvs = null, ctx = null, running = false, raf = 0, last = 0, zooming = false, origin = null, dpr = 1;
    let still = false, follow = null, selected = null, seq = 0;
    // โครงข่าย
    const nodeIdx = new Map(), wayDone = new Set();
    let nLat = [], nLng = [], nPx = [], nPy = [], adj = [];
    let eFrom = [], eTo = [], eM = [], eCls = [], eName = [], eCong = [], eRev = [];
    const grid = new Map();                                // ช่อง 0.002° → จุด
    let rails = [], rivers = [], cars = [], trains = [], boats = [], units = new Map(), handled = new Set();
    let flowSegs = null;

    const mpp = () => 40075016.686 * Math.cos(map.getCenter().lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom()));
    const meters = (a, b) => { const dy = (nLat[b] - nLat[a]) * 110574, dx = (nLng[b] - nLng[a]) * 111320 * Math.cos(nLat[a] * Math.PI / 180); return Math.hypot(dx, dy); };
    const gkey = (lat, lng) => Math.floor(lat / 0.002) + ',' + Math.floor(lng / 0.002);
    const rnd = a => a[Math.floor(Math.random() * a.length)];
    const shortName = n => String(n || '').replace(/^(สถานีตำรวจ(นครบาล|ภูธร)?|โรงพยาบาล|สถานีดับเพลิง(และกู้ภัย)?|สน\.|สภ\.)\s*/u, '').slice(0, 18) || String(n || 'ฐาน').slice(0, 18);

    /* ---------------- โครงข่าย ---------------- */
    function node(id, lat, lng) {
        let i = nodeIdx.get(id);
        if (i != null) return i;
        i = nLat.length;
        nodeIdx.set(id, i); nLat.push(lat); nLng.push(lng); nPx.push(0); nPy.push(0); adj.push([]);
        const k = gkey(lat, lng);
        (grid.get(k) || grid.set(k, []).get(k)).push(i);
        if (map) { const p = map.latLngToLayerPoint([lat, lng]); nPx[i] = p.x; nPy[i] = p.y; }
        return i;
    }
    function edge(a, b, cls, name) {
        const e = eFrom.length;
        eFrom.push(a); eTo.push(b); eM.push(Math.max(0.5, meters(a, b))); eCls.push(cls); eName.push(name); eCong.push(''); eRev.push(-1);
        adj[a].push(e);
        return e;
    }
    /** เพิ่มเส้นจากแผ่นโครงข่าย (ตัดเส้นซ้ำด้วยรหัสเส้น) */
    function addNetwork(d) {
        let added = 0;
        for (const w of d.ways || []) {
            const [cls, oneway, name, wid, ids] = w;
            if (wayDone.has(wid)) continue;
            wayDone.add(wid);
            const idx = ids.map((id, k) => node(id, w[5 + k * 2], w[6 + k * 2]));
            for (let k = 1; k < idx.length; k++) {
                const a = idx[k - 1], b = idx[k];
                if (a === b) continue;
                let f = -1, r = -1;
                if (oneway >= 0) f = edge(a, b, cls, name);
                if (oneway <= 0) r = edge(b, a, cls, name);
                if (f >= 0 && r >= 0) { eRev[f] = r; eRev[r] = f; }
            }
            added++;
        }
        for (const r of d.rails || []) { const key = 'r' + r.slice(2, 6).join(','); if (!wayDone.has(key)) { wayDone.add(key); rails.push(polyline(r.slice(2), r[0], r[1])); } }
        for (const r of d.rivers || []) { const key = 'w' + r.slice(1, 5).join(','); if (!wayDone.has(key)) { wayDone.add(key); rivers.push(polyline(r.slice(1), 'river', r[0])); } }
        if (added && flowSegs) matchFlow();
        return added;
    }
    function polyline(flat, kind, name) {
        const pts = [];
        for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
        const pl = { kind, name, pts, px: [], cum: [] };
        projectLine(pl);
        return pl;
    }
    function projectLine(pl) {
        if (!map) return;
        pl.px = pl.pts.map(ll => map.latLngToLayerPoint(ll));
        pl.cum = [0];
        let m = 0;
        for (let i = 1; i < pl.pts.length; i++) {
            const a = pl.pts[i - 1], b = pl.pts[i];
            m += Math.hypot((b[0] - a[0]) * 110574, (b[1] - a[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
            pl.cum.push(m);
        }
        pl.len = m;
    }
    function project() {
        for (let i = 0; i < nLat.length; i++) { const p = map.latLngToLayerPoint([nLat[i], nLng[i]]); nPx[i] = p.x; nPy[i] = p.y; }
        rails.forEach(projectLine); rivers.forEach(projectLine);
    }
    function nearestNode(lat, lng, maxM = 400, minCls = 9) {
        const r = Math.ceil(maxM / 220);
        const cy = Math.floor(lat / 0.002), cx = Math.floor(lng / 0.002);
        let best = -1, bestD = maxM;
        for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
            for (const i of grid.get(y + ',' + x) || []) {
                if (!adj[i].length || !adj[i].some(e => eCls[e] <= minCls)) continue;
                const d = Math.hypot((nLat[i] - lat) * 110574, (nLng[i] - lng) * 111320 * Math.cos(lat * Math.PI / 180));
                if (d < bestD) { bestD = d; best = i; }
            }
        }
        return best;
    }

    /* ---------------- ระดับจราจรจริง (Longdo) → ถนนสายหลัก ---------------- */
    function setFlow(lines) {
        flowSegs = new Map();
        for (const row of lines || []) {
            const [rank, f, b] = row;
            if (rank > 4 || (!f && !b)) continue;
            for (let i = 3; i + 3 < row.length; i += 2) {
                const la = row[i], lo = row[i + 1], lb = row[i + 2], lob = row[i + 3];
                const k = gkey((la + lb) / 2, (lo + lob) / 2);
                (flowSegs.get(k) || flowSegs.set(k, []).get(k)).push([(la + lb) / 2, (lo + lob) / 2, lb - la, lob - lo, f, b]);
            }
        }
        matchFlow();
    }
    function matchFlow() {
        for (let e = 0; e < eFrom.length; e++) {
            if (eCls[e] > 5) continue;
            const a = eFrom[e], b = eTo[e], lat = (nLat[a] + nLat[b]) / 2, lng = (nLng[a] + nLng[b]) / 2;
            const dx = nLat[b] - nLat[a], dy = nLng[b] - nLng[a], dl = Math.hypot(dx, dy) || 1;
            let best = '', bestD = 0.00025;
            const cy = Math.floor(lat / 0.002), cx = Math.floor(lng / 0.002);
            for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
                for (const s of flowSegs.get(y + ',' + x) || []) {
                    const d = Math.hypot(s[0] - lat, (s[1] - lng) * Math.cos(lat * Math.PI / 180));
                    if (d >= bestD) continue;
                    const dot = (s[2] * dx + s[3] * dy) / ((Math.hypot(s[2], s[3]) || 1) * dl);
                    const cls = dot > 0.6 ? s[4] : dot < -0.6 ? s[5] : '';
                    if (cls) { bestD = d; best = cls; }
                }
            }
            eCong[e] = best;
        }
    }

    /* ---------------- รถทั่วไป ---------------- */
    const edgeKmh = e => CLS_KMH[eCls[e]] * (CONG[eCong[e]] || 1);
    function pickType(cls) {
        let r = Math.random() * 100;
        for (const [k, t] of Object.entries(TYPES)) {
            if (t.minCls && cls > t.minCls) continue;
            r -= t.p;
            if (r <= 0) return k;
        }
        return 'car';
    }
    function spawnCars(n, bounds) {
        // สุ่มเส้นในจอ ถ่วงตามชั้นถนนและความติดขัด (ช่วงที่ติด = รถถี่)
        const cand = [];
        let total = 0;
        for (let e = 0; e < eFrom.length; e++) {
            const a = eFrom[e];
            if (!bounds.contains([nLat[a], nLng[a]])) continue;
            const w = CLS_W[eCls[e]] * eM[e] * (eCong[e] === 'r' ? 3 : eCong[e] === 'y' ? 1.8 : 1);
            if (w <= 0) continue;
            total += w; cand.push([e, total]);
        }
        if (!cand.length) return;
        for (let i = 0; i < n; i++) {
            const r = Math.random() * total;
            let lo = 0, hi = cand.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (cand[mid][1] < r) lo = mid + 1; else hi = mid; }
            const e = cand[lo][0], type = pickType(eCls[e]), t = TYPES[type];
            cars.push({ id: ++seq, type, e, s: Math.random() * eM[e], k: t.kmh * (0.85 + Math.random() * 0.3), color: rnd(t.colors), len: t.len, w: t.w });
        }
    }
    /** เลือกเส้นถัดไปที่ทางแยก: ไม่กลับรถ (ถ้ามีทางอื่น) · ชอบถนนชั้นใกล้เคียงหรือใหญ่กว่า */
    function nextEdge(e, prefer) {
        const out = adj[eTo[e]];
        if (!out.length) return -1;
        const opts = out.filter(x => x !== eRev[e]);
        const list = opts.length ? opts : out;
        if (prefer) return prefer(list);
        let tot = 0;
        const w = list.map(x => { const v = CLS_W[eCls[x]] * (eCls[x] <= eCls[e] + 1 ? 2 : 0.6); tot += v; return v; });
        let r = Math.random() * tot;
        for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
        return list[list.length - 1];
    }

    /* ---------------- รถไฟฟ้า/รถไฟ และเรือ ---------------- */
    function syncTrains(bounds) {
        const want = new Set();
        for (const pl of rails) if (pl.len > 800 && pl.pts.some(p => bounds.contains(p))) want.add(pl);
        trains = trains.filter(t => want.has(t.pl));
        for (const pl of want) if (!trains.some(t => t.pl === pl)) {
            const n = Math.max(1, Math.round(pl.len / 3500));
            if (trains.length >= 14) break;
            for (let i = 0; i < n; i++) trains.push({ pl, s: Math.random() * pl.len, dir: Math.random() < 0.5 ? 1 : -1, kmh: pl.kind === 'rail' ? 60 : 45, cars: pl.kind === 'rail' ? 8 : 4, color: RAIL_COLOR[pl.kind] || '#f97316' });
        }
        const wantB = new Set();
        for (const pl of rivers) if (pl.len > 600 && pl.pts.some(p => bounds.contains(p))) wantB.add(pl);
        boats = boats.filter(b => wantB.has(b.pl));
        for (const pl of wantB) if (!boats.some(b => b.pl === pl)) {
            const n = Math.max(1, Math.round(pl.len / 1800));
            for (let i = 0; i < n; i++) boats.push({ pl, s: Math.random() * pl.len, dir: Math.random() < 0.5 ? 1 : -1, kmh: 18 + Math.random() * 14, color: Math.random() < 0.6 ? '#f97316' : '#a16207', len: Math.random() < 0.6 ? 22 : 40 });
        }
    }
    function along(pl, s) {
        let i = 1;
        while (i < pl.cum.length - 1 && pl.cum[i] < s) i++;
        const a = pl.px[i - 1], b = pl.px[i], seg = (pl.cum[i] - pl.cum[i - 1]) || 1, t = Math.max(0, Math.min(1, (s - pl.cum[i - 1]) / seg));
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
    }

    /* ---------------- หน่วยฉุกเฉิน ---------------- */
    // จำนวนหน่วยจำลองในบริเวณจอ (ต่อประเภท) — สถานีที่เกินจากนี้ไม่สร้างหน่วย
    const UNIT_CAP = { police: 12, ambulance: 8, fire: 5 };
    const isStation = u => u.kind !== 'police' || /สถานีตำรวจ|^สน\.|^สภ\.|police station/i.test(u.name);   // ป้อม/จุดตรวจไม่ใช่ฐานสายตรวจ
    function setUnits(list) {
        const area = map.getBounds().pad(0.3), keep = map.getBounds().pad(1);
        // หน่วยที่อยู่ไกลจากจอและว่างงาน = เก็บเข้าฐาน (ลบ) ให้จำนวนไม่บานเมื่อเลื่อนไปทั่วเมือง
        for (const [k, u] of units) if (!keep.contains([nLat[u.base], nLng[u.base]]) && (u.status === 'patrol' || u.status === 'standby') && u !== selected) units.delete(k);
        const count = kind => [...units.values()].filter(u => u.kind === kind && area.contains([nLat[u.base], nLng[u.base]])).length;
        const c = map.getCenter();
        const sorted = list.filter(u => isStation(u) && area.contains([u.lat, u.lng])).sort((a, b) => Math.hypot(a.lat - c.lat, a.lng - c.lng) - Math.hypot(b.lat - c.lat, b.lng - c.lng));
        for (const u of sorted) {
            const key = u.kind + ':' + u.lat.toFixed(5) + ',' + u.lng.toFixed(5);
            if (units.has(key)) continue;
            const kind0 = u.kind === 'hospital' ? 'ambulance' : u.kind === 'fire' ? 'fire' : 'police';
            if (count(kind0) >= Math.round(UNIT_CAP[kind0] * (H.PERF.light ? 0.5 : 1))) continue;
            const base = nearestNode(u.lat, u.lng, 500, 7);
            if (base < 0 || !adj[base].length) continue;
            const kind = u.kind === 'hospital' ? 'ambulance' : u.kind === 'fire' ? 'fire' : 'police';
            const n = [...units.values()].filter(v => v.kind === kind && v.home === shortName(u.name)).length;
            const sign = kind === 'police' ? `สายตรวจ ${shortName(u.name)}${n ? ' ' + (n + 1) : ''}` : kind === 'ambulance' ? `กู้ชีพ ${shortName(u.name)}` : `ดับเพลิง ${shortName(u.name)}`;
            const e = adj[base][0];
            units.set(key, { id: ++seq, key, kind, sign, home: shortName(u.name), station: u.name, base, e, s: 0, status: kind === 'police' ? 'patrol' : 'standby', path: null, pi: 0, job: null, wait: 0,
                len: EMG[kind].len, w: EMG[kind].w, em: true, lastRadio: performance.now() + Math.random() * 60000 });
        }
    }
    /** เส้นทางบนโครงข่าย (A*) ตามทิศเดินรถจริง · ต้นทุน = เวลาเดินทางตามชั้นถนนและความติดขัด */
    function route(from, to) {
        if (from < 0 || to < 0) return null;
        if (from === to) return [];
        const h = i => Math.hypot((nLat[i] - nLat[to]) * 110574, (nLng[i] - nLng[to]) * 108000) / 25;   // เวลา (วินาที) ที่ 90 กม./ชม.
        const g = new Map([[from, 0]]), prev = new Map(), done = new Set();
        // binary heap ของ [ค่าประมาณ, จุด]
        const heap = [[h(from), from]];
        const push = item => { heap.push(item); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
        const pop = () => {
            const top = heap[0], end = heap.pop();
            if (heap.length) { heap[0] = end; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
            return top;
        };
        let steps = 0;
        while (heap.length && steps++ < 80000) {
            const [, cur] = pop();
            if (cur === to) break;
            if (done.has(cur)) continue;
            done.add(cur);
            for (const e of adj[cur]) {
                const nb = eTo[e], cost = g.get(cur) + eM[e] / (Math.max(8, edgeKmh(e)) / 3.6);
                if (cost < (g.get(nb) ?? Infinity)) { g.set(nb, cost); prev.set(nb, e); push([cost + h(nb), nb]); }
            }
        }
        if (!prev.has(to)) return null;
        const path = [];
        for (let n = to; n !== from;) { const e = prev.get(n); path.unshift(e); n = eFrom[e]; }
        return path;
    }
    function radio(from, text, kind = 'info') { H.emit('city:radio', { at: Date.now(), from, text, kind }); }
    const kmOf = path => path.reduce((m, e) => m + eM[e], 0) / 1000;
    const minOf = (path, kind) => Math.max(1, Math.round(path.reduce((t, e) => t + eM[e] / (Math.max(15, Math.min(EMG[kind].run, CLS_KMH[eCls[e]] * 1.3)) / 3.6), 0) / 60));
    const roadAt = u => eName[u.e] || 'ถนนไม่ทราบชื่อ';
    function startRun(u, target, status) {
        const p = route(eTo[u.e], target);
        if (!p) return false;
        u.path = p; u.pi = 0; u.status = status;
        return true;
    }
    /** เหตุจริงในบริเวณ → ส่งหน่วยที่ใกล้ที่สุดที่ว่าง (ตำรวจทุกเหตุ · รถพยาบาลอุบัติเหตุ/ไฟไหม้ · รถดับเพลิงไฟไหม้) */
    function incidents(list) {
        for (const inc of list) {
            if (handled.has(inc.id)) continue;
            // จุดหมายบนถนนสายหลักก่อน (เชื่อมกับโครงข่ายแน่นอน) ไม่มีจึงใช้ถนนซอย
            const target = nearestNode(inc.lat, inc.lng, 400, 5) >= 0 ? nearestNode(inc.lat, inc.lng, 400, 5) : nearestNode(inc.lat, inc.lng, 300, 8);
            if (target < 0) continue;
            handled.add(inc.id);
            const need = ['police'].concat(inc.kind === 'accident' || inc.kind === 'fire' ? ['ambulance'] : [], inc.kind === 'fire' ? ['fire'] : []);
            const sent = [];
            for (const kind of need) {
                const free = [...units.values()].filter(u => u.kind === kind && (u.status === 'patrol' || u.status === 'standby'))
                    .map(u => ({ u, d: Math.hypot((nLat[eTo[u.e]] - inc.lat) * 110574, (nLng[eTo[u.e]] - inc.lng) * 108000) })).sort((a, b) => a.d - b.d).slice(0, 5);
                for (const { u } of free) {
                    if (!startRun(u, target, 'enroute')) continue;
                    u.job = inc;
                    sent.push(u);
                    radio('ศูนย์วิทยุ', `เรียก ${u.sign} — มี${inc.th} ที่ ${inc.place} ระยะทาง ${kmOf(u.path).toFixed(1)} กม. ขอให้เข้าตรวจสอบ`, 'dispatch');
                    setTimeout(() => radio(u.sign, `ว.4 รับทราบ กำลังไปจาก${roadAt(u)} ถึงราว ${minOf(u.path, u.kind)} นาที (เวลาจริงโดยประมาณ)`, 'reply'), 1600);
                    break;
                }
            }
            if (!sent.length) radio('ศูนย์วิทยุ', `รับแจ้ง${inc.th} ที่ ${inc.place} — ยังไม่มีหน่วยว่างในบริเวณที่แสดงบนจอ`, 'warn');
        }
    }
    /** สั่งหน่วยไปที่จุดบนแผนที่ (ผู้ใช้เลือก) */
    function sendTo(id, lat, lng) {
        const u = [...units.values()].find(x => x.id === id);
        if (!u) return false;
        const target = nearestNode(lat, lng, 600);
        if (target < 0 || !startRun(u, target, 'tasked')) { radio('ศูนย์วิทยุ', `${u.sign}: ไม่พบเส้นทางไปยังจุดที่สั่งบนโครงข่ายที่โหลดอยู่`, 'warn'); return false; }
        u.job = { th: 'จุดที่สั่ง', place: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
        radio('ศูนย์วิทยุ', `เรียก ${u.sign} — ขอให้ไปที่จุดที่กำหนดบนแผนที่ ระยะ ${kmOf(u.path).toFixed(1)} กม.`, 'dispatch');
        setTimeout(() => radio(u.sign, `ว.4 รับทราบ ถึงราว ${minOf(u.path, u.kind)} นาที`, 'reply'), 1400);
        return true;
    }
    function call(id) {
        const u = [...units.values()].find(x => x.id === id);
        if (!u) return;
        radio('ศูนย์วิทยุ', `เรียก ${u.sign} แจ้งตำแหน่งและสถานะ`, 'dispatch');
        setTimeout(() => radio(u.sign, `ว.4 ขณะนี้${STATUS[u.status]} อยู่ที่${roadAt(u)}${u.job && u.status !== 'patrol' && u.status !== 'standby' ? ' — งาน: ' + u.job.th + ' ' + u.job.place : ''}${u.status === 'patrol' ? ' เหตุการณ์ปกติ' : ''}`, 'reply'), 1500);
    }
    function recall(id) {
        const u = [...units.values()].find(x => x.id === id);
        if (!u) return;
        if (startRun(u, u.base, 'returning')) radio('ศูนย์วิทยุ', `${u.sign} กลับฐาน ${u.home}`, 'dispatch');
    }

    /* ---------------- การเคลื่อนที่ ---------------- */
    function stepUnit(u, dt) {
        if (u.wait > 0) { u.wait -= dt; if (u.wait <= 0 && u.status === 'onscene') { radio(u.sign, 'เคลียร์ที่เกิดเหตุแล้ว กลับฐาน', 'reply'); if (!startRun(u, u.base, 'returning')) u.status = u.kind === 'police' ? 'patrol' : 'standby'; } return; }
        if (u.status === 'standby') return;
        const moving = u.status !== 'patrol';
        const kmh = moving ? Math.max(25, Math.min(EMG[u.kind].run, CLS_KMH[eCls[u.e]] * 1.3)) : Math.min(EMG.police.kmh, edgeKmh(u.e) * 0.9);
        u.s += kmh / 3.6 * ACCEL * dt;
        while (u.s >= eM[u.e]) {
            u.s -= eM[u.e];
            if (u.path) {
                if (u.pi >= u.path.length) { arrive(u); return; }
                u.e = u.path[u.pi++];
                continue;
            }
            // ลาดตระเวน: เดินสุ่มบนถนนรอง–หลัก ไม่ออกห่างฐานเกิน ~2.5 กม.
            const far = Math.hypot((nLat[eTo[u.e]] - nLat[u.base]) * 110574, (nLng[eTo[u.e]] - nLng[u.base]) * 108000) > 2500;
            const nx = nextEdge(u.e, far ? list => list.reduce((b, x) => (dBase(u, eTo[x]) < dBase(u, eTo[b]) ? x : b), list[0]) : null);
            if (nx < 0) { u.e = eRev[u.e] >= 0 ? eRev[u.e] : u.e; u.s = 0; break; }
            u.e = nx;
        }
        if (u.path && u.pi >= u.path.length && u.s >= eM[u.e] - 1) arrive(u);
    }
    const dBase = (u, n) => Math.hypot((nLat[n] - nLat[u.base]) * 110574, (nLng[n] - nLng[u.base]) * 108000);
    function arrive(u) {
        const st = u.status;
        u.path = null; u.pi = 0;
        if (st === 'enroute' || st === 'tasked') {
            u.status = 'onscene'; u.wait = st === 'enroute' ? 45 : 20;
            radio(u.sign, `ถึง${st === 'enroute' ? 'ที่เกิดเหตุ' : 'จุดที่สั่ง'}แล้ว${u.job ? ' — ' + u.job.place : ''} กำลังดำเนินการ`, 'reply');
        } else if (st === 'returning') {
            u.status = u.kind === 'police' ? 'patrol' : 'standby'; u.job = null;
            radio(u.sign, `ถึงฐาน ${u.home} ${u.kind === 'police' ? 'ออกลาดตระเวนต่อ' : 'เตรียมพร้อม'}`, 'reply');
        }
    }
    function stepCar(c, dt) {
        c.s += edgeKmh(c.e) * c.k / 3.6 * ACCEL * dt;
        while (c.s >= eM[c.e]) {
            c.s -= eM[c.e];
            const nx = nextEdge(c.e);
            if (nx < 0) return false;
            c.e = nx;
        }
        return true;
    }

    /* ---------------- วาด ---------------- */
    function posOf(v) {
        const a = eFrom[v.e], b = eTo[v.e], t = Math.min(1, v.s / eM[v.e]);
        const x = nPx[a] + (nPx[b] - nPx[a]) * t, y = nPy[a] + (nPy[b] - nPy[a]) * t;
        const ang = Math.atan2(nPy[b] - nPy[a], nPx[b] - nPx[a]);
        return { x, y, ang };
    }
    function shape(x, y, ang, L, W, fill) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.fillStyle = fill;
        ctx.fillRect(-L / 2, -W / 2, L, W);
        ctx.restore();
    }
    function draw(dt) {
        const w = cvs.width / dpr, h = cvs.height / dpr, z = map.getZoom(), m = mpp();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const detail = z >= 15, scale = 1 / m;
        const big = z >= 17 ? 1.7 : z >= 15 ? 2.3 : 1;                 // ขยายขนาดรถให้มองเห็นได้ (ตามสัดส่วนจริงรถจะเล็กเกินไป)
        const lane = Math.max(1.4, Math.min(7, 1.9 * scale * big));    // ชิดซ้ายของทิศที่วิ่ง (ไทยขับชิดซ้าย)
        const visible = (x, y) => x > -30 && y > -30 && x < w + 30 && y < h + 30;
        // เรือ · รถไฟ
        for (const b of boats) {
            b.s += b.kmh / 3.6 * ACCEL * dt * b.dir;
            if (b.s > b.pl.len) { b.s = b.pl.len; b.dir = -1; } else if (b.s < 0) { b.s = 0; b.dir = 1; }
            const q = along(b.pl, b.s), x = q.x - origin.x, y = q.y - origin.y;
            if (!visible(x, y)) continue;
            const L = Math.max(5, b.len * scale), ang = q.ang + (b.dir < 0 ? Math.PI : 0);
            ctx.globalAlpha = 0.35; shape(x - Math.cos(ang) * L * 0.9, y - Math.sin(ang) * L * 0.9, ang, L * 1.2, Math.max(1.5, 2 * scale), '#e0f2fe');
            ctx.globalAlpha = 1; shape(x, y, ang, L, Math.max(2.5, 5 * scale), b.color);
        }
        for (const t of trains) {
            t.s += t.kmh / 3.6 * ACCEL * dt * t.dir;
            if (t.s > t.pl.len) { t.s = t.pl.len; t.dir = -1; } else if (t.s < 0) { t.s = 0; t.dir = 1; }
            for (let k = 0; k < t.cars; k++) {
                const q = along(t.pl, Math.max(0, Math.min(t.pl.len, t.s - k * 21 * t.dir))), x = q.x - origin.x, y = q.y - origin.y;
                if (!visible(x, y)) continue;
                shape(x, y, q.ang, Math.max(3, 19 * scale), Math.max(2, 3.2 * scale), k === 0 ? '#f8fafc' : t.color);
            }
        }
        // รถทั่วไป
        const tails = {};
        for (const c of cars) {
            const p = posOf(c), x = p.x - origin.x - Math.sin(p.ang) * -lane, y = p.y - origin.y + Math.cos(p.ang) * -lane;
            if (!visible(x, y)) continue;
            if (detail) {
                const L = Math.max(5, c.len * scale * big), W = Math.max(2.4, c.w * scale * big);
                shape(x, y, p.ang, L, W, c.color);
                if (c.type === 'taxi' && z >= 17) shape(x, y, p.ang, L * 0.25, W * 0.6, '#facc15');
                if (c.type === 'bus' || c.type === 'truck') shape(x + Math.cos(p.ang) * L * 0.38, y + Math.sin(p.ang) * L * 0.38, p.ang, L * 0.2, W, '#e2e8f0');
            } else {
                const k = c.type === 'bus' || c.type === 'truck' ? 1.6 : 1;
                (tails[c.color] = tails[c.color] || new Path2D()).rect(x - k, y - k, 2 * k, 2 * k);
            }
        }
        for (const [col, path] of Object.entries(tails)) { ctx.fillStyle = col; ctx.fill(path); }
        // หน่วยฉุกเฉิน
        const now = performance.now(), flash = Math.floor(now / 170) % 2 === 0;
        ctx.font = '600 11px "IBM Plex Sans Thai", sans-serif'; ctx.textAlign = 'center';
        for (const u of units.values()) {
            const p = posOf(u), x = p.x - origin.x - Math.sin(p.ang) * -lane, y = p.y - origin.y + Math.cos(p.ang) * -lane;
            if (!visible(x, y)) continue;
            const em = EMG[u.kind], live = u.status === 'enroute' || u.status === 'tasked', sc = Math.max(1, scale * Math.max(1.4, big));
            const L = Math.max(9, em.len * sc), W = Math.max(5, em.w * sc);
            if (live || u.status === 'onscene') { ctx.globalAlpha = 0.32; ctx.fillStyle = flash ? em.light[0] : em.light[1]; ctx.beginPath(); ctx.arc(x, y, L * 1.3, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1; }
            if (u === selected) { ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, L * 1.1 + 4, 0, 6.283); ctx.stroke(); }
            ctx.save(); ctx.translate(x, y); ctx.rotate(p.ang);
            ctx.fillStyle = em.body; ctx.strokeStyle = '#0b1220'; ctx.lineWidth = 1;
            ctx.fillRect(-L / 2, -W / 2, L, W); ctx.strokeRect(-L / 2, -W / 2, L, W);
            if (u.kind === 'ambulance') { ctx.fillStyle = '#ef4444'; ctx.fillRect(-L * 0.18, -W * 0.12, L * 0.36, W * 0.24); ctx.fillRect(-W * 0.12, -W * 0.36, W * 0.24, W * 0.72); }
            if (u.kind === 'police') { ctx.fillStyle = '#f8fafc'; ctx.fillRect(-L * 0.12, -W / 2, L * 0.24, W); }
            const on = live || u.status === 'onscene';
            ctx.fillStyle = on ? (flash ? em.light[0] : em.light[1]) : '#475569'; ctx.fillRect(-L * 0.08, -W / 2, L * 0.16, W / 2);
            ctx.fillStyle = on ? (flash ? em.light[1] : em.light[0]) : '#475569'; ctx.fillRect(-L * 0.08, 0, L * 0.16, W / 2);
            ctx.restore();
            if (z >= 16 || u === selected) {
                ctx.fillStyle = 'rgba(2,6,13,0.75)'; const tw = ctx.measureText(u.sign).width + 8;
                ctx.fillRect(x - tw / 2, y - L - 16, tw, 14); ctx.fillStyle = live ? '#fde68a' : '#e2e8f0'; ctx.fillText(u.sign, x, y - L - 5);
            }
        }
    }

    /* ---------------- รอบเฟรม ---------------- */
    let lastMaint = 0, nextPatrolMsg = 0;
    function maintain() {
        const z = map.getZoom(), b = map.getBounds(), far = b.pad(0.6);
        const target = Math.round((z >= 15 ? 520 : z >= 13 ? 420 : 220) * (H.PERF.light ? 0.4 : 1));
        // รถที่ออกนอกบริเวณจอมาก = ลบ (เส้นที่ไม่มีทางไปต่อก็ลบ) แล้วเติมในจอให้ครบ
        cars = cars.filter(c => far.contains([nLat[eFrom[c.e]], nLng[eFrom[c.e]]]));
        const inView = cars.filter(c => b.contains([nLat[eFrom[c.e]], nLng[eFrom[c.e]]])).length;
        if (inView < target) spawnCars(Math.min(target - inView, 160), b);
        if (cars.length > target * 2.2) cars.splice(0, cars.length - Math.round(target * 2.2));
        syncTrains(b.pad(0.2));
        // สายตรวจรายงานตัวเป็นระยะ (เฉพาะคันในจอ · ทั้งระบบไม่ถี่กว่า 1 ข้อความ/25 วินาที)
        const t = performance.now();
        if (t < nextPatrolMsg) return;
        for (const u of units.values()) {
            if (u.status !== 'patrol' || t < u.lastRadio || !b.contains([nLat[eFrom[u.e]], nLng[eFrom[u.e]]])) continue;
            u.lastRadio = t + 90000 + Math.random() * 90000;
            nextPatrolMsg = t + 25000;
            radio(u.sign, `ว.4 ตรวจพื้นที่${roadAt(u)} เหตุการณ์ปกติ`, 'patrol');
            break;
        }
    }
    function frame(t) {
        raf = 0;
        if (!running) return;
        if (zooming || document.hidden || map.getZoom() < 11) { ctx.clearRect(0, 0, cvs.width, cvs.height); raf = requestAnimationFrame(frame); last = 0; return; }
        const dt = Math.min(0.1, last ? (t - last) / 1000 : 0.016);
        if (H.PERF.light && last && t - last < 33) { raf = requestAnimationFrame(frame); return; }
        last = t;
        if (t - lastMaint > 1000) { lastMaint = t; maintain(); }
        cars = cars.filter(c => stepCar(c, dt));
        for (const u of units.values()) stepUnit(u, dt);
        draw(still ? 0 : dt);
        if (follow) {
            const u = [...units.values()].find(x => x.id === follow.id);
            if (!u) follow = null;
            else if (t - follow.at > 700) {
                follow.at = t;
                const p = posOf(u), ll = map.layerPointToLatLng([p.x, p.y]);
                if (!map.getBounds().pad(-0.3).contains(ll)) map.panTo(ll, { animate: true, duration: 0.6 });
            }
        }
        if (!still) raf = requestAnimationFrame(frame);
    }
    function place() {
        const size = map.getSize();
        dpr = Math.min(2, window.devicePixelRatio || 1);
        origin = map.containerPointToLayerPoint([0, 0]).round();
        L.DomUtil.setPosition(cvs, origin);
        if (cvs.width !== size.x * dpr || cvs.height !== size.y * dpr) { cvs.width = size.x * dpr; cvs.height = size.y * dpr; cvs.style.width = size.x + 'px'; cvs.style.height = size.y + 'px'; }
    }
    const onZoomStart = () => { zooming = true; cvs.style.visibility = 'hidden'; };
    const onZoomEnd = () => { zooming = false; project(); place(); cvs.style.visibility = ''; lastMaint = 0; if (still) frame(performance.now()); };
    const onMove = () => { place(); if (still) frame(performance.now()); };

    H.CitySim = {
        STATUS, EMG,
        start() {
            if (running) return;
            map = H.Map.map;
            if (!map.getPane('anim')) { map.createPane('anim').style.zIndex = 415; map.getPane('anim').style.pointerEvents = 'none'; }
            cvs = cvs || L.DomUtil.create('canvas', 'city-anim', map.getPane('anim'));
            if (!cvs.parentNode) map.getPane('anim').appendChild(cvs);
            ctx = cvs.getContext('2d');
            still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            running = true;
            project(); place();
            map.on('zoomstart', onZoomStart); map.on('zoomend viewreset', onZoomEnd); map.on('moveend resize', onMove);
            raf = requestAnimationFrame(frame);
        },
        stop() {
            running = false; follow = null; selected = null;
            if (raf) cancelAnimationFrame(raf);
            raf = 0;
            if (map) { map.off('zoomstart', onZoomStart); map.off('zoomend viewreset', onZoomEnd); map.off('moveend resize', onMove); }
            if (cvs) cvs.remove();
            cars = []; trains = []; boats = [];
            units.forEach(u => { u.path = null; u.status = u.kind === 'police' ? 'patrol' : 'standby'; u.job = null; u.wait = 0; });
        },
        addNetwork, setFlow, setUnits, incidents, sendTo, call, recall,
        /** หน่วยฉุกเฉินที่อยู่ใต้จุดบนจอ (ระยะ 16 px) */
        pick(cp) {
            if (!running || !origin) return null;
            let best = null, bestD = 18;
            for (const u of units.values()) {
                const p = posOf(u), d = Math.hypot(p.x - origin.x - cp.x, p.y - origin.y - cp.y);
                if (d < bestD) { bestD = d; best = u; }
            }
            return best;
        },
        select(u) { selected = u || null; if (!u) follow = null; },
        /** ติดตามคัน: แผนที่เลื่อนตามเมื่อคันนั้นเข้าใกล้ขอบจอ · null = เลิกติดตาม */
        follow(id) { follow = id ? { id, at: 0 } : null; },
        following: () => (follow ? follow.id : null),
        unitInfo(u) {
            if (!u) return null;
            const p = posOf(u), ll = map.layerPointToLatLng([p.x, p.y]);
            return { id: u.id, kind: u.kind, th: EMG[u.kind].th, sign: u.sign, station: u.station, status: u.status, statusTh: STATUS[u.status], road: roadAt(u), job: u.job, lat: ll.lat, lng: ll.lng,
                eta: u.path ? minOf(u.path.slice(u.pi), u.kind) : null };
        },
        stats: () => ({ nodes: nLat.length, edges: eFrom.length, cars: cars.length, units: units.size, busy: [...units.values()].filter(u => !['patrol', 'standby'].includes(u.status)).length, trains: trains.length, boats: boats.length, congested: eCong.filter(Boolean).length })
    };
})();
