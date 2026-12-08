<?php
$data = file_get_contents('https://traffic.longdo.com/api/map/cctv');
$decoded = json_decode($data, true);
if ($decoded) {
    echo json_encode(array_slice($decoded, 0, 5), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} else {
    echo "Failed to decode.";
}
