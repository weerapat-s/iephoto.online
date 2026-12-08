import { startLiveGame } from "./firebase-client.js";

// Every mood drives the overlay on the portrait: tint colour, floating face,
// chip label and the meter width. Energy is 0-100 and only feeds the meter.
const MOODS = {
  idle: { emoji: "😐", label: "รอป้อนอยู่", color: "#cabda8", energy: 14 },
  full: { emoji: "😊", label: "อิ่มใจ", color: "#f0a05c", energy: 62 },
  slurp: { emoji: "😋", label: "ซู้ดดดเพลิน", color: "#ffb36b", energy: 70 },
  stuffed: { emoji: "😳", label: "คำโตจุกนิด ๆ", color: "#e8894e", energy: 78 },
  sweet: { emoji: "🥰", label: "หวานใจ", color: "#ff8fb1", energy: 74 },
  fresh: { emoji: "😌", label: "สดชื่น", color: "#5fbf8f", energy: 46 },
  spicy: { emoji: "🥵", label: "เผ็ดจี๊ด", color: "#ef3961", energy: 86 },
  burning: { emoji: "🔥", label: "เผ็ดจัด ขอน้ำ!", color: "#e5352c", energy: 100 },
  cool: { emoji: "😇", label: "ชื่นใจ", color: "#57b5ec", energy: 32 },
  buzzed: { emoji: "🍻", label: "ครึ้มใจ", color: "#eeb02a", energy: 72 },
  tipsy: { emoji: "🥴", label: "ครึ้มจัด ขอน้ำ!", color: "#d9962b", energy: 96 }
};

const FOOD_ITEMS = [
  {
    id: "rice",
    emoji: "🍚",
    label: "ข้าว",
    response: "อร่อยแบบบ้าน ๆ เติมได้อีกนะ",
    narration: "ข้าวร้อน ๆ อร่อยแบบบ้าน ๆ",
    mood: "full"
  },
  {
    id: "noodle",
    emoji: "🍜",
    label: "เส้น",
    response: "ซู้ดดด! เส้นกำลังพอดีเลย",
    narration: "ก๋วยเตี๋ยวเส้นนุ่ม ซู้ดดด",
    mood: "slurp"
  },
  {
    id: "burger",
    emoji: "🍔",
    label: "เบอร์เกอร์",
    response: "คำโตมาก! เคี้ยวเพลินเลย",
    narration: "เบอร์เกอร์คำโต เคี้ยวเพลินมาก",
    mood: "stuffed"
  },
  {
    id: "cake",
    emoji: "🍰",
    label: "เค้ก",
    response: "หวานพอดีเลย ขอบคุณงับ",
    narration: "เค้กหวานพอดี ขอบคุณงับ",
    mood: "sweet"
  },
  {
    id: "broccoli",
    emoji: "🥦",
    label: "ผัก",
    response: "สดชื่นขึ้นแล้ววว",
    narration: "บรอกโคลีกรุบกรอบ สดชื่นขึ้นแล้ว",
    mood: "fresh"
  },
  {
    id: "chili",
    emoji: "🌶️",
    label: "พริก",
    response: "เผ็ดนิด ๆ แต่ไหวอยู่!",
    narration: "พริกเผ็ดนิด ๆ แต่ยังไหวอยู่",
    mood: "spicy"
  },
  {
    id: "beer",
    emoji: "🍺",
    label: "เบียร์",
    response: "ซ่าาา! ครึ้มใจขึ้นมาเลย",
    narration: "เบียร์เย็นซ่า ครึ้มใจขึ้นมาเลย",
    mood: "buzzed"
  },
  {
    id: "water",
    emoji: "💧",
    label: "น้ำ",
    response: "ชื่นใจขึ้นเยอะเลย ขอบคุณน้ำมาก!",
    narration: "น้ำเย็นชื่นใจขึ้นเยอะเลย",
    mood: "cool"
  }
];

