/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Authentication & Role Session Manager (auth.js)
 *
 * Supports Dual-Mode Authentication:
 * - Mode A: Instant Local Sandbox Demo (works before Firebase setup, switches all 5 roles live)
 * - Mode B: Live Firebase Authentication (Email/Password, Student Self-Signup, Password Reset,
 *   and Secondary Auth instance provisioning so ADMIN can create users without signing out).
 */

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

import { auth, db, isFirebaseConfigured, getSecondaryAuth } from '../firebase/firebase-config.js';
import { DEMO_ROLE_PROFILES, DEMO_PASSWORD } from './demo-data.js';

let currentMode = isFirebaseConfigured() ? 'FIREBASE' : 'SANDBOX';
let currentProfile = null;
let authSessionCallback = null;

export function getAuthMode() {
  return currentMode;
}

export function isSandboxMode() {
  return currentMode === 'SANDBOX';
}

export function getCurrentUserProfile() {
  return currentProfile;
}

/**
 * Mode A: Enter or switch to any of the 5 RBAC roles in local Sandbox Memory.
 */
export function enterSandboxRole(role = 'ADMIN') {
  const key = DEMO_ROLE_PROFILES[role] ? role : 'ADMIN';
  currentMode = 'SANDBOX';
  currentProfile = {
    ...DEMO_ROLE_PROFILES[key],
    lastLoginAt: new Date().toISOString()
  };
  if (authSessionCallback) {
    authSessionCallback(currentProfile, 'SANDBOX');
  }
  return currentProfile;
}

function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your details and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Please choose a password with at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed attempts. Please wait a minute before trying again.';
  }
  return err?.message || 'Unable to complete authentication.';
}

/**
 * Live Firebase Email/Password Sign-In.
 */
export async function signInWithEmail(email, password) {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not connected yet. Use the local demo buttons below or add your config in firebase/firebase-config.js.');
  }
  currentMode = 'FIREBASE';
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  } catch (err) {
    throw new Error(friendlyAuthError(err));
  }
}

/**
 * Student Self-Registration.
 * Educational Note: `firestore.rules` strictly enforces that self-registered `users/{uid}` docs
 * MUST set `role == 'STUDENT'`, `status == 'PENDING_LINK'`, and `linkedStudentId == ''`.
 * Any attempt to set `role: 'ADMIN'` from browser DevTools is rejected by Firestore Security Rules.
 */
export async function registerStudentAccount({ fullName, email, password }) {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not connected yet. Try the Student local demo button instead.');
  }
  currentMode = 'FIREBASE';
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  } catch (err) {
    throw new Error(friendlyAuthError(err));
  }
  const uid = cred.user.uid;
  const userProfile = {
    uid,
    email: email.trim().toLowerCase(),
    fullName: fullName.trim(),
    role: 'STUDENT',
    departmentId: 'DEPT-CSE',
    linkedStudentId: '',
    designation: 'New Student (Pending Link)',
    maxWeeklyCredits: 0,
    phone: '',
    notificationPrefs: { enabled: false, quizzes: true, notices: true, attendance: true, approvals: false },
    status: 'PENDING_LINK',
    isDemo: false,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp()
  };
  await setDoc(doc(db, 'users', uid), userProfile);
  return userProfile;
}

