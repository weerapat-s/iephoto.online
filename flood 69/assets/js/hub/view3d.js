/**
 * Camera Hub — มุมมอง 3 มิติ: แท่งระดับน้ำคลอง ความลึกน้ำบนถนน และรายงานของประชาชน ค่อย ๆ โผล่ขึ้นจากพื้น
 *
 * H.View3D.open({ focus, data })
 *   focus = { label, center:[lat,lng], bbox:[s,w,n,e], rings } (ไม่บังคับ) — พื้นที่ที่จะบินไปและขีดเส้นขอบ
 *   data  = { canals, sensors, crowd } ชุดเดียวกับชั้นข้อมูลของแผนที่หลัก
 *
 * ใช้ MapLibre GL (โหลดเมื่อเปิดครั้งแรก) บนแผนที่ฐานภาพเดียวกับแผนที่หลัก
 * ความสูงแท่ง "ขยายเกินจริง" เพื่อให้เห็นความต่าง:
 *   คลอง  = ระดับน้ำเทียบตลิ่ง (แผ่นบางสีขาว = ระดับตลิ่ง · แท่งสี = ระดับน้ำ ทะลุแผ่น = ล้นตลิ่ง) · ถนน = ความลึก ซม. · ประชาชน = ความลึกที่แจ้ง
 * แท่งบอกค่าที่จุดวัด/จุดที่แจ้งเท่านั้น ไม่ใช่ขอบเขตน้ำท่วม
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const V = H.View3D = {};
    const LIB = 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl';
    // ขนาดที่มุมมองระดับเขต (คูณ u) — มุมมองทั้งเมืองใช้ u ใหญ่ขึ้นเพื่อให้แท่งยังมองเห็น
    const BANK_M = 700;          // ความสูงแท่งเมื่อระดับน้ำ = ตลิ่ง (เมตรบนแผนที่)
    const ROAD_M_PER_CM = 25;    // ถนน: 20 ซม. → 500 ม.
    const CROWD_M_PER_CM = 12;
    const LAYERS = ['v3-canal', 'v3-road', 'v3-crowd'];   // ชั้นที่แท่งโผล่ขึ้นจากพื้น (แผ่นระดับตลิ่งอยู่กับที่)
    let libLoading = null, root = null, map = null, raf = 0, spin = false, popup = null, lastArgs = null;

    function loadLib() {
        if (window.maplibregl) return Promise.resolve();
        libLoading = libLoading || new Promise((resolve, reject) => {
            const css = document.createElement('link');
            css.rel = 'stylesheet'; css.href = LIB + '.css';
            document.head.appendChild(css);
            const js = document.createElement('script');
            js.src = LIB + '.js';
            js.onload = resolve;
            js.onerror = () => { libLoading = null; reject(new Error('โหลดตัววาด 3 มิติไม่ได้')); };
            document.head.appendChild(js);
        });
        return libLoading;
    }

    /** รูปหลายเหลี่ยมรอบจุด (สี่เหลี่ยมหรือวงกลมประมาณ) ขนาดครึ่งด้าน r เมตร — GeoJSON [lng, lat] */
    function footprint(lat, lng, r, sides = 4) {
        const dLat = r / 111320, dLng = dLat / Math.cos(lat * Math.PI / 180);
        const ring = [];
        for (let i = 0; i <= sides; i++) {
            const a = Math.PI / 4 + (i / sides) * Math.PI * 2;
            ring.push([lng + Math.cos(a) * dLng * (sides === 4 ? Math.SQRT2 : 1), lat + Math.sin(a) * dLat * (sides === 4 ? Math.SQRT2 : 1)]);
        }
        return [ring];
    }
    const feature = (coords, props) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: coords }, properties: props });
    const collection = features => ({ type: 'FeatureCollection', features });

    function buildData({ canals = [], sensors = [], crowd = [] }, u = 1) {
        const bank = [], canal = [], road = [], people = [];
        for (const st of canals) {
            if (!H.hasLL(st)) continue;
            const level = H.canalLevel(st);
            if (level === 'none') continue;
            const pct = st.wl != null && st.bed != null && st.bank != null && st.bank > st.bed ? (st.wl - st.bed) / (st.bank - st.bed) : null;
            const name = st.name, color = H.CANAL[level].color;
            if (pct == null) { canal.push(feature(footprint(st.lat, st.lng, 70 * u), { h: 120 * u, color, name, text: `${st.wl != null ? st.wl.toFixed(2) + ' ม.รทก.' : 'ไม่มีค่า'} · ไม่มีระดับตลิ่งให้เทียบ` })); continue; }
            const p = Math.max(0.04, Math.min(pct, 1.6));
            const gap = Math.round((st.bank - st.wl) * 100);
            // ระดับตลิ่ง = แผ่นบางลอยอยู่ที่ความสูงตลิ่ง (ถ้าทำเป็นแท่งโปร่งครอบ จะบังแท่งระดับน้ำข้างใน)
            bank.push(feature(footprint(st.lat, st.lng, 105 * u), { h: BANK_M * u, b: (BANK_M - 22) * u }));
            canal.push(feature(footprint(st.lat, st.lng, 70 * u), { h: p * BANK_M * u, color, name,
                text: `${H.CANAL[level].th} · ${st.wl.toFixed(2)} ม.รทก. · ${gap >= 0 ? 'อีก ' + gap + ' ซม. ถึงตลิ่ง' : 'ล้นตลิ่ง ' + Math.abs(gap) + ' ซม.'}` }));
        }
        for (const it of sensors) {
            if (!H.hasLL(it) || !(it.cm > 0)) continue;
            road.push(feature(footprint(it.lat, it.lng, 110 * u, 20), { h: Math.max(60, it.cm * ROAD_M_PER_CM) * u, color: it.cm > 20 ? '#ef4444' : it.cm > 10 ? '#f97316' : '#38bdf8',
                name: String(it.name || '').replace(/\s*\*$/, ''), text: `น้ำบนถนน ${it.cm} ซม. (เซนเซอร์)` }));
        }
        for (const it of crowd.filter(c => !c.cleared && c.cm > 0).slice(0, 500)) {
            people.push(feature(footprint(it.lat, it.lng, 40 * u), { h: it.cm * CROWD_M_PER_CM * u, color: H.Map.depthClass(it).color,
                name: it.place || 'รายงานจากประชาชน', text: `ประชาชนแจ้ง ~${it.cm} ซม. (ยังไม่ตรวจสอบ)` }));
        }
        return { bank: collection(bank), canal: collection(canal), road: collection(road), crowd: collection(people),
            counts: { canal: canal.length, road: road.length, crowd: people.length } };
    }

    function buildDom() {
        root = document.createElement('section');
        root.className = 'view3d';
        root.hidden = true;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.setAttribute('aria-labelledby', 'v3Title');
        root.innerHTML = `<div class="v3-map" id="v3Map"></div>
            <header class="v3-head">
                <div><h2 id="v3Title">ภาพ 3 มิติ</h2><p id="v3Sub"></p></div>
                <div class="v3-tools">
                    <button type="button" class="btn btn-sm" id="v3Replay"><i class="fa-solid fa-rotate-left"></i> เล่นซ้ำ</button>
                    <button type="button" class="btn btn-sm" id="v3Spin" aria-pressed="false"><i class="fa-solid fa-arrows-rotate"></i> หมุนรอบ</button>
                    <button type="button" class="icon-btn" id="v3Close" aria-label="ปิดภาพ 3 มิติ"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </header>
            <aside class="v3-legend">
                <ul>
                    <li><i style="--c:#ef4444"></i>คลองวิกฤต</li><li><i style="--c:#f59e0b"></i>คลองเฝ้าระวัง</li><li><i style="--c:#22c55e"></i>คลองต่ำกว่าเกณฑ์</li>
                    <li><i class="ghost"></i>แผ่นขาว = ระดับตลิ่ง</li><li><i class="round" style="--c:#38bdf8"></i>น้ำบนถนน (ซม.)</li><li><i class="small" style="--c:#f97316"></i>ประชาชนแจ้ง</li>
                </ul>
                <p>ความสูงแท่งขยายเกินจริงเพื่อให้เห็นความต่าง · แท่งบอกค่าที่จุดวัดเท่านั้น ไม่ใช่ขอบเขตน้ำท่วม · แตะแท่งเพื่อดูค่า</p>
            </aside>
            <p class="v3-msg" id="v3Msg" hidden></p>`;
        document.body.appendChild(root);
        root.querySelector('#v3Close').addEventListener('click', V.close);
        root.querySelector('#v3Replay').addEventListener('click', () => rise());
        root.querySelector('#v3Spin').addEventListener('click', () => setSpin(!spin));
        root.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); V.close(); } });
    }

    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function setHeights(k) {
        for (const id of LAYERS) if (map.getLayer(id)) map.setPaintProperty(id, 'fill-extrusion-height', ['*', ['get', 'h'], k]);
    }
    /** แท่งโผล่ขึ้นจากพื้นจนถึงค่าจริง */
    function rise() {
        cancelAnimationFrame(raf);
        if (reduced()) { setHeights(1); return; }
        const t0 = performance.now(), dur = 2200;
        const step = now => {
            const t = Math.min(1, (now - t0) / dur);
            setHeights(1 - Math.pow(1 - t, 3));
            if (t < 1) raf = requestAnimationFrame(step);
            else if (spin) spinStep();
        };
        setHeights(0);
        raf = requestAnimationFrame(step);
    }
    function spinStep() {
        if (!spin || !map) return;
        map.setBearing(map.getBearing() + 0.12);
        raf = requestAnimationFrame(spinStep);
    }
    function setSpin(on) {
        spin = on && !reduced();
        root.querySelector('#v3Spin').setAttribute('aria-pressed', String(spin));
        cancelAnimationFrame(raf);
        if (spin) spinStep();
    }

    function addLayers(data, focus) {
        const src = (id, geo) => { if (map.getSource(id)) map.getSource(id).setData(geo); else map.addSource(id, { type: 'geojson', data: geo }); };
        src('v3-bank', data.bank); src('v3-canal', data.canal); src('v3-road', data.road); src('v3-crowd', data.crowd);
        const outline = focus && focus.rings ? collection(focus.rings.map(r => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [r.map(([lat, lng]) => [lng, lat])] }, properties: {} }))) : collection([]);
        src('v3-area', outline);
        if (map.getLayer('v3-canal')) return;
        map.addLayer({ id: 'v3-area-fill', type: 'fill', source: 'v3-area', paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.07 } });
        map.addLayer({ id: 'v3-area-line', type: 'line', source: 'v3-area', paint: { 'line-color': '#7dd3fc', 'line-width': 2.2, 'line-opacity': 0.9 } });
        const extr = (id, opacity, color) => map.addLayer({ id, type: 'fill-extrusion', source: id, paint: {
            'fill-extrusion-color': color, 'fill-extrusion-height': 0, 'fill-extrusion-base': 0, 'fill-extrusion-opacity': opacity, 'fill-extrusion-vertical-gradient': true } });
        extr('v3-crowd', 0.75, ['get', 'color']);
        extr('v3-road', 0.82, ['get', 'color']);
        extr('v3-canal', 0.95, ['get', 'color']);
        extr('v3-bank', 0.5, '#e2e8f0');
        map.setPaintProperty('v3-bank', 'fill-extrusion-height', ['get', 'h']);
        map.setPaintProperty('v3-bank', 'fill-extrusion-base', ['get', 'b']);
        for (const id of ['v3-canal', 'v3-road', 'v3-crowd']) {
            map.on('click', id, e => {
                const p = e.features[0].properties;
                if (popup) popup.remove();
                popup = new maplibregl.Popup({ closeButton: false, className: 'v3-pop', maxWidth: '260px' }).setLngLat(e.lngLat)
                    .setHTML(`<strong>${H.esc(p.name)}</strong><span>${H.esc(p.text)}</span>`).addTo(map);
            });
            map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
            map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
        }
    }

    function flyTo(focus) {
        const view = focus && focus.center
            ? { center: [focus.center[1], focus.center[0]], zoom: focus.bbox ? Math.max(10.5, Math.min(14, 13.4 - Math.log2(Math.max(focus.bbox[2] - focus.bbox[0], (focus.bbox[3] - focus.bbox[1]) * 0.97) / 0.08))) : 13 }
            : { center: [100.62, 13.79], zoom: 10.6 };
        const opts = { ...view, pitch: 62, bearing: -18 };
        if (reduced()) map.jumpTo(opts); else map.flyTo({ ...opts, duration: 2200, essential: true });
    }

    V.open = async ({ focus = null, data = {} } = {}) => {
        if (!root) buildDom();
        lastArgs = { focus, data };
        const built = buildData(data, focus ? 1.5 : 3.4);
        root.hidden = false;
        document.body.classList.add('v3-open');
        root.querySelector('#v3Title').textContent = focus ? 'ภาพ 3 มิติ: ' + focus.label : 'ภาพ 3 มิติ: กรุงเทพฯ และปริมณฑล';
        root.querySelector('#v3Sub').textContent = `คลอง ${built.counts.canal} จุด · ถนนมีน้ำ ${built.counts.road} จุด · ประชาชนแจ้ง ${built.counts.crowd} จุด`;
        const msg = root.querySelector('#v3Msg');
        msg.hidden = true;
        root.querySelector('#v3Close').focus();
        try {
            await loadLib();
            if (!map) {
                const tiles = H.Map.baseTiles();
                map = new maplibregl.Map({
                    container: 'v3Map', attributionControl: { compact: true }, maxPitch: 75, minZoom: 8, maxZoom: 16.5,
                    center: [100.62, 13.79], zoom: 9.8, pitch: 0,
                    style: { version: 8, sources: {
                            base: { type: 'raster', tiles: tiles.base, tileSize: 256, maxzoom: 16, attribution: tiles.attribution + ' · คลอง/ถนน: สนน. กทม. ผ่าน POPNIX Flood · รายงาน: Floodboard' },
                            labels: { type: 'raster', tiles: tiles.labels, tileSize: 256, maxzoom: 16 } },
                        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#070b14' } }, { id: 'base', type: 'raster', source: 'base' },
                            { id: 'labels', type: 'raster', source: 'labels', paint: { 'raster-opacity': 0.85 } }] }
                });
                map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
                map.on('dragstart', () => setSpin(false));
                await new Promise(resolve => map.once('load', resolve));
            }
            map.resize();
            addLayers(built, focus);
            flyTo(focus);
            rise();
        } catch (e) {
            msg.textContent = 'แสดงภาพ 3 มิติไม่ได้บนอุปกรณ์นี้ (' + (e && e.message ? e.message : 'ไม่รองรับ WebGL') + ')';
            msg.hidden = false;
        }
    };
    V.close = () => {
        if (!root || root.hidden) return false;
        cancelAnimationFrame(raf);
        setSpin(false);
        if (popup) { popup.remove(); popup = null; }
        root.hidden = true;
        document.body.classList.remove('v3-open');
        return true;
    };
    V.isOpen = () => !!root && !root.hidden;
    V.state = () => map ? { layers: ['v3-bank', ...LAYERS].filter(id => map.getLayer(id)), pitch: map.getPitch(), zoom: map.getZoom(), counts: lastArgs ? buildData(lastArgs.data).counts : null, center: map.getCenter() } : null;
})();
