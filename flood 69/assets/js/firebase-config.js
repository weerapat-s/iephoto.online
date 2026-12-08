/**
 * Pathum Thani Smart Water Level Monitoring System
 * Firebase Modular SDK Setup & Helper Wrapper
 * 
 * Manages Firestore Database, Firebase Storage, and Throttled Data Recording.
 * Includes graceful offline fallback to localStorage.
 */

const FirebaseManager = (function() {
    let app = null;
    let db = null;
    let storage = null;
    let auth = null;
    let isInitialized = false;

    // Recording throttle state
    let lastSaveTimestamp = 0;
    let lastSavedLevel = 0;
    let lastSavedStatus = 'NORMAL';

    /**
     * Initialize Firebase App and Services
     */
    function init() {
        if (isInitialized) return { app, db, storage, auth };

        const config = (window.APP_CONFIG && window.APP_CONFIG.firebase) ? 
            window.APP_CONFIG.firebase : null;

        if (!config || !window.firebase) {
            console.warn("[FirebaseManager] Firebase SDK or configuration not ready. Running in offline/local storage mode.");
            updateHealthUi(false, 'OFFLINE (LOCAL CACHE)');
            return null;
        }

        try {
            if (!firebase.apps || firebase.apps.length === 0) {
                app = firebase.initializeApp(config);
            } else {
                app = firebase.app();
            }

            db = firebase.firestore ? firebase.firestore() : null;
            storage = firebase.storage ? firebase.storage() : null;
            auth = firebase.auth ? firebase.auth() : null;
            isInitialized = true;

            console.log("[FirebaseManager] Initialized successfully with project:", config.projectId);
            updateHealthUi(true, 'CONNECTED');
            return { app, db, storage, auth };
        } catch (error) {
            console.error("[FirebaseManager] Initialization failed:", error);
            updateHealthUi(false, 'CONN ERROR');
            return null;
        }
    }

    function updateHealthUi(isOk, text) {
        const elDot = document.getElementById('dotFirebase');
        const elVal = document.getElementById('valFirebase');
        if (elDot) elDot.className = 'health-dot ' + (isOk ? 'green' : 'yellow');
        if (elVal) {
            elVal.textContent = text;
            elVal.className = 'health-val ' + (isOk ? 'text-success' : 'text-warning');
        }
    }

    /**
     * Throttled Water Reading Storage
     * Saves to Firestore collection 'water_readings'
     * Strategy: Save every 60s OR level change >= 0.03m OR alert state change
     */
    async function recordWaterReading(readingData, weatherData) {
        const now = Date.now();
        const level = readingData.level;
        const status = readingData.status || 'NORMAL';

        const elapsedSec = (now - lastSaveTimestamp) / 1000;
        const levelDelta = Math.abs(level - lastSavedLevel);
        const statusChanged = (status !== lastSavedStatus);

        const shouldSave = (elapsedSec >= 60) || (levelDelta >= 0.03) || statusChanged;
        if (!shouldSave) return false;

        const docData = {
            timestamp: new Date().toISOString(),
            cameraId: window.APP_CONFIG.cctv.cameraId || 'PTT001',
            cameraName: window.APP_CONFIG.cctv.cameraName || 'สะพานปทุมธานี 1',
            level: Number(level.toFixed(2)),
            rawLevel: Number(readingData.rawLevel ? readingData.rawLevel.toFixed(2) : level.toFixed(2)),
            waterlineY: Math.round(readingData.smoothedY || 0),
            status: status,
            confidence: Math.round(readingData.confidence || 0),
            weather: weatherData ? {
                condition: weatherData.condition || 'Clear',
                rainfallMm: weatherData.rainfallMm || 0,
                temperature: weatherData.temperature || 0,
                humidity: weatherData.humidity || 0
            } : null
        };

        lastSaveTimestamp = now;
        lastSavedLevel = level;
        lastSavedStatus = status;

        // Try writing to Firestore
        if (db) {
            try {
                await db.collection('water_readings').add(docData);
                console.log(`[Firebase] Saved water reading: ${level.toFixed(2)}m (${status})`);
                updateHealthUi(true, 'ONLINE (RECORDED)');
                return true;
            } catch (err) {
                console.warn('[Firebase] Firestore write failed, caching to localStorage:', err);
                cacheLocally('water_readings', docData);
                updateHealthUi(false, 'LOCAL CACHED');
            }
        } else {
            cacheLocally('water_readings', docData);
        }
        return false;
    }

    /**
     * Save Alert Event immediately to 'alerts' collection
     */
    async function saveAlertEvent(alertData) {
        const payload = {
            timestamp: alertData.timestamp || new Date().toISOString(),
            type: alertData.status,
            waterLevel: alertData.level,
            confidence: alertData.confidence,
            rainfall: alertData.rainfall || 0,
            acknowledged: false,
            snapshotUrl: alertData.snapshotUrl || null
        };

        if (db) {
            try {
                await db.collection('alerts').add(payload);
                console.log(`[Firebase] Saved alert event: ${alertData.status}`);
                return true;
            } catch (err) {
                console.warn('[Firebase] Failed to write alert to Firestore:', err);
                cacheLocally('alerts', payload);
            }
        } else {
            cacheLocally('alerts', payload);
        }
        return false;
    }

    /**
     * LocalStorage fallback caching
     */
    function cacheLocally(collectionName, data) {
        try {
            const key = 'fb_cache_' + collectionName;
            const existing = JSON.parse(localStorage.getItem(key) || '[]');
            existing.unshift(data);
            if (existing.length > 50) existing.pop();
            localStorage.setItem(key, JSON.stringify(existing));
        } catch (e) {}
    }

    /**
     * Fetch recent historical readings
     */
    async function fetchRecentReadings(limit = 60) {
        if (!db) {
            try {
                return JSON.parse(localStorage.getItem('fb_cache_water_readings') || '[]');
            } catch (e) {
                return [];
            }
        }

        try {
            const snapshot = await db.collection('water_readings')
                .orderBy('timestamp', 'desc')
                .limit(limit)
                .get();

            const results = [];
            snapshot.forEach(doc => results.push(doc.data()));
            return results.reverse();
        } catch (err) {
            console.warn('[Firebase] Query readings failed:', err);
            return JSON.parse(localStorage.getItem('fb_cache_water_readings') || '[]');
        }
    }

    return {
        init,
        getDb: () => { if (!isInitialized) init(); return db; },
        getStorage: () => { if (!isInitialized) init(); return storage; },
        getAuth: () => { if (!isInitialized) init(); return auth; },
        recordWaterReading,
        saveAlertEvent,
        fetchRecentReadings,
        isConnected: () => isInitialized && db !== null
    };
})();

window.FirebaseManager = FirebaseManager;
