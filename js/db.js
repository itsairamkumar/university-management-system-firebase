/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Unified Dual-Adapter Data Layer (db.js)
 *
 * Exposes an IDENTICAL API across:
 * 1. Live Firestore Adapter (real-time feature-gated `onSnapshot`, `runTransaction`, `writeBatch`)
 * 2. In-Memory Sandbox Adapter (initialized from `demo-data.js` for zero-setup 5-role evaluation)
 *
 * Key Firebase Patterns Highlighted Inline:
 * - Listener Discipline (`listenerRegistry`): Every `onSnapshot` unsubscribe handle is tracked.
 *   Disabling a module in Feature Store immediately unsubscribes its listeners to cut Spark reads.
 * - Initial-Snapshot Gating: Tracks `initialLoaded` per listener so browser notifications fire
 *   ONLY for documents added or modified *after* the first load (preventing notification spam).
 * - Atomic `runTransaction`: Prevents race conditions on Fee Collection, Elective Seat Caps,
 *   Library Stock, and Rotating QR Attendance Check-In.
 * - Chunked `writeBatch`: Safely commits Bulk Promotion, Quiz Auto-Grading, and Demo Seeding
 *   while staying strictly under Firestore's 500-operation batch ceiling.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  limit,
  runTransaction,
  writeBatch,
  serverTimestamp,
  Timestamp,
  arrayUnion
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

import { db, isFirebaseConfigured } from '../firebase/firebase-config.js';
import { createDemoDataset } from './demo-data.js';
import {
  DEFAULT_FEATURE_STATE,
  isFeatureEnabled,
  getFeatureListenerKeys,
  FEATURE_MODULES
} from './featureFlags.js';

// ============================================================================
// Shared CBCS 10-Point Grading Engine (Customizable Cutoffs)
// ============================================================================
export const CBCS_GRADE_SCALE = [
  { min: 90, grade: 'O', point: 10, status: 'PASS' },
  { min: 80, grade: 'A+', point: 9, status: 'PASS' },
  { min: 70, grade: 'A', point: 8, status: 'PASS' },
  { min: 60, grade: 'B+', point: 7, status: 'PASS' },
  { min: 50, grade: 'B', point: 6, status: 'PASS' },
  { min: 45, grade: 'C', point: 5, status: 'PASS' },
  { min: 40, grade: 'P', point: 4, status: 'PASS' },
  { min: 0, grade: 'F', point: 0, status: 'BACKLOG' }
];

export function computeCbcsGrade(internalScore, internalMax, externalScore, externalMax) {
  const total = Number(internalScore || 0) + Number(externalScore || 0);
  const max = Math.max(1, Number(internalMax || 30) + Number(externalMax || 70));
  const totalPct = Math.round((total / max) * 100);
  const band = CBCS_GRADE_SCALE.find((b) => totalPct >= b.min) || CBCS_GRADE_SCALE[CBCS_GRADE_SCALE.length - 1];
  return {
    totalPct,
    letterGrade: band.grade,
    gradePoint: band.point,
    resultStatus: band.status
  };
}

// ============================================================================
// Reactive Store & Listener Registry
// ============================================================================
let adapterMode = 'SANDBOX';
let sandboxState = createDemoDataset();
let store = createDemoDataset();
const storeSubscribers = new Set();
let notificationCallback = null;

// Maps listenerKey -> { unsubscribe: Function, featureFlag: string|null }
const listenerRegistry = new Map();

export function setNotificationHandler(fn) {
  notificationCallback = fn;
}

export function subscribeStore(fn) {
  storeSubscribers.add(fn);
  return () => storeSubscribers.delete(fn);
}

function notifyStore(changedKey = '*') {
  storeSubscribers.forEach((fn) => {
    try {
      fn(store, changedKey);
    } catch (e) {
      console.error('Store subscriber error:', e);
    }
  });
}

export function getStore() {
  return store;
}

export function getActiveListenerCount() {
  return listenerRegistry.size;
}

export function getActiveListenerKeys() {
  return Array.from(listenerRegistry.keys());
}

export function unsubscribeAllListeners() {
  listenerRegistry.forEach((entry) => {
    try {
      entry.unsubscribe();
    } catch {
      /* noop */
    }
  });
  listenerRegistry.clear();
  notifyStore('listeners');
}

function registerListener(key, featureFlag, unsubFn) {
  if (listenerRegistry.has(key)) {
    try {
      listenerRegistry.get(key).unsubscribe();
    } catch {
      /* noop */
    }
  }
  listenerRegistry.set(key, { unsubscribe: unsubFn, featureFlag });
  notifyStore('listeners');
}

function unregisterListener(key) {
  if (listenerRegistry.has(key)) {
    try {
      listenerRegistry.get(key).unsubscribe();
    } catch {
      /* noop */
    }
    listenerRegistry.delete(key);
    notifyStore('listeners');
  }
}

/**
 * Emits a live alert event ONLY after the initial snapshot has finished loading.
 */
function emitLiveNotification(eventPayload) {
  if (notificationCallback) {
    notificationCallback(eventPayload);
  }
}

// ============================================================================
// Bootstrap Data Layer for Active User & Mode
// ============================================================================
export function initDataLayer(mode, userProfile) {
  unsubscribeAllListeners();
  adapterMode = mode === 'FIREBASE' && isFirebaseConfigured() ? 'FIREBASE' : 'SANDBOX';

  if (adapterMode === 'SANDBOX') {
    store = sandboxState;
    // Register virtual listener keys for enabled features so Admin sees realistic active counts
    syncSandboxListenerIndicators(store.settings.features, userProfile);
    notifyStore('init');
    return;
  }

  // Live Firestore Mode: initialize empty collections cleanly & attach core listeners first
  store = {
    settings: {
      university: createDemoDataset().settings.university,
      features: { ...DEFAULT_FEATURE_STATE }
    },
    users: [],
    departments: [],
    programs: [],
    courses: [],
    courseEnrollments: [],
    students: [],
    questions: [],
    questionKeys: [],
    questionPapers: [],
    quizzes: [],
    quizAttempts: [],
    promotionRules: [],
    promotionLogs: [],
    qrSessions: [],
    attendance: [],
    marks: [],
    reevalRequests: [],
    assignments: [],
    submissions: [],
    fees: [],
    libraryBooks: [],
    bookLoans: [],
    hostelRooms: [],
    gatepasses: [],
    placementDrives: [],
    helpdeskTickets: [],
    notices: [],
    mentorNotes: [],
    auditLogs: [],
    classPolls: [],
    classDoubts: [],
    roomBookings: [],
    studyResources: [],
    substitutions: [],
    approvalChains: [],
    campusLive: []
  };

  attachFirestoreCoreListeners(userProfile);
}

function syncSandboxListenerIndicators(features, userProfile) {
  listenerRegistry.clear();
  const r = userProfile?.role || 'STUDENT';
  const coreKeys = ['settings', 'departments', 'programs', 'courses', 'courseEnrollments', 'students', 'notices'];
  if (r !== 'ACCOUNTS') coreKeys.push('attendance', 'marks');
  if (['ADMIN', 'ACCOUNTS', 'STUDENT', 'PARENT'].includes(r)) coreKeys.push('fees');
  if (r === 'ADMIN') coreKeys.push('users', 'auditLogs');
  if (['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'].includes(r)) coreKeys.push('mentorNotes');
  coreKeys.forEach((k) => listenerRegistry.set(k, { unsubscribe: () => {}, featureFlag: null }));

  FEATURE_MODULES.forEach((m) => {
    if (isFeatureEnabled(m.key, features)) {
      m.listenerKeys.forEach((lk) => {
        if (['questions', 'questionKeys', 'questionPapers'].includes(lk) && !['ADMIN', 'HOD', 'FACULTY'].includes(r)) return;
        if (['promotionRules', 'promotionLogs'].includes(lk) && !['ADMIN', 'HOD'].includes(r)) return;
        if (['quizzes', 'quizAttempts', 'assignments', 'submissions', 'placementDrives'].includes(lk) && r === 'ACCOUNTS') return;
        if (lk === 'qrSessions' && ['ACCOUNTS', 'PARENT'].includes(r)) return;
        if (['classPolls', 'classDoubts', 'roomBookings', 'studyResources', 'substitutions'].includes(lk) && r === 'PARENT') return;
        listenerRegistry.set(lk, { unsubscribe: () => {}, featureFlag: m.key });
      });
    }
  });
}

/**
 * Helper to attach a Firestore `onSnapshot` listener with Initial-Snapshot Gating
 * so notifications trigger strictly for post-load additions/modifications.
 */
function attachCollectionListener(key, featureFlag, firestoreQuery, onDocEvent = null) {
  let initialLoaded = false;

  const unsub = onSnapshot(
    firestoreQuery,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      store[key] = items;

      if (initialLoaded && onDocEvent) {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            onDocEvent(change.type, { id: change.doc.id, ...change.doc.data() });
          }
        });
      }
      initialLoaded = true;
      notifyStore(key);
    },
    (err) => {
      console.warn(`[Firestore listener skipped/denied: ${key}]`, err.message);
    }
  );

  registerListener(key, featureFlag, unsub);
}

