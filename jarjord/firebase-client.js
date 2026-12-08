import { initializeApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-analytics.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";

// Firebase web config supplied for the jooo-dcbce project.
const firebaseConfig = {
  apiKey: "AIzaSyDC19w-kYGAayrUD5MFr73_UaB4C9IuTuY",
  authDomain: "jooo-dcbce.firebaseapp.com",
  projectId: "jooo-dcbce",
  storageBucket: "jooo-dcbce.firebasestorage.app",
  messagingSenderId: "593966945081",
  appId: "1:593966945081:web:5a965659868904d5824ee8",
  measurementId: "G-7YRTF9TQLC"
};

const GAME_ID = "jarjord-pop-ngab";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let playerRef;
let playerExists = false;
let viewerUnsubscribe;
let viewerRefreshTimer;
let heartbeatTimer;
let syncTimer;
let queuedPlayerState;

function knownFood(foodId) {
  return ["none", "rice", "noodle", "burger", "cake", "broccoli", "chili", "beer", "water"].includes(foodId)
    ? foodId
    : "none";
}

// The Google tag itself lives in the <head> of index.html so crawlers and the
// "Test your website" check can see it in the served HTML. This only adds the
// Firebase Analytics property (measurementId) on top of that same gtag queue.
async function startAnalytics() {
  try {
    if (await isSupported()) getAnalytics(app);
  } catch {
    // Analytics is optional and must never block the game.
  }
}

function playerPayload(state, includeCreationFields) {
  const payload = {
    schemaVersion: 1,
    clickCount: Math.min(1000000, Math.max(0, Math.floor(state.clickCount || 0))),
    selectedFoodId: knownFood(state.selectedFoodId),
    lastFoodId: knownFood(state.lastFoodId),
    chiliStreak: Math.min(99, Math.max(0, Math.floor(state.chiliStreak || 0))),
    beerStreak: Math.min(99, Math.max(0, Math.floor(state.beerStreak || 0))),
    updatedAt: serverTimestamp(),
    lastTapAt: serverTimestamp()
  };

  if (includeCreationFields) payload.createdAt = serverTimestamp();
  return payload;
}

async function writeHeartbeat(uid) {
  const presenceRef = doc(db, "games", GAME_ID, "presence", uid);
  await setDoc(presenceRef, { lastSeen: serverTimestamp() }, { merge: true });
}

function watchActiveViewers(onViewerCount, onLiveError) {
  const presenceCollection = collection(db, "games", GAME_ID, "presence");

  const refresh = () => {
    if (viewerUnsubscribe) viewerUnsubscribe();
    const cutoff = Timestamp.fromMillis(Date.now() - 55000);
    const activePresence = query(presenceCollection, where("lastSeen", ">=", cutoff));
    viewerUnsubscribe = onSnapshot(
      activePresence,
      (snapshot) => onViewerCount(snapshot.size),
      (error) => onLiveError?.(error)
    );
  };

  refresh();
  viewerRefreshTimer = window.setInterval(refresh, 20000);
}

async function flushPlayerState(onLiveError) {
  if (!queuedPlayerState || !playerRef) return;
  const state = queuedPlayerState;
  queuedPlayerState = undefined;

  try {
    if (playerExists) {
      await updateDoc(playerRef, playerPayload(state, false));
    } else {
      await setDoc(playerRef, playerPayload(state, true));
      playerExists = true;
    }
  } catch (error) {
    onLiveError?.(error);
  }
}

export async function startLiveGame({ onPlayerState, onViewerCount, onConnectionChange, offline = false }) {
  if (offline) {
    onConnectionChange?.("demo");
    return {
      syncPlayerState() {},
      cleanup() {}
    };
  }

  try {
    await startAnalytics();
    const credential = await signInAnonymously(auth);
    const uid = credential.user.uid;
    playerRef = doc(db, "games", GAME_ID, "players", uid);
    const playerSnapshot = await getDoc(playerRef);
    playerExists = playerSnapshot.exists();

    if (playerExists) {
      onPlayerState?.(playerSnapshot.data());
    } else {
      await setDoc(
        playerRef,
        playerPayload(
          { clickCount: 0, selectedFoodId: "rice", lastFoodId: "none", chiliStreak: 0, beerStreak: 0 },
          true
        )
      );
      playerExists = true;
    }
    await writeHeartbeat(uid);
    heartbeatTimer = window.setInterval(() => writeHeartbeat(uid).catch(() => {}), 25000);
    watchActiveViewers(onViewerCount, () => onConnectionChange?.("offline"));
    onConnectionChange?.("live");

    const flushBeforeExit = () => flushPlayerState(() => {});
    window.addEventListener("pagehide", flushBeforeExit, { once: true });

    return {
      syncPlayerState(state) {
        queuedPlayerState = state;
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(() => flushPlayerState(() => onConnectionChange?.("offline")), 1200);
      },
      cleanup() {
        window.clearTimeout(syncTimer);
        window.clearInterval(heartbeatTimer);
        window.clearInterval(viewerRefreshTimer);
        viewerUnsubscribe?.();
        window.removeEventListener("pagehide", flushBeforeExit);
      }
    };
  } catch (error) {
    console.info("Firebase live data is unavailable; the game remains in local demo mode.", error.code || error);
    onConnectionChange?.("offline");
    return {
      syncPlayerState() {},
      cleanup() {}
    };
  }
}