const FOOD_IDS = new Set(FOOD_ITEMS.map((food) => food.id));
const foodById = new Map(FOOD_ITEMS.map((food) => [food.id, food]));
const numberFormat = new Intl.NumberFormat("en-US");
const offlineDemo = new URLSearchParams(window.location.search).has("offline");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const departmentData = [
  { id: "engineering", icon: "⚙", color: "#4c5963", thai: "ภาควิชาครุศาสตร์วิศวกรรม", english: "Engineering Education", score: 1862902, pps: 126, min: 112, max: 156 },
  { id: "architecture", icon: "✎", color: "#977a68", thai: "ภาควิชาสถาปัตย์และการออกแบบ", english: "Architecture & Design Education", score: 1104470, pps: 54, min: 42, max: 70 },
  { id: "agriculture", icon: "♣", color: "#6f8877", thai: "ภาควิชาครุศาสตร์เกษตร", english: "Agricultural Education", score: 1104280, pps: 57, min: 43, max: 72 },
  { id: "international", icon: "◎", color: "#667e8b", thai: "หลักสูตรนานาชาติ", english: "International Programs", score: 1104215, pps: 52, min: 39, max: 68 },
  { id: "industrial", icon: "▤", color: "#866871", thai: "ภาควิชาครุศาสตร์อุตสาหกรรม", english: "Industrial Education", score: 384702, pps: 13, min: 7, max: 20 }
];

const elements = {
  foodTray: document.querySelector("#food-tray"),
  feedStage: document.querySelector("#feed-stage"),
  spoonFood: document.querySelector("#spoon-food"),
  foodParticle: document.querySelector("#food-particle"),
  reactionBubble: document.querySelector("#reaction-bubble"),
  personalScore: document.querySelector("#personal-score"),
  feedCopy: document.querySelector("#feed-copy"),
  lastFood: document.querySelector("#last-food"),
  waterAction: document.querySelector("#water-action"),
  waterCopy: document.querySelector("#water-copy"),
  waterButton: document.querySelector("#water-button"),
  moodFace: document.querySelector("#mood-face"),
  moodChip: document.querySelector("#mood-chip"),
  moodChipEmoji: document.querySelector("#mood-chip-emoji"),
  moodChipLabel: document.querySelector("#mood-chip-label"),
  moodMeter: document.querySelector("#mood-meter"),
  viewerCount: document.querySelector("#viewer-count"),
  viewerStatus: document.querySelector("#viewer-status"),
  viewerChip: document.querySelector("#viewer-chip"),
  soundToggle: document.querySelector("#sound-toggle"),
  soundLabel: document.querySelector("#sound-label"),
  readerToggle: document.querySelector("#reader-toggle"),
  readerLabel: document.querySelector("#reader-label"),
  departmentList: document.querySelector("#department-list")
};

let state = loadLocalState();
let liveClient = { syncPlayerState() {} };
let soundEnabled = true;
let readerEnabled = false;
let feedingUntil = 0;
let hitTimer;
let eatTimer;
let audioContext;
let simulationRound = 0;
const previousRanks = new Map();

function safeFoodId(foodId, fallback = "rice") {
  return FOOD_IDS.has(foodId) ? foodId : fallback;
}

function loadLocalState() {
  try {
    const saved = JSON.parse(localStorage.getItem("jarjord-pop-ngab-state") || "{}");
    return {
      clickCount: Math.max(0, Number(saved.clickCount) || 0),
      selectedFoodId: safeFoodId(saved.selectedFoodId),
      lastFoodId: FOOD_IDS.has(saved.lastFoodId) ? saved.lastFoodId : "none",
      chiliStreak: Math.max(0, Number(saved.chiliStreak) || 0),
      beerStreak: Math.max(0, Number(saved.beerStreak) || 0)
    };
  } catch {
    return { clickCount: 0, selectedFoodId: "rice", lastFoodId: "none", chiliStreak: 0, beerStreak: 0 };
  }
}

function persistLocalState() {
  try {
    localStorage.setItem("jarjord-pop-ngab-state", JSON.stringify(state));
  } catch {
    // Local persistence is optional.
  }
}

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function totalSimulationScore() {
  return departmentData.reduce((total, department) => total + department.score, 0) + state.clickCount;
}

function totalPps() {
  return departmentData.reduce((total, department) => total + department.pps, 0);
}

function rankIcon(rank) {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return String(rank);
}

function movementMarkup(department) {
  if (!department.movement || Date.now() > department.movementUntil) return "";
  const count = Math.abs(department.movement);
  if (department.movement > 0) return '<span class="rank-movement is-up">▲ ' + count + " อันดับ</span>";
  return '<span class="rank-movement is-down">▼ ' + count + " อันดับ</span>";
}

