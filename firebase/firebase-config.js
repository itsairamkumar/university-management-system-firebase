/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Firebase Modular Web SDK Initialization (firebase-config.js)
 *
 * IMPORTANT SETUP NOTE:
 * Match the exact stable Firebase Web SDK version shown in your Firebase Console
 * (Project Settings -> General -> Your apps -> SDK setup and configuration -> CDN).
 * Replace the placeholder `firebaseConfig` values below with your project's config.
 * Until valid credentials are pasted here, UniPulse OS automatically runs in
 * Sandbox Demo Mode so you can explore all 5 roles with zero setup.
 *
 * Educational Patterns Demonstrated:
 * 1. Offline Persistence: `initializeFirestore` with `persistentLocalCache` +
 *    `persistentMultipleTabManager` caches Firestore reads in IndexedDB across tabs.
 * 2. Secondary Auth Instance (`getSecondaryAuth()`): In Firebase Web Auth, calling
 *    `createUserWithEmailAndPassword(auth, ...)` signs the current user OUT and signs
 *    the new user IN. Initializing a second named FirebaseApp (`"SecondaryAdminProvisioner"`)
 *    lets an ADMIN create staff/student/demo accounts without losing their own session!
 */

import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

export const FIREBASE_SDK_VERSION = '11.0.2';

export const firebaseConfig = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID'
};

/**
 * Returns true only when real Firebase credentials have been pasted above.
 */
export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.startsWith('YOUR_') &&
    !firebaseConfig.projectId.startsWith('YOUR_')
  );
}

let app = null;
let auth = null;
let db = null;
let secondaryAuthInstance = null;

if (isFirebaseConfigured()) {
  app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
  auth = getAuth(app);

  // Enable multi-tab IndexedDB offline persistence (falls back safely if browser blocks IndexedDB)
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    });
  } catch {
    db = getFirestore(app);
  }
}

/**
 * Returns a dedicated secondary Firebase Auth instance so ADMIN users can provision
 * Faculty, HOD, Accounts, Student, or Demo accounts without being signed out.
 */
export function getSecondaryAuth() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not configured yet.');
  }
  if (secondaryAuthInstance) return secondaryAuthInstance;

  const secondaryApp =
    getApps().find((a) => a.name === 'SecondaryAdminProvisioner') ||
    initializeApp(firebaseConfig, 'SecondaryAdminProvisioner');

  secondaryAuthInstance = getAuth(secondaryApp);
  return secondaryAuthInstance;
}

export { app, auth, db };
