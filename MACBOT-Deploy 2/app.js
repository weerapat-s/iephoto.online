/* MACBOT — scroll choreography: maps page scroll to the 3D scene, cards, HUD and reveals. */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

  const hero = $("#hero"), heroCopy = $("#hero-copy"), heroSecond = $("#hero-second"), cue = $("#scroll-cue");
  const assembly = $("#assembly"), chapters = $$(".chapter");
  const hud = $("#hud"), rail = $$(".rail a"), counter = $("#counter"), bar = $("#progress-bar");
  const calloutLayer = $("#callouts"), canvas = $("#robot"), stage = $("#stage");
  const mobile = matchMedia("(max-width: 700px)");
  const last = chapters.length - 1;

  /* ---------- scene ---------- */
  let scene = null;
  const pool = [];
  function drawCallouts(list) {
    while (pool.length < list.length) {
      const el = document.createElement("div");
      el.className = "callout";
      el.innerHTML = "<span></span>";
      calloutLayer.appendChild(el);
      pool.push(el);
    }
    pool.forEach((el, i) => {
      const c = list[i];
      if (!c || c.o < 0.01) { el.style.opacity = 0; return; }
      if (el.firstChild.textContent !== c.text) el.firstChild.textContent = c.text;
      el.style.opacity = c.o;
      el.style.transform = `translate(${c.x.toFixed(1)}px, ${(c.y - 16).toFixed(1)}px)`;
    });
  }
  function fallback() {
    canvas.hidden = true;
    stage.querySelector(".stage-fallback").hidden = false;
    $$(".tools button").forEach(b => { b.disabled = true; });
  }
  try {
    if (!window.MacbotScene) throw new Error("WebGL scene unavailable");
    scene = window.MacbotScene.create(canvas, { onFrame: drawCallouts, onLost: fallback });
    window.macbot = scene;
  } catch (err) {
    console.warn(err);
    fallback();
  }

  /* ---------- scroll mapping ---------- */
  let current = -1, queued = false;
  function update() {
    queued = false;
    const vh = window.innerHeight;
    const hr = hero.getBoundingClientRect();
    const h = clamp(-hr.top / Math.max(1, hr.height - vh), 0, 1);

    // hero copy: lifts and fades, second line rises in
    heroCopy.style.opacity = 1 - smooth(h / 0.32);
    heroCopy.style.transform = `translateY(${-h * 120}px) scale(${1 - h * 0.08})`;
    const s2 = smooth((h - 0.38) / 0.25) * (1 - smooth((h - 0.86) / 0.14));
    heroSecond.style.opacity = s2;
    heroSecond.style.transform = `translateY(${(1 - s2) * 40}px)`;
    cue.style.opacity = h > 0.04 ? 0 : 1;

    const ar = assembly.getBoundingClientRect();
    const inAssembly = ar.top < vh * 0.65 && ar.bottom > vh * 0.35;
    const stageVisible = hr.bottom > 0 || (ar.top < vh && ar.bottom > 0);

    // assembly progress p in [0, chapters)
    let p = 0;
    const mid = vh * 0.5;
    chapters.forEach((ch, i) => {
      const r = ch.getBoundingClientRect();
      if (r.top <= mid) p = i + clamp((mid - r.top) / r.height, 0, 0.999);
    });
    const idx = clamp(Math.floor(p), 0, last);

    if (scene) {
      scene.setActive(stageVisible);
      if (ar.top < vh * 0.9) {
        scene.setAssembly(p);
        scene.setShift(mobile.matches ? 0 : 0.17, mobile.matches ? -0.2 : 0);
      } else {
        scene.setHero(h);
        scene.setShift(0, mobile.matches ? 0.2 : 0.21);
      }
    }
    stage.style.visibility = stageVisible ? "visible" : "hidden";
    calloutLayer.style.opacity = inAssembly ? 1 : 0;

    hud.classList.toggle("is-on", inAssembly);
    bar.style.width = (clamp(p / chapters.length, 0, 1) * 100).toFixed(2) + "%";
    if (idx !== current) {
      current = idx;
      chapters.forEach((ch, i) => ch.classList.toggle("is-active", i === idx));
      rail.forEach((a, i) => {
        a.classList.toggle("done", i < idx);
        if (i === idx) a.setAttribute("aria-current", "step"); else a.removeAttribute("aria-current");
      });
      counter.textContent = `${idx} / ${last}`;
    }
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);
  mobile.addEventListener("change", queue);

  function goTo(i) {
    const ch = chapters[i];
    const top = ch.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ch.offsetHeight * 0.62 - window.innerHeight * 0.5, behavior: "smooth" });
  }
  rail.forEach((a, i) => a.addEventListener("click", e => {
    e.preventDefault();
    history.replaceState(null, "", a.hash);
    goTo(i);
  }));
  $("#btn-play").addEventListener("click", () => scene && scene.play());
  $("#btn-zoom-in").addEventListener("click", () => scene && scene.zoom(0.85));
  $("#btn-zoom-out").addEventListener("click", () => scene && scene.zoom(1.18));
  $("#btn-reset").addEventListener("click", () => scene && scene.reset());

  /* ---------- reveals ---------- */
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
  }), { rootMargin: "0px 0px -12% 0px" });
  $$(".reveal").forEach(el => io.observe(el));

  /* ---------- checklist ---------- */
  const boxes = $$(".checklist input"), count = $("#check-count");
  const tally = () => {
    const n = boxes.filter(b => b.checked).length;
    count.textContent = n === boxes.length ? "ครบทุกข้อ พร้อมวิ่งแล้ว" : `ตรวจแล้ว ${n} จาก ${boxes.length} ข้อ`;
  };
  boxes.forEach(b => b.addEventListener("change", tally));
  tally();

  // deep link #step-N
  const m = location.hash.match(/^#step-(\d)$/);
  if (m) requestAnimationFrame(() => goTo(+m[1]));
  update();
})();
