/**
 * Pathum Thani Smart Water Level Monitoring System
 * Alert Engine, Debounce State Machine & Snapshot Dispatcher
 * 
 * Features:
 * 1. Three-tier Alert State Machine: NORMAL (<2.20m), WARNING (>=2.20m), CRITICAL (>=2.50m)
 * 2. Time-window Debounce (7s for WARNING, 4s for CRITICAL) to prevent wave/noise false alarms
 * 3. Hysteresis margin (0.05m) for stable downscaling
 * 4. Automatic Evidence Snapshot Capture on state escalation
 * 5. Audio Alert dispatch (Warning beep / Critical siren)
 * 6. Recent Alert Timeline & Modal Gallery integration
 */

const AlertEngine = (function() {
    let currentStatus = 'NORMAL'; // NORMAL, WARNING, CRITICAL
    let warningTimer = null;
    let criticalTimer = null;
    let normalTimer = null;

    let warningCandidateStart = 0;
    let criticalCandidateStart = 0;
    let normalCandidateStart = 0;

    let isCriticalActive = false;
    let alertHistory = [];

    // Load persisted local alerts
    try {
        const saved = localStorage.getItem('waterAlertHistory');
        if (saved) alertHistory = JSON.parse(saved);
    } catch (e) {}

    /**
     * Evaluate incoming water reading against debounce conditions
     */
    function evaluateReading(level, confidence, weatherData) {
        const calib = window.CalibrationManager ? window.CalibrationManager.get() : {
            warningLevel: 2.20,
            criticalLevel: 2.50,
            warningDebounceSec: 7,
            criticalDebounceSec: 4,
            hysteresisMargin: 0.05
        };

        const now = Date.now();
        const warnThresh = calib.warningLevel;
        const critThresh = calib.criticalLevel;
        const hystMargin = calib.hysteresisMargin || 0.05;

        // Skip alerting if confidence is critically low (<60%)
        if (confidence < 60) {
            updateDashboardStatus(currentStatus, level, confidence, 'AI ความเชื่อมั่นต่ำ (Uncertain)');
            return currentStatus;
        }

        // 1. Condition: CRITICAL (Level >= 2.50m)
        if (level >= critThresh) {
            warningCandidateStart = 0;
            normalCandidateStart = 0;

            if (currentStatus !== 'CRITICAL') {
                if (!criticalCandidateStart) criticalCandidateStart = now;
                const elapsedSec = (now - criticalCandidateStart) / 1000;

                if (elapsedSec >= (calib.criticalDebounceSec || 4)) {
                    transitionTo('CRITICAL', level, confidence, weatherData);
                    criticalCandidateStart = 0;
                } else {
                    updateDashboardStatus(currentStatus, level, confidence, `ตรวจสอบเกณฑ์วิกฤต... (${Math.round(elapsedSec)}s)`);
                }
            } else {
                updateDashboardStatus('CRITICAL', level, confidence, 'ระดับวิกฤต (CRITICAL)');
            }
            return currentStatus;
        }

        // 2. Condition: WARNING (2.20m <= Level < 2.50m)
        if (level >= warnThresh && level < critThresh) {
            criticalCandidateStart = 0;

            if (currentStatus === 'CRITICAL') {
                // Must drop below hysteresis (e.g. < 2.45m)
                if (level < (critThresh - hystMargin)) {
                    transitionTo('WARNING', level, confidence, weatherData);
                } else {
                    updateDashboardStatus('CRITICAL', level, confidence, 'ระดับวิกฤต (เกณฑ์หน่วงลดระดับ)');
                }
            } else if (currentStatus !== 'WARNING') {
                if (!warningCandidateStart) warningCandidateStart = now;
                const elapsedSec = (now - warningCandidateStart) / 1000;

                if (elapsedSec >= (calib.warningDebounceSec || 7)) {
                    transitionTo('WARNING', level, confidence, weatherData);
                    warningCandidateStart = 0;
                } else {
                    updateDashboardStatus(currentStatus, level, confidence, `ตรวจสอบเกณฑ์เตือนภัย... (${Math.round(elapsedSec)}s)`);
                }
            } else {
                updateDashboardStatus('WARNING', level, confidence, 'เฝ้าระวัง (WARNING)');
            }
            return currentStatus;
        }

        // 3. Condition: NORMAL (Level < 2.20m)
        criticalCandidateStart = 0;
        warningCandidateStart = 0;

        if (currentStatus !== 'NORMAL') {
            if (!normalCandidateStart) normalCandidateStart = now;
            const elapsedSec = (now - normalCandidateStart) / 1000;

            // Debounce returning to normal (4 seconds)
            if (elapsedSec >= 4) {
                transitionTo('NORMAL', level, confidence, weatherData);
                normalCandidateStart = 0;
            } else {
                updateDashboardStatus(currentStatus, level, confidence, 'กำลังลดระดับสู่สภาวะปกติ...');
            }
        } else {
            updateDashboardStatus('NORMAL', level, confidence, 'ระดับน้ำปกติ (NORMAL)');
        }

        return currentStatus;
    }

    /**
     * Transition between alert states
     */
    function transitionTo(newStatus, level, confidence, weatherData) {
        const prevStatus = currentStatus;
        currentStatus = newStatus;
        console.log(`[AlertEngine] State Transition: ${prevStatus} -> ${newStatus} (Level: ${level.toFixed(2)}m)`);

        // Sound Dispatch
        if (newStatus === 'CRITICAL') {
            isCriticalActive = true;
            if (window.AudioManager) window.AudioManager.playCritical();
        } else if (newStatus === 'WARNING') {
            isCriticalActive = false;
            if (window.AudioManager) {
                window.AudioManager.stopCriticalSiren();
                window.AudioManager.playWarning();
            }
        } else {
            isCriticalActive = false;
            if (window.AudioManager) window.AudioManager.stopAll();
        }

        // Capture Evidence Snapshot for WARNING and CRITICAL
        if (newStatus === 'WARNING' || newStatus === 'CRITICAL') {
            triggerSnapshot(newStatus, level, confidence, weatherData);
        }

        // Update UI Critical Mode Banner & Border
        toggleCriticalModeUi(newStatus === 'CRITICAL', level);
        updateDashboardStatus(newStatus, level, confidence, getStatusLabel(newStatus));
    }

    /**
     * Capture CCTV frame and store alert record
     */
    async function triggerSnapshot(status, level, confidence, weatherData) {
        let snapshotDataUrl = null;
        if (window.CCTVController) {
            snapshotDataUrl = window.CCTVController.captureSnapshotDataUrl();
        }

        const now = new Date();
        const eventId = 'alert_' + now.getTime();
        const record = {
            id: eventId,
            timestamp: now.toISOString(),
            timeStr: now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            level: Number(level.toFixed(2)),
            status: status,
            confidence: Math.round(confidence),
            rainfall: weatherData ? weatherData.rainfallMm : 0,
            temperature: weatherData ? weatherData.temperature : null,
            snapshotUrl: snapshotDataUrl // Base64 DataURL or Storage URL
        };

        // Add to local history (keep last 30)
        alertHistory.unshift(record);
        if (alertHistory.length > 30) alertHistory.pop();

        try {
            localStorage.setItem('waterAlertHistory', JSON.stringify(alertHistory.slice(0, 15)));
        } catch (e) {}

        // Save to Firebase Firestore & Storage
        if (window.FirebaseManager) {
            window.FirebaseManager.saveAlertEvent(record);
        }

        // Refresh UI Timeline & Gallery
        renderAlertTimeline();
        renderSnapshotGallery();
    }

    /**
     * Update UI Visuals based on Alert Level
     */
    function updateDashboardStatus(status, level, confidence, customMessage) {
        const elStatus = document.getElementById('waterLevelStatus');
        const elCard = document.getElementById('currentWaterCard');
        const elGauge = document.getElementById('waterLevelGauge');

        let statusText = 'ปกติ (NORMAL)';
        let badgeClass = 'status-tag green';

        if (status === 'CRITICAL') {
            statusText = 'วิกฤต (CRITICAL)';
            badgeClass = 'status-tag red pulse-animation';
        } else if (status === 'WARNING') {
            statusText = 'เฝ้าระวัง (WARNING)';
            badgeClass = 'status-tag yellow';
        }

        if (elStatus) {
            elStatus.textContent = customMessage || statusText;
            elStatus.className = badgeClass;
        }

        // Confidence Indicator
        const elConf = document.getElementById('aiConfidenceVal');
        if (elConf) {
            elConf.textContent = `${Math.round(confidence)}%`;
        }

        // Live HUD summary tag
        const elLiveLevel = document.getElementById('hudLiveWaterLevel');
        if (elLiveLevel) elLiveLevel.textContent = `${level.toFixed(2)} ม.`;
    }

    /**
     * Critical Mode Header & Screen Border Alert
     */
    function toggleCriticalModeUi(isCritical, level = 2.50) {
        const banner = document.getElementById('criticalBanner');
        const cctvCard = document.getElementById('cctvCard');
        const bannerText = document.getElementById('criticalBannerText');
        const bannerTime = document.getElementById('criticalDetectedTime');

        if (isCritical) {
            if (banner) {
                banner.style.display = 'block';
                if (bannerText) {
                    bannerText.textContent = `ระดับน้ำแม่น้ำเจ้าพระยา ${level.toFixed(2)} ม. เกินเกณฑ์วิกฤต โปรดเตรียมการป้องกันน้ำท่วม`;
                }
                if (bannerTime) {
                    bannerTime.textContent = `ตรวจพบเมื่อ: ${new Date().toLocaleTimeString('th-TH')}`;
                }
            }
            if (cctvCard) cctvCard.classList.add('border-critical-pulse');
        } else {
            if (banner) banner.style.display = 'none';
            if (cctvCard) cctvCard.classList.remove('border-critical-pulse');
        }
    }

    /**
     * Render the Recent Alert Timeline (#alertTimelineList)
     */
    function renderAlertTimeline() {
        const list = document.getElementById('alertTimelineList');
        if (!list) return;

        if (alertHistory.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-circle-check text-success"></i>
                    <span>ยังไม่มีรายงานเหตุการณ์เตือนภัย ระดับน้ำอยู่ในเกณฑ์ปกติ</span>
                </div>
            `;
            return;
        }

        list.innerHTML = alertHistory.slice(0, 5).map(item => {
            const isCrit = item.status === 'CRITICAL';
            const badgeClass = isCrit ? 'badge-danger' : 'badge-warning';
            const icon = isCrit ? 'fa-triangle-exclamation' : 'fa-circle-exclamation';

            return `
                <div class="timeline-item" onclick="AlertEngine.openSnapshotModal('${item.id}')">
                    <div class="timeline-time">${item.timeStr || item.timestamp.split('T')[1].slice(0,8)}</div>
                    <div class="timeline-badge ${badgeClass}">
                        <i class="fa-solid ${icon}"></i>
                        <span>${item.status}</span>
                    </div>
                    <div class="timeline-desc">
                        ระดับน้ำ: <strong>${item.level.toFixed(2)} ม.</strong> (ความเชื่อมั่น: ${item.confidence}%)
                    </div>
                    <button class="btn-sm-view"><i class="fa-solid fa-eye"></i> ภาพ</button>
                </div>
            `;
        }).join('');
    }

    /**
     * Render Evidence Snapshot Gallery Cards
     */
    function renderSnapshotGallery(filter = 'ALL') {
        const gallery = document.getElementById('snapshotGalleryContainer');
        if (!gallery) return;

        let filtered = alertHistory;
        if (filter === 'WARNING') filtered = alertHistory.filter(a => a.status === 'WARNING');
        if (filter === 'CRITICAL') filtered = alertHistory.filter(a => a.status === 'CRITICAL');

        if (filtered.length === 0) {
            gallery.innerHTML = `
                <div class="empty-state">
                    <i class="fa-regular fa-image"></i>
                    <span>ยังไม่มีภาพบันทึกเหตุการณ์เตือนภัย</span>
                </div>
            `;
            return;
        }

        gallery.innerHTML = filtered.slice(0, 4).map(item => `
            <div class="snapshot-card" onclick="AlertEngine.openSnapshotModal('${item.id}')">
                <div class="snapshot-thumb">
                    <img src="${item.snapshotUrl || './assets/images/placeholder.jpg'}" alt="Snapshot ${item.timeStr}">
                    <span class="thumb-badge ${item.status === 'CRITICAL' ? 'red' : 'yellow'}">${item.status}</span>
                </div>
                <div class="snapshot-info">
                    <span class="info-level">ระดับน้ำ: ${item.level.toFixed(2)} ม.</span>
                    <span class="info-time">${item.timeStr}</span>
                </div>
            </div>
        `).join('');
    }

    /**
     * Open Snapshot Detail Modal
     */
    function openSnapshotModal(recordId) {
        const record = alertHistory.find(a => a.id === recordId);
        if (!record) return;

        const modal = document.getElementById('snapshotModal');
        const img = document.getElementById('modalSnapshotImg');
        const elTime = document.getElementById('modalSnapshotTime');
        const elLevel = document.getElementById('modalSnapshotLevel');
        const elStatus = document.getElementById('modalSnapshotStatus');
        const elRain = document.getElementById('modalSnapshotRain');

        if (img) img.src = record.snapshotUrl || '';
        if (elTime) elTime.textContent = record.timeStr || record.timestamp;
        if (elLevel) elLevel.textContent = `${record.level.toFixed(2)} เมตร`;
        if (elStatus) elStatus.textContent = record.status;
        if (elRain) elRain.textContent = record.rainfall !== null ? `${record.rainfall} มม.` : 'ไม่มีข้อมูล';

        if (modal) modal.style.display = 'flex';
    }

    function closeSnapshotModal() {
        const modal = document.getElementById('snapshotModal');
        if (modal) modal.style.display = 'none';
    }

    function getStatusLabel(s) {
        if (s === 'CRITICAL') return 'วิกฤต (CRITICAL)';
        if (s === 'WARNING') return 'เฝ้าระวัง (WARNING)';
        return 'ปกติ (NORMAL)';
    }

    // Modal dismiss button handler
    document.addEventListener('DOMContentLoaded', () => {
        const btnClose = document.getElementById('btnCloseSnapshotModal');
        if (btnClose) btnClose.addEventListener('click', closeSnapshotModal);

        const btnAck = document.getElementById('btnDismissCritical');
        if (btnAck) {
            btnAck.addEventListener('click', () => {
                const banner = document.getElementById('criticalBanner');
                if (banner) banner.style.display = 'none';
                if (window.AudioManager) window.AudioManager.stopCriticalSiren();
            });
        }

        renderAlertTimeline();
        renderSnapshotGallery();
    });

    function setOfficialStatus(status, level) {
        currentStatus = status || 'NORMAL';
        toggleCriticalModeUi(currentStatus === 'CRITICAL', parseFloat(level) || 0);
    }

    return {
        evaluateReading,
        setOfficialStatus,
        getCurrentStatus: () => currentStatus,
        openSnapshotModal,
        closeSnapshotModal,
        renderAlertTimeline,
        renderSnapshotGallery,
        getAlertHistory: () => alertHistory
    };
})();

window.AlertEngine = AlertEngine;
