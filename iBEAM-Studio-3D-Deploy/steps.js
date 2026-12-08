/* MACBOT — scene data for each scroll chapter.
   World: millimetres inside the robot, X = robot left (+) / right (−), Y up, +Z = nose.
   Ground is at Y = -21 (bottom of the caster ball).
   cam: az = azimuth (rad, 0 = looking from the nose side), el = elevation (rad),
        r = distance (scene units, 1 unit = 100 mm), t = look-at point in mm. */
window.MACBOT_HERO_CAM = { az: 0.85, el: 0.28, r: 6.4, t: [0, 4, 0] };

window.MACBOT_STEPS = [
  { key: "parts",   cam: { az: 0.78, el: 0.5, r: 9.2, t: [0, 10, 10] },
    callouts: [] },
  { key: "chassis", cam: { az: 0.95, el: 0.42, r: 4.9, t: [0, 8, 0] },
    callouts: [
      { text: "หัวรถ · ปลายลาด", at: [0, 9, 88] },
      { text: "ปีกหลังทรง F1", at: [-38, 26, -92] }
    ] },
  { key: "caster",  cam: { az: 0.55, el: -0.2, r: 3.6, t: [0, -4, 30] },
    callouts: [
      { text: "ลูกบอลหมุนได้ 360°", at: [1, -19, 34] }
    ] },
  { key: "motors",  cam: { az: 2.35, el: 0.6, r: 3.7, t: [0, 10, -64] },
    callouts: [
      { text: "เพลาหันออกด้านข้าง", at: [-34, 14, -84] },
      { text: "คลิป U ล็อกมอเตอร์", at: [12, 26, -78] }
    ] },
  { key: "wheels",  cam: { az: 2.1, el: 0.32, r: 4.6, t: [0, 10, -55] },
    callouts: [
      { text: "ล้อขับ Ø66 มม.", at: [-56, 46, -84] }
    ] },
  { key: "board",   cam: { az: 0.7, el: 0.74, r: 4.7, t: [0, 18, 0] },
    callouts: [
      { text: "บอร์ด iBEAM + รางถ่าน", at: [22, 30, 6] }
    ] },
  { key: "sensors", cam: { az: 0.62, el: 0.1, r: 3.9, t: [0, 2, 55] },
    callouts: [
      { text: "แท่น ZX‑03", at: [-40, 18, 72] },
      { text: "หัวตรวจมองลงพื้น", at: [16, -1, 74] }
    ] },
  { key: "wiring",  cam: { az: 0.2, el: 1.0, r: 4.9, t: [0, 18, -4] },
    callouts: [
      { text: "MOTOR‑L / MOTOR‑R", at: [-10, 30, -20] },
      { text: "LEFT / RIGHT SENSOR", at: [0, 28, 32] }
    ] },
  { key: "run",     cam: { az: 0.9, el: 0.42, r: 6.4, t: [0, 0, 0] },
    callouts: [] }
];
