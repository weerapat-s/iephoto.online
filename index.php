<?php

declare(strict_types=1);

// Compress the public HTML when the host has not already enabled PHP compression.
// ob_gzhandler negotiates Accept-Encoding and leaves unsupported clients uncompressed.
if (extension_loaded('zlib') && !ini_get('zlib.output_compression') && !headers_sent()) {
  ob_start('ob_gzhandler');
}

/**
 * ═════════════════════════════════════════════════════════════════════════════
 * นั่งกินนอนฟิน รีสอร์ท & พูลวิลล่า (ภัทรรีสอร์ท) — ต.โคกแย้ อ.หนองแค จ.สระบุรี
 * ═════════════════════════════════════════════════════════════════════════════
 */

/* ตัวนับผู้เข้าชม — เป็นของเสริม ถ้าไฟล์หายหน้าเว็บต้องยังเปิดได้ตามปกติ
   (ใช้ require เฉย ๆ แล้วลืมอัปไฟล์ขึ้นเซิร์ฟเวอร์ = ทั้งเว็บล่ม 500) */
$visits = null;
if (is_file(__DIR__ . '/visitors.php')) {
  require __DIR__ . '/visitors.php';
  if (function_exists('nnf_visitor_track')) {
    $visits = nnf_visitor_track();   // คืน null ถ้าเป็นบอตหรือเขียนไฟล์ไม่ได้
  }
} else {
  error_log('[index] ไม่พบ visitors.php — ตัวนับผู้เข้าชมถูกปิดไว้');
}

require_once __DIR__ . '/includes/resort.php';

/* ─────────────────────────────────  HELPERS  ──────────────────────────────── */

