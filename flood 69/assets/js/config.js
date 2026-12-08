/**
 * Pathum Thani Smart Water Level Monitoring System
 * ระบบตรวจจับระดับน้ำอัตโนมัติจาก CCTV + Weather + Alert Dashboard
 * เทศบาลเมืองปทุมธานี
 * 
 * Central Frontend Configuration Module (ES6 / Global Window fallback)
 */

const _initSt = (typeof window !== 'undefined' && window.INITIAL_STATION) ? window.INITIAL_STATION : null;

const APP_CONFIG = {
    // 1. System Metadata
    system: {
        name: "Water Level Monitoring Center 69",
        nameTh: "ศูนย์ตรวจจับระดับน้ำ Water Level Monitoring Center 69",
        location: _initSt ? `${_initSt.name?.th || _initSt.id} (${_initSt.waterway || 'ปทุมธานี'})` : "สวนเทพปทุม (เทศบาลเมืองปทุมธานี)",
        version: "1.0.0",
        timezone: "Asia/Bangkok",
        refreshRateMs: 300 // UI tick rate (300ms)
    },

    // 2. CCTV Stream Settings
    cctv: {
        cameraId: _initSt ? _initSt.id : "pathumthani",
        cameraName: _initSt ? (_initSt.name?.th || _initSt.id) : "สวนเทพปทุม (เทศบาลเมืองปทุมธานี)",
        // Direct stream URL (null for stations without live HLS streams)
        streamUrl: _initSt ? (_initSt.stream_url || null) : "http://101.109.253.60:8999/playlist.m3u8",
        // Fallback proxy URL for HTTPS mixed content & CORS avoidance
        proxyUrl: "./api/hls-proxy.php?url=",
        // Connection Mode: 'auto' (detects HTTPS -> proxy, HTTP -> direct), 'proxy', 'direct'
        mode: "auto",
        retryDelays: [2000, 5000, 10000], // ms retry backoff
        reconnectMaxRetries: 3,
        processingWidth: 640,
        processingHeight: 480
    },

    // 3. Water Pole & Level Calibration (Reference to Python Prototype)
    // Prototype: POLE_X_MIN = 286, POLE_X_MAX = 308, Y_300M = 230, PIXELS_PER_METER = 176.0
    // Level formula: level = 3.00 - ((waterlineY - 230) / 176.0)
    calibration: {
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
        // Blue line reference (ระดับน้ำเส้นสีฟ้าที่โคนเสา - Y=363 px in 640x480 canvas)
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
        emaAlpha: 0.25,          // Smoothed Y = (1 - alpha) * prevY + alpha * detectedY
        maxJumpMeters: 0.30,     // Outlier threshold: maximum allowed jump per frame
        maxJumpConsecutive: 3,   // Accept jump if observed consecutively N times
        confidenceThreshold: 0.60 // Min confidence (60%) to be considered certain
    },

    // 4. Detection Engine Execution
    detection: {
        targetFps: 4,            // Run CV at 3-5 FPS to preserve CPU for video playback
        intervalMs: 250,         // 1000ms / 4 FPS = 250ms
        useOpenCv: true,         // Use OpenCV.js when loaded; fallback to fast Canvas pixel analysis
        debugMode: false         // Admin debug visualization of ROI, HSV mask, and row profiles
    },

    // 5. Alert Debounce & Thresholds
    alerts: {
        warningDurationSec: 7,   // Must sustain >= 2.20m for 7 seconds to trigger WARNING
        criticalDurationSec: 4,  // Must sustain >= 2.50m for 4 seconds to trigger CRITICAL
        hysteresisMargin: 0.05,  // Critical returns to Warning when < (2.50 - 0.05 = 2.45m)
        soundAlerts: {
            warningSound: "./assets/audio/warning.wav",
            criticalSound: "./assets/audio/critical.wav",
            sirenIntervalMs: 3000
        }
    },

    // 6. Firebase Configuration
    firebase: {
        apiKey: "AIzaSyC1jcJDnwBrN6Gcx0rMwj9X-SXAatO_COo",
        authDomain: "floodbangkok-69.firebaseapp.com",
        projectId: "floodbangkok-69",
        storageBucket: "floodbangkok-69.firebasestorage.app",
        messagingSenderId: "832760906414",
        appId: "1:832760906414:web:b84efc723f4b11db34233f",
        measurementId: "G-MYRR7BGJT2",
        // Recording strategy:
        historyIntervalSec: 60,  // Save water reading every 60s
        deltaTriggerMeters: 0.03 // Save immediately if level changes >= 0.03m
    },

    // 7. Weather API Adapter Settings
    weather: {
        apiUrl: "./api/weather.php",
        pollIntervalMs: 300000,  // Refresh weather every 5 minutes (cached on PHP server)
        city: "เทศบาลเมืองปทุมธานี",
        coords: { lat: 14.0208, lng: 100.5250 }
    }
};

// Export for module systems or attach to window for plain browser environments
if (typeof module !== "undefined" && module.exports) {
    module.exports = APP_CONFIG;
} else {
    window.APP_CONFIG = APP_CONFIG;
}
