/**
 * WatchMovie — Firebase Authentication & Firestore Cloud Sync Service
 * Supports Google Sign-In, User Activity Logging, and Watch Data Sync
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js";
import {
    getAuth,
    signInWithPopup,
    GoogleAuthProvider,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js";
import {
    getFirestore,
    doc,
    setDoc,
    getDoc,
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

// Google Auth Provider setup
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
    prompt: 'select_account'
});

// Current User Cache
let currentUser = null;
let isSyncing = false;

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
    if (isSyncing) return null;

    isSyncing = true;
    window.dispatchEvent(new CustomEvent('wm:sync-status', { detail: { syncing: true } }));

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
        const mergedProgress = { ...cloudProgress, ...localProgress };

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

        // Write back to Firestore
        await setDoc(userRef, {
            watchData: mergedResult,
            updatedAt: serverTimestamp()
        }, { merge: true });

        console.log("[Firebase] Cloud sync completed successfully.");
        window.dispatchEvent(new CustomEvent('wm:cloud-sync-complete', {
            detail: {
                mergedResult,
                timestamp: new Date().toLocaleTimeString('th-TH')
            }
        }));

        return mergedResult;
    } catch (err) {
        console.error("[Firebase] Cloud sync failed:", err);
        return null;
    } finally {
        isSyncing = false;
        window.dispatchEvent(new CustomEvent('wm:sync-status', { detail: { syncing: false } }));
    }
}

/**
 * Save single watch action in real-time to Firestore
 * @param {string} actionType 'watchHistory' | 'myList' | 'watchedEpisodes' | 'watchProgress'
 * @param {*} data 
 */
async function saveWatchActionToCloud(actionType, data) {
    if (!currentUser || !currentUser.uid) return;

    try {
        const userRef = doc(db, "users", currentUser.uid);
        const payload = {};
        payload[`watchData.${actionType}`] = data;
        payload[`watchData.lastSyncedAt`] = serverTimestamp();
        payload[`watchData.lastSyncedLocal`] = new Date().toISOString();

        await setDoc(userRef, payload, { merge: true });
    } catch (e) {
        // Non-blocking background sync
    }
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

        // Record user to Firestore
        await recordUserLogin(user);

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
        let message = "ไม่สามารถเข้าสู่ระบบด้วย Google ได้: " + (error.message || "");

        if (error.code === 'auth/popup-closed-by-user') {
            message = "ยกเลิกการเข้าสู่ระบบ (หน้าต่างเข้าสู่ระบบถูกปิด)";
        } else if (error.code === 'auth/unauthorized-domain') {
            message = "โดเมนยังไม่ได้รับอนุญาตใน Firebase Console: โปรดเพิ่ม Authorized Domain ใน Firebase Authentication > Settings > Authorized domains";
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
        console.log("[Firebase] User is signed in:", user.displayName, `(${user.email})`);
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
    signOutUser,
    recordUserLogin,
    syncUserDataWithCloud,
    saveWatchActionToCloud
};

// Dispatch ready event
window.dispatchEvent(new CustomEvent('wm:firebase-ready', { detail: window.WM_FIREBASE }));