function renderLeaderboard() {
  const ordered = [...departmentData].sort((a, b) => b.score - a.score);
  const summary =
    '<li class="board-row summary-row">' +
      '<span class="row-rank" aria-hidden="true">🌏</span>' +
      '<span class="department-icon" style="--icon-color:#171717" aria-hidden="true">+</span>' +
      '<span class="department-name"><strong>ยอดกดรวมจำลอง</strong><small>Jarjord community</small></span>' +
      '<span class="row-score"><span class="row-meta"><span class="pps-up">▲ +' +
      numberFormat.format(totalPps()) +
      ' PPS</span></span><strong>' +
      numberFormat.format(totalSimulationScore()) +
      "</strong></span>" +
    "</li>";

  const rows = ordered
    .map((department, index) => {
      const rank = index + 1;
      const oldRank = previousRanks.get(department.id);
      if (oldRank && oldRank !== rank) {
        department.movement = oldRank - rank;
        department.movementUntil = Date.now() + 6800;
      }
      previousRanks.set(department.id, rank);

      return (
        '<li class="board-row department-row ' +
        (department.id === "engineering" ? "featured-row" : "") +
        '" data-department="' +
        department.id +
        '">' +
          '<span class="row-rank" aria-label="อันดับ ' +
          rank +
          '">' +
          rankIcon(rank) +
          "</span>" +
          '<span class="department-icon" style="--icon-color:' +
          department.color +
          '" aria-hidden="true">' +
          department.icon +
          "</span>" +
          '<span class="department-name"><strong>' +
          department.thai +
          "</strong><small>" +
          department.english +
          "</small></span>" +
          '<span class="row-score"><span class="row-meta"><span class="pps-up">▲ +' +
          numberFormat.format(department.pps) +
          " PPS</span>" +
          movementMarkup(department) +
          "</span><strong>" +
          numberFormat.format(department.score) +
          "</strong></span>" +
        "</li>"
      );
    })
    .join("");

  elements.departmentList.innerHTML = summary + rows;
}

// The mood follows the food that was actually eaten, not the one on the spoon.
function currentMood() {
  if (state.chiliStreak >= 3) return MOODS.burning;
  if (state.beerStreak >= 3) return MOODS.tipsy;
  const lastFood = state.lastFoodId === "none" ? null : foodById.get(state.lastFoodId);
  return MOODS[lastFood?.mood] || MOODS.idle;
}

function applyMood() {
  const mood = currentMood();
  const stage = elements.feedStage;
  stage.style.setProperty("--mood-color", mood.color);
  stage.style.setProperty("--mood-energy", mood.energy + "%");
  stage.style.setProperty("--mood-strength", (0.24 + (mood.energy / 100) * 0.56).toFixed(3));
  elements.moodFace.textContent = mood.emoji;
  elements.moodChipEmoji.textContent = mood.emoji;
  elements.moodChipLabel.textContent = mood.label;
  elements.moodMeter.style.width = mood.energy + "%";
  elements.moodChip.setAttribute("aria-label", "อารมณ์จารจอร์ดตอนนี้: " + mood.label);
}

function renderGame() {
  const food = foodById.get(state.selectedFoodId);
  elements.personalScore.textContent = numberFormat.format(state.clickCount);
  elements.spoonFood.textContent = food.emoji;
  elements.feedCopy.textContent = "ป้อน " + food.emoji + " " + food.label + " ให้จารจอร์ด";
  elements.feedStage.setAttribute("aria-label", "ป้อน " + food.label + " ให้จารจอร์ด เพิ่มยอดป้อน 1 ครั้ง");

  const lastFood = state.lastFoodId === "none" ? null : foodById.get(state.lastFoodId);
  elements.lastFood.textContent = lastFood ? "ล่าสุด " + lastFood.emoji + " " + lastFood.label : "เลือกเมนูแล้วป้อนจารจอร์ด";
  const spicyEgg = state.chiliStreak >= 3;
  const tipsyEgg = state.beerStreak >= 3;
  elements.waterAction.hidden = !spicyEgg && !tipsyEgg;
  elements.waterCopy.textContent = spicyEgg
    ? "🌶️ จารจอร์ดเผ็ดแล้ว… ส่งน้ำให้หน่อย!"
    : "🍺 จารจอร์ดครึ้มแล้ว… ส่งน้ำให้หน่อย!";
  elements.feedStage.classList.toggle("is-spicy", spicyEgg);
  elements.feedStage.classList.toggle("is-tipsy", !spicyEgg && tipsyEgg);
  applyMood();

  elements.foodTray.querySelectorAll("[data-food]").forEach((button) => {
    const selected = button.dataset.food === state.selectedFoodId;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("is-selected", selected);
  });
  renderLeaderboard();
}

