# ชุดอัปเดต WatchMovie 6.3 — 20 ตุลาคม 2026

ชุดนี้เป็น patch สะสมจาก 6.2 สำหรับโฟลเดอร์ WatchMovie เดิม มี 7 เรื่องใหม่/189 รายการ รวมภาพ สูตรนำเข้า ประวัติ และการปรับตัวเล่น ไม่ใช่เว็บติดตั้งใหม่ทั้งชุด

1. สำรองโฟลเดอร์เว็บเดิมก่อน แล้ววางไฟล์จาก ZIP ลงตำแหน่งเดิมตามโครงสร้าง อย่านำ .cache, .backups หรือไฟล์ QA ไป hosting
2. PHP hosting ต้องมี proxy.php ใหม่นี้พร้อม frontend/data/metadata/posters Python ต้องส่ง source_resolvers.py อยู่ข้าง server.py และเริ่ม server ใหม่
3. เปิดเว็บใหม่ให้ index.html โหลด app.js?v=6.3 และ data.js?v=5.8 บัญชีและระบบ auth เดิมยังใช้ต่อ การ์ดเรื่องใหม่อยู่หน้า “มาใหม่”
4. อ่าน docs/SOURCE_IMPORT_GUIDE.md ก่อนนำเข้าอีกครั้ง สูตรอยู่ assets/metadata/source-recipes.json; ผลตรวจและข้อจำกัดอยู่ assets/metadata/source-import-20261020.json
5. Merry Christmas Mr. Lawrence เปิดหน้าต้นทาง เพราะไม่อนุญาตให้ฝัง ดาบพิฆาตอสูรบาง iframe ยังไม่ยืนยันเล่นสำเร็จ; มีปุ่มเปิดต้นทางในตั้งค่า รายการ 40235 ฉบับเนื้อหาทางเพศโจ่งแจ้งไม่ได้เพิ่ม

ผ่าน tests 125 รายการ (Node84/Python41) ตรวจ desktop/mobile และตัวอย่าง playback ตาม CHANGELOG ไม่ได้เล่นครบทุกตอนหรือ deploy ไปเว็บจริง ไม่มีบัญชี/cache/QA fixture ใน ZIP

Manifest ระบุ SHA-256 ของทุกไฟล์ในชุด (ยกเว้น manifest เอง) ใช้ตรวจความครบหลังแตก ZIP
