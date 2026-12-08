<?php
header('Content-Type: application/json');
$html = @file_get_contents('http://services.opre.kmitl.ac.th/dashboard/waterlevel/');
if (!$html) {
    echo json_encode(['error' => 'Failed to fetch']);
    exit;
}
$dom = new DOMDocument();
@$dom->loadHTML($html);
$xpath = new DOMXPath($dom);
$cards = $xpath->query("//article[contains(@class, 'station-card')]");
$data = [];
foreach ($cards as $card) {
    $h2 = $xpath->query(".//h2", $card)->item(0)?->nodeValue ?? '';
    $p = $xpath->query(".//p", $card)->item(0)?->nodeValue ?? '';
    $val = $xpath->query(".//strong[contains(@class, 'level-value')]", $card)->item(0)?->nodeValue ?? '0.00';
    $data[] = [
        'name' => trim($h2),
        'desc' => trim($p),
        'value' => trim($val)
    ];
}
echo json_encode(['stations' => $data]);
