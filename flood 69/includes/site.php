<?php
/**
 * ชื่อและค่าตั้งของเว็บ — อ่านจาก config/site.json (ไม่มีไฟล์หรือไฟล์เสีย ใช้ค่าเริ่มต้น)
 * ใช้ร่วมกันทุกหน้า: map.php, api-docs.php, api/ai.php
 */
function siteConfig(): array {
    static $conf = null;
    if ($conf !== null) return $conf;
    $defaults = ['name' => 'Disaster Watch 69', 'tagline' => 'ศูนย์เฝ้าระวังภัยพิบัติ ไทยและประเทศรอบข้าง', 'owner' => 'เทศบาลเมืองปทุมธานี', 'googleMapsKey' => '', 'windy' => true];
    $json = json_decode((string) @file_get_contents(__DIR__ . '/../config/site.json'), true);
    $conf = $defaults;
    foreach ($defaults as $key => $default) {
        if (is_array($json) && array_key_exists($key, $json) && gettype($json[$key]) === gettype($default)) $conf[$key] = $json[$key];
    }
    // key ของ Google Maps เป็นตัวอักษร ตัวเลข ขีด ขีดล่าง เท่านั้น — ค่าอื่นไม่ส่งออกไปที่หน้าเว็บ
    if (!preg_match('/^[A-Za-z0-9_\-]{20,80}$/', $conf['googleMapsKey'])) $conf['googleMapsKey'] = '';
    return $conf;
}
