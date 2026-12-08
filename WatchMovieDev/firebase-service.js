/**
 * WatchMovie — Firebase Authentication & Firestore Cloud Sync Service
 * Supports Google Sign-In, User Activity Logging, and Watch Data Sync
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import {
    getAuth,
    signInWithPopup,
    signInWithEmailAndPassword,
    setPersistence,
    browserLocalPersistence,
    GoogleAuthProvider,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js";
import {
    getFirestore,
    doc,
    setDoc,
    getDoc,
    runTransaction,
    collection,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js";

// Web app's Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyA8ugPKmfgmSqPbs5xHVfki53cJuKJ6DaY",
    authDomain: "watchmoive-41394.firebaseapp.com",
    projectId: "watchmoive-41394",
    storageBucket: "watchmoive-41394.firebasestorage.app",
    messagingSenderId: "1094795601577",
    appId: "1:1094795601577:web:d87102ac03892b6878abb8"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
// Firebase owns session storage; passwords are never persisted by the application.
setPersistence(auth, browserLocalPersistence).catch(() => {});

// Google Auth Provider setup
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
    prompt: 'select_account'
});

// Current User Cache
let currentUser = null;
const syncingUsers = new Set();

/**
 * Record user profile and login history in Cloud Firestore
 * @param {Object} user Firebase User object
 */
async function recordUserLogin(user) {
    if (!user || !user.uid) return null;

    const userRef = doc(db, "users", user.uid);
    const nowIso = new Date().toISOString();
    const isMobile = /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent || '');

    const userProfileData = {
        uid: user.uid,
        displayName: user.displayName || 'Google User',
        email: user.email || '',
        photoURL: user.photoURL || '',
        phoneNumber: user.phoneNumber || null,
        providerId: 'google.com',
        lastLoginAt: serverTimestamp(),
        lastLoginLocal: nowIso,
        userAgent: navigator.userAgent || '',
        platform: navigator.platform || '',
        language: navigator.language || '',
        screenResolution: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
        updatedAt: serverTimestamp()
    };

    try {
        // 1. Record / update main user document
        await setDoc(userRef, userProfileData, { merge: true });
        console.log("[Firebase] User profile saved to users/" + user.uid);

        // 2. Add an audit entry into users/{uid}/login_history
        try {
            await addDoc(collection(db, "users", user.uid, "login_history"), {
                timestamp: serverTimestamp(),
                loginLocal: nowIso,
                email: user.email || '',
                displayName: user.displayName || '',
                deviceType: isMobile ? 'mobile' : 'desktop',
                userAgent: navigator.userAgent || ''
            });
        } catch (subErr) {
            console.warn("[Firebase] Subcollection login_history notice:", subErr.message);
        }

        // 3. Try recording to global login_sessions collection (if permitted by rules)
        try {
            await addDoc(collection(db, "login_sessions"), {
                uid: user.uid,
                displayName: user.displayName || '',
                email: user.email || '',
                timestamp: serverTimestamp(),
                loginLocal: nowIso,
                userAgent: navigator.userAgent || ''
            });
        } catch (auditErr) {
            // Silently ignore if rules forbid top-level write
        }

        return userProfileData;
    } catch (err) {
        console.error("[Firebase] Error recording user login:", err);
        return null;
    }
}

/**
 * Two-way sync user watch data (myList, history, watched episodes) with Firestore
 * @param {Object} user 
 * @param {Object} localData { myList, watchHistory, watchedEpisodes, watchProgress }
 * @returns {Promise<Object>} mergedData
 */
