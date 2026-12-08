<?php
$stnId = '01'; // Try to find a stnId or code
$snapMetaUrl = 'https://telemetry.dwr.go.th/api/public/reportCctv/snapshot/' . urlencode($stnId);
$ch = curl_init($snapMetaUrl);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
$res = curl_exec($ch);
curl_close($ch);
echo "Meta: $res\n";
