/**
 * Pathum Thani Smart Water Level Monitoring System
 * Multi-Station Switcher & Live Cross-Station Synchronizer
 * Handles switching between:
 * 1. pathumthani (สวนเทพปทุม / เทศบาลเมืองปทุมธานี)
 * 2. rangsit (รังสิต / ประตูน้ำจุฬาลงกรณ์)
 * 3. pathumbridge1 (สะพานปทุมธานี 1)
 * 4. pathumbridge2 (สะพานปทุมธานี 2)
 */

const StationsSwitcher = (function() {
    let stations = [];
    let currentStationId = 'pathumthani';

    async function init() {
        try {
            // Read URL parameter ?station=... or PHP injected INITIAL_STATION_ID
            const urlParams = new URLSearchParams(window.location.search);
            const queryStation = urlParams.get('station') || window.INITIAL_STATION_ID;

            const resp = await fetch('./api/stations.php');
            if (!resp.ok) throw new Error('Failed to fetch stations list');
            const data = await resp.json();
            stations = data.stations || [];

            if (queryStation && stations.some(s => s.id === queryStation)) {
                currentStationId = queryStation;
            } else {
                currentStationId = data.default || 'pathumthani';
            }

            renderPills();
            attachEventListeners();
            selectStation(currentStationId, false);

            // Auto-refresh station levels every 30 seconds
            setInterval(refreshStationBadges, 30000);
        } catch (err) {
            console.warn('[StationsSwitcher] Init warning:', err);
        }
    }

    function renderPills() {
        const container = document.getElementById('stationPills');
        if (!container) return;
        container.innerHTML = '';

        stations.forEach(st => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'station-pill-btn' + (st.id === currentStationId ? ' active' : '');
            btn.dataset.station = st.id;

            let statusColor = 'green';
            let statusText = 'ปกติ';
            if (st.status === 'CRITICAL') {
                statusColor = 'red';
                statusText = 'วิกฤต';
            } else if (st.status === 'WARNING') {
                statusColor = 'orange';
                statusText = 'เฝ้าระวัง';
            }

            const levelStr = st.current_level ? st.current_level.toFixed(2) + ' ม.' : '--';

            btn.innerHTML = `
                <span class="pill-dot ${statusColor}"></span>
                <span class="pill-name">${st.short_name?.th || st.name?.th}</span>
                <span class="pill-badge" id="badge_${st.id}">${levelStr} · ${statusText}</span>
            `;

            btn.addEventListener('click', () => {
                selectStation(st.id, true);
            });

            container.appendChild(btn);
        });
    }

    async function refreshStationBadges() {
        try {
            const resp = await fetch('./api/stations.php');
            if (!resp.ok) return;
            const data = await resp.json();
            stations = data.stations || [];

            stations.forEach(st => {
                const el = document.getElementById('badge_' + st.id);
                if (el && st.current_level) {
                    let statusText = st.status === 'CRITICAL' ? 'วิกฤต' : (st.status === 'WARNING' ? 'เฝ้าระวัง' : 'ปกติ');
                    el.textContent = `${st.current_level.toFixed(2)} ม. · ${statusText}`;
                }
                if (st.id === currentStationId && window.App && typeof window.App.updateOfficialWaterLevel === 'function') {
                    window.App.updateOfficialWaterLevel({
                        level: st.current_level,
                        timestamp: st.last_updated
                    }, st.id);
                }
            });
        } catch (e) {
            // Ignore background fetch error
        }
    }

    function attachEventListeners() {
        // In-page smooth scroll to CCTV live monitor
        const mobLink = document.getElementById('linkToMobileMonitor');
        const headerMobBtn = document.getElementById('btnQuickMonitor');
        if (mobLink) {
            mobLink.href = '#cctvCard';
            mobLink.addEventListener('click', (e) => {
                e.preventDefault();
                document.getElementById('cctvCard')?.scrollIntoView({ behavior: 'smooth' });
            });
        }
        if (headerMobBtn) {
            headerMobBtn.href = '#cctvCard';
            headerMobBtn.addEventListener('click', (e) => {
                e.preventDefault();
                document.getElementById('cctvCard')?.scrollIntoView({ behavior: 'smooth' });
            });
        }
    }

    function selectStation(stationId, updateUrl = true) {
        const st = stations.find(s => s.id === stationId);
        if (!st) return;

        currentStationId = stationId;

        // 1. Update active pill in UI
        document.querySelectorAll('.station-pill-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.station === stationId);
        });

        // 2. Update Header Subtitle and Station Tag
        const stTag = document.querySelector('.brand-station-tag');
        if (stTag) {
            stTag.innerHTML = `<i class="fa-solid fa-location-dot"></i> ${st.name.th} (${st.waterway || 'ปทุมธานี'})`;
        }

        // 3. Keep in-page scroll targets
        const mobLink = document.getElementById('linkToMobileMonitor');
        const headerMobBtn = document.getElementById('btnQuickMonitor');
        if (mobLink) mobLink.href = '#cctvCard';
        if (headerMobBtn) headerMobBtn.href = '#cctvCard';

        // 4. Update CCTV Stream & Controller
        if (window.CCTVController && typeof window.CCTVController.switchStation === 'function') {
            window.CCTVController.switchStation(st);
        } else if (window.APP_CONFIG && window.APP_CONFIG.cctv) {
            window.APP_CONFIG.cctv.cameraId = st.id;
            window.APP_CONFIG.cctv.cameraName = st.name.th;
            window.APP_CONFIG.cctv.streamUrl = st.stream_url || null;
        }

        // Toggle CCTV mode button state based on whether station has an HLS stream
        const btnModeCctv = document.getElementById('btnModeCctv');
        if (btnModeCctv) {
            if (!st.stream_url) {
                btnModeCctv.title = 'สถานีนี้ไม่มีสตรีมวิดีโอสด (มีเฉพาะภาพถ่ายตรวจวัด)';
                btnModeCctv.style.opacity = '0.6';
                btnModeCctv.innerHTML = '<i class="fa-solid fa-video-slash"></i> <span>ไม่มีสตรีมสด</span>';
            } else {
                btnModeCctv.title = 'ดูสตรีมวิดีโอสด';
                btnModeCctv.style.opacity = '1';
                btnModeCctv.innerHTML = '<i class="fa-solid fa-video"></i> <span>สตรีมสด CCTV</span>';
            }
        }

        if (!st.stream_url && window.PhotoViewer && typeof window.PhotoViewer.setViewMode === 'function') {
            window.PhotoViewer.setViewMode('photo');
        }

        // 5. Update Water Level Display & Thresholds (Sourced strictly from iaunn.com)
        const curLvl = st.current_level || st.ground_truth || 2.36;
        const warnLvl = st.warning_level || 2.20;
        const critLvl = st.critical_level || 2.50;

        const valWaterLevel = document.getElementById('valWaterLevel');
        if (valWaterLevel) {
            valWaterLevel.textContent = curLvl.toFixed(2);
        }

        const elMGlanceName = document.getElementById('mglanceStationName');
        if (elMGlanceName && st.name && st.name.th) {
            elMGlanceName.textContent = st.name.th;
        }

        const tagWarning = document.getElementById('tagWarningVal');
        if (tagWarning) {
            tagWarning.textContent = `${warnLvl.toFixed(2)} ม.`;
        }

        const tagCritical = document.getElementById('tagCriticalVal');
        if (tagCritical) {
            tagCritical.textContent = `${critLvl.toFixed(2)} ม.`;
        }

        // Centralized Water Gauge Update
        if (window.App && typeof window.App.updateOfficialWaterLevel === 'function') {
            window.App.updateOfficialWaterLevel({
                level: curLvl,
                timestamp: st.last_updated
            }, stationId);
        }

        // 6. Update Map Focus if Leaflet Map is available
        if (window.WaterWatchMap && typeof window.WaterWatchMap.focusLocation === 'function') {
            if (updateUrl && st.lat && st.lng) {
                window.WaterWatchMap.focusLocation(st.lat, st.lng, st.name.th);
            }
        }

        // 7. Update Photo Capture Viewer & Chart History for the selected station
        if (window.PhotoViewer && typeof window.PhotoViewer.loadStationRecent === 'function') {
            window.PhotoViewer.loadStationRecent(stationId);
        }

        if (window.ChartsController && typeof window.ChartsController.fetchHistory === 'function') {
            const days = window.ChartsController.getCurrentRangeDays ? window.ChartsController.getCurrentRangeDays() : 1;
            window.ChartsController.fetchHistory(stationId, days);
        } else {
            loadStationHistory(stationId);
        }

        // 8. Update Browser URL without reload
        if (updateUrl && window.history && window.history.pushState) {
            const newUrl = `${window.location.pathname}?station=${stationId}`;
            window.history.pushState({ station: stationId }, '', newUrl);
        }
    }

    async function loadStationHistory(stationId) {
        try {
            const now = Math.floor(Date.now() / 1000);
            const from = now - 86400; // 24 hours
            const resp = await fetch(`./api/station.php?station=${stationId}&action=history&from=${from}&to=${now}`);
            if (!resp.ok) return;
            const data = await resp.json();
            
            // If historical chart has an update method
            if (window.ChartsController && typeof window.ChartsController.updateStationData === 'function') {
                window.ChartsController.updateStationData(stationId, data.points || []);
            }
        } catch (e) {
            console.log('[StationsSwitcher] Chart history update:', e);
        }
    }

    return {
        init: init,
        selectStation: selectStation,
        getCurrentStationId: () => currentStationId,
        getStations: () => stations
    };
})();

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', StationsSwitcher.init);
} else {
    StationsSwitcher.init();
}
