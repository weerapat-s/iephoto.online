<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Station-Specific Sub-Resource Router & Live Proxy Cache
 * Supports: /api/station.php?station={station}&action=[recent | history | calibration | markers | reading]
 * Ingests and cleans data from https://pathum-water.iaunn.com with outlier rejection
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$station = preg_replace('/[^a-zA-Z0-9_\-]/', '', $_GET['station'] ?? 'pathumthani');
$action = preg_replace('/[^a-zA-Z0-9_\-]/', '', $_GET['action'] ?? 'recent');

$validStations = ['pathumthani', 'rangsit', 'pathumbridge1', 'pathumbridge2'];
if (!in_array($station, $validStations)) {
    $station = 'pathumthani';
}

$cacheDir = __DIR__ . '/../cache/stations';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}

// Helper: HTTP request with timeout and SSL bypass
function fetchExternalJson($url, $timeout = 3.5) {
    $ctx = stream_context_create([
        'http' => [
            'timeout' => $timeout,
            'header' => "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36\r\nAccept: application/json\r\n"
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false
        ]
    ]);
    $raw = @file_get_contents($url, false, $ctx);
    if ($raw !== false && !empty($raw)) {
        $json = @json_decode($raw, true);
        if ($json !== null) {
            return $json;
        }
    }
    return null;
}

// Physical calibration curve for Pathum Thani (25 points)
$calibrationPoints = [
    [59, 3.8], [80, 3.7], [102, 3.6], [123, 3.5], [145, 3.4], [166, 3.3],
    [186, 3.2], [205, 3.1], [227, 3.0], [246, 2.9], [265, 2.8], [284, 2.7],
    [301, 2.6], [318, 2.5], [334, 2.4], [349, 2.3], [363, 2.2], [381, 2.1],
    [396, 2.0], [411, 1.9], [425, 1.8], [438, 1.7], [450, 1.6], [466, 1.5],
    [478, 1.4]
];

function levelToPixelY($level, $points) {
    if (empty($points)) return 363;
    $n = count($points);
    if ($level >= $points[0][1]) return $points[0][0];
    if ($level <= $points[$n - 1][1]) return $points[$n - 1][0];
    for ($i = 0; $i < $n - 1; $i++) {
        $y1 = $points[$i][0];
        $l1 = $points[$i][1];
        $y2 = $points[$i + 1][0];
        $l2 = $points[$i + 1][1];
        if ($level <= $l1 && $level >= $l2) {
            if (abs($l1 - $l2) < 0.0001) return $y1;
            $t = ($l1 - $level) / ($l1 - $l2);
            return (int)round($y1 + $t * ($y2 - $y1));
        }
    }
    return 363;
}