function attachFirestoreCoreListeners(userProfile) {
  const role = userProfile?.role || 'STUDENT';
  const linkedStudentId = userProfile?.linkedStudentId || '';
  const isScopedLearner = role === 'STUDENT' || role === 'PARENT';
  const deptId = userProfile?.departmentId || '';

  // 1. Live settings/university
  registerListener(
    'settings_university',
    null,
    onSnapshot(doc(db, 'settings', 'university'), (snap) => {
      if (snap.exists()) {
        store.settings.university = { ...store.settings.university, ...snap.data() };
        notifyStore('settings');
      }
    })
  );

  // 2. Live settings/features ,  dynamically attaches/detaches feature module listeners!
  registerListener(
    'settings_features',
    null,
    onSnapshot(doc(db, 'settings', 'features'), (snap) => {
      const nextFeatures = snap.exists()
        ? { ...DEFAULT_FEATURE_STATE, ...snap.data() }
        : { ...DEFAULT_FEATURE_STATE };
      store.settings.features = nextFeatures;
      reconcileFeatureListeners(nextFeatures, userProfile);
      notifyStore('features');
    })
  );

  // 3. Core scoped collections
  attachCollectionListener('departments', null, query(collection(db, 'departments'), limit(100)));
  attachCollectionListener('programs', null, query(collection(db, 'programs'), limit(80)));
  attachCollectionListener('courses', null, query(collection(db, 'courses'), limit(200)));

  if (isScopedLearner && linkedStudentId) {
    attachCollectionListener(
      'courseEnrollments',
      null,
      query(collection(db, 'courseEnrollments'), where('studentId', '==', linkedStudentId), limit(60))
    );
    attachCollectionListener(
      'students',
      null,
      query(collection(db, 'students'), where('studentId', '==', linkedStudentId), limit(1))
    );
    attachCollectionListener(
      'attendance',
      null,
      query(collection(db, 'attendance'), where('studentId', '==', linkedStudentId), limit(100))
    );
    attachCollectionListener(
      'marks',
      null,
      query(collection(db, 'marks'), where('studentId', '==', linkedStudentId), limit(60))
    );
    attachCollectionListener(
      'fees',
      null,
      query(collection(db, 'fees'), where('studentId', '==', linkedStudentId), limit(40)),
      (type, item) => {
        if (role === 'PARENT' && type === 'added') {
          emitLiveNotification({
            category: 'approvals',
            title: 'Fee Receipt Recorded',
            body: `Payment of ₹${Number(item.amountPaid || 0).toLocaleString('en-IN')} confirmed (${item.receiptNo}).`,
            url: './#fees'
          });
        }
      }
    );
    attachCollectionListener(
      'mentorNotes',
      null,
      query(collection(db, 'mentorNotes'), where('studentId', '==', linkedStudentId), limit(40))
    );
  } else if (!isScopedLearner) {
    const enrollQ =
      role === 'HOD' && deptId && deptId !== 'ALL'
        ? query(collection(db, 'courseEnrollments'), where('deptId', '==', deptId), limit(300))
        : query(collection(db, 'courseEnrollments'), limit(300));
    if (role !== 'ACCOUNTS') {
      attachCollectionListener('courseEnrollments', null, enrollQ);
    }
    const studentQ =
      role === 'HOD' && deptId && deptId !== 'ALL'
        ? query(collection(db, 'students'), where('deptId', '==', deptId), limit(150))
        : query(collection(db, 'students'), limit(150));
    attachCollectionListener('students', null, studentQ);
    attachCollectionListener('attendance', null, query(collection(db, 'attendance'), limit(200)));
    attachCollectionListener('marks', null, query(collection(db, 'marks'), limit(200)));
    if (['ADMIN', 'ACCOUNTS'].includes(role)) {
      attachCollectionListener('fees', null, query(collection(db, 'fees'), limit(150)), (type, item) => {
        if (type === 'added' && ['ADMIN', 'HOD'].includes(role)) {
          emitLiveNotification({
            category: 'approvals',
            title: 'Fee Receipt Recorded',
            body: `${item.studentName} paid ₹${Number(item.amountPaid || 0).toLocaleString('en-IN')} (${item.receiptNo})`,
            url: './#fees'
          });
        }
      });
    }
  }

  attachCollectionListener('notices', null, query(collection(db, 'notices'), limit(50)), (type, item) => {
    if (type === 'added') {
      emitLiveNotification({
        category: 'notices',
        title: item.pinned ? `Pinned Notice: ${item.title}` : `Campus Notice: ${item.title}`,
        body: (item.body || '').slice(0, 110),
        url: './#notices'
      });
    }
  });

  if (role === 'ADMIN') {
    attachCollectionListener('users', null, query(collection(db, 'users'), limit(100)));
    attachCollectionListener('auditLogs', null, query(collection(db, 'auditLogs'), limit(100)));
  }

  if (['ADMIN', 'HOD', 'FACULTY'].includes(role)) {
    attachCollectionListener('mentorNotes', null, query(collection(db, 'mentorNotes'), limit(80)));
  }
}

/**
 * Reconciles feature-gated Firestore listeners whenever `settings/features` changes.
 * Disabled modules NEVER keep active `onSnapshot` listeners!
 */
export function reconcileFeatureListeners(featureState, userProfile) {
  if (adapterMode === 'SANDBOX') {
    syncSandboxListenerIndicators(featureState, userProfile);
    notifyStore('listeners');
    return;
  }

  const role = userProfile?.role || 'STUDENT';
  const linkedStudentId = userProfile?.linkedStudentId || '';
  const isScopedLearner = role === 'STUDENT' || role === 'PARENT';

  // 1. Unsubscribe any listener belonging to a disabled feature
  FEATURE_MODULES.forEach((mod) => {
    if (!isFeatureEnabled(mod.key, featureState)) {
      mod.listenerKeys.forEach((lk) => unregisterListener(lk));
    }
  });

  // 2. Attach listeners for enabled features (only if not already active)
  if (isFeatureEnabled('questionBank', featureState) && ['ADMIN', 'HOD', 'FACULTY'].includes(role)) {
    if (!listenerRegistry.has('questions')) {
      attachCollectionListener('questions', 'questionBank', query(collection(db, 'questions'), limit(200)), (type, item) => {
        if (['ADMIN', 'HOD'].includes(role) && item.reviewStatus === 'SUBMITTED') {
          emitLiveNotification({
            category: 'approvals',
            title: 'Question Pending Approval',
            body: `${item.courseCode} (${item.type}) submitted by ${item.authorName}`,
            url: './#question-bank'
          });
        } else if (role === 'FACULTY' && type === 'modified' && item.authorUid === userProfile.uid) {
          emitLiveNotification({
            category: 'approvals',
            title: `Question ${item.reviewStatus}`,
            body: `${item.courseCode}: ${item.reviewComment || 'Review status updated by HOD.'}`,
            url: './#question-bank'
          });
        }
      });
    }
    if (!listenerRegistry.has('questionKeys')) {
      const keyQ =
        role === 'FACULTY'
          ? query(collection(db, 'questionKeys'), where('authorUid', '==', userProfile.uid), limit(200))
          : query(collection(db, 'questionKeys'), limit(200));
      attachCollectionListener('questionKeys', 'questionBank', keyQ);
    }
    if (!listenerRegistry.has('questionPapers')) {
      attachCollectionListener('questionPapers', 'questionBank', query(collection(db, 'questionPapers'), limit(80)));
    }
  }

  if (isFeatureEnabled('onlineQuizzes', featureState) && role !== 'ACCOUNTS') {
    if (!listenerRegistry.has('quizzes')) {
      attachCollectionListener('quizzes', 'onlineQuizzes', query(collection(db, 'quizzes'), limit(80)), (type, item) => {
        if (role === 'STUDENT' && item.status === 'PUBLISHED') {
          emitLiveNotification({
            category: 'quizzes',
            title: 'New Online Quiz Published',
            body: `${item.courseCode}: ${item.title} (${item.durationMins} mins)`,
            url: './#quizzes'
          });
        }
      });
    }
    if (!listenerRegistry.has('quizAttempts')) {
      const attemptQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'quizAttempts'), where('studentId', '==', linkedStudentId), limit(60))
          : query(collection(db, 'quizAttempts'), limit(200));
      attachCollectionListener('quizAttempts', 'onlineQuizzes', attemptQ, (type, item) => {
        if (role === 'FACULTY' && type === 'added') {
          emitLiveNotification({
            category: 'quizzes',
            title: 'Quiz Attempt Submitted',
            body: `${item.studentName} submitted a quiz attempt (pending grading).`,
            url: './#quizzes'
          });
        } else if (role === 'PARENT' && type === 'modified' && item.gradingStatus === 'GRADED') {
          emitLiveNotification({
            category: 'quizzes',
            title: 'Child Quiz Score Published',
            body: `${item.studentName} scored ${item.autoScore ?? 0} marks in a graded quiz.`,
            url: './#quizzes'
          });
        }
      });
    }
  }

  if (isFeatureEnabled('promotionEngine', featureState) && ['ADMIN', 'HOD'].includes(role)) {
    if (!listenerRegistry.has('promotionRules')) {
      attachCollectionListener('promotionRules', 'promotionEngine', query(collection(db, 'promotionRules'), limit(30)));
    }
    if (!listenerRegistry.has('promotionLogs')) {
      attachCollectionListener('promotionLogs', 'promotionEngine', query(collection(db, 'promotionLogs'), limit(50)), (type, item) => {
        if (type === 'added') {
          emitLiveNotification({
            category: 'approvals',
            title: 'Bulk Promotion Batch Completed',
            body: `${item.programCode} Sem ${item.fromSemester} to Sem ${item.toSemester} (${item.counts?.promoted || 0} promoted)`,
            url: './#promotion'
          });
        }
      });
    }
  }

  if (isFeatureEnabled('rotatingQrAttendance', featureState) && !['ACCOUNTS', 'PARENT'].includes(role)) {
    if (!listenerRegistry.has('qrSessions')) {
      attachCollectionListener('qrSessions', 'rotatingQrAttendance', query(collection(db, 'qrSessions'), where('status', '==', 'ACTIVE'), limit(20)));
    }
  }

  if (isFeatureEnabled('assignmentsHub', featureState) && role !== 'ACCOUNTS') {
    if (!listenerRegistry.has('assignments')) {
      attachCollectionListener('assignments', 'assignmentsHub', query(collection(db, 'assignments'), limit(80)));
    }
    if (!listenerRegistry.has('submissions')) {
      const subQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'submissions'), where('studentId', '==', linkedStudentId), limit(80))
          : query(collection(db, 'submissions'), limit(150));
      attachCollectionListener('submissions', 'assignmentsHub', subQ, (type, item) => {
        if (isScopedLearner && type === 'modified' && item.status === 'GRADED') {
          emitLiveNotification({
            category: 'quizzes',
            title: 'Assignment Graded',
            body: `${item.studentName} scored ${item.marksAwarded} marks. Feedback: ${item.feedback || 'View rubric'}`,
            url: './#assignments'
          });
        }
      });
    }
  }

  if (isFeatureEnabled('hallTicketBonafide', featureState)) {
    if (!listenerRegistry.has('reevalRequests')) {
      const reqQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'reevalRequests'), where('studentId', '==', linkedStudentId), limit(40))
          : query(collection(db, 'reevalRequests'), limit(80));
      attachCollectionListener('reevalRequests', 'hallTicketBonafide', reqQ, (type, item) => {
        if (role === 'FACULTY' && type === 'added') {
          emitLiveNotification({
            category: 'approvals',
            title: 'New Marks Recheck Request',
            body: `${item.studentName} requested a recheck for ${item.courseCode}.`,
            url: './#marks'
          });
        }
      });
    }
  }

  if (isFeatureEnabled('campusOps', featureState)) {
    if (!listenerRegistry.has('libraryBooks') && role !== 'PARENT') {
      attachCollectionListener('libraryBooks', 'campusOps', query(collection(db, 'libraryBooks'), limit(100)));
    }
    if (!listenerRegistry.has('bookLoans')) {
      const loanQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'bookLoans'), where('studentId', '==', linkedStudentId), limit(50))
          : query(collection(db, 'bookLoans'), limit(120));
      attachCollectionListener('bookLoans', 'campusOps', loanQ);
    }
    if (!listenerRegistry.has('hostelRooms') && role !== 'PARENT') {
      attachCollectionListener('hostelRooms', 'campusOps', query(collection(db, 'hostelRooms'), limit(80)));
    }
    if (!listenerRegistry.has('gatepasses')) {
      const gpQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'gatepasses'), where('studentId', '==', linkedStudentId), limit(40))
          : query(collection(db, 'gatepasses'), limit(100));
      attachCollectionListener('gatepasses', 'campusOps', gpQ, (type, item) => {
        if (role === 'PARENT' && type === 'added') {
          emitLiveNotification({
            category: 'approvals',
            title: 'Hostel Gatepass Consent Needed',
            body: `${item.studentName} requested a gatepass: ${item.reason}`,
            url: './#campus-ops'
          });
        }
      });
    }
    if (!listenerRegistry.has('helpdeskTickets')) {
      const tktQ =
        isScopedLearner && linkedStudentId
          ? query(collection(db, 'helpdeskTickets'), where('studentId', '==', linkedStudentId), limit(40))
          : query(collection(db, 'helpdeskTickets'), limit(100));
      attachCollectionListener('helpdeskTickets', 'campusOps', tktQ, (type, item) => {
        if (role === 'ACCOUNTS' && type === 'added' && ['BONAFIDE', 'FEE_QUERY'].includes(item.category)) {
          emitLiveNotification({
            category: 'approvals',
            title: `New ${item.category} Ticket`,
            body: `${item.studentName}: ${item.subject}`,
            url: './#campus-ops'
          });
        } else if (isScopedLearner && type === 'modified') {
          emitLiveNotification({
            category: 'notices',
            title: `Ticket ${item.status}`,
            body: `${item.subject}: ${item.resolutionNote || 'Check Helpdesk'}`,
            url: './#campus-ops'
          });
        }
      });
    }
  }

  if (isFeatureEnabled('placementCell', featureState) && role !== 'ACCOUNTS') {
    if (!listenerRegistry.has('placementDrives')) {
      attachCollectionListener('placementDrives', 'placementCell', query(collection(db, 'placementDrives'), limit(60)));
    }
  }

  if (isFeatureEnabled('smartCampus', featureState)) {
    if (role === 'PARENT') {
      if (linkedStudentId && !listenerRegistry.has('approvalChains')) {
        attachCollectionListener(
          'approvalChains',
          'smartCampus',
          query(collection(db, 'approvalChains'), where('studentId', '==', linkedStudentId), limit(40))
        );
      }
      if (!listenerRegistry.has('campusLive')) {
        attachCollectionListener('campusLive', 'smartCampus', query(collection(db, 'campusLive'), limit(20)));
      }
    } else {
      const scCols = ['classPolls', 'classDoubts', 'roomBookings', 'studyResources', 'substitutions', 'approvalChains', 'campusLive'];
      scCols.forEach((colName) => {
        if (!listenerRegistry.has(colName)) {
          const q =
            colName === 'approvalChains' && role === 'STUDENT' && linkedStudentId
              ? query(collection(db, colName), where('studentId', '==', linkedStudentId), limit(40))
              : query(collection(db, colName), limit(60));
          attachCollectionListener(colName, 'smartCampus', q);
        }
      });
    }
  }
}

