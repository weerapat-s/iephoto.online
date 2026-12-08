<?php
$data = file_get_contents('https://traffic.longdo.com/camera.json');
echo json_encode(json_decode($data), JSON_UNESCAPED_UNICODE);