function h(string $s): string
{
  return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

/** Use lightweight homepage thumbnails, with the owner's original as fallback. */
function homepage_photo(string $source): string
{
  $thumbnail = '/images/optimized/' . pathinfo($source, PATHINFO_FILENAME) . '-640.20261012.webp';
  return is_file(__DIR__ . $thumbnail) ? $thumbnail : $source;
}

/** ลิงก์นำทาง Google Maps จากรีสอร์ทไปปลายทาง */
function dir_url(string $destination): string
{
  return 'https://www.google.com/maps/dir/?api=1'
    . '&origin=' . rawurlencode(GEO_LAT . ',' . GEO_LNG)
    . '&destination=' . rawurlencode($destination)
    . '&travelmode=driving';
}

/** ลิงก์หน้าสถานที่บน Google Maps */
function place_url(string $name): string
{
  return 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode($name);
}

/** คาเฟ่เปิดอยู่ไหมตอนนี้ */
function cafe_is_open(): bool
{
  $now = (int) date('Hi');
  return $now >= (int) str_replace(':', '', CAFE_OPEN)
    && $now <  (int) str_replace(':', '', CAFE_CLOSE);
}

function thai_date(): string
{
  $days   = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
  $months = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return 'วัน' . $days[(int) date('w')] . 'ที่ ' . (int) date('j') . ' '
    . $months[(int) date('n')] . ' ' . ((int) date('Y') + 543);
}

/** ระบบสร้างไอคอน SVG คมชัดสูง */
function svg_icon(string $name, string $extraClass = ''): string
{
  $icons = [
    'bed' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/></svg>',
    'ac' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="12" rx="2"/><path d="M6 12h12M6 8h12M9 16v3M15 16v3M10 19h4"/></svg>',
    'snow' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/><line x1="19.07" y1="4.93" x2="4.93" y2="19.07"/><circle cx="12" cy="12" r="2"/></svg>',
    'tv' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="13" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>',
    'wifi' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>',
    'car' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 16H9m10 0v3a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-3H7v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3m15-4l-1.5-6.5A2 2 0 0 0 14.5 4h-5a2 2 0 0 0-1.96 1.5L6 12M3 12h18v4H3z"/><circle cx="7" cy="13.5" r="1.5"/><circle cx="17" cy="13.5" r="1.5"/></svg>',
    'pool' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M2 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M17 7a2.5 2.5 0 1 0-5 0v2h5V7zM7 7l5 5"/></svg>',
    'door' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="1"/><line x1="12" y1="3" x2="12" y2="21"/><circle cx="8.5" cy="12" r="1"/><circle cx="15.5" cy="12" r="1"/></svg>',
    'shower' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v5a7 7 0 0 0 14 0V4M11 14v1M8 17v1M14 17v1M11 20v1"/></svg>',
    'kettle' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9h10a4 4 0 0 1 4 4v5H4v-5a4 4 0 0 1 2-3.46M6 9V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v4M4 18h16M18 13h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-2"/></svg>',
    'temple' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l3 5h4l-2 4h2l-3 6h3v5H5v-5h3l-3-6h2l-2-4h4l3-5zM12 17v5"/></svg>',
    'zoo' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M9 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM9.5 15a3.5 3.5 0 0 0 5 0"/></svg>',
    'calendar' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>',
    'clock' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    'car_drive' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="10" rx="2"/><path d="M5 8l2-5h10l2 5M7 14h.01M17 14h.01"/></svg>',
    'ticket' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 1 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v3z"/><line x1="12" y1="4" x2="12" y2="20" stroke-dasharray="2 2"/></svg>',
    'star' => '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    'sparkle' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.912 5.885L20 10.8l-5.088 3.915L16.824 21 12 16.915 7.176 21l1.912-6.285L4 10.8l6.088-1.915L12 3z"/></svg>',
    'nav' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>',
    'phone' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    'line' => '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.066.495.222l2.464 3.342V8.108c0-.345.282-.63.628-.63.349 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.922.258 1.058.59.12.301.079.766.038 1.085l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>',
    'check' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    'map_pin' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    'building' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/></svg>',
    'cart' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
    'hospital' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M10 9h4M12 7v4"/></svg>',
    'font' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>',
    'coffee' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8zM6 1v3M10 1v3M14 1v3"/></svg>',
    'bell' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    'facebook' => '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>',
    'mail' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
    'compass' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    'route' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M12 19h4.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H12"/></svg>',
    'nature' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 18L12 6L16 18M3 20L7.5 10L12 20M14 20L18 12L21 20M2 20h20"/></svg>',
    'waterfall' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6c2-1 4-1 6 0s4 1.5 6 0 4-1.5 6 0M2 12c2-1 4-1 6 0s4 1.5 6 0 4-1.5 6 0M2 18c2-1 4-1 6 0s4 1.5 6 0 4-1.5 6 0"/></svg>',
    'market' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    'shield' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    'gas' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M15 10h4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1M6 12h6M6 7h6"/></svg>',
    'camera' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    'bot' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4M8 16h.01M16 16h.01"/></svg>',
    'search' => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  ];
  $svg = $icons[$name] ?? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/></svg>';
  $classAttr = $extraClass ? ' class="' . htmlspecialchars($extraClass, ENT_QUOTES, 'UTF-8') . '"' : '';
  return '<span' . $classAttr . ' aria-hidden="true">' . $svg . '</span>';
}

/* ──────────────────────────────  ROOM DATA  ───────────────────────────────── */

$rooms = require __DIR__ . '/includes/rooms.php';

/* ────────────────  เที่ยวสระบุรี-นครนายก (3 โซนหลักใกล้เคียง)  ──────────────── */

/* ฐานข้อมูลที่เที่ยว ใช้ร่วมกับ ai-chat.php
   ถ้าไฟล์หาย ส่วนที่เที่ยวจะไม่ขึ้น แต่ห้องพักกับช่องทางติดต่อต้องยังขายได้ */
$trips = [];
if (is_file(__DIR__ . '/places.php')) {
  $loadedTrips = require __DIR__ . '/places.php';
  if (is_array($loadedTrips)) {
    $trips = $loadedTrips;
  }
}
if ($trips === []) {
  error_log('[index] ไม่พบหรืออ่าน places.php ไม่ได้ — ส่วนที่เที่ยวถูกซ่อนไว้');
}

/* ─────────────────────  ใกล้ที่พัก (ของใช้จริงตอนมาพัก)  ───────────────────── */

/* ═══ สถานที่รอบรีสอร์ท ═══
 *
 * ไม่ใส่ตัวเลขระยะทางตายตัวอีกแล้ว — ชุดเดิมผิดหมดทุกบรรทัด
 * เช่น "โรงพยาบาลหนองแค 1.8 กม." ทั้งที่วัดเส้นตรงได้ 8.8 กม.
 * (ระยะถนนสั้นกว่าเส้นตรงไม่ได้ ตัวเลขเดิมจึงเป็นไปไม่ได้ทางกายภาพ)
 *
 * ต้นเหตุ: ที่พักอยู่ ต.โคกแย้ ไม่ใช่ในตัวอำเภอหนองแค
 *          ของในตัวอำเภออยู่ห่างราว 10 กม. ไม่ใช่ 1.5-2.5 กม.
 *
 * ตอนนี้แต่ละรายการลิงก์ไป Google Maps ให้ผู้ใช้เห็นระยะทางและเวลาจริง
 * ซึ่งอัปเดตตามสภาพจราจรด้วย ดีกว่าตัวเลขค้างที่อาจเพี้ยน
 *
 * อยากโชวตัวเลขบนหน้าเว็บ ให้วัดจาก Google Maps แล้วเติมคีย์ 'note'
 */
$nearby = [
  [
    'title' => 'ทำงาน / นิคมอุตสาหกรรม',
    'icon'  => 'building',
    'tint'  => 'sky',
    'items' => [
      ['name' => 'นิคมอุตสาหกรรมหนองแค', 'q' => 'สำนักงานนิคมอุตสาหกรรมหนองแค สระบุรี', 'note' => 'ใกล้ที่สุด'],
      ['name' => 'นิคมอุตสาหกรรมเหมราช สระบุรี', 'q' => 'นิคมอุตสาหกรรมเหมราช สระบุรี', 'note' => ''],
      ['name' => 'ถนนสุวรรณศร (ทางหลวง 33)', 'q' => '', 'note' => 'หน้าที่พัก'],
    ],
  ],
  [
    'title' => 'กินของ / ซื้อของ',
    'icon'  => 'cart',
    'tint'  => 'mint',
    'items' => [
      ['name' => 'ตลาดหินกอง', 'q' => 'ตลาดหินกอง สระบุรี', 'note' => 'ตลาดสดและตลาดนัดใกล้เคียง'],
      ['name' => 'โลตัส สาขาหินกอง', 'q' => 'โลตัส หินกอง สระบุรี', 'note' => 'ใกล้ที่สุด'],
      ['name' => '7-Eleven ถนนสุวรรณศร', 'q' => '7-Eleven สุวรรณศร หนองแค สระบุรี', 'note' => 'ใกล้ที่สุด'],
    ],
  ],
  [
    'title' => 'โรงพยาบาล / ราชการ',
    'icon'  => 'hospital',
    'tint'  => 'blush',
    'items' => [
      ['name' => 'โรงพยาบาลวิหารแดง', 'q' => 'โรงพยาบาลวิหารแดง สระบุรี', 'note' => 'โรงพยาบาลใกล้ที่สุด'],
      ['name' => 'โรงพยาบาลหนองแค', 'q' => 'โรงพยาบาลหนองแค สระบุรี', 'note' => ''],
      ['name' => 'สถานีตำรวจภูธรหนองแค', 'q' => 'สถานีตำรวจภูธรหนองแค สระบุรี', 'note' => ''],
    ],
  ],
];

/* ────────────────────────────────  FAQ  ───────────────────────────────────── */

$faqs = [
  [
    'q' => 'ที่พักหนองแค สระบุรี ราคาเท่าไหร่ต่อคืน',
    'a' => 'โซน A เตียงคู่ 3.5 ฟุต 2 เตียง และโซน B เตียง 6 ฟุต ราคา 600 บาท/คืน (วันหยุด/นักขัตฤกษ์ 700 บาท) โซน C เตียง 6 ฟุต ติดสระว่ายน้ำ 700 บาท/คืน (วันหยุด/นักขัตฤกษ์ 800 บาท) ราคายังไม่รวมค่ามัดจำกุญแจ',
  ],
  [
    'q' => 'เช็คอิน–เช็คเอาท์กี่โมง',
    'a' => 'เช็คอินตั้งแต่ ' . CHECK_IN . ' น. เช็คเอาท์ก่อน ' . CHECK_OUT . ' น. รีสอร์ทเปิดบริการตลอด 24 ชั่วโมง มาถึงดึกแจ้งล่วงหน้าทาง LINE หรือโทร ' . PHONE_MAIN . ' ได้เลย',
  ],
  [
    'q' => 'มีอาหารและคาเฟ่ไหม สั่งอาหารถึงห้องได้หรือเปล่า',
    'a' => 'มีคาเฟ่ในรีสอร์ท เสิร์ฟกาแฟและเบเกอรี่โฮมเมด และมีอาหารตามสั่งส่งถึงหน้าห้องพัก สั่งได้ถึง ' . CAFE_CLOSE . ' น. ดูเมนูทั้งหมดได้ที่หน้าเมนูคาเฟ่',
  ],
  [
    'q' => 'รับทำเค้กวันเกิดไหม',
    'a' => 'รับทำเค้กปอนด์และเค้กวันเกิด สั่งล่วงหน้าได้ เป็นเค้กครีมสดไร้ไขมันทรานส์ ทำสดใหม่ทุกวัน เช่น บลูเบอร์รี่ชีสพาย สตรอว์เบอร์รี่ช็อตเค้ก เรดเวลเวท และเค้กมะพร้าวมินิทองหยอด ส่วนมินิเค้กมีพร้อมเสิร์ฟที่คาเฟ่ สั่งจองทางไลน์หรือโทร ' . PHONE_MAIN,
  ],
  [
    'q' => 'ไม่ได้พักที่รีสอร์ท มาใช้สระว่ายน้ำได้ไหม',
    'a' => 'บุคคลภายนอกเคยเปิดให้ใช้สระว่ายน้ำได้ในราคาคนละ 50 บาท เล่นได้ทั้งวัน รบกวนโทร ' . PHONE_MAIN . ' เช็คก่อนมา เพราะอาจเปลี่ยนตามช่วงเทศกาลและจำนวนแขกที่พัก',
  ],
  [
    'q' => 'พาสัตว์เลี้ยงเข้าพักได้ไหม',
    'a' => 'สามารถพาสัตว์เลี้ยงเข้าพักได้ มีค่าบริการเพิ่มประมาณ 150 บาท/ตัว/คืน กรุณาแจ้งล่วงหน้าตอนจองเพื่อจัดห้องโซนที่เหมาะสมให้',
  ],
  [
    'q' => 'จากที่พักไปเที่ยวในสระบุรีไกลไหม',
    'a' => 'ที่พักติดถนนสุวรรณศร (ทล.33) ใกล้หินกองและวิหารแดง ไปวิหารหลวงพ่อสำเร็จศักดิ์สิทธิ์ 21 กม. วัดป่าสว่างบุญ 32 กม. และวัดพระพุทธบาท 52 กม. (วัดจาก Google Maps) ที่อื่นกดดูเส้นทางจริงจากการ์ดที่เที่ยวหรือถามผู้ช่วย AI น้องฟินได้เลย',
  ],
  [
    'q' => 'จองห้องพักและชำระเงินอย่างไร',
    'a' => 'ทักไลน์ ' . LINE_ID . ' หรือ Messenger ของเพจ หรือโทร ' . PHONE_MAIN . ' / ' . PHONE_3 . ' แจ้งวันที่เข้าพัก จำนวนท่าน และโซนที่ต้องการ ชำระเงินด้วยการโอนเข้าบัญชีที่ทางรีสอร์ทแจ้งให้',
  ],
];

array_unshift($faqs,
  ['q'=>'หาที่พักหนองแค สระบุรี ราคาถูก เริ่มต้นเท่าไร?', 'a'=>'ห้องพักรายวันของนั่งกินนอนฟินเริ่มต้น 600 บาทต่อคืน มีห้องพัก 4 โซน ราคาแต่ละโซนและช่วงวันหยุดอาจต่างกัน ยังไม่รวมค่ามัดจำ กรุณาเลือกวันพักและยืนยันราคาสุทธิกับทีมงาน'],
  ['q'=>'ที่พักสำหรับไปนิคมอุตสาหกรรมหนองแคอยู่ตรงไหน?', 'a'=>'รีสอร์ทอยู่ที่ตำบลโคกแย้ อำเภอหนองแค สระบุรี บนถนนสุวรรณศร มีที่จอดรถและ Wi-Fi ฟรี เปิดเส้นทางไปนิคมอุตสาหกรรมหนองแคและประตูโรงงานที่จะไปเพื่อตรวจเวลาเดินทางก่อนจอง หากพักหลายคืนหรือเป็นทีมงาน สอบถามราคาตามจำนวนผู้พักกับรีสอร์ท'],
  ['q'=>'มางานวิ่งสระบุรีแล้วพักที่นั่งกินนอนฟินได้ไหม?', 'a'=>'เลือกพักที่หนองแค สระบุรี และเปิดเส้นทางไปจุดจัดงานก่อนจอง ดูหน้า Saraburi Winter Run 2026 สำหรับข้อมูลงานที่ Oeimi Café และแผนพักก่อนวิ่ง 1–2 คืน การสมัครวิ่งแยกจากการจองห้องพัก']
);

/* ────────────────────────────  SEO STRINGS  ──────────────────────────────── */

$pageTitle = 'ที่พักหนองแค สระบุรี ราคาถูก ใกล้นิคม | นั่งกินนอนฟิน';
$pageDesc  = 'ที่พักหนองแค สระบุรี ราคาประหยัดเริ่ม 600 บาท/คืน สำหรับไปนิคมอุตสาหกรรมหนองแคและงานวิ่ง มีสระว่ายน้ำ คาเฟ่ ที่จอดรถ Wi-Fi ดูห้องจริง 360° และเช็กวันว่างก่อนจอง';
$longDesc  = 'นั่งกินนอนฟิน รีสอร์ท & พูลวิลล่า (ภัทรรีสอร์ท) ต.โคกแย้ อ.หนองแค จ.สระบุรี ชมภายในห้องจริงแบบ 360 องศา ห้องพักรายวัน 4 โซน เริ่ม 600 บาท มีสระว่ายน้ำ คาเฟ่เบเกอรี่ และฟรี Wi-Fi';

/* ───────────────────────────  STRUCTURED DATA  ───────────────────────────── */

$schema = [
  '@context' => 'https://schema.org',
  '@graph'   => [
    [
      '@type'       => 'Resort',
      '@id'         => SITE_URL . '/#resort',
      'name'        => BRAND,
      'alternateName' => [BRAND_ALT, 'นั่งกินนอนฟินรีสอร์ท', 'Nangkinnonfin Resort'],
      'url'         => SITE_URL . '/',
      'image'       => LOGO,
      'logo'        => LOGO,
      'description' => $longDesc,
      'telephone'   => '+66898895019',
      'email'       => EMAIL,
      'priceRange'  => '฿600–฿800',
      'currenciesAccepted' => 'THB',
      'checkinTime'  => CHECK_IN,
      'checkoutTime' => CHECK_OUT,
      'petsAllowed'  => true,
      'address' => [
        '@type'           => 'PostalAddress',
        'streetAddress'   => ADDR_STREET,
        'addressLocality' => ADDR_LOCALITY,
        'addressRegion'   => ADDR_REGION,
        'postalCode'      => ADDR_ZIP,
        'addressCountry'  => 'TH',
      ],
      'geo' => [
        '@type'     => 'GeoCoordinates',
        'latitude'  => GEO_LAT,
        'longitude' => GEO_LNG,
      ],
      'hasMap'  => 'https://www.google.com/maps?cid=' . GMAPS_CID,
      'sameAs'  => [FB_URL, LINE_URL, 'https://www.google.com/maps?cid=' . GMAPS_CID],
      'aggregateRating' => [
        '@type'       => 'AggregateRating',
        'ratingValue' => GOOGLE_RATING,
        'reviewCount' => GOOGLE_REVIEWS,
        'bestRating'  => '5',
        'worstRating' => '1',
      ],
      'amenityFeature' => array_map(
        static fn(string $n): array => ['@type' => 'LocationFeatureSpecification', 'name' => $n, 'value' => true],
        [
          'สระว่ายน้ำ',
          'คาเฟ่ & เบเกอรี่',
          'ฟรี Wi-Fi',
          'เครื่องปรับอากาศ',
          'ทีวี',
          'ตู้เย็น',
          'เครื่องทำน้ำอุ่น',
          'ที่จอดรถฟรี',
          'กล้องวงจรปิด',
          'รับสัตว์เลี้ยง',
          'บริการซักรีด'
        ]
      ),
      'makesOffer' => array_map(
        static fn(array $r): array => [
          '@type' => 'Offer',
          'name'  => $r['zone'],
          'price' => (string) $r['price'],
          'priceCurrency' => 'THB',
          'availability'  => 'https://schema.org/InStock',
        ],
        $rooms
      ),
    ],
    [
      '@type'      => 'WebSite',
      '@id'        => SITE_URL . '/#website',
      'url'        => SITE_URL . '/',
      'name'       => BRAND,
      'inLanguage' => 'th-TH',
      'publisher'  => ['@id' => SITE_URL . '/#resort'],
    ],
    [
      '@type' => 'BreadcrumbList',
      '@id'   => SITE_URL . '/#breadcrumb',
      'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'หน้าแรก', 'item' => SITE_URL . '/'],
        ['@type' => 'ListItem', 'position' => 2, 'name' => 'ห้องพัก & ราคา', 'item' => SITE_URL . '/#rooms'],
        ['@type' => 'ListItem', 'position' => 3, 'name' => 'เที่ยวสระบุรี', 'item' => SITE_URL . '/#trips'],
        ['@type' => 'ListItem', 'position' => 4, 'name' => 'จองห้องพัก', 'item' => SITE_URL . '/#book'],
      ],
    ],
    [
      '@type' => 'FAQPage',
      '@id'   => SITE_URL . '/#faq',
      'mainEntity' => array_map(
        static fn(array $f): array => [
          '@type' => 'Question',
          'name'  => $f['q'],
          'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f['a']],
        ],
        $faqs
      ),
    ],
  ],
];
?>
<!DOCTYPE html>
<html lang="th" class="f-normal">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">

  <title><?= h($pageTitle) ?></title>
  <meta name="description" content="<?= h($pageDesc) ?>">
  <link rel="canonical" href="<?= SITE_URL ?>/">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="<?= h(BRAND) ?>">
  <meta name="geo.region" content="TH-19">
  <meta name="geo.placename" content="หนองแค สระบุรี">
  <meta name="geo.position" content="<?= GEO_LAT ?>;<?= GEO_LNG ?>">
  <meta name="ICBM" content="<?= GEO_LAT ?>, <?= GEO_LNG ?>">
  <meta name="theme-color" content="#12262F">

  <meta property="og:type" content="website">
  <meta property="og:locale" content="th_TH">
  <meta property="og:site_name" content="<?= h(BRAND) ?>">
  <meta property="og:title" content="<?= h($pageTitle) ?>">
  <meta property="og:description" content="<?= h($longDesc) ?>">
  <meta property="og:url" content="<?= SITE_URL ?>/">
  <meta property="og:image" content="<?= LOGO ?>">
  <meta property="og:image:width" content="1080">
  <meta property="og:image:height" content="1080">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="<?= h($pageTitle) ?>">
  <meta name="twitter:description" content="<?= h($pageDesc) ?>">
  <meta name="twitter:image" content="<?= LOGO ?>">

  <link rel="icon" href="/images/optimized/favicon.20261012.png" type="image/png">
  <link rel="apple-touch-icon" href="/images/optimized/apple-touch.20261012.png">

  <link rel="preload" href="/assets/fonts/noto-sans-thai-variable.20261012.woff2" as="font" type="font/woff2" crossorigin>

  <!-- Google Analytics 4 + การวัดผลการตลาด — ตั้งค่าทั้งหมดอยู่ใน analytics.js -->
  <script src="/assets/analytics.20261012.min.js" defer></script>
  <script defer src="/assets/visitors.20261012.min.js"></script>
  <script defer src="/assets/line-contact.20261012.min.js"></script>
  <script defer src="/assets/booking-calendar.20261012.min.js"></script>

  <script type="application/ld+json">
    <?= json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>
  </script>

  <style><?php readfile(__DIR__ . "/assets/homepage.min.css"); ?></style>
