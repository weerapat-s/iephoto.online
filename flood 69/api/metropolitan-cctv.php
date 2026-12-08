<?php
@ini_set('display_errors', '0');
require_once __DIR__.'/../includes/cctv-sources.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache');
// ?enrich=dohsite — เติมชื่อจุดและที่อยู่สตรีมของกล้องกรมทางหลวงอีกชุดหนึ่ง (หน้าเว็บเรียกเป็นพื้นหลังจนครบ)
if (($_GET['enrich'] ?? '') === 'dohsite') {
    @set_time_limit(60);
    echo json_encode(metroEnrichDoh(8));
    exit;
}
$provider = $_GET['provider'] ?? '';
if (!is_string($provider)) { http_response_code(400); echo json_encode(['error'=>'Invalid provider']); exit; }
if ($provider && !in_array($provider, METRO_PROVIDERS, true)) {
    http_response_code(400); echo json_encode(['error'=>'Unknown camera provider']); exit;
}
$data = ['cameras'=>[], 'sources'=>metroSources(), 'providers'=>[]];
$refreshed = false;
foreach ($provider ? [$provider] : METRO_PROVIDERS as $id) {
    // ทะเบียนที่เก่าเกิน 6 ชม. ดึงใหม่เอง (รอบละแหล่งเดียว ไม่ให้คำขอนี้ช้า)
    $auto = !$refreshed && metroAutoRefresh($id);
    if ($auto) $refreshed = true;
    $directory = metroDirectory($id, $auto || ($provider && ($_GET['refresh'] ?? '') === 'true'));
    $data['cameras'] = array_merge($data['cameras'], $directory['cameras']);
    $data['providers'][$id] = ['timestamp'=>$directory['timestamp'],'stale'=>$directory['stale'],
        'count'=>count($directory['cameras']),'error'=>$directory['refreshError'] ?? null];
}
$data['total'] = count($data['cameras']);
echo json_encode($data, JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
