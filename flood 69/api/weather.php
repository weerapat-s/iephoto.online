<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Weather API Adapter & Proxy
 * 
 * Supports configurable weather providers (Open-Meteo, TMD, OpenWeatherMap)
 * Features file-based caching for shared hosting to avoid API limits and reduce latency.
 */

require_once __DIR__ . '/../config/config.php';

// รับพิกัดจาก Query หรือใช้ค่าเริ่มต้นจาก config
$lat = isset($_GET['lat']) ? floatval($_GET['lat']) : WEATHER_LAT;
$lng = isset($_GET['lng']) ? floatval($_GET['lng']) : WEATHER_LNG;
$forceRefresh = isset($_GET['refresh']) && $_GET['refresh'] === 'true';

$cacheDir = __DIR__ . '/../cache';
if (!file_exists($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}
$cacheFile = WEATHER_CACHE_FILE;

// ไฟล์ cache มีไฟล์เดียวและเป็นของพิกัดเริ่มต้นเท่านั้น — คำขอพิกัดอื่นไม่อ่านและไม่เขียน cache
// (เดิมใครก็เรียก ?lat=..&lng=..&refresh=true แล้วทับ cache ทำให้แดชบอร์ดแสดงอากาศผิดพื้นที่ได้)
$useCache = abs($lat - WEATHER_LAT) < 0.00005 && abs($lng - WEATHER_LNG) < 0.00005;

// ตรวจสอบ Cache ก่อน
if ($useCache && !$forceRefresh && file_exists($cacheFile)) {
    $cacheAge = time() - filemtime($cacheFile);
    if ($cacheAge < WEATHER_CACHE_DURATION) {
        $cachedData = json_decode(file_get_contents($cacheFile), true);
        if ($cachedData && isset($cachedData['status']) && $cachedData['status'] === 'success') {
            $cachedData['cached'] = true;
            $cachedData['cache_age_sec'] = $cacheAge;
            sendJsonResponse($cachedData);
        }
    }
}

/**
 * ดึงข้อมูลสภาพอากาศตาม Provider
 */
function fetchWeatherData(string $provider, float $lat, float $lng): ?array {
    switch ($provider) {
        case 'open-meteo':
        default:
            return fetchFromOpenMeteo($lat, $lng);
    }
}

/**
 * ดึงข้อมูลสภาพอากาศจาก Open-Meteo API (แม่นยำสูง ฟรี ไม่ต้องใช้ API Key)
 */
function fetchFromOpenMeteo(float $lat, float $lng): ?array {
    $url = sprintf(
        "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m&hourly=precipitation,rain&timezone=Asia%%2FBangkok",
        $lat,
        $lng
    );

    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 6,
        CURLOPT_USERAGENT => 'PathumThani-FloodMonitor/1.0',
        CURLOPT_SSL_VERIFYPEER => false // สำหรับ shared hosting ที่ cert curl อาจไม่อัปเดต
    ]);

    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

    if ($httpCode !== 200 || empty($response)) {
        return null;
    }

    $raw = json_decode($response, true);
    if (!$raw || !isset($raw['current'])) {
        return null;
    }

    $current = $raw['current'];
    $rainMm = floatval($current['precipitation'] ?? $current['rain'] ?? 0.0);
    $temp = floatval($current['temperature_2m'] ?? 0.0);
    $humidity = intval($current['relative_humidity_2m'] ?? 0);
    $weatherCode = intval($current['weather_code'] ?? 0);

    // จำแนกความรุนแรงของฝนตามเกณฑ์อุตุนิยมวิทยาไทย
    // 0 = ไม่มีฝน
    // 0.1 - 10 mm = ฝนตกเล็กน้อย (Light Rain)
    // 10.1 - 35 mm = ฝนตกปานกลาง (Moderate Rain)
    // 35.1 - 90 mm = ฝนตกหนัก (Heavy Rain)
    // > 90 mm = ฝนตกหนักมาก (Very Heavy Rain)
    $rainStatus = 'No Rain';
    $rainStatusTh = 'ไม่มีฝน';
    $intensityLevel = 0;

    if ($rainMm > 90.0) {
        $rainStatus = 'Very Heavy Rain';
        $rainStatusTh = 'ฝนตกหนักมาก';
        $intensityLevel = 4;
    } elseif ($rainMm > 35.0) {
        $rainStatus = 'Heavy Rain';
        $rainStatusTh = 'ฝนตกหนัก';
        $intensityLevel = 3;
    } elseif ($rainMm > 10.0) {
        $rainStatus = 'Moderate Rain';
        $rainStatusTh = 'ฝนตกปานกลาง';
        $intensityLevel = 2;
    } elseif ($rainMm > 0.1) {
        $rainStatus = 'Light Rain';
        $rainStatusTh = 'ฝนตกเล็กน้อย';
        $intensityLevel = 1;
    }

    // แปลง WMO Weather code
    $condition = 'Clear / Partly Cloudy';
    $conditionTh = 'ท้องฟ้าโปร่ง / เมฆบางส่วน';
    $icon = 'sun';

    if ($weatherCode >= 95) {
        $condition = 'Thunderstorm';
        $conditionTh = 'พายุฝนฟ้าคะนอง';
        $icon = 'cloud-lightning';
    } elseif ($weatherCode >= 80) {
        $condition = 'Rain Showers';
        $conditionTh = 'ฝนซู่';
        $icon = 'cloud-rain';
    } elseif ($weatherCode >= 61) {
        $condition = 'Rain';
        $conditionTh = 'ฝนตก';
        $icon = 'cloud-rain';
    } elseif ($weatherCode >= 51) {
        $condition = 'Drizzle';
        $conditionTh = 'ฝนละออง';
        $icon = 'cloud-drizzle';
    } elseif ($weatherCode >= 45) {
        $condition = 'Fog';
        $conditionTh = 'หมอกหนา';
        $icon = 'cloud-fog';
    } elseif ($weatherCode >= 1) {
        $condition = 'Cloudy';
        $conditionTh = 'มีเมฆมาก';
        $icon = 'cloud';
    }

    return [
        'status' => 'success',
        'provider' => 'open-meteo',
        'city' => WEATHER_CITY,
        'lat' => $lat,
        'lng' => $lng,
        'temperature' => $temp,
        'humidity' => $humidity,
        'rainfallMm' => $rainMm,
        'rainStatus' => $rainStatus,
        'rainStatusTh' => $rainStatusTh,
        'rainIntensityLevel' => $intensityLevel,
        'condition' => $condition,
        'conditionTh' => $conditionTh,
        'icon' => $icon,
        'weatherCode' => $weatherCode,
        'updatedTime' => date('Y-m-d H:i:s'),
        'timestamp' => time()
    ];
}

$weatherData = fetchWeatherData(WEATHER_PROVIDER, $lat, $lng);

if ($weatherData) {
    // บันทึกลง cache
    if ($useCache) {
        @file_put_contents($cacheFile, json_encode($weatherData, JSON_UNESCAPED_UNICODE));
    }
    $weatherData['cached'] = false;
    sendJsonResponse($weatherData);
} else {
    // กรณี fetch ล้มเหลว ถ้ามี cache เดิมให้ส่ง fallback
    if ($useCache && file_exists($cacheFile)) {
        $staleData = json_decode(file_get_contents($cacheFile), true);
        if ($staleData) {
            $staleData['cached'] = true;
            $staleData['stale'] = true;
            $staleData['warning'] = 'Using stale weather data due to connection timeout';
            sendJsonResponse($staleData);
        }
    }

    sendJsonResponse([
        'status' => 'error',
        'message' => 'Weather API service temporarily unavailable',
        'city' => WEATHER_CITY,
        'rainfallMm' => 0.0,
        'rainStatus' => 'Unknown',
        'rainStatusTh' => 'ไม่สามารถเชื่อมต่อสภาพอากาศได้',
        'updatedTime' => date('Y-m-d H:i:s')
    ], 503);
}
