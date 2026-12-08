/**
 * Pathum Thani Smart Water Level Monitoring System
 * HLS CCTV Stream Controller & Canvas HUD Overlay
 * 
 * Handles:
 * 1. HLS.js video streaming with native fallback
 * 2. Mixed-Content and CORS resolution via PHP proxy
 * 3. Automatic exponential backoff reconnection
 * 4. High-performance Live HUD Canvas overlay (Current Waterline, Warning, Critical lines)
 * 5. Debug ROI visualization overlay
 */

const CCTVController = (function() {
    let videoEl = null;
    let hudCanvas = null;
    let hudCtx = null;
    let hls = null;
    let isStreamLive = false;
    let streamStatus = 'CONNECTING'; // CONNECTING, LIVE, OFFLINE, RECONNECTING
    let retryCount = 0;
    let retryTimer = null;
    let animationFrameId = null;

    // HUD rendering state
    let lastResult = null;
    let showDebugRoi = false;
    let showHud = true;
    let showWaterGrid = true; // Water Level Grid Overlay from pathumthani-water-level-api-main

    // Reconnection delays (ms)
    const retryDelays = [2000, 5000, 10000];

    /**
     * Resolve effective stream URL based on protocol & CORS necessity
     */
    function getResolvedStreamUrl() {
        const config = window.APP_CONFIG && window.APP_CONFIG.cctv ? window.APP_CONFIG.cctv : null;
        if (!config || !config.streamUrl || typeof config.streamUrl !== 'string') {
            return null;
        }
        const rawUrl = config.streamUrl.trim();
        if (!rawUrl || rawUrl === 'null' || !rawUrl.includes('.m3u8')) {
            return null;
        }

        const isHttps = (window.location.protocol === 'https:');
        const isCrossOrigin = (window.location.hostname !== '101.109.253.60');
        
        // Always route through proxy when cross-origin or on HTTPS to guarantee CORS headers
        if (config.mode === 'proxy' || config.mode === 'auto' || isHttps || isCrossOrigin) {
            return config.proxyUrl + encodeURIComponent(rawUrl);
        }
        return rawUrl;
    }

    /**
     * Show clean Photo Archive standby banner when live stream is unavailable
     */
    function showPhotoOnlyStandby(reasonTitle, reasonSubtitle) {
        const elOverlay = document.getElementById('cctvStateOverlay');
        const elTitle = document.getElementById('cctvStateTitle');
        const elSubtitle = document.getElementById('cctvStateSubtitle');
        const btnRetry = document.getElementById('btnRetryStream');
        const iconSpinner = elOverlay ? elOverlay.querySelector('.state-icon-spinner') : null;

        if (videoEl) {
            videoEl.pause();
            videoEl.removeAttribute('src');
            videoEl.load();
        }

        if (iconSpinner) {
            iconSpinner.innerHTML = '<i class="fa-solid fa-camera text-cyan" style="font-size: 38px;"></i>';
        }
        if (elTitle) {
            elTitle.textContent = reasonTitle || 'สถานีนี้ให้บริการตรวจวัดผ่านภาพถ่าย (Photo Archive)';
        }
        if (elSubtitle) {
            const camName = window.APP_CONFIG?.cctv?.cameraName || 'สถานีตรวจวัด';
            elSubtitle.textContent = reasonSubtitle || `${camName} บันทึกภาพถ่ายตรวจวัดความละเอียดสูงทุก 5 นาที`;
        }
        if (btnRetry) {
            btnRetry.innerHTML = '<i class="fa-solid fa-camera"></i> สลับไปดูกล้องภาพถ่ายตรวจวัด';
            btnRetry.onclick = () => {
                if (window.PhotoViewer && typeof window.PhotoViewer.setViewMode === 'function') {
                    window.PhotoViewer.setViewMode('photo');
                }
            };
        }
        if (elOverlay) {
            elOverlay.style.display = 'flex';
        }

        // Auto-switch to Photo Viewer mode so the user sees real calibrated waterline image
        if (window.PhotoViewer && typeof window.PhotoViewer.setViewMode === 'function') {
            window.PhotoViewer.setViewMode('photo');
        }
    }

    /**
     * Initialize CCTV Controller
     */
    function init(videoElementId, canvasElementId) {
        videoEl = document.getElementById(videoElementId);
        hudCanvas = document.getElementById(canvasElementId);

        if (!videoEl || !hudCanvas) {
            console.error('[CCTVController] Video or Canvas element not found.');
            return;
        }

        hudCtx = hudCanvas.getContext('2d');

        // Responsive canvas resolution matching processing width
        hudCanvas.width = 640;
        hudCanvas.height = 480;

        // Wire up UI Controls
        const btnRetry = document.getElementById('btnRetryStream');
        if (btnRetry) {
            btnRetry.addEventListener('click', () => {
                retryCount = 0;
                startStream();
            });
        }

        const btnToggleHud = document.getElementById('btnToggleHud');
        if (btnToggleHud) {
            btnToggleHud.addEventListener('click', () => {
                showHud = !showHud;
                btnToggleHud.classList.toggle('active', showHud);
            });
        }

        const btnToggleRoi = document.getElementById('btnToggleRoi');
        if (btnToggleRoi) {
            btnToggleRoi.addEventListener('click', () => {
                showDebugRoi = !showDebugRoi;
                btnToggleRoi.classList.toggle('active', showDebugRoi);
                if (window.DetectionEngine) {
                    window.DetectionEngine.toggleDebug();
                }
            });
        }

        startStream();
        startHudRenderLoop();
    }

    /**
     * Start or restart HLS Stream
     */
    function startStream() {
        if (retryTimer) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }

        if (hls) {
            hls.destroy();
            hls = null;
        }

        const streamUrl = getResolvedStreamUrl();

        // If no stream URL or not an HLS playlist, switch to Photo Archive standby gracefully
        if (!streamUrl) {
            updateStatus('STANDBY', 'สถานีตรวจวัดผ่านภาพถ่ายความละเอียดสูง');
            showPhotoOnlyStandby();
            return;
        }

        updateStatus('CONNECTING', 'กำลังเชื่อมต่อสัญญาณ CCTV...');

        if (Hls.isSupported()) {
            hls = new Hls({
                enableWorker: true,
                lowLatencyMode: true,
                backBufferLength: 30,
                maxBufferLength: 10,
                maxMaxBufferLength: 20,
                manifestLoadingTimeOut: 8000,
                manifestLoadingMaxRetry: 2,
                fragLoadingTimeOut: 12000,
                fragLoadingMaxRetry: 2,
                xhrSetup: function(xhr, url) {
                    xhr.withCredentials = false;
                }
            });

            hls.loadSource(streamUrl);
            hls.attachMedia(videoEl);

            hls.on(Hls.Events.MANIFEST_PARSED, function() {
                console.log('[CCTV] HLS Manifest parsed. Starting playback.');
                videoEl.muted = true;
                const playPromise = videoEl.play();
                if (playPromise !== undefined) {
                    playPromise.then(() => {
                        updateStatus('LIVE', 'สัญญาณถ่ายทอดสด');
                        retryCount = 0;
                    }).catch(e => {
                        if (e.name === 'AbortError') {
                            return;
                        }
                        console.warn('[CCTV] Autoplay blocked, muted playback fallback:', e);
                        videoEl.muted = true;
                        videoEl.play().catch(() => {});
                        updateStatus('LIVE', 'สัญญาณถ่ายทอดสด (Muted)');
                    });
                }
            });

            hls.on(Hls.Events.ERROR, function(event, data) {
                // Check if manifest cannot be parsed (not an HLS stream, e.g. HTML or 404)
                if (data.details === 'manifestParsingError' || data.details === Hls.ErrorDetails?.MANIFEST_PARSING_ERROR) {
                    console.warn('[CCTV] Stream manifest cannot be parsed as HLS playlist. Entering photo standby.');
                    if (hls) {
                        hls.destroy();
                        hls = null;
                    }
                    if (retryTimer) {
                        clearTimeout(retryTimer);
                        retryTimer = null;
                    }
                    updateStatus('STANDBY', 'สัญญาณวิดีโอสดไม่พร้อมใช้งาน · กำลังแสดงภาพตรวจวัด');
                    showPhotoOnlyStandby('สถานีนี้ให้บริการตรวจวัดผ่านภาพถ่าย', 'ไม่มีสัญญาณสตรีมวิดีโอสด HLS · ระบบแสดงภาพถ่ายตรวจวัดล่าสุด');
                    return;
                }

                if (data.fatal) {
                    switch (data.type) {
                        case Hls.ErrorTypes.NETWORK_ERROR:
                            if (retryCount >= 3) {
                                console.warn('[CCTV] Maximum reconnection attempts reached. Entering photo standby.');
                                if (hls) {
                                    hls.destroy();
                                    hls = null;
                                }
                                if (retryTimer) {
                                    clearTimeout(retryTimer);
                                    retryTimer = null;
                                }
                                updateStatus('OFFLINE', 'สัญญาณ CCTV ไม่พร้อมใช้งาน · ตรวจวัดผ่านภาพถ่าย');
                                showPhotoOnlyStandby('สัญญาณ CCTV พักการเชื่อมต่อชั่วคราว', 'กรุณาตรวจสอบระดับน้ำผ่านระบบภาพถ่ายตรวจวัดความละเอียดสูง');
                            } else {
                                console.warn('[CCTV] Fatal network error. Attempting recovery...');
                                scheduleReconnect('เครือข่ายขัดข้อง กำลังเชื่อมต่อใหม่...');
                            }
                            break;
                        case Hls.ErrorTypes.MEDIA_ERROR:
                            console.warn('[CCTV] Fatal media error. Recovering media...');
                            hls.recoverMediaError();
                            break;
                        default:
                            console.warn('[CCTV] Fatal error encountered:', data.details);
                            if (hls) {
                                hls.destroy();
                                hls = null;
                            }
                            if (retryTimer) {
                                clearTimeout(retryTimer);
                                retryTimer = null;
                            }
                            updateStatus('OFFLINE', 'สัญญาณ CCTV ขัดข้อง');
                            showPhotoOnlyStandby('สัญญาณ CCTV ไม่พร้อมใช้งาน', 'ระบบได้เปลี่ยนไปแสดงผลผ่านภาพถ่ายตรวจวัดความละเอียดสูง');
                            break;
                    }
                }
            });

        } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
            // Safari Native HLS support
            videoEl.src = streamUrl;
            videoEl.addEventListener('loadedmetadata', function() {
                videoEl.play().then(() => {
                    updateStatus('LIVE', 'สัญญาณถ่ายทอดสด (Native)');
                    retryCount = 0;
                }).catch(() => {});
            });
            videoEl.addEventListener('error', function() {
                if (retryCount >= 2) {
                    showPhotoOnlyStandby('ไม่สามารถเล่นสตรีมวิดีโอนี้ได้', 'กำลังแสดงภาพถ่ายตรวจวัดล่าสุด');
                } else {
                    scheduleReconnect('Native HLS error');
                }
            });
        } else {
            updateStatus('OFFLINE', 'บราวเซอร์นี้ไม่รองรับการเล่น HLS Stream');
            showPhotoOnlyStandby('บราวเซอร์ไม่รองรับสตรีมวิดีโอ', 'กำลังแสดงภาพถ่ายตรวจวัดล่าสุด');
        }

        // Monitor video playback stalling
        videoEl.onwaiting = () => {
            if (isStreamLive) updateStatus('RECONNECTING', 'กำลังบัฟเฟอร์สัญญาณ...');
        };
        videoEl.onplaying = () => {
            updateStatus('LIVE', 'สัญญาณถ่ายทอดสด');
        };
    }

    /**
     * Reconnection scheduler with exponential backoff & max retry cap
     */
    function scheduleReconnect(reason) {
        if (retryCount >= 3) {
            console.warn('[CCTV] Maximum reconnection attempts reached. Entering offline standby.');
            updateStatus('OFFLINE', 'สัญญาณ CCTV พักการเชื่อมต่อชั่วคราว');
            showPhotoOnlyStandby('สัญญาณ CCTV พักการเชื่อมต่อชั่วคราว', 'กรุณาตรวจสอบระดับน้ำผ่านระบบภาพถ่ายตรวจวัดความละเอียดสูง');
            return;
        }
        updateStatus('RECONNECTING', reason || 'กำลังเชื่อมต่อใหม่...');
        if (retryTimer) clearTimeout(retryTimer);

        const delay = retryDelays[Math.min(retryCount, retryDelays.length - 1)];
        retryCount++;

        console.log(`[CCTV] Reconnecting in ${delay}ms (Attempt #${retryCount})...`);
        retryTimer = setTimeout(() => {
            startStream();
        }, delay);
    }

    /**
     * Update Stream Status Indicators in UI
     */
    function updateStatus(status, text) {
        streamStatus = status;
        isStreamLive = (status === 'LIVE');

        const elBadge = document.getElementById('cctvStreamStatus');
        const elOverlay = document.getElementById('cctvStateOverlay');
        const elTitle = document.getElementById('cctvStateTitle');
        const elCctvHealth = document.getElementById('valCctv');
        const elDotCctv = document.getElementById('dotCctv');

        if (elBadge) {
            const ind = elBadge.querySelector('.status-indicator');
            const txt = elBadge.querySelector('.status-text');
            if (txt) txt.textContent = status;

            if (ind) {
                ind.className = 'status-indicator';
                if (status === 'LIVE') ind.classList.add('green');
                else if (status === 'CONNECTING' || status === 'RECONNECTING') ind.classList.add('yellow');
                else ind.classList.add('red');
            }
        }

        if (elOverlay && elTitle) {
            if (status === 'LIVE') {
                elOverlay.style.display = 'none';
            } else {
                elOverlay.style.display = 'flex';
                elTitle.textContent = text || 'กำลังเชื่อมต่อ...';
            }
        }

        if (elCctvHealth) {
            elCctvHealth.textContent = status;
            elCctvHealth.className = 'health-val ' + (status === 'LIVE' ? 'text-success' : 'text-warning');
        }
        if (elDotCctv) {
            elDotCctv.className = 'health-dot ' + (status === 'LIVE' ? 'green' : 'yellow');
        }
    }

    /**
     * Receive detection result from DetectionEngine
     */
    function setDetectionResult(result) {
        lastResult = result;
        if (result && window.WaterWatchMap && typeof window.WaterWatchMap.updateCctvLevel === 'function') {
            const calib = window.CalibrationManager ? window.CalibrationManager.get() : {};
            let status = 'NORMAL';
            if (result.level >= (calib.criticalLevel || 2.50)) status = 'CRITICAL';
            else if (result.level >= (calib.warningLevel || 2.20)) status = 'WARNING';
            window.WaterWatchMap.updateCctvLevel(result.level, status);
        }
    }

    /**
     * Draw Live HUD Overlay on Canvas
     */
    function drawHud() {
        if (!hudCtx || !hudCanvas) return;
        const w = hudCanvas.width;
        const h = hudCanvas.height;

        hudCtx.clearRect(0, 0, w, h);

        const calib = window.CalibrationManager ? window.CalibrationManager.get() : (window.APP_CONFIG.calibration || {});
        const warnY = window.CalibrationManager ? window.CalibrationManager.levelToPixel(calib.warningLevel || 2.20) : 363;
        const critY = window.CalibrationManager ? window.CalibrationManager.levelToPixel(calib.criticalLevel || 2.50) : 318;

        if (!showHud) return;

        // 0. Water Level Reference Grid (Every 0.1m green line & red detected waterline matching pathumthani-water-level-api-main)
        if (showWaterGrid) {
            hudCtx.save();
            const curY = (lastResult && lastResult.smoothedY) ? lastResult.smoothedY : 363;
            const curLvl = (lastResult && lastResult.level) ? lastResult.level : 2.20;

            // Draw horizontal ticks from 4.0m down to 1.5m every 0.1m
            for (let lvl = 4.0; lvl >= 1.5; lvl = Math.round((lvl - 0.1) * 10) / 10) {
                const y = window.CalibrationManager ? window.CalibrationManager.levelToPixel(lvl) : (227 + (3.0 - lvl) * 176);
                if (y < 4 || y > h - 4) continue;

                const isWaterline = Math.abs(y - curY) < 4 || Math.abs(lvl - curLvl) < 0.05;
                if (isWaterline) {
                    // Solid bright RED line matching pathumthani-water-level-api-main
                    hudCtx.beginPath();
                    hudCtx.strokeStyle = '#ff1a1a';
                    hudCtx.lineWidth = 2.5;
                    hudCtx.moveTo(0, y);
                    hudCtx.lineTo(w, y);
                    hudCtx.stroke();

                    // Left badge
                    hudCtx.fillStyle = '#ff1a1a';
                    hudCtx.font = 'bold 12px Consolas, monospace, sans-serif';
                    hudCtx.fillText(`${lvl.toFixed(1)}m`, 8, Math.max(14, y - 4));
                } else if (y <= curY) {
                    // Above water surface: Green horizontal reference line matching user's image!
                    hudCtx.beginPath();
                    hudCtx.strokeStyle = 'rgba(0, 255, 60, 0.55)';
                    hudCtx.lineWidth = 1.2;
                    hudCtx.moveTo(0, y);
                    hudCtx.lineTo(w, y);
                    hudCtx.stroke();

                    // Left green level badge
                    hudCtx.fillStyle = 'rgba(0, 255, 60, 0.95)';
                    hudCtx.font = '11px Consolas, monospace, sans-serif';
                    hudCtx.fillText(`${lvl.toFixed(1)}m`, 8, Math.max(14, y - 4));
                }
            }

            // Top-Right Status Banner matching pathumthani-water-level-api-main
            hudCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
            hudCtx.fillRect(w - 235, 8, 225, 48);
            hudCtx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            hudCtx.lineWidth = 1;
            hudCtx.strokeRect(w - 235, 8, 225, 48);

            hudCtx.fillStyle = '#ffffff';
            hudCtx.font = 'bold 11px Consolas, monospace, sans-serif';
            hudCtx.fillText('TESSABAN MUANGPATHUM', w - 225, 27);
            hudCtx.fillStyle = '#00dcff';
            hudCtx.font = 'bold 12px Consolas, monospace, sans-serif';
            hudCtx.fillText('WATER LEVEL: ' + curLvl.toFixed(2) + ' M', w - 225, 45);

            hudCtx.restore();
        }

        // 1. Draw Critical Threshold Line (Red Dashed)
        hudCtx.save();
        hudCtx.beginPath();
        hudCtx.setLineDash([8, 5]);
        hudCtx.strokeStyle = 'rgba(255, 59, 48, 0.9)';
        hudCtx.lineWidth = 2;
        hudCtx.moveTo(0, critY);
        hudCtx.lineTo(w, critY);
        hudCtx.stroke();

        // Label for Critical Line
        hudCtx.fillStyle = 'rgba(255, 59, 48, 0.85)';
        hudCtx.fillRect(10, critY - 22, 160, 20);
        hudCtx.fillStyle = '#ffffff';
        hudCtx.font = 'bold 11px Inter, sans-serif';
        hudCtx.fillText(`⚠ CRITICAL ${(calib.criticalLevel || 2.50).toFixed(2)} M`, 16, critY - 8);
        hudCtx.restore();

        // 2. Draw Warning Threshold Line (Orange Dashed)
        hudCtx.save();
        hudCtx.beginPath();
        hudCtx.setLineDash([6, 4]);
        hudCtx.strokeStyle = 'rgba(255, 176, 32, 0.9)';
        hudCtx.lineWidth = 2;
        hudCtx.moveTo(0, warnY);
        hudCtx.lineTo(w, warnY);
        hudCtx.stroke();

        // Label for Warning Line
        hudCtx.fillStyle = 'rgba(255, 176, 32, 0.85)';
        hudCtx.fillRect(10, warnY - 22, 160, 20);
        hudCtx.fillStyle = '#101010';
        hudCtx.font = 'bold 11px Inter, sans-serif';
        hudCtx.fillText(`⚡ WARNING ${(calib.warningLevel || 2.20).toFixed(2)} M`, 16, warnY - 8);
        hudCtx.restore();

        // 3. Draw Detected Current Waterline (Solid with Glow & Pointer)
        if (lastResult && lastResult.smoothedY) {
            const curY = lastResult.smoothedY;
            const level = lastResult.level || 0;
            const isWarn = level >= (calib.warningLevel || 2.20);
            const isCrit = level >= (calib.criticalLevel || 2.50);

            let waterColor = '#30d158'; // Normal green/cyan
            let tagBg = 'rgba(48, 209, 88, 0.9)';
            let textColor = '#ffffff';

            if (isCrit) {
                waterColor = '#ff3b30';
                tagBg = 'rgba(255, 59, 48, 0.95)';
            } else if (isWarn) {
                waterColor = '#ffb020';
                tagBg = 'rgba(255, 176, 32, 0.95)';
                textColor = '#000000';
            }

            hudCtx.save();
            hudCtx.shadowColor = waterColor;
            hudCtx.shadowBlur = 12;
            hudCtx.strokeStyle = waterColor;
            hudCtx.lineWidth = 3;
            hudCtx.beginPath();
            hudCtx.moveTo(0, curY);
            hudCtx.lineTo(w, curY);
            hudCtx.stroke();

            // High-contrast cyan/blue core line matching user's blue waterline
            hudCtx.beginPath();
            hudCtx.strokeStyle = '#00f0ff';
            hudCtx.lineWidth = 1.5;
            hudCtx.moveTo(0, curY);
            hudCtx.lineTo(w, curY);
            hudCtx.stroke();

            // Right-aligned pointer tag: "← CURRENT WATER X.XX M"
            const tagText = `← WATER ${level.toFixed(2)} M`;
            hudCtx.font = 'bold 12px Inter, sans-serif';
            const textWidth = hudCtx.measureText(tagText).width;
            const tagX = Math.min(w - textWidth - 25, Math.max(calib.poleXMax + 15, 200));

            hudCtx.fillStyle = tagBg;
            hudCtx.beginPath();
            hudCtx.roundRect(tagX, curY - 13, textWidth + 16, 26, 6);
            hudCtx.fill();

            hudCtx.fillStyle = textColor;
            hudCtx.fillText(tagText, tagX + 8, curY + 4);
            hudCtx.restore();
        }

        // 4. Debug ROI bounding box if enabled
        if (showDebugRoi) {
            hudCtx.save();
            const xMin = calib.poleXMin || 286;
            const xMax = calib.poleXMax || 340;
            const yMin = calib.roiYMin || 230;
            const yMax = calib.roiYMax || 460;

            // Pole ROI
            hudCtx.strokeStyle = 'rgba(0, 220, 255, 0.9)';
            hudCtx.lineWidth = 2;
            hudCtx.strokeRect(xMin, yMin, xMax - xMin, yMax - yMin);
            hudCtx.fillStyle = 'rgba(0, 220, 255, 0.2)';
            hudCtx.fillRect(xMin, yMin, xMax - xMin, yMax - yMin);
            hudCtx.fillStyle = '#00dcff';
            hudCtx.font = '10px Inter, sans-serif';
            hudCtx.fillText(`ROI Pole [${xMin}-${xMax}]`, xMin, yMin - 6);

            // Surface ROI (Left blue line region)
            const sRoi = calib.surfaceRoi || { xMin: 40, xMax: 220, yMin: 250, yMax: 330 };
            hudCtx.strokeStyle = 'rgba(90, 200, 250, 0.7)';
            hudCtx.setLineDash([4, 4]);
            hudCtx.strokeRect(sRoi.xMin, sRoi.yMin, sRoi.xMax - sRoi.xMin, sRoi.yMax - sRoi.yMin);
            hudCtx.fillStyle = 'rgba(90, 200, 250, 0.12)';
            hudCtx.fillRect(sRoi.xMin, sRoi.yMin, sRoi.xMax - sRoi.xMin, sRoi.yMax - sRoi.yMin);
            hudCtx.fillStyle = '#5ac8fa';
            hudCtx.fillText(`Surface Water ROI [${sRoi.xMin}-${sRoi.xMax}]`, sRoi.xMin, sRoi.yMin - 4);

            // Waterline reference guide
            const blueY = calib.defaultWaterlineY || 363;
            hudCtx.setLineDash([6, 3]);
            hudCtx.strokeStyle = '#00dcff';
            hudCtx.lineWidth = 2;
            hudCtx.beginPath();
            hudCtx.moveTo(0, blueY);
            hudCtx.lineTo(w, blueY);
            hudCtx.stroke();
            hudCtx.fillStyle = '#00dcff';
            hudCtx.fillText(`ระดับน้ำอ้างอิง ${(calib.defaultWaterLevel || 2.20).toFixed(2)} M (Y=${Math.round(blueY)})`, 12, blueY - 5);

            hudCtx.restore();
        }
    }

    /**
     * Start animation loop for HUD rendering
     */
    function startHudRenderLoop() {
        function loop() {
            drawHud();
            animationFrameId = requestAnimationFrame(loop);
        }
        loop();
    }

    /**
     * Capture CCTV Frame + HUD as snapshot image
     */
    function captureSnapshotDataUrl() {
        const snapCanvas = document.getElementById('snapshotExportCanvas') || document.createElement('canvas');
        snapCanvas.width = 640;
        snapCanvas.height = 480;
        const ctx = snapCanvas.getContext('2d');

        // Draw current video frame
        if (videoEl && videoEl.readyState >= 2) {
            ctx.drawImage(videoEl, 0, 0, 640, 480);
        } else {
            ctx.fillStyle = '#051020';
            ctx.fillRect(0, 0, 640, 480);
        }

        // Draw HUD overlay onto snapshot canvas
        if (hudCanvas) {
            ctx.drawImage(hudCanvas, 0, 0, 640, 480);
        }

        // Watermark: Timestamp, Station Name, Level
        const calib = window.CalibrationManager ? window.CalibrationManager.get() : {};
        const level = lastResult ? lastResult.level.toFixed(2) : '--';
        const nowStr = new Date().toLocaleString('th-TH');

        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(0, 440, 640, 40);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px Prompt, Inter, sans-serif';
        ctx.fillText(`สถานี: ${window.APP_CONFIG.system.location} | ระดับน้ำ: ${level} ม. | เวลา: ${nowStr}`, 14, 465);

        return snapCanvas.toDataURL('image/jpeg', 0.85);
    }

    function toggleGrid() {
        showWaterGrid = !showWaterGrid;
        drawHud();
        return showWaterGrid;
    }

    function toggleHud() {
        showHud = !showHud;
        drawHud();
        return showHud;
    }

    function toggleDebugRoi() {
        showDebugRoi = !showDebugRoi;
        drawHud();
        return showDebugRoi;
    }

    function switchStation(stationConfig) {
        if (!stationConfig) return;

        if (retryTimer) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }
        retryCount = 0;

        const rawStream = stationConfig.stream_url;
        const targetStreamUrl = (rawStream && typeof rawStream === 'string' && rawStream.includes('.m3u8')) ? rawStream : null;
        const currentStreamUrl = window.APP_CONFIG && window.APP_CONFIG.cctv ? window.APP_CONFIG.cctv.streamUrl : null;
        const currentCameraId = window.APP_CONFIG && window.APP_CONFIG.cctv ? window.APP_CONFIG.cctv.cameraId : null;

        // If already playing this station stream, do not interrupt playback
        const isSameStation = (currentCameraId === stationConfig.id);
        const isSameUrl = (currentStreamUrl === targetStreamUrl);

        if (window.APP_CONFIG && window.APP_CONFIG.cctv) {
            window.APP_CONFIG.cctv.cameraId = stationConfig.id;
            window.APP_CONFIG.cctv.cameraName = stationConfig.name?.th || stationConfig.id;
            window.APP_CONFIG.cctv.streamUrl = targetStreamUrl;
        }

        const elSubtitle = document.getElementById('cctvStateSubtitle');
        if (elSubtitle) {
            elSubtitle.textContent = `สถานี: ${stationConfig.name?.th || stationConfig.id}`;
        }

        // If station has no live HLS stream
        if (!targetStreamUrl) {
            if (hls) {
                hls.destroy();
                hls = null;
            }
            showPhotoOnlyStandby('สถานีนี้ให้บริการตรวจวัดผ่านภาพถ่าย (Photo Archive)', `${stationConfig.name?.th || stationConfig.id} ตรวจวัดด้วยภาพถ่ายความละเอียดสูงทุก 5 นาที`);
            return;
        }

        if (isSameStation && isSameUrl && hls && (isStreamLive || streamStatus === 'CONNECTING')) {
            return;
        }

        // Restart stream for new station
        startStream();
    }

    return {
        init,
        startStream,
        switchStation,
        setDetectionResult,
        captureSnapshotDataUrl,
        toggleGrid,
        toggleHud,
        toggleDebugRoi,
        isGridVisible: () => showWaterGrid,
        isHudVisible: () => showHud,
        getVideoElement: () => videoEl,
        isLive: () => isStreamLive,
        getStatus: () => streamStatus
    };
})();

window.CCTVController = CCTVController;