// ============================================================================
// Helper: Immutable Audit Log Writer
// ============================================================================
export async function logAudit(actor, action, targetCollection, targetId, details) {
  const entry = {
    action,
    actorUid: actor?.uid || 'system',
    actorName: actor?.fullName || 'System',
    actorRole: actor?.role || 'ADMIN',
    targetCollection,
    targetId: String(targetId || ''),
    details,
    createdAt: adapterMode === 'FIREBASE' ? serverTimestamp() : new Date().toISOString()
  };

  if (adapterMode === 'SANDBOX') {
    store.auditLogs.unshift({ id: `AUD-${Date.now()}`, ...entry });
    notifyStore('auditLogs');
    return;
  }

  await addDoc(collection(db, 'auditLogs'), entry).catch(() => {});
}

// ============================================================================
// Generic CRUD Helpers (Unified Sandbox + Firestore)
// ============================================================================
export async function upsertDocument(colName, docId, data, actor = null, auditAction = null) {
  const nowIso = new Date().toISOString();
  if (adapterMode === 'SANDBOX') {
    const id = docId || `${colName.slice(0, 3).toUpperCase()}-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const list = store[colName];
    if (Array.isArray(list)) {
      const idx = list.findIndex((item) => (item.id || item.studentId || item.courseId || item.deptId || item.programId || item.uid) === id);
      const record = { id, ...data, updatedAt: nowIso };
      if (!record.createdAt) record.createdAt = nowIso;
      if (idx >= 0) list[idx] = { ...list[idx], ...record };
      else list.unshift(record);
    }
    if (auditAction && actor) await logAudit(actor, auditAction, colName, id, JSON.stringify(data).slice(0, 140));
    notifyStore(colName);
    return id;
  }

  const payload = { ...data, updatedAt: serverTimestamp() };
  let finalId = docId;
  if (docId) {
    await setDoc(doc(db, colName, docId), payload, { merge: true });
  } else {
    payload.createdAt = serverTimestamp();
    const ref = await addDoc(collection(db, colName), payload);
    finalId = ref.id;
  }
  if (auditAction && actor) await logAudit(actor, auditAction, colName, finalId, `${auditAction} on ${colName}/${finalId}`);
  return finalId;
}

export async function deleteDocument(colName, docId, actor = null) {
  if (adapterMode === 'SANDBOX') {
    store[colName] = (store[colName] || []).filter((item) => item.id !== docId);
    if (actor) await logAudit(actor, 'DELETE', colName, docId, `Deleted ${colName}/${docId}`);
    notifyStore(colName);
    return;
  }
  await deleteDoc(doc(db, colName, docId));
  if (actor) await logAudit(actor, 'DELETE', colName, docId, `Deleted ${colName}/${docId}`);
}

// ============================================================================
// Settings, Feature Flags & Notification Preferences
// ============================================================================
export async function updateFeatureFlags(nextFlags, actor) {
  const payload = {
    ...nextFlags,
    updatedByUid: actor?.uid || '',
    updatedAt: adapterMode === 'FIREBASE' ? serverTimestamp() : new Date().toISOString()
  };

  if (adapterMode === 'SANDBOX') {
    store.settings.features = { ...store.settings.features, ...payload };
    reconcileFeatureListeners(store.settings.features, actor);
    await logAudit(actor, 'UPDATE_FEATURES', 'settings', 'features', `Tier: ${nextFlags.tierPreset}`);
    notifyStore('features');
    return;
  }

  await setDoc(doc(db, 'settings', 'features'), payload, { merge: true });
  await logAudit(actor, 'UPDATE_FEATURES', 'settings', 'features', `Tier: ${nextFlags.tierPreset}`);
}

export async function updateUniversitySettings(patch, actor) {
  if (adapterMode === 'SANDBOX') {
    store.settings.university = { ...store.settings.university, ...patch, updatedAt: new Date().toISOString() };
    await logAudit(actor, 'UPDATE_SETTINGS', 'settings', 'university', 'Updated university configuration');
    notifyStore('settings');
    return;
  }
  await setDoc(doc(db, 'settings', 'university'), { ...patch, updatedAt: serverTimestamp() }, { merge: true });
  await logAudit(actor, 'UPDATE_SETTINGS', 'settings', 'university', 'Updated university configuration');
}

export async function updateNotificationPrefs(uid, prefs) {
  if (adapterMode === 'SANDBOX') {
    const u = store.users.find((x) => x.uid === uid);
    if (u) u.notificationPrefs = { ...prefs };
    notifyStore('users');
    return;
  }
  if (!uid) return;
  // Safe self-update allowed by firestore.rules (`affectedKeys().hasOnly(['notificationPrefs', 'lastLoginAt'])`)
  await updateDoc(doc(db, 'users', uid), { notificationPrefs: prefs });
}

// ============================================================================
// Question Bank (Strict Separation of `questions` and `questionKeys`)
// ============================================================================
export async function saveQuestionWithKey(questionPayload, keyPayload, actor) {
  const qId = questionPayload.id || `Q-${questionPayload.courseCode || 'GEN'}-${Date.now().toString().slice(-5)}`;
  const cleanQuestion = {
    ...questionPayload,
    id: qId
  };
  // Defense in depth: guarantee `correctAnswer` is NEVER written to student-adjacent `questions`
  delete cleanQuestion.correctAnswer;
  delete cleanQuestion.rubricNotes;
  delete cleanQuestion.explanation;

  const cleanKey = {
    id: qId,
    questionId: qId,
    courseId: cleanQuestion.courseId,
    authorUid: cleanQuestion.authorUid || actor.uid,
    correctAnswer: keyPayload.correctAnswer || '',
    rubricNotes: keyPayload.rubricNotes || '',
    explanation: keyPayload.explanation || ''
  };

  if (adapterMode === 'SANDBOX') {
    await upsertDocument('questions', qId, cleanQuestion);
    await upsertDocument('questionKeys', qId, cleanKey);
    await logAudit(actor, 'SAVE_QUESTION', 'questions', qId, `${cleanQuestion.courseCode} (${cleanQuestion.type})`);
    return qId;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'questions', qId), { ...cleanQuestion, updatedAt: serverTimestamp(), createdAt: cleanQuestion.createdAt || serverTimestamp() }, { merge: true });
  batch.set(doc(db, 'questionKeys', qId), { ...cleanKey, updatedAt: serverTimestamp() }, { merge: true });
  await batch.commit();
  await logAudit(actor, 'SAVE_QUESTION', 'questions', qId, `${cleanQuestion.courseCode} (${cleanQuestion.type})`);
  return qId;
}

// ============================================================================
// Quiz Auto-Grading (`writeBatch`) & Sync to Internal Marks
// ============================================================================
export async function gradeQuizSubmissionsBatch(quizId, actor) {
  const quiz = store.quizzes.find((q) => q.id === quizId);
  if (!quiz) throw new Error('Quiz not found.');

  const attempts = store.quizAttempts.filter((a) => a.quizId === quizId);
  if (!attempts.length) return { gradedCount: 0 };

  // Build map of protected answer keys (only accessible to Faculty/HOD/Admin)
  const keyMap = new Map();
  for (const qId of quiz.questionIds || []) {
    let k = store.questionKeys.find((item) => item.id === qId || item.questionId === qId);
    if (!k && adapterMode === 'FIREBASE') {
      const snap = await getDoc(doc(db, 'questionKeys', qId));
      if (snap.exists()) k = snap.data();
    }
    if (k) keyMap.set(qId, k);
  }

  const scoredResults = attempts.map((att) => {
    let score = 0;
    for (const qSnap of quiz.questionSnapshots || []) {
      const studentAns = String(att.answers?.[qSnap.id] ?? '').trim().toLowerCase();
      const keyDoc = keyMap.get(qSnap.id);
      const correct = String(keyDoc?.correctAnswer ?? '').trim().toLowerCase();
      if (!studentAns) continue;
      if (studentAns === correct) {
        score += Number(qSnap.marks || 1);
      } else if (Number(qSnap.negativeMarks || 0) > 0) {
        score -= Number(qSnap.negativeMarks);
      }
    }
    score = Math.max(0, Math.round(score * 100) / 100);
    return { attempt: att, score };
  });

  if (adapterMode === 'SANDBOX') {
    scoredResults.forEach(({ attempt, score }) => {
      attempt.autoScore = score;
      attempt.gradingStatus = 'GRADED';
      attempt.gradedByUid = actor.uid;
    });
    quiz.gradedByFaculty = true;
    await logAudit(actor, 'GRADE_QUIZ_BATCH', 'quizzes', quizId, `Auto-graded ${scoredResults.length} attempts`);
    notifyStore('quizAttempts');
    return { gradedCount: scoredResults.length };
  }

  const batch = writeBatch(db);
  scoredResults.forEach(({ attempt, score }) => {
    batch.update(doc(db, 'quizAttempts', attempt.id), {
      autoScore: score,
      gradingStatus: 'GRADED',
      gradedByUid: actor.uid
    });
  });
  batch.update(doc(db, 'quizzes', quizId), { gradedByFaculty: true });
  await batch.commit();
  await logAudit(actor, 'GRADE_QUIZ_BATCH', 'quizzes', quizId, `Auto-graded ${scoredResults.length} attempts`);
  return { gradedCount: scoredResults.length };
}

export async function syncQuizToInternalMarksBatch(quizId, actor) {
  const quiz = store.quizzes.find((q) => q.id === quizId);
  if (!quiz) throw new Error('Quiz not found.');

  const gradedAttempts = store.quizAttempts.filter((a) => a.quizId === quizId && a.autoScore !== null);
  if (!gradedAttempts.length) throw new Error('Run "Grade Quiz Submissions" first before syncing to Internal Marks.');

  const course = store.courses.find((c) => c.courseId === quiz.courseId || c.id === quiz.courseId);
  const credits = course?.credits || 4;

  const updates = gradedAttempts.map((att) => {
    const markId = `${quiz.courseId}_${att.studentId}_${quiz.targetSemester}`;
    const existing = store.marks.find((m) => m.id === markId);
    // Scale quiz score proportionally onto 30-mark internal assessment ceiling
    const scaledInternal = Math.min(30, Math.round((Number(att.autoScore) / Math.max(1, Number(quiz.totalMarks))) * 30));
    const extScore = existing ? Number(existing.externalScore || 0) : 55;
    const grade = computeCbcsGrade(scaledInternal, 30, extScore, 70);
    return {
      markId,
      attemptId: att.id,
      docData: {
        id: markId,
        studentId: att.studentId,
        studentName: att.studentName,
        programId: quiz.programId,
        courseId: quiz.courseId,
        courseCode: quiz.courseCode,
        credits,
        semester: quiz.targetSemester,
        examType: existing?.examType || 'REGULAR',
        internalScore: scaledInternal,
        internalMax: 30,
        externalScore: extScore,
        externalMax: 70,
        ...grade,
        isLocked: false,
        updatedByUid: actor.uid
      }
    };
  });

  if (adapterMode === 'SANDBOX') {
    updates.forEach(({ markId, attemptId, docData }) => {
      const idx = store.marks.findIndex((m) => m.id === markId);
      if (idx >= 0) store.marks[idx] = { ...store.marks[idx], ...docData, updatedAt: new Date().toISOString() };
      else store.marks.unshift({ ...docData, updatedAt: new Date().toISOString() });
      const att = store.quizAttempts.find((a) => a.id === attemptId);
      if (att) att.gradingStatus = 'SYNCED_TO_MARKS';
      recalculateStudentSandboxStats(docData.studentId);
    });
    await logAudit(actor, 'SYNC_QUIZ_MARKS', 'marks', quizId, `Synced ${updates.length} quiz scores into internal marks`);
    notifyStore('marks');
    return updates.length;
  }

  const batch = writeBatch(db);
  updates.forEach(({ markId, attemptId, docData }) => {
    batch.set(doc(db, 'marks', markId), { ...docData, updatedAt: serverTimestamp() }, { merge: true });
    batch.update(doc(db, 'quizAttempts', attemptId), { gradingStatus: 'SYNCED_TO_MARKS' });
  });
  await batch.commit();
  await logAudit(actor, 'SYNC_QUIZ_MARKS', 'marks', quizId, `Synced ${updates.length} quiz scores into internal marks`);
  return updates.length;
}

export async function recalculateStudentSandboxStats(studentId) {
  const student = store.students.find((s) => s.studentId === studentId);
  if (!student) return;
  const studentMarks = store.marks.filter((m) => m.studentId === studentId);
  if (!studentMarks.length) return;
  let totalWeighted = 0;
  let totalCredits = 0;
  let backlogs = 0;
  studentMarks.forEach((m) => {
    const cr = Number(m.credits || 3);
    totalCredits += cr;
    totalWeighted += cr * Number(m.gradePoint || 0);
    if (m.resultStatus === 'BACKLOG') backlogs += 1;
  });
  const nextCgpa = totalCredits > 0 ? Math.round((totalWeighted / totalCredits) * 100) / 100 : student.cgpa;
  student.cgpa = nextCgpa;
  student.activeBacklogs = backlogs;

  if (adapterMode === 'FIREBASE') {
    await updateDoc(doc(db, 'students', studentId), {
      cgpa: nextCgpa,
      activeBacklogs: backlogs,
      updatedAt: serverTimestamp()
    }).catch(() => {});
  } else {
    notifyStore('students');
  }
}

// ============================================================================
// Atomic Transactions (`runTransaction`)
// ============================================================================

/**
 * 1. Fee Collection Transaction (Enforces ACCOUNTS <= 10% concession cap atomically)
 */
export async function collectFeeTransaction({
  studentId,
  feeHead,
  baseAmount,
  concessionPct,
  paymentMode,
  referenceNo,
  actor
}) {
  const pct = Number(concessionPct || 0);
  if (actor.role === 'ACCOUNTS' && pct > 10) {
    throw new Error('Policy Violation: ACCOUNTS role is capped at max 10% fee concession. Escalate to ADMIN.');
  }
  const base = Number(baseAmount || 0);
  if (base <= 0) throw new Error('Base fee amount must be greater than ₹0.');

  const concessionAmount = Math.round((base * pct) / 100);
  const amountPaid = Math.max(0, base - concessionAmount);
  const receiptNo = `RCPT-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const dateStr = new Date().toISOString().slice(0, 10);

  if (adapterMode === 'SANDBOX') {
    const student = store.students.find((s) => s.studentId === studentId);
    if (!student) throw new Error('Student record not found.');
    student.paidFee = Number(student.paidFee || 0) + amountPaid;
    student.balanceDue = Math.max(0, Number(student.totalFeeDue || 0) - student.paidFee);
    const feeDoc = {
      id: `FEE-${Date.now()}`,
      receiptNo,
      dateStr,
      studentId,
      studentName: student.fullName,
      programCode: student.programCode,
      semester: student.currentSemester,
      feeHead,
      baseAmount: base,
      concessionPct: pct,
      concessionAmount,
      amountPaid,
      paymentMode,
      referenceNo: referenceNo || `REF${Date.now().toString().slice(-6)}`,
      balanceAfter: student.balanceDue,
      collectedByUid: actor.uid,
      status: 'PAID',
      createdAt: new Date().toISOString()
    };
    store.fees.unshift(feeDoc);
    await logAudit(actor, 'COLLECT_FEE', 'fees', feeDoc.id, `${student.fullName} paid ₹${amountPaid} (${pct}% concession)`);
    notifyStore('fees');
    return feeDoc;
  }

  const feeRef = doc(collection(db, 'fees'));
  const studentRef = doc(db, 'students', studentId);

  const result = await runTransaction(db, async (tx) => {
    const stuSnap = await tx.get(studentRef);
    if (!stuSnap.exists()) throw new Error('Student document not found.');
    const stu = stuSnap.data();
    const newPaid = Number(stu.paidFee || 0) + amountPaid;
    const newBalance = Math.max(0, Number(stu.totalFeeDue || 0) - newPaid);

    const feeDoc = {
      receiptNo,
      dateStr,
      studentId,
      studentName: stu.fullName,
      programCode: stu.programCode,
      semester: stu.currentSemester,
      feeHead,
      baseAmount: base,
      concessionPct: pct,
      concessionAmount,
      amountPaid,
      paymentMode,
      referenceNo: referenceNo || `REF${Date.now().toString().slice(-6)}`,
      balanceAfter: newBalance,
      collectedByUid: actor.uid,
      status: 'PAID',
      createdAt: serverTimestamp()
    };

    tx.set(feeRef, feeDoc);
    tx.update(studentRef, { paidFee: newPaid, balanceDue: newBalance, updatedAt: serverTimestamp() });
    return { id: feeRef.id, ...feeDoc };
  });

  await logAudit(actor, 'COLLECT_FEE', 'fees', result.id, `Collected ₹${amountPaid} from ${studentId}`);
  return result;
}

/**
 * 2. CBCS Elective Seat-Cap Registration Transaction
 */
export async function enrollElectiveTransaction(courseId, studentId, actor) {
  if (adapterMode === 'SANDBOX') {
    const course = store.courses.find((c) => c.courseId === courseId || c.id === courseId);
    const student = store.students.find((s) => s.studentId === studentId);
    if (!course || !student) throw new Error('Course or Student not found.');
    const enrolled = student.enrolledElectives || [];
    if (enrolled.includes(courseId)) throw new Error('Already enrolled in this elective.');
    if (Number(course.enrolledCount) >= Number(course.maxSeats)) {
      throw new Error(`Seat limit reached (${course.maxSeats}/${course.maxSeats}). Choose another elective.`);
    }
    course.enrolledCount = Number(course.enrolledCount) + 1;
    student.enrolledElectives = [...enrolled, courseId];
    const enrollId = `${course.courseId}_${student.studentId}`;
    if (!store.courseEnrollments.some((e) => e.id === enrollId)) {
      store.courseEnrollments.push({
        id: enrollId,
        courseId: course.courseId,
        courseCode: course.code,
        courseTitle: course.title,
        deptId: course.deptId,
        programId: course.programId,
        semester: course.semester,
        section: student.section || 'A',
        studentId: student.studentId,
        studentName: student.fullName,
        rollNo: student.rollNo,
        facultyUid: course.facultyUid || '',
        facultyName: course.facultyName || '',
        enrollmentType: 'ELECTIVE',
        academicSession: student.academicSession,
        assignedByUid: actor.uid,
        createdAt: new Date().toISOString()
      });
    }
    await logAudit(actor, 'ELECTIVE_ENROLL', 'courses', courseId, `${student.fullName} enrolled in ${course.code}`);
    notifyStore('courses');
    return course;
  }

  const courseRef = doc(db, 'courses', courseId);
  const studentRef = doc(db, 'students', studentId);
  const enrollRef = doc(db, 'courseEnrollments', `${courseId}_${studentId}`);

  await runTransaction(db, async (tx) => {
    const [cSnap, sSnap] = await Promise.all([tx.get(courseRef), tx.get(studentRef)]);
    if (!cSnap.exists() || !sSnap.exists()) throw new Error('Course or Student not found.');
    const c = cSnap.data();
    const s = sSnap.data();
    if ((s.enrolledElectives || []).includes(courseId)) throw new Error('Already enrolled in this elective.');
    if (Number(c.enrolledCount || 0) >= Number(c.maxSeats || 0)) {
      throw new Error('Elective seat cap reached! Transaction aborted safely.');
    }
    tx.update(courseRef, { enrolledCount: Number(c.enrolledCount || 0) + 1 });
    tx.update(studentRef, { enrolledElectives: arrayUnion(courseId), updatedAt: serverTimestamp() });
    tx.set(enrollRef, {
      id: `${courseId}_${studentId}`,
      courseId,
      courseCode: c.code,
      courseTitle: c.title,
      deptId: c.deptId,
      programId: c.programId,
      semester: c.semester,
      section: s.section || 'A',
      studentId,
      studentName: s.fullName,
      rollNo: s.rollNo,
      facultyUid: c.facultyUid || '',
      facultyName: c.facultyName || '',
      enrollmentType: 'ELECTIVE',
      academicSession: s.academicSession || '',
      assignedByUid: actor.uid,
      createdAt: serverTimestamp()
    }, { merge: true });
  });
  await logAudit(actor, 'ELECTIVE_ENROLL', 'courses', courseId, `${studentId} enrolled in ${courseId}`);
}

/**
 * 3. Library Issue & Return Transactions (Atomic Stock + Auto Overdue Fine)
 */
export async function issueBookTransaction(bookId, studentId, actor) {
  const issuedDate = new Date().toISOString().slice(0, 10);
  const dueDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  if (adapterMode === 'SANDBOX') {
    const book = store.libraryBooks.find((b) => b.id === bookId);
    const student = store.students.find((s) => s.studentId === studentId);
    if (!book || !student) throw new Error('Book or student not found.');
    if (book.availableCopies <= 0) throw new Error('No copies currently available on shelf.');
    book.availableCopies -= 1;
    const loan = {
      id: `LOAN-${Date.now()}`,
      bookId,
      bookTitle: book.title,
      studentId,
      studentName: student.fullName,
      issuedDate,
      dueDate,
      returnedDate: '',
      fineAmount: 0,
      status: 'ISSUED'
    };
    store.bookLoans.unshift(loan);
    await logAudit(actor, 'ISSUE_BOOK', 'bookLoans', loan.id, `Issued ${book.title} to ${student.fullName}`);
    notifyStore('libraryBooks');
    return loan;
  }

  const bookRef = doc(db, 'libraryBooks', bookId);
  const loanRef = doc(collection(db, 'bookLoans'));
  const student = store.students.find((s) => s.studentId === studentId);

  await runTransaction(db, async (tx) => {
    const bSnap = await tx.get(bookRef);
    if (!bSnap.exists()) throw new Error('Book not found.');
    const b = bSnap.data();
    if (Number(b.availableCopies || 0) <= 0) throw new Error('No available copies.');
    tx.update(bookRef, { availableCopies: Number(b.availableCopies) - 1 });
    tx.set(loanRef, {
      bookId,
      bookTitle: b.title,
      studentId,
      studentName: student?.fullName || studentId,
      issuedDate,
      dueDate,
      returnedDate: '',
      fineAmount: 0,
      status: 'ISSUED'
    });
  });
}

export async function returnBookTransaction(loanId, actor) {
  const finePerDay = Number(store.settings.university.libraryFinePerDay || 5);
  const todayStr = new Date().toISOString().slice(0, 10);

  const calcFine = (dueDateStr) => {
    const diffDays = Math.floor((Date.now() - new Date(dueDateStr).getTime()) / 86400000);
    return diffDays > 0 ? diffDays * finePerDay : 0;
  };

  if (adapterMode === 'SANDBOX') {
    const loan = store.bookLoans.find((l) => l.id === loanId);
    if (!loan || loan.status === 'RETURNED') return;
    const book = store.libraryBooks.find((b) => b.id === loan.bookId);
    if (book) book.availableCopies = Math.min(book.totalCopies, book.availableCopies + 1);
    loan.returnedDate = todayStr;
    loan.fineAmount = calcFine(loan.dueDate);
    loan.status = 'RETURNED';
    await logAudit(actor, 'RETURN_BOOK', 'bookLoans', loanId, `Returned with fine ₹${loan.fineAmount}`);
    notifyStore('bookLoans');
    return loan;
  }

  const loanRef = doc(db, 'bookLoans', loanId);
  await runTransaction(db, async (tx) => {
    const lSnap = await tx.get(loanRef);
    if (!lSnap.exists()) throw new Error('Loan record not found.');
    const l = lSnap.data();
    if (l.status === 'RETURNED') return;
    const bookRef = doc(db, 'libraryBooks', l.bookId);
    const bSnap = await tx.get(bookRef);
    const fineAmount = calcFine(l.dueDate);
    tx.update(loanRef, { returnedDate: todayStr, fineAmount, status: 'RETURNED' });
    if (bSnap.exists()) {
      const b = bSnap.data();
      tx.update(bookRef, { availableCopies: Math.min(b.totalCopies, Number(b.availableCopies || 0) + 1) });
    }
  });
}

/**
 * 4. Classroom Rotating QR Attendance Session & Atomic Student Check-In
 */
export async function startRotatingQrSession({ course, actor }) {
  const token = `UP-${course.code}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const expiresMs = Date.now() + 45000; // 45-second anti-proxy rotation window

  if (adapterMode === 'SANDBOX') {
    const session = {
      id: `QRS-${Date.now()}`,
      courseId: course.courseId || course.id,
      courseCode: course.code,
      programId: course.programId,
      targetYear: course.year,
      targetSemester: course.semester,
      facultyUid: actor.uid,
      token,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(expiresMs).toISOString(),
      presentStudentIds: [],
      status: 'ACTIVE'
    };
    store.qrSessions.unshift(session);
    notifyStore('qrSessions');
    return session;
  }

  const ref = await addDoc(collection(db, 'qrSessions'), {
    courseId: course.courseId || course.id,
    courseCode: course.code,
    programId: course.programId,
    targetYear: course.year,
    targetSemester: course.semester,
    facultyUid: actor.uid,
    token,
    issuedAt: serverTimestamp(),
    // Educational Note: Firestore Rules validate `request.time <= resource.data.expiresAt`
    // using server-authoritative time so students cannot spoof their device clock!
    expiresAt: Timestamp.fromMillis(expiresMs),
    presentStudentIds: [],
    status: 'ACTIVE'
  });
  return { id: ref.id, token, expiresAt: new Date(expiresMs).toISOString(), courseCode: course.code };
}

export async function checkInRotatingQrTransaction(tokenInput, studentId, actor) {
  const cleanToken = String(tokenInput || '').trim().toUpperCase();
  if (!cleanToken) throw new Error('Enter or scan a valid Classroom QR token.');

  const activeSession = store.qrSessions.find((s) => s.status === 'ACTIVE' && String(s.token).toUpperCase() === cleanToken);
  if (!activeSession) throw new Error('Invalid or closed QR session token.');

  const expiryMs = activeSession.expiresAt?.toMillis
    ? activeSession.expiresAt.toMillis()
    : new Date(activeSession.expiresAt).getTime();

  if (Date.now() > expiryMs) {
    throw new Error('This 45-second QR token has expired! Ask faculty for the refreshed code.');
  }

  const student = store.students.find((s) => s.studentId === studentId);
  const dateStr = new Date().toISOString().slice(0, 10);

  if (adapterMode === 'SANDBOX') {
    if ((activeSession.presentStudentIds || []).includes(studentId)) {
      throw new Error('You have already checked in for this session.');
    }
    activeSession.presentStudentIds = [...(activeSession.presentStudentIds || []), studentId];
    const attDoc = {
      id: `ATT-${Date.now()}`,
      dateStr,
      courseId: activeSession.courseId,
      courseCode: activeSession.courseCode,
      programId: activeSession.programId,
      semester: activeSession.targetSemester,
      studentId,
      studentName: student?.fullName || actor.fullName,
      status: 'PRESENT',
      verifiedVia: 'ROTATING_QR',
      markedByUid: activeSession.facultyUid,
      createdAt: new Date().toISOString()
    };
    store.attendance.unshift(attDoc);
    if (student) {
      student.overallAttendancePct = Math.min(100, Number(student.overallAttendancePct || 75) + 1);
    }
    notifyStore('attendance');
    return attDoc;
  }

  const sessRef = doc(db, 'qrSessions', activeSession.id);
  const attRef = doc(collection(db, 'attendance'));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(sessRef);
    if (!snap.exists()) throw new Error('QR session not found.');
    const data = snap.data();
    if ((data.presentStudentIds || []).includes(studentId)) {
      throw new Error('Already checked in for this session.');
    }
    tx.update(sessRef, { presentStudentIds: arrayUnion(studentId) });
    tx.set(attRef, {
      dateStr,
      courseId: data.courseId,
      courseCode: data.courseCode,
      programId: data.programId,
      semester: data.targetSemester,
      studentId,
      studentName: student?.fullName || actor.fullName,
      status: 'PRESENT',
      verifiedVia: 'ROTATING_QR',
      markedByUid: data.facultyUid,
      createdAt: serverTimestamp()
    });
  });
}

// ============================================================================
// Year & Semester Bulk Promotion Engine (Chunked `writeBatch` + 1-Click Rollback)
// ============================================================================
export async function executeBatchPromotion({
  program,
  fromYear,
  fromSemester,
  newSession,
  evaluations,
  actor
}) {
  const batchId = `PROMO-${program.code}-${Date.now().toString().slice(-6)}`;
  const dateStr = new Date().toISOString().slice(0, 10);

  const counts = { promoted: 0, promotedWithBacklog: 0, detained: 0, graduated: 0 };
  const records = [];

  evaluations.forEach((ev) => {
    const decision = ev.overrideDecision || ev.autoDecision;
    let newYear = ev.student.currentYear;
    let newSem = ev.student.currentSemester;
    let newStatus = ev.student.enrollmentStatus;

    if (decision === 'GRADUATE_ALUMNI') {
      newStatus = 'ALUMNI';
      counts.graduated += 1;
    } else if (decision === 'PROMOTE' || decision === 'PROMOTE_WITH_BACKLOG') {
      newSem = Number(fromSemester) + 1;
      newYear = Math.min(Number(program.totalYears), Math.ceil(newSem / 2));
      newStatus = 'ACTIVE';
      if (decision === 'PROMOTE') counts.promoted += 1;
      else counts.promotedWithBacklog += 1;
    } else {
      newStatus = 'DETAINED';
      counts.detained += 1;
    }

    records.push({
      studentId: ev.student.studentId,
      studentName: ev.student.fullName,
      prevYear: ev.student.currentYear,
      prevSem: ev.student.currentSemester,
      prevStatus: ev.student.enrollmentStatus,
      newYear,
      newSem,
      newStatus,
      decision,
      overrideReason: ev.overrideReason || ''
    });
  });

  const toSem = Math.min(Number(program.totalSemesters), Number(fromSemester) + 1);
  const toYear = Math.min(Number(program.totalYears), Math.ceil(toSem / 2));

  const logDoc = {
    id: batchId,
    batchId,
    dateStr,
    programId: program.programId,
    programCode: program.code,
    fromYear: Number(fromYear),
    fromSemester: Number(fromSemester),
    toYear,
    toSemester: toSem,
    newSession,
    counts,
    records,
    executedByUid: actor.uid,
    executedByName: actor.fullName,
    rolledBack: false,
    rolledBackAt: '',
    createdAt: adapterMode === 'FIREBASE' ? serverTimestamp() : new Date().toISOString()
  };

  if (adapterMode === 'SANDBOX') {
    records.forEach((rec) => {
      const stu = store.students.find((s) => s.studentId === rec.studentId);
      if (!stu) return;
      stu.currentYear = rec.newYear;
      stu.currentSemester = rec.newSem;
      stu.enrollmentStatus = rec.newStatus;
      stu.academicSession = newSession;
      stu.promotionHistory = [
        ...(stu.promotionHistory || []),
        {
          fromYear: rec.prevYear,
          fromSem: rec.prevSem,
          toYear: rec.newYear,
          toSem: rec.newSem,
          outcome: rec.decision,
          batchId,
          dateStr
        }
      ];
    });
    store.promotionLogs.unshift(logDoc);
    await logAudit(actor, 'EXECUTE_PROMOTION', 'promotionLogs', batchId, `${program.code} (${records.length} students)`);
    notifyStore('students');
    return logDoc;
  }

  // Live Firestore: Chunked writeBatch (max 450 ops per batch to respect Firestore's 500-op ceiling)
  const CHUNK_SIZE = 450;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((rec) => {
      const stuRef = doc(db, 'students', rec.studentId);
      batch.update(stuRef, {
        currentYear: rec.newYear,
        currentSemester: rec.newSem,
        enrollmentStatus: rec.newStatus,
        academicSession: newSession,
        promotionHistory: arrayUnion({
          fromYear: rec.prevYear,
          fromSem: rec.prevSem,
          toYear: rec.newYear,
          toSem: rec.newSem,
          outcome: rec.decision,
          batchId,
          dateStr
        }),
        updatedAt: serverTimestamp()
      });
    });
    if (i === 0) {
      batch.set(doc(db, 'promotionLogs', batchId), logDoc);
    }
    await batch.commit();
  }

  await logAudit(actor, 'EXECUTE_PROMOTION', 'promotionLogs', batchId, `${program.code} (${records.length} students)`);
  return logDoc;
}

export async function rollbackPromotionBatch(batchId, actor) {
  const log = store.promotionLogs.find((l) => l.batchId === batchId || l.id === batchId);
  if (!log) throw new Error('Promotion batch log not found.');
  if (log.rolledBack) throw new Error('This promotion batch was already rolled back.');

  if (adapterMode === 'SANDBOX') {
    (log.records || []).forEach((rec) => {
      const stu = store.students.find((s) => s.studentId === rec.studentId);
      if (!stu) return;
      stu.currentYear = rec.prevYear;
      stu.currentSemester = rec.prevSem;
      stu.enrollmentStatus = rec.prevStatus;
      stu.promotionHistory = (stu.promotionHistory || []).filter((h) => h.batchId !== batchId);
    });
    log.rolledBack = true;
    log.rolledBackAt = new Date().toISOString();
    await logAudit(actor, 'ROLLBACK_PROMOTION', 'promotionLogs', batchId, `Rolled back ${log.records.length} students`);
    notifyStore('students');
    return;
  }

  const CHUNK_SIZE = 450;
  const recs = log.records || [];
  for (let i = 0; i < recs.length; i += CHUNK_SIZE) {
    const chunk = recs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((rec) => {
      batch.update(doc(db, 'students', rec.studentId), {
        currentYear: rec.prevYear,
        currentSemester: rec.prevSem,
        enrollmentStatus: rec.prevStatus,
        updatedAt: serverTimestamp()
      });
    });
    if (i === 0) {
      batch.update(doc(db, 'promotionLogs', batchId), {
        rolledBack: true,
        rolledBackAt: serverTimestamp()
      });
    }
    await batch.commit();
  }
  await logAudit(actor, 'ROLLBACK_PROMOTION', 'promotionLogs', batchId, `Rolled back ${recs.length} students`);
}

// ============================================================================
// Chunked Firestore Demo Seeder & Safe Demo Reset
// ============================================================================
export async function seedDemoDataToFirestore(actor) {
  if (adapterMode === 'SANDBOX') {
    sandboxState = createDemoDataset();
    store = sandboxState;
    notifyStore('seed');
    return { totalDocs: 110 };
  }

  const demo = createDemoDataset();
  const operations = [];

  operations.push({ ref: doc(db, 'settings', 'university'), data: { ...demo.settings.university, updatedAt: serverTimestamp() } });
  operations.push({ ref: doc(db, 'settings', 'features'), data: { ...demo.settings.features, updatedAt: serverTimestamp(), updatedByUid: actor.uid } });

  const collectionMap = [
    ['departments', demo.departments, 'deptId'],
    ['programs', demo.programs, 'programId'],
    ['courses', demo.courses, 'courseId'],
    ['courseEnrollments', demo.courseEnrollments, 'id'],
    ['students', demo.students, 'studentId'],
    ['questions', demo.questions, 'id'],
    ['questionKeys', demo.questionKeys, 'id'],
    ['questionPapers', demo.questionPapers, 'id'],
    ['quizzes', demo.quizzes, 'id'],
    ['quizAttempts', demo.quizAttempts, 'id'],
    ['promotionRules', demo.promotionRules, 'id'],
    ['promotionLogs', demo.promotionLogs, 'id'],
    ['attendance', demo.attendance, 'id'],
    ['marks', demo.marks, 'id'],
    ['reevalRequests', demo.reevalRequests, 'id'],
    ['assignments', demo.assignments, 'id'],
    ['submissions', demo.submissions, 'id'],
    ['fees', demo.fees, 'id'],
    ['libraryBooks', demo.libraryBooks, 'id'],
    ['bookLoans', demo.bookLoans, 'id'],
    ['hostelRooms', demo.hostelRooms, 'id'],
    ['gatepasses', demo.gatepasses, 'id'],
    ['placementDrives', demo.placementDrives, 'id'],
    ['helpdeskTickets', demo.helpdeskTickets, 'id'],
    ['notices', demo.notices, 'id'],
    ['mentorNotes', demo.mentorNotes, 'id'],
    ['classPolls', demo.classPolls, 'id'],
    ['classDoubts', demo.classDoubts, 'id'],
    ['roomBookings', demo.roomBookings, 'id'],
    ['studyResources', demo.studyResources, 'id'],
    ['substitutions', demo.substitutions, 'id'],
    ['approvalChains', demo.approvalChains, 'id'],
    ['campusLive', demo.campusLive, 'id']
  ];

  collectionMap.forEach(([colName, list, idField]) => {
    list.forEach((item) => {
      const id = item[idField];
      operations.push({ ref: doc(db, colName, id), data: { ...item, isDemoSeed: true } });
    });
  });

  // Chunk into batches of 400 writes (well below Firestore's 500-write batch limit)
  for (let i = 0; i < operations.length; i += 400) {
    const batch = writeBatch(db);
    operations.slice(i, i + 400).forEach((op) => batch.set(op.ref, op.data, { merge: true }));
    await batch.commit();
  }

  await logAudit(actor, 'SEED_DEMO_DATA', 'system', 'seed', `Seeded ${operations.length} demo documents`);
  return { totalDocs: operations.length };
}

// ============================================================================
// Smart Campus Atomic Helpers (Room Booking, Live Polls, Approvals, Read Receipts)
// ============================================================================
export async function bookCampusRoomTransaction({ roomName, dateStr, slot, purpose, actor }) {
  const slug = `${roomName}_${dateStr}_${slot}`.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
  if (adapterMode === 'SANDBOX') {
    const clash = store.roomBookings.find((b) => b.id === slug || (b.roomName === roomName && b.dateStr === dateStr && b.slot === slot && b.status === 'CONFIRMED'));
    if (clash) throw new Error(`${roomName} is already booked for ${slot} on ${dateStr} by ${clash.bookedByName}.`);
    const docData = { id: slug, roomName, dateStr, slot, purpose, bookedByUid: actor.uid, bookedByName: actor.fullName, status: 'CONFIRMED', createdAt: new Date().toISOString() };
    store.roomBookings.unshift(docData);
    await logAudit(actor, 'BOOK_ROOM', 'roomBookings', slug, `${roomName} (${dateStr} ${slot})`);
    notifyStore('roomBookings');
    return docData;
  }

  const ref = doc(db, 'roomBookings', slug);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists() && snap.data().status === 'CONFIRMED') {
      throw new Error(`${roomName} is already booked for this slot.`);
    }
    tx.set(ref, { roomName, dateStr, slot, purpose, bookedByUid: actor.uid, bookedByName: actor.fullName, status: 'CONFIRMED', createdAt: serverTimestamp() });
  });
  await logAudit(actor, 'BOOK_ROOM', 'roomBookings', slug, `${roomName} (${dateStr} ${slot})`);
}

export async function votePollTransaction(pollId, optionIndex, actor) {
  const key = String(optionIndex);
  if (adapterMode === 'SANDBOX') {
    const poll = store.classPolls.find((p) => p.id === pollId);
    if (!poll || poll.status !== 'OPEN') throw new Error('Poll is closed.');
    if ((poll.votedUids || []).includes(actor.uid)) throw new Error('You have already voted in this poll.');
    poll.votes = { ...(poll.votes || {}), [key]: Number(poll.votes?.[key] || 0) + 1 };
    poll.votedUids = [...(poll.votedUids || []), actor.uid];
    notifyStore('classPolls');
    return;
  }

  const ref = doc(db, 'classPolls', pollId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Poll not found.');
    const p = snap.data();
    if (p.status !== 'OPEN') throw new Error('Poll is closed.');
    if ((p.votedUids || []).includes(actor.uid)) throw new Error('You have already voted in this poll.');
    const nextVotes = { ...(p.votes || {}), [key]: Number(p.votes?.[key] || 0) + 1 };
    tx.update(ref, { votes: nextVotes, votedUids: arrayUnion(actor.uid) });
  });
}

export async function advanceApprovalChainStep(approvalId, decision, note, actor) {
  const item = store.approvalChains.find((a) => a.id === approvalId);
  if (!item) throw new Error('Approval request not found.');
  const allowed =
    actor?.role === 'ADMIN' ||
    (item.currentStage === 'MENTOR' && actor?.role === 'FACULTY') ||
    (item.currentStage === 'HOD' && actor?.role === 'HOD');
  if (!allowed) throw new Error(`Only ${item.currentStage} or ADMIN can decide this stage.`);
  const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const steps = (item.steps || []).map((st) => ({ ...st }));
  const pendingIdx = steps.findIndex((st) => st.status === 'PENDING');
  if (pendingIdx < 0) return;

  if (decision === 'REJECT') {
    steps[pendingIdx].status = 'REJECTED';
    steps[pendingIdx].actor = actor.fullName;
    steps[pendingIdx].note = note || 'Rejected';
    steps[pendingIdx].time = nowStamp;
    await upsertDocument('approvalChains', approvalId, { steps, status: 'REJECTED', currentStage: 'CLOSED' }, actor, 'REJECT_APPROVAL');
    return;
  }

  steps[pendingIdx].status = 'COMPLETED';
  steps[pendingIdx].actor = actor.fullName;
  steps[pendingIdx].note = note || 'Approved';
  steps[pendingIdx].time = nowStamp;

  let nextStatus = 'APPROVED';
  let nextStage = 'COMPLETED';
  if (pendingIdx + 1 < steps.length) {
    steps[pendingIdx + 1].status = 'PENDING';
    nextStatus = 'IN_PROGRESS';
    nextStage = steps[pendingIdx + 1].stage;
  }
  await upsertDocument('approvalChains', approvalId, { steps, status: nextStatus, currentStage: nextStage }, actor, 'ADVANCE_APPROVAL');
}

export async function cosignGatepassAsParent(passId, consentStatus, note, actor) {
  const payload = {
    parentConsent: consentStatus === 'DECLINED' ? 'DECLINED' : 'APPROVED',
    parentNote: String(note || '').trim(),
    parentConsentedAt: adapterMode === 'FIREBASE' ? serverTimestamp() : new Date().toISOString()
  };
  if (adapterMode === 'SANDBOX') {
    const gp = store.gatepasses.find((g) => g.id === passId);
    if (!gp) throw new Error('Gatepass not found.');
    Object.assign(gp, payload);
    notifyStore('gatepasses');
    return;
  }
  await updateDoc(doc(db, 'gatepasses', passId), payload);
}

export async function allocateHostelRoomTransaction(roomId, studentId, actor) {
  if (adapterMode === 'SANDBOX') {
    const room = store.hostelRooms.find((r) => r.id === roomId);
    const st = store.students.find((x) => x.studentId === studentId);
    if (!room) throw new Error('Hostel room not found.');
    if (!st) throw new Error(`Student ${studentId} not found.`);
    const occ = room.occupantStudentIds || [];
    if (occ.includes(studentId)) throw new Error(`${st.fullName} is already in ${room.roomNo}.`);
    if (occ.length >= Number(room.capacity || 2)) throw new Error(`Room ${room.roomNo} is already full.`);
    room.occupantStudentIds = [...occ, studentId];
    room.status = room.occupantStudentIds.length >= room.capacity ? 'FULL' : 'AVAILABLE';
    st.hostelRoom = room.roomNo;
    await logAudit(actor, 'ALLOCATE_HOSTEL', 'hostelRooms', roomId, `Allocated ${studentId} to ${room.roomNo}`);
    notifyStore('hostelRooms');
    return;
  }

  const roomRef = doc(db, 'hostelRooms', roomId);
  const stuRef = doc(db, 'students', studentId);
  await runTransaction(db, async (tx) => {
    const rSnap = await tx.get(roomRef);
    const sSnap = await tx.get(stuRef);
    if (!rSnap.exists()) throw new Error('Hostel room not found.');
    if (!sSnap.exists()) throw new Error(`Student ${studentId} not found.`);
    const room = rSnap.data();
    const occ = room.occupantStudentIds || [];
    if (occ.includes(studentId)) throw new Error('Student is already assigned to this room.');
    if (occ.length >= Number(room.capacity || 2)) throw new Error('Hostel room is already at full capacity.');
    const nextOcc = [...occ, studentId];
    tx.update(roomRef, {
      occupantStudentIds: nextOcc,
      status: nextOcc.length >= Number(room.capacity || 2) ? 'FULL' : 'AVAILABLE'
    });
    tx.update(stuRef, { hostelRoom: room.roomNo, updatedAt: serverTimestamp() });
  });
  await logAudit(actor, 'ALLOCATE_HOSTEL', 'hostelRooms', roomId, `Allocated ${studentId} to room ${roomId}`);
}

export async function handoverDepartmentHod(deptId, newHodUid, note, actor) {
  if (actor?.role !== 'ADMIN') throw new Error('Only Admin can perform HOD handover.');
  const dept = store.departments.find((d) => d.deptId === deptId || d.id === deptId);
  const newHod = store.users.find((u) => u.uid === newHodUid || u.id === newHodUid);
  if (!dept) throw new Error('Department not found.');
  if (!newHod) throw new Error('Selected faculty user not found.');
  if (newHod.role === 'STUDENT' || newHod.role === 'PARENT') {
    throw new Error('Only staff or faculty accounts can be appointed as HOD.');
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const prevHodUid = dept.hodUid || '';
  const prevHod = prevHodUid ? store.users.find((u) => u.uid === prevHodUid || u.id === prevHodUid) : null;

  const history = [...(dept.hodHistory || [])];
  if (dept.hodName && prevHodUid !== newHod.uid) {
    history.unshift({
      hodUid: prevHodUid,
      hodName: dept.hodName,
      fromDate: dept.hodAssignedAt || 'Previous Term',
      toDate: todayStr,
      note: String(note || 'Department HOD handover').trim()
    });
  }

  if (adapterMode === 'SANDBOX') {
    if (prevHod && prevHod.uid !== newHod.uid && prevHod.role === 'HOD') {
      prevHod.role = 'FACULTY';
      prevHod.designation = `Professor, ${dept.code}`;
    }
    if (newHod.role !== 'ADMIN') {
      newHod.role = 'HOD';
      newHod.departmentId = dept.deptId;
      newHod.designation = `Professor & HOD, ${dept.name}`;
    }
    dept.hodUid = newHod.uid;
    dept.hodName = newHod.fullName;
    dept.hodAssignedAt = todayStr;
    dept.hodHistory = history;
    await logAudit(actor, 'HOD_HANDOVER', 'departments', dept.deptId, `${dept.code}: ${prevHod?.fullName || 'Unassigned'} -> ${newHod.fullName}`);
    notifyStore('departments');
    return { dept, newHod, prevHod };
  }

  const batch = writeBatch(db);
  if (prevHod && prevHod.uid !== newHod.uid && prevHod.role === 'HOD') {
    batch.update(doc(db, 'users', prevHod.uid), {
      role: 'FACULTY',
      designation: `Professor, ${dept.code}`,
      updatedAt: serverTimestamp()
    });
  }
  if (newHod.role !== 'ADMIN') {
    batch.update(doc(db, 'users', newHod.uid), {
      role: 'HOD',
      departmentId: dept.deptId,
      designation: `Professor & HOD, ${dept.name}`,
      updatedAt: serverTimestamp()
    });
  }
  batch.update(doc(db, 'departments', dept.deptId), {
    hodUid: newHod.uid,
    hodName: newHod.fullName,
    hodAssignedAt: todayStr,
    hodHistory: history,
    updatedAt: serverTimestamp()
  });
  await batch.commit();
  await logAudit(actor, 'HOD_HANDOVER', 'departments', dept.deptId, `${dept.code}: ${prevHod?.fullName || 'Unassigned'} -> ${newHod.fullName}`);
  return { dept, newHod, prevHod };
}

export async function assignStudentsToCourseBatch(courseId, studentIds, enrollmentType = 'CORE', sectionOverride = '', actor) {
  const course = store.courses.find((c) => c.courseId === courseId || c.id === courseId);
  if (!course) throw new Error('Course not found.');
  const uniqueIds = [...new Set((studentIds || []).filter(Boolean))];
  if (!uniqueIds.length) return { assigned: 0 };

  const records = uniqueIds
    .map((sid) => store.students.find((st) => st.studentId === sid))
    .filter(Boolean)
    .map((st) => ({
      id: `${course.courseId}_${st.studentId}`,
      courseId: course.courseId,
      courseCode: course.code,
      courseTitle: course.title,
      deptId: course.deptId,
      programId: course.programId,
      semester: course.semester,
      section: sectionOverride || st.section || 'A',
      studentId: st.studentId,
      studentName: st.fullName,
      rollNo: st.rollNo,
      facultyUid: course.facultyUid || '',
      facultyName: course.facultyName || '',
      enrollmentType,
      academicSession: st.academicSession || store.settings.university.currentSession || '2026 to 2027',
      assignedByUid: actor?.uid || ''
    }));

  if (!records.length) return { assigned: 0 };

  if (adapterMode === 'SANDBOX') {
    const nowIso = new Date().toISOString();
    records.forEach((rec) => {
      const idx = store.courseEnrollments.findIndex((e) => e.id === rec.id);
      if (idx >= 0) store.courseEnrollments[idx] = { ...store.courseEnrollments[idx], ...rec };
      else store.courseEnrollments.push({ ...rec, createdAt: nowIso });
    });
    const totalForCourse = store.courseEnrollments.filter((e) => e.courseId === course.courseId).length;
    course.enrolledCount = totalForCourse;
    await logAudit(actor, 'BULK_ASSIGN_COURSE', 'courseEnrollments', course.courseId, `Assigned ${records.length} student(s) to ${course.code} (${enrollmentType})`);
    notifyStore('courseEnrollments');
    return { assigned: records.length, totalForCourse };
  }

  const CHUNK_SIZE = 450;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((rec) => {
      batch.set(doc(db, 'courseEnrollments', rec.id), { ...rec, createdAt: serverTimestamp() }, { merge: true });
    });
    await batch.commit();
  }
  const existingForCourse = new Set(store.courseEnrollments.filter((e) => e.courseId === course.courseId).map((e) => e.id));
  records.forEach((r) => existingForCourse.add(r.id));
  await updateDoc(doc(db, 'courses', course.courseId), { enrolledCount: existingForCourse.size, updatedAt: serverTimestamp() });
  await logAudit(actor, 'BULK_ASSIGN_COURSE', 'courseEnrollments', course.courseId, `Assigned ${records.length} student(s) to ${course.code} (${enrollmentType})`);
  return { assigned: records.length, totalForCourse: existingForCourse.size };
}

export async function removeStudentFromCourse(enrollmentId, courseId, actor) {
  if (adapterMode === 'SANDBOX') {
    store.courseEnrollments = store.courseEnrollments.filter((e) => e.id !== enrollmentId);
    const course = store.courses.find((c) => c.courseId === courseId || c.id === courseId);
    if (course) {
      course.enrolledCount = store.courseEnrollments.filter((e) => e.courseId === course.courseId).length;
    }
    await logAudit(actor, 'REMOVE_COURSE_ENROLLMENT', 'courseEnrollments', enrollmentId, `Removed subject assignment from ${courseId}`);
    notifyStore('courseEnrollments');
    return;
  }

  await deleteDoc(doc(db, 'courseEnrollments', enrollmentId));
  const remCount = Math.max(0, store.courseEnrollments.filter((e) => e.courseId === courseId && e.id !== enrollmentId).length);
  await updateDoc(doc(db, 'courses', courseId), { enrolledCount: remCount, updatedAt: serverTimestamp() });
  await logAudit(actor, 'REMOVE_COURSE_ENROLLMENT', 'courseEnrollments', enrollmentId, `Removed subject assignment from ${courseId}`);
}

export async function markNoticeRead(noticeId, actor) {
  const notice = store.notices.find((n) => n.id === noticeId);
  if (!notice) return;
  const existing = notice.readByUids || [];
  if (existing.includes(actor.uid)) return;
  if (adapterMode === 'SANDBOX') {
    notice.readByUids = [...existing, actor.uid];
    notifyStore('notices');
    return;
  }
  await updateDoc(doc(db, 'notices', noticeId), { readByUids: arrayUnion(actor.uid) });
}

export async function clearDemoData(actor) {
  if (adapterMode === 'SANDBOX') {
    sandboxState = createDemoDataset();
    store = sandboxState;
    notifyStore('clear');
    return { deleted: 0, message: 'Sandbox memory reset to fresh demo state.' };
  }

  const colsToClean = [
    'departments', 'programs', 'courses', 'courseEnrollments', 'students', 'questions', 'questionKeys',
    'questionPapers', 'quizzes', 'quizAttempts', 'promotionRules', 'attendance',
    'marks', 'reevalRequests', 'assignments', 'submissions', 'libraryBooks',
    'bookLoans', 'hostelRooms', 'gatepasses', 'placementDrives', 'helpdeskTickets',
    'notices', 'mentorNotes', 'classPolls', 'classDoubts', 'roomBookings',
    'studyResources', 'substitutions', 'approvalChains', 'campusLive'
  ];

  let deleted = 0;
  for (const colName of colsToClean) {
    const snap = await getDocs(query(collection(db, colName), where('isDemoSeed', '==', true), limit(400)));
    if (snap.empty) continue;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => {
      batch.delete(d.ref);
      deleted += 1;
    });
    await batch.commit();
  }

  await logAudit(actor, 'CLEAR_DEMO_DATA', 'system', 'cleanup', `Deleted ${deleted} seeded demo documents`);
  return { deleted, message: `Cleared ${deleted} seeded demo documents (immutable fees, promotionLogs & auditLogs preserved).` };
}
