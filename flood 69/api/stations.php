<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Stations Discovery & Overview API
 * Fully compatible with pathum-water.iaunn.com & pathumthani-water-level-api-main
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$configFile = __DIR__ . '/../config/stations.json';
if (!file_exists($configFile)) {
    echo json_encode(['error' => 'Stations configuration not found'], JSON_UNESCAPED_UNICODE);
    exit;
}

$stationsData = json_decode(file_get_contents($configFile), true);
$stations = $stationsData['stations'] ?? [];
$defaultStation = $stationsData['default'] ?? 'pathumthani';

// Enrich stations with live reading if available
foreach ($stations as &$st) {
    $stId = $st['id'];
    $recentFile = __DIR__ . '/../cache/stations/' . $stId . '_recent.json';
    
    $st['current_level'] = $st['ground_truth'] ?? null;
    $st['last_updated'] = time();
    $st['status'] = 'NORMAL';
    $st['calculated'] = true;

    // Auto-refresh if missing or older than 60s
    if (!file_exists($recentFile) || (time() - filemtime($recentFile) > 60)) {
        $ctx = stream_context_create([
            'http' => ['timeout' => 2.0, 'header' => "User-Agent: Mozilla/5.0\r\nAccept: application/json\r\n"],
            'ssl' => ['verify_peer' => false, 'verify_peer_name' => false]
        ]);
        $remoteJson = @file_get_contents('https://pathum-water.iaunn.com/api/' . $stId . '/recent', false, $ctx);
        if ($remoteJson !== false && !empty($remoteJson)) {
            @file_put_contents($recentFile, $remoteJson);
        }
    }

    if (file_exists($recentFile)) {
        $recentData = @json_decode(file_get_contents($recentFile), true);
        if (is_array($recentData) && count($recentData) > 0) {
            $latest = end($recentData);
            if (isset($latest['level']) && is_numeric($latest['level'])) {
                $st['current_level'] = round(floatval($latest['level']), 2);
                $st['last_updated'] = $latest['timestamp'] ?? time();
                $st['calculated'] = $latest['calculated'] ?? true;
                $st['latest_image'] = $latest['image_url'] ?? null;
                $st['latest_y'] = $latest['y'] ?? null;
            }
        }
    }

    // Determine water status
    $warn = floatval($st['warning_level'] ?? 2.20);
    $crit = floatval($st['critical_level'] ?? 2.50);
    $lvl = floatval($st['current_level'] ?? 0);

    if ($lvl >= $crit) {
        $st['status'] = 'CRITICAL';
    } elseif ($lvl >= $warn) {
        $st['status'] = 'WARNING';
    } else {
        $st['status'] = 'NORMAL';
    }
}
unset($st);

$response = [
    'default' => $defaultStation,
    'count' => count($stations),
    'stations' => $stations,
    'timestamp' => time()
];

echo json_encode($response, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
