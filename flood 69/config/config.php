<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * ระบบตรวจจับระดับน้ำอัตโนมัติจาก CCTV + Weather + Alert Dashboard
 * เทศบาลเมืองปทุมธานี
 * 
 * Central PHP Configuration File
 * สามารถอัปโหลดขึ้น PHP Shared Hosting ผ่าน FTP ได้ทันทีโดยไม่ต้องใช้ Composer
 */

// ป้องกัน Direct Access หากจำเป็น
if (!defined('APP_INIT')) {
    define('APP_INIT', true);
}

// 1. System Info
define('SYSTEM_NAME', 'Water Level Monitoring Center 69');
define('SYSTEM_NAME_TH', 'ศูนย์ตรวจจับระดับน้ำ Water Level Monitoring Center 69');
define('SYSTEM_VERSION', '1.0.0');
define('APP_ENV', 'production'); // 'development' หรือ 'production'
define('TIMEZONE', 'Asia/Bangkok');
date_default_timezone_set(TIMEZONE);

// 2. CCTV Stream Configuration
// HLS Stream: http://101.109.253.60:8999/playlist.m3u8
define('CCTV_DEFAULT_ID', 'PTT001');
define('CCTV_DEFAULT_NAME', 'สะพานปทุมธานี 1 (แม่น้ำเจ้าพระยา)');
define('CCTV_STREAM_URL', 'http://101.109.253.60:8999/playlist.m3u8');

// HLS Stream Connection Mode:
// - 'proxy': ผ่าน /api/hls-proxy.php เพื่อแก้ปัญหา Mixed Content (HTTPS -> HTTP) และ CORS
// - 'direct': เรียกตรงไปยัง CCTV Server (กรณีเปิดเว็บผ่าน HTTP หรือกล้องรองรับ HTTPS+CORS)
define('CCTV_STREAM_MODE', 'proxy');

// 3. Default Water Level Calibration
// อ้างอิงจาก Python Prototype:
// POLE_X_MIN = 286, POLE_X_MAX = 308, Y_300M = 230, PIXELS_PER_METER = 176.0
// Warning = 2.20 m, Critical = 2.50 m
$DEFAULT_CALIBRATION = [
    'cameraId' => CCTV_DEFAULT_ID,
    'poleXMin' => 286,
    'poleXMax' => 308,
    'roiYMin' => 180,
    'roiYMax' => 470,
    'yReference' => 230,
    'referenceLevel' => 3.00,
    'pixelsPerMeter' => 176.0,
    'warningLevel' => 2.20,
    'criticalLevel' => 2.50,
    'saturationThreshold' => 110,
    'emaAlpha' => 0.30,
    'maxJumpMeters' => 0.30,
    'detectionFps' => 4,
    'warningDebounceSec' => 7,
    'criticalDebounceSec' => 4,
    'hysteresisMargin' => 0.05
];

// 4. Firebase Configuration
$FIREBASE_CONFIG = [
    'apiKey' => 'AIzaSyC1jcJDnwBrN6Gcx0rMwj9X-SXAatO_COo',
    'authDomain' => 'floodbangkok-69.firebaseapp.com',
    'projectId' => 'floodbangkok-69',
    'storageBucket' => 'floodbangkok-69.firebasestorage.app',
    'messagingSenderId' => '832760906414',
    'appId' => '1:832760906414:web:b84efc723f4b11db34233f',
    'measurementId' => 'G-MYRR7BGJT2'
];

// 5. Weather Provider Configuration
// รองรับ: 'open-meteo' (ไม่ต้องใช้ API key, พิกัดปทุมธานี), 'tmd', 'openweathermap'
define('WEATHER_PROVIDER', 'open-meteo');
define('WEATHER_LAT', 14.0208); // Pathum Thani Municipality Latitude
define('WEATHER_LNG', 100.5250); // Pathum Thani Municipality Longitude
define('WEATHER_CITY', 'ปทุมธานี');
define('WEATHER_CACHE_DURATION', 600); // 10 minutes cache in seconds
define('WEATHER_CACHE_FILE', __DIR__ . '/../cache/weather_cache.json');

// 6. Security & Admin Defaults
define('ADMIN_SESSION_KEY', 'ptt_flood_admin_auth');
define('MAX_PROXY_BUFFER_SIZE', 10485760); // 10MB limit for proxy chunks

// Helper: ส่ง JSON Response
function sendJsonResponse(array $data, int $statusCode = 200): void {
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
}
