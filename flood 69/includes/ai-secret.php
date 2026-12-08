<?php
/**
 * AI API keys (Gemini, OpenRouter) for the endpoints in /api — server-side only.
 *
 * - Never send this value to the browser and never commit it to a public repository.
 * - This folder is closed to web requests by includes/.htaccess; the file also prints nothing when executed.
 * - To rotate: replace the value below (Google AI Studio / Google Cloud console → API keys), then delete cache/ai_model.json.
 * - 'sign_key' signs the records this server writes to Firestore, so records injected by anyone else are ignored when read back.
 * - 'model' is optional: leave empty to let api/ai.php pick the newest available Flash model.
 */
return [
    'gemini_api_key' => 'AQ.Ab8RN6Lt6eTCptzbqBeBWxGB01SqJ68IdCHRgvLgG5V17VvN7g',
    'model' => '',
    // ใช้เซ็นกำกับบันทึกที่เซิร์ฟเวอร์นี้เขียนลง Firestore — ตอนอ่านกลับจะแสดงเฉพาะเอกสารที่ลายเซ็นถูกต้อง
    // (เปลี่ยนค่านี้แล้วบันทึกเก่าใน Firestore จะไม่ถูกแสดงอีก)
    'sign_key' => 'c03d1d1293f40fcbff0da4e931f395e05f46693bb111a627c02916587ed509f3',
    // OpenRouter (https://openrouter.ai) — ใช้เป็นทางสำรองเมื่อ Gemini ใช้ไม่ได้ และใช้เขียนบทวิเคราะห์เหตุการณ์ · ลองทีละ key ตามลำดับ
    // เปลี่ยน key: แก้ค่าด้านล่าง (OpenRouter → Keys) · 'openrouter_models' ว่าง = ให้ระบบเลือกรุ่นเอง (includes/openrouter.php)
    'openrouter_api_keys' => [
        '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',
        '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',
    ],
    'openrouter_models' => [],
    // Longdo Map API (ค้นหาสถานที่ ที่อยู่จากพิกัด เส้นทาง ความเร็วจราจร ภาพจราจร) — ใช้ฝั่งเซิร์ฟเวอร์เท่านั้นผ่าน includes/longdo.php
    // key นี้ใช้ได้ถึง longdo_key_expires — หลังจากนั้น (หรือเมื่อ Longdo ตอบว่า key ใช้ไม่ได้) ระบบสลับไปใช้ทางสำรองเอง
    'longdo_api_key' => 'b6663c402af87e58fe9faddefa7deba8',
    'longdo_key_expires' => '2026-10-31',
];
