/**
 * Pathum Thani Smart Water Level Monitoring System
 * Central Water Level Calibration Manager
 * 
 * Fully integrated with pathumthani-water-level-api-main:
 * - Piecewise-linear point interpolation (points array)
 * - Exact level-to-pixel and pixel-to-level mapping
 * - Synchronized with /api/calibration & Firebase
 */

const CalibrationManager = (function() {
    // 1. Piecewise Linear Calibration Points from pathumthani-water-level-api-main
    // Calibrated on 640x480 full-frame coordinate space
    const defaultPoints = [
        [59, 3.8], [80, 3.7], [102, 3.6], [123, 3.5], [145, 3.4], [166, 3.3],
        [186, 3.2], [205, 3.1], [227, 3.0], [246, 2.9], [265, 2.8], [284, 2.7],
        [301, 2.6], [318, 2.5], [334, 2.4], [349, 2.3], [363, 2.2], [381, 2.1],
        [396, 2.0], [411, 1.9], [425, 1.8], [438, 1.7], [450, 1.6], [466, 1.5],
        [478, 1.4]
    ];

    // Default calibration values
    const defaults = {
        poleXMin: 286,
        poleXMax: 308,
        roiYMin: 210,
        roiYMax: 440,
        yReference: 227,
        referenceLevel: 3.00,
        pixelsPerMeter: 176.0,
        warningLevel: 2.20,
        criticalLevel: 2.50,
        saturationThreshold: 110,
        defaultWaterlineY: 363,
        defaultWaterLevel: 2.20,
        blueLineLevel: 2.20,
        blueLineY: 363,
        surfaceRoi: {
            xMin: 40,
            xMax: 220,
            yMin: 250,
            yMax: 330
        },
        emaAlpha: 0.25,
        maxJumpMeters: 0.30,
        detectionFps: 4,
        warningDebounceSec: 7,
        criticalDebounceSec: 4,
        hysteresisMargin: 0.05,
        points: defaultPoints
    };

    // Current active calibration parameters
    let current = Object.assign({}, defaults);

    // Merge from window.APP_CONFIG if available
    if (window.APP_CONFIG && window.APP_CONFIG.calibration) {
        current = Object.assign(current, window.APP_CONFIG.calibration);
    }

    // Invalidate stale cached calibration from previous versions (version key: v2_offset)
    try {
        const calVer = localStorage.getItem('waterCalibVersion');
        if (calVer !== '2.1.0') {
            localStorage.removeItem('waterCalibration');
            localStorage.setItem('waterCalibVersion', '2.1.0');
        } else {
            const saved = localStorage.getItem('waterCalibration');
            if (saved) {
                const parsed = JSON.parse(saved);
                current = Object.assign(current, parsed);
                if (!current.points || current.points.length < 5) {
                    current.points = defaultPoints;
                }
            }
        }
    } catch (e) {}

    // Also fetch latest calibration points from /api/calibration if available
    (async function fetchServerCalibration() {
        try {
            const res = await fetch('./api/calibration.php');
            if (res.ok) {
                const data = await res.json();
                if (data.points && Array.isArray(data.points) && data.points.length >= 5) {
                    current.points = data.points;
                    console.log('[CalibrationManager] Server calibration loaded:', data.points.length, 'points');
                }
            }
        } catch (err) {
            // Offline or fallback to local defaults
        }
    })();

    /**
     * Piecewise-Linear Interpolation: Pixel Y -> Level (m)
     * Directly ported from pathumthani-water-level-api-main/app.py
     */
    function pixelToLevel(y) {
        if (typeof y !== 'number' || isNaN(y)) return current.defaultWaterLevel || 2.36;
        const pts = (current.points && current.points.length >= 2) ? current.points : defaultPoints;

        // Exact match
        for (let i = 0; i < pts.length; i++) {
            if (Math.abs(y - pts[i][0]) < 0.001) return pts[i][1];
        }

        // Extrapolate or interpolate
        const first = pts[0];
        const last = pts[pts.length - 1];
        let seg1, seg2;

        if (y < first[0]) {
            seg1 = pts[0];
            seg2 = pts[1];
        } else if (y > last[0]) {
            seg1 = pts[pts.length - 2];
            seg2 = pts[pts.length - 1];
        } else {
            for (let i = 0; i < pts.length - 1; i++) {
                if (pts[i][0] <= y && y <= pts[i + 1][0]) {
                    seg1 = pts[i];
                    seg2 = pts[i + 1];
                    break;
                }
            }
        }

        if (!seg1 || !seg2 || seg1[0] === seg2[0]) {
            // Linear fallback
            const lvl = current.referenceLevel - ((y - current.yReference) / current.pixelsPerMeter);
            return Math.max(0, Math.round(lvl * 100) / 100);
        }

        const t = (y - seg1[0]) / (seg2[0] - seg1[0]);
        const calculated = seg1[1] + (seg2[1] - seg1[1]) * t;
        return Math.max(0, Math.round(calculated * 100) / 100);
    }

    /**
     * Inverse Mapping: Level (m) -> Pixel Y
     * Directly ported from pathumthani-water-level-api-main/app.py
     */
    function levelToPixel(level) {
        if (typeof level !== 'number' || isNaN(level)) return current.defaultWaterlineY || 343;
        const pts = (current.points && current.points.length >= 2) ? current.points : defaultPoints;

        // Exact match
        for (let i = 0; i < pts.length; i++) {
            if (Math.abs(level - pts[i][1]) < 0.001) return pts[i][0];
        }

        const maxLevelPt = pts[0];
        const minLevelPt = pts[pts.length - 1];
        let seg1, seg2;

        if (level > maxLevelPt[1]) {
            seg1 = pts[0];
            seg2 = pts[1];
        } else if (level < minLevelPt[1]) {
            seg1 = pts[pts.length - 2];
            seg2 = pts[pts.length - 1];
        } else {
            for (let i = 0; i < pts.length - 1; i++) {
                const l1 = pts[i][1];
                const l2 = pts[i + 1][1];
                if ((l1 >= level && level >= l2) || (l1 <= level && level <= l2)) {
                    seg1 = pts[i];
                    seg2 = pts[i + 1];
                    break;
                }
            }
        }

        if (!seg1 || !seg2 || seg1[1] === seg2[1]) {
            // Linear fallback
            const y = current.yReference + (current.referenceLevel - level) * current.pixelsPerMeter;
            return Math.round(y);
        }

        const t = (level - seg1[1]) / (seg2[1] - seg1[1]);
        const y = seg1[0] + (seg2[0] - seg1[0]) * t;
        return Math.round(y);
    }

    function get() {
        return Object.assign({}, current);
    }

    function update(newVals) {
        current = Object.assign(current, newVals);
        try {
            localStorage.setItem('waterCalibration', JSON.stringify(current));
        } catch (e) {}
        return current;
    }

    function reset() {
        current = Object.assign({}, defaults);
        try {
            localStorage.removeItem('waterCalibration');
        } catch (e) {}
        return current;
    }

    async function saveToFirebase() {
        let savedApi = false;
        let res = null;
        try {
            const apiPath = window.location.pathname.includes('/admin/') ? '../api/calibration.php' : './api/calibration.php';
            const request = {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(current)
            };
            // The server only accepts this from a logged-in admin (session cookie + CSRF token, see admin-auth.js)
            res = window.AdminAuth ? await window.AdminAuth.fetchWrite(apiPath, request) : await fetch(apiPath, request);
            if (res.ok) {
                savedApi = true;
                console.log('[Calibration] Synced to local PHP calibration.json');
            }
        } catch (e) {
            console.warn('[Calibration] Local API save warning:', e);
        }

        // Server refused the save (not logged in, or a server-side error): tell the caller instead of reporting success
        if (res && !res.ok) {
            const info = await res.json().catch(() => null);
            const reason = res.status === 401
                ? 'ต้องเข้าสู่ระบบผู้ดูแลก่อน'
                : ((info && info.message) || ('เซิร์ฟเวอร์ตอบ HTTP ' + res.status));
            throw new Error(reason + ' — ค่าที่แก้ยังไม่ถูกบันทึกลงเซิร์ฟเวอร์');
        }

        if (!window.FirebaseManager) return savedApi;
        const db = window.FirebaseManager.getDb();
        if (!db) return savedApi;

        try {
            await db.collection('calibration').doc('default').set({
                ...current,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            console.log('[Calibration] Successfully synced calibration to Firestore.');
            return true;
        } catch (err) {
            console.error('[Calibration] Failed to save to Firestore:', err);
            return savedApi;
        }
    }

    async function loadFromFirebase() {
        if (!window.FirebaseManager) return false;
        const db = window.FirebaseManager.getDb();
        if (!db) return false;

        try {
            const doc = await db.collection('calibration').doc('default').get();
            if (doc.exists) {
                const data = doc.data();
                update(data);
                console.log('[Calibration] Loaded calibration from Firestore:', data);
                return true;
            }
        } catch (err) {
            console.warn('[Calibration] Could not load from Firestore, using local defaults:', err);
        }
        return false;
    }

    function alignToBlueLine() {
        return update({
            defaultWaterlineY: 363,
            defaultWaterLevel: 2.20,
            blueLineLevel: 2.20,
            blueLineY: 363,
            roiYMin: 210,
            roiYMax: 440,
            poleXMin: 286,
            poleXMax: 308,
            yReference: 227,
            referenceLevel: 3.00,
            pixelsPerMeter: 176.0,
            points: defaultPoints
        });
    }

    return {
        get,
        update,
        reset,
        alignToBlueLine,
        pixelToLevel,
        levelToPixel,
        saveToFirebase,
        loadFromFirebase,
        defaults,
        defaultPoints
    };
})();

window.CalibrationManager = CalibrationManager;
