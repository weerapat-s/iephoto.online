/**
 * Pathum Thani Smart Water Level Monitoring System
 * DWR Telemetry & Thailand Water Watch - Interactive GIS Map Engine (Leaflet.js)
 * 
 * Sources:
 * - https://telemetry.dwr.go.th/home?layerMapType=BASIN# (ระบบติดตามสถานการณ์น้ำทางไกลอัตโนมัติ กรมทรัพยากรน้ำ)
 * - 2,501 National Telemetry Stations color-coded by % ความจุลำน้ำ (River Basin Capacity)
 * - 127 National CCTV Live Cameras across all river basins in Thailand
 * - 4 Major Chao Phraya Dams & Central Flow Checkpoints (C.2 / C.13)
 */

const WaterWatchMap = (function() {
    let map = null;
    let isInitialized = false;
    let fullscreenAnchor = null;

    // Layer Groups
    let layerStations = null;
    let layerBangkok = null;
    let layerBkkRain = null;
    let layerCctv = null;
    let layerHighwayCctv = null; // Longdo Traffic Highway CCTV Layer (258 Cameras)
    let layerDams = null;
    let layerFlow = null;
    let layerRadarPulse = null;
    let layerRainViewer = null; // RainViewer Live Weather Radar Layer
    let layerGistdaFlood = null; // GISTDA 3-Day Satellite Flood MultiPolygons
    let gistdaFloodData = null;
    let damsMarkers = [];

    /**
     * RainViewer (free tier) ให้ไทล์เรดาร์ถึงเฉพาะ zoom 7 เท่านั้น
     * ถ้าปล่อยให้ Leaflet ขอ zoom 8+ ต้นทางจะตอบภาพ "Zoom Level Not Supported"
     * -> จึงกำหนด maxNativeZoom = 7 เพื่อให้ Leaflet ขยายไทล์ซูม 7 แทนการขอซูมลึก
     */
    const RAINVIEWER_MAX_NATIVE_ZOOM = 7;

    // RainViewer State & Animation Cache
    let rainviewerData = null;
    let radarFrames = [];
    let currentRadarIndex = 0;
    let isRadarPlaying = false;
    let radarPlayTimer = null;
    let radarMode = 'radar'; // 'radar', 'satellite', 'wind10', 'wind250', 'cyclones', 'none'
    let weatherOverlayOpacity = (function() {
        try {
            const saved = localStorage.getItem('tww_weather_opacity');
            return saved !== null ? Math.max(0.1, Math.min(1.0, parseFloat(saved))) : 0.70;
        } catch(e) { return 0.70; }
    })();
    let radarOpacity = weatherOverlayOpacity;

    // Multi-Layer Weather Overlays Stacking State (User can toggle individually or stack together)
    const activeWeatherLayers = {
        radar: true,
        satellite: false,
        wind10: false,
        wind250: false,
        cyclones: false
    };

    // Markers storage & lookup
    let stationMarkers = [];
    let bkkMarkers = [];
    let bkkRainMarkers = [];
    let cctvMarkers = [];
    let highwayMarkers = [];
    let stationLookup = {}; // code/id/name -> marker
    let cctvLookup = {};    // code/id -> marker
    let highwayLookup = {}; // camid -> marker

    // Data cache
    let dwrStationsData = [];
    let bkkStationsData = [];
    let bkkRainData = [];
    let dwrCctvData = [];
    let highwayCctvData = [];

    // Active status filter: 'all', 'overflow', 'high', 'normal', 'low', 'crit_low'
    let currentFilterStatus = 'all';
    let visibleLayers = {
        cctv: true,
        highway: true,
        bangkok: true,
        bkkRain: true,
        stations: true,
        dams: true,
        flow: true,
        gistdaFlood: true
    };

    // Viewport presets [lat, lng, zoom]
    const PRESETS = {
        metropolitan: { center: [13.88, 100.56], zoom: 10, name: 'กทม. และปริมณฑล' },
        nonthaburi: { center: [13.88, 100.49], zoom: 12, name: 'นนทบุรี' },
        thailand:    { center: [13.7367, 100.5232], zoom: 6,  name: 'ประเทศไทย (ทั้งระบบ)' },
        pathumthani: { center: [14.0208, 100.5303], zoom: 12, name: 'ปทุมธานี & CCTV' },
        bangkok:     { center: [13.7563, 100.5018], zoom: 11, name: 'กรุงเทพฯ ทุกเขต (304 จุด)' },
        basin:       { center: [15.2000, 100.3000], zoom: 8,  name: 'ลุ่มน้ำเจ้าพระยา' }
    };

    /**
     * Initialize Leaflet Map
     */
    function init() {
        const container = document.getElementById('twwLeafletMap');
        if (!container) return;

        if (isInitialized && map) {
            map.invalidateSize();
            return;
        }

        // Create Leaflet instance centered at Thailand Overview
        map = L.map('twwLeafletMap', {
            center: [13.88, 100.56],
            zoom: 10,
            zoomControl: false,
            scrollWheelZoom: true,
            attributionControl: true
        });

        // Add custom zoom control in top-right
        L.control.zoom({ position: 'topright' }).addTo(map);

        // 1. CARTO Basemap with Authorized API Key (Eliminates Watermark)
        const CARTO_API_KEY = 'cb1_409s_1_a6092e6235dafbc9e4e5e58b';

        // Helper: Create tile layer with automatic fallback if CARTO key is pending activation or restricted
        function createTileLayerWithFallback(primaryUrl, fallbackUrlFormatter, options) {
            const layer = L.tileLayer(primaryUrl, options);
            if (fallbackUrlFormatter) {
                layer.on('tileerror', function(e) {
                    if (e.tile && !e.tile._fallbackApplied) {
                        e.tile._fallbackApplied = true;
                        const c = e.coords;
                        e.tile.src = fallbackUrlFormatter(c.z, c.x, c.y);
                    }
                });
            }
            return layer;
        }

        // CARTO Dark Matter Basemap (with official key parameter)
        // Automatically falls back to ESRI Dark Canvas if key domain restrictions are pending
        const darkBase = createTileLayerWithFallback(
            `https://{s}.basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
            (z, x, y) => `https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`,
            {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a> | กรมทรัพยากรน้ำ DWR Telemetry',
                subdomains: 'abcd',
                maxZoom: 20
            }
        );

        // The street basemap makes roads and camera locations easier to read.

        // 2. CARTO Voyager Basemap (with official key parameter)
        // Automatically falls back to OpenStreetMap if key domain restrictions are pending
        const voyagerBase = createTileLayerWithFallback(
            `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_API_KEY}`,
            (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
            {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
                subdomains: 'abcd',
                maxZoom: 20
            }
        );

        voyagerBase.addTo(map);

        // 3. Alternative Basemaps
        const esriDarkLayer = L.tileLayer('https://services.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri, HERE, Garmin &copy; OpenStreetMap contributors | DWR Telemetry',
            maxZoom: 19
        });

        const osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19
        });

        const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri, Maxar, Earthstar Geographics',
            maxZoom: 19
        });

        const baseMaps = {
            '<span style="font-size:11px;"><i class="fa-solid fa-moon"></i> แผนที่มืด (Dark GIS - CARTO)</span>': darkBase,
            '<span style="font-size:11px;"><i class="fa-solid fa-compass"></i> แผนที่สว่าง (CARTO Voyager)</span>': voyagerBase,
            '<span style="font-size:11px;"><i class="fa-solid fa-layer-group"></i> แผนที่มืดคลีน (ESRI Dark Canvas)</span>': esriDarkLayer,
            '<span style="font-size:11px;"><i class="fa-solid fa-map"></i> แผนที่ถนน (OpenStreetMap)</span>': osmLayer,
            '<span style="font-size:11px;"><i class="fa-solid fa-satellite"></i> ภาพถ่ายดาวเทียม (Satellite)</span>': satelliteLayer
        };

        L.control.layers(baseMaps, null, { position: 'topright', collapsed: true }).addTo(map);

        // Create custom Leaflet pane for Weather Overlays (Radar, Satellite, Wind)
        // Positioned between Basemap (zIndex 200) and Stations/Vectors (zIndex 400)
        // This guarantees water stations, CCTV, and dam pins are NEVER obscured!
        map.createPane('weatherOverlayPane');
        map.getPane('weatherOverlayPane').style.zIndex = 350;

        // Initialize Layer Groups
        layerStations = L.layerGroup().addTo(map);
        layerBangkok = L.layerGroup().addTo(map);
        layerBkkRain = L.layerGroup().addTo(map);
        layerCctv = L.layerGroup().addTo(map);
        layerHighwayCctv = L.layerGroup().addTo(map);
        layerDams = L.layerGroup().addTo(map);
        layerFlow = L.layerGroup().addTo(map);
        layerRadarPulse = L.layerGroup().addTo(map);

        // Initialize GISTDA Flood Layer (MultiPolygons)
        layerGistdaFlood = L.geoJSON(null, {
            style: function() {
                return {
                    color: '#00e5ff',
                    weight: 2,
                    opacity: 0.95,
                    fillColor: '#0284c7',
                    fillOpacity: 0.45,
                    dashArray: '3, 4'
                };
            },
            onEachFeature: function(feature, layer) {
                const p = feature.properties || {};
                const areaRai = p.f_area ? (p.f_area / 1600).toLocaleString('th-TH', { maximumFractionDigits: 1 }) : '--';
                const areaSqm = p.f_area ? Math.round(p.f_area).toLocaleString() : '--';
                const province = p.pv_tn || 'ไม่ระบุ';
                const district = p.ap_tn || '-';
                const subdistrict = p.tb_tn || '-';
                const satFiles = p.file_name || 'ดาวเทียมตรวจวัด';

                layer.bindPopup(`
                    <div class="map-popup-card gistda-flood-popup">
                        <div class="popup-header" style="background: linear-gradient(135deg, #0284c7, #0369a1); color: #fff;">
                            <i class="fa-solid fa-satellite-dish"></i>
                            <div>
                                <h4 style="margin:0; font-size:14px; font-weight:700;">พื้นที่น้ำท่วมขัง (ดาวเทียม GISTDA)</h4>
                                <div style="font-size:11px; opacity:0.85;">${escapeHtml(province)} · ${escapeHtml(district)} · ${escapeHtml(subdistrict)}</div>
                            </div>
                        </div>
                        <div class="popup-body" style="padding:12px; font-size:12px;">
                            <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                                <span style="color:#94a3b8;">พื้นที่น้ำท่วม:</span>
                                <strong style="color:#00e5ff; font-size:14px;">${areaRai} ไร่</strong>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                                <span style="color:#94a3b8;">ตารางเมตร:</span>
                                <span>${areaSqm} ตร.ม.</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                                <span style="color:#94a3b8;">ดาวเทียม &amp; วันที่:</span>
                                <span style="font-size:10px; color:#cbd5e1; max-width:140px; text-align:right;">${escapeHtml(satFiles)}</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; margin-top:8px; padding-top:6px; border-top:1px solid rgba(255,255,255,0.1);">
                                <span style="color:#64748b; font-size:10px;">แหล่งข้อมูล:</span>
                                <span style="color:#38bdf8; font-size:10px;">GISTDA Open API (3 วันล่าสุด)</span>
                            </div>
                        </div>
                    </div>
                `, { maxWidth: 320, className: 'glass-leaflet-popup' });

                layer.on('mouseover', function(e) {
                    const l = e.target;
                    l.setStyle({
                        weight: 3,
                        color: '#ffffff',
                        fillColor: '#00e5ff',
                        fillOpacity: 0.7
                    });
                });
                layer.on('mouseout', function(e) {
                    layerGistdaFlood.resetStyle(e.target);
                });
            }
        }).addTo(map);

        // Setup DOM event listeners
        setupControls();

        isInitialized = true;
        console.log('[WaterWatchMap] DWR Leaflet GIS Map initialized.');

        // Load DWR stations & CCTV data
        loadDwrData();

        // Load Longdo Traffic Highway CCTV data (258 Cameras)
        loadHighwayCctvData();
        window.MetroCctvMap?.init(map);

        // Load RainViewer live weather radar
        loadRainViewerData();

        // Load GISTDA Satellite Flood Data (Features & Polygons)
        loadGistdaFloodData();

        // Load RID 35 Major Dams
        loadRidDamsData();

        // Storm Center — โมดูลดาวเทียมอินฟราเรด (Himawari-9 / NASA GIBS) + ชั้นลมเคลื่อนที่
        if (window.StormLayer && typeof window.StormLayer.init === 'function') {
            window.StormLayer.init(map);
            window.StormLayer.on('framesReady', handleStormFramesReady);
            window.StormLayer.on('error', handleStormError);
        }

        // ย่อ/ขยายแผงเรดาร์–พายุ (ใช้พื้นที่แผนที่คุ้มค่าที่สุดบนมือถือ)
        const overlay = document.getElementById('rainViewerPlayerOverlay');
        const btnCollapse = document.getElementById('btnRvCollapse');
        if (btnCollapse && !btnCollapse._hasRvListener) {
            btnCollapse._hasRvListener = true;
            btnCollapse.addEventListener('click', toggleRadarPanel);
        }
        const rvTitleGroup = document.querySelector('.rv-title-group');
        if (rvTitleGroup && !rvTitleGroup._hasRvListener) {
            rvTitleGroup._hasRvListener = true;
            rvTitleGroup.addEventListener('click', toggleRadarPanel);
        }
        if (overlay && !overlay._rvDefaultApplied) {
            overlay._rvDefaultApplied = true;
            {
                overlay.classList.add('rv-collapsed');
                syncCollapseIcon(true);
            }
        }

        // ปุ่มชิป/รายชื่อพายุในแผง ขอสลับโหมดมาที่แผนที่
        window.addEventListener('waterwatch:map-mode', (ev) => {
            const mode = ev && ev.detail ? ev.detail.mode : null;
            if (!mode) return;
            maybeExpandRadarPanel();
            if (mode !== radarMode) setRadarMode(mode);
        });

        // ตัวควบคุมเรดาร์/พายุ
        setupRainViewerUi();
        setupLayerControl();
        updateLegendForMode();
        updateZoomHint();
        refreshLayerControlActive();

        // ปรับคำแนะนำเมื่อผู้ใช้ซูมลึกกว่าระดับที่ต้นทางรองรับ (ขยายภาพอัตโนมัติ)
        map.on('zoomend', updateZoomHint);

        // โหลดข้อมูลพายุ/ชั้นลมล่วงหน้าเบื้องหลัง (ผู้ใช้กดสลับโหมดแล้วเห็นภาพทันที)
        setTimeout(() => {
            if (window.StormLayer && radarMode === 'radar') {
                window.StormLayer.load('satellite');
                window.StormLayer.load('wind10');
                window.StormLayer.load('cyclones');
            }
        }, 5000);
    }

    /**
     * บังคับให้ Leaflet คำนวณขนาดใหม่ (ใช้หลังย่อ/ขยายแผง หรือเข้า/ออกเต็มจอ)
     * โดยรอให้การซูมด้วยอนิเมชันจบก่อน
     */
    function refreshMapSize(attempt = 0) {
        if (!map) return;
        if (map._animatingZoom && attempt < 4) {
            setTimeout(() => refreshMapSize(attempt + 1), 400);
            return;
        }
        map.invalidateSize();
    }

    /**
     * Setup UI Controls (Presets, Status Filters, Layer Toggles)
     */
    function setupControls() {
        // Preset View Buttons
        document.querySelectorAll('.btn-map-preset').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const presetKey = e.currentTarget.getAttribute('data-preset');
                applyPreset(presetKey);

                document.querySelectorAll('.btn-map-preset').forEach(b => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
            });
        });

        // Map Status Filter
        const selStatus = document.getElementById('mapFilterStatus');
        if (selStatus) {
            selStatus.addEventListener('change', (e) => {
                currentFilterStatus = e.target.value;
                applyStatusFilter();
            });
        }

        // Layer Toggles
        const toggleCctv = document.getElementById('toggleLayerCctv');
        if (toggleCctv) {
            toggleCctv.addEventListener('change', (e) => {
                visibleLayers.cctv = e.target.checked;
                if (window.MetroCctvMap?.isActive()) { map.removeLayer(layerCctv); window.MetroCctvMap.refresh(); return; }
                if (e.target.checked) map.addLayer(layerCctv);
                else map.removeLayer(layerCctv);
            });
        }

        const toggleHighway = document.getElementById('toggleLayerHighwayCctv');
        if (toggleHighway) {
            toggleHighway.addEventListener('change', (e) => {
                visibleLayers.highway = e.target.checked;
                if (window.MetroCctvMap?.isActive()) { map.removeLayer(layerHighwayCctv); window.MetroCctvMap.refresh(); return; }
                if (e.target.checked) map.addLayer(layerHighwayCctv);
                else map.removeLayer(layerHighwayCctv);
            });
        }

        const toggleBangkok = document.getElementById('toggleLayerBangkok');
        if (toggleBangkok) {
            toggleBangkok.addEventListener('change', (e) => {
                visibleLayers.bangkok = e.target.checked;
                if (e.target.checked) map.addLayer(layerBangkok);
                else map.removeLayer(layerBangkok);
            });
        }

        const toggleBkkRain = document.getElementById('toggleLayerBkkRain');
        if (toggleBkkRain) {
            toggleBkkRain.addEventListener('change', (e) => {
                visibleLayers.bkkRain = e.target.checked;
                if (e.target.checked) map.addLayer(layerBkkRain);
                else map.removeLayer(layerBkkRain);
            });
        }

        // Dedicated Bangkok District Selector on Map
        const selMapBkk = document.getElementById('selMapBkkDistrict');
        if (selMapBkk) {
            selMapBkk.addEventListener('change', (e) => {
                const dist = e.target.value;
                if (dist) {
                    focusDistrict(dist);
                    // Also synchronize table filter below
                    const tableDistSel = document.getElementById('twwFilterProvince');
                    if (tableDistSel) {
                        tableDistSel.value = 'district_' + dist;
                        tableDistSel.dispatchEvent(new Event('change'));
                    }
                } else {
                    applyPreset('bangkok');
                }
            });
        }

        const toggleStations = document.getElementById('toggleLayerStations');
        if (toggleStations) {
            toggleStations.addEventListener('change', (e) => {
                visibleLayers.stations = e.target.checked;
                if (e.target.checked) map.addLayer(layerStations);
                else map.removeLayer(layerStations);
            });
        }

        // Master button: แสดงจุดวัดน้ำทั้งหมด (2,501+ จุด)
        const btnShowAll = document.getElementById('btnShowAllWaterStations');
        if (btnShowAll) {
            btnShowAll.addEventListener('click', showAllWaterStations);
        }

        // Initialize weather layer opacity control
        setupOpacityControl();

        const toggleDams = document.getElementById('toggleLayerDams');
        if (toggleDams) {
            toggleDams.addEventListener('change', (e) => {
                visibleLayers.dams = e.target.checked;
                if (e.target.checked) map.addLayer(layerDams);
                else map.removeLayer(layerDams);
            });
        }

        const toggleFlow = document.getElementById('toggleLayerFlow');
        if (toggleFlow) {
            toggleFlow.addEventListener('change', (e) => {
                visibleLayers.flow = e.target.checked;
                if (e.target.checked) map.addLayer(layerFlow);
                else map.removeLayer(layerFlow);
            });
        }

        const toggleGistdaFlood = document.getElementById('toggleLayerGistdaFlood');
        if (toggleGistdaFlood) {
            toggleGistdaFlood.addEventListener('change', (e) => {
                visibleLayers.gistdaFlood = e.target.checked;
                if (e.target.checked) map.addLayer(layerGistdaFlood);
                else map.removeLayer(layerGistdaFlood);
            });
        }

        // Floating FAB buttons
        const btnFabGistdaFlood = document.getElementById('btnFabGistdaFlood');
        if (btnFabGistdaFlood) {
            btnFabGistdaFlood.addEventListener('click', () => {
                focusGistdaFlood();
            });
        }

        const btnFabRidDams = document.getElementById('btnFabRidDams');
        if (btnFabRidDams) {
            btnFabRidDams.addEventListener('click', () => {
                focusRidDams();
            });
        }

        const btnFocusFloodMap = document.getElementById('btnFocusFloodMap');
        if (btnFocusFloodMap) {
            btnFocusFloodMap.addEventListener('click', () => {
                focusGistdaFlood();
                const mapEl = document.getElementById('twwLeafletMap');
                if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
        }

        const btnFabBangkok = document.getElementById('btnFabBangkok');
        if (btnFabBangkok) {
            btnFabBangkok.addEventListener('click', () => {
                applyPreset('bangkok');
            });
        }

        const btnFabAllCctv = document.getElementById('btnFabAllCctv');
        if (btnFabAllCctv) {
            btnFabAllCctv.addEventListener('click', () => {
                openNationalCctvModal();
            });
        }

        const btnFabResetThailand = document.getElementById('btnFabResetThailand');
        if (btnFabResetThailand) {
            btnFabResetThailand.addEventListener('click', () => {
                applyPreset('thailand');
            });
        }

        const btnFabHighwayCctv = document.getElementById('btnFabHighwayCctv');
        if (btnFabHighwayCctv) {
            btnFabHighwayCctv.addEventListener('click', () => {
                openHighwayCctvModal();
            });
        }

        const btnOpenNationalCctvModal = document.getElementById('btnOpenNationalCctvModal');
        if (btnOpenNationalCctvModal) {
            btnOpenNationalCctvModal.addEventListener('click', () => {
                openNationalCctvModal();
            });
        }

        const btnOpenHighwayCctvModal = document.getElementById('btnOpenHighwayCctvModal');
        if (btnOpenHighwayCctvModal) {
            btnOpenHighwayCctvModal.addEventListener('click', () => {
                openHighwayCctvModal();
            });
        }

        const btnNavNationalCctv = document.getElementById('btnNavNationalCctv');
        if (btnNavNationalCctv) {
            btnNavNationalCctv.addEventListener('click', () => {
                openNationalCctvModal();
            });
        }

        // Modal close buttons
        const btnCloseNat = document.getElementById('btnCloseNationalCctvModal');
        if (btnCloseNat) {
            btnCloseNat.addEventListener('click', () => {
                const m = document.getElementById('nationalCctvModal');
                if (m) m.classList.remove('active');
            });
        }

        const btnCloseHighway = document.getElementById('btnCloseHighwayCctvModal');
        if (btnCloseHighway) {
            btnCloseHighway.addEventListener('click', () => {
                const m = document.getElementById('highwayCctvModal');
                if (m) m.classList.remove('active');
            });
        }

        const btnCloseViewer = document.getElementById('btnCloseCctvViewerModal');
        if (btnCloseViewer) {
            btnCloseViewer.addEventListener('click', () => {
                const m = document.getElementById('cctvStreamModal');
                if (m) m.classList.remove('active');
                const img = document.getElementById('cctvViewerImage');
                if (img) img.src = '';
            });
        }

        // แผนที่เต็มจอ (โหมดมือถือ/แท็บเล็ต) — ใช้งานง่ายขึ้นบนจอเล็ก
        const btnFullscreen = document.getElementById('btnFabMapFullscreen');
        if (btnFullscreen) {
            btnFullscreen.addEventListener('click', toggleMapFullscreen);
        }

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && document.body.classList.contains('map-fullscreen-active') && !document.getElementById('cctvStreamModal')?.classList.contains('active')) toggleMapFullscreen();
        });
        const btnExitFullscreen = document.getElementById('btnExitMapFullscreen');
        if (btnExitFullscreen) {
            btnExitFullscreen.addEventListener('click', () => {
                const container = document.querySelector('.tww-map-container');
                if (container && container.classList.contains('map-container-fullscreen')) {
                    toggleMapFullscreen();
                }
            });
        }
    }

    /**
     * สลับโหมดแผนที่เต็มจอ (เหมาะกับโทรศัพท์ — ดูเรดาร์/พายุได้เต็มตาขึ้น)
     */
    function toggleMapFullscreen() {
        const container = document.querySelector('.tww-map-container');
        if (!container) return;

        const isFull = !container.classList.contains('map-container-fullscreen');

        if (isFull) {
            fullscreenAnchor = document.createComment('map workspace position');
            container.before(fullscreenAnchor);
            document.body.append(container);
            container.classList.add('map-container-fullscreen');
            document.body.classList.add('map-fullscreen-active');
        } else {
            container.classList.remove('map-container-fullscreen');
            document.body.classList.remove('map-fullscreen-active');
            if (fullscreenAnchor?.parentNode) fullscreenAnchor.replaceWith(container);
            fullscreenAnchor = null;
        }

        const btnFullscreen = document.getElementById('btnFabMapFullscreen');
        if (btnFullscreen) {
            btnFullscreen.innerHTML = isFull
                ? '<i class="fa-solid fa-compress"></i>'
                : '<i class="fa-solid fa-expand"></i>';
            btnFullscreen.setAttribute('title', isFull ? 'ออกจากโหมดเต็มจอ' : 'ขยายแผนที่เต็มจอ');
        }

        setTimeout(() => refreshMapSize(), 260);
    }

    /**
     * Apply Camera Viewport Preset
     */
    function applyPreset(presetKey) {
        if (!map || !PRESETS[presetKey]) return;
        document.querySelectorAll('.btn-map-preset').forEach(button => button.classList.toggle('active', button.dataset.preset === presetKey));
        const p = PRESETS[presetKey];
        map.flyTo(p.center, p.zoom, {
            duration: 1.2,
            easeLinearity: 0.25
        });
    }

    /**
     * Load DWR Telemetry Stations (2,501), Bangkok Canal Stations (304), & CCTV Cameras (127)
     */
    async function loadDwrData() {
        try {
            // Parallel fetch DWR stations, Bangkok canal network & CCTV
            const [stnRes, bkkRes, cctvRes] = await Promise.allSettled([
                fetch('./api/waterwatch.php?endpoint=dwr_stations'),
                fetch('./api/waterwatch.php?endpoint=bangkok'),
                fetch('./api/waterwatch.php?endpoint=dwr_cctv')
            ]);

            if (stnRes.status === 'fulfilled' && stnRes.value.ok) {
                const stnJson = await stnRes.value.json();
                dwrStationsData = stnJson.stations || [];
                renderDwrStations(dwrStationsData);
            }

            if (bkkRes.status === 'fulfilled' && bkkRes.value.ok) {
                const bkkJson = await bkkRes.value.json();
                bkkStationsData = bkkJson.rows || [];
                renderBangkokStations(bkkStationsData);
            }

            if (cctvRes.status === 'fulfilled' && cctvRes.value.ok) {
                const cctvJson = await cctvRes.value.json();
                dwrCctvData = cctvJson.cameras || [];
                renderDwrCctv(dwrCctvData);
            }

            // Update badge in toolbar
            const countEl = document.getElementById('mapTotalStationsCount');
            if (countEl) {
                countEl.textContent = `เชื่อมต่อ DWR & กทม. สำเร็จ · ${dwrStationsData.length.toLocaleString()} สถานี DWR · คลอง กทม. ${bkkStationsData.length} จุด · ${dwrCctvData.length} กล้อง CCTV`;
            }
            
            // Update Dashboard KPI Summary Panels
            updateTwwKpiDashboard();
        } catch (err) {
            console.error('[WaterWatchMap] Failed to load DWR & Bangkok data:', err);
        }
    }

    function updateTwwKpiDashboard() {
        let total = 0, normal = 0, warning = 0, critical = 0;

        if (Array.isArray(dwrStationsData)) {
            dwrStationsData.forEach(st => {
                if (!st.lat || !st.lng) return;
                total++;
                const statusKey = st.statusKey || 'normal';
                if (statusKey === 'overflow' || statusKey === 'critical') {
                    critical++;
                } else if (statusKey === 'high' || statusKey === 'warning') {
                    warning++;
                } else {
                    normal++;
                }
            });
        }

        if (Array.isArray(bkkStationsData)) {
            bkkStationsData.forEach(st => {
                if (!st.lat || !st.lng) return;
                total++;
                
                const val = parseFloat(st.value) || 0;
                const warn = parseFloat(st.warningLevel) || parseFloat(st.warning) || 0;
                const crit = parseFloat(st.criticalLevel) || parseFloat(st.critical) || 0;

                if (st.statusCode === 3 || (crit > 0 && val >= crit) || st.status === 'critical') {
                    critical++;
                } else if (st.statusCode === 1 || (warn > 0 && val >= warn) || st.status === 'warning') {
                    warning++;
                } else {
                    normal++;
                }
            });
        }

        const elTotal = document.getElementById('twwKpiTotal');
        const elNormal = document.getElementById('twwKpiNormal');
        const elWarning = document.getElementById('twwKpiWarning');
        const elCritical = document.getElementById('twwKpiCritical');

        if (elTotal) elTotal.textContent = total > 0 ? total.toLocaleString() : '0';
        if (elNormal) elNormal.textContent = normal > 0 ? normal.toLocaleString() : '0';
        if (elWarning) elWarning.textContent = warning > 0 ? warning.toLocaleString() : '0';
        if (elCritical) elCritical.textContent = critical > 0 ? critical.toLocaleString() : '0';
    }

    /**
     * Render 2,501 DWR Stations color-coded by % ความจุลำน้ำ
     */
    function renderDwrStations(stations) {
        if (!layerStations) return;
        layerStations.clearLayers();
        stationMarkers = [];
        stationLookup = {};

        stations.forEach(st => {
            if (!st.lat || !st.lng) return;

            const cap = typeof st.cap === 'number' ? st.cap : null;
            const statusKey = st.statusKey || 'normal';
            let color = st.statusColor || '#007aff';
            let radius = 6.5;
            let weight = 1.5;

            if (statusKey === 'overflow') {
                radius = 9;
                weight = 2.5;
                color = '#ff3b30';
            } else if (statusKey === 'high') {
                radius = 8;
                weight = 2;
                color = '#ff9500';
            } else if (statusKey === 'normal') {
                color = '#38bdf8';
                radius = 6.5;
            } else if (statusKey === 'low') {
                color = '#34c759';
                radius = 6;
            } else if (statusKey === 'crit_low') {
                color = '#94a3b8';
                radius = 5.5;
            }

            const marker = L.circleMarker([st.lat, st.lng], {
                radius: radius,
                fillColor: color,
                color: '#ffffff',
                weight: weight,
                opacity: 0.95,
                fillOpacity: 0.88,
                pane: 'overlayPane'
            });

            marker.stationData = st;
            marker.statusCategory = statusKey;

            // Popup HTML
            marker.bindPopup(() => createStationPopupHtml(st), {
                maxWidth: 320,
                className: 'glass-leaflet-popup'
            });

            layerStations.addLayer(marker);
            stationMarkers.push(marker);

            if (st.code) {
                stationLookup[st.code] = marker;
            }
            if (st.id) {
                stationLookup[st.id] = marker;
            }
        });
    }

    /**
     * Render 127 DWR CCTV Cameras on the Map
     */
    function renderDwrCctv(cameras) {
        window.dispatchEvent(new CustomEvent('cctv:dwr', { detail: cameras }));
        if (!layerCctv) return;
        layerCctv.clearLayers();
        cctvMarkers = [];
        cctvLookup = {};

        cameras.forEach(cam => {
            if (!cam.lat || !cam.lng) return;

            const camIcon = L.divIcon({
                className: 'custom-cctv-camera-icon',
                html: `
                    <div class="map-cctv-camera-pin" title="${escapeHtml(cam.code)}: ${escapeHtml(cam.name)}">
                        <i class="fa-solid fa-video"></i>
                    </div>
                `,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            });

            const marker = L.marker([cam.lat, cam.lng], {
                icon: camIcon,
                zIndexOffset: 800
            });

            marker.cameraData = cam;
            marker.bindPopup(() => createCctvPopupHtml(cam), {
                maxWidth: 330,
                className: 'glass-leaflet-popup'
            });

            layerCctv.addLayer(marker);
            cctvMarkers.push(marker);

            if (cam.code) {
                cctvLookup[cam.code] = marker;
            }
            if (cam.id) {
                cctvLookup[cam.id] = marker;
            }
        });
    }

    /**
     * Render Longdo Traffic & Highway Department (DOH) CCTV Cameras (258 Cameras)
     */
    function renderHighwayCctv(cameras) {
        if (!layerHighwayCctv) return;
        layerHighwayCctv.clearLayers();
        highwayMarkers = [];
        highwayLookup = {};

        cameras.forEach(cam => {
            if (!cam.lat || !cam.lng) return;

            const hwIcon = L.divIcon({
                className: 'custom-highway-camera-icon',
                html: `
                    <div class="map-highway-camera-pin" title="${escapeHtml(cam.province)}: ${escapeHtml(cam.title)}">
                        <i class="fa-solid fa-road"></i>
                        <span class="hw-pin-dot"></span>
                    </div>
                `,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            });

            const marker = L.marker([cam.lat, cam.lng], {
                icon: hwIcon,
                zIndexOffset: 790
            });

            marker.cameraData = cam;
            marker.bindPopup(() => createHighwayCctvPopupHtml(cam), {
                maxWidth: 330,
                className: 'glass-leaflet-popup'
            });

            layerHighwayCctv.addLayer(marker);
            highwayMarkers.push(marker);
            highwayLookup[cam.id] = marker;
        });
    }

    /**
     * Generate HTML for Highway CCTV Popup
     */
    function createHighwayCctvPopupHtml(cam) {
        const orgColor = cam.organization === 'กรมทางหลวง' ? '#f59e0b' : '#38bdf8';
        const orgBadge = cam.organization === 'กรมทางหลวง' ? 'กรมทางหลวง DOH' : 'iTIC Traffic';

        return `
            <div class="map-popup-card">
                <div class="popup-header highway-header" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.3), rgba(217, 119, 6, 0.2)); border-bottom: 1px solid rgba(245, 158, 11, 0.4);">
                    <i class="fa-solid fa-road" style="color: #fbbf24;"></i>
                    <div>
                        <h4 style="margin: 0; font-size: 13px; font-weight: 700; color: #fff;">${escapeHtml(cam.route ? cam.route + ': ' : '')}${escapeHtml(cam.title)}</h4>
                        <span style="font-size: 11px; opacity: 0.9; color: #fde68a;">จ.${escapeHtml(cam.province || '')} · <span style="color:${orgColor}; font-weight:600;">${orgBadge}</span></span>
                    </div>
                </div>
                <div class="popup-body" style="padding: 10px;">
                    <!-- Snapshot Thumbnail -->
                    <div style="position: relative; width: 100%; aspect-ratio: 16/9; background: #070d18; border-radius: 6px; overflow: hidden; margin-bottom: 8px; display: flex; align-items: center; justify-content: center;">
                        <div class="cctv-spinner" style="position: absolute; color: #fbbf24; font-size: 13px; display: flex; align-items: center; gap: 6px; z-index: 1;">
                            <i class="fa-solid fa-circle-notch fa-spin"></i> <span style="font-size: 11px;">กำลังดึงภาพกล้องสด...</span>
                        </div>
                        <img src="./api/cctv-proxy.php?action=highway_snap&url=${encodeURIComponent(cam.imgUrl)}" alt="${escapeHtml(cam.title)}" style="width: 100%; height: 100%; object-fit: cover; position: relative; z-index: 2;" onload="const sp=this.previousElementSibling; if(sp) sp.style.display='none';" onerror="const sp=this.previousElementSibling; if(sp) sp.style.display='none'; this.onerror=null; this.src='./assets/images/cctv-offline.svg';">
                        <span class="cctv-card-status-badge" style="background: rgba(245, 158, 11, 0.85); z-index: 3;"><span class="cctv-card-badge-pulse" style="background: #10b981;"></span> ภาพจาก Longdo</span>
                        <span style="position: absolute; bottom: 4px; right: 6px; font-size: 10px; background: rgba(0,0,0,0.65); padding: 1px 5px; border-radius: 4px; color: #fff; z-index: 3;">${escapeHtml(cam.route || 'ทางหลวง')}</span>
                    </div>
                    <div class="popup-meta-grid" style="margin-bottom: 8px; font-size: 11px;">
                        <div>หน่วยงาน: <strong>${escapeHtml(cam.organization)}</strong></div>
                        <div>เส้นทาง: <strong>${escapeHtml(cam.route || '--')}</strong></div>
                        <div>พื้นที่: <strong>จ.${escapeHtml(cam.province || '--')}</strong></div>
                        <div>สถานะ: <strong>ตรวจสอบเมื่อเปิดภาพ</strong></div>
                    </div>
                    <div style="display: flex; gap: 6px;">
                        <button class="popup-action-btn" onclick="WaterWatchMap.openHighwayCctvViewerById('${escapeHtml(cam.id)}')" style="flex: 1; padding: 8px; border-radius: 6px; background: #f59e0b; color: #000; border: none; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                            <i class="fa-solid fa-circle-play"></i> เปิดดูกล้อง
                        </button>
                        <a href="https://www.google.com/maps/dir/?api=1&destination=${cam.lat},${cam.lng}" target="_blank" rel="noopener" style="padding: 8px 10px; border-radius: 6px; background: rgba(255,255,255,0.08); color: #fff; text-decoration: none; font-size: 12px; display: flex; align-items: center; justify-content: center;" title="เปิด Google Maps">
                            <i class="fa-solid fa-diamond-turn-right"></i>
                        </a>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Generate HTML for Station Popup
     */
    function createStationPopupHtml(st) {
        const cap = typeof st.cap === 'number' ? st.cap : '--';
        const wl = typeof st.wl === 'number' ? st.wl.toFixed(2) + ' ม.รทก.' : '--';
        const rf = typeof st.rf === 'number' ? st.rf.toFixed(1) + ' มม.' : '--';
        const flow = typeof st.flow === 'number' ? st.flow.toLocaleString() + ' ลบ.ม./วิ' : '--';

        const statusClass = st.statusKey || 'normal';
        const statusTh = st.statusTh || 'ปกติ';
        const color = st.statusColor || '#007aff';

        let cctvBadgeHtml = '';
        if (st.hasCctv) {
            cctvBadgeHtml = `
                <div style="margin-top: 8px; padding: 6px 10px; background: rgba(0, 220, 255, 0.15); border: 1px solid rgba(0, 220, 255, 0.4); border-radius: 6px; display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-size: 11px; color: #00dcff; font-weight: 600;"><i class="fa-solid fa-video"></i> มีกล้องวงจรปิด CCTV</span>
                    <button class="glass-btn-sm" onclick="WaterWatchMap.openCctvByCode('${escapeHtml(st.code)}')" style="font-size: 10px; padding: 2px 8px; background: #007aff; color: #fff; border: none; border-radius: 4px; cursor: pointer;">
                        ชมถ่ายทอดสด
                    </button>
                </div>
            `;
        }

        return `
            <div class="map-popup-card">
                <div class="popup-header" style="background: ${color};">
                    <i class="fa-solid fa-tower-broadcast"></i>
                    <div>
                        <h4 style="margin: 0; font-size: 13px; font-weight: 700; color: #fff;">${escapeHtml(st.code)} : ${escapeHtml(st.name)}</h4>
                        <span style="font-size: 11px; opacity: 0.9; color: #fff;">จ.${escapeHtml(st.province || '')} ${st.district ? 'อ.' + escapeHtml(st.district) : ''} · ลุ่มน้ำ${escapeHtml(st.basin || '')}</span>
                    </div>
                </div>
                <div class="popup-body">
                    <div class="popup-metric-main" style="margin-bottom: 8px;">
                        <span class="m-label">% ความจุลำน้ำ:</span>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <strong class="m-val" style="color: ${color}; font-size: 20px;">${cap}%</strong>
                            <span style="background: ${color}; color: #fff; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">${statusTh}</span>
                        </div>
                    </div>
                    <div class="popup-meta-grid">
                        <div>ระดับน้ำ: <strong>${wl}</strong></div>
                        <div>อัตราการไหล: <strong>${flow}</strong></div>
                        <div>ฝนสะสม 24 ชม.: <strong>${rf}</strong></div>
                        <div>พิกัด: <strong>${st.lat ? st.lat.toFixed(4) : '--'}, ${st.lng ? st.lng.toFixed(4) : '--'}</strong></div>
                    </div>
                    ${cctvBadgeHtml}
                    <div class="popup-footer-source" style="margin-top: 8px;">
                        ระบบติดตามสถานการณ์น้ำทางไกลอัตโนมัติ กรมทรัพยากรน้ำ (DWR)
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Generate HTML for CCTV Camera Popup
     */
    function createCctvPopupHtml(cam) {
        const snapUrl = `./api/cctv-proxy.php?action=snapshot&stnId=${encodeURIComponent(cam.id)}&code=${encodeURIComponent(cam.code || '')}&t=${Date.now()}`;
        const cap = typeof cam.cap === 'number' ? cam.cap + '%' : '--';
        const wl = typeof cam.wl === 'number' ? cam.wl.toFixed(2) + ' ม.รทก.' : '--';

        return `
            <div class="map-popup-card">
                <div class="popup-header cctv-header">
                    <i class="fa-solid fa-video"></i>
                    <div>
                        <h4 style="margin: 0; font-size: 13px; font-weight: 700; color: #fff;">${escapeHtml(cam.code)}: ${escapeHtml(cam.name)}</h4>
                        <span style="font-size: 11px; opacity: 0.9; color: #fff;">จ.${escapeHtml(cam.province || '')} · ${escapeHtml(cam.project || '')}</span>
                    </div>
                </div>
                <div class="popup-body" style="padding: 10px;">
                    <!-- Snapshot Thumbnail with Spinner & Reliable Fallback -->
                    <div class="cctv-preview-box" style="position: relative; width: 100%; aspect-ratio: 16/9; background: #070d18; border-radius: 6px; overflow: hidden; margin-bottom: 8px; display: flex; align-items: center; justify-content: center;">
                        <div class="cctv-spinner" style="position: absolute; color: #38bdf8; font-size: 13px; display: flex; align-items: center; gap: 6px; z-index: 1;">
                            <i class="fa-solid fa-circle-notch fa-spin"></i> <span style="font-size: 11px;">กำลังเชื่อมต่อภาพสด...</span>
                        </div>
                        <img src="${snapUrl}" alt="${escapeHtml(cam.name)}" style="width: 100%; height: 100%; object-fit: cover; position: relative; z-index: 2;" onload="const sp=this.previousElementSibling; if(sp) sp.style.display='none';" onerror="const sp=this.previousElementSibling; if(sp) sp.style.display='none'; this.onerror=null; this.src='./assets/images/cctv-offline.svg';">
                        <span class="cctv-card-status-badge" style="z-index: 3;"><span class="cctv-card-badge-pulse"></span> ภาพจากต้นทาง</span>
                    </div>
                    <div class="popup-meta-grid" style="margin-bottom: 8px;">
                        <div>% ความจุลำน้ำ: <strong>${cap}</strong></div>
                        <div>ระดับน้ำ: <strong>${wl}</strong></div>
                        <div>ลุ่มน้ำ: <strong>${escapeHtml(cam.basin || '--')}</strong></div>
                        <div>สถานะ: <strong>ตรวจสอบเมื่อเปิดภาพ</strong></div>
                    </div>
                    <button class="popup-action-btn" onclick="WaterWatchMap.openCctvViewerById('${escapeHtml(cam.id)}')" style="width: 100%; padding: 8px; border-radius: 6px; background: #007aff; color: #fff; border: none; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                        <i class="fa-solid fa-circle-play"></i> เปิดสตรีมสด / ดูภาพขยาย
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * Focus on Station and Trigger Radar Highlight Pulse
     */
    function focusStation(codeOrId, lat, lng) {
        if (!map) return;

        let targetLat = lat;
        let targetLng = lng;
        let marker = stationLookup[codeOrId] || cctvLookup[codeOrId];

        if (marker && marker.getLatLng) {
            const ll = marker.getLatLng();
            targetLat = ll.lat;
            targetLng = ll.lng;
        }

        if (!targetLat || !targetLng) return;

        // Fly smoothly to target
        map.flyTo([targetLat, targetLng], 14, {
            duration: 1.2,
            easeLinearity: 0.25
        });

        // Trigger radar animation ring
        if (layerRadarPulse) {
            layerRadarPulse.clearLayers();
            const pulseIcon = L.divIcon({
                className: 'custom-pulse-marker',
                html: `
                    <div style="position: relative; width: 60px; height: 60px; margin-left: -30px; margin-top: -30px;">
                        <div class="cctv-pulse" style="width: 60px; height: 60px; border-color: #00dcff; border-width: 3px;"></div>
                    </div>
                `,
                iconSize: [60, 60],
                iconAnchor: [30, 30]
            });
            const pulseMarker = L.marker([targetLat, targetLng], { icon: pulseIcon });
            layerRadarPulse.addLayer(pulseMarker);

            setTimeout(() => {
                if (layerRadarPulse) layerRadarPulse.removeLayer(pulseMarker);
            }, 6000);
        }

        // Open marker popup after short flight delay
        setTimeout(() => {
            if (marker && marker.openPopup) {
                marker.openPopup();
            }
        }, 1250);
    }

    /**
     * Open Live CCTV Stream Viewer Modal
     */
    function openCctvViewer(cam) {
        window.CctvViewer.open({
            id: 'dwr-' + cam.id, name: cam.code + ' · ' + cam.name, code: cam.code,
            providerName: 'กรมทรัพยากรน้ำ', province: cam.province, lat: cam.lat == null ? NaN : Number(cam.lat), lng: cam.lng == null ? NaN : Number(cam.lng),
            snapshot: './api/cctv-proxy.php?action=snapshot&code=' + encodeURIComponent(cam.code) + '&stnId=' + encodeURIComponent(cam.id),
            mjpeg: './api/cctv-proxy.php?action=stream&code=' + encodeURIComponent(cam.code) + '&stnId=' + encodeURIComponent(cam.id),
            sourceUrl: 'https://telemetry.dwr.go.th/', locate: () => locateCameraOnMap(cam.code)
        });
    }

    function openCctvViewerById(id) {
        const cam = dwrCctvData.find(c => c.id === id);
        if (cam) openCctvViewer(cam);
    }

    function openCctvByCode(code) {
        const cam = dwrCctvData.find(c => c.code === code);
        if (cam) openCctvViewer(cam);
    }

    /**
     * Open National CCTV Modal Gallery
     */
    function openNationalCctvModal() {
        const modal = document.getElementById('nationalCctvModal');
        if (!modal) return;

        renderCctvGallery(dwrCctvData);
        populateBasinAndProvinceFilters();
        modal.classList.add('active');
    }

    /**
     * Render CCTV Cards inside National Modal Gallery
     */
    function renderCctvGallery(camerasList) {
        const container = document.getElementById('cctvGalleryGrid');
        const countEl = document.getElementById('cctvVisibleCount');
        if (!container) return;

        if (countEl) countEl.textContent = `${camerasList.length} กล้อง`;

        if (!camerasList.length) {
            container.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--color-text-muted);">
                    <i class="fa-solid fa-video-slash fa-2x" style="margin-bottom: 8px; display: block;"></i>
                    ไม่พบกล้องวงจรปิดตามเงื่อนไขที่ค้นหา
                </div>
            `;
            return;
        }

        container.innerHTML = camerasList.map(cam => {
            const snapUrl = `./api/cctv-proxy.php?action=snapshot&stnId=${encodeURIComponent(cam.id)}`;
            const cap = typeof cam.cap === 'number' ? cam.cap + '%' : '--';
            const statusKey = cam.statusKey || 'normal';
            let capColor = '#007aff';
            if (statusKey === 'overflow') capColor = '#ff3b30';
            else if (statusKey === 'high') capColor = '#ff9500';

            return `
                <div class="cctv-grid-card" data-code="${escapeHtml(cam.code)}">
                    <div class="cctv-card-thumb" onclick="WaterWatchMap.openCctvViewerById('${escapeHtml(cam.id)}')">
                        <img src="${snapUrl}" alt="${escapeHtml(cam.name)}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/cctv-offline.svg';">
                        <span class="cctv-card-status-badge"><span class="cctv-card-badge-pulse"></span> ภาพจากต้นทาง</span>
                        <span class="cctv-card-cap-badge" style="background: ${capColor};">${cap}</span>
                    </div>
                    <div class="cctv-card-body">
                        <div class="cctv-card-code">${escapeHtml(cam.code)}</div>
                        <h4 class="cctv-card-title">${escapeHtml(cam.name)}</h4>
                        <div class="cctv-card-meta">
                            <span><i class="fa-solid fa-location-dot"></i> จ.${escapeHtml(cam.province || '')}</span>
                            <span><i class="fa-solid fa-water"></i> ${escapeHtml(cam.basin || '')}</span>
                        </div>
                        <div class="cctv-card-actions">
                            <button class="btn-card-stream" onclick="WaterWatchMap.openCctvViewerById('${escapeHtml(cam.id)}')">
                                <i class="fa-solid fa-circle-play"></i> สตรีมสด
                            </button>
                            <button class="btn-card-map" onclick="WaterWatchMap.locateCameraOnMap('${escapeHtml(cam.code)}')">
                                <i class="fa-solid fa-map-pin"></i> แผนที่
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    /**
     * Populate Basin & Province Dropdowns
     */
    function populateBasinAndProvinceFilters() {
        const basinSel = document.getElementById('cctvFilterBasin');
        const provSel = document.getElementById('cctvFilterProvince');
        const searchInput = document.getElementById('cctvGallerySearch');

        if (basinSel && basinSel.options.length <= 1) {
            const basins = [...new Set(dwrCctvData.map(c => c.basin).filter(Boolean))].sort();
            basins.forEach(b => {
                const opt = document.createElement('option');
                opt.value = b;
                opt.textContent = `ลุ่มน้ำ ${b}`;
                basinSel.appendChild(opt);
            });
        }

        if (provSel && provSel.options.length <= 1) {
            const provs = [...new Set(dwrCctvData.map(c => c.province).filter(Boolean))].sort();
            provs.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p;
                opt.textContent = `จ. ${p}`;
                provSel.appendChild(opt);
            });
        }

        function filterCctvList() {
            const q = searchInput ? searchInput.value.trim().toLowerCase() : '';
            const b = basinSel ? basinSel.value : 'all';
            const p = provSel ? provSel.value : 'all';

            const filtered = dwrCctvData.filter(cam => {
                if (b !== 'all' && cam.basin !== b) return false;
                if (p !== 'all' && cam.province !== p) return false;
                if (q) {
                    const text = `${cam.code} ${cam.name} ${cam.nameEn} ${cam.province} ${cam.district} ${cam.basin} ${cam.project}`.toLowerCase();
                    if (!text.includes(q)) return false;
                }
                return true;
            });

            renderCctvGallery(filtered);
        }

        if (basinSel) basinSel.onchange = filterCctvList;
        if (provSel) provSel.onchange = filterCctvList;
        if (searchInput) searchInput.oninput = filterCctvList;
    }

    function locateCameraOnMap(code) {
        const modal = document.getElementById('nationalCctvModal');
        if (modal) modal.classList.remove('active');

        const cam = dwrCctvData.find(c => c.code === code);
        if (cam && cam.lat && cam.lng) {
            focusStation(code, cam.lat, cam.lng);
            document.getElementById('twwLeafletMap').scrollIntoView({ behavior: 'smooth' });
        }
    }

    /**
     * Fetch Longdo Highway CCTV Cameras Data (258 Cameras)
     */
    async function loadHighwayCctvData() {
        try {
            const res = await fetch('./api/waterwatch.php?endpoint=highway_cctv');
            if (res.ok) {
                const json = await res.json();
                highwayCctvData = json.cameras || [];
                renderHighwayCctv(highwayCctvData);
                window.dispatchEvent(new CustomEvent('cctv:highway', { detail: highwayCctvData }));

                const countEl = document.getElementById('highwayCctvCountBadge');
                if (countEl) countEl.textContent = `${highwayCctvData.length} ตัว`;

                console.log(`[WaterWatchMap] Loaded ${highwayCctvData.length} Longdo Highway CCTV cameras.`);
            }
        } catch (err) {
            console.warn('[WaterWatchMap] Failed to load Longdo Highway CCTV data:', err);
        }
    }

    /**
     * Open Live Viewer for Highway Camera
     */
    function openHighwayCctvViewer(cam) {
        const usable = url => url && !url.includes('X.X.X.X');
        window.CctvViewer.open({
            id: 'longdo-' + cam.id, name: cam.title, code: cam.code || cam.id, providerName: cam.organization || 'Longdo Traffic',
            province: cam.province, lat: cam.lat == null ? NaN : Number(cam.lat), lng: cam.lng == null ? NaN : Number(cam.lng),
            snapshot: usable(cam.imgUrl) ? './api/cctv-proxy.php?action=highway_snap&url=' + encodeURIComponent(cam.imgUrl) : '',
            mjpeg: usable(cam.vdoUrl) ? './api/cctv-proxy.php?action=highway_stream&url=' + encodeURIComponent(cam.vdoUrl) : '',
            hls: usable(cam.hlsUrl) ? './api/hls-proxy.php?url=' + encodeURIComponent(cam.hlsUrl) : '',
            sourceUrl: 'https://traffic.longdo.com/', locate: () => locateHighwayOnMap(cam.id)
        });
    }

    function openHighwayCctvViewerById(id) {
        const cam = highwayCctvData.find(c => c.id === id);
        if (cam) openHighwayCctvViewer(cam);
    }

    function locateHighwayOnMap(camId) {
        const modal = document.getElementById('highwayCctvModal');
        if (modal) modal.classList.remove('active');
        const vModal = document.getElementById('cctvStreamModal');
        if (vModal) vModal.classList.remove('active');

        const cam = highwayCctvData.find(c => c.id === camId);
        if (cam && cam.lat && cam.lng) {
            if (!map.hasLayer(layerHighwayCctv)) {
                map.addLayer(layerHighwayCctv);
                const toggle = document.getElementById('toggleLayerHighwayCctv');
                if (toggle) toggle.checked = true;
            }

            map.flyTo([cam.lat, cam.lng], 14, {
                duration: 1.2,
                easeLinearity: 0.25
            });

            if (layerRadarPulse) {
                layerRadarPulse.clearLayers();
                const pulseIcon = L.divIcon({
                    className: 'custom-pulse-marker',
                    html: `
                        <div style="position: relative; width: 60px; height: 60px; margin-left: -30px; margin-top: -30px;">
                            <div class="cctv-pulse" style="width: 60px; height: 60px; border-color: #f59e0b; border-width: 3px;"></div>
                        </div>
                    `,
                    iconSize: [60, 60],
                    iconAnchor: [30, 30]
                });
                const pulseMarker = L.marker([cam.lat, cam.lng], { icon: pulseIcon });
                layerRadarPulse.addLayer(pulseMarker);
                setTimeout(() => { if (layerRadarPulse) layerRadarPulse.removeLayer(pulseMarker); }, 6000);
            }

            setTimeout(() => {
                const marker = highwayLookup[cam.id];
                if (marker && marker.openPopup) {
                    marker.openPopup();
                }
            }, 1250);

            const mapEl = document.getElementById('twwLeafletMap');
            if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth' });
        }
    }

    /**
     * Open Highway CCTV Modal Gallery (258 Cameras)
     */
    function openHighwayCctvModal() {
        const modal = document.getElementById('highwayCctvModal');
        if (!modal) return;

        if (!highwayCctvData.length) {
            loadHighwayCctvData().then(() => {
                renderHighwayCctvGallery(highwayCctvData);
                populateHighwayFilters();
            });
        } else {
            renderHighwayCctvGallery(highwayCctvData);
            populateHighwayFilters();
        }
        modal.classList.add('active');
    }

    /**
     * Render Highway CCTV Cards inside Highway Modal Gallery
     */
    function renderHighwayCctvGallery(camerasList) {
        const container = document.getElementById('highwayCctvGalleryGrid');
        const countEl = document.getElementById('highwayVisibleCount');
        if (!container) return;

        if (countEl) countEl.textContent = `${camerasList.length} กล้อง`;

        if (!camerasList.length) {
            container.innerHTML = `
                <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: var(--color-text-muted);">
                    <i class="fa-solid fa-road-barrier fa-2x" style="margin-bottom: 8px; display: block; color: #f59e0b;"></i>
                    ไม่พบกล้องทางหลวงตามเงื่อนไขที่ค้นหา
                </div>
            `;
            return;
        }

        container.innerHTML = camerasList.map(cam => {
            const orgColor = cam.organization === 'กรมทางหลวง' ? '#f59e0b' : '#38bdf8';
            const orgBadge = cam.organization === 'กรมทางหลวง' ? 'กรมทางหลวง DOH' : 'iTIC Traffic';

            return `
                <div class="cctv-grid-card highway-card" data-id="${escapeHtml(cam.id)}">
                    <div class="cctv-card-thumb" onclick="WaterWatchMap.openHighwayCctvViewerById('${escapeHtml(cam.id)}')">
                        <img src="./api/cctv-proxy.php?action=highway_snap&url=${encodeURIComponent(cam.imgUrl)}" alt="${escapeHtml(cam.title)}" loading="lazy" onerror="this.onerror=null; this.src='./assets/images/cctv-offline.svg';">
                        <span class="cctv-card-status-badge" style="background: rgba(245, 158, 11, 0.9);"><span class="cctv-card-badge-pulse" style="background: #10b981;"></span> LIVE</span>
                        <span class="cctv-card-cap-badge" style="background: rgba(0,0,0,0.7); border: 1px solid rgba(245, 158, 11, 0.5); color: #fbbf24;">${escapeHtml(cam.route || 'ทางหลวง')}</span>
                    </div>
                    <div class="cctv-card-body">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span class="highway-badge-chip"><i class="fa-solid fa-road"></i> ${escapeHtml(cam.route || 'ทางหลวง')}</span>
                            <span style="font-size: 10px; color: ${orgColor}; font-weight: 600;">${orgBadge}</span>
                        </div>
                        <h4 class="cctv-card-title" title="${escapeHtml(cam.title)}">${escapeHtml(cam.title)}</h4>
                        <div class="cctv-card-meta">
                            <span><i class="fa-solid fa-location-dot"></i> จ.${escapeHtml(cam.province || 'ไม่ระบุ')}</span>
                            <span><i class="fa-solid fa-camera"></i> ${escapeHtml(cam.id)}</span>
                        </div>
                        <div class="cctv-card-actions">
                            <button class="btn-card-stream" onclick="WaterWatchMap.openHighwayCctvViewerById('${escapeHtml(cam.id)}')">
                                <i class="fa-solid fa-circle-play"></i> สตรีมสด
                            </button>
                            <button class="btn-card-map" onclick="WaterWatchMap.locateHighwayOnMap('${escapeHtml(cam.id)}')">
                                <i class="fa-solid fa-map-pin"></i> แผนที่
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    /**
     * Populate Province & Org Dropdowns for Highway CCTV Gallery
     */
    function populateHighwayFilters() {
        const provSel = document.getElementById('highwayFilterProvince');
        const orgSel = document.getElementById('highwayFilterOrg');
        const searchInput = document.getElementById('highwayGallerySearch');

        if (provSel && provSel.options.length <= 1) {
            const provs = [...new Set(highwayCctvData.map(c => c.province).filter(Boolean))].sort();
            provs.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p;
                opt.textContent = `จ. ${p}`;
                provSel.appendChild(opt);
            });
        }

        function filterHighwayList() {
            const q = searchInput ? searchInput.value.trim().toLowerCase() : '';
            const prov = provSel ? provSel.value : 'all';
            const org = orgSel ? orgSel.value : 'all';

            const filtered = highwayCctvData.filter(cam => {
                if (prov !== 'all' && cam.province !== prov) return false;
                if (org !== 'all' && cam.organization !== org) return false;
                if (q) {
                    const haystack = `${cam.title || ''} ${cam.rawTitle || ''} ${cam.province || ''} ${cam.route || ''} ${cam.id || ''} ${cam.organization || ''}`.toLowerCase();
                    if (!haystack.includes(q)) return false;
                }
                return true;
            });

            renderHighwayCctvGallery(filtered);
        }

        if (provSel) provSel.onchange = filterHighwayList;
        if (orgSel) orgSel.onchange = filterHighwayList;
        if (searchInput) searchInput.oninput = filterHighwayList;
    }

    /**
     * Render 304 Bangkok Canal Telemetry Stations (สำนักการระบายน้ำ กทม.)
     */
    function renderBangkokStations(stations) {
        if (!layerBangkok) return;
        layerBangkok.clearLayers();
        bkkMarkers = [];

        stations.forEach(st => {
            if (!st.lat || !st.lng) return;

            const val = typeof st.value === 'number' ? st.value : (typeof st.val === 'number' ? st.val : 0);
            const warn = typeof st.warning === 'number' ? st.warning : (typeof st.warn === 'number' ? st.warn : 0);
            const crit = typeof st.critical === 'number' ? st.critical : (typeof st.crit === 'number' ? st.crit : 0);

            let statusKey = 'normal';
            let statusTh = 'ปกติ';
            let color = '#00dcff'; // glowing cyan
            let radius = 6;
            let weight = 1.5;

            if (st.statusCode === 3 || (crit > 0 && val >= crit) || st.status === 'critical') {
                statusKey = 'critical';
                statusTh = 'วิกฤต/ล้นตลิ่ง';
                color = '#ff3b30';
                radius = 8;
                weight = 2.5;
            } else if (st.statusCode === 1 || (warn > 0 && val >= warn) || st.status === 'warning') {
                statusKey = 'warning';
                statusTh = 'เฝ้าระวัง';
                color = '#ff9500';
                radius = 7;
                weight = 2;
            }

            const marker = L.circleMarker([st.lat, st.lng], {
                radius: radius,
                fillColor: color,
                color: '#ffffff',
                weight: weight,
                opacity: 0.95,
                fillOpacity: 0.88,
                pane: 'overlayPane'
            });

            marker.stationData = st;
            marker.statusCategory = statusKey;

            // Bind Popup
            marker.bindPopup(() => createBangkokPopupHtml(st, val, warn, crit, statusTh, color), {
                maxWidth: 320,
                className: 'glass-leaflet-popup'
            });

            layerBangkok.addLayer(marker);
            bkkMarkers.push(marker);

            if (st.id) stationLookup[st.id] = marker;
            if (st.code) stationLookup[st.code] = marker;
            if (st.name) stationLookup[st.name] = marker;
            if (st.shortName) stationLookup[st.shortName] = marker;
        });
    }

    /**
     * Generate HTML for Bangkok Station Popup
     */
    function createBangkokPopupHtml(st, val, warn, crit, statusTh, color) {
        const timeStr = st.observedAt || st.time ? new Date(st.observedAt || st.time).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '--';
        const districtStr = st.district ? `เขต${escapeHtml(st.district)}` : escapeHtml(st.area || 'กรุงเทพมหานคร');
        const riverStr = escapeHtml(st.river || 'คลองระบายน้ำ กทม.');
        const codeStr = escapeHtml(st.code || 'BKK-DDS');

        const detailUrl = st.url || (st.id ? `https://weather.bangkok.go.th/water/StationDetail?id=${encodeURIComponent(st.id.replace('bkk-', ''))}` : null);
        const linkBtn = detailUrl ? `
            <a href="${detailUrl}" target="_blank" rel="noopener" style="margin-top: 8px; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 10px; background: rgba(0, 122, 255, 0.2); border: 1px solid rgba(0, 122, 255, 0.4); border-radius: 6px; color: #60a5fa; font-size: 11px; text-decoration: none; font-weight: 600;">
                <i class="fa-solid fa-arrow-up-right-from-square"></i> ดูสถานีบนระบบสำนักการระบายน้ำ กทม.
            </a>
        ` : '';

        return `
            <div class="map-popup-card">
                <div class="popup-header" style="background: ${color}; color: #fff;">
                    <i class="fa-solid fa-water"></i>
                    <div>
                        <h4 style="margin: 0; font-size: 13px; font-weight: 700; color: #fff;">${escapeHtml(st.name || st.shortName || '')}</h4>
                        <span style="font-size: 11px; opacity: 0.9; color: #fff;">${districtStr} · ${riverStr}</span>
                    </div>
                </div>
                <div class="popup-body">
                    <div class="popup-metric-main" style="margin-bottom: 8px;">
                        <span class="m-label">ระดับน้ำปัจจุบัน:</span>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <strong class="m-val" style="color: ${color}; font-size: 20px;">${val.toFixed(2)} ${escapeHtml(st.unit || 'ม.รทก.')}</strong>
                            <span style="background: ${color}; color: #fff; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">${statusTh}</span>
                        </div>
                    </div>
                    <div class="popup-meta-grid">
                        <div>เกณฑ์เตือนภัย: <strong>${warn > 0 ? warn.toFixed(2) + ' ม.' : '--'}</strong></div>
                        <div>เกณฑ์วิกฤต: <strong>${crit > 0 ? crit.toFixed(2) + ' ม.' : '--'}</strong></div>
                        <div>รหัสสถานี: <strong>${codeStr}</strong></div>
                        <div>เวลาตรวจวัด: <strong>${timeStr} น.</strong></div>
                    </div>
                    ${linkBtn}
                    <div class="popup-footer-source" style="margin-top: 8px;">
                        สำนักการระบายน้ำ กรุงเทพมหานคร (DDS BKK)
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Apply Status Filter on Station Markers (Both DWR and Bangkok)
     */
    function applyStatusFilter() {
        if (layerStations) {
            layerStations.clearLayers();
            stationMarkers.forEach(m => {
                if (currentFilterStatus === 'all' || m.statusCategory === currentFilterStatus) {
                    layerStations.addLayer(m);
                }
            });
        }
        if (layerBangkok) {
            layerBangkok.clearLayers();
            bkkMarkers.forEach(m => {
                if (currentFilterStatus === 'all' || m.statusCategory === currentFilterStatus) {
                    layerBangkok.addLayer(m);
                }
            });
        }
    }

    /**
     * Render 132 Bangkok Rain Telemetry Stations (สำนักการระบายน้ำ กทม.)
     */
    function renderBangkokRainStations(stations) {
        if (!layerBkkRain) return;
        layerBkkRain.clearLayers();
        bkkRainMarkers = [];

        if (!Array.isArray(stations)) return;

        stations.forEach(st => {
            if (!st.lat || !st.lng) return;

            const val = typeof st.val === 'number' ? st.val : (parseFloat(st.value) || 0);
            let color = '#38bdf8'; // light blue
            if (val >= 90) color = '#ef4444'; // red (heavy rain)
            else if (val >= 35) color = '#f97316'; // orange
            else if (val >= 10) color = '#eab308'; // yellow
            else if (val > 0) color = '#06b6d4'; // cyan

            const marker = L.circleMarker([st.lat, st.lng], {
                radius: 5.5,
                fillColor: color,
                color: '#ffffff',
                weight: 1.5,
                opacity: 0.95,
                fillOpacity: 0.88,
                pane: 'overlayPane'
            });

            marker.stationData = st;

            const timeStr = st.time ? new Date(st.time).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '--';
            const distStr = st.district ? `เขต${escapeHtml(st.district)}` : escapeHtml(st.area || 'กรุงเทพมหานคร');

            marker.bindPopup(`
                <div class="map-popup-card">
                    <div class="popup-header" style="background: ${color}; color: #fff;">
                        <i class="fa-solid fa-cloud-showers-heavy"></i>
                        <div>
                            <h4 style="margin: 0; font-size: 13px; font-weight: 700; color: #fff;">${escapeHtml(st.name || 'สถานีวัดน้ำฝน')}</h4>
                            <span style="font-size: 11px; opacity: 0.9; color: #fff;">${distStr}</span>
                        </div>
                    </div>
                    <div class="popup-body">
                        <div class="popup-metric-main" style="margin-bottom: 8px;">
                            <span class="m-label">ปริมาณน้ำฝนสะสม 24 ชม.:</span>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <strong class="m-val" style="color: ${color}; font-size: 20px;">${val.toFixed(1)} ${escapeHtml(st.unit || 'มม.')}</strong>
                            </div>
                        </div>
                        <div class="popup-meta-grid">
                            <div>รหัสสถานี: <strong>${escapeHtml(st.code || 'BKK-RAIN')}</strong></div>
                            <div>เวลาตรวจวัด: <strong>${timeStr} น.</strong></div>
                        </div>
                        <div class="popup-footer-source" style="margin-top: 8px;">
                            สำนักการระบายน้ำ กทม. (สถานีวัดน้ำฝนอัตโนมัติ)
                        </div>
                    </div>
                </div>
            `, { maxWidth: 300, className: 'glass-leaflet-popup' });

            layerBkkRain.addLayer(marker);
            bkkRainMarkers.push(marker);
        });
    }

    /**
     * Focus Map to specific Bangkok District (Pans/Zooms & pulses markers)
     */
    function focusDistrict(districtName) {
        if (!map || !districtName) return;
        const cleanName = districtName.replace('เขต', '').trim().toLowerCase();
        
        const matchingMarkers = bkkMarkers.filter(m => {
            const d = (m.stationData.district || '').toLowerCase();
            const a = (m.stationData.area || '').toLowerCase();
            const n = (m.stationData.name || '').toLowerCase();
            return d === cleanName || a.includes(cleanName) || n.includes(cleanName);
        });

        if (matchingMarkers.length > 0) {
            const group = L.featureGroup(matchingMarkers);
            map.fitBounds(group.getBounds(), { padding: [60, 60], maxZoom: 14 });

            const first = matchingMarkers[0].getLatLng();
            showRadarPulse(first.lat, first.lng, '#ff9500');
            setTimeout(() => {
                matchingMarkers[0].openPopup();
            }, 600);
        } else {
            applyPreset('bangkok');
        }
    }

    /**
     * Populate Map Bangkok District Selector
     */
    function populateMapDistrictDropdown(districts) {
        const sel = document.getElementById('selMapBkkDistrict');
        if (!sel || !Array.isArray(districts) || districts.length === 0) return;
        if (sel.getAttribute('data-populated') === 'true') return;

        sel.innerHTML = `
            <option value="">📍 เจาะลึกรายเขต กทม. (${districts.length} เขต)...</option>
            ${districts.map(d => `<option value="${escapeHtml(d)}">เขต${escapeHtml(d)}</option>`).join('')}
        `;
        sel.setAttribute('data-populated', 'true');
    }

    /**
     * Update Data from TWW Summary (Legacy Compatibility)
     */
    function updateData(summaryData) {
        if (!summaryData) return;
        if (summaryData.ridDams && summaryData.ridDams.dams) {
            renderDams(summaryData.ridDams.dams);
            if (summaryData.ridDams.kpis) {
                const pctEl = document.getElementById('ridDamStoragePct');
                if (pctEl) pctEl.textContent = summaryData.ridDams.kpis.percentStorage;
                const descEl = document.getElementById('ridDamStorageDesc');
                if (descEl) {
                    descEl.textContent = `${Number(summaryData.ridDams.kpis.totalVolume).toLocaleString()} / ${Number(summaryData.ridDams.kpis.totalCapacity).toLocaleString()} ล้าน ลบ.ม. (เฝ้าระวัง ${summaryData.ridDams.kpis.highRiskCount} เขื่อน)`;
                }
            }
        } else if (summaryData.dams) {
            renderDams(summaryData.dams);
        }

        if (summaryData.gistdaFlood) {
            updateGistdaFloodSummaryUI(summaryData.gistdaFlood);
        }

        if (summaryData.flow) renderRiverFlow(summaryData.flow);
        if (summaryData.mapStations || summaryData.bkkStations) {
            renderBangkokStations(summaryData.mapStations || summaryData.bkkStations);
        }
        if (summaryData.bkkRainStations) {
            renderBangkokRainStations(summaryData.bkkRainStations);
        }
        if (summaryData.bkkDistricts) {
            populateMapDistrictDropdown(summaryData.bkkDistricts);
        }
        if (summaryData.rainviewer) {
            initRainViewer(summaryData.rainviewer);
        }
    }

    /**
     * Load GISTDA Satellite Flood GeoJSON Polygons
     */
    async function loadGistdaFloodData() {
        try {
            const resp = await fetch('./api/waterwatch.php?endpoint=gistda_flood');
            const data = await resp.json();
            if (!data || !data.features) return;
            gistdaFloodData = data;
            renderGistdaFlood(data);
            if (data.summary) {
                updateGistdaFloodSummaryUI(data.summary);
            }
        } catch (err) {
            console.error('[WaterWatchMap] Failed to load GISTDA flood data:', err);
        }
    }

    function renderGistdaFlood(geoJsonData) {
        if (!layerGistdaFlood) return;
        layerGistdaFlood.clearLayers();
        layerGistdaFlood.addData(geoJsonData);
    }

    function updateGistdaFloodSummaryUI(summary) {
        if (!summary) return;
        const totalRaiEl = document.getElementById('gistdaTotalRai');
        if (totalRaiEl) totalRaiEl.textContent = Number(summary.totalRai || 0).toLocaleString('th-TH', { maximumFractionDigits: 1 });

        const totalSqKmEl = document.getElementById('gistdaTotalSqKm');
        if (totalSqKmEl) totalSqKmEl.textContent = `≈ ${Number(summary.totalSqKm || 0).toLocaleString()} ตร.กม.`;

        const totalZonesEl = document.getElementById('gistdaTotalZones');
        if (totalZonesEl) totalZonesEl.textContent = Number(summary.totalFeatures || 0).toLocaleString();

        const provCountEl = document.getElementById('gistdaProvCount');
        if (provCountEl) provCountEl.textContent = Number(summary.affectedProvincesCount || 0).toLocaleString();

        const provListEl = document.getElementById('gistdaProvList');
        if (provListEl && Array.isArray(summary.provinces)) {
            provListEl.textContent = summary.provinces.map(p => (p.province || '').replace('จ.', '')).join(', ');
        }

        const lblZonesEl = document.getElementById('lblGistdaFloodZones');
        if (lblZonesEl) lblZonesEl.textContent = `${Number(summary.totalFeatures || 0).toLocaleString()} แปลง`;

        const chipsEl = document.getElementById('gistdaProvincesChips');
        if (chipsEl && Array.isArray(summary.provinces)) {
            chipsEl.innerHTML = summary.provinces.map(p => `
                <div class="gistda-prov-chip" onclick="WaterWatchMap.focusProvince('${escapeHtml(p.province)}')">
                    <i class="fa-solid fa-location-dot" style="color:#00e5ff;"></i>
                    <strong>${escapeHtml(p.province)}</strong>
                    <span class="chip-rai">${Number(p.area_rai).toLocaleString()} ไร่</span>
                    <span style="color:#94a3b8; font-size:10px;">(${p.count} แปลง)</span>
                </div>
            `).join('');
        }
    }

    /**
     * Load RID 35 Major Dams
     */
    async function loadRidDamsData() {
        try {
            const resp = await fetch('./api/waterwatch.php?endpoint=rid_dams');
            const data = await resp.json();
            if (data && Array.isArray(data.dams) && data.dams.length > 0) {
                renderDams(data.dams);
                if (data.kpis) {
                    const pctEl = document.getElementById('ridDamStoragePct');
                    if (pctEl) pctEl.textContent = data.kpis.percentStorage;
                    const descEl = document.getElementById('ridDamStorageDesc');
                    if (descEl) {
                        descEl.textContent = `${Number(data.kpis.totalVolume).toLocaleString()} / ${Number(data.kpis.totalCapacity).toLocaleString()} ล้าน ลบ.ม. (เฝ้าระวัง ${data.kpis.highRiskCount} เขื่อน)`;
                    }
                }
            }
        } catch (err) {
            console.error('[WaterWatchMap] Failed to load RID dams:', err);
        }
    }

    /**
     * Enhanced 35 Major Dams Renderer with Status Colors, Capacity Radii, & Rich Popups
     */
    function renderDams(damsList) {
        if (!layerDams || !Array.isArray(damsList)) return;
        layerDams.clearLayers();
        damsMarkers = [];

        damsList.forEach(dam => {
            if (!dam.lat || !dam.lng) return;
            const pct = Number(dam.percent ?? dam.storage ?? dam.value ?? 0);
            
            let color = '#22c55e'; // Normal (green)
            let statusText = 'ปกติ (30-79%)';
            let statusBadge = '<span class="status-pill status-normal" style="background:rgba(34,197,94,0.18);color:#4ade80;border:1px solid rgba(34,197,94,0.35);padding:2px 8px;border-radius:12px;font-size:10px;">🟢 ปกติ</span>';
            
            if (pct >= 100) {
                color = '#ef4444'; // Overflow (red)
                statusText = 'เกินความจุ (≥100%)';
                statusBadge = '<span class="status-pill status-danger" style="background:rgba(239,68,68,0.2);color:#f87171;border:1px solid rgba(239,68,68,0.4);padding:2px 8px;border-radius:12px;font-size:10px;">🔴 เกินความจุ (วิกฤต)</span>';
            } else if (pct >= 80) {
                color = '#f97316'; // Warning (orange)
                statusText = 'เฝ้าระวังสูง (80-99%)';
                statusBadge = '<span class="status-pill status-warning" style="background:rgba(249,115,22,0.2);color:#fb923c;border:1px solid rgba(249,115,22,0.4);padding:2px 8px;border-radius:12px;font-size:10px;">🟠 เฝ้าระวังสูง</span>';
            } else if (pct >= 50) {
                color = '#eab308'; // Moderate (yellow)
                statusText = 'ปานกลาง (50-79%)';
                statusBadge = '<span class="status-pill" style="background:rgba(234,179,8,0.2);color:#facc15;border:1px solid rgba(234,179,8,0.4);padding:2px 8px;border-radius:12px;font-size:10px;">🟡 ปานกลาง</span>';
            } else if (pct < 30) {
                color = '#38bdf8'; // Low (sky blue)
                statusText = 'น้ำน้อย (<30%)';
                statusBadge = '<span class="status-pill" style="background:rgba(56,189,248,0.2);color:#38bdf8;border:1px solid rgba(56,189,248,0.4);padding:2px 8px;border-radius:12px;font-size:10px;">🔵 น้ำน้อย</span>';
            }

            const cap = Number(dam.capacity || 0);
            const radius = cap > 5000 ? 14 : (cap > 1000 ? 11 : 9);

            const marker = L.circleMarker([dam.lat, dam.lng], {
                radius: radius,
                fillColor: color,
                color: '#ffffff',
                weight: 2,
                fillOpacity: 0.9
            });

            const volFormatted = Number(dam.volume || dam.storage || 0).toLocaleString();
            const capFormatted = cap > 0 ? cap.toLocaleString() : '--';
            const inflowFormatted = Number(dam.inflow || 0).toLocaleString();
            const outflowFormatted = Number(dam.outflow || 0).toLocaleString();
            const province = dam.province ? `จ.${dam.province}` : (dam.area ? dam.area : '');
            const basin = dam.basin ? `ลุ่มน้ำ${dam.basin}` : '';

            marker.bindPopup(`
                <div class="map-popup-card dam-popup">
                    <div class="popup-header" style="background: linear-gradient(135deg, ${color}, #0f172a); color:#fff; padding:10px 14px; border-top-left-radius:10px; border-top-right-radius:10px;">
                        <i class="fa-solid fa-mountain-sun" style="font-size:18px;"></i>
                        <div>
                            <h4 style="margin:0; font-size:14px; font-weight:700;">${escapeHtml(dam.name)}</h4>
                            <div style="font-size:11px; opacity:0.85;">${escapeHtml(province)} ${basin ? '· ' + escapeHtml(basin) : ''}</div>
                        </div>
                    </div>
                    <div class="popup-body" style="padding:12px; font-size:12px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <span style="color:#94a3b8;">สถานะ:</span>
                            ${statusBadge}
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                            <span style="color:#94a3b8;">ปริมาตรน้ำปัจจุบัน:</span>
                            <strong style="color:${color}; font-size:15px;">${pct.toFixed(1)}%</strong>
                        </div>
                        <div class="dam-storage-bar-wrap" style="height:8px; background:rgba(255,255,255,0.1); border-radius:4px; overflow:hidden; margin-bottom:8px;">
                            <div style="height:100%; width:${Math.min(pct, 100)}%; background:${color}; border-radius:4px;"></div>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
                            <span style="color:#94a3b8;">ปริมาณน้ำในอ่าง:</span>
                            <span><strong>${volFormatted}</strong> / ${capFormatted} ล้าน ลบ.ม.</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
                            <span style="color:#94a3b8;">น้ำไหลลงอ่าง (Inflow):</span>
                            <span style="color:#38bdf8;"><strong>${inflowFormatted}</strong> ล้าน ลบ.ม./วัน</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:11px;">
                            <span style="color:#94a3b8;">การระบายน้ำ (Outflow):</span>
                            <span style="color:#f59e0b;"><strong>${outflowFormatted}</strong> ล้าน ลบ.ม./วัน</span>
                        </div>
                        <div style="display:flex; justify-content:space-between; padding-top:6px; border-top:1px solid rgba(255,255,255,0.1); font-size:10px;">
                            <span style="color:#64748b;">หน่วยงานกำกับดูแล:</span>
                            <span style="color:#94a3b8;">${escapeHtml(dam.owner || 'กรมชลประทาน')}</span>
                        </div>
                    </div>
                </div>
            `, { maxWidth: 320, className: 'glass-leaflet-popup' });

            layerDams.addLayer(marker);
            damsMarkers.push({ marker, dam });
        });
    }

    function focusGistdaFlood() {
        if (!layerGistdaFlood || layerGistdaFlood.getLayers().length === 0) {
            alert('ไม่พบข้อมูลพื้นที่น้ำท่วมขังดาวเทียมในขณะนี้');
            return;
        }
        if (!visibleLayers.gistdaFlood) {
            visibleLayers.gistdaFlood = true;
            const chk = document.getElementById('toggleLayerGistdaFlood');
            if (chk) chk.checked = true;
            map.addLayer(layerGistdaFlood);
        }
        const bounds = layerGistdaFlood.getBounds();
        if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [50, 50], maxZoom: 12, animate: true });
        }
    }

    function focusRidDams() {
        if (!layerDams || layerDams.getLayers().length === 0) return;
        if (!visibleLayers.dams) {
            visibleLayers.dams = true;
            const chk = document.getElementById('toggleLayerDams');
            if (chk) chk.checked = true;
            map.addLayer(layerDams);
        }
        map.fitBounds([[6.15, 98.5], [19.5, 105.5]], { padding: [30, 30], animate: true });
    }

    function focusProvince(pvName) {
        if (!pvName || !layerGistdaFlood) return;
        let matchedLayers = [];
        layerGistdaFlood.eachLayer(layer => {
            const p = layer.feature && layer.feature.properties;
            if (p && p.pv_tn && p.pv_tn.indexOf(pvName.replace('จ.', '')) !== -1) {
                matchedLayers.push(layer);
            }
        });
        if (matchedLayers.length > 0) {
            const group = L.featureGroup(matchedLayers);
            map.fitBounds(group.getBounds(), { padding: [50, 50], maxZoom: 13, animate: true });
            matchedLayers[0].openPopup();
        }
    }

    function renderRiverFlow(flowList) {
        if (!layerFlow) return;
        layerFlow.clearLayers();
        flowList.forEach(flow => {
            if (!flow.lat || !flow.lng) return;
            const marker = L.circleMarker([flow.lat, flow.lng], {
                radius: 9,
                fillColor: '#00dcff',
                color: '#fff',
                weight: 2,
                fillOpacity: 0.9
            });
            marker.bindPopup(`
                <div class="map-popup-card">
                    <div class="popup-header" style="background:#00dcff; color:#000;">
                        <i class="fa-solid fa-water"></i>
                        <div><h4>${escapeHtml(flow.name)}</h4></div>
                    </div>
                    <div class="popup-body">
                        <div>อัตราการไหล: <strong>${Number(flow.value || 0).toLocaleString()} ลบ.ม./วินาที</strong></div>
                    </div>
                </div>
            `, { maxWidth: 300, className: 'glass-leaflet-popup' });
            layerFlow.addLayer(marker);
        });
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Update Live Detected CCTV Water Level for Current Active Station
     */
    function updateCctvLevel(level, status) {
        if (!map) return;
        const currentStationCode = (window.APP_CONFIG && window.APP_CONFIG.station && window.APP_CONFIG.station.id) || 'pathumthani';
        const marker = stationLookup[currentStationCode] || stationLookup['TA100219'];
        if (marker && marker.stationData) {
            marker.stationData.wl = typeof level === 'number' ? level : marker.stationData.wl;
        }
    }

    /**
     * Focus on specific coordinates and station name (called by stations-switcher)
     */
    function focusLocation(lat, lng, name) {
        if (!map) return;
        if (Array.isArray(lat)) {
            map.flyTo(lat, Number(lng) || 12);
            return;
        }
        if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return;
        focusStation(name || '', Number(lat), Number(lng));
    }

    /**
     * ================= RAINVIEWER WEATHER RADAR & SATELLITE ENGINE =================
     * Free open weather radar and infrared cloud satellite coverage
     * Integration with animation loop, timeline scrubbing, and mobile glance syncing.
     */
    function initRainViewer(data) {
        if (!data) return;
        rainviewerData = data;
        radarFrames = data.radarFrames || [];

        // Fallback parser if raw RainViewer json was supplied
        if (!radarFrames.length && data.radar && Array.isArray(data.radar.past)) {
            const host = (data.host || 'https://tilecache.rainviewer.com').replace(/\/$/, '');
            radarFrames = data.radar.past.map(f => ({
                time: f.time,
                path: f.path,
                tileUrl: `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
                timeTh: new Date((f.time + 7 * 3600) * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }),
                dateTh: new Date((f.time + 7 * 3600) * 1000).toLocaleDateString('th-TH'),
                type: 'past'
            }));
            if (Array.isArray(data.radar.nowcast)) {
                data.radar.nowcast.forEach(f => {
                    radarFrames.push({
                        time: f.time,
                        path: f.path,
                        tileUrl: `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
                        timeTh: new Date((f.time + 7 * 3600) * 1000).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' (คาดการณ์)',
                        dateTh: new Date((f.time + 7 * 3600) * 1000).toLocaleDateString('th-TH'),
                        type: 'nowcast'
                    });
                });
            }
        }

        if (!radarFrames.length) return;

        // Default to the latest live frame (last past frame or latest prediction)
        const pastFrames = radarFrames.filter(f => f.type === 'past');
        if (pastFrames.length > 0) {
            currentRadarIndex = radarFrames.indexOf(pastFrames[pastFrames.length - 1]);
        } else {
            currentRadarIndex = radarFrames.length - 1;
        }

        if (!layerRainViewer) {
            layerRainViewer = L.tileLayer(radarFrames[currentRadarIndex].tileUrl, {
                pane: (map && map.getPane('weatherOverlayPane')) ? 'weatherOverlayPane' : 'tilePane',
                opacity: weatherOverlayOpacity,
                zIndex: 350,
                tileSize: 256,
                detectRetina: false,
                maxNativeZoom: RAINVIEWER_MAX_NATIVE_ZOOM,
                maxZoom: 19,
                updateWhenZooming: false,
                keepBuffer: 1,
                className: 'storm-tile-layer',
                attribution: 'Weather Radar &copy; <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>'
            });
            if (activeWeatherLayers.radar && map) {
                layerRainViewer.addTo(map);
            }
        } else {
            layerRainViewer.setUrl(radarFrames[currentRadarIndex].tileUrl);
            layerRainViewer.setOpacity(weatherOverlayOpacity);
        }

        setupRainViewerUi();
        updateRadarUi();
        updateMobileGlanceRain(radarFrames[currentRadarIndex]);
    }

    function setupRainViewerUi() {
        const btnPlay = document.getElementById('btnRvPlay');
        if (btnPlay && !btnPlay._hasRvListener) {
            btnPlay._hasRvListener = true;
            btnPlay.addEventListener('click', toggleRadarPlay);
        }

        const btnPrev = document.getElementById('btnRvPrev');
        if (btnPrev && !btnPrev._hasRvListener) {
            btnPrev._hasRvListener = true;
            btnPrev.addEventListener('click', () => {
                pauseRadar();
                stepRadar(-1);
            });
        }

        const btnNext = document.getElementById('btnRvNext');
        if (btnNext && !btnNext._hasRvListener) {
            btnNext._hasRvListener = true;
            btnNext.addEventListener('click', () => {
                pauseRadar();
                stepRadar(1);
            });
        }

        const slider = document.getElementById('rvScrubberSlider');
        if (slider && !slider._hasRvListener) {
            slider._hasRvListener = true;
            slider.addEventListener('input', (e) => {
                pauseRadar();
                setRadarFrame(parseInt(e.target.value, 10));
            });
        }

        setupLayerControl();

        // ย่อ/ขยายแผงควบคุม (โทรศัพท์เริ่มที่สถานะย่อ เพื่อไม่บังแผนที่)
        const overlay = document.getElementById('rainViewerPlayerOverlay');
        const btnCollapse = document.getElementById('btnRvCollapse');

        if (btnCollapse && !btnCollapse._hasRvListener) {
            btnCollapse._hasRvListener = true;
            btnCollapse.addEventListener('click', toggleRadarPanel);
        }

        const rvTitleGroup = document.querySelector('.rv-title-group');
        if (rvTitleGroup && !rvTitleGroup._hasRvListener) {
            rvTitleGroup._hasRvListener = true;
            rvTitleGroup.addEventListener('click', toggleRadarPanel);
        }

        if (overlay && !overlay._rvDefaultApplied) {
            overlay._rvDefaultApplied = true;
            {
                overlay.classList.add('rv-collapsed');
                syncCollapseIcon(true);
            }
        }
    }

    /**
     * กำหนดการคลิกสลับชั้นข้อมูลสภาพอากาศ (.btn-rv-layer)
     */
    /**
     * กำหนดการคลิกสลับชั้นข้อมูลสภาพอากาศ (.btn-rv-layer)
     * รองรับการเปิดหลายชั้นซ้อนกัน (Multi-layer Stacking) เช่น เรดาร์ + ลมพื้น
     */
    function setupLayerControl() {
        const buttons = document.querySelectorAll('.btn-rv-layer, .btn-rv-mode');
        buttons.forEach(btn => {
            if (!btn._hasLayerListener) {
                btn._hasLayerListener = true;
                btn.addEventListener('click', (e) => {
                    const targetBtn = e.currentTarget;
                    const mode = targetBtn.getAttribute('data-layer') || targetBtn.getAttribute('data-mode');
                    if (mode) {
                        toggleWeatherLayer(mode);
                    }
                });
            }
        });
        refreshLayerControlActive();
    }

    /**
     * ระบบสลับชั้นข้อมูลสภาพอากาศซ้อนทับกัน (Multi-layer Stacking System)
     * ผู้ใช้สามารถเปิด เรดาร์ฝน + ลม + ดาวเทียม + เส้นทางพายุ ซ้อนกันได้อิสระ
     * หรือกด "ปิดชั้น" (none) เพื่อปิดทุกชั้นสภาพอากาศ
     */
    function toggleWeatherLayer(layerKey) {
        if (layerKey === 'none') {
            // ปิดชั้นสภาพอากาศทั้งหมด เพื่อดูจุดวัดน้ำได้ชัดเจน 100%
            activeWeatherLayers.radar = false;
            activeWeatherLayers.satellite = false;
            activeWeatherLayers.wind10 = false;
            activeWeatherLayers.wind250 = false;
            activeWeatherLayers.cyclones = false;
            radarMode = 'none';

            if (layerRainViewer && map && map.hasLayer(layerRainViewer)) {
                map.removeLayer(layerRainViewer);
            }
            if (window.StormLayer) {
                window.StormLayer.hideAll();
            }
            pauseRadar();
            refreshLayerControlActive();
            updateRadarUi();
            updateLegendForMode();
            updateMobileGlanceRain(null);
            return;
        }

        // Toggle สถานะเปิด/ปิดของชั้นที่เลือก
        const newState = !activeWeatherLayers[layerKey];
        activeWeatherLayers[layerKey] = newState;

        // ลมผิวพื้น (wind10) กับ ลมชั้นบน (wind250) ให้สลับกันได้ระดับเดียว
        if (layerKey === 'wind10' && newState) {
            activeWeatherLayers.wind250 = false;
            if (window.StormLayer) window.StormLayer.hide('wind250');
        } else if (layerKey === 'wind250' && newState) {
            activeWeatherLayers.wind10 = false;
            if (window.StormLayer) window.StormLayer.hide('wind10');
        }

        // แสดงผลชั้นข้อมูลบน Leaflet Map
        if (layerKey === 'radar') {
            if (newState) {
                if (layerRainViewer && map) {
                    if (!map.hasLayer(layerRainViewer)) layerRainViewer.addTo(map);
                    layerRainViewer.setOpacity(weatherOverlayOpacity);
                } else {
                    loadRainViewerData();
                }
                radarMode = 'radar';
            } else {
                if (layerRainViewer && map && map.hasLayer(layerRainViewer)) {
                    map.removeLayer(layerRainViewer);
                }
            }
        } else if (window.StormLayer) {
            if (newState) {
                window.StormLayer.load(layerKey).then((payload) => {
                    if (!payload) return;
                    const frames = window.StormLayer.getFrames(layerKey) || [];
                    const defIdx = (window.StormLayer.getDefaultIndex ? window.StormLayer.getDefaultIndex(layerKey) : 0) || 0;
                    window.StormLayer.show(layerKey, Math.max(0, defIdx));
                    window.StormLayer.setOpacity(weatherOverlayOpacity);
                });
                radarMode = layerKey;
            } else {
                window.StormLayer.hide(layerKey);
            }
        }

        // กำหนด primary radarMode สำหรับคำอธิบายและตัวเลื่อนเวลา
        const anyActive = Object.keys(activeWeatherLayers).some(k => activeWeatherLayers[k]);
        if (!anyActive) {
            radarMode = 'none';
        } else if (!activeWeatherLayers[radarMode]) {
            const priority = ['cyclones', 'radar', 'wind10', 'wind250', 'satellite'];
            radarMode = priority.find(k => activeWeatherLayers[k]) || 'radar';
        }

        refreshLayerControlActive();
        updateRadarUi();
        updateLegendForMode();
        applyActiveFrame();
    }

    /**
     * ซิงค์สถานะ active บนปุ่มชั้นข้อมูลทั้งหมด และแสดงป้ายซ้อนทับ
     */
    function refreshLayerControlActive() {
        const buttons = document.querySelectorAll('.btn-rv-layer, .btn-rv-mode');
        const anyActive = Object.keys(activeWeatherLayers).some(k => activeWeatherLayers[k]);

        buttons.forEach(b => {
            const m = b.getAttribute('data-layer') || b.getAttribute('data-mode');
            if (m === 'none') {
                b.classList.toggle('active', !anyActive);
            } else if (m) {
                b.classList.toggle('active', !!activeWeatherLayers[m]);
            }
        });

        const countEl = document.getElementById('rvLayerCount');
        if (countEl) {
            const activeList = [];
            if (activeWeatherLayers.radar) activeList.push({ name: 'เรดาร์ฝน', color: '#00dcff' });
            if (activeWeatherLayers.satellite) activeList.push({ name: 'ดาวเทียม IR', color: '#c084fc' });
            if (activeWeatherLayers.wind10) activeList.push({ name: 'ลมผิวพื้น 10m', color: '#38bdf8' });
            if (activeWeatherLayers.wind250) activeList.push({ name: 'ลมชั้นบน 250hPa', color: '#fb923c' });
            if (activeWeatherLayers.cyclones) activeList.push({ name: 'เส้นทางพายุ', color: '#fbbf24' });

            if (activeList.length === 0) {
                countEl.innerHTML = `<span class="rv-hint-dot" style="background:#64748b;"></span><span class="rv-hint-title" style="color:#94a3b8;">ปิดชั้นสภาพอากาศทั้งหมด</span> <span class="rv-hint-sep">·</span> <span class="rv-hint-desc" style="color:#64748b;">แสดงจุดวัดน้ำและสถานีชัดเจน 100%</span>`;
            } else if (activeList.length === 1) {
                const item = activeList[0];
                countEl.innerHTML = `<span class="rv-hint-dot" style="background:${item.color}; box-shadow: 0 0 8px ${item.color}"></span><span class="rv-hint-title">${item.name}</span> <span class="rv-hint-sep">·</span> <span class="rv-hint-desc">ปรับความโปร่งใสซ้อนทับได้อิสระ</span>`;
            } else {
                const titleStr = activeList.map(a => a.name).join(' + ');
                countEl.innerHTML = `<span class="rv-hint-dot" style="background:#10b981; box-shadow: 0 0 8px #10b981"></span><span class="rv-hint-title" style="color:#34d399;">${titleStr}</span> <span class="rv-hint-sep">·</span> <span class="rv-hint-desc">ซ้อนกัน ${activeList.length} ชั้นข้อมูล</span>`;
            }
        }
    }

    /**
     * ระบบปรับความโปร่งใสของชั้นสภาพอากาศ (เรดาร์ฝน, ดาวเทียม, ลม)
     */
    function setWeatherOverlayOpacity(val) {
        val = Math.max(0.1, Math.min(1.0, parseFloat(val) || 0.70));
        weatherOverlayOpacity = val;
        radarOpacity = val;
        try { localStorage.setItem('tww_weather_opacity', val.toFixed(2)); } catch(e){}

        if (layerRainViewer) {
            layerRainViewer.setOpacity(val);
        }
        if (window.StormLayer && typeof window.StormLayer.setOpacity === 'function') {
            window.StormLayer.setOpacity(val);
        }

        // Sync slider & label in UI
        const slider = document.getElementById('rvOpacitySlider');
        if (slider) slider.value = Math.round(val * 100);

        const valLabel = document.getElementById('rvOpacityValue');
        if (valLabel) valLabel.textContent = `${Math.round(val * 100)}%`;

        document.querySelectorAll('.btn-opacity-quick').forEach(b => {
            const opVal = parseInt(b.getAttribute('data-op'), 10);
            b.classList.toggle('active', Math.abs(opVal - Math.round(val * 100)) <= 5);
        });
    }

    function setupOpacityControl() {
        const slider = document.getElementById('rvOpacitySlider');
        if (slider && !slider._hasOpListener) {
            slider._hasOpListener = true;
            slider.addEventListener('input', (e) => {
                setWeatherOverlayOpacity(parseFloat(e.target.value) / 100);
            });
        }

        document.querySelectorAll('.btn-opacity-quick').forEach(b => {
            if (!b._hasOpListener) {
                b._hasOpListener = true;
                b.addEventListener('click', (e) => {
                    const opVal = parseInt(e.currentTarget.getAttribute('data-op'), 10);
                    if (!isNaN(opVal)) {
                        setWeatherOverlayOpacity(opVal / 100);
                    }
                });
            }
        });

        setWeatherOverlayOpacity(weatherOverlayOpacity);
    }

    /**
     * ฟังก์ชันหลัก: นำจุดวัดน้ำทั้งหมดกลับมาแสดงผลทันที (2,501 สถานี DWR + 307 คลอง กทม. + 132 ฝน + CCTV)
     */
    function showAllWaterStations() {
        const layerConfigs = [
            { id: 'toggleLayerStations', key: 'stations', layer: layerStations },
            { id: 'toggleLayerBangkok', key: 'bangkok', layer: layerBangkok },
            { id: 'toggleLayerBkkRain', key: 'bkkRain', layer: layerBkkRain },
            { id: 'toggleLayerCctv', key: 'cctv', layer: layerCctv },
            { id: 'toggleLayerHighwayCctv', key: 'highway', layer: layerHighwayCctv },
            { id: 'toggleLayerDams', key: 'dams', layer: layerDams },
            { id: 'toggleLayerFlow', key: 'flow', layer: layerFlow },
            { id: 'toggleLayerGistdaFlood', key: 'gistdaFlood', layer: layerGistdaFlood }
        ];

        layerConfigs.forEach(cfg => {
            visibleLayers[cfg.key] = true;
            const chk = document.getElementById(cfg.id);
            if (chk) chk.checked = true;
            if (map && cfg.layer && !map.hasLayer(cfg.layer)) {
                map.addLayer(cfg.layer);
            }
        });

        // รีเซ็ตตัวกรองเป็น "ทุกระดับน้ำ"
        currentFilterStatus = 'all';
        const selStatus = document.getElementById('mapFilterStatus');
        if (selStatus) selStatus.value = 'all';
        applyStatusFilter();

        // ปรับลดความโปร่งใสเรดาร์ลงเล็กน้อย เพื่อให้จุดวัดน้ำเด่นชัด
        if (weatherOverlayOpacity > 0.55) {
            setWeatherOverlayOpacity(0.40);
        }

        applyPreset('thailand');

        const btn = document.getElementById('btnShowAllWaterStations');
        if (btn) {
            const oldHtml = btn.innerHTML;
            btn.innerHTML = '<i class="fa-solid fa-check"></i> แสดงจุดวัดน้ำครบทั้งระบบแล้ว!';
            setTimeout(() => { btn.innerHTML = oldHtml; }, 2200);
        }
    }

    /**
     * กางแผงกลับเองเมื่อผู้ใช้เลือกโหมด/พายุจากแผง (ไม่บังคับตอนโหลดหน้าแรก)
     */
    function maybeExpandRadarPanel() {
        const overlay = document.getElementById('rainViewerPlayerOverlay');
        if (!overlay) return;
        if (overlay.classList.contains('rv-collapsed') && window.innerWidth <= 1024) {
            toggleRadarPanel();
        }
    }

    /**
     * ย่อ/ขยายแผงเรดาร์–พายุ (ใช้พื้นที่แผนที่คุ้มค่าที่สุดบนมือถือ)
     */
    function toggleRadarPanel() {
        const overlay = document.getElementById('rainViewerPlayerOverlay');
        if (!overlay) return;
        const collapsed = overlay.classList.toggle('rv-collapsed');
        syncCollapseIcon(collapsed);
        if (window.innerWidth <= 768) {
            setTimeout(() => refreshMapSize(), 260);
        }
    }

    function syncCollapseIcon(collapsed) {
        const btnCollapse = document.getElementById('btnRvCollapse');
        if (!btnCollapse) return;
        const icon = btnCollapse.querySelector('i');
        if (icon) icon.className = collapsed ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down';
        btnCollapse.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        btnCollapse.setAttribute('title', collapsed ? 'ขยายแผงเรดาร์–พายุ' : 'ย่อแผงเรดาร์–พายุ');
    }

    function setRadarMode(mode) {
        if (mode === 'none') {
            toggleWeatherLayer('none');
            return;
        }
        if (!activeWeatherLayers[mode]) {
            toggleWeatherLayer(mode);
        } else {
            radarMode = mode;
            refreshLayerControlActive();
            updateRadarUi();
            updateLegendForMode();
            applyActiveFrame();
        }
    }

    /**
     * โหมด Storm ที่ผูกกับ StormLayer (satellite | wind10 | wind250 | cyclones)
     */
    function stormSourceForMode(mode) {
        if (mode === 'satellite' || mode === 'wind10' || mode === 'wind250' || mode === 'cyclones') return mode;
        return null;
    }

    function isStormMode(mode) {
        return !!stormSourceForMode(mode || radarMode);
    }

    function getActiveFrames() {
        const source = stormSourceForMode(radarMode);
        if (source && window.StormLayer) {
            return window.StormLayer.getFrames(source) || [];
        }
        return radarFrames;
    }

    function applyActiveFrame() {
        // อัปเดตเฟรมเรดาร์ RainViewer ถ้ากำลังเปิดใช้งาน
        if (activeWeatherLayers.radar && layerRainViewer && radarFrames.length) {
            const rIdx = (radarMode === 'radar') 
                ? currentRadarIndex 
                : Math.max(0, Math.min(radarFrames.length - 1, currentRadarIndex));
            const rFrame = radarFrames[rIdx >= 0 ? rIdx : radarFrames.length - 1];
            if (rFrame && rFrame.tileUrl) {
                layerRainViewer.setUrl(rFrame.tileUrl);
            }
        }

        // อัปเดตชั้น StormLayer ที่เปิดใช้งานอยู่
        const stormSources = ['cyclones', 'wind10', 'wind250', 'satellite'];
        stormSources.forEach(src => {
            if (activeWeatherLayers[src] && window.StormLayer) {
                const sFrames = window.StormLayer.getFrames(src) || [];
                if (sFrames.length) {
                    const sIdx = (radarMode === src)
                        ? currentRadarIndex
                        : (window.StormLayer.getDefaultIndex ? window.StormLayer.getDefaultIndex(src) : sFrames.length - 1);
                    window.StormLayer.show(src, Math.max(0, Math.min(sIdx, sFrames.length - 1)));
                }
            }
        });
    }

    function applyStormFrames(sourceKey) {
        if (stormSourceForMode(radarMode) !== sourceKey) return;
        const frames = getActiveFrames();
        if (!frames.length) {
            updateRadarUi();
            return;
        }

        // เฟรมเริ่มต้น: เรดาร์/ลม = ล่าสุด, เส้นทางพายุ = ตำแหน่งปัจจุบันของพายุ
        const preferred = (window.StormLayer && window.StormLayer.getDefaultIndex)
            ? window.StormLayer.getDefaultIndex(sourceKey)
            : -1;
        currentRadarIndex = preferred >= 0 ? preferred : frames.length - 1;
        applyActiveFrame();
        updateRadarUi();
        updateLegendForMode();
        updateMobileGlanceRain(frames[currentRadarIndex]);
    }

    function handleStormFramesReady(sourceKey) {
        applyStormFrames(sourceKey);
    }

    function handleStormError(sourceKey, message) {
        if (stormSourceForMode(radarMode) !== sourceKey) return;
        const timeBadge = document.getElementById('rvFrameTimeBadge');
        if (timeBadge) {
            timeBadge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(message || 'โหลดข้อมูลไม่สำเร็จ')}`;
            timeBadge.className = 'rv-badge-time';
        }
    }

    function setRadarFrame(idx) {
        const frames = getActiveFrames();
        if (!frames.length) return;

        currentRadarIndex = Math.max(0, Math.min(idx, frames.length - 1));
        applyActiveFrame();
        updateRadarUi();
        updateMobileGlanceRain(frames[currentRadarIndex]);
    }

    function stepRadar(delta) {
        const frames = getActiveFrames();
        if (!frames.length) return;

        let newIdx = currentRadarIndex + delta;
        if (newIdx < 0) newIdx = frames.length - 1;
        if (newIdx >= frames.length) newIdx = 0;
        setRadarFrame(newIdx);
    }

    function toggleRadarPlay() {
        if (isRadarPlaying) {
            pauseRadar();
        } else {
            playRadar();
        }
    }

    function playRadar() {
        if (isRadarPlaying) return;
        isRadarPlaying = true;
        const icon = document.getElementById('iconRvPlay');
        if (icon) {
            icon.className = 'fa-solid fa-pause';
        }
        const btnPlay = document.getElementById('btnRvPlay');
        if (btnPlay) btnPlay.classList.add('playing');

        if (radarMode === 'none') {
            setRadarMode('radar');
        }

        // ระดับลมและเส้นทางพายุเป็นข้อมูลแบบช่วงเวลา (พยากรณ์/เวลา) จึงขยับช้ากว่าภาพเรดาร์สด
        let stepInterval = 700;
        if (radarMode === 'wind10' || radarMode === 'wind250' || radarMode === 'cyclones') stepInterval = 1100;
        radarPlayTimer = setInterval(() => {
            const frames = getActiveFrames();
            if (!frames.length) return;

            setRadarFrame((currentRadarIndex + 1) % frames.length);
        }, stepInterval);
    }

    function pauseRadar() {
        if (!isRadarPlaying) return;
        isRadarPlaying = false;
        if (radarPlayTimer) {
            clearInterval(radarPlayTimer);
            radarPlayTimer = null;
        }
        const icon = document.getElementById('iconRvPlay');
        if (icon) {
            icon.className = 'fa-solid fa-play';
        }
        const btnPlay = document.getElementById('btnRvPlay');
        if (btnPlay) btnPlay.classList.remove('playing');
    }

    /**
     * ป้ายหัว–ท้ายของแถบเวลา เปลี่ยนตามโหมด (อ่านแล้วเข้าใจทันทีว่าเวลาเดินไปทางไหน)
     */
    function updateTimelineLabels(source) {
        const start = document.getElementById('rvLabelStart');
        const live = document.getElementById('rvLabelLive');
        const end = document.getElementById('rvLabelEnd');
        if (!start || !live || !end) return;

        if (source === 'cyclones') {
            start.textContent = 'เริ่มก่อตัว';
            live.textContent = 'ตำแหน่งปัจจุบัน';
            end.textContent = 'เส้นทางพยากรณ์';
        } else if (source === 'satellite') {
            start.textContent = 'ย้อนหลัง 2 ชม.';
            live.textContent = 'เฟรมล่าสุด';
            end.textContent = '—';
        } else if (source === 'wind10' || source === 'wind250') {
            start.textContent = 'ลมปัจจุบัน';
            live.textContent = '—';
            end.textContent = 'พยากรณ์ +24 ชม.';
        } else {
            start.textContent = 'ย้อนหลัง';
            live.textContent = 'สด ปัจจุบัน';
            end.textContent = 'คาดการณ์';
        }
    }

    function updateRadarUi() {
        const frames = getActiveFrames();
        const source = stormSourceForMode(radarMode);
        const timeBadge = document.getElementById('rvFrameTimeBadge');
        const slider = document.getElementById('rvScrubberSlider');
        const stormInfo = document.getElementById('rvStormInfo');

        updateTimelineLabels(source);

        if (slider) {
            slider.max = Math.max(1, frames.length - 1);
            slider.value = Math.max(0, currentRadarIndex);
            slider.disabled = frames.length === 0;
        }

        updateZoomHint();

        // ---- โหมดพายุ (ดาวเทียม IR / ชั้นลม) ----
        if (source && window.StormLayer) {
            if (!frames.length) {
                if (timeBadge) {
                    const loading = window.StormLayer.isLoading(source);
                    timeBadge.innerHTML = loading
                        ? '<i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดข้อมูลพายุ...'
                        : '<i class="fa-regular fa-clock"></i> รอข้อมูลพายุ';
                    timeBadge.className = 'rv-badge-time';
                }
                if (stormInfo) stormInfo.style.display = 'none';
                return;
            }

            const meta = window.StormLayer.getFrameMeta(source, currentRadarIndex);
            if (meta && timeBadge) {
                const compact = window.innerWidth <= 768;
                const suffix = meta.badgeClass === 'nowcast'
                    ? (compact ? ' · คาด' : ' (คาดการณ์)')
                    : (compact ? ' · สด' : ' (สดล่าสุด)');
                timeBadge.innerHTML = `<i class="fa-regular fa-clock"></i> ${escapeHtml(meta.timeTh)}${suffix}`;
                timeBadge.className = `rv-badge-time ${meta.badgeClass || ''}`;
            }
            if (stormInfo) {
                if (meta && meta.infoText) {
                    stormInfo.innerHTML = `<i class="fa-solid fa-satellite-dish"></i> ${escapeHtml(meta.infoText)}`;
                    stormInfo.style.display = 'inline-flex';
                } else {
                    stormInfo.style.display = 'none';
                }
            }
            return;
        }

        // ---- โหมดเรดาร์ฝน RainViewer ----
        if (stormInfo) stormInfo.style.display = 'none';

        if (!frames.length) {
            if (timeBadge) {
                timeBadge.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดเรดาร์ฝน...';
                timeBadge.className = 'rv-badge-time';
            }
            return;
        }

        const frame = frames[Math.max(0, Math.min(currentRadarIndex, frames.length - 1))];
        if (timeBadge && frame) {
            const isNowcast = frame.type === 'nowcast';
            const pastFrames = frames.filter(f => f.type === 'past');
            const isLatest = pastFrames.length > 0 && frame === pastFrames[pastFrames.length - 1];
            const statusLabel = isNowcast ? ' (คาดการณ์)' : (isLatest ? ' (สดล่าสุด)' : '');
            timeBadge.innerHTML = `<i class="fa-regular fa-clock"></i> ${escapeHtml(frame.timeTh || '')}${statusLabel}`;
            timeBadge.className = `rv-badge-time ${isLatest ? 'live' : ''} ${isNowcast ? 'nowcast' : ''}`;
        }
    }

    /**
     * อธิบายสีสัญลักษณ์ตามโหมดที่เลือก (เรดาร์ฝน / ดาวเทียม IR / ลม)
     */
    function updateLegendForMode() {
        const body = document.getElementById('rvLegendBody');
        if (!body) return;

        const source = stormSourceForMode(radarMode);
        if (source && window.StormLayer) {
            body.innerHTML = window.StormLayer.getLegendHtml(source);
            return;
        }

        body.innerHTML = `
            <span class="rv-legend-label">ความแรงฝน (มม./ชม.)</span>
            <div class="rv-legend-gradient rv-legend-gradient-rain"></div>
            <div class="rv-legend-ticks">
                <span>เบา (เขียว)</span>
                <span>ปานกลาง (เหลือง)</span>
                <span>หนัก (ส้ม/แดง)</span>
                <span>รุนแรง (ม่วง)</span>
            </div>
        `;
    }

    /**
     * แจ้งเมื่อซูมลึกเกินระดับที่ต้นทางรองรับ — ภาพจะถูกขยายอัตโนมัติ (ไม่ใช่ข้อผิดพลาด)
     */
    function updateZoomHint() {
        const hint = document.getElementById('rvZoomHint');
        if (!hint || !map) return;

        const zoom = map.getZoom();
        const source = stormSourceForMode(radarMode);
        let text = '';
        let satelliteUpscaled = false;

        if (source === 'satellite') {
            const maxNative = window.StormLayer ? window.StormLayer.getMaxNativeZoom('satellite') : 6;
            if (zoom > maxNative) {
                satelliteUpscaled = true;
                text = `ภาพดาวเทียมขยายจากซูม ${maxNative} (ต้นทางให้รายละเอียดถึงซูม ${maxNative})`;
            }
        } else if (!source && radarMode === 'radar' && zoom > RAINVIEWER_MAX_NATIVE_ZOOM) {
            text = `ภาพเรดาร์ขยายจากซูม ${RAINVIEWER_MAX_NATIVE_ZOOM} (RainViewer ให้รายละเอียดถึงซูม ${RAINVIEWER_MAX_NATIVE_ZOOM})`;
        }

        // ภาพดาวเทียมที่ถูกขยายมาก ๆ ให้เบลอเบา ๆ พอ ไม่ให้เห็นเป็นบล็อกหยาบ
        map.getContainer().classList.toggle('is-satellite-upscaled', satelliteUpscaled);

        if (text) {
            hint.innerHTML = `<i class="fa-solid fa-magnifying-glass-plus"></i> ${escapeHtml(text)}`;
            hint.style.display = 'inline-flex';
        } else {
            hint.style.display = 'none';
        }
    }

    function updateMobileGlanceRain(frame) {
        const elGlanceRain = document.getElementById('mglanceRainStatus');
        if (!elGlanceRain) return;

        const source = stormSourceForMode(radarMode);
        if (source && window.StormLayer) {
            const meta = window.StormLayer.getFrameMeta(source, currentRadarIndex);
            if (meta) {
                elGlanceRain.textContent = meta.glanceText;
                return;
            }
        }

        if (frame) {
            const isNowcast = frame.type === 'nowcast';
            elGlanceRain.textContent = isNowcast ? `ฝนคาดการณ์: ${frame.timeTh}` : `เรดาร์ฝนสด: ${frame.timeTh} น.`;
        }
    }

    async function loadRainViewerData() {
        try {
            const res = await fetch('./api/waterwatch.php?endpoint=rainviewer');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            initRainViewer(data);
        } catch (err) {
            console.warn('[WaterWatchMap] Could not fetch RainViewer data:', err);
        }
    }

    return {
        init,
        getMap: () => map,
        useUnifiedCameraLayer: () => { map.removeLayer(layerCctv); map.removeLayer(layerHighwayCctv); },
        getCameras: () => ({ dwr: dwrCctvData, highway: highwayCctvData }),
        updateData,
        applyPreset,
        loadDwrData,
        renderBangkokStations,
        renderBangkokRainStations,
        focusDistrict,
        focusStation,
        focusLocation,
        updateCctvLevel,
        openCctvViewer,
        openCctvViewerById,
        openCctvByCode,
        openNationalCctvModal,
        locateCameraOnMap,
        loadHighwayCctvData,
        openHighwayCctvViewer,
        openHighwayCctvViewerById,
        openHighwayCctvModal,
        locateHighwayOnMap,
        initRainViewer,
        toggleRadarPlay,
        playRadar,
        pauseRadar,
        setRadarFrame,
        setRadarMode,
        toggleWeatherLayer,
        setWeatherOverlayOpacity,
        showAllWaterStations,
        getActiveWeatherLayers: () => ({ ...activeWeatherLayers }),
        loadRainViewerData,
        loadStormData: (key, force) => (window.StormLayer ? window.StormLayer.load(key || 'satellite', force) : null),
        toggleMapFullscreen,
        toggleRadarPanel,
        updateZoomHint,
        updateLegendForMode,
        focusGistdaFlood,
        focusRidDams,
        focusProvince,
        loadGistdaFloodData,
        loadRidDamsData
    };
})();

window.WaterWatchMap = WaterWatchMap;