async function syncUserDataWithCloud(user, localData = {}) {
    if (!user || !user.uid) return null;
    if (syncingUsers.has(user.uid)) return null;

    syncingUsers.add(user.uid);
    window.dispatchEvent(new CustomEvent('wm:sync-status', { detail: { uid: user.uid, syncing: true } }));

    try {
        const userRef = doc(db, "users", user.uid);
        const docSnap = await getDoc(userRef);
        let cloudWatchData = null;

        if (docSnap.exists() && docSnap.data().watchData) {
            cloudWatchData = docSnap.data().watchData;
        }

        const localMyList = Array.isArray(localData.myList) ? localData.myList : [];
        const localHistory = Array.isArray(localData.watchHistory) ? localData.watchHistory : [];
        const localWatched = (typeof localData.watchedEpisodes === 'object' && localData.watchedEpisodes) ? localData.watchedEpisodes : {};
        const localProgress = (typeof localData.watchProgress === 'object' && localData.watchProgress) ? localData.watchProgress : {};

        // Merge My List (Set union)
        const cloudMyList = (cloudWatchData && Array.isArray(cloudWatchData.myList)) ? cloudWatchData.myList : [];
        const mergedMyList = Array.from(new Set([...cloudMyList, ...localMyList]));

        // Merge Watched Episodes (Object union with latest timestamp)
        const cloudWatched = (cloudWatchData && typeof cloudWatchData.watchedEpisodes === 'object') ? cloudWatchData.watchedEpisodes : {};
        const mergedWatched = { ...cloudWatched, ...localWatched };

        // Merge Progress
        const cloudProgress = (cloudWatchData && typeof cloudWatchData.watchProgress === 'object') ? cloudWatchData.watchProgress : {};
        const mergedProgress = window.WatchState.merge(cloudProgress, localProgress);

        // Merge Watch History (Unique by item ID, preserving latest timestamp)
        const cloudHistory = (cloudWatchData && Array.isArray(cloudWatchData.watchHistory)) ? cloudWatchData.watchHistory : [];
        const historyMap = new Map();
        [...cloudHistory, ...localHistory].forEach(entry => {
            if (!entry || !entry.id) return;
            const existing = historyMap.get(entry.id);
            if (!existing || (entry.timestamp && entry.timestamp > (existing.timestamp || 0))) {
                historyMap.set(entry.id, entry);
            }
        });
        const mergedHistory = Array.from(historyMap.values())
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
            .slice(0, 25);

        const mergedResult = {
            myList: mergedMyList,
            watchHistory: mergedHistory,
            watchedEpisodes: mergedWatched,
            watchProgress: mergedProgress,
            lastSyncedAt: serverTimestamp(),
            lastSyncedLocal: new Date().toISOString()
        };

        if (currentUser?.uid !== user.uid) return null;
        // Read/merge/write atomically so another device's newer bookmark survives.
        const committedResult = await runTransaction(db, async transaction => {
            const fresh = await transaction.get(userRef);
            const freshProgress = fresh.exists() ? fresh.data().watchData?.watchProgress || {} : {};
            const result = { ...mergedResult, watchProgress: window.WatchState.merge(freshProgress, mergedResult.watchProgress) };
            transaction.set(userRef, { uid: user.uid, watchData: result, updatedAt: serverTimestamp() }, { merge: true });
            return result;
        });

        if (currentUser?.uid !== user.uid) return null;
        console.log("[Firebase] Cloud sync completed successfully.");
        window.dispatchEvent(new CustomEvent('wm:cloud-sync-complete', {
            detail: {
                uid: user.uid,
                mergedResult: committedResult,
                timestamp: new Date().toLocaleTimeString('th-TH')
            }
        }));

        return committedResult;
    } catch (err) {
        console.error("[Firebase] Cloud sync failed:", err);
        return null;
    } finally {
        syncingUsers.delete(user.uid);
        window.dispatchEvent(new CustomEvent('wm:sync-status', { detail: { uid: user.uid, syncing: false } }));
    }
}

/**
 * Save single watch action in real-time to Firestore
 * @param {string} actionType 'watchHistory' | 'myList' | 'watchedEpisodes' | 'watchProgress'
 * @param {*} data 
 */
let progressWriteQueue = Promise.resolve();
async function saveWatchActionToCloud(actionType, data) {
    if (!currentUser || !currentUser.uid) return;

    const uid = currentUser.uid;
    const payload = JSON.parse(JSON.stringify(data));
    const write = async () => {
        try {
            if (currentUser?.uid !== uid) return;
            const userRef = doc(db, "users", uid);
            if (!['watchHistory', 'myList', 'watchedEpisodes', 'watchProgress'].includes(actionType)) return;
            const patch = value => ({ uid, watchData: { [actionType]: value, lastSyncedAt: serverTimestamp(), lastSyncedLocal: new Date().toISOString() }, updatedAt: serverTimestamp() });
            if (actionType === 'watchProgress') {
                await runTransaction(db, async transaction => {
                    const fresh = await transaction.get(userRef);
                    const remote = fresh.exists() ? fresh.data().watchData?.watchProgress || {} : {};
                    transaction.set(userRef, patch(window.WatchState.merge(remote, payload)), { merge: true });
                });
                window.dispatchEvent(new CustomEvent('wm:progress-sync-status', { detail: { uid, saved: true } }));
            } else await setDoc(userRef, patch(payload), { merge: true });
        } catch (e) {
            if (actionType === 'watchProgress') window.dispatchEvent(new CustomEvent('wm:progress-sync-status', { detail: { uid, saved: false } }));
        }
    };
    if (actionType === 'watchProgress') {
        progressWriteQueue = progressWriteQueue.then(write, write);
        return progressWriteQueue;
    }
    return write();
}

