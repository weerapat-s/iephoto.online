/**
 * Camera Hub — แผนที่ Leaflet: หมุดกล้อง (รวมกลุ่มตามพิกเซล ไม่ขยับพิกัดจริง) สถานีวัดน้ำ เรดาร์ และน้ำท่วมดาวเทียม
 *
 * แผนที่รู้ว่าส่วนไหนของจอถูกแผงบังอยู่ (`setInsets`) เพื่อให้การเลื่อนไปหากล้องวางหมุดไว้กลาง
 * พื้นที่ที่มองเห็นจริง และตัวกรอง "เฉพาะในแผนที่" นับเฉพาะส่วนที่ไม่ถูกบัง
 */
window.Hub = window.Hub || {};
(() => {
    const H = window.Hub;
    const M = H.Map = {};
    let map, cameraLayer, stationLayer, hoverMarker, userMarker, radarLayers = [], radarIndex = -1, radarKey = '';
    let bases = {}, currentBase = null, canvas, roadCanvas, reportCanvas;
    const gistdaLayers = {};
    let riskLayers = {}, roadLayer = null, reportLayer = null, hyacinthLayer = null;
    let riverLayer = null, flowLayer = null, sensorLayer = null, heatLayer = null, cycloneLayer = null, heatLoading = null, newsLayer = null;
    let canalLayer = null, gaugeLayer = null, focusLayer = null;
    let elevLayer = null, crowdLayer = null, infraLayer = null, boundsLayer = null, amphoeLayer = null, outlineLayer = null, boundsCanvas;
    let insets = { left: 0, right: 0, top: 0, bottom: 0 };
    let camerasVisible = true, stationsVisible = false, stationNet = 'all';
    let lastRender = { list: [], selected: null, favs: new Set() };

    const CARTO_KEY = 'cb1_409s_1_a6092e6235dafbc9e4e5e58b';
    /**
     * tile แผนที่ฐานมืดสำหรับมุมมอง 3 มิติ — ตัววาด WebGL ต้องการหัวตอบ CORS ซึ่ง tile ของ CARTO ชุดที่แผนที่หลักใช้ไม่ส่งมา
     * จึงใช้ Esri Dark Gray (ฐาน + ป้ายชื่อ) ที่เปิด CORS
     */
    M.baseTiles = () => ({
        base: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
        labels: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
        attribution: '&copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
    });
    /** ตัวเลือกร่วมของชั้น tile: ไม่โหลด tile ของระดับซูมที่ผ่านไประหว่างบีบนิ้ว และเก็บ tile นอกจอเท่าที่จำเป็น */
    const tileOpts = extra => ({ updateWhenZooming: false, keepBuffer: H.PERF.keepBuffer, ...extra });
    /**
     * แผนที่ฐานของ CARTO — ถ้า tile โหลดไม่ได้ (key หมดโควตา/ถูกปฏิเสธ) สลับทั้งชั้นไปใช้แหล่งสำรอง
     * fallback = { url, maxNativeZoom, attribution } · ซูมลึกกว่า maxNativeZoom ของแหล่งสำรองจะขยายภาพจากระดับนั้น
     * (แทนที่จะได้ tile "ไม่มีข้อมูลแผนที่" ตอนซูมระดับถนน ซึ่งใช้ตอนเล็งจุดรายงานน้ำท่วม)
     */
    function cartoLayer(style, fallback) {
        const layer = L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png?key=${CARTO_KEY}`, tileOpts({
            subdomains: 'abcd', maxZoom: 20,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        }));
        let fails = 0, swapped = false;
        layer.on('tileerror', () => {
            if (swapped || ++fails < 2) return;
            swapped = true;
            if (!fallback) { if (map.hasLayer(layer)) map.removeLayer(layer); return; }
            if (map.hasLayer(layer)) { map.attributionControl.removeAttribution(layer.options.attribution); map.attributionControl.addAttribution(fallback.attribution); }
            layer.options.attribution = fallback.attribution;
            layer.options.maxNativeZoom = fallback.maxNativeZoom;
            layer.setUrl(fallback.url);
        });
        return layer;
    }

    M.init = () => {
        map = M.map = L.map('hubMap', {
            zoomControl: false, attributionControl: true, preferCanvas: false,
            minZoom: H.PERF.minZoom, maxZoom: 19, worldCopyJump: false, zoomSnap: 0.5
        }).setView(H.AREAS.metro.center, H.AREAS.metro.zoom);
        map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');

        bases.dark = cartoLayer('dark_all', { url: 'https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 16, attribution: '&copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' });
        bases.light = cartoLayer('voyager', { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxNativeZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
        // ภูมิประเทศ: เส้นชั้นความสูง ทิวเขา แม่น้ำ และชื่อสถานที่ (Esri World Topographic)
        bases.topo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', tileOpts({ maxZoom: 19, attribution: '&copy; Esri, HERE, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors' }));
        bases.sat = L.layerGroup([
            L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', tileOpts({ maxZoom: 19, attribution: '&copy; Esri, Maxar, Earthstar Geographics' })),
            cartoLayer('voyager_only_labels', null)
        ]);

        // ลำดับชั้น: แผนที่ฐาน < พื้นที่เสี่ยง < ภาพน้ำท่วม GISTDA < เรดาร์ < ถนนน้ำท่วม < สถานี/จุดแจ้งเหตุ < หมุดกล้อง
        map.createPane('risk').style.zIndex = 310;
        map.createPane('floodtiles').style.zIndex = 330;
        map.createPane('bounds').style.zIndex = 340;
        map.getPane('bounds').style.pointerEvents = 'none';
        map.createPane('weather').style.zIndex = 350;
        map.createPane('rivers').style.zIndex = 405;
        map.createPane('roads').style.zIndex = 410;
        map.createPane('stations').style.zIndex = 420;
        map.createPane('reports').style.zIndex = 430;
        // จุดและเส้นทุกชั้นวาดบนผ้าใบผืนเดียว (ผ้าใบหนึ่งผืน ≈ ขนาดจอ × 4 ไบต์ต่อพิกเซล — หลายผืนกินหน่วยความจำกราฟิกบนโทรศัพท์)
        // ลำดับซ้อนภายในผืนเดียวกัน = ลำดับที่เพิ่ม: ชั้นเส้น (ถนน ระบบระบายน้ำ) จึงถูกส่งไปไว้ล่างสุดหลังเพิ่ม
        canvas = roadCanvas = reportCanvas = L.canvas({ padding: H.PERF.canvasPadding, pane: 'stations', tolerance: 5 });
        boundsCanvas = L.canvas({ padding: H.PERF.canvasPadding, pane: 'bounds' });
        // ระหว่างซูม หยุดอนิเมชันตกแต่งทั้งหมด · ซูมไกลซ่อนลายน้ำไหล (ดู .is-zooming / .zoom-far ใน hub.css)
        const box = map.getContainer();
        const markZoom = () => box.classList.toggle('zoom-far', map.getZoom() < H.PERF.flowMinZoom);
        map.on('movestart', () => { mapMoving = true; });
        map.on('moveend', () => { mapMoving = false; });
        map.on('zoomstart', () => box.classList.add('is-zooming'));
        map.on('zoomend', () => { box.classList.remove('is-zooming'); markZoom(); });
        markZoom();
        map.on('click', e => H.emit('map:click', e.latlng));
        // คลิกขวา / กดค้างบนมือถือ = ตรวจรอบจุดนั้น
        map.on('contextmenu', e => H.emit('map:context', e.latlng));

        cameraLayer = L.layerGroup().addTo(map);
        stationLayer = L.layerGroup();
        hoverMarker = L.marker([0, 0], {
            interactive: false, keyboard: false, zIndexOffset: 2000,
            icon: L.divIcon({ className: 'hover-ring-wrap', html: '<span class="hover-ring"></span>', iconSize: [44, 44], iconAnchor: [22, 22] })
        });

        let t;
        map.on('moveend zoomend', () => {
            clearTimeout(t);
            t = setTimeout(() => { M.renderCameras(); H.emit('map:moved'); }, 60);
        });
        M.setBase(H.store.get('base', 'dark'));
    };

    M.setBase = name => {
        if (!bases[name]) name = 'dark';
        if (currentBase) map.removeLayer(currentBase);
        currentBase = bases[name].addTo(map);
        if (currentBase.bringToBack) currentBase.bringToBack();
        document.body.dataset.base = name;
        H.store.set('base', name);
        restyleBounds();
        for (const key of Object.keys(gistdaLayers)) gistdaLayers[key].setUrl(gistdaUrl(key));
    };

    /**
     * แผนที่ฐาน "จราจร (Google)": แผนที่ถนนของ Google พร้อมชั้นสีความติดขัด — ต้องมี Google Maps JavaScript API key ใน config/site.json
     * โหลด Google Maps และตัวเชื่อม Leaflet (GoogleMutant) เมื่อผู้ใช้เลือกเท่านั้น · คืน Promise ที่ล้มเหลวเมื่อไม่มี key หรือ key ใช้ไม่ได้
     */
    let googleLoading = null;
    M.googleTraffic = () => {
        if (bases.gtraffic) return Promise.resolve(bases.gtraffic);
        const key = (window.HUB_SITE || {}).googleMapsKey;
        if (!key) return Promise.reject(new Error('nokey'));
        if (!googleLoading) {
            const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.appendChild(s); });
            googleLoading = new Promise((res, rej) => {
                window.__hubGoogleReady = res;
                window.gm_authFailure = () => rej(new Error('auth'));   // Google เรียกเมื่อ key ผิดหรือไม่ได้เปิด Maps JavaScript API
                script('https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&language=th&region=TH&callback=__hubGoogleReady').catch(rej);
            }).then(() => script('https://unpkg.com/leaflet.gridlayer.googlemutant@0.14.1/dist/Leaflet.GoogleMutant.js')).then(() => {
                bases.gtraffic = L.gridLayer.googleMutant({ type: 'roadmap', maxZoom: 20 });
                bases.gtraffic.addGoogleLayer('TrafficLayer');
                return bases.gtraffic;
            }).catch(e => { googleLoading = null; throw e; });
        }
        return googleLoading;
    };

    M.setInsets = next => { insets = { ...insets, ...next }; };

    /** ขอบเขตแผนที่ส่วนที่ไม่ถูกแผงบัง */
    M.visibleBounds = () => {
        const s = map.getSize();
        const a = map.containerPointToLatLng([Math.min(insets.left, s.x - 40), Math.min(insets.top, s.y - 40)]);
        const b = map.containerPointToLatLng([Math.max(s.x - insets.right, insets.left + 40), Math.max(s.y - insets.bottom, insets.top + 40)]);
        return L.latLngBounds(a, b);
    };
    M.visibleCenter = () => M.visibleBounds().getCenter();

    /** เลื่อนให้พิกัดอยู่กลางพื้นที่ที่มองเห็นจริง */
    M.focus = (latlng, zoom, animate = true) => {
        const z = zoom == null ? map.getZoom() : zoom;
        const s = map.getSize();
        const cx = insets.left + (s.x - insets.left - insets.right) / 2;
        const cy = insets.top + (s.y - insets.top - insets.bottom) / 2;
        const target = map.unproject(map.project(latlng, z).add(L.point(s.x / 2 - cx, s.y / 2 - cy)), z);
        const far = map.getCenter().distanceTo(target) > 60000 || Math.abs(map.getZoom() - z) > 3;
        if (!animate) map.setView(target, z, { animate: false });
        else if (far) map.flyTo(target, z, { duration: 0.9 });
        else map.setView(target, z, { animate: true });
    };
    M.fitKeys = (latlngs, maxZoom = 17) => {
        if (!latlngs.length) return;
        map.fitBounds(L.latLngBounds(latlngs), {
            paddingTopLeft: [insets.left + 40, insets.top + 40],
            paddingBottomRight: [insets.right + 40, insets.bottom + 40],
            maxZoom
        });
    };
    M.goArea = key => { const a = H.AREAS[key]; if (a) M.focus(a.center, a.zoom); };
    M.zoomIn = () => map.zoomIn();
    M.zoomOut = () => map.zoomOut();
    M.invalidate = () => map.invalidateSize();

    /* ---------------- กล้อง ---------------- */
    function pinHtml(cam, sel, fav) {
        const color = H.SOURCES[cam.src].color;
        const icon = cam.src === 'own' ? 'fa-house-flood-water' : (cam.live ? 'fa-video' : 'fa-camera');
        const risk = H.cameraRisk(cam);
        const cls = ['pin', sel ? 'is-sel' : '', fav ? 'is-fav' : '', risk >= 5 ? 'risk-crit' : risk >= 4 ? 'risk-high' : '', cam.src === 'own' ? 'is-own' : ''].join(' ');
        return `<span class="${cls}" style="--c:${color}"><i class="fa-solid ${icon}"></i>${fav ? '<b class="pin-star"><i class="fa-solid fa-star"></i></b>' : ''}</span>`;
    }
    function clusterHtml(group) {
        const counts = {};
        let risk = 0;
        for (const c of group) { counts[c.src] = (counts[c.src] || 0) + 1; risk = Math.max(risk, H.cameraRisk(c)); }
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
        const n = group.length;
        const size = n < 10 ? 'sm' : n < 50 ? 'md' : 'lg';
        return { html: `<span class="cl cl-${size} ${risk >= 5 ? 'risk-crit' : risk >= 4 ? 'risk-high' : ''}" style="--c:${H.SOURCES[top].color}">${n > 999 ? '999+' : n}</span>`, px: size === 'sm' ? 32 : size === 'md' ? 38 : 46 };
    }

    M.setCameraData = (list, selected, favs) => { lastRender = { list, selected, favs }; M.renderCameras(); };
    M.setCamerasVisible = v => { camerasVisible = v; M.renderCameras(); };

    M.renderCameras = () => {
        if (!map) return;
        cameraLayer.clearLayers();
        if (!camerasVisible) return;
        const { list, selected, favs } = lastRender;
        const z = map.getZoom();
        const cell = z < 12 ? 54 : z < 15 ? 46 : z < 16.5 ? 30 : 14;
        const pad = map.getBounds().pad(0.25);
        const groups = new Map();
        let selCam = null;
        const solo = [];
        for (const cam of list) {
            if (!pad.contains([cam.lat, cam.lng])) continue;
            if (cam.key === selected) { selCam = cam; continue; }
            // สถานีของเราแสดงเป็นหมุดเดี่ยวเสมอ ไม่ถูกรวมกลุ่ม
            if (cam.src === 'own') { solo.push(cam); continue; }
            const p = map.project([cam.lat, cam.lng], z);
            const k = Math.floor(p.x / cell) + ':' + Math.floor(p.y / cell);
            let g = groups.get(k);
            if (!g) groups.set(k, g = []);
            g.push(cam);
        }
        for (const g of groups.values()) {
            if (g.length === 1) { addPin(g[0], false, favs.has(g[0].key)); continue; }
            const lat = g.reduce((s, c) => s + c.lat, 0) / g.length;
            const lng = g.reduce((s, c) => s + c.lng, 0) / g.length;
            const { html, px } = clusterHtml(g);
            const m = L.marker([lat, lng], {
                icon: L.divIcon({ className: 'cl-wrap', html, iconSize: [px, px], iconAnchor: [px / 2, px / 2] }),
                title: g.length + ' กล้อง — แตะเพื่อซูมเข้า', keyboard: true, riseOnHover: true
            }).addTo(cameraLayer);
            m.on('click', () => {
                const lls = g.map(c => [c.lat, c.lng]);
                const b = L.latLngBounds(lls);
                const tiny = b.getNorthEast().distanceTo(b.getSouthWest()) < 30;
                if (tiny || map.getZoom() >= 17.5) H.emit('map:clusterPick', g.map(c => c.key));
                else M.fitKeys(lls, 18);
            });
        }
        for (const cam of solo) addPin(cam, false, favs.has(cam.key));
        if (selCam) addPin(selCam, true, favs.has(selCam.key));
    };
    function addPin(cam, sel, fav) {
        const m = L.marker([cam.lat, cam.lng], {
            icon: L.divIcon({ className: 'pin-wrap', html: pinHtml(cam, sel, fav), iconSize: sel ? [38, 38] : [28, 28], iconAnchor: sel ? [19, 19] : [14, 14] }),
            title: cam.name, keyboard: true, riseOnHover: true, zIndexOffset: sel ? 1500 : (cam.src === 'own' ? 900 : 0)
        }).addTo(cameraLayer);
        m.on('click', () => H.emit('map:clickCamera', cam.key));
        bindPreview(m, cam);
    }
    /**
     * ชี้หมุดค้างไว้ = การ์ดภาพตัวอย่าง (เฉพาะอุปกรณ์ที่มีเมาส์) — ขอภาพหลังชี้ค้าง 0.45 วินาทีเท่านั้น
     * กล้อง กทม. ไม่ขอภาพตัวอย่าง เพราะต้นทางใช้ 10–20 วินาทีต่อภาพ
     */
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    function bindPreview(marker, cam) {
        if (!canHover) return;
        let timer = null;
        marker.on('mouseover', () => {
            timer = setTimeout(() => {
                const src = cam.snapshot && cam.src !== 'bkk' ? cam.snapshot.url : '';
                const label = H.SOURCES[cam.src].label + (cam.province ? ' · ' + cam.province : '');
                marker.bindTooltip(`<div class="cam-preview">${src ? `<img src="${H.esc(src)}" alt="" onerror="this.remove()">` : `<div class="cam-preview-none"><i class="fa-solid ${cam.live ? 'fa-circle-play' : 'fa-camera'}"></i>${cam.live && !cam.snapshot ? 'ภาพสด — แตะเพื่อดู' : 'แตะเพื่อดูภาพ'}</div>`}
                    <strong>${H.esc(cam.name)}</strong><small>${H.esc(label)}</small></div>`, { direction: 'top', offset: [0, -14], opacity: 1, className: 'cam-preview-tip' }).openTooltip();
            }, 450);
        });
        marker.on('mouseout click remove', () => { clearTimeout(timer); marker.unbindTooltip(); });
    }

    M.hover = cam => {
        if (!map) return;
        if (!cam) { map.removeLayer(hoverMarker); return; }
        hoverMarker.setLatLng([cam.lat, cam.lng]);
        if (!map.hasLayer(hoverMarker)) hoverMarker.addTo(map);
    };

    /* ---------------- สถานีวัดน้ำ ---------------- */
    M.setStationsVisible = v => {
        stationsVisible = v;
        if (v) { M.renderStations(); stationLayer.addTo(map); } else map.removeLayer(stationLayer);
    };
    /** เลือกเครือข่ายสถานีที่วาด: 'all' | 'dwr' | 'bkk' | 'none' (เช่นตอนดูสถานี ThaiWater แทน) */
    M.setStationNet = net => { if (net !== stationNet) { stationNet = net; M.renderStations(); } };
    M.renderStations = () => {
        stationLayer.clearLayers();
        if (!stationsVisible || stationNet === 'none') return;
        const radius = { overflow: 7.5, high: 6.5, normal: 5, low: 4.5, crit_low: 4, nodata: 3 };
        const add = (lat, lng, key, st, net, label) => {
            const w = H.WATER[key];
            const m = L.circleMarker([lat, lng], {
                renderer: canvas, radius: radius[key], color: key === 'nodata' ? '#334155' : '#0b1220', weight: 1,
                fillColor: w.color, fillOpacity: key === 'nodata' ? 0.45 : 0.95
            });
            m.bindTooltip(`<strong>${H.esc(label)}</strong><br>${w.th}`, { direction: 'top', offset: [0, -4], className: 'hub-tip' });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickStation', { net, st, key }); });
            stationLayer.addLayer(m);
        };
        // วาดสถานีไม่มีข้อมูลก่อน เพื่อให้จุดที่มีสถานะอยู่ด้านบน
        const dwr = [...H.state.stations].sort((a, b) => H.WATER[H.stationStatus(a)].rank - H.WATER[H.stationStatus(b)].rank);
        if (stationNet !== 'bkk') for (const st of dwr) add(st.lat, st.lng, H.stationStatus(st), st, 'dwr', st.name);
        if (stationNet !== 'dwr') for (const st of H.state.bkkStations) add(Number(st.lat), Number(st.lng), H.bkkStatus(st), st, 'bkk', st.name);
    };
    /**
     * เปิด popup ให้อยู่ในส่วนของแผนที่ที่ไม่ถูกแผงบัง — ถ้าแผนที่กำลังเลื่อน/บินอยู่ รอให้หยุดก่อน
     * (เปิดระหว่างบิน การเลื่อนหลบแผงของ popup จะถูกการบินทับ แล้วหัว popup ไปซ้อนใต้แถบด้านบน)
     */
    let mapMoving = false, popupWaiting = null;
    M.popup = (latlng, html) => {
        const open = () => {
            popupWaiting = null;
            L.popup({ className: 'hub-popup', maxWidth: 300, autoPanPaddingTopLeft: [insets.left + 20, insets.top + 20], autoPanPaddingBottomRight: [insets.right + 20, insets.bottom + 20] })
                .setLatLng(latlng).setContent(html).openOn(map);
        };
        if (popupWaiting) map.off('moveend', popupWaiting);
        if (mapMoving) { popupWaiting = open; map.once('moveend', open); } else open();
    };
    M.closePopup = () => {
        if (popupWaiting) { map.off('moveend', popupWaiting); popupWaiting = null; }
        map.closePopup();
    };

    /* ---------------- เรดาร์ ---------------- */
    M.setRadar = async on => {
        if (!on) { radarLayers.forEach(l => map.removeLayer(l)); radarIndex = -1; return null; }
        const frames = await H.loadRadar();
        const key = frames.map(f => f.tileUrl).join('|');
        if (key !== radarKey) {             // มีภาพชุดใหม่ — เปลี่ยนชั้นภาพทั้งชุด
            radarLayers.forEach(l => map.removeLayer(l));
            radarKey = key;
            radarLayers = frames.map(f => L.tileLayer(f.tileUrl, { updateWhenZooming: false, keepBuffer: H.PERF.keepBuffer, pane: 'weather', opacity: 0, maxNativeZoom: 7, maxZoom: 19, attribution: 'เรดาร์ฝน &copy; <a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>' }));
        }
        M.setRadarFrame(frames.length - 1);
        return frames;
    };
    /**
     * แสดงภาพเรดาร์ภาพที่ i — ปกติมีเฉพาะภาพนั้นอยู่บนแผนที่ (ภาพย้อนหลัง 13 ภาพซ้อนกัน = tile 13 ชุด กินหน่วยความจำมาก)
     * preload = true ตอนเล่น/เลื่อนภาพย้อนหลัง: เดสก์ท็อปโหลดทุกภาพไว้ให้เล่นลื่น · โทรศัพท์โหลดล่วงหน้าเฉพาะภาพถัดไป
     */
    M.setRadarFrame = (i, preload = false) => {
        if (!radarLayers.length) return;
        const n = radarLayers.length;
        radarIndex = Math.max(0, Math.min(i, n - 1));
        radarLayers.forEach((l, j) => {
            const keep = j === radarIndex || (preload && (!H.PERF.light || j === (radarIndex + 1) % n));
            if (keep) { if (!map.hasLayer(l)) l.addTo(map); l.setOpacity(j === radarIndex ? 0.7 : 0); }
            else if (map.hasLayer(l)) map.removeLayer(l);
        });
    };

    /* ---------------- ลม: อนุภาคเคลื่อนตามทิศและความเร็วลมผิวพื้น (leaflet-velocity โหลดเมื่อเปิดชั้นนี้) ---------------- */
    let windLayer = null, velocityLoading = null;
    function loadVelocity() {
        if (L.velocityLayer) return Promise.resolve();
        if (!velocityLoading) {
            velocityLoading = new Promise((res, rej) => {
                const css = document.createElement('link');
                css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet-velocity@2.1.4/dist/leaflet-velocity.min.css';
                document.head.appendChild(css);
                const s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/leaflet-velocity@2.1.4/dist/leaflet-velocity.min.js';
                s.onload = res; s.onerror = () => { velocityLoading = null; rej(new Error('velocity')); };
                document.head.appendChild(s);
            });
        }
        return velocityLoading;
    }
    /** wind = ผลจาก api/storm.php?endpoint=wind (ตาราง u/v เรียงจากเหนือลงใต้ ตะวันตกไปตะวันออก หน่วย m/s) · null = เอาออก */
    M.setWind = async wind => {
        if (windLayer) { map.removeLayer(windLayer); windLayer = null; }
        if (!wind) return;
        await loadVelocity();
        const g = wind.grid, f = wind.current || (wind.frames || [])[0];
        if (!g || !f) throw new Error('wind');
        const head = n => ({ parameterCategory: 2, parameterNumber: n, lo1: g.lo1, la1: g.la1, lo2: g.lo1 + (g.nx - 1) * g.dx, la2: g.la1 - (g.ny - 1) * Math.abs(g.dy),
            dx: g.dx, dy: Math.abs(g.dy), nx: g.nx, ny: g.ny, refTime: new Date(f.time * 1000).toISOString() });
        windLayer = L.velocityLayer({
            displayValues: false, data: [{ header: head(2), data: f.u }, { header: head(3), data: f.v }],
            minVelocity: 0, maxVelocity: 14, velocityScale: 0.012, lineWidth: 1.6, opacity: 0.85,
            // โทรศัพท์: อนุภาคน้อยลงและวาดช้าลง
            particleMultiplier: H.PERF.light ? 1 / 1400 : 1 / 500, frameRate: H.PERF.light ? 12 : 18, particleAge: H.PERF.light ? 50 : 80,
            colorScale: ['#bae6fd', '#7dd3fc', '#38bdf8', '#34d399', '#facc15', '#f97316', '#ef4444'],
            paneName: 'weather', attribution: 'ลม: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>'
        }).addTo(map);
    };

    /* ---------------- GISTDA: ภาพพื้นที่น้ำท่วม / น้ำท่วมซ้ำซาก (WMS ผ่าน proxy ของเรา) ---------------- */
    // สีน้ำท่วมของ GISTDA เป็นน้ำเงินเข้ม มองยากบนแผนที่ฐานมืด/ดาวเทียม — ขอ tile ชุดที่เซิร์ฟเวอร์เร่งสีให้แล้ว (s=b)
    // (ไม่ใช้ CSS filter กับทั้งชั้น: ชั้นที่มี filter ถูกวาดใหม่ทั้งผืนทุกเฟรมตอนซูม กินหน่วยความจำกราฟิกบนโทรศัพท์)
    const gistdaUrl = key => './api/gistda.php?tile=' + key + (key !== 'freq' && ['dark', 'sat'].includes(document.body.dataset.base) ? '&s=b' : '') + '&z={z}&x={x}&y={y}';
    function gistdaTileLayer(key) {
        if (!gistdaLayers[key]) {
            gistdaLayers[key] = L.tileLayer(gistdaUrl(key), tileOpts({
                pane: 'floodtiles', tileSize: 512, zoomOffset: -1, minZoom: 5, maxNativeZoom: 16, maxZoom: 19,
                opacity: key === 'freq' ? 0.75 : 0.9, className: key === 'freq' ? 'gistda-freq' : 'gistda-flood',
                attribution: 'น้ำท่วมจากดาวเทียม &copy; <a href="https://disaster.gistda.or.th" target="_blank" rel="noopener">GISTDA</a>'
            }));
        }
        return gistdaLayers[key];
    }
    /** แสดงชั้นน้ำท่วมช่วงเวลาเดียว (flood1|flood3|flood7|flood30) หรือ null = ปิด */
    M.setGistdaFlood = key => {
        for (const k of ['flood1', 'flood3', 'flood7', 'flood30']) if (gistdaLayers[k] && k !== key) map.removeLayer(gistdaLayers[k]);
        if (key) gistdaTileLayer(key).addTo(map);
    };
    M.setGistdaFreq = on => { if (on) gistdaTileLayer('freq').addTo(map); else if (gistdaLayers.freq) map.removeLayer(gistdaLayers.freq); };

    /* ---------------- กทม.: พื้นที่เสี่ยงน้ำท่วมตามคาบอุบัติ ---------------- */
    const RISK_STYLE = {
        '10':  { color: '#2563eb', fillColor: '#3b82f6', fillOpacity: 0.34 },
        '25':  { color: '#3b82f6', fillColor: '#60a5fa', fillOpacity: 0.24 },
        '100': { color: '#60a5fa', fillColor: '#93c5fd', fillOpacity: 0.16 }
    };
    M.setRisk = (data, enabled) => {
        // วาดจากคาบยาวไปสั้น เพื่อให้พื้นที่เสี่ยงบ่อย (10 ปี) อยู่บนสุด
        for (const years of ['100', '25', '10']) {
            if (riskLayers[years]) { map.removeLayer(riskLayers[years]); }
            if (!enabled.includes(years) || !data || !data.layers[years]) continue;
            if (!riskLayers[years] || riskLayers[years]._src !== data) {
                riskLayers[years] = L.geoJSON(data.layers[years], { pane: 'risk', interactive: false, style: { ...RISK_STYLE[years], weight: 1, opacity: 0.7 } });
                riskLayers[years]._src = data;
            }
            riskLayers[years].addTo(map);
        }
    };

    /* ---------------- Floodboard: ถนนน้ำท่วม ---------------- */
    M.ROAD_STATUS = {
        blocked: { th: 'รถเก๋งผ่านไม่ได้', color: '#ef4444', weight: 5 },
        risky:   { th: 'เสี่ยง (มีรายงาน)', color: '#f97316', weight: 4 },
        caution: { th: 'น้ำขัง ผ่านได้', color: '#facc15', weight: 3.5 },
        guess:   { th: 'อาจท่วม (ประมาณ ยังไม่ยืนยัน)', color: '#fdba74', weight: 2, dash: '3 6', opacity: 0.6 },
        ok:      { th: 'น้ำลดแล้ว', color: '#22c55e', weight: 2.5 }
    };
    /** สถานะของช่วงถนน — ช่วงที่ Floodboard ประมาณจากจุดใกล้เคียง (estimated) แยกออกจากช่วงที่มีรายงานจริง */
    M.roadStatus = p => {
        if (p.cleared) return 'ok';
        const v = p.verdict && p.verdict.sedan;
        if (v === 'risky' && p.estimated) return 'guess';
        return M.ROAD_STATUS[v] && v !== 'guess' ? v : 'risky';
    };
    M.setRoads = geojson => {
        if (roadLayer) { map.removeLayer(roadLayer); roadLayer = null; }
        if (!geojson) return;
        roadLayer = L.geoJSON(geojson, {
            renderer: roadCanvas, pane: 'roads',
            // ช่วงถนนจากรายงานของผู้ใช้เว็บนี้ (site) วาดหนากว่า ให้เห็นชัดเหนือเส้นจากแหล่งอื่น
            style: f => { const st = M.ROAD_STATUS[M.roadStatus(f.properties)]; return { color: st.color, weight: st.weight + (f.properties.site ? 2 : 0), opacity: st.opacity || 0.92, dashArray: st.dash || null, lineCap: 'round' }; },
            onEachFeature: (f, layer) => layer.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickRoad', { props: f.properties, latlng: e.latlng }); })
        }).addTo(map);
        roadLayer.bringToBack();   // เส้นถนนอยู่ใต้จุดวัดและจุดรายงานบนผ้าใบผืนเดียวกัน
    };

    /* ---------------- Traffy Fondue: เรื่องร้องเรียนน้ำท่วม ---------------- */
    M.REPORT_STATE = {
        start:      { th: 'รอรับเรื่อง', color: '#f43f5e' },
        inprogress: { th: 'กำลังดำเนินการ', color: '#f59e0b' },
        forward:    { th: 'ส่งต่อหน่วยงาน', color: '#fb923c' },
        follow:     { th: 'ติดตามเรื่อง', color: '#f59e0b' },
        finish:     { th: 'เสร็จสิ้น', color: '#22c55e' }
    };
    /** ความใหม่ของรูป (นับจากเวลาที่แจ้งเรื่อง): เขียว = ภายใน 1 ชม. · เหลือง = 1–3 ชม. · เทา = เก่ากว่านั้น */
    M.PHOTO_AGE = [
        { max: 3600000, th: 'แจ้งภายใน 1 ชั่วโมง', color: '#22c55e' },
        { max: 3 * 3600000, th: 'แจ้ง 1–3 ชั่วโมงก่อน', color: '#f59e0b' },
        { max: Infinity, th: 'แจ้งเกิน 3 ชั่วโมงแล้ว', color: '#94a3b8' }
    ];
    M.photoAge = t => M.PHOTO_AGE.find(a => Date.now() - Date.parse(t) <= a.max) || M.PHOTO_AGE[2];
    let reportPhotos = null, reportView = null;
    /** มุมมองรูป: หมุดรูปย่อของเรื่องล่าสุดในจอ (จำกัดจำนวนตามเครื่อง) — รูปอื่นเป็นจุดสีตามความใหม่ */
    function drawReportPhotos() {
        if (!reportView) return;
        reportView.clearLayers();
        if (map.getZoom() < H.PERF.photoMinZoom) return;
        const b = map.getBounds().pad(0.05);
        let n = 0;
        for (const it of reportPhotos) {           // เรียงจากใหม่ไปเก่าแล้ว
            if (!b.contains([it.lat, it.lng])) continue;
            const m = L.marker([it.lat, it.lng], { pane: 'reports', zIndexOffset: 760 - n, keyboard: false,
                icon: L.divIcon({ className: 'sensor-wrap', iconSize: [46, 46], iconAnchor: [23, 23],
                    html: `<span class="photo-pin" style="--c:${M.photoAge(it.t).color}"><img src="${H.esc(H.reportThumb(it.photo, 96))}" alt="" decoding="async" onerror="this.remove()"></span>` }) });
            m.on('click', e => { if (e.originalEvent) L.DomEvent.stopPropagation(e); H.emit('map:clickReport', it); });
            reportView.addLayer(m);
            if (++n >= H.PERF.photoPins) break;
        }
    }
    M.setReports = (items, opt = {}) => {
        if (reportLayer) { map.removeLayer(reportLayer); reportLayer = null; reportView = null; map.off('moveend', drawReportPhotos); }
        if (!items) return;
        reportLayer = L.layerGroup();
        if (opt.photos) {
            reportPhotos = items.filter(it => it.photo).sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
            for (let i = reportPhotos.length - 1; i >= 0; i--) {   // ใหม่วาดทีหลัง จึงอยู่บนสุด
                const it = reportPhotos[i], age = M.photoAge(it.t);
                const m = L.circleMarker([it.lat, it.lng], { renderer: reportCanvas, pane: 'reports', radius: age.max === Infinity ? 4 : 5.5, color: '#0b1220', weight: 1, fillColor: age.color, fillOpacity: age.max === Infinity ? 0.7 : 0.95 });
                m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickReport', it); });
                reportLayer.addLayer(m);
            }
            reportView = L.layerGroup().addTo(reportLayer);
            reportLayer.addTo(map);
            map.on('moveend', drawReportPhotos);
            drawReportPhotos();
            return;
        }
        // วาดเรื่องที่เสร็จแล้วก่อน ให้เรื่องที่ยังค้างอยู่ด้านบน
        const order = { finish: 0, forward: 1, follow: 1, inprogress: 2, start: 3 };
        for (const it of [...items].sort((a, b) => (order[a.st] || 0) - (order[b.st] || 0))) {
            const st = M.REPORT_STATE[it.st] || M.REPORT_STATE.inprogress;
            const m = L.circleMarker([it.lat, it.lng], { renderer: reportCanvas, pane: 'reports', radius: it.st === 'finish' ? 4 : 5.5, color: '#0b1220', weight: 1, fillColor: st.color, fillOpacity: it.st === 'finish' ? 0.6 : 0.95 });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickReport', it); });
            reportLayer.addLayer(m);
        }
        reportLayer.addTo(map);
    };

    /* ---------------- GISTDA: สิ่งกีดขวางทางน้ำ (ผักตบชวา) ---------------- */
    M.setHyacinth = data => {
        if (hyacinthLayer) { map.removeLayer(hyacinthLayer); hyacinthLayer = null; }
        if (!data) return;
        hyacinthLayer = L.layerGroup();
        for (const [lat, lng, name, province, district, areaSqm, imageDate] of data.points) {
            const m = L.circleMarker([lat, lng], { renderer: canvas, pane: 'stations', radius: areaSqm > 20000 ? 6 : areaSqm > 4000 ? 4.5 : 3.5, color: '#052e16', weight: 1, fillColor: '#4ade80', fillOpacity: 0.85 });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickHyacinth', { lat, lng, name, province, district, areaSqm, imageDate }); });
            hyacinthLayer.addLayer(m);
        }
        hyacinthLayer.addTo(map);
    };

    /* ---------------- แม่น้ำและทิศน้ำไหล ---------------- */
    const riverKey = name => String(name || '').replace(/^แม่น้ำ/, '').trim();
    /**
     * วาดเส้นแม่น้ำเป็นช่วง ๆ สีตามสถานีวัดน้ำที่ใกล้ที่สุดบนแม่น้ำสายเดียวกัน (ไม่เกิน 25 กม.)
     * ช่วงที่ไม่มีสถานีใกล้ = สีกลางและจาง · ลายเส้นประเลื่อนไปตามทิศน้ำไหล (ต้นน้ำ → ปลายน้ำ)
     * ลายเร็ว/ช้าตามสถานะระดับน้ำ เป็นสัญลักษณ์ ไม่ใช่ความเร็วกระแสน้ำจริง
     */
    M.setRivers = (data, stations) => {
        if (riverLayer) { map.removeLayer(riverLayer); riverLayer = null; }
        if (!data) return;
        riverLayer = L.layerGroup();
        const byRiver = {};
        for (const st of stations || []) {
            const key = H.twStatus(st);
            if (key === 'nodata' || !st.river) continue;
            (byRiver[riverKey(st.river)] = byRiver[riverKey(st.river)] || []).push({ ll: [st.lat, st.lng], key });
        }
        for (const river of data.rivers) {
            const sts = byRiver[riverKey(river.name)] || [];
            for (const line of river.lines) {
                // สถานะของแต่ละจุดบนเส้น แล้วรวมจุดติดกันที่สถานะเดียวกันเป็นช่วง
                let run = [], runKey = null;
                const flush = () => {
                    if (run.length > 1) {
                        const w = runKey ? H.WATER[runKey] : null;
                        const color = w ? w.color : '#4b9fd6';
                        L.polyline(run, { pane: 'rivers', color, weight: w ? 4.5 : 3, opacity: w ? 0.6 : 0.35, interactive: false, lineCap: 'round' }).addTo(riverLayer);
                        L.polyline(run, { pane: 'rivers', color: '#fff', weight: 1.6, opacity: 0.85, interactive: false, className: 'flow-dash flow-' + (runKey || 'none') }).addTo(riverLayer);
                    }
                };
                line.forEach((pt, i) => {
                    let best = null, bestD = 25;
                    if (i % 3 === 0 || i === line.length - 1) {   // ตรวจทุก 3 จุดพอ (จุดห่างกันหลักสิบเมตร)
                        for (const st of sts) { const d = H.km(pt, st.ll); if (d < bestD) { bestD = d; best = st.key; } }
                        pt._k = best;
                    }
                });
                let last = null;
                line.forEach(pt => { if (pt._k !== undefined) last = pt._k; const k = last;
                    if (k !== runKey && run.length) { run.push(pt); flush(); run = []; }
                    runKey = k; run.push(pt);
                });
                flush();
            }
        }
        riverLayer.addTo(map);
    };

    /* ---------------- เส้นคลอง กทม.–ปริมณฑล และทิศน้ำไหล ---------------- */
    let canalLineLayer = null, canalDashDraw = null;
    /**
     * วาดเส้นคลอง (OpenStreetMap) สีตามสถานะของจุดวัดระดับน้ำ กทม. ที่อยู่บนคลองนั้น
     * ทิศน้ำไหลของแต่ละช่วง = จากจุดวัดที่ระดับน้ำสูงกว่าไปจุดที่ต่ำกว่า (ต่างกันตั้งแต่ 2 ซม.) — คลองในที่ราบไหลกลับทิศได้ตามน้ำขึ้นลงและการสูบ
     * จึงคำนวณจากระดับน้ำล่าสุดทุกครั้ง · ช่วงที่มีจุดวัดไม่ถึง 2 จุดไม่แสดงทิศ
     * คืน { canals, lines, withStations, withDirection } ไว้สรุปในแผง
     */
    M.setCanalLines = (data, stations) => {
        if (canalLineLayer) { map.removeLayer(canalLineLayer); canalLineLayer = null; }
        if (canalDashDraw) { map.off('moveend', canalDashDraw); canalDashDraw = null; }
        if (!data) return null;
        const dashes = [], dashView = L.layerGroup(), faint = L.layerGroup();   // faint = คลองช่วงที่ไม่มีจุดวัด (เส้นจาง) แสดงเมื่อซูมใกล้พอ
        canalLineLayer = L.layerGroup([dashView], { attribution: 'เส้นคลอง &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' });
        const KX = 108.4, KY = 110.6;                       // กม. ต่อองศา ที่ละติจูด ~13.8°
        const REACH = 3;
        const plain = name => String(name || '').replace(/^(คลอง|คู|ค\.)/, '').replace(/\s+/g, '');
        // เส้นทั้งหมด พร้อมระยะสะสมของแต่ละจุด (กม.) และกรอบพิกัด
        const lines = [];
        for (const canal of data.canals) for (const pts of canal.lines) {
            const cum = [0];
            let s = 90, n = -90, w = 180, e = -180;
            pts.forEach((p, i) => {
                if (i) cum.push(cum[i - 1] + Math.hypot((p[0] - pts[i - 1][0]) * KY, (p[1] - pts[i - 1][1]) * KX));
                s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]);
            });
            lines.push({ canal, pts, cum, box: [s - 0.002, w - 0.002, n + 0.002, e + 0.002], sts: [] });
        }
        // จุดวัดแต่ละจุด → เส้นคลองที่ใกล้ที่สุดไม่เกิน 150 ม. (คลองชื่อเดียวกับจุดวัดมาก่อน)
        for (const st of stations || []) {
            if (!H.hasLL(st)) continue;
            let best = null;
            for (const line of lines) {
                const b = line.box;
                if (st.lat < b[0] || st.lat > b[2] || st.lng < b[1] || st.lng > b[3]) continue;
                for (let i = 1; i < line.pts.length; i++) {
                    const a = line.pts[i - 1], c = line.pts[i];
                    const ax = (a[1] - st.lng) * KX, ay = (a[0] - st.lat) * KY, dx = (c[1] - a[1]) * KX, dy = (c[0] - a[0]) * KY;
                    const len2 = dx * dx + dy * dy, t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
                    const d = Math.hypot(ax + t * dx, ay + t * dy);
                    if (d > 0.15) continue;
                    const same = plain(line.canal.name) === plain(st.river);
                    if (!best || (same && !best.same) || (same === best.same && d < best.d)) best = { line, d, same, s: line.cum[i - 1] + t * Math.sqrt(len2), i, t };
                }
            }
            if (best) best.line.sts.push({ st, s: best.s, i: best.i, t: best.t, ok: st.online !== false && st.wl != null });
        }
        const pointAt = (line, x) => { const a = line.pts[x.i - 1], c = line.pts[x.i]; return [a[0] + (c[0] - a[0]) * x.t, a[1] + (c[1] - a[1]) * x.t]; };
        let withStations = 0, withDirection = 0;
        for (const line of lines) {
            line.sts.sort((a, b) => a.s - b.s);
            const valid = line.sts.filter(x => x.ok);
            // ช่วงของเส้น: ตัดที่จุดวัด (ทิศเปลี่ยนได้) และที่กึ่งกลางระหว่างจุดวัดสองจุด (สีเปลี่ยน)
            // spans = [{ from (กม.), to, st (จุดวัดที่ใกล้ที่สุด), dir (+1 ตามลำดับจุดของเส้น / -1 ย้อน / 0 ระดับใกล้กัน / null ไม่ทราบ), a, b (คู่จุดวัดที่ใช้หาทิศ) }]
            const spans = [];
            const end = line.cum[line.cum.length - 1];
            if (!line.sts.length) spans.push({ from: 0, to: end, st: null, dir: null });
            else {
                withStations++;
                const cuts = new Set([0, end]);
                // สีของจุดวัดใช้กับคลองช่วงที่ห่างจุดวัดไม่เกิน REACH กม. — ไกลกว่านั้นเป็นสีกลาง (ไม่รู้สถานะ)
                line.sts.forEach((x, k) => { cuts.add(x.s); cuts.add(x.s - REACH); cuts.add(x.s + REACH); if (k) cuts.add((x.s + line.sts[k - 1].s) / 2); });
                const at = [...cuts].filter(c => c >= 0 && c <= end).sort((a, b) => a - b);
                for (let k = 1; k < at.length; k++) {
                    if (at[k] - at[k - 1] < 0.005) continue;                      // ช่วงสั้นกว่า 5 ม. ข้าม
                    const mid = (at[k] + at[k - 1]) / 2;
                    const near = line.sts.reduce((best, x) => (Math.abs(x.s - mid) < Math.abs(best.s - mid) ? x : best));
                    const inReach = Math.abs(near.s - mid) <= REACH;
                    // ทิศ: ระหว่างจุดวัดสองจุดที่คร่อมช่วงนี้ · ช่วงก่อนจุดแรก/หลังจุดสุดท้ายใช้คู่ที่ปลายนั้น เฉพาะที่ยังอยู่ในระยะ REACH
                    let pair = null;
                    if (valid.length >= 2) {
                        const hi = valid.findIndex(x => x.s >= mid);
                        if (hi > 0) pair = [valid[hi - 1], valid[hi]];
                        else if (inReach) pair = hi === 0 ? [valid[0], valid[1]] : [valid[valid.length - 2], valid[valid.length - 1]];
                    }
                    const diff = pair ? pair[0].st.wl - pair[1].st.wl : 0;
                    spans.push({ from: at[k - 1], to: at[k], st: inReach ? near.st : null, dir: pair ? (diff > 0.02 ? 1 : diff < -0.02 ? -1 : 0) : null, a: pair && pair[0].st, b: pair && pair[1].st });
                }
                if (spans.some(sp => sp.dir)) withDirection++;
            }
            line.spans = spans;
            for (const sp of spans) {
                // จุดของช่วง: จุดตัดต้น + จุดยอดระหว่างทาง + จุดตัดปลาย
                const seg = [];
                const cutPoint = s => { let i = 1; while (i < line.cum.length - 1 && line.cum[i] < s) i++; const span = line.cum[i] - line.cum[i - 1]; return pointAt(line, { i, t: span ? (s - line.cum[i - 1]) / span : 0 }); };
                seg.push(cutPoint(sp.from));
                line.pts.forEach((p, i) => { if (line.cum[i] > sp.from && line.cum[i] < sp.to) seg.push(p); });
                seg.push(cutPoint(sp.to));
                if (seg.length < 2) continue;
                const lv = sp.st ? H.CANAL[H.canalLevel(sp.st)] : null;
                const alert = lv && lv.rank >= 3;
                const base = L.polyline(seg, { renderer: canvas, pane: 'stations', color: lv ? lv.color : '#38bdf8', weight: alert ? 4.5 : lv ? 3.2 : 2, opacity: lv ? (lv.rank ? 0.75 : 0.4) : 0.32, lineCap: 'round' });
                base.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickCanalLine', { latlng: e.latlng, name: line.canal.name, km: line.canal.km, stations: line.sts.map(x => x.st), span: sp }); });
                (lv ? canalLineLayer : faint).addLayer(base);
                if (sp.dir) {
                    const fast = sp.a && sp.b && Math.abs(sp.a.wl - sp.b.wl) >= 0.3;
                    dashes.push({ pts: sp.dir > 0 ? seg : [...seg].reverse(), fast, box: L.latLngBounds(seg) });
                }
            }
        }
        canalLineLayer.addTo(map);
        // เส้นคลองอยู่ใต้จุดและหมุดอื่นบนผ้าใบเดียวกัน
        const toBack = group => group.eachLayer(l => { if (l.options && l.options.renderer === canvas) l.bringToBack(); });
        toBack(canalLineLayer);
        const faintZoom = H.PERF.light ? 10 : 8;
        // ลายน้ำไหล (เส้น SVG เคลื่อนไหว): วาดเฉพาะช่วงที่อยู่ในจอ เมื่อซูมใกล้พอ และจำกัดจำนวน
        canalDashDraw = () => {
            const showFaint = map.getZoom() >= faintZoom;
            if (showFaint !== canalLineLayer.hasLayer(faint)) { if (showFaint) { canalLineLayer.addLayer(faint); toBack(faint); } else canalLineLayer.removeLayer(faint); }
            dashView.clearLayers();
            if (map.getZoom() < H.PERF.flowMinZoom) return;
            const view = map.getBounds().pad(0.1);
            let n = 0;
            for (const d of dashes) {
                if (n >= (H.PERF.light ? 60 : 220) || !view.intersects(d.box)) continue;
                n++;
                dashView.addLayer(L.polyline(d.pts, { pane: 'rivers', color: '#fff', weight: 1.5, opacity: 0.9, interactive: false, className: 'flow-dash' + (d.fast ? ' flow-high' : '') }));
            }
        };
        map.on('moveend', canalDashDraw);
        canalDashDraw();
        return { canals: data.canals.length, lines: lines.length, withStations, withDirection };
    };

    /* ---------------- พื้นที่ผลกระทบของเหตุการณ์: รูปร่างสถานที่ + ถนนที่คาดว่ารถติด ---------------- */
    let impactLayer = null;
    /**
     * M.setImpactAreas(items, colors) — items ของ api/events.php · colors = { high, medium, low }
     * เหตุการณ์ระดับปานกลางขึ้นไป: ขอบเขตสถานที่ (ถ้า OpenStreetMap มี) และถนนสายหลักในรัศมี สีตามความน่าจะเป็นรถติดของถนนเส้นนั้น
     * ยังไม่มีเส้นถนน (กำลังเตรียม) หรือระดับต่ำ: วงเส้นประบาง ๆ บอกรัศมีโดยประมาณ · ทั้งหมดอยู่บนผ้าใบร่วม
     */
    M.setImpactAreas = (items, colors) => {
        if (impactLayer) { map.removeLayer(impactLayer); impactLayer = null; }
        if (!items) return;
        impactLayer = L.layerGroup();
        const weight = { motorway: 5, trunk: 5, primary: 4.5, secondary: 3.5, tertiary: 2.8 };
        let withRoads = 0;
        const maxRoads = H.PERF.light ? 12 : 24;
        // วาดรายการโอกาสต่ำก่อน ให้รายการโอกาสสูงอยู่บน
        for (const it of [...items].reverse()) {
            if (!it.radius) continue;
            const c = colors[it.level];
            const area = it.area || {};
            const roads = it.level !== 'low' && area.roads && area.roads.length && withRoads < maxRoads ? area.roads : null;
            if (roads) {
                withRoads++;
                for (const rd of [...roads].reverse()) {
                    if (rd.prob < 15) continue;
                    const line = L.polyline(rd.line, { renderer: canvas, pane: 'stations', color: colors[rd.level], weight: weight[rd.cls] || 2.5, opacity: rd.level === 'low' ? 0.5 : 0.9, lineCap: 'round' });
                    line.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickImpactRoad', { it, road: rd, latlng: e.latlng }); });
                    impactLayer.addLayer(line);
                }
            } else {
                impactLayer.addLayer(L.circle([it.lat, it.lng], { renderer: canvas, pane: 'stations', radius: it.radius, color: c, weight: 1, opacity: 0.7, fillColor: c, fillOpacity: it.level === 'low' ? 0.04 : 0.08, dashArray: '5 5', interactive: false }));
            }
            const o = area.outline;
            if (o && o.pts && o.pts.length > 1) {
                const shape = o.t === 'poly'
                    ? L.polygon(o.pts, { renderer: canvas, pane: 'stations', color: c, weight: 2, opacity: 0.95, fillColor: c, fillOpacity: 0.28 })
                    : L.polyline(o.pts, { renderer: canvas, pane: 'stations', color: c, weight: 7, opacity: 0.55, lineCap: 'round' });
                shape.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickEvent', it); });
                impactLayer.addLayer(shape);
            }
        }
        impactLayer.addTo(map);
        impactLayer.eachLayer(l => l.bringToBack());
    };

    /** สถานีระดับน้ำ/อัตราการไหล (ThaiWater) */
    M.setFlowStations = items => {
        if (flowLayer) { map.removeLayer(flowLayer); flowLayer = null; }
        if (!items) return;
        flowLayer = L.layerGroup();
        const sorted = [...items].sort((a, b) => H.WATER[H.twStatus(a)].rank - H.WATER[H.twStatus(b)].rank);
        for (const it of sorted) {
            const key = H.twStatus(it), w = H.WATER[key];
            const m = L.circleMarker([it.lat, it.lng], { renderer: canvas, pane: 'stations', radius: key === 'overflow' ? 7.5 : key === 'high' ? 6.5 : key === 'nodata' ? 3 : 5,
                color: it.q != null ? '#ffffff' : '#0b1220', weight: it.q != null ? 1.6 : 1, fillColor: w.color, fillOpacity: key === 'nodata' ? 0.45 : 0.95 });
            m.bindTooltip(`<strong>${H.esc((it.code ? it.code + ' · ' : '') + it.name)}</strong><br>${w.th}${it.q != null ? ' · ' + it.q.toLocaleString('th-TH') + ' ลบ.ม./วิ' : ''}`, { direction: 'top', offset: [0, -4], className: 'hub-tip' });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickTw', it); });
            flowLayer.addLayer(m);
        }
        flowLayer.addTo(map);
    };

    /* ---------------- กทม.: เซนเซอร์น้ำท่วมถนน ---------------- */
    M.SENSOR_STATUS = {
        flooding:   { th: 'น้ำท่วม', color: '#ef4444' },
        minor_flood: { th: 'น้ำท่วมขังเล็กน้อย', color: '#f59e0b' },
        normal:     { th: 'ปกติ (แห้ง)', color: '#22c55e' },
        malfunction: { th: 'เซนเซอร์ขัดข้อง', color: '#64748b' },
        temporary_malfunction: { th: 'ขัดข้องชั่วคราว', color: '#64748b' }
    };
    M.setSensors = items => {
        if (sensorLayer) { map.removeLayer(sensorLayer); sensorLayer = null; }
        if (!items) return;
        sensorLayer = L.layerGroup();
        const rank = { flooding: 3, minor_flood: 2, normal: 1 };
        for (const it of [...items].sort((a, b) => (rank[a.status] || 0) - (rank[b.status] || 0))) {
            const st = M.SENSOR_STATUS[it.status] || M.SENSOR_STATUS.malfunction;
            const wet = it.status === 'flooding' || it.status === 'minor_flood';
            const broken = !rank[it.status];
            const m = wet
                ? L.marker([it.lat, it.lng], { pane: 'reports', zIndexOffset: 500, keyboard: false,
                    icon: L.divIcon({ className: 'sensor-wrap', html: `<span class="sensor-pin" style="--c:${st.color}">${it.cm != null ? Math.round(it.cm) : '!'}<small>ซม.</small></span>`, iconSize: [34, 34], iconAnchor: [17, 17] }) })
                : L.circleMarker([it.lat, it.lng], { renderer: reportCanvas, pane: 'reports', radius: 4, color: broken ? '#64748b' : '#052e16', weight: 1, fillColor: st.color, fillOpacity: broken ? 0.15 : 0.75 });
            m.on('click', e => { if (e.originalEvent) L.DomEvent.stopPropagation(e); H.emit('map:clickSensor', it); });
            sensorLayer.addLayer(m);
        }
        sensorLayer.addTo(map);
    };

    /* ---------------- รายงานระดับน้ำจากประชาชน (Floodboard open data) ---------------- */
    // ช่วงความลึกเทียบกับร่างกายผู้ใหญ่โดยประมาณ — ใช้จัดกลุ่มสี ไม่ใช่เกณฑ์ของหน่วยงาน
    M.DEPTH_STEPS = [
        { key: 'dry',   max: 0,        th: 'น้ำแห้ง / ลดแล้ว', range: '',       color: '#22c55e' },
        { key: 'ankle', max: 15,       th: 'ไม่เกินข้อเท้า',    range: '≤15',    color: '#fde047' },
        { key: 'shin',  max: 30,       th: 'ครึ่งแข้ง',         range: '16–30',  color: '#fbbf24' },
        { key: 'knee',  max: 50,       th: 'ถึงเข่า',           range: '31–50',  color: '#f97316' },
        { key: 'waist', max: 90,       th: 'ถึงเอว',            range: '51–90',  color: '#ef4444' },
        { key: 'chest', max: 130,      th: 'ถึงอก',             range: '91–130', color: '#be123c' },
        { key: 'over',  max: Infinity, th: 'เกินอก / มิดหัว',   range: '>130',   color: '#a855f7' }
    ];
    M.DEPTH_UNKNOWN = { key: 'unknown', th: 'มีน้ำ ไม่ระบุความลึก', range: '', color: '#38bdf8' };
    M.depthClass = it => {
        if (it.cleared) return M.DEPTH_STEPS[0];
        if (it.cm == null) return M.DEPTH_UNKNOWN;
        return M.DEPTH_STEPS.find(st => it.cm <= st.max);
    };
    /** จุดขอบขาว = ยังมีน้ำ (ยิ่งลึกยิ่งใหญ่) · วงประสีเขียว = มีผู้แจ้งว่าน้ำลดแล้ว · รายงานเก่าจางลง */
    M.setCrowd = items => {
        if (crowdLayer) { map.removeLayer(crowdLayer); crowdLayer = null; }
        if (!items) return;
        crowdLayer = L.layerGroup([], { attribution: 'รายงานระดับน้ำ: <a href="https://www.floodboard.org/" target="_blank" rel="noopener">Floodboard</a> (CC BY 4.0)' });
        const now = Date.now();
        const rank = it => it.cleared ? -1 : (it.cm == null ? 0 : it.cm);
        for (const it of [...items].sort((a, b) => rank(a) - rank(b))) {
            const cls = M.depthClass(it);
            const ageH = (now - Date.parse(it.t)) / 3600000;
            const fade = ageH > 4 ? 0.45 : ageH > 2 ? 0.7 : 1;
            const m = it.cleared
                ? L.circleMarker([it.lat, it.lng], { renderer: reportCanvas, pane: 'reports', radius: 5, color: cls.color, weight: 1.5, dashArray: '3 3', opacity: 0.9 * fade, fillColor: cls.color, fillOpacity: 0.12 })
                : L.circleMarker([it.lat, it.lng], { renderer: reportCanvas, pane: 'reports', radius: it.cm == null ? 5 : it.cm > 50 ? 8 : it.cm > 30 ? 7 : 6, color: '#ffffff', weight: 1.4, opacity: fade, fillColor: cls.color, fillOpacity: 0.92 * fade });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickCrowd', it); });
            crowdLayer.addLayer(m);
        }
        crowdLayer.addTo(map);
    };

    /* ---------------- กทม.: ระบบระบายน้ำ (ข้อมูลอ้างอิง) ---------------- */
    M.INFRA = {
        pumps:   { th: 'สถานีสูบน้ำ', color: '#22d3ee', icon: 'ic-pump' },
        gates:   { th: 'ประตูระบายน้ำ', color: '#c4b5fd', icon: 'ic-gate' },
        dykes:   { th: 'คันป้องกันน้ำท่วม', color: '#facc15', icon: 'ic-dyke' },
        tunnels: { th: 'อุโมงค์ระบายน้ำ', color: '#f0abfc', icon: 'ic-tunnel' }
    };
    /**
     * M.setInfra(data, kinds) — kinds = Set ของประเภทที่แสดง (ไม่ระบุ = ทุกประเภท)
     * แนวคัน/อุโมงค์เป็นเส้น · สถานีสูบน้ำและประตูระบายน้ำเป็นจุดสีเมื่อซูมไกล และเป็นหมุดไอคอนตั้งแต่ซูม 14 (เฉพาะที่อยู่ในจอ)
     */
    M.setInfra = (data, kinds) => {
        if (infraLayer) { map.removeLayer(infraLayer); infraLayer = null; }
        M.setPoi('bmainfra', null);
        if (!data) return;
        const want = kind => !kinds || kinds.has(kind);
        infraLayer = L.layerGroup([], { attribution: 'ระบบระบายน้ำ: สวพ. กทม.' });
        const click = (layer, kind, name, ll) => layer.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickInfra', { kind, name, latlng: ll || e.latlng }); });
        for (const kind of ['dykes', 'tunnels']) {
            if (!want(kind)) continue;
            for (const f of data[kind] || []) {
                const line = L.polyline(f.lines, { renderer: roadCanvas, pane: 'roads', color: M.INFRA[kind].color, weight: kind === 'tunnels' ? 4 : 2.5, opacity: 0.85, dashArray: kind === 'tunnels' ? '8 6' : null });
                click(line, kind, f.name);
                infraLayer.addLayer(line);
            }
        }
        infraLayer.addTo(map);
        infraLayer.eachLayer(l => { if (l instanceof L.Polyline) l.bringToBack(); });
        const pts = [];
        for (const kind of ['pumps', 'gates']) if (want(kind)) for (const [lat, lng, name] of data[kind] || []) pts.push({ lat, lng, name, kind, latlng: L.latLng(lat, lng) });
        M.setPoi('bmainfra', pts, { event: 'map:clickInfra', minPinZoom: 14, max: 160, tip: it => `<strong>${H.esc(it.name || M.INFRA[it.kind].th)}</strong>`,
            style: it => ({ color: M.INFRA[it.kind].color, icon: M.INFRA[it.kind].icon, r: it.kind === 'pumps' ? 4.5 : 3.5, rank: it.kind === 'pumps' ? 2 : 1 }) });
    };

    /* ---------------- ขอบเขตจังหวัด / อำเภอ (geoBoundaries) ---------------- */
    const AMPHOE_MIN_ZOOM = 9;
    const BOUNDS_CREDIT = 'ขอบเขต: กรมแผนที่ทหาร (COD-AB) ผ่าน <a href="https://data.thailand.opendevelopmentmekong.net/th/dataset/thailand-country-boundary" target="_blank" rel="noopener">Open Development Thailand</a> · อำเภอ: geoBoundaries';
    const syncAmphoe = () => {
        if (!amphoeLayer) return;
        const show = map.getZoom() >= AMPHOE_MIN_ZOOM;
        if (show && !map.hasLayer(amphoeLayer)) amphoeLayer.addTo(map);
        if (!show && map.hasLayer(amphoeLayer)) map.removeLayer(amphoeLayer);
    };
    /** สีเส้นขอบเขตตามแผนที่ฐาน: ฐานมืด/ดาวเทียมใช้เส้นอ่อน · ฐานสว่าง/ภูมิประเทศใช้เส้นเข้ม */
    const boundsColors = () => ['light', 'topo'].includes(document.body.dataset.base)
        ? { line: '#475569', country: '#0f172a' } : { line: '#cbd5e1', country: '#f8fafc' };
    const restyleBounds = () => {
        const c = boundsColors();
        for (const group of [boundsLayer, amphoeLayer]) {
            if (group) group.eachLayer(l => l.setStyle({ color: l.options._kind === 'country' ? c.country : c.line }));
        }
    };
    /** เส้นจังหวัดทั้งประเทศ + เส้นอำเภอ (เฉพาะรอบกรุงเทพฯ–ภาคกลางตอนล่าง และเมื่อซูมถึงระดับจังหวัด) — ไม่รับคลิก */
    M.setBounds = data => {
        if (boundsLayer) { map.removeLayer(boundsLayer); boundsLayer = null; }
        if (amphoeLayer) { map.removeLayer(amphoeLayer); amphoeLayer = null; map.off('zoomend', syncAmphoe); }
        if (!data) return;
        const line = { renderer: boundsCanvas, pane: 'bounds', interactive: false, fill: false };
        const c = boundsColors();
        boundsLayer = L.layerGroup([
            ...data.provinces.map(p => L.polygon(p.rings, { ...line, color: c.line, weight: 1.3, opacity: 0.6, _kind: 'line' })),
            // เส้นเขตประเทศ (ชายแดนและชายฝั่ง) หนากว่าเส้นจังหวัด
            ...(data.country || []).map(ring => L.polygon([ring], { ...line, color: c.country, weight: 2.4, opacity: 0.85, _kind: 'country' }))
        ], { attribution: BOUNDS_CREDIT }).addTo(map);
        amphoeLayer = L.layerGroup(data.amphoe.map(a => L.polygon(a.rings, { ...line, color: c.line, weight: 0.8, opacity: 0.45, dashArray: '3 4', _kind: 'line' })));
        map.on('zoomend', syncAmphoe);
        syncAmphoe();
    };
    /** เน้นเส้นขอบของจังหวัดที่เลือกในช่อง "พื้นที่" */
    M.setAreaOutline = (data, names) => {
        if (outlineLayer) { map.removeLayer(outlineLayer); outlineLayer = null; }
        if (!data || !names || !names.length) return;
        outlineLayer = L.layerGroup(data.provinces.filter(p => names.includes(p.name))
            .map(p => L.polygon(p.rings, { renderer: boundsCanvas, pane: 'bounds', interactive: false, color: '#38bdf8', weight: 2.2, opacity: 0.9, fillColor: '#38bdf8', fillOpacity: 0.04 })), { attribution: BOUNDS_CREDIT }).addTo(map);
    };

    /* ---------------- คลอง กทม.: ระดับน้ำ + แนวโน้ม (POPNIX Flood) ---------------- */
    M.setCanals = items => {
        if (canalLayer) { map.removeLayer(canalLayer); canalLayer = null; }
        if (!items) return;
        canalLayer = L.layerGroup([], { attribution: 'คลอง/ฝน กทม.: สนน. กทม. ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a>' });
        const radius = { crit: 7.5, warn: 6.5, ok: 5, unk: 4.5, none: 3 };
        // จุดวัดบางจุดของต้นทางไม่มีพิกัด — วาดไม่ได้ (ยังอยู่ในรายการของแผงระดับน้ำ)
        for (const st of items.filter(H.hasLL).sort((a, b) => H.CANAL[H.canalLevel(a)].rank - H.CANAL[H.canalLevel(b)].rank)) {
            const level = H.canalLevel(st), lv = H.CANAL[level];
            const rising = level !== 'none' && st.trend === 'up';
            // วงขาวหนา = น้ำกำลังขึ้น (เทียบ 1 ชม.ก่อน)
            const m = L.circleMarker([st.lat, st.lng], { renderer: canvas, pane: 'stations', radius: radius[level] || 3,
                color: rising ? '#ffffff' : (level === 'none' ? '#334155' : '#0b1220'), weight: rising ? 2.2 : 1, fillColor: lv.color, fillOpacity: level === 'none' ? 0.45 : 0.95 });
            const delta = st.delta != null && st.trend && st.trend !== 'flat' ? ` · ${st.trend === 'up' ? '▲' : '▼'} ${Math.abs(st.delta * 100).toFixed(0)} ซม./ชม.` : '';
            m.bindTooltip(`<strong>${H.esc(st.name)}</strong><br>${st.online === false ? 'ไม่ส่งค่าเกิน 3 ชม.' : lv.th + (st.wl != null ? ' · ' + st.wl.toFixed(2) + ' ม.รทก.' : '') + delta}`, { direction: 'top', offset: [0, -4], className: 'hub-tip' });
            m.on('click', e => { L.DomEvent.stopPropagation(e); H.emit('map:clickCanal', st); });
            canalLayer.addLayer(m);
        }
        canalLayer.addTo(map);
    };

    /* ---------------- ฝนสะสมรายสถานี (POPNIX Flood: กทม. สสน. อต. ทน.) ---------------- */
    // ช่วงสีตามเกณฑ์ปริมาณฝน 24 ชม. ของกรมอุตุนิยมวิทยา (มม.)
    M.RAIN_STEPS = [
        { max: 0, th: 'ไม่มีฝน', color: '#64748b' },
        { max: 10, th: 'เล็กน้อย', range: '0.1–10', color: '#7dd3fc' },
        { max: 35, th: 'ปานกลาง', range: '10–35', color: '#3b82f6' },
        { max: 90, th: 'หนัก', range: '35–90', color: '#f59e0b' },
        { max: Infinity, th: 'หนักมาก', range: '>90', color: '#ef4444' }
    ];
    M.rainClass = mm => mm == null ? null : M.RAIN_STEPS.find(st => mm <= st.max);
    /**
     * สถานีวัดฝนทั่วประเทศ (~4,700 สถานี) — วาดเท่าที่จำเป็นตามระดับซูม:
     *   สถานีที่วัดฝนได้: จุดสีตามเกณฑ์ ทุกระดับซูม (ขอบสว่าง · ฝนหนักขึ้นไปมีวงเรืองรอบจุด ให้เด่นตอนซูมออก)
     *   ป้ายตัวเลข: ซูมไกลกว่าระดับภาค = เฉพาะสถานีฝนมากสุดในจอไม่เกิน 14 ป้าย · ซูมใกล้ = ไม่เกิน 90 ป้าย — ป้ายไม่ทับกัน (เว้นระยะบนจอ)
     *   สถานีที่ไม่มีฝน: จุดเทาเล็ก เฉพาะในจอ เมื่อซูมถึงระดับจังหวัด
     */
    const GAUGE_R = [3, 4, 5.5, 7, 8.5];   // รัศมีจุดตามช่วงฝน (ไม่มีฝน → หนักมาก)
    let gaugeWet = [], gaugeDry = [], gaugePeriod = 'r24h', gaugeView = null;
    const gaugeClick = st => e => { if (e.originalEvent) L.DomEvent.stopPropagation(e); H.emit('map:clickGauge', st); };
    function drawGaugeView() {
        if (!gaugeView) return;
        gaugeView.clearLayers();
        const z = map.getZoom(), b = map.getBounds().pad(0.05);
        if (z >= (H.PERF.light ? 10 : 9)) {
            for (const st of gaugeDry) {
                if (!b.contains([st.lat, st.lng])) continue;
                gaugeView.addLayer(L.circleMarker([st.lat, st.lng], { renderer: canvas, pane: 'stations', radius: 3, color: '#334155', weight: 1, fillColor: M.RAIN_STEPS[0].color, fillOpacity: 0.5 }).on('click', gaugeClick(st)));
            }
        }
        // ป้ายตัวเลข: ซูมไกลแสดงเฉพาะสถานีฝนมากที่สุดในจอ (≥ 1 มม.) · ป้ายห่างกันอย่างน้อย gap พิกเซลบนจอ ไม่ทับกัน
        const near = z >= (H.PERF.light ? 9 : 8), far = !near;
        const max = far ? (H.PERF.light ? 8 : 14) : (H.PERF.light ? 40 : 90), gap = far ? 46 : 32, placed = [];
        for (const st of gaugeWet) {            // เรียงจากฝนมากไปน้อยแล้ว
            const mm = st[gaugePeriod];
            if (far && mm < 1) break;
            if (!b.contains([st.lat, st.lng])) continue;
            const pt = map.latLngToContainerPoint([st.lat, st.lng]);
            if (placed.some(q => Math.abs(q.x - pt.x) < gap && Math.abs(q.y - pt.y) < gap)) continue;
            placed.push(pt);
            const cls = M.rainClass(mm);
            gaugeView.addLayer(L.marker([st.lat, st.lng], { pane: 'reports', zIndexOffset: 400 + Math.round(mm), keyboard: false, title: `${st.name || 'สถานีวัดฝน'} ${mm} มม.`,
                icon: L.divIcon({ className: 'sensor-wrap', html: `<span class="rain-pin${far ? ' far' : ''}" style="--c:${cls.color}">${mm >= 10 ? Math.round(mm) : mm.toFixed(1)}<small>มม.</small></span>`, iconSize: [34, 34], iconAnchor: [17, 17] }) }).on('click', gaugeClick(st)));
            if (placed.length >= max) break;
        }
    }
    M.setGauges = (items, period) => {
        if (gaugeLayer) { map.removeLayer(gaugeLayer); gaugeLayer = null; gaugeView = null; map.off('moveend', drawGaugeView); }
        if (!items) return;
        gaugePeriod = period;
        const valid = items.filter(st => H.hasLL(st) && st[period] != null);   // ไม่มีค่าในช่วงนี้ — ไม่วาด (ไม่ใช่ 0)
        gaugeWet = valid.filter(st => st[period] > 0).sort((a, b) => b[period] - a[period]);
        gaugeDry = valid.filter(st => !(st[period] > 0));
        gaugeView = L.layerGroup();
        gaugeLayer = L.layerGroup([gaugeView], { attribution: 'ฝน: <a href="https://www.thaiwater.net/" target="_blank" rel="noopener">คลังข้อมูลน้ำแห่งชาติ</a> · กทม. ผ่าน <a href="https://flood.pop.in.th/" target="_blank" rel="noopener">POPNIX Flood</a>' });
        for (let i = gaugeWet.length - 1; i >= 0; i--) {   // ฝนมากวาดทีหลัง จึงอยู่บนสุด
            const st = gaugeWet[i], cls = M.rainClass(st[period]), k = M.RAIN_STEPS.indexOf(cls);
            // ฝนหนักขึ้นไป: วงเรืองโปร่งใสรอบจุด เห็นได้แม้ซูมออกทั้งประเทศ (ไม่รับการคลิก)
            if (k >= 3) gaugeLayer.addLayer(L.circleMarker([st.lat, st.lng], { renderer: canvas, pane: 'stations', interactive: false, radius: GAUGE_R[k] + (k === 4 ? 9 : 6), stroke: false, fillColor: cls.color, fillOpacity: k === 4 ? 0.3 : 0.22 }));
            gaugeLayer.addLayer(L.circleMarker([st.lat, st.lng], { renderer: canvas, pane: 'stations', radius: GAUGE_R[k], color: k >= 2 ? '#f8fafc' : '#0b1220', weight: k >= 2 ? 1.4 : 1, opacity: 0.95, fillColor: cls.color, fillOpacity: 0.95 }).on('click', gaugeClick(st)));
        }
        gaugeLayer.addTo(map);
        map.on('moveend', drawGaugeView);
        drawGaugeView();
    };

    /* ---------------- พื้นที่ที่ AI พาไป: ขีดขอบ ป้ายชื่อ และวงคลื่นที่จุดมีน้ำ ---------------- */
    /**
     * f = { label, level, bbox:[s,w,n,e], rings?, points?: [{lat,lng,kind,level,cm}] }
     * บินไปให้ทั้งพื้นที่อยู่ในส่วนของแผนที่ที่ไม่ถูกแผงบัง · ไม่มีรูปขอบเขต (ถนน/คลอง/ย่าน) จะขีดกรอบประแทน
     */
    M.setFocusArea = (f, { fly = true } = {}) => {
        if (focusLayer) { map.removeLayer(focusLayer); focusLayer = null; }
        if (!f || !f.bbox) return;
        const [s, w, n, e] = f.bbox;
        const bounds = L.latLngBounds([s, w], [n, e]);
        const color = { 'วิกฤต': '#f87171', 'เฝ้าระวัง': '#fbbf24', 'ปกติ': '#4ade80' }[f.level] || '#7dd3fc';
        focusLayer = L.layerGroup();
        const shape = f.rings && f.rings.length
            ? L.polygon(f.rings.map(r => [r]), { color, weight: 3, opacity: 0.95, fillColor: color, fillOpacity: 0.07, interactive: false, className: 'focus-outline' })
            : L.rectangle(bounds, { color, weight: 2.5, opacity: 0.95, dashArray: '8 7', fillColor: color, fillOpacity: 0.05, interactive: false, className: 'focus-outline' });
        focusLayer.addLayer(shape);
        focusLayer.addLayer(L.marker([n, (w + e) / 2], { interactive: false, keyboard: false, zIndexOffset: 900,
            icon: L.divIcon({ className: 'focus-label-wrap', html: `<span class="focus-label" style="--c:${color}">${H.esc(f.label)}</span>`, iconSize: [0, 0], iconAnchor: [0, 14] }) }));
        // วงคลื่นที่จุดมีน้ำ: เซนเซอร์ถนนที่วัดได้ และจุดวัดคลองที่ถึงระดับวิกฤต (ไม่เกิน 30 จุด)
        const wet = (f.points || []).filter(p => (p.kind === 'road' && p.cm > 0) || (p.kind === 'canal' && p.level === 'crit')).slice(0, 30);
        for (const p of wet) {
            focusLayer.addLayer(L.marker([p.lat, p.lng], { interactive: false, keyboard: false, zIndexOffset: -200,
                icon: L.divIcon({ className: 'ripple-wrap', html: `<span class="ripple" style="--c:${p.kind === 'road' ? '#38bdf8' : '#f87171'}"></span>`, iconSize: [0, 0] }) }));
        }
        focusLayer.addTo(map);
        if (fly) {
            map.flyToBounds(bounds, { paddingTopLeft: [insets.left + 36, insets.top + 44], paddingBottomRight: [insets.right + 36, insets.bottom + 36], maxZoom: 15, duration: 1.2 });
        }
    };
    M.clearFocusArea = () => M.setFocusArea(null);

    /* ---------------- Heat map (ความหนาแน่นของจุด) ---------------- */
    M.setHeat = async points => {
        if (heatLayer) { map.removeLayer(heatLayer); heatLayer = null; }
        if (!points) return;
        if (!L.heatLayer) {
            heatLoading = heatLoading || new Promise((resolve, reject) => {
                const sc = document.createElement('script');
                sc.src = 'https://cdn.jsdelivr.net/npm/leaflet.heat@0.2.0/dist/leaflet-heat.js';
                sc.onload = resolve; sc.onerror = () => { heatLoading = null; reject(new Error('leaflet.heat')); };
                document.head.appendChild(sc);
            });
            await heatLoading;
        }
        heatLayer = L.heatLayer(points, { radius: 22, blur: 18, maxZoom: 15, minOpacity: 0.35, gradient: { 0.25: '#38bdf8', 0.5: '#facc15', 0.75: '#f97316', 1: '#ef4444' } }).addTo(map);
    };

    /* ---------------- พายุหมุนเขตร้อน (GDACS) ---------------- */
    M.setCyclones = storms => {
        if (cycloneLayer) { map.removeLayer(cycloneLayer); cycloneLayer = null; }
        if (!storms) return;
        cycloneLayer = L.layerGroup();
        // พายุที่ข้ามเส้นแบ่งวัน (ลองจิจูด 180/-180): ต่อลองจิจูดให้ต่อเนื่องจากจุดก่อนหน้า ไม่ให้เส้นลากอ้อมโลก
        // จุดแรกยึดฝั่งเดียวกับประเทศไทย (ลองจิจูด 100) เพื่อให้พายุแปซิฟิกอยู่ทางขวาของแผนที่
        const near = (lng, ref) => { while (lng - ref > 180) lng -= 360; while (lng - ref < -180) lng += 360; return lng; };
        const unwrap = (pts, start) => { let ref = start; return pts.map(([lat, lng]) => { ref = near(lng, ref); return [lat, ref]; }); };
        for (const s of storms) {
            const color = s.color || '#a855f7';
            const cur = s.current ? [s.current.lat, near(s.current.lng, 100)] : null;
            const anchor = cur ? cur[1] : 100;
            for (const ring of s.cone || []) {
                const lls = unwrap(ring.map(p => [Number(p[1]), Number(p[0])]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])), anchor);
                if (lls.length > 2) L.polygon(lls, { pane: 'weather', color, weight: 1, dashArray: '5 5', fillColor: color, fillOpacity: 0.12, interactive: false }).addTo(cycloneLayer);
            }
            // เส้นทางที่ผ่านมาเรียงจากเก่า → ปัจจุบัน จึงต่อย้อนจากตำแหน่งปัจจุบัน
            const past = unwrap((s.trackPast || []).map(p => [p.lat, p.lng]).reverse(), anchor).reverse();
            const fc = unwrap((s.trackForecast || []).map(p => [p.lat, p.lng]), anchor);
            if (past.length > 1) L.polyline(past, { pane: 'weather', color: '#e2e8f0', weight: 3, opacity: 0.9, interactive: false }).addTo(cycloneLayer);
            if (fc.length && cur) L.polyline([cur, ...fc], { pane: 'weather', color, weight: 3, dashArray: '7 7', interactive: false }).addTo(cycloneLayer);
            if (cur) {
                const m = L.marker(cur, { zIndexOffset: 1200, title: s.name,
                    icon: L.divIcon({ className: 'cyclone-wrap', html: `<span class="cyclone-pin" style="--c:${color}"><i class="fa-solid fa-hurricane"></i></span>`, iconSize: [34, 34], iconAnchor: [17, 17] }) });
                m.on('click', () => H.emit('map:clickCyclone', { storm: s, latlng: cur }));
                cycloneLayer.addLayer(m);
            }
        }
        cycloneLayer.addTo(map);
    };

    /* ---------------- ความสูงพื้นที่โดยประมาณ (AWS Terrain Tiles — ข้อมูลเปิด, รูปแบบ terrarium) ----------------
     * ความสูง (ม.) = R×256 + G + B/256 − 32768 · ต้นทางเป็นแบบจำลองระดับโลก (~30 ม./จุด คลาดเคลื่อนแนวดิ่งหลายเมตร
     * และรวมหลังคา/ยอดไม้ในเมือง) จึงใช้ดู "ที่ลุ่มเทียบกับรอบข้าง" ไม่ใช่ระดับพื้นจริงของบ้านแต่ละหลัง */
    M.ELEV_STEPS = [
        { max: 1, color: '#1e3a8a', label: '< 1' }, { max: 2, color: '#2563eb', label: '1–2' }, { max: 3, color: '#60a5fa', label: '2–3' },
        { max: 5, color: '#99f6e4', label: '3–5' }, { max: 10, color: '#fde68a', label: '5–10' }, { max: 20, color: '#f59e0b', label: '10–20' },
        { max: 50, color: '#b45309', label: '20–50' }, { max: Infinity, color: '#78350f', label: '> 50' }
    ];
    const ELEV_RGB = M.ELEV_STEPS.map(st => [1, 3, 5].map(i => parseInt(st.color.slice(i, i + 2), 16)));
    const ELEV_MAX_Z = 13;
    const terrainCache = new Map();
    const decodeElev = (r, g, b) => r * 256 + g + b / 256 - 32768;
    /** พิกเซลของ tile terrarium (แคชในหน่วยความจำไม่เกิน 300 tile) */
    function terrainTile(z, x, y) {
        const key = z + '/' + x + '/' + y;
        let p = terrainCache.get(key);
        if (!p) {
            p = new Promise((resolve, reject) => {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    const c = document.createElement('canvas'); c.width = c.height = 256;
                    const ctx = c.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0);
                    resolve(ctx.getImageData(0, 0, 256, 256).data);
                };
                img.onerror = reject;
                img.src = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
            });
            p.catch(() => terrainCache.delete(key));
            if (terrainCache.size > 300) terrainCache.delete(terrainCache.keys().next().value);
            terrainCache.set(key, p);
        }
        return p;
    }
    /** ความสูงโดยประมาณ (ม.) ณ พิกัด — null ถ้าอ่านไม่ได้ */
    M.elevationAt = async (lat, lng) => {
        try {
            const n = 2 ** ELEV_MAX_Z;
            const fx = (lng + 180) / 360 * n;
            const rad = lat * Math.PI / 180;
            const fy = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n;
            const data = await terrainTile(ELEV_MAX_Z, Math.floor(fx), Math.floor(fy));
            const px = Math.min(255, Math.floor((fx % 1) * 256)), py = Math.min(255, Math.floor((fy % 1) * 256));
            const i = (py * 256 + px) * 4;
            return decodeElev(data[i], data[i + 1], data[i + 2]);
        } catch (e) { return null; }
    };
    M.setElevation = on => {
        if (!on) { if (elevLayer) map.removeLayer(elevLayer); return; }
        if (!elevLayer) {
            const Layer = L.GridLayer.extend({
                createTile(coords, done) {
                    const tile = document.createElement('canvas');
                    tile.width = tile.height = 256;
                    // ซูมลึกกว่าความละเอียดต้นทาง: ตัดส่วนของ tile ระดับ 13 มาขยาย
                    const z = Math.min(coords.z, ELEV_MAX_Z), scale = 2 ** (coords.z - z);
                    terrainTile(z, Math.floor(coords.x / scale), Math.floor(coords.y / scale)).then(src => {
                        const ctx = tile.getContext('2d');
                        const out = ctx.createImageData(256, 256);
                        const ox = (coords.x % scale) * (256 / scale), oy = (coords.y % scale) * (256 / scale);
                        for (let y = 0; y < 256; y++) {
                            const sy = Math.floor(oy + y / scale);
                            for (let x = 0; x < 256; x++) {
                                const si = (sy * 256 + Math.floor(ox + x / scale)) * 4;
                                const h = decodeElev(src[si], src[si + 1], src[si + 2]);
                                let k = 0;
                                while (h >= M.ELEV_STEPS[k].max) k++;
                                const o = (y * 256 + x) * 4;
                                // ทะเล/ไม่มีข้อมูล (ต่ำกว่า −1.5 ม.) ปล่อยโปร่งใส — แผ่นดินทรุดริมอ่าวต่ำกว่าระดับทะเลได้ราว 1 ม. จึงไม่ตัดที่ 0
                                out.data[o] = ELEV_RGB[k][0]; out.data[o + 1] = ELEV_RGB[k][1]; out.data[o + 2] = ELEV_RGB[k][2]; out.data[o + 3] = h < -1.5 ? 0 : 255;
                            }
                        }
                        ctx.putImageData(out, 0, 0);
                        done(null, tile);
                    }).catch(err => done(err, tile));
                    return tile;
                }
            });
            elevLayer = new Layer({ updateWhenZooming: false, keepBuffer: H.PERF.keepBuffer, pane: 'risk', opacity: 0.55, minZoom: 7, maxZoom: 19, className: 'elev-tiles',
                attribution: 'ความสูงพื้นที่: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles (AWS Open Data)</a>' });
        }
        elevLayer.addTo(map);
    };

    /* ---------------- ข่าว: หนึ่งหมุดต่อหนึ่งตำแหน่ง (หลายข่าวที่จุดเดียวกันรวมเป็นตัวเลข) ---------------- */
    let newsItems = null, newsPhotoMode = null;
    /** หมุดภาพใช้ภาพขนาดเต็มของสำนักข่าว (ย่อไม่ได้) — แสดงเป็นภาพเฉพาะเมื่อซูมใกล้พอ และไม่เกินจำนวนที่อุปกรณ์รับไหว ที่เหลือเป็นหมุดไอคอน */
    const newsPhotosOn = () => map.getZoom() >= H.PERF.photoMinZoom;
    function drawNews() {
        if (newsLayer) { map.removeLayer(newsLayer); newsLayer = null; }
        if (!newsItems) return;
        newsLayer = L.layerGroup();
        newsPhotoMode = newsPhotosOn();
        const groups = new Map();
        for (const n of newsItems) {
            const k = n.lat + ',' + n.lng;
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(n);
        }
        let photos = 0;
        for (const list of groups.values()) {
            const { lat, lng, level } = list[0];
            // หมุดภาพ: ใช้ภาพของข่าวล่าสุดที่มีภาพในกลุ่ม · โหลดภาพไม่ได้ → กลับเป็นหมุดไอคอน
            const photo = newsPhotoMode && photos < H.PERF.photoPins ? list.find(n => n.img) : null;
            if (photo) photos++;
            const cls = `news-pin${level === 'province' || level === 'country' ? ' wide' : ''}${photo ? ' photo' : ''}`;
            const size = photo ? 46 : 30;
            const m = L.marker([lat, lng], { zIndexOffset: photo ? 720 : 700, title: list[0].title, keyboard: true,
                icon: L.divIcon({ className: 'news-wrap', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
                    html: `<span class="${cls}">${photo ? `<img src="${H.esc(H.thumbUrl(photo.img, 46))}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.remove('photo');this.remove()">` : ''}<i class="fa-solid fa-newspaper"></i>${list.length > 1 ? '<b>' + list.length + '</b>' : ''}</span>` }) });
            m.on('click', () => H.emit('map:clickNews', { items: list, lat, lng }));
            newsLayer.addLayer(m);
        }
        newsLayer.addTo(map);
    }
    M.setNews = items => {
        newsItems = items && items.length ? items : null;
        if (!M._newsZoomBound) { M._newsZoomBound = true; map.on('zoomend', () => { if (newsItems && newsPhotosOn() !== newsPhotoMode) drawNews(); }); }
        drawNews();
    };

    /* ---------------- จุดสถานที่/เหตุการณ์ (ศูนย์พักพิง ที่จอดรถ เหตุบนถนน) ---------------- */
    /**
     * M.setPoi(key, items, { event, minPinZoom, max, style: it => ({ color, icon, rank }) })
     * ซูมไกล: จุดสีบนผ้าใบ · ซูมถึง minPinZoom: หมุดไอคอนเฉพาะที่อยู่ในจอ (ไม่เกิน max หมุด เรียงตาม rank มากก่อน)
     * viewOnly: true = วาดเฉพาะจุดในจอทุกระดับซูม · style คืน minZoom ได้ = จุดนั้นเริ่มแสดงที่ซูมนี้
     * style.icon: 'fa-*' หรือ 'ic-*' (สัญลักษณ์ SVG ของเว็บ) · tip: it => html = ป้ายเมื่อชี้ (ทั้งจุดและหมุด)
     */
    const poi = {};
    M.setPoi = (key, items, opt = {}) => {
        const old = poi[key];
        if (old) { map.removeLayer(old.layer); map.off('moveend', old.draw); delete poi[key]; }
        if (!items) return;
        const list = items.filter(H.hasLL).map(it => ({ it, st: opt.style(it) })).sort((a, b) => (b.st.rank || 0) - (a.st.rank || 0));
        const view = L.layerGroup();
        const layer = L.layerGroup([view], { attribution: opt.attribution || '' });
        const click = it => e => { if (e.originalEvent) L.DomEvent.stopPropagation(e); H.emit(opt.event, it); };
        // style ของแต่ละจุดกำหนดเพิ่มได้: label = ข้อความแทนไอคอน · r = รัศมีจุดบนผ้าใบ · opacity · pinZoom = ซูมที่จุดนี้เริ่มเป็นหมุด (จุดสำคัญขึ้นก่อน)
        const shift = H.PERF.light ? 1 : 0, minZoom = (opt.minPinZoom || 12) + shift, max = Math.round((opt.max || 80) * (H.PERF.light ? 0.5 : 1));
        const draw = () => {
            view.clearLayers();
            const z = map.getZoom(), b = map.getBounds().pad(0.05);
            let n = 0;
            for (const { it, st } of list) {
                if (st.minZoom != null && z < st.minZoom) continue;   // จุดรองปรากฏเมื่อซูมเข้า (ชั้นที่มีหลายพันจุด)
                const ll = [it.lat, it.lng];
                const inView = b.contains(ll);
                if (inView && n < max && z >= (st.pinZoom != null ? st.pinZoom + shift : minZoom)) {
                    n++;
                    const inner = st.label != null ? `<b>${H.esc(st.label)}</b>` : H.icon(st.icon);
                    const m = L.marker(ll, { pane: 'reports', zIndexOffset: 300 + Math.round((st.rank || 0) * 10), keyboard: false, title: opt.tip ? '' : it.name || it.title || it.place || '',
                        icon: L.divIcon({ className: 'sensor-wrap', html: `<span class="poi-pin${st.strong ? ' strong' : ''}${st.label != null ? ' text' : ''}" style="--c:${st.color}">${inner}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }) }).on('click', click(it));
                    if (opt.tip) m.bindTooltip(opt.tip(it), { direction: 'top', offset: [0, -14], className: 'hub-tip' });
                    view.addLayer(m);
                } else if (inView || (z < minZoom && !opt.viewOnly)) {
                    const m = L.circleMarker(ll, { renderer: canvas, pane: 'stations', radius: st.r || (st.strong ? 5 : 4), color: '#0b1220', weight: 1, fillColor: st.color, fillOpacity: st.opacity || 0.9 }).on('click', click(it));
                    if (opt.tip) m.bindTooltip(opt.tip(it), { direction: 'top', offset: [0, -4], className: 'hub-tip' });
                    view.addLayer(m);
                }
            }
        };
        poi[key] = { layer, draw };
        layer.addTo(map);
        map.on('moveend', draw);
        draw();
    };

    /* ---------------- ช่องหกเหลี่ยมรวมจุด (จุดรวมเหตุ) ---------------- */
    const SQ3 = Math.sqrt(3);
    /**
     * M.hexBin(points, z, size) — จัดจุดลงช่องหกเหลี่ยม (ยอดชี้ขึ้น) รัศมี size พิกเซลบนกริดพิกเซลของระดับซูม z
     * กริดยึดพิกัดพิกเซลของโลก ช่องจึงไม่ขยับตอนเลื่อนแผนที่ · คืน [{ q, r, cx, cy, lat, lng, items, score }] (score = ผลรวม w)
     */
    M.hexBin = (points, z, size = 34) => {
        const cells = new Map();
        for (const p of points) {
            const pt = map.project([p.lat, p.lng], z);
            const qf = (SQ3 / 3 * pt.x - pt.y / 3) / size, rf = (2 / 3 * pt.y) / size;
            // ปัดพิกัดแบบลูกบาศก์ (q + r + s = 0) ให้ได้ช่องที่ใกล้ที่สุด
            let q = Math.round(qf), r = Math.round(rf);
            const s0 = Math.round(-qf - rf), dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s0 + qf + rf);
            if (dq > dr && dq > ds) q = -r - s0; else if (dr > ds) r = -q - s0;
            const k = q + ',' + r;
            let c = cells.get(k);
            if (!c) cells.set(k, c = { q, r, items: [], score: 0 });
            c.items.push(p);
            c.score += p.w || 1;
        }
        return [...cells.values()].map(c => {
            c.cx = size * SQ3 * (c.q + c.r / 2); c.cy = size * 1.5 * c.r;
            const ll = map.unproject([c.cx, c.cy], z);
            c.lat = ll.lat; c.lng = ll.lng;
            return c;
        });
    };
    /**
     * M.setHexes(points, { event, maxZoom, floor, attribution }) — วาดช่องหกเหลี่ยมขนาดคงที่บนจอ คำนวณใหม่ทุกครั้งที่เลื่อน/ซูม (เฉพาะจุดในจอ)
     * สีเทียบกับ max(ช่องที่หนักที่สุดในจอ, floor) · ซูมเกิน maxZoom = ซ่อน (ให้หมุดรายจุดแสดงแทน) · คลิกช่อง → H.emit(event, ช่อง)
     */
    let hexState = null;
    M.setHexes = (points, opt = {}) => {
        if (hexState) { map.removeLayer(hexState.layer); map.off('moveend', hexState.draw); hexState = null; }
        if (!points || !points.length) return;
        if (!map.getPane('hex')) map.createPane('hex').style.zIndex = 360;
        const renderer = M._hexCanvas || (M._hexCanvas = L.canvas({ pane: 'hex', padding: 0.3 }));
        const layer = L.layerGroup([], { attribution: opt.attribution || '' }).addTo(map);
        const maxZoom = opt.maxZoom != null ? opt.maxZoom : 13, size = H.PERF.light ? 40 : 34, floor = opt.floor || 5;
        const draw = () => {
            layer.clearLayers();
            const z = map.getZoom();
            if (z > maxZoom) return;
            const b = map.getBounds().pad(0.25);
            const cells = M.hexBin(points.filter(p => b.contains([p.lat, p.lng])), z, size).sort((a, b2) => b2.score - a.score);
            const top = Math.max(floor, cells.length ? cells[0].score : 0);
            cells.forEach((c, i) => {
                const t = Math.min(1, c.score / top);
                const color = t > 0.75 ? '#dc2626' : t > 0.5 ? '#f97316' : t > 0.25 ? '#f59e0b' : '#facc15';
                const corners = [];
                for (let k = 0; k < 6; k++) {
                    const a = Math.PI / 180 * (60 * k - 30);
                    corners.push(map.unproject([c.cx + (size - 1.5) * Math.cos(a), c.cy + (size - 1.5) * Math.sin(a)], z));
                }
                layer.addLayer(L.polygon(corners, { renderer, pane: 'hex', color, weight: 1.2, opacity: 0.9, fillColor: color, fillOpacity: 0.16 + 0.44 * t })
                    .on('click', e => { L.DomEvent.stopPropagation(e); H.emit(opt.event, c); }));
                if (c.items.length >= 2 && i < 90) layer.addLayer(L.marker([c.lat, c.lng], { pane: 'hex', interactive: false, keyboard: false,
                    icon: L.divIcon({ className: 'hex-label', html: `<span>${c.items.length}</span>`, iconSize: [34, 18], iconAnchor: [17, 9] }) }));
            });
        };
        hexState = { layer, draw };
        map.on('moveend', draw);
        draw();
    };

    /* ---------------- สภาพจราจร · วงคลื่นเหตุใหม่ · เส้นทางเคลื่อนไหว (แผนที่ 2 มิติ) ---------------- */
    /** ภาพสีสภาพจราจรของ Longdo (api/longdo.php?src=traffic) — stamp เปลี่ยน = ดึงภาพรอบใหม่ (ทุก 2 นาทีจาก live.js) · ต้นทางตอบ 204 = แผ่นนั้นโปร่งใส */
    let trafficLayer = null;
    M.setTrafficTiles = (on, stamp = Math.floor(Date.now() / 120000)) => {
        const url = `./api/longdo.php?src=traffic&z={z}&x={x}&y={y}&t=${stamp}`;
        if (!on) { if (trafficLayer) { map.removeLayer(trafficLayer); trafficLayer = null; } return; }
        if (trafficLayer) { trafficLayer.setUrl(url); return; }
        trafficLayer = L.tileLayer(url, { pane: 'roads', className: 'traffic-tiles', minZoom: 8, maxZoom: 19, updateWhenZooming: false, keepBuffer: H.PERF.keepBuffer, opacity: 0.9,
            attribution: 'สภาพจราจร: <a href="https://traffic.longdo.com/" target="_blank" rel="noopener">Longdo Traffic</a>' }).addTo(map);
    };

    /**
     * M.setPulses(key, items) — วงคลื่นกระจายออกจากจุดเหตุการณ์ใหม่ (items = [{ lat, lng, color }]) · ไม่รับการคลิก ไม่เกิน 12 จุด
     * ผู้ใช้ที่ตั้งค่าลดการเคลื่อนไหวเห็นเป็นวงนิ่ง (hub.css)
     */
    const pulseLayers = {};
    M.setPulses = (key, items) => {
        if (pulseLayers[key]) { map.removeLayer(pulseLayers[key]); delete pulseLayers[key]; }
        if (!items || !items.length) return;
        const group = pulseLayers[key] = L.layerGroup(items.slice(0, 12).map(it => L.marker([it.lat, it.lng], { pane: 'reports', interactive: false, keyboard: false, zIndexOffset: -100,
            icon: L.divIcon({ className: 'pulse-wrap', html: `<span class="pulse-ring" style="--c:${it.color}"></span><span class="pulse-ring late" style="--c:${it.color}"></span>`, iconSize: [16, 16], iconAnchor: [8, 8] }) })));
        group.addTo(map);
    };

    /**
     * M.setRoutes(key, routes) — เส้นทางที่มีลายวิ่งตามทิศเดินทาง (routes = [{ line: [[lat,lng],...], color, label }]) · วาดเป็น SVG เฉพาะไม่กี่เส้น
     * จุดเริ่มต้นมีวงสีเดียวกัน · ลบด้วย M.setRoutes(key, null)
     */
    const routeLayers = {};
    M.setRoutes = (key, routes) => {
        if (routeLayers[key]) { map.removeLayer(routeLayers[key]); delete routeLayers[key]; }
        if (!routes || !routes.length) return;
        const group = routeLayers[key] = L.layerGroup();
        for (const r of routes) {
            if (!r.line || r.line.length < 2) continue;
            group.addLayer(L.polyline(r.line, { pane: 'roads', color: '#0b1220', weight: 8, opacity: 0.55, interactive: false }));
            group.addLayer(L.polyline(r.line, { pane: 'roads', color: r.color, weight: 4.5, opacity: 0.95, className: 'route-flow', interactive: false }));
            group.addLayer(L.circleMarker(r.line[0], { pane: 'reports', radius: 6, color: '#0b1220', weight: 2, fillColor: r.color, fillOpacity: 1, interactive: false }));
        }
        group.addTo(map);
    };

    /**
     * M.setCascade(segments) — รถติดลามจากจุดเกิดเหตุ: segments = [[ช่วงนาที 15|30|60, ระยะจากจุดเกิดเหตุ, lat, lng, lat, lng], ...]
     * แบ่งเป็น 6 ระลอกตามระยะ (ช่วงละ 2 ระลอก) แต่ละระลอกเป็นเส้นหลายท่อนเส้นเดียว ค่อย ๆ ลากออกจากด้านที่ใกล้จุดเกิดเหตุ (hub.css .cascade-wave)
     * null = ลบ · คืนจำนวนระลอกที่วาด
     */
    let cascadeLayer = null;
    M.CASCADE = { 15: '#ef4444', 30: '#f97316', 60: '#facc15' };
    M.setCascade = segments => {
        if (cascadeLayer) { map.removeLayer(cascadeLayer); cascadeLayer = null; }
        if (!segments || !segments.length) return 0;
        cascadeLayer = L.layerGroup();
        let wave = 0;
        for (const stage of [15, 30, 60]) {
            const list = segments.filter(s => s[0] === stage);
            if (!list.length) continue;
            const cut = list[Math.floor(list.length / 2)][1];
            for (const half of [list.filter(s => s[1] < cut), list.filter(s => s[1] >= cut)]) {
                if (!half.length) continue;
                const line = L.polyline(half.map(s => [[s[2], s[3]], [s[4], s[5]]]), { pane: 'roads', color: M.CASCADE[stage], weight: stage === 15 ? 6 : stage === 30 ? 5 : 4,
                    opacity: 0.92, lineCap: 'round', className: 'cascade-wave', interactive: false });
                const delay = wave * 0.55;
                line.once('add', () => { const el = line.getElement(); if (el) el.style.animationDelay = delay + 's'; });
                cascadeLayer.addLayer(line);
                wave++;
            }
        }
        cascadeLayer.addTo(map);
        cascadeLayer.eachLayer(l => { const el = l.getElement && l.getElement(); if (el) el.parentNode.appendChild(el); });
        return wave;
    };

    /* ---------------- ชั้นข้อมูลภูมิภาค: เส้นหลายพันท่อน ช่องกริด และภาพแสงไฟกลางคืน ---------------- */
    /**
     * M.setLineGroups(key, groups) — groups = [{ lines: [[[lat, lng], ...], ...], color, weight, opacity, dash, minZoom, event, data }]
     * หนึ่งกลุ่ม = เส้นหลายท่อนในวัตถุเดียวบนผ้าใบร่วม (วาดเป็น path เดียว ไม่สร้างวัตถุต่อท่อน) · minZoom = กลุ่มนี้แสดงเมื่อซูมถึง
     */
    const lineGroups = {};
    M.setLineGroups = (key, groups, attribution = '') => {
        const old = lineGroups[key];
        if (old) { map.removeLayer(old.layer); map.off('zoomend', old.sync); delete lineGroups[key]; }
        if (!groups) return;
        const layer = L.layerGroup([], { attribution });
        const parts = groups.filter(g => g.lines && g.lines.length).map(g => {
            const line = L.polyline(g.lines, { renderer: canvas, pane: 'stations', color: g.color, weight: g.weight || 2, opacity: g.opacity || 0.85,
                dashArray: g.dash || null, lineCap: 'round', smoothFactor: 1.5, interactive: !!g.event });
            if (g.event) line.on('click', e => { L.DomEvent.stopPropagation(e); H.emit(g.event, { data: g.data, latlng: e.latlng }); });
            return { line, minZoom: g.minZoom || 0 };
        });
        const sync = () => {
            const z = map.getZoom();
            for (const p of parts) {
                const want = z >= p.minZoom;
                if (want && !layer.hasLayer(p.line)) { layer.addLayer(p.line); p.line.bringToBack(); }
                else if (!want && layer.hasLayer(p.line)) layer.removeLayer(p.line);
            }
        };
        lineGroups[key] = { layer, sync };
        layer.addTo(map);
        map.on('zoomend', sync);
        sync();
    };

    /** M.setCells(key, items, { size, event, style: it => ({ color, fill }) }) — ช่องกริดสี่เหลี่ยม (จุดกลาง lat/lng กว้าง size องศา) บนผ้าใบร่วม */
    const cellLayers = {};
    M.setCells = (key, items, opt = {}) => {
        if (cellLayers[key]) { map.removeLayer(cellLayers[key]); delete cellLayers[key]; }
        if (!items) return;
        const half = (opt.size || 0.25) / 2;
        const layer = cellLayers[key] = L.layerGroup([], { attribution: opt.attribution || '' });
        for (const it of items.slice(0, H.PERF.light ? 500 : 1500)) {
            const st = opt.style(it);
            const rect = L.rectangle([[it.lat - half, it.lng - half], [it.lat + half, it.lng + half]], { renderer: canvas, pane: 'stations', color: st.color, weight: 1, opacity: 0.9, fillColor: st.color, fillOpacity: st.fill || 0.3 });
            if (opt.event) rect.on('click', e => { L.DomEvent.stopPropagation(e); H.emit(opt.event, it); });
            layer.addLayer(rect);
        }
        layer.addTo(map);
        layer.eachLayer(l => l.bringToBack());
    };

    /** ภาพแสงไฟกลางคืน (NASA GIBS) — ภาพเป็นสีเทาบนพื้นดำ อยู่ใน pane ของตัวเองที่ผสมแบบ screen ให้พื้นดำโปร่งบนแผนที่ฐานมืด (ดู .leaflet-night-pane ใน hub.css) */
    let nightLayer = null;
    M.setNightTiles = (url, maxNativeZoom = 8) => {
        if (nightLayer) { map.removeLayer(nightLayer); nightLayer = null; }
        if (!url) return;
        if (!map.getPane('night')) map.createPane('night').style.zIndex = 320;
        nightLayer = L.tileLayer(url, { pane: 'night', updateWhenZooming: false, keepBuffer: H.PERF.keepBuffer, minZoom: 3, maxNativeZoom, maxZoom: 19, opacity: 0.9,
            attribution: 'แสงไฟกลางคืน: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> / Black Marble' }).addTo(map);
    };

    /* ---------------- ตำแหน่งผู้ใช้ ---------------- */
    M.showUser = latlng => {
        if (!userMarker) {
            userMarker = L.marker(latlng, {
                interactive: false, keyboard: false, zIndexOffset: 1800,
                icon: L.divIcon({ className: 'user-dot-wrap', html: '<span class="user-dot"></span>', iconSize: [22, 22], iconAnchor: [11, 11] })
            }).addTo(map);
        } else userMarker.setLatLng(latlng);
    };
})();
