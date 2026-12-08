/**
 * Pathum Thani Smart Water Level Monitoring System
 * Photo Capture Viewer, Waterline HUD, & Filmstrip Scrubber
 * Ingests live data from https://pathum-water.iaunn.com with enhanced display & interactive scrubbing
 */

const PhotoViewer = (function() {
    let recentReadings = [];
    let currentReading = null;
    let isViewingHistorical = false;
    let currentStationId = 'pathumthani';
    let viewMode = 'photo'; // 'photo' or 'cctv'
    let showGrid = false;

    // DOM Elements
    let photoViewport = null;
    let videoViewport = null;
    let frameBox = null;
    let frameImg = null;
    let waterlineLayer = null;
    let waterlineRule = null;
    let waterlineTag = null;
    let waterlineLevelText = null;
    let camCaption = null;
    let btnBackToLatest = null;
    let stripScroll = null;
    let photoGridCanvas = null;
    let btnModePhoto = null;
    let btnModeCctv = null;
    let btnTogglePhotoGrid = null;
    let btnZoomPhoto = null;

    function init() {
        photoViewport = document.getElementById('photoViewport');
        videoViewport = document.getElementById('videoViewport');
        frameBox = document.getElementById('frameBox');
        frameImg = document.getElementById('frameImg');
        waterlineLayer = document.getElementById('waterlineLayer');
        waterlineRule = document.getElementById('waterlineRule');
        waterlineTag = document.getElementById('waterlineTag');
        waterlineLevelText = document.getElementById('waterlineLevelText');
        camCaption = document.getElementById('camCaption');
        btnBackToLatest = document.getElementById('btnBackToLatest');
        stripScroll = document.getElementById('captureStripScroll');
        photoGridCanvas = document.getElementById('photoGridCanvas');

        btnModePhoto = document.getElementById('btnModePhoto');
        btnModeCctv = document.getElementById('btnModeCctv');
        btnTogglePhotoGrid = document.getElementById('btnTogglePhotoGrid');
        btnZoomPhoto = document.getElementById('btnZoomPhoto');

        if (window.INITIAL_STATION_ID) {
            currentStationId = window.INITIAL_STATION_ID;
        }

        if (btnModeCctv && window.INITIAL_STATION && !window.INITIAL_STATION.stream_url) {
            btnModeCctv.title = 'สถานีนี้ไม่มีสตรีมวิดีโอสด (มีเฉพาะภาพถ่ายตรวจวัด)';
            btnModeCctv.style.opacity = '0.6';
            btnModeCctv.innerHTML = '<i class="fa-solid fa-video-slash"></i> <span>ไม่มีสตรีมสด</span>';
        }

        attachEventListeners();
        loadStationRecent(currentStationId);

        // Auto-refresh recent captures every 60 seconds
        setInterval(() => {
            if (!isViewingHistorical && viewMode === 'photo') {
                loadStationRecent(currentStationId, false);
            }
        }, 60000);
    }

    function attachEventListeners() {
        if (btnModePhoto) {
            btnModePhoto.addEventListener('click', () => setViewMode('photo'));
        }
        if (btnModeCctv) {
            btnModeCctv.addEventListener('click', () => setViewMode('cctv'));
        }

        if (btnBackToLatest) {
            btnBackToLatest.addEventListener('click', () => {
                isViewingHistorical = false;
                if (recentReadings.length > 0) {
                    showReading(recentReadings[recentReadings.length - 1], true);
                }
            });
        }

        if (btnTogglePhotoGrid) {
            btnTogglePhotoGrid.addEventListener('click', () => {
                showGrid = !showGrid;
                btnTogglePhotoGrid.classList.toggle('active', showGrid);
                if (photoGridCanvas) {
                    photoGridCanvas.classList.toggle('is-shown', showGrid);
                    if (showGrid) drawPhotoGrid();
                }
            });
        }

        if (btnZoomPhoto && frameImg) {
            btnZoomPhoto.addEventListener('click', () => {
                openLightboxModal(frameImg.src, currentReading);
            });
        }

        window.addEventListener('resize', () => {
            if (currentReading && viewMode === 'photo') {
                repositionWaterline(currentReading);
                if (showGrid) drawPhotoGrid();
            }
        });
    }

    function setViewMode(mode) {
        viewMode = mode;
        if (btnModePhoto) btnModePhoto.classList.toggle('active', mode === 'photo');
        if (btnModeCctv) btnModeCctv.classList.toggle('active', mode === 'cctv');

        if (photoViewport) photoViewport.style.display = (mode === 'photo') ? 'flex' : 'none';
        if (videoViewport) videoViewport.style.display = (mode === 'cctv') ? 'block' : 'none';

        const vid = document.getElementById('cctvVideo');
        if (mode === 'cctv') {
            if (vid) {
                vid.muted = true;
                vid.play().catch(() => {});
            }
        } else {
            if (vid && !vid.paused) {
                vid.pause();
            }
            if (currentReading) {
                repositionWaterline(currentReading);
            }
        }
    }

    async function loadStationRecent(stationId, showLoading = true) {
        currentStationId = stationId;
        try {
            const resp = await fetch(`./api/station.php?station=${stationId}&action=recent`);
            if (!resp.ok) throw new Error('Network error');
            const data = await resp.json();
            
            if (Array.isArray(data) && data.length > 0) {
                recentReadings = data;
                renderStrip(recentReadings);

                if (!isViewingHistorical) {
                    showReading(recentReadings[recentReadings.length - 1], true);
                }
            }
        } catch (err) {
            console.warn('[PhotoViewer] Load recent failed:', err);
        }
    }

    function renderStrip(readings) {
        if (!stripScroll) return;
        stripScroll.innerHTML = '';

        // Show latest 16 captures in reverse chronological order
        const slice = readings.slice(-16).reverse();

        slice.forEach(shot => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'shot-card';
            btn.dataset.timestamp = shot.timestamp;

            if (currentReading && currentReading.timestamp === shot.timestamp) {
                btn.classList.add('active');
            }

            const dt = new Date(shot.timestamp * 1000);
            const timeStr = dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

            const lvl = parseFloat(shot.level || 0);
            let statusClass = 'normal';
            if (lvl >= 2.50) statusClass = 'critical';
            else if (lvl >= 2.20) statusClass = 'warning';

            btn.innerHTML = `
                <img src="${shot.image_url}" alt="Capture ${timeStr}" loading="lazy">
                <div class="shot-card-meta">
                    <span class="shot-time">${timeStr}</span>
                    <span class="shot-level ${statusClass}">${lvl.toFixed(2)}m</span>
                </div>
            `;

            btn.addEventListener('click', () => {
                const isLatest = (shot === readings[readings.length - 1]);
                isViewingHistorical = !isLatest;
                showReading(shot, isLatest);
                setViewMode('photo');
            });

            stripScroll.appendChild(btn);
        });
    }

    function showReading(reading, isLatest = false) {
        if (!reading || !reading.image_url) return;
        currentReading = reading;

        // Highlight active card in strip
        document.querySelectorAll('.shot-card').forEach(c => {
            c.classList.toggle('active', parseInt(c.dataset.timestamp, 10) === reading.timestamp);
        });

        // Toggle "Back to Latest" button
        if (btnBackToLatest) {
            btnBackToLatest.classList.toggle('is-shown', !isLatest);
        }

        // Format Date / Time string
        const dt = new Date(reading.timestamp * 1000);
        const dateStr = dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
        const timeStr = dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const lvl = parseFloat(reading.level || 0);

        if (camCaption) {
            const histLabel = !isLatest ? '<span style="color:#5ac8fa; margin-left:6px;"><i class="fa-solid fa-clock-rotate-left"></i> ภาพย้อนหลัง</span>' : '<span style="color:#38ef7d; margin-left:6px;"><i class="fa-solid fa-circle"></i> ภาพล่าสุด</span>';
            camCaption.innerHTML = `<span><i class="fa-regular fa-calendar"></i> ${dateStr} เวลา ${timeStr} · <strong>ระดับน้ำ ${lvl.toFixed(2)} ม.</strong> ${histLabel}</span>`;
        }

        // Update Frame Image
        if (frameImg) {
            if (frameImg.src !== reading.image_url) {
                frameImg.style.opacity = '0.5';
                frameImg.onload = () => {
                    frameImg.style.opacity = '1';
                    repositionWaterline(reading);
                    if (showGrid) drawPhotoGrid();
                };
                frameImg.src = reading.image_url;
            } else {
                repositionWaterline(reading);
            }
        }

        // Update Official Water Level Gauge & Metric Display strictly from iaunn.com
        if (window.App && typeof window.App.updateOfficialWaterLevel === 'function') {
            window.App.updateOfficialWaterLevel(reading, currentStationId);
        }
    }

    function repositionWaterline(reading) {
        if (!waterlineLayer || !frameImg || !frameBox) return;

        // Determine physical Y coordinate
        let y = reading.y;
        if (typeof y !== 'number' || isNaN(y)) {
            if (window.CalibrationManager && typeof window.CalibrationManager.levelToPixel === 'function') {
                y = window.CalibrationManager.levelToPixel(reading.level);
            } else {
                y = 363;
            }
        }

        const naturalW = frameImg.naturalWidth || 640;
        const naturalH = frameImg.naturalHeight || 480;

        const boxRect = frameBox.getBoundingClientRect();
        if (boxRect.width === 0 || boxRect.height === 0) return;

        const scale = Math.min(boxRect.width / naturalW, boxRect.height / naturalH);
        const offsetY = (boxRect.height - naturalH * scale) / 2;
        const targetTop = offsetY + (y * scale);

        waterlineLayer.style.top = `${targetTop}px`;
        waterlineLayer.classList.add('is-shown');

        // Status style for waterline
        const lvl = parseFloat(reading.level || 0);
        let status = 'normal';
        if (lvl >= 2.50) status = 'critical';
        else if (lvl >= 2.20) status = 'warning';

        if (waterlineRule) {
            waterlineRule.className = `waterline-rule ${status}`;
        }
        if (waterlineTag) {
            waterlineTag.className = `waterline-tag ${status}`;
        }
        if (waterlineLevelText) {
            waterlineLevelText.textContent = `ระดับน้ำ ${lvl.toFixed(2)} ม.`;
        }
    }

    function drawPhotoGrid() {
        if (!photoGridCanvas || !frameImg || !frameBox) return;
        const ctx = photoGridCanvas.getContext('2d');
        const boxRect = frameBox.getBoundingClientRect();

        photoGridCanvas.width = boxRect.width;
        photoGridCanvas.height = boxRect.height;
        ctx.clearRect(0, 0, boxRect.width, boxRect.height);

        const naturalW = frameImg.naturalWidth || 640;
        const naturalH = frameImg.naturalHeight || 480;
        const scale = Math.min(boxRect.width / naturalW, boxRect.height / naturalH);
        const offsetX = (boxRect.width - naturalW * scale) / 2;
        const offsetY = (boxRect.height - naturalH * scale) / 2;

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);

        // 1. Staff Pole ROI Guide Box (X: 286..308, Y: 210..440)
        ctx.strokeStyle = 'rgba(56, 239, 125, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(286, 210, 22, 230);

        // 2. Calibration Ticks (0.1m steps)
        if (window.CalibrationManager) {
            const calib = window.CalibrationManager.get();
            const points = calib.points || [];

            ctx.setLineDash([]);
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'left';

            points.forEach(pt => {
                const py = pt[0];
                const plvl = pt[1];
                const isMajor = Math.abs(plvl % 0.5) < 0.01;

                ctx.strokeStyle = isMajor ? 'rgba(0, 220, 255, 0.85)' : 'rgba(255, 255, 255, 0.35)';
                ctx.lineWidth = isMajor ? 1.5 : 1;

                ctx.beginPath();
                ctx.moveTo(280, py);
                ctx.lineTo(314, py);
                ctx.stroke();

                if (isMajor || plvl === 2.20 || plvl === 2.50) {
                    ctx.fillStyle = plvl >= 2.50 ? '#ff3b30' : (plvl >= 2.20 ? '#ffb020' : '#00dcff');
                    ctx.fillText(`${plvl.toFixed(1)}m`, 318, py + 3);
                }
            });
        }

        ctx.restore();
    }

    async function loadAtTimestamp(timestamp) {
        try {
            const resp = await fetch(`./api/station.php?station=${currentStationId}&action=reading&at=${timestamp}&window=900`);
            if (!resp.ok) throw new Error('Reading not found');
            const data = await resp.json();
            
            isViewingHistorical = true;
            setViewMode('photo');
            showReading(data, false);

            const card = document.getElementById('cctvCard');
            if (card) card.scrollIntoView({ behavior: 'smooth' });

            return true;
        } catch (e) {
            console.log('[PhotoViewer] Could not fetch reading for timestamp:', timestamp);
            return false;
        }
    }

    function openLightboxModal(imgSrc, reading) {
        let modal = document.getElementById('photoLightboxModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'photoLightboxModal';
            modal.className = 'glass-modal-backdrop';
            modal.innerHTML = `
                <div class="glass-modal-dialog" style="max-width: 900px; width: 95%;">
                    <div class="modal-header">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <i class="fa-solid fa-magnifying-glass" style="color: #00dcff;"></i>
                            <h3 class="modal-title" id="lightboxTitle">ภาพถ่ายตรวจวัดระดับน้ำความละเอียดสูง</h3>
                        </div>
                        <button class="modal-close-btn" onclick="document.getElementById('photoLightboxModal').style.display='none';">&times;</button>
                    </div>
                    <div class="modal-body" style="padding: 14px; text-align: center;">
                        <img id="lightboxImg" src="" style="width: 100%; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15);" alt="Zoomed Capture">
                        <div id="lightboxCaption" style="margin-top: 10px; font-size: 13px; color: #e2e8f0;"></div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.style.display = 'none';
            });
        }

        const lImg = document.getElementById('lightboxImg');
        const lCap = document.getElementById('lightboxCaption');
        if (lImg) lImg.src = imgSrc;
        if (lCap && reading) {
            const dt = new Date(reading.timestamp * 1000);
            lCap.innerHTML = `<strong>${dt.toLocaleDateString('th-TH', { dateStyle: 'full' })} เวลา ${dt.toLocaleTimeString('th-TH')}</strong> · ระดับน้ำ: <span style="color:#00dcff; font-weight:bold;">${parseFloat(reading.level).toFixed(2)} ม.</span> (พิกัด Y=${reading.y || 363}px)`;
        }
        modal.style.display = 'flex';
    }

    return {
        init,
        loadStationRecent,
        showReading,
        loadAtTimestamp,
        setViewMode,
        repositionWaterline,
        getCurrentReading: () => currentReading,
        getRecentReadings: () => recentReadings
    };
})();

window.PhotoViewer = PhotoViewer;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', PhotoViewer.init);
} else {
    PhotoViewer.init();
}
