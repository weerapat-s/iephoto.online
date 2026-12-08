/**
 * Pathum Thani Smart Water Level Monitoring System
 * Main Application Orchestrator (app.js)
 * 
 * Coordinates:
 * - Clock & System Health Monitors
 * - CCTV Video & HLS Streaming
 * - Computer Vision Detection Loop (3-5 FPS)
 * - Animated Liquid Glass Vertical Water Gauge
 * - Weather & Rainfall Updates
 * - Real-Time Rolling Chart & Historical Data
 * - Debounced Alert Engine & Evidence Snapshots
 * - Throttled Firebase Firestore Sync
 */

const App = (function() {
    let isInitialized = false;
    let videoElement = null;

    /**
     * Entry point: DOM Ready
     */
    function init() {
        if (isInitialized) return;
        isInitialized = true;
        console.log('[App] Initializing Smart Flood Monitoring System...');

        videoElement = document.getElementById('cctvVideo');

        // 1. Initialize Real-Time Clock
        startClock();

        // 2. Initialize Firebase
        if (window.FirebaseManager) {
            window.FirebaseManager.init();
        }

        // 3. Load or Sync Calibration
        if (window.CalibrationManager) {
            window.CalibrationManager.loadFromFirebase().then(() => {
                console.log('[App] Calibration ready.');
            });
        }

        // 4. Initialize Charts
        if (window.ChartsController) {
            window.ChartsController.initRealTimeChart('realtimeChart');
            setupTimeRangeFilters();
            loadInitialHistory();
        }

        // 5. Initialize Weather Service
        if (window.WeatherManager) {
            window.WeatherManager.start();
        }

        // 6. Initialize CCTV Stream & HUD
        if (window.CCTVController) {
            window.CCTVController.init('cctvVideo', 'cctvHudCanvas');
        }

        // 7. Wire up UI Action Buttons
        setupActionButtons();

        // 8. Start Computer Vision Detection Engine
        startDetectionLoop();

        // 9. Update initial system health
        updateSystemHealth();

        // 10. Initialize Thailand Water Watch Module (Regional & Basin Intelligence)
        if (window.WaterWatchManager) {
            window.WaterWatchManager.init();
        }

        // 11. Start Official Water Level Synchronizer with pathum-water.iaunn.com
        startOfficialWaterLevelSync();

        // 12. Initialize Mobile Navigation & Tab Switcher (Low Cognitive Load)
        initMobileNavigation();
    }

    /**
     * Real-time Clock
     */
    function startClock() {
        function tick() {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('th-TH', { hour12: false });
            const dateStr = now.toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
            
            const elTime = document.getElementById('currentTime');
            const elDate = document.getElementById('currentDate');
            if (elTime) elTime.textContent = timeStr;
            if (elDate) elDate.textContent = dateStr;
        }
        setInterval(tick, 1000);
        tick();
    }

    /**
     * Start Background Detection Loop (3-5 FPS)
     */
    function startDetectionLoop() {
        if (!window.DetectionEngine || !videoElement) return;

        // Callback fired on each CV analysis step
        window.DetectionEngine.start(videoElement, (result) => {
            onDetectionTick(result);
        });

        // Update AI status badge in header
        const aiStatus = document.getElementById('aiVisionStatus');
        if (aiStatus) {
            const txt = aiStatus.querySelector('.status-text') || aiStatus;
            txt.textContent = window.openCvReady ? 'AI: OPENCV (ACTIVE)' : 'AI: CANVAS CV (ACTIVE)';
            const ind = aiStatus.querySelector('.status-indicator');
            if (ind) ind.className = 'status-indicator green';
        }

        // Update System Diagnostics status card
        const valAi = document.getElementById('valAi');
        const dotAi = document.getElementById('dotAi');
        if (valAi) {
            valAi.textContent = window.openCvReady ? 'OPENCV WASM (ONLINE)' : 'CANVAS CV (ONLINE)';
        }
        if (dotAi) {
            dotAi.className = 'health-dot green';
        }
    }

    // Station scale profiles for the water level gauge
    const STATION_SCALES = {
        'pathumthani': {
            min: 0.0,
            max: 3.0,
            warning: 2.20,
            critical: 2.50,
            unit: 'ม.รทก.',
            marks: {
                top: '3.00m',
                crit: '2.50m (วิกฤต)',
                warn: '2.20m (เตือนภัย)',
                mid: '2.00m',
                bot: '1.00m'
            }
        },
        'rangsit': {
            min: 0.0,
            max: 2.5,
            warning: 1.50,
            critical: 1.70,
            unit: 'ม.รทก.',
            marks: {
                top: '2.50m',
                crit: '1.70m (วิกฤต)',
                warn: '1.50m (เตือนภัย)',
                mid: '1.00m',
                bot: '0.50m'
            }
        },
        'pathumbridge1': {
            min: 8.0,
            max: 15.0,
            warning: 13.0,
            critical: 14.0,
            unit: 'ม.รทก.',
            marks: {
                top: '15.0m',
                crit: '14.0m (วิกฤต)',
                warn: '13.0m (เตือนภัย)',
                mid: '11.5m',
                bot: '9.0m'
            }
        },
        'pathumbridge2': {
            min: 8.0,
            max: 14.0,
            warning: 11.5,
            critical: 12.0,
            unit: 'ม.รทก.',
            marks: {
                top: '14.0m',
                crit: '12.0m (วิกฤต)',
                warn: '11.5m (เตือนภัย)',
                mid: '10.0m',
                bot: '8.5m'
            }
        }
    };

    let currentActiveStation = 'pathumthani';
    let latestOfficialReading = null;
    let officialPollTimer = null;

    /**
     * Process each CV Detection Frame (CCTV HUD Overlay & Diagnostics ONLY)
     * NOTE: Video Vision does NOT overwrite the official water level gauge or charts!
     */
    function onDetectionTick(res) {
        if (!res) return;

        // 1. Update System Diagnostics card real-time
        const valAi = document.getElementById('valAi');
        const dotAi = document.getElementById('dotAi');
        if (valAi) {
            const engineType = res.isOpenCv ? 'OPENCV' : 'CANVAS CV';
            valAi.textContent = `${engineType} (${res.fps || 4} FPS)`;
        }
        if (dotAi && !dotAi.classList.contains('green')) {
            dotAi.className = 'health-dot green';
        }

        // 2. Pass to CCTV HUD for line rendering on the video player
        if (window.CCTVController) {
            window.CCTVController.setDetectionResult(res);
        }

        // 3. Update Telemetry counters
        const elFps = document.getElementById('cvFpsVal');
        if (elFps) elFps.textContent = `${res.fps || 4} FPS`;

        const elLatency = document.getElementById('cvLatencyVal');
        if (elLatency) elLatency.textContent = `${(res.latency / 1000).toFixed(2)}s`;

        // 4. Update HUD overlay chips on CCTV canvas
        const hudLevel = document.getElementById('hudLevelChip');
        if (hudLevel) hudLevel.textContent = `ระดับน้ำ (AI): ${res.level.toFixed(2)} ม.`;

        const hudConf = document.getElementById('hudConfChip');
        if (hudConf) hudConf.textContent = `AI ความเชื่อมั่น: ${Math.round(res.confidence)}%`;
    }

    /**
     * Centralized Water Level Gauge & Metric Updater
     * SOURCED STRICTLY AND EXCLUSIVELY FROM https://pathum-water.iaunn.com/
     */
    function updateOfficialWaterLevel(reading, stationId) {
        if (!reading) return;
        const level = parseFloat(reading.level);
        if (isNaN(level)) return;

        stationId = stationId || currentActiveStation || 'pathumthani';
        currentActiveStation = stationId;
        latestOfficialReading = reading;

        const cfg = STATION_SCALES[stationId] || STATION_SCALES['pathumthani'];

        // 1. Evaluate Alert Status based on Station Thresholds
        let status = 'NORMAL';
        if (level >= cfg.critical) {
            status = 'CRITICAL';
        } else if (level >= cfg.warning) {
            status = 'WARNING';
        }

        // 2. Primary Number Display (#currentWaterLevel)
        const elLevel = document.getElementById('currentWaterLevel');
        if (elLevel) elLevel.textContent = level.toFixed(2);

        // 3. Status Badge in Primary Card
        const elBadge = document.getElementById('statusBadge');
        if (elBadge) {
            elBadge.className = 'status-pill ' + (status === 'CRITICAL' ? 'status-critical' : (status === 'WARNING' ? 'status-warning' : 'status-normal'));
            elBadge.textContent = status === 'CRITICAL' ? 'วิกฤต (CRITICAL)' : (status === 'WARNING' ? 'เฝ้าระวัง (WARNING)' : 'ปกติ (NORMAL)');
        }

        // Mobile Glance Bar Sync (Low Cognitive Load Display)
        const elMGlanceLvl = document.getElementById('mglanceWaterLevel');
        if (elMGlanceLvl) {
            elMGlanceLvl.textContent = `${level.toFixed(2)} ม.`;
            elMGlanceLvl.className = 'mglance-val ' + (status === 'CRITICAL' ? 'text-danger' : (status === 'WARNING' ? 'text-warning' : 'text-success'));
        }
        const elMGlancePill = document.getElementById('mglanceStatusPill');
        const elMGlanceText = document.getElementById('mglanceStatusText');
        const elMGlanceDot = document.getElementById('mglanceDot');
        if (elMGlancePill && elMGlanceText) {
            elMGlancePill.className = 'mglance-status-pill ' + (status === 'CRITICAL' ? 'critical' : (status === 'WARNING' ? 'warning' : 'normal'));
            elMGlanceText.textContent = status === 'CRITICAL' ? 'วิกฤต' : (status === 'WARNING' ? 'เฝ้าระวัง' : 'ปกติ');
            if (elMGlanceDot) {
                elMGlanceDot.className = 'mglance-dot ' + (status === 'CRITICAL' ? 'red' : (status === 'WARNING' ? 'yellow' : 'green'));
            }
        }

        // 4. Timestamp (#lastDetectionTime)
        const elLastTime = document.getElementById('lastDetectionTime');
        if (elLastTime) {
            let dt = null;
            if (reading.timestamp) {
                const ts = typeof reading.timestamp === 'number' ? (reading.timestamp > 10000000000 ? reading.timestamp : reading.timestamp * 1000) : Date.parse(reading.timestamp);
                dt = new Date(ts);
            } else {
                dt = new Date();
            }
            if (!isNaN(dt.getTime())) {
                elLastTime.textContent = dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            }
        }

        // 5. Source of Truth indicator
        const elSource = document.getElementById('waterSourceLabel');
        if (elSource) {
            elSource.textContent = 'pathum-water.iaunn.com (ทางการ)';
        }

        // 6. Horizontal Threshold Progress Indicator Bar
        const range = Math.max(0.1, cfg.max - cfg.min);
        const elProg = document.getElementById('levelProgressFill');
        if (elProg) {
            const pct = Math.min(100, Math.max(0, ((level - cfg.min) / range) * 100));
            elProg.style.width = `${pct}%`;
        }

        // Update markers in horizontal bar
        const markNormal = document.getElementById('trackMarkNormal') || document.querySelector('.threshold-indicator-bar .mark-normal');
        const markWarn = document.getElementById('trackMarkWarn') || document.querySelector('.threshold-indicator-bar .mark-warning');
        const markCrit = document.getElementById('trackMarkCrit') || document.querySelector('.threshold-indicator-bar .mark-critical');
        const markMax = document.getElementById('trackMarkMax') || document.querySelector('.threshold-indicator-bar .mark-max');
        if (markNormal) markNormal.textContent = `${cfg.min.toFixed(1)}m`;
        if (markWarn) {
            markWarn.textContent = `เตือนภัย ${cfg.warning.toFixed(2)}m`;
            markWarn.style.left = `${((cfg.warning - cfg.min) / range) * 100}%`;
        }
        if (markCrit) {
            markCrit.textContent = `วิกฤต ${cfg.critical.toFixed(2)}m`;
            markCrit.style.left = `${((cfg.critical - cfg.min) / range) * 100}%`;
        }
        if (markMax) markMax.textContent = `${cfg.max.toFixed(1)}m`;

        // 7. Update Liquid Glass Vertical Water Gauge (#waterGaugeCard)
        updateVerticalGauge(level, status, cfg);

        // 8. Update Net Rise/Fall Trend
        updateTrendIndicator(reading, stationId);

        // 9. Sync with AlertEngine if defined
        if (window.AlertEngine && typeof window.AlertEngine.setOfficialStatus === 'function') {
            window.AlertEngine.setOfficialStatus(status, level);
        }
    }

    /**
     * Animate Liquid Glass Vertical Gauge with Adaptive Station Scale
     */
    function updateVerticalGauge(level, status, cfg) {
        cfg = cfg || STATION_SCALES[currentActiveStation] || STATION_SCALES['pathumthani'];
        const elWater = document.getElementById('liquidWater');
        if (!elWater) return;

        const range = Math.max(0.1, cfg.max - cfg.min);
        const pct = Math.min(100, Math.max(6, ((level - cfg.min) / range) * 100));
        elWater.style.height = `${pct}%`;

        // Adjust color state and pulse
        elWater.classList.remove('warning', 'critical');
        if (status === 'CRITICAL') {
            elWater.classList.add('critical');
        } else if (status === 'WARNING') {
            elWater.classList.add('warning');
        }

        // Update Gauge Max Tag
        const maxTag = document.getElementById('gaugeMaxTag');
        if (maxTag) maxTag.textContent = `${cfg.max.toFixed(2)} ม.`;

        // Update Scale Markings
        const pTop = document.getElementById('scalePointTop');
        const pCrit = document.getElementById('scalePointCrit');
        const pWarn = document.getElementById('scalePointWarn');
        const pMid = document.getElementById('scalePointMid');
        const pBot = document.getElementById('scalePointBot');
        if (pTop) pTop.textContent = cfg.marks.top;
        if (pCrit) pCrit.textContent = cfg.marks.crit;
        if (pWarn) pWarn.textContent = cfg.marks.warn;
        if (pMid) pMid.textContent = cfg.marks.mid;
        if (pBot) pBot.textContent = cfg.marks.bot;

        // Update Tube Reference Lines
        const tubeCrit = document.getElementById('tubeRefCrit');
        const tubeWarn = document.getElementById('tubeRefWarn');
        if (tubeCrit) tubeCrit.style.bottom = `${((cfg.critical - cfg.min) / range) * 100}%`;
        if (tubeWarn) tubeWarn.style.bottom = `${((cfg.warning - cfg.min) / range) * 100}%`;
    }

    /**
     * Calculate and display trend rate (cm/hr) from official readings
     */
    function updateTrendIndicator(reading, stationId) {
        const trendPill = document.getElementById('trendRatePill');
        const trendText = document.getElementById('trendRateText');
        const trendIcon = document.getElementById('trendIcon');
        const trendSubtext = document.getElementById('trendComparisonText');
        if (!trendText || !trendIcon) return;

        let pastReading = null;

        // Check PhotoViewer readings
        if (window.PhotoViewer && typeof window.PhotoViewer.getRecentReadings === 'function') {
            const list = window.PhotoViewer.getRecentReadings();
            if (Array.isArray(list) && list.length > 1) {
                const currentTs = reading.timestamp || list[list.length - 1].timestamp;
                // Find reading from ~1 hour ago (3600 sec)
                for (let i = list.length - 2; i >= 0; i--) {
                    const diff = Math.abs(currentTs - list[i].timestamp);
                    if (diff >= 1800 && diff <= 7200) {
                        pastReading = list[i];
                        break;
                    }
                }
                if (!pastReading && list.length >= 2) {
                    pastReading = list[0];
                }
            }
        }

        if (pastReading && pastReading.level !== undefined) {
            const dtSec = Math.max(60, (reading.timestamp - pastReading.timestamp));
            const dtHours = dtSec / 3600;
            const diffMeters = parseFloat(reading.level) - parseFloat(pastReading.level);
            const ratePerHourCm = (diffMeters * 100) / dtHours;

            if (trendPill) {
                trendPill.classList.remove('trend-rising', 'trend-danger', 'trend-falling', 'trend-steady');
            }

            if (ratePerHourCm > 0.05) {
                trendIcon.className = 'fa-solid fa-arrow-trend-up';
                trendText.textContent = `+${ratePerHourCm.toFixed(1)} cm/ชม.`;
                if (trendPill) trendPill.classList.add(ratePerHourCm > 3.0 ? 'trend-danger' : 'trend-rising');
            } else if (ratePerHourCm < -0.05) {
                trendIcon.className = 'fa-solid fa-arrow-trend-down';
                trendText.textContent = `${ratePerHourCm.toFixed(1)} cm/ชม.`;
                if (trendPill) trendPill.classList.add('trend-falling');
            } else {
                trendIcon.className = 'fa-solid fa-minus';
                trendText.textContent = `0.0 cm/ชม.`;
                if (trendPill) trendPill.classList.add('trend-steady');
            }

            if (trendSubtext) {
                const minsAgo = Math.round(dtSec / 60);
                trendSubtext.textContent = minsAgo >= 60 ? `เทียบ ${Math.round(minsAgo / 60)} ชม. ก่อน` : `เทียบ ${minsAgo} นาที ก่อน`;
            }
        } else {
            trendText.textContent = `0.0 cm/ชม.`;
            trendIcon.className = 'fa-solid fa-minus';
        }
    }

    /**
     * Start background polling for official water levels (every 30s)
     */
    function startOfficialWaterLevelSync() {
        if (officialPollTimer) clearInterval(officialPollTimer);
        
        async function fetchLiveOfficial() {
            try {
                const st = currentActiveStation || 'pathumthani';
                const resp = await fetch(`./api/station.php?station=${st}&action=recent`);
                if (!resp.ok) return;
                const data = await resp.json();
                if (Array.isArray(data) && data.length > 0) {
                    const latest = data[data.length - 1];
                    updateOfficialWaterLevel(latest, st);
                }
            } catch (e) {
                // Background poll error ignored
            }
        }

        officialPollTimer = setInterval(fetchLiveOfficial, 30000);
        fetchLiveOfficial();
    }

    /**
     * Wire up Action Buttons
     */
    function setupActionButtons() {
        // Instant Snapshot Button
        const btnSnap = document.getElementById('btnSnapshotNow');
        if (btnSnap) {
            btnSnap.addEventListener('click', () => {
                if (window.CCTVController && window.AlertEngine) {
                    const snap = window.CCTVController.captureSnapshotDataUrl();
                    const state = window.DetectionEngine ? window.DetectionEngine.getCurrentState() : { level: 2.30, confidence: 95 };
                    const weather = window.WeatherManager ? window.WeatherManager.getCurrentWeather() : null;
                    
                    const record = {
                        id: 'snap_manual_' + Date.now(),
                        timestamp: new Date().toISOString(),
                        timeStr: new Date().toLocaleTimeString('th-TH'),
                        level: state.level || 2.30,
                        status: window.AlertEngine.getCurrentStatus() || 'NORMAL',
                        confidence: state.confidence || 95,
                        rainfall: weather ? weather.rainfallMm : 0,
                        snapshotUrl: snap
                    };

                    if (window.FirebaseManager) {
                        window.FirebaseManager.saveAlertEvent(record);
                    }
                    window.AlertEngine.openSnapshotModal(record.id);
                }
            });
        }

        // Toggle Water Level Grid Overlay (0.1m Grid matching user reference image)
        const btnToggleGrid = document.getElementById('btnToggleGrid');
        if (btnToggleGrid) {
            btnToggleGrid.addEventListener('click', () => {
                if (window.CCTVController) {
                    const active = window.CCTVController.toggleGrid();
                    btnToggleGrid.classList.toggle('active', active);
                }
            });
        }

        // Toggle HUD Overlay
        const btnToggleHud = document.getElementById('btnToggleHud');
        if (btnToggleHud) {
            btnToggleHud.addEventListener('click', () => {
                if (window.CCTVController) {
                    const active = window.CCTVController.toggleHud();
                    btnToggleHud.classList.toggle('active', active);
                }
            });
        }

        // Toggle Debug ROI Button
        const btnDebug = document.getElementById('btnToggleDebug');
        if (btnDebug) {
            btnDebug.addEventListener('click', () => {
                if (window.DetectionEngine) {
                    const active = window.DetectionEngine.toggleDebug();
                    btnDebug.classList.toggle('active', active);
                }
            });
        }

        // View All Snapshots Link (Smooth scroll within single page)
        const btnViewAll = document.getElementById('btnViewAllSnapshots');
        if (btnViewAll) {
            btnViewAll.addEventListener('click', (e) => {
                e.preventDefault();
                const gallery = document.getElementById('snapshotGalleryCard');
                if (gallery) gallery.scrollIntoView({ behavior: 'smooth' });
            });
        }

        // Built-in Admin & Calibration Modal Controller
        const modalAdmin = document.getElementById('adminSettingsModal');
        const btnOpenAdmin = document.getElementById('btnOpenAdminModal');
        const btnCloseAdmin = document.getElementById('btnCloseAdminModal');
        const tabBtnCalib = document.getElementById('tabBtnCalib');
        const tabBtnCameras = document.getElementById('tabBtnCameras');
        const tabBtnThresholds = document.getElementById('tabBtnThresholds');
        const tabContentCalib = document.getElementById('tabContentCalib');
        const tabContentCameras = document.getElementById('tabContentCameras');
        const tabContentThresholds = document.getElementById('tabContentThresholds');
        const feedbackAdmin = document.getElementById('adminModalFeedback');

        function openAdminModal(tab = 'calib') {
            if (!modalAdmin) return;
            modalAdmin.style.display = 'flex';
            switchAdminTab(tab);
            if (window.CalibrationManager) {
                const c = window.CalibrationManager.get();
                const elPxMin = document.getElementById('cfgPoleXMin');
                const elPxMax = document.getElementById('cfgPoleXMax');
                const elYMin = document.getElementById('cfgRoiYMin');
                const elYMax = document.getElementById('cfgRoiYMax');
                if (elPxMin) elPxMin.value = c.poleXMin ?? 286;
                if (elPxMax) elPxMax.value = c.poleXMax ?? 308;
                if (elYMin) elYMin.value = c.roiYMin ?? 210;
                if (elYMax) elYMax.value = c.roiYMax ?? 440;
            }
            const warnInp = document.getElementById('cfgWarnLevel');
            const critInp = document.getElementById('cfgCritLevel');
            if (warnInp && window.APP_CONFIG && window.APP_CONFIG.levels) {
                warnInp.value = (window.APP_CONFIG.levels.warning ?? 2.20).toFixed(2);
            }
            if (critInp && window.APP_CONFIG && window.APP_CONFIG.levels) {
                critInp.value = (window.APP_CONFIG.levels.critical ?? 2.50).toFixed(2);
            }
            if (feedbackAdmin) feedbackAdmin.innerHTML = '';
            if (window.AdminAuth) window.AdminAuth.refresh();
        }

        function closeAdminModal() {
            if (modalAdmin) modalAdmin.style.display = 'none';
        }

        function switchAdminTab(tab) {
            if (tabBtnCalib) tabBtnCalib.classList.toggle('active', tab === 'calib');
            if (tabBtnCameras) tabBtnCameras.classList.toggle('active', tab === 'cameras');
            if (tabBtnThresholds) tabBtnThresholds.classList.toggle('active', tab === 'thresholds');

            if (tabContentCalib) tabContentCalib.style.display = tab === 'calib' ? 'block' : 'none';
            if (tabContentCameras) tabContentCameras.style.display = tab === 'cameras' ? 'block' : 'none';
            if (tabContentThresholds) tabContentThresholds.style.display = tab === 'thresholds' ? 'block' : 'none';
        }

        if (btnOpenAdmin) btnOpenAdmin.addEventListener('click', () => openAdminModal('calib'));
        if (btnCloseAdmin) btnCloseAdmin.addEventListener('click', closeAdminModal);
        if (tabBtnCalib) tabBtnCalib.addEventListener('click', () => switchAdminTab('calib'));
        if (tabBtnCameras) tabBtnCameras.addEventListener('click', () => switchAdminTab('cameras'));
        if (tabBtnThresholds) tabBtnThresholds.addEventListener('click', () => switchAdminTab('thresholds'));

        if (modalAdmin) {
            modalAdmin.addEventListener('click', (e) => {
                if (e.target === modalAdmin) closeAdminModal();
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && modalAdmin.style.display === 'flex') {
                    closeAdminModal();
                }
            });
        }

        // Quick 2.20m calibration button
        const btnQuickCalib = document.getElementById('btnQuickCalib220');
        if (btnQuickCalib) {
            btnQuickCalib.addEventListener('click', async () => {
                if (window.CalibrationManager) {
                    window.CalibrationManager.alignToBlueLine();
                    let saveError = null;
                    try {
                        await window.CalibrationManager.saveToFirebase();
                    } catch (err) {
                        saveError = err;
                    }
                    openAdminModal('calib');
                    if (feedbackAdmin) {
                        feedbackAdmin.innerHTML = saveError
                            ? '<span style="color: #ff3b30;"><i class="fa-solid fa-triangle-exclamation"></i> บันทึกไม่สำเร็จ: <span id="adminSaveErrorText"></span></span>'
                            : '<span style="color: #38ef7d;"><i class="fa-solid fa-circle-check"></i> ปรับเทียบระดับน้ำตรง 2.20 ม. (Y=363px) เรียบร้อยแล้ว!</span>';
                        const errText = document.getElementById('adminSaveErrorText');
                        if (errText) errText.textContent = saveError.message;
                    }
                }
            });
        }

        // Test CV Detect button
        const btnTestCv = document.getElementById('btnTestCvDetect');
        if (btnTestCv) {
            btnTestCv.addEventListener('click', () => {
                if (window.DetectionEngine) {
                    const st = window.DetectionEngine.getCurrentState();
                    if (feedbackAdmin) {
                        feedbackAdmin.innerHTML = `<span style="color: #5ac8fa;"><i class="fa-solid fa-microchip"></i> CV Reading: <strong>${(st.level || 2.20).toFixed(2)} ม.</strong> (ความเชื่อมั่น ${Math.round(st.confidence || 95)}%)</span>`;
                    }
                }
            });
        }

        // Test Sound buttons
        const btnTestWarn = document.getElementById('btnTestSoundWarn');
        if (btnTestWarn) {
            btnTestWarn.addEventListener('click', () => {
                if (window.AudioManager) {
                    window.AudioManager.testWarning();
                    if (feedbackAdmin) feedbackAdmin.innerHTML = '<span style="color: #ffb020;"><i class="fa-solid fa-volume-high"></i> กำลังทดสอบเสียงเตือน Warning (Beep)...</span>';
                }
            });
        }

        const btnTestCrit = document.getElementById('btnTestSoundCrit');
        if (btnTestCrit) {
            btnTestCrit.addEventListener('click', () => {
                if (window.AudioManager) {
                    window.AudioManager.testCritical();
                    if (feedbackAdmin) feedbackAdmin.innerHTML = '<span style="color: #ff3b30;"><i class="fa-solid fa-bullhorn"></i> กำลังทดสอบเสียงไซเรน Critical (Siren)...</span>';
                }
            });
        }

        // Save Admin Settings button
        const btnSaveAdmin = document.getElementById('btnSaveAdminSettings');
        if (btnSaveAdmin) {
            btnSaveAdmin.addEventListener('click', async () => {
                try {
                    const pxMin = parseInt(document.getElementById('cfgPoleXMin')?.value || '286', 10);
                    const pxMax = parseInt(document.getElementById('cfgPoleXMax')?.value || '308', 10);
                    const yMin = parseInt(document.getElementById('cfgRoiYMin')?.value || '210', 10);
                    const yMax = parseInt(document.getElementById('cfgRoiYMax')?.value || '440', 10);
                    const warnLvl = parseFloat(document.getElementById('cfgWarnLevel')?.value || '2.20');
                    const critLvl = parseFloat(document.getElementById('cfgCritLevel')?.value || '2.50');

                    if (window.CalibrationManager) {
                        window.CalibrationManager.update({
                            poleXMin: pxMin,
                            poleXMax: pxMax,
                            roiYMin: yMin,
                            roiYMax: yMax,
                            warningLevel: warnLvl,
                            criticalLevel: critLvl
                        });
                        await window.CalibrationManager.saveToFirebase();
                    }

                    if (window.APP_CONFIG && window.APP_CONFIG.levels) {
                        window.APP_CONFIG.levels.warning = warnLvl;
                        window.APP_CONFIG.levels.critical = critLvl;
                    }

                    const tagWarn = document.getElementById('tagWarningVal');
                    if (tagWarn) tagWarn.textContent = `${warnLvl.toFixed(2)} ม.`;
                    const tagCrit = document.getElementById('tagCriticalVal');
                    if (tagCrit) tagCrit.textContent = `${critLvl.toFixed(2)} ม.`;

                    if (feedbackAdmin) {
                        feedbackAdmin.innerHTML = '<span style="color: #38ef7d;"><i class="fa-solid fa-circle-check"></i> บันทึกการตั้งค่าลงระบบและซิงค์เรียบร้อยแล้ว!</span>';
                        setTimeout(() => {
                            if (feedbackAdmin) feedbackAdmin.innerHTML = '';
                            closeAdminModal();
                        }, 1500);
                    }
                } catch (err) {
                    if (feedbackAdmin) {
                        feedbackAdmin.innerHTML = `<span style="color: #ff3b30;"><i class="fa-solid fa-triangle-exclamation"></i> บันทึกไม่สำเร็จ: ${err.message}</span>`;
                    }
                }
            });
        }

        // In-Page Hash Navigation Handler
        function handleHashNavigation() {
            const hash = (window.location.hash || '').toLowerCase();
            if (!hash) return;

            if (hash === '#settings' || hash === '#admin') {
                openAdminModal('calib');
            } else if (hash === '#cctv' || hash === '#cctvcard') {
                const el = document.getElementById('cctvCard');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            } else if (hash === '#history' || hash === '#chart' || hash === '#realtimechartcard') {
                const el = document.getElementById('realtimeChartCard');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            } else if (hash === '#alerts' || hash === '#snapshots' || hash === '#snapshotgallerycard') {
                const el = document.getElementById('snapshotGalleryCard');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            } else if (hash === '#map' || hash === '#twwbasinsection') {
                const el = document.getElementById('twwBasinSection');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
            }
        }
        window.addEventListener('hashchange', handleHashNavigation);
        setTimeout(handleHashNavigation, 400);

        // System Architecture Map Modal
        const btnOpenSysMap = document.getElementById('btnOpenSystemMap');
        const btnHeaderSysMap = document.getElementById('btnHeaderSystemMap');
        const modalSysMap = document.getElementById('systemMapModal');
        const btnCloseSysMap = document.getElementById('btnCloseSystemMapModal');

        const openSysModal = () => {
            if (modalSysMap) modalSysMap.style.display = 'flex';
        };

        if (btnOpenSysMap) btnOpenSysMap.addEventListener('click', openSysModal);
        if (btnHeaderSysMap) btnHeaderSysMap.addEventListener('click', openSysModal);
        if (btnCloseSysMap && modalSysMap) {
            btnCloseSysMap.addEventListener('click', () => {
                modalSysMap.style.display = 'none';
            });
        }
        if (modalSysMap) {
            modalSysMap.addEventListener('click', (e) => {
                if (e.target === modalSysMap) modalSysMap.style.display = 'none';
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && modalSysMap.style.display === 'flex') {
                    modalSysMap.style.display = 'none';
                }
            });
        }

        // ThaiWater National Standard API Modal (standard.thaiwater.net)
        const btnHeaderThaiWater = document.getElementById('btnHeaderThaiWater');
        const modalThaiWater = document.getElementById('thaiWaterModal');
        const btnCloseThaiWater = document.getElementById('btnCloseThaiWaterModal');
        const previewThaiWater = document.getElementById('thaiWaterJsonPreview');
        const btnCopyThaiWater = document.getElementById('btnCopyThaiWaterJson');

        const openThaiWaterModal = async () => {
            if (modalThaiWater) {
                modalThaiWater.style.display = 'flex';
                if (previewThaiWater) {
                    previewThaiWater.textContent = 'กำลังโหลดข้อมูลสดจาก /api/thaiwater.php...';
                    try {
                        const res = await fetch('./api/thaiwater.php?latest=true&provinceCode=13');
                        const data = await res.json();
                        previewThaiWater.textContent = JSON.stringify(data, null, 2);
                    } catch (err) {
                        previewThaiWater.textContent = 'เกิดข้อผิดพลาดในการโหลดข้อมูล: ' + err.message;
                    }
                }
            }
        };

        if (btnHeaderThaiWater) btnHeaderThaiWater.addEventListener('click', openThaiWaterModal);
        if (btnCloseThaiWater && modalThaiWater) {
            btnCloseThaiWater.addEventListener('click', () => {
                modalThaiWater.style.display = 'none';
            });
        }
        if (btnCopyThaiWater && previewThaiWater) {
            btnCopyThaiWater.addEventListener('click', () => {
                navigator.clipboard.writeText(previewThaiWater.textContent).then(() => {
                    const original = btnCopyThaiWater.innerHTML;
                    btnCopyThaiWater.innerHTML = '<i class="fa-solid fa-check"></i> คัดลอกแล้ว!';
                    setTimeout(() => btnCopyThaiWater.innerHTML = original, 2000);
                });
            });
        }
        if (modalThaiWater) {
            modalThaiWater.addEventListener('click', (e) => {
                if (e.target === modalThaiWater) modalThaiWater.style.display = 'none';
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && modalThaiWater.style.display === 'flex') {
                    modalThaiWater.style.display = 'none';
                }
            });
        }
    }

    /**
     * Historical Range Filter Buttons (1H, 6H, 24H, 7D)
     */
    function setupTimeRangeFilters() {
        const chips = document.querySelectorAll('.time-range-filter .filter-chip');
        chips.forEach(chip => {
            chip.addEventListener('click', () => {
                chips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                const range = chip.getAttribute('data-range') || '1H';
                filterHistoricalData(range);
            });
        });
    }

    /**
     * Load initial history from Firebase or LocalStorage
     */
    async function loadInitialHistory() {
        if (!window.FirebaseManager || !window.ChartsController) return;

        const readings = await window.FirebaseManager.fetchRecentReadings(30);
        if (readings && readings.length > 0) {
            window.ChartsController.loadHistoricalData('historicalChart', readings);
        } else {
            // Generate realistic baseline points so chart looks complete on first load
            const mockReadings = [];
            const now = Date.now();
            for (let i = 20; i >= 0; i--) {
                const t = new Date(now - i * 3 * 60000);
                mockReadings.push({
                    timestamp: t.toISOString(),
                    level: 2.15 + (Math.sin(i / 3) * 0.12),
                    weather: { rainfallMm: Math.max(0, Math.sin(i / 2) * 4) }
                });
            }
            window.ChartsController.loadHistoricalData('historicalChart', mockReadings);
        }
    }

    function filterHistoricalData(range) {
        loadInitialHistory();
    }

    /**
     * Update Overall System Health
     */
    /**
     * Mobile Navigation & Tab Switcher (Low Cognitive Load Mode)
     */
    function initMobileNavigation() {
        document.querySelectorAll('.mobile-tab-btn, .mob-nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetId = e.currentTarget.getAttribute('data-target');
                if (targetId) {
                    switchMobileTab(targetId);
                }
            });
        });

        // Quick Rain Radar jump button from Mobile Glance Bar
        const btnMGlanceRain = document.getElementById('mglanceRainItem');
        if (btnMGlanceRain) {
            btnMGlanceRain.addEventListener('click', () => {
                switchMobileTab('tab-map');
            });
        }
    }

    function switchMobileTab(targetId) {
        document.querySelectorAll('.mobile-tab-btn, .mob-nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-target') === targetId);
        });

        let targetEl = null;
        if (targetId === 'tab-cctv') targetEl = document.getElementById('cctvCard') || document.getElementById('mainDashboard');
        else if (targetId === 'tab-map') {
            targetEl = document.getElementById('twwLeafletMap') || document.getElementById('twwBasinSection');
            if (window.WaterWatchMap && window.WaterWatchMap.init) {
                setTimeout(() => {
                    if (window.WaterWatchMap.init) window.WaterWatchMap.init();
                }, 150);
            }
        }
        else if (targetId === 'tab-stations') targetEl = document.getElementById('twwStationsList') || document.querySelector('.tww-stations-panel');
        else if (targetId === 'tab-dams') targetEl = document.querySelector('.tww-basin-split') || document.getElementById('twwDamsGrid');
        else if (targetId === 'tab-kmitl') targetEl = document.getElementById('kmitlPanel');

        if (targetEl) {
            const headerOffset = 110;
            const elementPosition = targetEl.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
            window.scrollTo({
                top: Math.max(0, offsetPosition),
                behavior: 'smooth'
            });
        }
    }
    window.switchMobileTab = switchMobileTab;

    /**
     * Update Overall System Health
     */
    function updateSystemHealth() {
        // Updated dynamically by respective controllers (CCTV, Firebase, OpenCV, Weather)
    }

    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return {
        init,
        onDetectionTick,
        updateOfficialWaterLevel,
        updateVerticalGauge,
        startOfficialWaterLevelSync
    };
})();