/**
 * Perform Google Sign-In with popup
 * @returns {Promise<{success: boolean, user?: Object, message?: string}>}
 */
async function signInWithGoogle() {
    try {
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;
        currentUser = user;

        return {
            success: true,
            user: {
                uid: user.uid,
                displayName: user.displayName || 'Google User',
                email: user.email || '',
                photoURL: user.photoURL || '',
                emailVerified: user.emailVerified
            }
        };
    } catch (error) {
        console.error("[Firebase Auth Error]", error);
        let message = authErrorMessage(error.code);

        if (error.code === 'auth/popup-closed-by-user') {
            message = "ยกเลิกการเข้าสู่ระบบ (หน้าต่างเข้าสู่ระบบถูกปิด)";
        } else if (error.code === 'auth/unauthorized-domain') {
            message = "ยังไม่สามารถเข้าสู่ระบบจากเว็บไซต์นี้ได้ กรุณาติดต่อผู้ดูแล";
        } else if (error.code === 'auth/cancelled-popup-request') {
            message = "กำลังเปิดหน้าต่างเข้าสู่ระบบอยู่แล้ว กรุณาลองใหม่อีกครั้ง";
        } else if (error.code === 'auth/network-request-failed') {
            message = "ไม่สามารถเชื่อมต่อเครือข่ายได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต";
        }

        return {
            success: false,
            code: error.code,
            message: message,
            rawError: error
        };
    }
}

function authErrorMessage(code) {
    const messages = {
        'auth/configuration-not-found': 'ระบบเข้าสู่ระบบยังไม่ได้เปิดใช้งาน กรุณาติดต่อผู้ดูแล',
        'auth/operation-not-allowed': 'วิธีเข้าสู่ระบบนี้ยังไม่ได้เปิดใช้งาน กรุณาใช้ Google หรือติดต่อผู้ดูแล',
        'auth/invalid-credential': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
        'auth/wrong-password': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
        'auth/user-not-found': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
        'auth/invalid-email': 'กรุณาระบุอีเมลให้ถูกต้อง',
        'auth/user-disabled': 'บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแล',
        'auth/popup-blocked': 'เบราว์เซอร์ปิดกั้นหน้าต่างเข้าสู่ระบบ กรุณาอนุญาตป๊อปอัปแล้วลองใหม่',
        'auth/too-many-requests': 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่',
        'auth/network-request-failed': 'เชื่อมต่อไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'
    };
    return messages[code] || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่';
}

async function signInWithEmail(email, password) {
    try {
        const result = await signInWithEmailAndPassword(auth, email.trim(), password);
        currentUser = result.user;
        return { success: true, user: result.user };
    } catch (error) {
        return { success: false, code: error.code, message: authErrorMessage(error.code) };
    }
}

/**
 * Sign out current user
 */
async function signOutUser() {
    try {
        await signOut(auth);
        currentUser = null;
        return { success: true };
    } catch (error) {
        console.error("[Firebase SignOut Error]", error);
        return { success: false, message: error.message };
    }
}

// Listen to Auth State Changes
onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (user) {
        console.log("[Firebase] Session restored.");
        // Record profile updates on fresh session
        recordUserLogin(user).catch(e => console.warn(e));
    } else {
        console.log("[Firebase] User is signed out.");
    }

    // Dispatch global event for application layer
    window.dispatchEvent(new CustomEvent('wm:auth-change', {
        detail: {
            user: user ? {
                uid: user.uid,
                displayName: user.displayName || 'Google User',
                email: user.email || '',
                photoURL: user.photoURL || '',
                emailVerified: user.emailVerified
            } : null
        }
    }));
});

// Expose public API on window.WM_FIREBASE
window.WM_FIREBASE = {
    app,
    auth,
    db,
    getCurrentUser: () => currentUser || auth.currentUser,
    signInWithGoogle,
    signInWithEmail,
    authErrorMessage,
    signOutUser,
    recordUserLogin,
    syncUserDataWithCloud,
    saveWatchActionToCloud
};

// Dispatch ready event
window.dispatchEvent(new CustomEvent('wm:firebase-ready', { detail: window.WM_FIREBASE }));