function moodVariant(food) {
  if (food.id === "chili") return "spicy";
  if (food.id === "beer") return "buzzed";
  return "normal";
}

function showReaction(text, variant = "normal") {
  elements.reactionBubble.textContent = text;
  elements.reactionBubble.dataset.variant = variant;
  elements.reactionBubble.classList.add("is-visible");
  window.clearTimeout(showReaction.timer);
  showReaction.timer = window.setTimeout(() => elements.reactionBubble.classList.remove("is-visible"), 3000);
}

function speak(text) {
  if (!readerEnabled || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "th-TH";
  utterance.rate = 1.05;
  window.speechSynthesis.speak(utterance);
}

function initializeAudio() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioContext = new AudioContextClass();
  }
  if (audioContext && audioContext.state === "suspended") audioContext.resume();
}

function playFeedSound(isSpicy) {
  if (!soundEnabled) return;
  initializeAudio();
  if (!audioContext) return;

  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = isSpicy ? "sawtooth" : "triangle";
  oscillator.frequency.setValueAtTime(isSpicy ? 300 : 220, now);
  oscillator.frequency.exponentialRampToValueAtTime(isSpicy ? 160 : 135, now + 0.12);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.16);
}

function animateFeed(food) {
  elements.foodParticle.textContent = food.emoji;
  elements.feedStage.classList.remove("is-feeding", "is-eating");
  requestAnimationFrame(() => elements.feedStage.classList.add("is-feeding"));
  window.clearTimeout(eatTimer);
  eatTimer = window.setTimeout(() => elements.feedStage.classList.add("is-eating"), 250);
  window.clearTimeout(hitTimer);
  hitTimer = window.setTimeout(() => elements.feedStage.classList.remove("is-feeding", "is-eating"), 790);
}

function syncState() {
  persistLocalState();
  liveClient.syncPlayerState(state);
}

function feedSelectedFood() {
  if (Date.now() < feedingUntil) return;
  feedingUntil = Date.now() + 280;

  const food = foodById.get(state.selectedFoodId);
  state.clickCount += 1;
  state.lastFoodId = food.id;
  state.chiliStreak = food.id === "chili" ? state.chiliStreak + 1 : 0;
  state.beerStreak = food.id === "beer" ? state.beerStreak + 1 : 0;

  const triggerSpicyEgg = food.id === "chili" && state.chiliStreak >= 3;
  const triggerTipsyEgg = food.id === "beer" && state.beerStreak >= 3;
  if (food.id === "water") {
    state.chiliStreak = 0;
    state.beerStreak = 0;
  }

  animateFeed(food);
  playFeedSound(food.id === "chili");

  if (triggerSpicyEgg) {
    showReaction("เผ็ดแล้ววว… ขอน้ำหน่อย! 💦", "spicy");
    speak("เผ็ดแล้ววว ขอน้ำหน่อย");
  } else if (triggerTipsyEgg) {
    showReaction("ครึ้มแล้ววว… ขอน้ำเย็น ๆ หน่อย! 🥴", "buzzed");
    speak("ครึ้มแล้ววว ขอน้ำเย็น ๆ หน่อย");
  } else {
    showReaction(food.emoji + " " + food.response, moodVariant(food));
    speak(food.narration);
  }

  if (navigator.vibrate && !reducedMotion.matches) {
    navigator.vibrate(food.id === "chili" ? [20, 25, 40] : food.id === "beer" ? [18, 30, 18] : 15);
  }
  window.gtag?.("event", "feed_food", {
    food_id: food.id,
    spicy_streak: state.chiliStreak,
    beer_streak: state.beerStreak
  });
  syncState();
  renderGame();
}