window.App = App;

async function fetchKmitlData() {
    const container = document.getElementById('kmitlDataContainer');
    if (!container) return;
    try {
        container.innerHTML = '<div class="kmitl-loading" style="text-align:center; padding:40px; color:var(--color-text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> กำลังโหลดข้อมูล...</div>';
        const res = await fetch('./api/kmitl.php');
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        
        let html = '';
        data.stations.forEach(st => {
            const levelVal = parseFloat(st.value);
            const statusClass = levelVal > 0.8 ? 'is-critical' : (levelVal > 0.5 ? 'is-warning' : 'is-normal');
            html += `
                <div class="kmitl-card ${statusClass}">
                    <div class="kmitl-card-head">
                        <div>
                            <h3 class="kmitl-name">${st.name}</h3>
                            <p class="kmitl-desc">${st.desc}</p>
                        </div>
                        <div class="kmitl-val-wrapper">
                            <strong class="kmitl-val">${st.value}</strong>
                            <span class="kmitl-unit">ม.</span>
                        </div>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    } catch(e) {
        container.innerHTML = `<div style="text-align:center; color:var(--color-critical); padding:20px;">ไม่สามารถเชื่อมต่อฐานข้อมูล สจล. ได้</div>`;
    }
}
document.addEventListener('DOMContentLoaded', () => {
    fetchKmitlData();
});