export async function sendPasswordReset(email) {
  if (!isFirebaseConfigured()) {
    throw new Error('Password reset requires live Firebase Auth.');
  }
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser() {
  if (currentMode === 'FIREBASE' && auth && auth.currentUser) {
    await signOut(auth);
  }
  currentProfile = null;
  if (authSessionCallback) {
    authSessionCallback(null, currentMode);
  }
}

/**
 * Bootstraps Firebase Auth state listener (`onAuthStateChanged`) and loads `users/{uid}`.
 */
export function initAuthListener(onSessionChange) {
  authSessionCallback = onSessionChange;

  if (!isFirebaseConfigured() || !auth) {
    onSessionChange(null, 'SANDBOX');
    return () => {};
  }

  return onAuthStateChanged(auth, async (fbUser) => {
    if (currentMode === 'SANDBOX' && currentProfile) {
      return; // User explicitly chose Sandbox Demo mode even with Firebase configured
    }
    if (!fbUser) {
      currentProfile = null;
      onSessionChange(null, 'FIREBASE');
      return;
    }

    try {
      const userRef = doc(db, 'users', fbUser.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        currentProfile = { uid: fbUser.uid, ...snap.data() };
        // Safe self-update strictly limited to `lastLoginAt` (permitted by firestore.rules)
        updateDoc(userRef, { lastLoginAt: serverTimestamp() }).catch(() => {});
      } else {
        // Fallback if Auth account was created directly in Console without a Firestore doc
        currentProfile = {
          uid: fbUser.uid,
          email: fbUser.email || '',
          fullName: fbUser.displayName || fbUser.email?.split('@')[0] || 'UniPulse User',
          role: 'STUDENT',
          departmentId: 'DEPT-CSE',
          linkedStudentId: '',
          status: 'PENDING_LINK',
          notificationPrefs: { enabled: false, quizzes: true, notices: true, attendance: true, approvals: false }
        };
      }
      currentMode = 'FIREBASE';
      onSessionChange(currentProfile, 'FIREBASE');
    } catch (err) {
      console.error('Failed to fetch user profile:', err);
      currentProfile = null;
      onSessionChange(null, 'FIREBASE', err.message);
    }
  });
}

/**
 * ADMIN-only: Creates a new user account via Secondary Auth instance without signing Admin out!
 */
export async function createManagedUser({
  email,
  password,
  fullName,
  role,
  departmentId = 'DEPT-CSE',
  linkedStudentId = '',
  designation = '',
  phone = '',
  isDemo = false
}) {
  if (!isFirebaseConfigured() || currentMode === 'SANDBOX') {
    throw new Error('Live user provisioning requires connected Firebase Auth.');
  }

  const secAuth = getSecondaryAuth();
  let uid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secAuth, email.trim(), password);
    uid = cred.user.uid;
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      // Sign into secondary auth briefly to retrieve existing UID and sync profile
      const cred = await signInWithEmailAndPassword(secAuth, email.trim(), password);
      uid = cred.user.uid;
    } else {
      throw err;
    }
  } finally {
    await signOut(secAuth).catch(() => {});
  }

  const profileDoc = {
    uid,
    email: email.trim().toLowerCase(),
    fullName: fullName.trim(),
    role,
    departmentId,
    linkedStudentId,
    designation: designation || role,
    maxWeeklyCredits: role === 'FACULTY' ? 16 : role === 'HOD' ? 12 : 0,
    phone,
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: true },
    status: 'ACTIVE',
    isDemo,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp()
  };

  await setDoc(doc(db, 'users', uid), profileDoc, { merge: true });
  return profileDoc;
}

/**
 * ADMIN-only 1-Click Demo Provisioner:
 * Uses `getSecondaryAuth()` to create/sync HOD, Faculty, Accounts, and Student demo accounts
 * in Firebase Auth + Firestore `users/{uid}` without signing the Admin out.
 */
export async function provisionDemoRoleAccounts() {
  const results = [];
  const rolesToProvision = ['HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'];

  for (const roleKey of rolesToProvision) {
    const template = DEMO_ROLE_PROFILES[roleKey];
    try {
      const created = await createManagedUser({
        email: template.email,
        password: DEMO_PASSWORD,
        fullName: template.fullName,
        role: template.role,
        departmentId: template.departmentId,
        linkedStudentId: template.linkedStudentId,
        designation: template.designation,
        phone: template.phone,
        isDemo: true
      });
      results.push({ role: roleKey, email: template.email, uid: created.uid, ok: true });
    } catch (err) {
      results.push({ role: roleKey, email: template.email, ok: false, error: err.message });
    }
  }
  return results;
}