function selectFood(foodId) {
  state.selectedFoodId = safeFoodId(foodId);
  syncState();
  renderGame();
}

function handleFirebasePlayer(data) {
  if (!data) return;
  const savedClicks = Math.max(0, Number(data.clickCount) || 0);
  state.clickCount = Math.max(state.clickCount, savedClicks);
  if (state.clickCount === savedClicks) {
    state.selectedFoodId = safeFoodId(data.selectedFoodId);
    state.lastFoodId = FOOD_IDS.has(data.lastFoodId) ? data.lastFoodId : state.lastFoodId;
    state.chiliStreak = Math.max(0, Number(data.chiliStreak) || 0);
    state.beerStreak = Math.max(0, Number(data.beerStreak) || 0);
  }
  persistLocalState();
  renderGame();
}

function setViewerCount(count) {
  const viewers = Math.max(1, count);
  elements.viewerCount.textContent = numberFormat.format(viewers);
  elements.viewerChip.setAttribute("aria-label", viewers + " คนกำลังดู");
}

function setConnectionMode(mode) {
  if (mode === "live") {
    elements.viewerStatus.textContent = "LIVE";
    elements.viewerChip.dataset.mode = "live";
  } else if (mode === "demo") {
    elements.viewerStatus.textContent = "DEMO";
    elements.viewerChip.dataset.mode = "demo";
    setViewerCount(1);
  } else {
    elements.viewerStatus.textContent = "OFFLINE";
    elements.viewerChip.dataset.mode = "offline";
    setViewerCount(1);
  }
}

function simulateLeaderboard() {
  simulationRound += 1;
  departmentData.forEach((department) => {
    department.pps = randomBetween(department.min, department.max);
    department.score += randomBetween(department.pps * 2, department.pps * 5);
  });

  const architecture = departmentData.find((department) => department.id === "architecture");
  const agriculture = departmentData.find((department) => department.id === "agriculture");
  if (simulationRound % 6 === 1) {
    agriculture.score = Math.max(agriculture.score, architecture.score + randomBetween(36, 120));
  }
  if (simulationRound % 6 === 4) {
    architecture.score = Math.max(architecture.score, agriculture.score + randomBetween(36, 120));
  }
  renderLeaderboard();
}

function buildFoodTray() {
  elements.foodTray.innerHTML = FOOD_ITEMS.map((food) => (
    '<button class="food-choice" type="button" data-food="' + food.id + '" aria-pressed="false">' +
      '<span aria-hidden="true">' + food.emoji + "</span>" +
      "<strong>" + food.label + "</strong>" +
    "</button>"
  )).join("");

  elements.foodTray.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-food]");
    if (choice) selectFood(choice.dataset.food);
  });
}

elements.feedStage.addEventListener("click", feedSelectedFood);
elements.waterButton.addEventListener("click", () => {
  selectFood("water");
  feedSelectedFood();
});
elements.soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  elements.soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  elements.soundLabel.textContent = soundEnabled ? "เสียง" : "ปิดเสียง";
  elements.soundToggle.firstElementChild.textContent = soundEnabled ? "🔊" : "🔇";
  if (soundEnabled) playFeedSound(false);
});
elements.readerToggle.addEventListener("click", () => {
  readerEnabled = !readerEnabled;
  elements.readerToggle.setAttribute("aria-pressed", String(readerEnabled));
  elements.readerLabel.textContent = readerEnabled ? "อ่านเมนู: เปิด" : "อ่านเมนู: ปิด";
  elements.readerToggle.firstElementChild.textContent = readerEnabled ? "🗣️" : "🔈";
});
window.addEventListener("keydown", (event) => {
  const isFeedKey = event.key === " " || event.key === "Enter";
  const isControl = event.target.closest?.("button, a, input, textarea, select, [contenteditable='true']");
  if (isFeedKey && !isControl && !event.repeat) {
    event.preventDefault();
    feedSelectedFood();
  }
});

buildFoodTray();
renderGame();
startLiveGame({
  onPlayerState: handleFirebasePlayer,
  onViewerCount: setViewerCount,
  onConnectionChange: setConnectionMode,
  offline: offlineDemo
}).then((client) => {
  liveClient = client;
  liveClient.syncPlayerState(state);
});
window.setInterval(simulateLeaderboard, 2600);
