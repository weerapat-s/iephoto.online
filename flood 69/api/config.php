<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Public Configuration API Endpoint
 */

require_once __DIR__ . '/../config/config.php';

$safeConfig = [
    'system' => [
        'name' => SYSTEM_NAME,
        'nameTh' => SYSTEM_NAME_TH,
        'version' => SYSTEM_VERSION,
        'timezone' => TIMEZONE
    ],
    'cctv' => [
        'defaultId' => CCTV_DEFAULT_ID,
        'defaultName' => CCTV_DEFAULT_NAME,
        'streamUrl' => CCTV_STREAM_URL,
        'mode' => CCTV_STREAM_MODE
    ],
    'calibration' => $DEFAULT_CALIBRATION,
    'firebase' => $FIREBASE_CONFIG,
    'weather' => [
        'city' => WEATHER_CITY,
        'lat' => WEATHER_LAT,
        'lng' => WEATHER_LNG
    ]
];

sendJsonResponse($safeConfig);