</head>

<body>
  <a class="skip" href="#main">ข้ามไปเนื้อหาหลัก</a>

  <div class="page">

    <!-- ══ TOP BAR WITH FONT RESIZER ══ -->
    <div class="topbar">
      <div class="topbar-left">
        <p class="tagline">ที่พักหนองแค สระบุรี · <em>สระว่ายน้ำ + คาเฟ่ในที่เดียว</em> · เริ่ม 600 บาท/คืน</p>
      </div>
      <div class="topbar-right">
        <div class="font-resizer" role="group" aria-label="ปรับขนาดตัวอักษร">
          <span class="resizer-label"><?= svg_icon('font') ?> ขนาดอักษร:</span>
          <div class="resizer-btns">
            <button type="button" class="btn-fs active" data-size="normal" title="ขนาดปกติ" aria-label="A ขนาดปกติ" aria-pressed="true">A</button>
            <button type="button" class="btn-fs" data-size="large" title="ขนาดใหญ่" aria-label="A+ ขนาดใหญ่" aria-pressed="false">A+</button>
            <button type="button" class="btn-fs" data-size="xlarge" title="ใหญ่พิเศษ" aria-label="A++ ขนาดใหญ่พิเศษ" aria-pressed="false">A++</button>
          </div>
        </div>
        <a class="phone-callout" href="tel:0898895019" data-ga-loc="topbar">
          <?= svg_icon('phone') ?>
          <small>โทรจอง</small><?= h(PHONE_MAIN) ?>
        </a>
      </div>
    </div>

    <!-- ══ NAV ══ -->
    <nav class="nav" aria-label="เมนูหลัก">
      <a class="brand" href="#main">
        <img src="/images/optimized/logo-96.20261012.webp" width="44" height="44"
          alt="โลโก้ นั่งกินนอนฟิน รีสอร์ท หนองแค สระบุรี"
          onerror="this.style.visibility='hidden'">
        <span>
          <b>นั่งกินนอนฟิน</b>
          <span>รีสอร์ท &amp; พูลวิลล่า · <?= h(BRAND_ALT) ?></span>
        </span>
      </a>
      <ul class="nav-links">
        <li><a href="rooms-360.php?zone=A">ชมภายใน 360°</a></li>
        <li><a href="#rooms">ห้องพัก &amp; ราคา</a></li>
        <li><a href="#trips">เที่ยว &amp; AI วางแผน</a></li>
        <li><a href="#nearby">ใกล้ที่พัก</a></li>
        <li><a href="menu.html">เมนูคาเฟ่</a></li>
        <li><a href="#faq">คำถามที่พบบ่อย</a></li>
      </ul>
      <a class="sticker-cta" href="#availability-calendar" data-ga="cta_click" data-ga-label="nav_book">เช็กห้องว่าง ▸</a>
    </nav>

    <!-- ══ QUICK JUMP BAR (แถบเมนูลัดแบ่ง Section ไม่ต้องเลื่อนเยอะ) ══ -->
    <div class="section-quick-bar" role="navigation" aria-label="แถบลัดไปแต่ละส่วน">
      <a href="rooms-360.php?zone=A" class="quick-chip" style="background:var(--amber);color:var(--ink);border-color:var(--amber)">◉ ชมห้องจริง 360°</a>
      <a href="#availability-calendar" class="quick-chip"><?= svg_icon('calendar') ?> ปฏิทินห้องว่าง</a>
      <a href="/events/" class="quick-chip"><?= svg_icon('calendar') ?> งานใกล้ที่พัก · สระบุรี–นครนายก</a>
      <a href="#rooms" class="quick-chip"><?= svg_icon('bed') ?> 01 ห้องพัก 4 โซน</a>
      <a href="#trips" class="quick-chip ai-chip"><?= svg_icon('bot') ?> 02 AI &amp; เที่ยวสระบุรี-นครนายก</a>
      <a href="#nearby" class="quick-chip"><?= svg_icon('map_pin') ?> 03 ใกล้ที่พัก</a>
      <a href="menu.html" class="quick-chip"><?= svg_icon('coffee') ?> เมนูคาเฟ่</a>
      <a href="#book" class="quick-chip"><?= svg_icon('phone') ?> 04 จอง &amp; ติดต่อ</a>
      <a href="#visitor-stats" class="quick-chip">สถิติผู้เข้าชม</a>
      <a href="#faq" class="quick-chip"><?= svg_icon('sparkle') ?> 05 FAQ</a>
    </div>

    <main id="main">

      <!-- ══ HERO ══ -->
      <header class="hero">
        <div class="hero-copy">
          <span class="eyebrow"><?= svg_icon('map_pin') ?> ต.โคกแย้ อ.หนองแค จ.สระบุรี</span>
          <h1>ที่พักหนองแค สระบุรี<br>เริ่ม <mark>600 บาท/คืน</mark><br>มีสระว่ายน้ำและคาเฟ่</h1>
          <p class="lede">
            นั่งกินนอนฟิน รีสอร์ท &amp; พูลวิลล่า (<?= h(BRAND_ALT) ?>) ห้องพักรายวันเริ่ม 600 บาท
            ติดถนนสุวรรณศร ห่างนิคมอุตสาหกรรมหนองแค 3 กม.
            ตื่นมาว่ายน้ำ จิบกาแฟสด แล้วใช้ระบบ AI วางแผนเที่ยวสระบุรี-นครนายก-อยุธยาได้อย่างสะดวก
          </p>
          <div class="hero-actions">
            <a class="btn btn-gold" href="#availability-calendar" data-ga="cta_click" data-ga-label="hero_calendar">
              <?= svg_icon('calendar') ?> เช็กห้องว่างในปฏิทิน
            </a>
            <a class="btn btn-line" href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="hero">
              <?= svg_icon('line') ?> เช็คห้องว่างทาง LINE
            </a>
            <a class="btn btn-ghost" href="tel:0898895019" data-ga-loc="hero">
              <?= svg_icon('phone') ?> โทร <?= h(PHONE_MAIN) ?>
            </a>
          </div>
          <div class="facts">
            <div><b>600.-</b><span>เริ่มต้น/คืน</span></div>
            <div><b>3 กม.</b><span>ถึงนิคมหนองแค</span></div>
            <div><b>4 โซน</b><span>ห้องให้เลือก</span></div>
            <div><b>360°</b><span>ดูห้องจริงก่อนจอง</span></div>
          </div>
        </div>

        <div class="hero-art">
          <img class="hero-img" src="/images/optimized/hero-1280.20261012.webp" srcset="/images/optimized/hero-640.20261012.webp 640w, /images/optimized/hero-1280.20261012.webp 1280w" sizes="(max-width:950px) calc(100vw - 40px), 50vw" width="1280" height="719" fetchpriority="high" decoding="async" alt="สระว่ายน้ำ นั่งกินนอนฟิน รีสอร์ท หนองแค สระบุรี" loading="eager">
          <a class="seal" href="https://www.google.com/maps?cid=<?= GMAPS_CID ?>" target="_blank" rel="noopener"
            data-ga-loc="hero_seal" aria-label="<?= h(GOOGLE_RATING) ?>★ GOOGLE <?= GOOGLE_REVIEWS ?> รีวิว · ดูรีวิว Google Maps">
            <span class="n"><?= h(GOOGLE_RATING) ?>★</span>
            <span class="s">GOOGLE</span>
            <span class="c"><?= GOOGLE_REVIEWS ?> รีวิว</span>
          </a>
        </div>
      </header>

      <!-- ══ STATUS STRIP ══ -->
      <div class="status">
        <span><span class="dot<?= cafe_is_open() ? '' : ' shut' ?>"></span>
          คาเฟ่<?= cafe_is_open() ? 'เปิดอยู่ตอนนี้' : 'ปิดแล้ว' ?> ·
          ทุกวัน <?= CAFE_OPEN ?>–<?= CAFE_CLOSE ?> น.</span>
        <span class="now"><?= h(thai_date()) ?></span>
        <?php if ($visits): ?>
          <span class="visitors" title="สถิติรวม ไม่แสดงข้อมูลผู้เข้าชมรายบุคคล">
            <span class="live"></span>
            กำลังดูอยู่ <b data-visitor-stat="online"><?= number_format($visits['online']) ?></b> ·
            วันนี้ <b data-visitor-stat="today"><?= number_format($visits['today']) ?></b> คน
          </span>
        <?php endif; ?>
        <span>เช็คอิน <?= CHECK_IN ?> น. · เช็คเอาท์ <?= CHECK_OUT ?> น.</span>
      </div>

      <!-- ══ SECTION 01: ROOMS ══ -->
      <?php require __DIR__.'/includes/booking-calendar.php'; ?>

      <section class="section" id="rooms">
        <div class="section-hero-header reveal-on-scroll">
          <div class="header-watermark-wrap" aria-hidden="true">
            <span class="header-watermark-text">ROOMS &amp; RATES</span>
            <span class="header-watermark-icon"><?= svg_icon('bed') ?></span>
          </div>
          <div class="header-frame">
            <span class="corner-bracket top-left" aria-hidden="true"></span>
            <span class="corner-bracket bottom-right" aria-hidden="true"></span>
            <div class="header-pill">
              <span class="pill-num">01</span>
              <span class="pill-title">ROOMS &amp; RATES</span>
            </div>
            <h2 class="header-title">ห้องพัก &amp; ราคา 4 โซน</h2>
            <p class="header-desc">เลือกโซนแล้วเปิดดูห้องจริงได้รอบทิศทาง 360° — ทุกห้องมีแอร์ ทีวี ตู้เย็น เครื่องทำน้ำอุ่น และฟรี Wi-Fi ครบชุด</p>
          </div>
        </div>

        <a class="virtual-tour-banner reveal-on-scroll" href="rooms-360.php?zone=A" data-ga="cta_click" data-ga-label="rooms_360_banner">
          <span class="tour-banner-image">
            <img src="/images/optimized/tour-preview-640.20261012.webp" width="640" height="320" decoding="async" alt="ตัวอย่างภาพภายในห้องพักแบบ 360 องศา" loading="lazy">
            <span class="tour-360-seal">360°<small>ROOM TOUR</small></span>
          </span>
          <span class="tour-banner-copy">
            <span class="tour-banner-kicker">NEW · IMMERSIVE ROOM TOUR</span>
            <h3>หมุนดูห้องจริง<br>ก่อนตัดสินใจจอง</h3>
            <p>ลากดูได้ทุกมุม ซูมดูรายละเอียด สลับ Zone A, B, C และส่งลิงก์ห้องที่ชอบให้ครอบครัวหรือเพื่อนร่วมทริปช่วยเลือกได้</p>
            <span class="tour-banner-cta">เริ่มชมห้องแบบ 360° →</span>
          </span>
        </a>

        <div class="grid grid-4">
          <?php foreach ($rooms as $idx => $r): ?>
            <article class="ribbon reveal-on-scroll stagger-<?= ($idx % 4) + 1 ?>">
              <?php if ($r['badge']): ?>
                <span class="burst"><?= h($r['badge']) ?></span>
              <?php endif; ?>
              <div class="ribbon-title bar-<?= h($r['bar']) ?>">
                <span class="zone"><?= h($r['zone']) ?></span>
                <span class="kick"><?= h($r['kicker']) ?></span>
              </div>
              <div class="photo-slot t-<?= h($r['tint']) ?>">
                <img src="<?= h(homepage_photo($r['photo'])) ?>" width="640" height="<?= str_ends_with($r['photo'], 'zone-f.jpg') ? 480 : 360 ?>" decoding="async" alt="ห้องพัก<?= h($r['zone']) ?> <?= h(BRAND) ?>" loading="lazy">
              </div>
              <div class="price-bar">
                <span class="amt">฿<?= number_format($r['price']) ?><small>/คืน</small></span>
                <?php if ($r['holiday']): ?>
                  <span class="price-sub holiday">วันหยุด ฿<?= number_format($r['holiday']) ?></span>
                <?php else: ?>
                  <span class="price-sub flat">ราคาเดียวทุกวัน</span>
                <?php endif; ?>
              </div>
              <div class="ribbon-body t-<?= h($r['tint']) ?>">
                <ul class="feature-list">
                  <?php foreach ($r['features'] as [$ic, $txt]): ?>
                    <li>
                      <span class="ic-badge ic-<?= h($ic) ?>"><?= svg_icon($ic) ?></span>
                      <span><?= $txt ?></span>
                    </li>
                  <?php endforeach; ?>
                </ul>
                <?php if ($r['note']): ?>
                  <div class="room-note-box">
                    <?= svg_icon('sparkle') ?>
                    <span><b>พักยาว / มาเป็นทีม</b> มีราคาพิเศษ สอบถามได้</span>
                  </div>
                <?php endif; ?>
              </div>
              <div class="ribbon-foot">
                <div class="ribbon-actions">
                  <a class="btn-tour<?= $r['tour'] === 'F' ? ' pending' : '' ?>" href="rooms-360.php?zone=<?= h($r['tour']) ?>"
                    data-ga="cta_click" data-ga-label="tour_<?= h($r['tour']) ?>">
                    <?= $r['tour'] === 'F' ? '📷 รูปรอใส่' : '◉ ดู 360°' ?>
                  </a>
                  <a class="btn-book" href="<?= LINE_URL ?>" target="_blank" rel="noopener"
                    data-ga-loc="room_card" data-ga-label="<?= h($r['zone']) ?>">
                    <?= svg_icon('line') ?> จองห้อง
                  </a>
                </div>
              </div>
            </article>
          <?php endforeach; ?>
        </div>

        <p class="reveal-on-scroll" style="margin-top:var(--lg);font-size:.9rem;color:var(--ink-soft);background:var(--surface);padding:10px 14px;border:var(--hair);border-radius:4px">
          💡 <strong>หมายเหตุ:</strong> ราคายังไม่รวมค่ามัดจำ · พาสัตว์เลี้ยงเข้าพักได้ (~150 บาท/ตัว/คืน) ·
          พักยาวหรือทีมงาน <a href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="room_note" style="font-weight:700">ทักไลน์ขอราคาพิเศษได้เลย</a>
        </p>
      </section>

      <!-- ══ SECTION 02: TRAVEL & GEMINI AI HUB (แบ่งเป็น Sub-sections ไม่ต้องเลื่อนยาว) ══ -->
      <section class="section" id="trips">
        <div class="section-hero-header reveal-on-scroll">
          <div class="header-watermark-wrap" aria-hidden="true">
            <span class="header-watermark-text">AI TRAVEL PLANNER</span>
            <span class="header-watermark-icon"><?= svg_icon('bot') ?></span>
          </div>
          <div class="header-frame">
            <span class="corner-bracket top-left" aria-hidden="true"></span>
            <span class="corner-bracket bottom-right" aria-hidden="true"></span>
            <div class="header-pill">
              <span class="pill-num">02</span>
              <span class="pill-title">AI &amp; TRAVEL PLANNER</span>
            </div>
            <h2 class="header-title">เที่ยวสระบุรี &amp; นครนายก — AI วางแผนอัจฉริยะ</h2>
            <p class="header-desc">
              บอกสไตล์ทริปที่อยากได้ <strong>Gemini AI</strong> จัดเส้นทางให้ พร้อมระยะทางจริงจากหน้ารีสอร์ท
            </p>
          </div>
        </div>

        <!-- ── MODULAR TRAVEL HUB (4 SUB-SECTIONS) ── -->
        <div class="trip-hub-box reveal-on-scroll">
          <div class="trip-hub-nav" role="tablist" aria-label="เลือกวิธีวางแผนเที่ยว">
            <button type="button" class="hub-nav-btn ai-tab active" data-hub="hub-ai" id="tab-hub-ai" role="tab" aria-controls="hub-ai" aria-selected="true" tabindex="0">
              <?= svg_icon('bot') ?> 🤖 AI วางแผนเที่ยว (Gemini)
            </button>
            <button type="button" class="hub-nav-btn" data-hub="hub-zones" id="tab-hub-zones" role="tab" aria-controls="hub-zones" aria-selected="false" tabindex="-1">
              <?= svg_icon('route') ?> 🗺️ แผนเที่ยว 3 โซน
            </button>
            <button type="button" class="hub-nav-btn" data-hub="hub-custom" id="tab-hub-custom" role="tab" aria-controls="hub-custom" aria-selected="false" tabindex="-1">
              <?= svg_icon('compass') ?> 🛠️ จัดทริปเองตามโซน
            </button>
            <button type="button" class="hub-nav-btn" data-hub="hub-cards" id="tab-hub-cards" role="tab" aria-controls="hub-cards" aria-selected="false" tabindex="-1">
              <?= svg_icon('map_pin') ?> 📍 8 สถานที่แนะนำ
            </button>
          </div>

          <!-- ════ SUB-SECTION 1: GEMINI AI PLANNER ════ -->
          <div class="hub-panel active" id="hub-ai" role="tabpanel" aria-labelledby="tab-hub-ai" tabindex="0">
            <div class="ai-chat-wrap">

              <div class="ai-chat-top">
                <span class="ai-badge-pill"><?= svg_icon('bot') ?> น้องฟิน · ผู้ช่วยแนะนำที่เที่ยว</span>
                <button type="button" class="ai-chat-reset" id="btnAiReset" hidden>เริ่มคุยใหม่</button>
                <div class="ai-radius-chips" id="aiRadiusChips" role="group" aria-label="รัศมีจากที่พัก">
                  <button type="button" class="ai-rad-chip" data-rad="25" aria-pressed="false">25 กม.</button>
                  <button type="button" class="ai-rad-chip" data-rad="50" aria-pressed="false">50 กม.</button>
                  <button type="button" class="ai-rad-chip" data-rad="75" aria-pressed="false">75 กม.</button>
                  <button type="button" class="ai-rad-chip active" data-rad="100" aria-pressed="true">ทั้งหมด</button>
                </div>
              </div>

              <!-- ห้องแชท -->
              <div class="ai-chat-log" id="aiChatLog" role="log" aria-live="polite" aria-label="บทสนทนากับน้องฟิน">
                <div class="ai-msg bot">
                  <div class="ai-bubble">สวัสดีค่ะ น้องฟินเองนะคะ 🌿 อยากเที่ยวแบบไหนดีคะ พิมพ์บอกได้เลย หรือจะส่งรูปบรรยากาศที่ชอบมาให้ดูก็ได้ เดี๋ยวจัดที่เที่ยวให้</div>
                </div>
              </div>

              <!-- กล่องแจ้งเตือนเมื่อระบบมีปัญหา -->
              <div class="ai-error-box" id="aiErrorBox" role="alert">
                <span class="ai-error-icon" aria-hidden="true">!</span>
                <span id="aiErrorText"></span>
                <button type="button" id="btnAiRetry" class="ai-retry-btn">ลองใหม่</button>
                <a class="ai-error-line" href="<?= LINE_URL ?>" target="_blank" rel="noopener"
                  data-ga-loc="ai_error">ถามทีมงานทางไลน์</a>
              </div>

              <!-- ทางลัด -->
              <div class="ai-preset-chips" id="aiPromptChips">
                <button type="button" class="ai-prompt-chip" data-query="อยากเที่ยวธรรมชาติ น้ำตก">🌿 ธรรมชาติ &amp; น้ำตก</button>
                <button type="button" class="ai-prompt-chip" data-query="อยากไปไหว้พระ สายมู">🛕 สายมู ไหว้พระ</button>
                <button type="button" class="ai-prompt-chip" data-query="พาเด็กกับผู้สูงอายุไปเที่ยว">👨‍👩‍👧‍👦 ครอบครัว &amp; สวนสัตว์</button>
                <button type="button" class="ai-prompt-chip" data-query="หาคาเฟ่สวย ๆ ถ่ายรูปเช็คอิน">☕ คาเฟ่ &amp; จุดถ่ายรูป</button>
                <button type="button" class="ai-prompt-chip" data-query="มีเวลาครึ่งวัน ไปไหนดี">⏱️ มีเวลาแค่ครึ่งวัน</button>
                <button type="button" class="ai-prompt-chip" data-query="จัดทริป 1 วันเต็ม ไป-กลับจากที่พัก">🗺️ จัดทริป 1 วันเต็ม</button>
              </div>

              <!-- รูปที่แนบไว้ -->
              <div class="ai-attach-preview" id="aiAttachPreview" hidden>
                <img id="aiAttachThumb" alt="รูปที่แนบไว้">
                <span id="aiAttachName">รูปที่แนบ</span>
                <button type="button" id="btnAiAttachClear" aria-label="เอารูปออก">✕</button>
              </div>

              <!-- ช่องพิมพ์ -->
              <div class="ai-chat-bar">
                <input type="file" id="aiImageInput" accept="image/jpeg,image/png,image/webp" hidden>
                <button type="button" id="btnAiAttach" class="ai-attach-btn" aria-label="แนบรูปภาพ" title="แนบรูปภาพ">
                  <?= svg_icon('camera') ?>
                </button>
                <input type="text" id="aiChatInput" class="ai-input-field"
                  maxlength="800" enterkeyhint="send" autocomplete="off"
                  placeholder="ถามน้องฟินได้เลย เช่น พาแม่ไหว้พระใกล้ ๆ">
                <button type="button" id="btnAiSend" class="btn-generate-ai" aria-label="ส่งข้อความ">
                  <?= svg_icon('sparkle') ?> ส่ง
                </button>
              </div>

              <p class="ai-chat-note">
                น้องฟินแนะนำเฉพาะที่เที่ยวที่ทีมงานวัดระยะทางไว้จริงแล้ว ·
                เรื่องห้องว่างกับราคา <a href="<?= LINE_URL ?>" target="_blank" rel="noopener"
                  data-ga-loc="ai_note">ทักไลน์ถามทีมงาน</a> จะเร็วกว่า
              </p>
            </div>
          </div>

          <!-- ════ SUB-SECTION 2: 3 ZONE ITINERARIES ════ -->
          <div class="hub-panel" id="hub-zones" role="tabpanel" aria-labelledby="tab-hub-zones" tabindex="0" hidden>
            <div class="zone-sub-tabs">
              <button type="button" class="btn-zone-sub active" data-ztab="ztab-1">📍 โซน 1: หนองแค–เสาไห้ (ใกล้สุด 21-25 กม.)</button>
              <button type="button" class="btn-zone-sub" data-ztab="ztab-2">📍 โซน 2: แก่งคอย–มวกเหล็ก (แนวมิตรภาพ 32-48 กม.)</button>
              <button type="button" class="btn-zone-sub" data-ztab="ztab-3">📍 โซน 3: ท่าเรือ–พระพุทธบาท (30-52 กม.)</button>
            </div>

            <!-- Zone 1 Panel -->
            <div class="zone-panel-inner active" id="ztab-1">
              <div class="route-analysis-box">
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('map_pin') ?> พื้นที่โซน</div>
                  <div class="card-val" style="color:var(--brand-deep)">อ.หนองแค &amp; อ.เสาไห้</div>
                  <div class="card-sub">ห่างที่พัก 21–25 กม. (แนวแม่น้ำป่าสัก)</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('clock') ?> เวลาทั้งทริป</div>
                  <div class="card-val">~4 ชม. 30 น. (ครึ่งวันสบายๆ)</div>
                  <div class="card-sub">ขับรถสั้นๆ ~50 นาที · เที่ยว 2.5 ชม.</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('shield') ?> การเดินทาง</div>
                  <div class="card-val" style="color:var(--good)">เที่ยวต่อกัน 3 จุดใน 5 นาที</div>
                  <div class="card-sub">ทล.33 ➔ ทล.1 ➔ เลี่ยงเมือง ➔ ทล.3041</div>
                </div>
              </div>

              <div class="timeline">
                <div class="timeline-item resort">
                  <span class="timeline-time">14:00 น.</span>
                  <span class="timeline-title">เช็คอินเข้าพัก นั่งกินนอนฟิน รีสอร์ท</span>
                  <span class="timeline-sub">เก็บสัมภาระ ล้างหน้าสดชื่น ติดถนนสุวรรณศร ออกเดินทางง่าย</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">14:45 น. (ขับรถ 23 นาที · 21 กม.)</span>
                  <span class="timeline-title">1. วิหารหลวงพ่อสำเร็จศักดิ์สิทธิ์ (หนองแค)</span>
                  <span class="timeline-sub">กราบขอพรพระพุทธรูปศักดิ์สิทธิ์ริมคลองระพีพัฒน์</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">15:45 น. (ขับต่อ 15 นาที · 16 กม. ในโซนเดียวกัน)</span>
                  <span class="timeline-title">2. ตลาดต้าน้ำโบราณบ้านต้นตาล (เสาไห้)</span>
                  <span class="timeline-sub">เดินสะพานไม้ริมแม่น้ำป่าสัก ชิมขนมกงและอาหารพื้นบ้านไท-ยวน</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">16:45 น. (ขับต่อเพียง 5 นาที · 3 กม. ติดกัน!)</span>
                  <span class="timeline-title">3. วัดเขาแก้ววรวิหาร (เสาไห้)</span>
                  <span class="timeline-sub">กราบพระประธานสมัยอยุธยาบนเนินเขาเตี้ย ชมวิวคุ้งน้ำยามเย็น</span>
                </div>
                <div class="timeline-item resort">
                  <span class="timeline-time">17:45 น.</span>
                  <span class="timeline-title">กลับเข้าพักผ่อนที่ นั่งกินนอนฟิน รีสอร์ท</span>
                  <span class="timeline-sub">เล่นน้ำสระว่ายน้ำ &amp; สั่งอาหารเครื่องดื่มที่คาเฟ่รีสอร์ท</span>
                </div>
              </div>

              <a class="btn-map-route" href="https://www.google.com/maps/dir/14.394722,100.938111/วิหารหลวงพ่อสำเร็จศักดิ์สิทธิ์+หนองแค+สระบุรี/ตลาดต้าน้ำโบราณบ้านต้นตาล+เสาไห้+สระบุรี/วัดเขาแก้ววรวิหาร+เสาไห้+สระบุรี/14.394722,100.938111" target="_blank" rel="noopener">
                <?= svg_icon('nav') ?> 🗺️ นำทางรูทโซน 1 บน Google Maps (หนองแค ➔ เสาไห้ ➔ รีสอร์ท)
              </a>
            </div>

            <!-- Zone 2 Panel -->
            <div class="zone-panel-inner" id="ztab-2">
              <div class="route-analysis-box">
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('map_pin') ?> พื้นที่โซน</div>
                  <div class="card-val" style="color:var(--brand-deep)">อ.แก่งคอย &amp; อ.มวกเหล็ก</div>
                  <div class="card-sub">แนวถนนมิตรภาพ (ทล.2) มุ่งหน้าภูเขา &amp; น้ำตก</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('clock') ?> เวลาทั้งทริป</div>
                  <div class="card-val">~6 ชม. 30 น. (เต็มวันสดชื่น)</div>
                  <div class="card-sub">ขับรถตรง ~1.5 ชม. · กิจกรรม 3.5 ชม.</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('shield') ?> การเดินทาง</div>
                  <div class="card-val" style="color:var(--good)">วิ่งตรงเส้นมิตรภาพ 8 เลน</div>
                  <div class="card-sub">เรียงตามทาง: แก่งคอย ➔ มวกเหล็ก ➔ น้ำตก ไม่ย้อนศร</div>
                </div>
              </div>

              <div class="timeline">
                <div class="timeline-item resort">
                  <span class="timeline-time">14:00 น.</span>
                  <span class="timeline-title">เช็คอินเข้าพัก นั่งกินนอนฟิน รีสอร์ท</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">08:30 น. (วันรุ่งขึ้น · 32 กม.)</span>
                  <span class="timeline-title">1. วัดป่าสว่างบุญ (เจดีย์ 500 ยอด แก่งคอย)</span>
                  <span class="timeline-sub">ชมพระมหาเจดีย์สีทอง 500 ยอดกลางขุนเขาช่วงเช้า</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">10:30 น. (ขับต่อบนมิตรภาพ 20 นาที · 18 กม.)</span>
                  <span class="timeline-title">2. ฟาร์มโคนมไทย-เดนมาร์ค (มวกเหล็ก)</span>
                  <span class="timeline-sub">นั่งรถรางชมทุ่งหญ้า ป้อนนมลูกวัว ชิมไอศกรีมนมสด</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">12:30 น. (ขับต่อไปน้ำตกเพียง 12 นาที · 9 กม.)</span>
                  <span class="timeline-title">3. อุทยานแห่งชาติน้ำตกเจ็ดสาวน้อย (มวกเหล็ก)</span>
                  <span class="timeline-sub">ชมน้ำตกหินปูน 7 ชั้น น้ำใสสีเขียวมรกต พักผ่อนใต้ร่มไม้ริมธาร</span>
                </div>
                <div class="timeline-item resort">
                  <span class="timeline-time">15:30 น.</span>
                  <span class="timeline-title">กลับเข้าสู่ นั่งกินนอนฟิน รีสอร์ท</span>
                </div>
              </div>

              <a class="btn-map-route" href="https://www.google.com/maps/dir/14.394722,100.938111/วัดป่าสว่างบุญ+สระบุรี/ฟาร์มโคนมไทย-เดนมาร์ค/อุทยานแห่งชาติน้ำตกเจ็ดสาวน้อย/14.394722,100.938111" target="_blank" rel="noopener">
                <?= svg_icon('nav') ?> 🗺️ นำทางรูทโซน 2 บน Google Maps (แก่งคอย ➔ มวกเหล็ก ➔ น้ำตก)
              </a>
            </div>

            <!-- Zone 3 Panel -->
            <div class="zone-panel-inner" id="ztab-3">
              <div class="route-analysis-box">
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('map_pin') ?> พื้นที่โซน</div>
                  <div class="card-val" style="color:var(--brand-deep)">อ.ท่าเรือ &amp; อ.พระพุทธบาท</div>
                  <div class="card-sub">โซนกิจกรรมครอบครัว &amp; รอยพระพุทธบาท</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('clock') ?> เวลาทั้งทริป</div>
                  <div class="card-val">2 วัน 1 คืน (ทริปครอบครัว)</div>
                  <div class="card-sub">สวนสัตว์ 2.5 ชม. · ไหว้พระพุทธบาท 1 ชม.</div>
                </div>
                <div class="analysis-stat-card">
                  <div class="card-head"><?= svg_icon('shield') ?> การเดินทาง</div>
                  <div class="card-val" style="color:var(--good)">ถนน 4–8 เลนตลอดสาย</div>
                  <div class="card-sub">ทล.33 ➔ ทล.329 ➔ ทล.1 พหลโยธิน</div>
                </div>
              </div>

              <div class="timeline">
                <div class="timeline-item resort">
                  <span class="timeline-time">14:00 น.</span>
                  <span class="timeline-title">เช็คอินเข้าพัก นั่งกินนอนฟิน รีสอร์ท</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">09:00 น. (วันรุ่งขึ้น · 30 กม.)</span>
                  <span class="timeline-title">1. ศรีอยุธยา ไลอ้อน ปาร์ค (สวนสัตว์เปิด ท่าเรือ)</span>
                  <span class="timeline-sub">เดินสกายวอล์กกระจกชมสิงโต ป้อนอาหารยีราฟ ช้าง คาปิบารา</span>
                </div>
                <div class="timeline-item">
                  <span class="timeline-time">13:30 น. (ขับต่อ 30 นาที · 28 กม.)</span>
                  <span class="timeline-title">2. วัดพระพุทธบาท ราชวรมหาวิหาร (พระพุทธบาท)</span>
                  <span class="timeline-sub">นมัสการรอยพระพุทธบาทศักดิ์สิทธิ์ พระอารามหลวงชั้นเอก</span>
                </div>
                <div class="timeline-item resort">
                  <span class="timeline-time">15:30 น.</span>
                  <span class="timeline-title">เดินทางกลับบ้านโดยสวัสดิภาพ หรือกลับมาพักผ่อนต่อที่รีสอร์ท</span>
                </div>
              </div>

              <a class="btn-map-route" href="https://www.google.com/maps/dir/14.394722,100.938111/ศรีอยุธยา+ไลอ้อน+ปาร์ค/วัดพระพุทธบาท+ราชวรมหาวิหาร+สระบุรี/14.394722,100.938111" target="_blank" rel="noopener">
                <?= svg_icon('nav') ?> 🗺️ นำทางรูทโซน 3 บน Google Maps (ท่าเรือ ➔ พระพุทธบาท)
              </a>
            </div>
          </div>

          <!-- ════ SUB-SECTION 3: CUSTOM AUTO-CLUSTER ROUTE ════ -->
          <div class="hub-panel" id="hub-custom" role="tabpanel" aria-labelledby="tab-hub-custom" tabindex="0" hidden>
            <p style="font-weight:700;margin-bottom:8px;color:var(--brand-deep);font-size:.92rem">
              ติ๊กเลือกสถานที่ท่องเที่ยว ระบบจะจัดกลุ่มการแวะ <strong>ตามโซนที่ใกล้ที่สุดให้จบทีละโซน</strong> เพื่อไม่ให้ขับรถวนข้ามไปข้ามมา:
            </p>

            <div id="customCheckboxes">
              <!-- Group 1: หนองแค–เสาไห้ -->
              <div class="zone-group-block">
                <div class="zone-group-header">
                  <div class="zone-group-title"><?= svg_icon('map_pin') ?> โซน 1: หนองแค–เสาไห้ (ใกล้รีสอร์ทที่สุด 21–25 กม.)</div>
                  <button type="button" class="btn-select-zone" data-group="zone1_nongkhae_saohai">✓ เลือกทั้งโซน 1</button>
                </div>
                <div class="custom-route-list">
                  <?php foreach ($trips as $t): if ($t['zone_id'] === 'zone1_nongkhae_saohai'): ?>
                      <div class="custom-route-item">
                        <input type="checkbox" id="chk_<?= h($t['id']) ?>" value="<?= h($t['search']) ?>"
                          data-name="<?= h($t['name']) ?>" data-zone="<?= h($t['zone_id']) ?>"
                          data-km="<?= (int)$t['km'] ?>" data-min="<?= (int)$t['minutes'] ?>"
                          data-lat="<?= $t['lat'] ?>" data-lng="<?= $t['lng'] ?>"
                          data-visit="<?= (int)$t['visit_mins'] ?>" checked>
                        <label for="chk_<?= h($t['id']) ?>"><strong><?= h($t['name']) ?></strong> (<?= h($t['cat_label']) ?>)</label>
                        <span class="badge-km"><?= (int)$t['km'] ?> กม.</span>
                      </div>
                  <?php endif;
                  endforeach; ?>
                </div>
              </div>

              <!-- Group 2: แก่งคอย–มวกเหล็ก -->
              <div class="zone-group-block">
                <div class="zone-group-header">
                  <div class="zone-group-title"><?= svg_icon('map_pin') ?> โซน 2: แก่งคอย–มวกเหล็ก (แนวมิตรภาพ 32–48 กม.)</div>
                  <button type="button" class="btn-select-zone" data-group="zone2_kaengkhoi_muaklek">✓ เลือกทั้งโซน 2</button>
                </div>
                <div class="custom-route-list">
                  <?php foreach ($trips as $t): if ($t['zone_id'] === 'zone2_kaengkhoi_muaklek'): ?>
                      <div class="custom-route-item">
                        <input type="checkbox" id="chk_<?= h($t['id']) ?>" value="<?= h($t['search']) ?>"
                          data-name="<?= h($t['name']) ?>" data-zone="<?= h($t['zone_id']) ?>"
                          data-km="<?= (int)$t['km'] ?>" data-min="<?= (int)$t['minutes'] ?>"
                          data-lat="<?= $t['lat'] ?>" data-lng="<?= $t['lng'] ?>"
                          data-visit="<?= (int)$t['visit_mins'] ?>" checked>
                        <label for="chk_<?= h($t['id']) ?>"><strong><?= h($t['name']) ?></strong> (<?= h($t['cat_label']) ?>)</label>
                        <span class="badge-km"><?= (int)$t['km'] ?> กม.</span>
                      </div>
                  <?php endif;
                  endforeach; ?>
                </div>
              </div>

              <!-- Group 3: ท่าเรือ–พระพุทธบาท -->
              <div class="zone-group-block">
                <div class="zone-group-header">
                  <div class="zone-group-title"><?= svg_icon('map_pin') ?> โซน 3: ท่าเรือ–พระพุทธบาท (30–52 กม.)</div>
                  <button type="button" class="btn-select-zone" data-group="zone3_tharua_phrabat">✓ เลือกทั้งโซน 3</button>
                </div>
                <div class="custom-route-list">
                  <?php foreach ($trips as $t): if ($t['zone_id'] === 'zone3_tharua_phrabat'): ?>
                      <div class="custom-route-item">
                        <input type="checkbox" id="chk_<?= h($t['id']) ?>" value="<?= h($t['search']) ?>"
                          data-name="<?= h($t['name']) ?>" data-zone="<?= h($t['zone_id']) ?>"
                          data-km="<?= (int)$t['km'] ?>" data-min="<?= (int)$t['minutes'] ?>"
                          data-lat="<?= $t['lat'] ?>" data-lng="<?= $t['lng'] ?>"
                          data-visit="<?= (int)$t['visit_mins'] ?>" checked>
                        <label for="chk_<?= h($t['id']) ?>"><strong><?= h($t['name']) ?></strong> (<?= h($t['cat_label']) ?>)</label>
                        <span class="badge-km"><?= (int)$t['km'] ?> กม.</span>
                      </div>
                  <?php endif;
                  endforeach; ?>
                </div>
              </div>
            </div>

            <div class="route-analysis-box" style="margin-top:8px">
              <div class="analysis-stat-card">
                <div class="card-head"><?= svg_icon('map_pin') ?> รูปแบบเส้นทาง</div>
                <div class="card-val" id="customZoneStatus" style="color:var(--brand-deep)">เที่ยวเรียงตามโซน</div>
                <div class="card-sub">จบทีละโซน ไม่ขับรถข้ามไปข้ามมา</div>
              </div>
              <div class="analysis-stat-card">
                <div class="card-head"><?= svg_icon('clock') ?> เวลาเดินทาง + เที่ยว</div>
                <div class="card-val" id="customTotalDuration">~7 ชม. 30 น.</div>
                <div class="card-sub" id="customTimeBreakdown">ขับรถ ~2 ชม. · เที่ยว ~5.5 ชม.</div>
              </div>
              <div class="analysis-stat-card">
                <div class="card-head"><?= svg_icon('route') ?> ระยะทางรวมไป-กลับ</div>
                <div class="card-val" id="customTotalKm">~120 กม.</div>
                <div class="card-sub" id="customSummaryTxt">เลือก 8 สถานที่</div>
              </div>
            </div>

            <a class="btn-map-route" id="btnCustomMapRoute" href="#" target="_blank" rel="noopener" style="margin-top:8px">
              <?= svg_icon('nav') ?> 🗺️ เปิด Google Maps นำทางตามโซน (Multi-stop Route)
            </a>
          </div>

          <!-- ════ SUB-SECTION 4: 8 COMPACT DESTINATION CARDS ════ -->
          <div class="hub-panel" id="hub-cards" role="tabpanel" aria-labelledby="tab-hub-cards" tabindex="0" hidden>
            <div class="filter-bar-compact">
              <div class="planner-chips">
                <span class="chip-label">โซน:</span>
                <button type="button" class="filter-chip zone-chip active" data-zone="all">ทั้งหมด (8 แห่ง)</button>
                <button type="button" class="filter-chip zone-chip" data-zone="zone1_nongkhae_saohai">หนองแค–เสาไห้</button>
                <button type="button" class="filter-chip zone-chip" data-zone="zone2_kaengkhoi_muaklek">แก่งคอย–มวกเหล็ก</button>
                <button type="button" class="filter-chip zone-chip" data-zone="zone3_tharua_phrabat">ท่าเรือ–พระพุทธบาท</button>
              </div>
              <div class="planner-chips">
                <span class="chip-label">หมวด:</span>
                <button type="button" class="filter-chip cat-chip active" data-cat="all">ทั้งหมด</button>
                <button type="button" class="filter-chip cat-chip" data-cat="temple">🛕 วัด</button>
                <button type="button" class="filter-chip cat-chip" data-cat="nature">🌿 ธรรมชาติ</button>
                <button type="button" class="filter-chip cat-chip" data-cat="zoo">🦁 สวนสัตว์</button>
                <button type="button" class="filter-chip cat-chip" data-cat="food">🍜 ตลาด</button>
              </div>
            </div>

            <div class="grid grid-2" id="tripsGrid">
              <?php foreach ($trips as $idx => $t): ?>
                <article class="trip reveal-on-scroll stagger-<?= ($idx % 2) + 1 ?>"
                  data-km="<?= (int) $t['km'] ?>" data-cat="<?= h($t['category']) ?>"
                  data-zone="<?= h($t['zone_id']) ?>" data-id="<?= h($t['id']) ?>">
                  <div class="trip-head bar-<?= h($t['bar']) ?>">
                    <span class="kick"><?= h($t['kicker']) ?></span>
                    <h3><?= h($t['name']) ?></h3>
                  </div>
                  <div class="photo-slot t-<?= h($t['tint']) ?>">
                    <span class="place-tag <?= h($t['bar']) ?>">
                      <?= svg_icon($t['category']) ?> <?= h($t['cat_label']) ?>
                    </span>
                    <span class="zone-tag-badge">📍 <?= h($t['zone_name']) ?></span>
                    <img src="<?= h(homepage_photo($t['photo'])) ?>" width="640" height="<?= in_array(pathinfo($t['photo'], PATHINFO_FILENAME), ['wat-khao-kaeo','chet-sao-noi','thai-denmark-farm','ban-ton-tan-market'], true) ? 478 : 357 ?>" decoding="async" alt="<?= h($t['name']) ?> สระบุรี" loading="lazy">
                  </div>
                  <div class="dist">
                    <div class="dist-stat">
                      <div class="stat-icon"><?= svg_icon('clock') ?></div>
                      <div>
                        <b><?= (int) $t['minutes'] ?></b>
                        <span>นาที (ขับรถ)</span>
                      </div>
                    </div>
                    <div class="dist-stat">
                      <div class="stat-icon"><?= svg_icon('car_drive') ?></div>
                      <div>
                        <b><?= (int) $t['km'] ?></b>
                        <span>กิโลเมตร</span>
                      </div>
                    </div>
                  </div>
                  <div class="trip-body">
                    <p class="lead"><?= h($t['headline']) ?></p>
                    <p><?= h($t['desc']) ?></p>

                    <button type="button" class="trip-details-toggle">
                      <span>ดูรายละเอียด &amp; เส้นทางถนนใหญ่ ▾</span>
                    </button>

                    <div class="trip-collapsible">
                      <div class="trip-road-guide">
                        <p><strong>ทางหลัก:</strong> <?= h($t['highway']) ?></p>
                        <p style="margin-top:2px;color:#991B1B"><strong>⚠️ ข้อแนะนำ:</strong> <?= h($t['avoid_shortcut']) ?></p>
                      </div>
                      <ul class="trip-meta">
                        <li><span class="meta-ic"><?= svg_icon('clock') ?></span><span><?= h($t['hours']) ?> (~<?= (int)$t['visit_mins'] ?> นาที)</span></li>
                        <li><span class="meta-ic"><?= svg_icon('ticket') ?></span><span><?= h($t['fee']) ?></span></li>
                        <li><span class="meta-ic"><?= svg_icon('gas') ?></span><span><?= h($t['rest_stop']) ?></span></li>
                      </ul>
                      <div class="trip-tip">
                        <p>💡 <?= h($t['tips']) ?></p>
                      </div>
                    </div>
                  </div>
                  <div class="trip-foot">
                    <a class="go" href="<?= h(dir_url($t['search'])) ?>" target="_blank" rel="noopener"
                      data-ga="trip_directions" data-ga-label="<?= h($t['name']) ?>">
                      <?= svg_icon('nav') ?> นำทาง
                    </a>
                    <a class="rev" href="<?= h(place_url($t['search'])) ?>" target="_blank" rel="noopener"
                      data-ga="trip_reviews" data-ga-label="<?= h($t['name']) ?>">
                      <?= svg_icon('star') ?> ดูรีวิว
                    </a>
                  </div>
                </article>
              <?php endforeach; ?>
            </div>
          </div>
        </div>
      </section>

      <!-- ══ SECTION 03: NEARBY ══ -->
      <section class="section" id="nearby">
        <div class="section-hero-header reveal-on-scroll">
          <div class="header-watermark-wrap" aria-hidden="true">
            <span class="header-watermark-text">NEARBY PLACES</span>
            <span class="header-watermark-icon"><?= svg_icon('map_pin') ?></span>
          </div>
          <div class="header-frame">
            <span class="corner-bracket top-left" aria-hidden="true"></span>
            <span class="corner-bracket bottom-right" aria-hidden="true"></span>
            <div class="header-pill">
              <span class="pill-num">03</span>
              <span class="pill-title">SURROUNDINGS</span>
            </div>
            <h2 class="header-title">ใกล้ที่พัก — ของที่ต้องใช้จริง</h2>
            <p class="header-desc">มาทำงานที่นิคม หรือมาพักผ่อน นี่คือของจำเป็นรอบที่พัก กดชื่อเพื่อดูเส้นทางและระยะทางจริงบน Google Maps</p>
          </div>
        </div>

        <div class="grid grid-3">
          <?php foreach ($nearby as $idx => $n): ?>
            <div class="near reveal-on-scroll stagger-<?= ($idx % 3) + 1 ?>">
              <div class="near-head">
                <span class="near-ic"><?= svg_icon($n['icon']) ?></span>
                <h3><?= h($n['title']) ?></h3>
              </div>
              <ul class="t-<?= h($n['tint']) ?>">
                <?php foreach ($n['items'] as $item): ?>
                  <li>
                    <?php if ($item['q'] !== ''): ?>
                      <a href="<?= h(dir_url($item['q'])) ?>" target="_blank" rel="noopener"
                        data-ga="nearby_directions" data-ga-label="<?= h($item['name']) ?>">
                        <?= h($item['name']) ?>
                      </a>
                    <?php else: ?>
                      <span><?= h($item['name']) ?></span>
                    <?php endif; ?>
                    <?php if ($item['note'] !== ''): ?>
                      <em class="near-note"><?= h($item['note']) ?></em>
                    <?php endif; ?>
                  </li>
                <?php endforeach; ?>
              </ul>
            </div>
          <?php endforeach; ?>
        </div>
      </section>

      <section class="section" aria-labelledby="budget-stay-heading">
        <div class="cta-panel">
          <h2 id="budget-stay-heading">ที่พักหนองแค สระบุรี ราคาถูก เริ่มต้น 600 บาท/คืน</h2>
          <p>เลือกห้องพักรายวัน 4 โซนสำหรับวันทำงานหรือวันพักผ่อน ที่นั่งกินนอนฟิน โคกแย้ หนองแค มีสระว่ายน้ำ คาเฟ่ ที่จอดรถ และ Wi-Fi ฟรี ดูภาพห้องจริงและราคาแต่ละโซนก่อนตัดสินใจ ราคาขึ้นอยู่กับโซนและวันเข้าพัก ยังไม่รวมค่ามัดจำ</p>
          <h3>หาที่พักใกล้นิคมหนองแค สำหรับทำงานหรือทีมช่าง?</h3>
          <p>พักบนถนนสุวรรณศร แล้วเปิดเส้นทางไปนิคมอุตสาหกรรมหนองแค รวมถึงประตูโรงงานที่จะไปจริง หากพักหลายคืนหรือเป็นทีมงาน แจ้งวันที่ จำนวนคน และจำนวนห้องเพื่อให้ทีมงานเสนอราคาและยืนยันห้องว่าง</p>
          <div class="hero-actions" style="margin-bottom:0">
            <a class="btn btn-gold" href="#rooms">ดูห้องพักและราคา ▸</a>
            <a class="btn btn-ghost" href="<?= h(dir_url('นิคมอุตสาหกรรมหนองแค สระบุรี')) ?>" target="_blank" rel="noopener">เส้นทางจากที่พักไปนิคมหนองแค ▸</a>
          </div>
        </div>
      </section>

      <section class="section" aria-labelledby="event-stay-heading">
        <div class="cta-panel">
          <h2 id="event-stay-heading">ไปงานสระบุรี–นครนายก แล้วกลับมานอนฟิน</h2>
          <p>ดูงานวิ่ง เทศกาล และคอนเสิร์ต พร้อมสถานที่และเส้นทางจากที่พักหนองแค มีที่จอดรถ สระว่ายน้ำ คาเฟ่ และ Wi-Fi ฟรี</p>
          <div class="hero-actions" style="margin-bottom:0">
            <a class="btn btn-gold" href="/events/">ดูงานใกล้ที่พักสระบุรี–นครนายก ▸</a>
            <a class="btn btn-ghost" href="/events/saraburi-winter-run-2026/">ที่พักสำหรับไปโออิมิคาเฟ่ · Saraburi Winter Run 2026 ▸</a>
          </div>
        </div>
      </section>

      <!-- ══ CTA SECTION ══ -->
      <section class="section">
        <div class="cta-panel reveal-on-scroll">
          <h2>ห้องว่างเช็คได้ตอนนี้ ไม่ต้องรอระบบ</h2>
          <p>ที่นี่เจ้าของรับสายเอง ทักไลน์หรือโทรมาบอกวันที่กับจำนวนคน เราตอบกลับพร้อมรูปห้องจริงและราคาสุทธิ</p>
          <div class="hero-actions" style="margin-bottom:0">
            <a class="btn btn-gold" href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="cta_panel">
              <?= svg_icon('line') ?> ทักไลน์ <?= h(LINE_ID) ?>
            </a>
            <a class="btn btn-ghost" href="tel:0898895019" data-ga-loc="cta_panel">
              <?= svg_icon('phone') ?> โทร <?= h(PHONE_MAIN) ?>
            </a>
          </div>
        </div>
      </section>

      <!-- ══ SECTION 04: BOOK / CONTACT ══ -->
      <section class="section" id="book">
        <div class="section-hero-header reveal-on-scroll">
          <div class="header-watermark-wrap" aria-hidden="true">
            <span class="header-watermark-text">RESERVATIONS</span>
            <span class="header-watermark-icon"><?= svg_icon('phone') ?></span>
          </div>
          <div class="header-frame">
            <span class="corner-bracket top-left" aria-hidden="true"></span>
            <span class="corner-bracket bottom-right" aria-hidden="true"></span>
            <div class="header-pill">
              <span class="pill-num">04</span>
              <span class="pill-title">DIRECT CONTACT</span>
            </div>
            <h2 class="header-title">จองห้องพัก &amp; ติดต่อเรา</h2>
            <p class="header-desc">เลือกช่องทางที่สะดวก — ไลน์ตอบเร็วที่สุด มีเบอร์ตรงสำหรับจองห้องและสั่งอาหาร</p>
          </div>
        </div>

        <div class="contact-grid reveal-on-scroll">
          <div class="chan">
            <a href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="contact">
              <span class="badge b-line" aria-hidden="true"><?= svg_icon('line') ?></span>
              <div class="info-col">
                <b>LINE Official — แนะนำ</b>
                <span class="sub-txt"><?= h(LINE_ID) ?> · ตอบเร็วที่สุด ส่งรูปห้องจริงทันที</span>
              </div>
            </a>
            <a href="tel:0898895019" data-ga-loc="contact">
              <span class="badge b-tel-main" aria-hidden="true"><?= svg_icon('phone') ?></span>
              <div class="info-col">
                <b><?= h(PHONE_MAIN) ?></b>
                <span class="sub-txt">สายหลัก — จองห้องพัก &amp; เช็คห้องว่าง</span>
              </div>
            </a>
            <a href="tel:0955568871" data-ga-loc="contact_cafe">
              <span class="badge b-tel-cafe" aria-hidden="true"><?= svg_icon('coffee') ?></span>
              <div class="info-col">
                <b><?= h(PHONE_2) ?></b>
                <span class="sub-txt">สายคาเฟ่ — สั่งอาหาร เครื่องดื่ม &amp; เบเกอรี่</span>
              </div>
            </a>
            <a href="tel:0838794469" data-ga-loc="contact">
              <span class="badge b-tel-sub" aria-hidden="true"><?= svg_icon('bell') ?></span>
              <div class="info-col">
                <b><?= h(PHONE_3) ?></b>
                <span class="sub-txt">สายสำรอง — ติดต่อทั่วไป</span>
              </div>
            </a>
            <a href="<?= MESSENGER_URL ?>" target="_blank" rel="noopener" data-ga-loc="contact">
              <span class="badge b-fb" aria-hidden="true"><?= svg_icon('facebook') ?></span>
              <div class="info-col">
                <b>Facebook Messenger</b>
                <span class="sub-txt">ทักแชทเพจ · ติดตามโปรโมชั่นช่วงเทศกาล</span>
              </div>
            </a>
            <a href="mailto:<?= EMAIL ?>" data-ga-loc="contact">
              <span class="badge b-mail" aria-hidden="true"><?= svg_icon('mail') ?></span>
              <div class="info-col">
                <b><?= h(EMAIL) ?></b>
                <span class="sub-txt">ขอใบเสนอราคา / ออกบิลบริษัท</span>
              </div>
            </a>
          </div>

          <div class="qr">
            <h3>สแกนแอดไลน์</h3>
            <img src="https://qr-official.line.me/gs/M_726ltory_BW.png?oat_content=qr"
              alt="QR Code LINE Official นั่งกินนอนฟิน รีสอร์ท" loading="lazy" width="180" height="180">
            <p>
              <?= h(ADDR_STREET) ?><br>
              <?= h(ADDR_LOCALITY) ?> จ.<?= h(ADDR_REGION) ?> <?= ADDR_ZIP ?>
            </p>
            <p style="margin-top:8px">
              <a href="https://www.google.com/maps?cid=<?= GMAPS_CID ?>" target="_blank" rel="noopener" data-ga-loc="contact">
                ดูรีวิว <?= h(GOOGLE_RATING) ?>★ บน Google Maps
              </a>
            </p>
          </div>
        </div>

        <div class="map-frame reveal-on-scroll">
          <iframe
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3945.0898583039716!2d100.93811092422852!3d14.394722467895235!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x311d954a6fc4e101%3A0xda0748cd9b094f87!2z4LiZ4Lix4LmI4LiH4LiB4Li04LiZ4LiZ4Lit4LiZ4Lif4Li04LiZIOC4o-C4teC4quC4reC4o-C5jOC4lw!5e1!3m2!1sth!2sth!4v1755761020244!5m2!1sth!2sth"
            title="แผนที่ นั่งกินนอนฟิน รีสอร์ท ต.โคกแย้ อ.หนองแค จ.สระบุรี"
            loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
        </div>
      </section>

      <!-- ══ SECTION 05: FAQ ══ -->
      <section class="section" id="faq">
        <div class="section-hero-header reveal-on-scroll">
          <div class="header-watermark-wrap" aria-hidden="true">
            <span class="header-watermark-text">QUESTIONS &amp; FAQ</span>
            <span class="header-watermark-icon"><?= svg_icon('sparkle') ?></span>
          </div>
          <div class="header-frame">
            <span class="corner-bracket top-left" aria-hidden="true"></span>
            <span class="corner-bracket bottom-right" aria-hidden="true"></span>
            <div class="header-pill">
              <span class="pill-num">05</span>
              <span class="pill-title">HELP &amp; ASSISTANCE</span>
            </div>
            <h2 class="header-title">คำถามที่พบบ่อย</h2>
            <p class="header-desc">เรื่องที่แขกถามเข้ามาทางไลน์บ่อยที่สุด รวบไว้ให้อ่านจบก่อนโทร</p>
          </div>
        </div>

        <div class="faq reveal-on-scroll">
          <?php foreach ($faqs as $i => $f): ?>
            <details<?= $i === 0 ? ' open' : '' ?>>
              <summary><?= h($f['q']) ?></summary>
              <div class="ans"><?= h($f['a']) ?></div>
              </details>
            <?php endforeach; ?>
        </div>
      </section>

      <?php require __DIR__.'/includes/visitor-stats.php'; ?>
    </main>

    <!-- ══ FOOTER ══ -->
    <footer class="foot">
      <nav class="foot-nav" aria-label="เมนูท้ายหน้า">
        <a href="#main"><?= svg_icon('bed') ?>หน้าแรก</a>
        <a href="rooms-360.php?zone=A"><?= svg_icon('camera') ?>ชมห้อง 360°</a>
        <a href="#rooms"><?= svg_icon('door') ?>ห้องพัก</a>
        <a href="menu.html"><?= svg_icon('coffee') ?>เมนูคาเฟ่</a>
        <a href="#trips"><?= svg_icon('compass') ?>เที่ยว &amp; AI</a>
        <a href="#book"><?= svg_icon('phone') ?>จอง/ติดต่อ</a>
      </nav>

      <div class="foot-body">
        <div>
          <h4><?= h(BRAND) ?></h4>
          <p style="font-size:.92rem">
            ที่พักรายวันและรายเดือน ต.โคกแย้ อ.หนองแค จ.สระบุรี ใกล้นิคมอุตสาหกรรมหนองแค
            มีสระว่ายน้ำ คาเฟ่เบเกอรี่ ที่จอดรถหน้าห้อง และรับสัตว์เลี้ยง
            เดิมชื่อ <?= h(BRAND_ALT) ?>
          </p>
        </div>
        <div>
          <h4>เมนูลัด</h4>
          <ul>
            <li><a href="rooms-360.php?zone=A">ชมภายในห้องพักแบบ 360°</a></li>
            <li><a href="#rooms">ห้องพัก &amp; ราคา</a></li>
            <li><a href="#trips">AI วางแผนเที่ยว &amp; โซนท่องเที่ยว</a></li>
            <li><a href="#nearby">สถานที่ใกล้เคียง</a></li>
            <li><a href="menu.html">เมนูคาเฟ่ &amp; อาหาร</a></li>
            <li><a href="/events/">งานใกล้ที่พัก · สระบุรี–นครนายก</a></li>
            <li><a href="#faq">คำถามที่พบบ่อย</a></li>
          </ul>
        </div>
        <div>
          <h4>ติดต่อ</h4>
          <ul>
            <li><?= h(ADDR_STREET) ?><br><?= h(ADDR_LOCALITY) ?> จ.<?= h(ADDR_REGION) ?> <?= ADDR_ZIP ?></li>
            <li><a href="tel:0898895019" data-ga-loc="footer">089-889-5019 (จองห้อง)</a></li>
            <li><a href="tel:0955568871" data-ga-loc="footer_cafe">095-556-8871 (คาเฟ่)</a></li>
            <li><a href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="footer">LINE <?= h(LINE_ID) ?></a></li>
            <li><a href="mailto:<?= EMAIL ?>" data-ga-loc="footer"><?= h(EMAIL) ?></a></li>
            <li>คาเฟ่ <?= CAFE_OPEN ?>–<?= CAFE_CLOSE ?> น. ทุกวัน</li>
          </ul>
        </div>
      </div>

      <?php if ($visits): ?>
        <div class="foot-count">
          <div><b data-visitor-stat="today"><?= number_format($visits['today']) ?></b><span>ผู้เข้าชมวันนี้</span></div>
          <div><b data-visitor-stat="total"><?= number_format($visits['total']) ?></b><span>ผู้เข้าชมทั้งหมด</span></div>
          <div><b data-visitor-stat="views"><?= number_format($visits['views']) ?></b><span>ครั้งที่เปิดหน้าเว็บ</span></div>
          <div><b data-visitor-stat="online"><?= number_format($visits['online']) ?></b><span>กำลังดูอยู่ตอนนี้</span></div>
        </div>
      <?php endif; ?>

      <div class="foot-legal">
        &copy; <?= date('Y') ?> <?= h(BRAND) ?> · <?= h(BRAND_ALT) ?> จ.สระบุรี — สงวนลิขสิทธิ์
      </div>
    </footer>
  </div>

  <!-- ══ MOBILE ACTION BAR ══ -->
  <div class="actionbar">
    <a class="ab-tour" href="#availability-calendar" data-ga="cta_click" data-ga-label="sticky_calendar"><?= svg_icon('calendar') ?> เช็กห้องว่าง</a>
    <a class="ab-line" href="<?= LINE_URL ?>" target="_blank" rel="noopener" data-ga-loc="sticky_bar"><?= svg_icon('line') ?> แชท LINE จองห้อง</a>
    <a class="ab-tel" href="tel:0898895019" data-ga-loc="sticky_bar"><?= svg_icon('phone') ?> โทรเลย</a>
  </div>

  <!-- ══ CLIENT LOGIC, GEMINI AI PLANNER & ZONE SCRIPT ══ -->
  <script defer src="/assets/homepage.20261012.min.js"></script>

</body>

</html>