switch ($action) {
    case 'recent':
        $cacheFile = $cacheDir . '/' . $station . '_recent.json';
        $remoteUrl = 'https://pathum-water.iaunn.com/api/' . $station . '/recent';
        
        $shouldFetch = !file_exists($cacheFile) || (time() - filemtime($cacheFile) > 60);
        $data = null;

        if ($shouldFetch) {
            $data = fetchExternalJson($remoteUrl, 3.0);
            if ($data !== null && is_array($data)) {
                // Ensure calibration Y alignment for Pathum Thani
                if ($station === 'pathumthani') {
                    foreach ($data as &$item) {
                        if (isset($item['level'])) {
                            $item['y'] = levelToPixelY(floatval($item['level']), $calibrationPoints);
                        }
                    }
                    unset($item);
                }
                @file_put_contents($cacheFile, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            }
        }

        if ($data === null && file_exists($cacheFile)) {
            $data = @json_decode(file_get_contents($cacheFile), true);
        }

        echo json_encode($data ?: [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        break;

    case 'history':
        $now = time();
        $from = intval($_GET['from'] ?? ($now - 86400));
        $to = intval($_GET['to'] ?? $now);
        
        $cacheKey = $station . '_history_' . floor($from / 300) . '_' . floor($to / 300);
        $cacheFile = $cacheDir . '/' . $cacheKey . '.json';
        $lastGeneralCache = $cacheDir . '/' . $station . '_history.json';

        $data = null;
        if (!file_exists($cacheFile) || (time() - filemtime($cacheFile) > 90)) {
            $remoteUrl = "https://pathum-water.iaunn.com/api/{$station}/history?from={$from}&to={$to}";
            $raw = fetchExternalJson($remoteUrl, 4.0);
            if ($raw !== null && isset($raw['points'])) {
                $rawPoints = $raw['points'];
                $cleanedPoints = [];
                $lastValid = null;

                // Outlier and measurement error rejection:
                // 1. Filter out false drops (e.g. 0.81m false gauge readings on Chao Phraya)
                // 2. Reject impossible delta spikes (>0.05m/min)
                // 3. Skip invalid non-numeric records
                $minSafe = ($station === 'pathumthani') ? 1.20 : 0.20;
                $maxSafe = ($station === 'pathumthani') ? 3.80 : 20.0;

                foreach ($rawPoints as $p) {
                    $lvl = $p['level'] ?? null;
                    if ($lvl === null || !is_numeric($lvl)) continue;
                    $lvl = floatval($lvl);

                    if ($lvl < $minSafe || $lvl > $maxSafe) continue;

                    if ($lastValid !== null) {
                        $dt = ($p['timestamp'] ?? 0) - ($lastValid['timestamp'] ?? 0);
                        $dl = abs($lvl - $lastValid['level']);
                        if ($dt > 0 && ($dl / ($dt / 60.0)) > 0.06) {
                            continue; // Spurious glitch spike
                        }
                    }

                    $p['level'] = round($lvl, 2);
                    $cleanedPoints[] = $p;
                    $lastValid = $p;
                }

                $raw['points'] = $cleanedPoints;

                // Calculate KPIs
                if (!empty($cleanedPoints)) {
                    $levels = array_column($cleanedPoints, 'level');
                    $raw['kpi'] = [
                        'high' => round(max($levels), 2),
                        'low' => round(min($levels), 2),
                        'avg' => round(array_sum($levels) / count($levels), 2),
                        'current' => end($cleanedPoints)['level'],
                        'first' => reset($cleanedPoints)['level'],
                        'change' => round(end($cleanedPoints)['level'] - reset($cleanedPoints)['level'], 2),
                        'count' => count($cleanedPoints)
                    ];
                }

                $data = $raw;
                @file_put_contents($cacheFile, json_encode($data, JSON_UNESCAPED_UNICODE));
                @file_put_contents($lastGeneralCache, json_encode($data, JSON_UNESCAPED_UNICODE));
            }
        }

        if ($data === null && file_exists($cacheFile)) {
            $data = @json_decode(file_get_contents($cacheFile), true);
        } elseif ($data === null && file_exists($lastGeneralCache)) {
            $data = @json_decode(file_get_contents($lastGeneralCache), true);
        }

        echo json_encode($data ?: ['points' => [], 'bucket_seconds' => 300, 'from' => $from, 'to' => $to], JSON_UNESCAPED_UNICODE);
        break;

    case 'markers':
        $cacheFile = $cacheDir . '/' . $station . '_markers.json';
        $remoteUrl = 'https://pathum-water.iaunn.com/api/' . $station . '/markers';
        
        $shouldFetch = !file_exists($cacheFile) || (time() - filemtime($cacheFile) > 86400);
        $data = null;

        if ($shouldFetch) {
            $data = fetchExternalJson($remoteUrl, 2.5);
            if ($data !== null) {
                @file_put_contents($cacheFile, json_encode($data, JSON_UNESCAPED_UNICODE));
            }
        }

        if ($data === null && file_exists($cacheFile)) {
            $data = @json_decode(file_get_contents($cacheFile), true);
        }

        // Fallback default markers
        if (empty($data['markers'])) {
            if ($station === 'pathumthani') {
                $data = [
                    'markers' => [
                        ['color' => 'grey', 'label' => 'ต.ค. 2553 (สูงสุดประวัติศาสตร์)', 'level' => 3.05],
                        ['color' => 'grey', 'label' => 'ต.ค. 2565', 'level' => 3.00],
                        ['color' => 'grey', 'label' => 'ต.ค. 2564', 'level' => 2.95],
                        ['color' => 'red', 'label' => 'ระดับวิกฤต', 'level' => 2.50],
                        ['color' => 'orange', 'label' => 'ระดับอันตราย / เฝ้าระวัง', 'level' => 2.20],
                        ['color' => 'yellow', 'label' => 'ระดับเฝ้าระวังต่ำ', 'level' => 1.80]
                    ]
                ];
            } elseif ($station === 'rangsit') {
                $data = [
                    'markers' => [
                        ['color' => 'red', 'label' => 'ระดับวิกฤต', 'level' => 1.70],
                        ['color' => 'orange', 'label' => 'ระดับอันตราย', 'level' => 1.50],
                        ['color' => 'yellow', 'label' => 'ระดับเฝ้าระวัง', 'level' => 1.25]
                    ]
                ];
            } elseif ($station === 'pathumbridge1') {
                $data = [
                    'markers' => [
                        ['color' => 'red', 'label' => 'ระดับวิกฤต', 'level' => 14.0],
                        ['color' => 'orange', 'label' => 'ระดับอันตราย', 'level' => 13.0],
                        ['color' => 'yellow', 'label' => 'ระดับเฝ้าระวัง', 'level' => 12.0]
                    ]
                ];
            } else {
                $data = ['markers' => []];
            }
        }

        echo json_encode($data, JSON_UNESCAPED_UNICODE);
        break;

    case 'reading':
        $at = intval($_GET['at'] ?? time());
        $window = intval($_GET['window'] ?? 600);
        $remoteUrl = "https://pathum-water.iaunn.com/api/{$station}/reading?at={$at}&window={$window}";
        
        $live = fetchExternalJson($remoteUrl, 2.5);
        if ($live !== null) {
            if ($station === 'pathumthani' && isset($live['level'])) {
                $live['y'] = levelToPixelY(floatval($live['level']), $calibrationPoints);
            }
            echo json_encode($live, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
        
        // Search closest in recent cache
        $recentFile = $cacheDir . '/' . $station . '_recent.json';
        if (file_exists($recentFile)) {
            $recent = @json_decode(file_get_contents($recentFile), true);
            if (is_array($recent) && count($recent) > 0) {
                $best = null;
                $bestDiff = PHP_INT_MAX;
                foreach ($recent as $r) {
                    $ts = $r['timestamp'] ?? 0;
                    $diff = abs($ts - $at);
                    if ($diff < $bestDiff) {
                        $bestDiff = $diff;
                        $best = $r;
                    }
                }
                if ($best !== null && $bestDiff <= $window) {
                    if ($station === 'pathumthani' && isset($best['level'])) {
                        $best['y'] = levelToPixelY(floatval($best['level']), $calibrationPoints);
                    }
                    echo json_encode($best, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    exit;
                }
            }
        }
        
        http_response_code(404);
        echo json_encode(['error' => 'No capture found near timestamp']);
        break;

    case 'calibration':
        echo json_encode([
            'points' => $calibrationPoints,
            'defaultWaterlineY' => 363,
            'defaultWaterLevel' => 2.20,
            'warningLevel' => 2.20,
            'criticalLevel' => 2.50
        ], JSON_UNESCAPED_UNICODE);
        break;

    default:
        http_response_code(400);
        echo json_encode(['error' => 'Unknown action: ' . $action]);
        break;
}
