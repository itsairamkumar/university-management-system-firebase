/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Modular UI Controller (app.js)
 * Zero-build Vanilla JS (ES Modules) SPA with:
 * - Role- & Feature-aware Router + Hash Deep-Linking
 * - Custom PWA Install Prompt (`beforeinstallprompt` + 7-day dismiss + iOS guide)
 * - User-Triggered Browser Notifications (`swRegistration.showNotification` + Toast fallback)
 * - Question Bank Studio + Separated Answer Keys + Blueprint A4 Paper Generator
 * - Timed Online Quiz Builder & Student Runner + Batch Auto-Grader + Internal Marks Sync
 * - Bulk Promotion Wizard (Dry-Run + Overrides + Chunked writeBatch + 1-Click Rollback)
 * - Rotating 45s QR Attendance, CBCS Electives, Assignments, Marks/SGPA, Fees/UPI QR,
 *   Hall Tickets/Bonafide, Campus Ops (Library/Hostel/Helpdesk), Placements & Feature Store
 */

import { isFirebaseConfigured } from '../firebase/firebase-config.js';
import {
  FEATURE_MODULES,
  TIER_PRESETS,
  isFeatureEnabled,
  applyFeatureToggle,
  getTierBadgeMeta,
  getFeatureForRoute
} from './featureFlags.js';
import { DEMO_ROLE_PROFILES, DEMO_PASSWORD } from './demo-data.js';
import {
  initAuthListener,
  enterSandboxRole,
  signInWithEmail,
  registerStudentAccount,
  sendPasswordReset,
  signOutUser,
  provisionDemoRoleAccounts,
  createManagedUser,
  isSandboxMode
} from './auth.js';
import {
  initDataLayer,
  subscribeStore,
  getStore,
  setNotificationHandler,
  getActiveListenerCount,
  getActiveListenerKeys,
  unsubscribeAllListeners,
  upsertDocument,
  deleteDocument,
  updateFeatureFlags,
  updateUniversitySettings,
  updateNotificationPrefs,
  saveQuestionWithKey,
  gradeQuizSubmissionsBatch,
  syncQuizToInternalMarksBatch,
  collectFeeTransaction,
  enrollElectiveTransaction,
  issueBookTransaction,
  returnBookTransaction,
  startRotatingQrSession,
  checkInRotatingQrTransaction,
  executeBatchPromotion,
  rollbackPromotionBatch,
  seedDemoDataToFirestore,
  clearDemoData,
  computeCbcsGrade,
  recalculateStudentSandboxStats,
  markNoticeRead,
  cosignGatepassAsParent,
  allocateHostelRoomTransaction,
  handoverDepartmentHod,
  assignStudentsToCourseBatch,
  removeStudentFromCourse,
  logAudit
} from './db.js';
import {
  seededShuffle,
  computeEarlyWarningList,
  renderSmartClassroomView,
  renderSmartCampusHubView,
  openParentDigestModal,
  openSkillPassportModal,
  openZigZagSeatingModal,
  openInstallmentSchedulerModal
} from './future-modules.js';

// ============================================================================
// Global App State
// ============================================================================
const appState = {
  user: null,
  mode: 'SANDBOX',
  route: 'dashboard',
  openNavGroup: 'Academics',
  searchQuery: '',
  selectedTableRowId: 'UNI-2025-001',
  selectedCalDay: 24,
  campusOpsTab: 'library',
  // Question Bank filters
  qbFilterCourse: 'ALL',
  qbFilterType: 'ALL',
  qbFilterStatus: 'ALL',
  courseDeptFilter: 'ALL',
  courseFacultyOnly: false,
  // Paper Builder working state
  paperDraft: {
    courseId: 'CS301',
    title: 'CS301 Data Structures End Semester Examination',
    examType: 'END_SEM',
    durationMins: 120,
    instructions: 'Answer all sections neatly. Draw diagrams where applicable.',
    selectedIds: ['Q-CS301-01', 'Q-CS301-02', 'Q-CS301-03', 'Q-CS301-07', 'Q-CS301-08', 'Q-CS301-10']
  },
  // Active Student Quiz Runner state
  activeQuizRunner: null,
  // Promotion Wizard dry-run state
  promoFilter: {
    programId: 'PROG-BTECH-CSE',
    year: 2,
    semester: 3,
    newSession: '2027 to 2028'
  },
  promoDryRun: null,
  // Active Rotating QR Session timer
  activeQrInterval: null,
  activeQrSession: null,
  // PWA & Notifications
  deferredInstallPrompt: null,
  swRegistration: null,
  isInstalled: false,
  alertsEnabled: false
};

// ============================================================================
// Utility Helpers (XSS Escaping, Formatting, Deterministic Inline SVG QR, CSV)
// ============================================================================
function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Security helper: allows only safe http/https URLs in anchor tags to block javascript: XSS.
 */
function sanitizeUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch { /* invalid URL */ }
  return '#';
}

function getTimeGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function cleanupQuizRunner() {
  if (!appState.activeQuizRunner) return;
  clearInterval(appState.activeQuizRunner.timerId);
  if (appState.activeQuizRunner.visHandler) {
    document.removeEventListener('visibilitychange', appState.activeQuizRunner.visHandler);
  }
  appState.activeQuizRunner = null;
}

function initials(name = 'UP') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter((p) => !/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)$/i.test(p));
  return (parts.length ? parts : ['U', 'P'])
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function fmtINR(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN');
}

/**
 * Generates a crisp, scannable-style deterministic inline SVG QR matrix (Zero Storage / Zero CDN).
 */
function generateSvgQr(payloadText, size = 120) {
  const str = String(payloadText || 'UNIPULSE');
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells = 21;
  const cellSize = size / cells;
  let rects = '';

  const drawFinder = (ox, oy) => {
    rects += `<rect x="${ox * cellSize}" y="${oy * cellSize}" width="${7 * cellSize}" height="${7 * cellSize}" fill="#0F172A" rx="2"/>`;
    rects += `<rect x="${(ox + 1) * cellSize}" y="${(oy + 1) * cellSize}" width="${5 * cellSize}" height="${5 * cellSize}" fill="#FFFFFF"/>`;
    rects += `<rect x="${(ox + 2) * cellSize}" y="${(oy + 2) * cellSize}" width="${3 * cellSize}" height="${3 * cellSize}" fill="#1D63ED" rx="1"/>`;
  };
  drawFinder(0, 0);
  drawFinder(cells - 7, 0);
  drawFinder(0, cells - 7);

  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const inFinder =
        (x < 8 && y < 8) || (x >= cells - 8 && y < 8) || (x < 8 && y >= cells - 8);
      if (inFinder) continue;
      const bit = ((hash >>> ((x * 7 + y * 13) % 24)) ^ (str.charCodeAt((x + y) % str.length) || 1)) & 1;
      if (bit) {
        rects += `<rect x="${(x * cellSize).toFixed(1)}" y="${(y * cellSize).toFixed(1)}" width="${cellSize.toFixed(1)}" height="${cellSize.toFixed(1)}" fill="#0F172A"/>`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR Code for ${esc(str)}" style="background:#fff;border-radius:8px;padding:4px;border:1px solid #E2E8F0;">${rects}</svg>`;
}

function sanitizeDocId(raw) {
  const clean = String(raw || '').trim();
  return /^[A-Za-z0-9_-]{2,40}$/.test(clean) ? clean : '';
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (c) => {
    let val = String(c ?? '');
    // Neutralize CSV Formula Injection (CWE-1236) in Excel / Google Sheets
    if (/^[=+\-@\t\r]/.test(val)) val = "'" + val;
    return `"${val.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Exported ${filename}`, 'success');
}

// ============================================================================
// Toast & Native Dialog Modal Engine
// ============================================================================
function showToast(message, type = 'info', title = '') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  // Cap visible toast stack to 2 items so notifications never cover mobile screens
  while (container.children.length >= 2) {
    container.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = `toast-item toast-${type}`;
  el.innerHTML = `
    <div class="flex-1 min-w-0">
      ${title ? `<div class="font-bold text-xs mb-0.5">${esc(title)}</div>` : ''}
      <div class="text-xs leading-snug text-slate-100">${esc(message)}</div>
    </div>
    <button type="button" class="text-slate-400 hover:text-slate-700 text-xs font-bold ml-1" aria-label="Dismiss">Close</button>
  `;
  el.querySelector('button').addEventListener('click', () => el.remove());
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function openModal(title, bodyHtml, { large = false, footerHtml = '', onOpen = null } = {}) {
  const dialog = document.getElementById('app-modal');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  const footerEl = document.getElementById('modal-footer');
  if (!dialog) return;

  dialog.classList.toggle('modal-lg', large);
  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHtml;

  if (footerHtml) {
    footerEl.innerHTML = footerHtml;
    footerEl.classList.remove('hidden');
  } else {
    footerEl.innerHTML = '';
    footerEl.classList.add('hidden');
  }

  if (dialog.open) dialog.close();
  dialog.showModal();
  if (onOpen) onOpen(dialog, bodyEl, footerEl);
}

function closeModal() {
  const dialog = document.getElementById('app-modal');
  if (dialog && dialog.open) dialog.close();
}

// ============================================================================
// Print Engine (Activates ONLY the requested print template cleanly)
// ============================================================================
function triggerPrint(templateId, htmlContent) {
  document.querySelectorAll('#print-root .print-sheet').forEach((sec) => {
    sec.classList.remove('active-print');
    sec.innerHTML = '';
  });
  const target = document.getElementById(templateId);
  if (!target) return;
  target.innerHTML = htmlContent;
  target.classList.add('active-print');
  setTimeout(() => window.print(), 120);
}

// ============================================================================
// PWA Install Prompt & Service Worker Controller
// ============================================================================
const INSTALL_DISMISS_KEY = 'unipulse_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isIosSafari() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

function checkStandaloneInstalled() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function updateInstallUiVisibility() {
  appState.isInstalled = checkStandaloneInstalled();
  const banner = document.getElementById('pwa-install-banner');
  const sidebarBtn = document.getElementById('btn-sidebar-install');
  if (!banner || !sidebarBtn) return;

  if (appState.isInstalled) {
    banner.classList.add('hidden');
    sidebarBtn.classList.add('hidden');
    return;
  }

  const canOfferInstall = Boolean(appState.deferredInstallPrompt) || isIosSafari();
  // Always keep subtle sidebar install button visible when not installed
  sidebarBtn.classList.remove('hidden');

  const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || 0);
  const inCooldown = dismissedAt && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;

  if (canOfferInstall && !inCooldown && appState.user) {
    banner.classList.remove('hidden');
    banner.classList.add('flex');
  } else {
    banner.classList.add('hidden');
    banner.classList.remove('flex');
  }
}

async function handleInstallAppClick() {
  if (appState.isInstalled) return;
  if (appState.deferredInstallPrompt) {
    appState.deferredInstallPrompt.prompt();
    const { outcome } = await appState.deferredInstallPrompt.userChoice;
    appState.deferredInstallPrompt = null;
    if (outcome === 'accepted') {
      showToast('UniPulse is installing on your device.', 'success');
    }
    updateInstallUiVisibility();
  } else if (isIosSafari()) {
    document.getElementById('ios-install-modal')?.showModal();
  } else {
    showToast('Use your browser address bar "Install App" icon (requires HTTPS or localhost).', 'info', 'Install UniPulse PWA');
  }
}

function initPwaAndServiceWorker() {
  appState.isInstalled = checkStandaloneInstalled();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    appState.deferredInstallPrompt = e;
    updateInstallUiVisibility();
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    appState.isInstalled = true;
    updateInstallUiVisibility();
    showToast('UniPulse installed successfully.', 'success');
  });

  document.getElementById('btn-banner-install')?.addEventListener('click', handleInstallAppClick);
  document.getElementById('btn-sidebar-install')?.addEventListener('click', handleInstallAppClick);
  document.getElementById('btn-banner-dismiss')?.addEventListener('click', () => {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    document.getElementById('pwa-install-banner')?.classList.add('hidden');
  });
  document.getElementById('ios-modal-close')?.addEventListener('click', () => {
    document.getElementById('ios-install-modal')?.close();
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        appState.swRegistration = reg;
      })
      .catch((err) => console.warn('SW registration skipped:', err.message));

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'UNIPULSE_NAVIGATE' && event.data.hash) {
        window.location.hash = event.data.hash;
      }
    });
  }
}

// ============================================================================
// Live Browser Notification Engine (User-Triggered Only ,  Zero Load Spam)
// ============================================================================
const ALERT_PREFS_KEY = 'unipulse_alert_prefs';

function loadAlertPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(ALERT_PREFS_KEY) || 'null');
    if (saved) return saved;
  } catch { /* noop */ }
  return { enabled: false, quizzes: true, notices: true, attendance: true, approvals: true };
}

function saveAlertPrefsLocal(prefs) {
  localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(prefs));
  appState.alertsEnabled = Boolean(prefs.enabled);
  updateAlertsToggleUi();
}

function updateAlertsToggleUi() {
  const dot = document.getElementById('alerts-dot');
  const label = document.getElementById('alerts-label');
  if (!dot || !label) return;
  const active = appState.alertsEnabled && (!('Notification' in window) || Notification.permission !== 'denied');
  dot.className = active ? 'alert-indicator-dot' : 'w-2 h-2 rounded-full bg-slate-300 inline-block';
  label.textContent = active ? 'Alerts On' : 'Enable Alerts';
}

async function toggleAlertsFromUserClick() {
  const prefs = loadAlertPrefs();
  if (prefs.enabled) {
    prefs.enabled = false;
    saveAlertPrefsLocal(prefs);
    if (appState.user) await updateNotificationPrefs(appState.user.uid, prefs).catch(() => {});
    showToast('Live browser alerts paused. On screen notifications remain active.', 'info');
    return;
  }

  if ('Notification' in window) {
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('Browser notification permission was not granted. On screen alerts remain active.', 'warning');
      }
    } else if (Notification.permission === 'denied') {
      showToast('Browser notifications are blocked in site settings. Falling back to on screen alerts.', 'warning');
    }
  }

  prefs.enabled = true;
  saveAlertPrefsLocal(prefs);
  if (appState.user) await updateNotificationPrefs(appState.user.uid, prefs).catch(() => {});
  dispatchCampusNotification({
    category: 'notices',
    title: 'UniPulse Alerts Enabled',
    body: 'You will now receive live updates for quizzes, attendance, notices, and approvals.',
    url: './#dashboard'
  });
}

async function dispatchCampusNotification({ category = 'notices', title, body, url = './#dashboard' }) {
  const prefs = loadAlertPrefs();
  if (!prefs.enabled || (category && prefs[category] === false)) {
    showToast(body, 'info', title);
    return;
  }

  const canUseBrowserNotif = 'Notification' in window && Notification.permission === 'granted';
  if (canUseBrowserNotif && appState.swRegistration && appState.swRegistration.showNotification) {
    try {
      await appState.swRegistration.showNotification(title, {
        body,
        tag: `unipulse-${category}`,
        renotify: true,
        data: { url }
      });
      return;
    } catch { /* fallback below */ }
  } else if (canUseBrowserNotif) {
    try {
      new Notification(title, { body });
      return;
    } catch { /* fallback below */ }
  }

  showToast(body, 'info', title);
}

setNotificationHandler((payload) => dispatchCampusNotification(payload));

// ============================================================================
// Sidebar Navigation Definition (Grouped into 4 Clean Sections)
// ============================================================================
const ROUTE_SEO_META = {
  dashboard: { title: 'Dashboard | UniPulse University ERP', desc: 'Overview of enrolled students, attendance alerts, active quizzes, fee collections, and daily university schedules.' },
  students: { title: 'Students Directory & Early Warning Radar | UniPulse ERP', desc: 'Search student records, track attendance risk alerts, share parent digests, and print ID cards and transcripts.' },
  courses: { title: 'Departments, Programs & CBCS Courses | UniPulse ERP', desc: 'Browse university academic departments, degree programs, credit structures, and course faculty assignments.' },
  attendance: { title: 'Classroom Attendance & Rotating QR | UniPulse ERP', desc: 'Launch 45 second rotating classroom QR attendance sessions, record manual attendance, and monitor shortage alerts.' },
  electives: { title: 'CBCS Elective Registration | UniPulse ERP', desc: 'Register for elective courses with live seat availability tracking and automatic capacity protection.' },
  promotion: { title: 'Year & Semester Promotion Wizard | UniPulse ERP', desc: 'Evaluate cohort promotion eligibility, review Registrar overrides, commit bulk promotions, and roll back safely.' },
  'question-bank': { title: 'Question Bank Studio | UniPulse ERP', desc: 'Author, tag, and review exam questions across Bloom levels with protected faculty answer keys.' },
  'paper-builder': { title: 'A4 Exam Paper & Shuffled Set Builder | UniPulse ERP', desc: 'Build exam blueprints, generate shuffled Set A, Set B, and Set C papers, and print matching marking keys.' },
  quizzes: { title: 'Timed Online Quizzes & Grading | UniPulse ERP', desc: 'Publish timed student quizzes, run automated grading from private keys, and sync scores to internal marks.' },
  assignments: { title: 'Assignments Hub & Rubric Grading | UniPulse ERP', desc: 'Assign coursework, collect GitHub or Drive submission links with deadline tracking, and grade with rubrics.' },
  marks: { title: 'Marks, CBCS SGPA & Backlogs | UniPulse ERP', desc: 'Record internal and external marks, calculate 10 point CBCS grades and CGPA, and review evaluation requests.' },
  'hall-tickets': { title: 'Exam Hall Tickets, Seating & Bonafide | UniPulse ERP', desc: 'Verify fee and attendance clearance to issue A4 admit cards, alternating room seating plans, and bonafide certificates.' },
  fees: { title: 'Fee Ledger, Installments & UPI QR | UniPulse ERP', desc: 'Collect tuition payments, schedule installments with automatic late fee calculation, and generate UPI payment QR codes.' },
  'campus-ops': { title: 'Library, Hostel & Student Helpdesk | UniPulse ERP', desc: 'Manage library book circulation and fines, hostel room occupancy, leave gatepasses, and campus support tickets.' },
  'smart-classroom': { title: 'Smart Classroom Polls, Doubts & Study Vault | UniPulse ERP', desc: 'Run live classroom MCQ polls, answer student doubts, and share verified notes and past exam paper links.' },
  'smart-campus': { title: 'Smart Campus Hub | UniPulse ERP', desc: 'Book campus labs and seminar halls, find available substitute faculty, track canteen tokens, and manage approvals.' },
  placements: { title: 'Placement Drives, Skill Passport & Alumni | UniPulse ERP', desc: 'Match eligible final year students and alumni to campus drives and view verified placement readiness passports.' },
  notices: { title: 'Campus Notices & Emergency Broadcasts | UniPulse ERP', desc: 'Publish pinned circulars, urgent campus broadcasts, and track read receipts across students and faculty.' },
  'feature-store': { title: 'Feature Store & Campus Plans | UniPulse ERP', desc: 'Switch between Starter, Growth, and Pro university ERP tiers or toggle individual campus modules live.' },
  settings: { title: 'Settings, Alerts & User Directory | UniPulse ERP', desc: 'Manage alert preferences, academic policies, user accounts, student ID linking, and immutable audit logs.' }
};

function updatePageSeo(routeId) {
  const meta = ROUTE_SEO_META[routeId] || ROUTE_SEO_META.dashboard;
  document.title = meta.title;
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl) descEl.setAttribute('content', meta.desc);
}

const NAV_GROUPS = [
  {
    group: 'Academics',
    items: [
      { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', roles: ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: null, icon: 'grid' },
      { id: 'students', label: 'Students Directory', shortLabel: 'Students', roles: ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS'], feature: null, icon: 'users' },
      { id: 'courses', label: 'Departments & Courses', shortLabel: 'Courses', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'], feature: null, icon: 'book' },
      { id: 'attendance', label: 'Attendance & QR', shortLabel: 'Attendance', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'], feature: null, icon: 'qr' },
      { id: 'electives', label: 'CBCS Electives', shortLabel: 'Electives', roles: ['ADMIN', 'HOD', 'STUDENT'], feature: 'electivesPortal', icon: 'layers' },
      { id: 'promotion', label: 'Promotion Wizard', shortLabel: 'Promotion', roles: ['ADMIN', 'HOD'], feature: 'promotionEngine', icon: 'trending' }
    ]
  },
  {
    group: 'Exams & Quizzes',
    items: [
      { id: 'question-bank', label: 'Question Bank', shortLabel: 'Questions', roles: ['ADMIN', 'HOD', 'FACULTY'], feature: 'questionBank', icon: 'database' },
      { id: 'paper-builder', label: 'Exam Paper Builder', shortLabel: 'Papers', roles: ['ADMIN', 'HOD', 'FACULTY'], feature: 'questionBank', icon: 'file' },
      { id: 'quizzes', label: 'Online Quizzes', shortLabel: 'Quizzes', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'], feature: 'onlineQuizzes', icon: 'clock' },
      { id: 'assignments', label: 'Assignments Hub', shortLabel: 'Assignments', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'], feature: 'assignmentsHub', icon: 'link' },
      { id: 'marks', label: 'Marks & SGPA', shortLabel: 'Marks', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT', 'PARENT'], feature: null, icon: 'award' },
      { id: 'hall-tickets', label: 'Hall Tickets & Bonafide', shortLabel: 'Admit Cards', roles: ['ADMIN', 'HOD', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: 'hallTicketBonafide', icon: 'ticket' }
    ]
  },
  {
    group: 'Campus & Finance',
    items: [
      { id: 'fees', label: 'Fees & UPI QR', shortLabel: 'Fees', roles: ['ADMIN', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: null, icon: 'wallet' },
      { id: 'campus-ops', label: 'Library, Hostel & Desk', shortLabel: 'Campus Ops', roles: ['ADMIN', 'HOD', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: 'campusOps', icon: 'building' },
      { id: 'smart-classroom', label: 'Smart Classroom & Vault', shortLabel: 'Classroom', roles: ['ADMIN', 'HOD', 'FACULTY', 'STUDENT'], feature: 'smartCampus', icon: 'layers' },
      { id: 'smart-campus', label: 'Smart Campus Hub', shortLabel: 'Campus Hub', roles: ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: 'smartCampus', icon: 'building' },
      { id: 'placements', label: 'Placements & Alumni', shortLabel: 'Placements', roles: ['ADMIN', 'HOD', 'STUDENT', 'PARENT'], feature: 'placementCell', icon: 'briefcase' },
      { id: 'notices', label: 'Campus Notices', shortLabel: 'Notices', roles: ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: null, icon: 'bell' }
    ]
  },
  {
    group: 'Administration',
    items: [
      { id: 'feature-store', label: 'Feature Store', shortLabel: 'Features', roles: ['ADMIN'], feature: null, icon: 'sliders' },
      { id: 'settings', label: 'Users & Settings', shortLabel: 'Settings', roles: ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'], feature: null, icon: 'settings' }
    ]
  }
];

function navIconSvg(name) {
  const paths = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zm4 4h3v3h-3zm-4 2h2"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    trending: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    award: '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
    ticket: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
    wallet: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M16 12h4"/>',
    building: '<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.grid}</svg>`;
}

// ============================================================================
// Scoped Helpers for Active Role
// ============================================================================
function getVisibleStudents() {
  const s = getStore();
  const u = appState.user;
  if (!u) return [];
  if (u.role === 'STUDENT' || u.role === 'PARENT') {
    return s.students.filter((st) => st.studentId === u.linkedStudentId);
  }
  if (u.role === 'HOD' && u.departmentId && u.departmentId !== 'ALL') {
    return s.students.filter((st) => st.deptId === u.departmentId);
  }
  return s.students;
}

function getCurrentStudentRecord() {
  const s = getStore();
  if (!appState.user?.linkedStudentId) return null;
  return s.students.find((st) => st.studentId === appState.user.linkedStudentId) || null;
}

function isRouteAllowedForUser(routeId, user, features) {
  if (!user) return false;
  const allItems = NAV_GROUPS.flatMap((g) => g.items);
  const item = allItems.find((it) => it.id === routeId);
  if (!item) return false;
  if (!item.roles.includes(user.role)) return false;
  if (item.feature && !isFeatureEnabled(item.feature, features)) return false;
  return true;
}

function navigateTo(routeId) {
  const s = getStore();
  if (!isRouteAllowedForUser(routeId, appState.user, s.settings.features)) {
    const featureFlag = getFeatureForRoute(routeId);
    if (featureFlag && !isFeatureEnabled(featureFlag, s.settings.features)) {
      showToast('This module is turned off in your current plan.', 'warning');
    } else {
      showToast('You do not have permission to open that section.', 'warning');
    }
    routeId = 'dashboard';
  }
  appState.route = routeId;
  // Auto-open the parent accordion group ONLY when navigating to a new route
  if (routeId !== 'dashboard') {
    const ownerGrp = NAV_GROUPS.find((g) => g.items.some((it) => it.id === routeId));
    if (ownerGrp) appState.openNavGroup = ownerGrp.group;
  }
  if (window.location.hash !== `#${routeId}`) {
    window.location.hash = `#${routeId}`;
  }
  document.body.classList.remove('mobile-nav-open');
  renderAll();
}

// ============================================================================
// Render Shell: Sidebar, Sandbox Switcher, Right Contextual Panel
// ============================================================================
function renderSidebarAndChrome() {
  const s = getStore();
  const u = appState.user;
  if (!u) return;

  const features = s.settings.features;
  const tierMeta = getTierBadgeMeta(features.tierPreset);

  // Footer status & user card
  const tierEl = document.getElementById('footer-tier-badge');
  if (tierEl) {
    tierEl.textContent = `${features.tierPreset.charAt(0) + features.tierPreset.slice(1).toLowerCase()} plan`;
  }
  const connEl = document.getElementById('footer-conn-badge');
  if (connEl) {
    connEl.textContent = appState.mode === 'FIREBASE' ? 'Live Firestore' : 'Local demo';
  }
  const sessEl = document.getElementById('sidebar-session-label');
  if (sessEl) sessEl.textContent = s.settings.university.currentSession || '2026 to 2027';

  const sbName = document.getElementById('sb-user-name');
  const sbRole = document.getElementById('sb-user-role');
  const sbAvatar = document.getElementById('sb-user-avatar');
  if (sbName) sbName.textContent = u.fullName;
  if (sbRole) sbRole.textContent = u.role.charAt(0) + u.role.slice(1).toLowerCase();
  if (sbAvatar) sbAvatar.textContent = initials(u.fullName);

  // Update topbar breadcrumb title
  const routeTitleEl = document.getElementById('topbar-page-title');
  const allNavItems = NAV_GROUPS.flatMap((g) => g.items);
  const currentNav = allNavItems.find((it) => it.id === appState.route);
  if (routeTitleEl) routeTitleEl.textContent = currentNav ? currentNav.label : 'Dashboard';

  // Show Right Contextual Panel ONLY on Dashboard so inner views get full spacious width
  const rpEl = document.getElementById('right-panel');
  if (rpEl) rpEl.classList.toggle('rp-hidden', appState.route !== 'dashboard');

  // Role-specific Quick CTA button in Topbar
  const topAddLabel = document.getElementById('topbar-add-label');
  const ctaText =
    u.role === 'ADMIN' ? 'New admission'
      : u.role === 'FACULTY' || u.role === 'HOD' ? 'New question'
        : u.role === 'ACCOUNTS' ? 'Collect fee'
          : u.role === 'PARENT' ? 'Pay fee QR'
            : 'QR check in';
  if (topAddLabel) topAddLabel.textContent = ctaText;

  // Option 1: Standalone Dashboard + 4 Collapsible Accordion Groups
  const navEl = document.getElementById('sidebar-nav');
  if (navEl) {
    const groupIcons = {
      Academics: 'book',
      'Exams & Quizzes': 'award',
      'Campus & Finance': 'building',
      Administration: 'sliders'
    };

    let html = `
      <button type="button" class="nav-item ${appState.route === 'dashboard' ? 'active' : ''}" data-route="dashboard" title="Dashboard">
        ${navIconSvg('grid')}
        <span class="nav-label">Dashboard</span>
      </button>
    `;

    NAV_GROUPS.forEach((grp) => {
      const allowed = grp.items.filter(
        (item) => item.id !== 'dashboard' && item.roles.includes(u.role) && (!item.feature || isFeatureEnabled(item.feature, features))
      );
      if (!allowed.length) return;
      const isOpen = appState.openNavGroup === grp.group;
      const hasActive = allowed.some((it) => it.id === appState.route);

      html += `
        <div class="nav-accordion-group ${isOpen ? 'open' : ''}">
          <button type="button" class="nav-accordion-header ${hasActive ? 'has-active' : ''}" data-acc-group="${esc(grp.group)}" title="${esc(grp.group)}">
            <span class="acc-icon">${navIconSvg(groupIcons[grp.group] || 'layers')}</span>
            <span class="nav-label">${esc(grp.group)}</span>
            <svg class="acc-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <div class="nav-accordion-body">
            ${allowed
              .map((item) => {
                const activeCls = appState.route === item.id ? 'active' : '';
                let badge = '';
                if (item.id === 'question-bank' && ['ADMIN', 'HOD'].includes(u.role)) {
                  const pending = s.questions.filter((q) => q.reviewStatus === 'SUBMITTED').length;
                  if (pending > 0) badge = `<span class="nav-badge">${pending}</span>`;
                } else if (item.id === 'quizzes' && u.role === 'STUDENT') {
                  const openQ = s.quizzes.filter((q) => q.status === 'PUBLISHED').length;
                  if (openQ > 0) badge = `<span class="nav-badge">${openQ}</span>`;
                }
                return `
                  <button type="button" class="nav-item ${activeCls}" data-route="${item.id}" title="${esc(item.label)}">
                    ${navIconSvg(item.icon)}
                    <span class="nav-label">${esc(item.label)}</span>
                    ${badge}
                  </button>`;
              })
              .join('')}
          </div>
        </div>`;
    });

    navEl.innerHTML = html;

    navEl.querySelectorAll('[data-acc-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grpName = btn.dataset.accGroup;
        if (document.body.classList.contains('sidebar-collapsed')) {
          document.body.classList.remove('sidebar-collapsed');
          appState.openNavGroup = grpName;
        } else {
          appState.openNavGroup = appState.openNavGroup === grpName ? '' : grpName;
        }
        renderSidebarAndChrome();
      });
    });

    navEl.querySelectorAll('[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.route));
    });
  }

  // Mobile Bottom Nav (4 role-tailored & feature-gated primary shortcuts)
  const mobNav = document.getElementById('mobile-bottom-nav');
  if (mobNav) {
    const roleShortcuts =
      u.role === 'ACCOUNTS'
        ? [
            { id: 'dashboard', label: 'Home', icon: 'grid' },
            { id: 'fees', label: 'Fees', icon: 'wallet' },
            { id: isFeatureEnabled('hallTicketBonafide', features) ? 'hall-tickets' : 'students', label: 'Exams', icon: 'ticket' },
            { id: 'notices', label: 'Notices', icon: 'bell' }
          ]
        : u.role === 'FACULTY'
          ? [
              { id: 'dashboard', label: 'Home', icon: 'grid' },
              { id: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'courses', label: 'Questions', icon: 'database' },
              { id: 'attendance', label: 'QR', icon: 'qr' },
              { id: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks', label: 'Quizzes', icon: 'clock' }
            ]
          : u.role === 'HOD'
            ? [
                { id: 'dashboard', label: 'Home', icon: 'grid' },
                { id: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'students', label: 'Review', icon: 'database' },
                { id: isFeatureEnabled('promotionEngine', features) ? 'promotion' : 'marks', label: 'Promotion', icon: 'trending' },
                { id: 'attendance', label: 'Shortage', icon: 'qr' }
              ]
            : u.role === 'STUDENT'
              ? [
                  { id: 'dashboard', label: 'Home', icon: 'grid' },
                  { id: 'attendance', label: 'Check in', icon: 'qr' },
                  { id: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks', label: 'Quizzes', icon: 'clock' },
                  { id: 'fees', label: 'Fees', icon: 'wallet' }
                ]
              : u.role === 'PARENT'
                ? [
                    { id: 'dashboard', label: 'Home', icon: 'grid' },
                    { id: 'marks', label: 'Marks', icon: 'award' },
                    { id: 'fees', label: 'Fees', icon: 'wallet' },
                    { id: isFeatureEnabled('campusOps', features) ? 'campus-ops' : 'notices', label: 'Campus', icon: 'building' }
                  ]
                : [
                    { id: 'dashboard', label: 'Home', icon: 'grid' },
                    { id: 'students', label: 'Students', icon: 'users' },
                    { id: 'feature-store', label: 'Features', icon: 'sliders' },
                    { id: 'settings', label: 'Admin', icon: 'settings' }
                  ];

    mobNav.innerHTML = roleShortcuts
      .map(
        (sc) => `
      <button type="button" class="mobile-bottom-btn ${appState.route === sc.id ? 'active' : ''}" data-mob-route="${sc.id}">
        <span class="w-5 h-5">${navIconSvg(sc.icon)}</span>
        <span>${esc(sc.label)}</span>
      </button>`
      )
      .join('');
    mobNav.querySelectorAll('[data-mob-route]').forEach((b) => {
      b.addEventListener('click', () => navigateTo(b.dataset.mobRoute));
    });
  }

  // Custom Floating Role Switcher Menu in Header (Demo Mode Only)
  const sbBanner = document.getElementById('sandbox-banner');
  const sbSwitcher = document.getElementById('sandbox-live-switcher');
  if (sbBanner && sbSwitcher) {
    if (isSandboxMode()) {
      sbBanner.classList.remove('hidden');
      sbBanner.classList.add('flex');
      const roleMeta = {
        ADMIN: { label: 'Admin', code: 'AD', sub: 'Registrar & Full Access' },
        HOD: { label: 'HOD (CSE)', code: 'HD', sub: 'Department Approvals' },
        FACULTY: { label: 'Faculty', code: 'FC', sub: 'Courses & Assessments' },
        ACCOUNTS: { label: 'Accounts', code: 'AC', sub: 'Fees & Hall Tickets' },
        STUDENT: { label: 'Student', code: 'ST', sub: 'Self Service Portal' },
        PARENT: { label: 'Parent', code: 'PA', sub: 'Guardian Child Portal' }
      };
      const curMeta = roleMeta[u.role] || { label: u.role, code: 'UP', sub: 'Campus Role' };
      sbSwitcher.innerHTML = `
        <div class="role-menu-wrap" id="header-role-menu">
          <button type="button" id="header-role-select" class="role-select-pill" aria-haspopup="menu" aria-expanded="false" aria-label="Switch demo role">
            <span class="truncate">Demo: ${esc(curMeta.label)}</span>
            <svg class="role-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </button>
          <div class="role-menu-panel" id="header-role-panel" role="menu">
            <div class="role-menu-head">Switch preview role</div>
            ${Object.keys(DEMO_ROLE_PROFILES)
              .map((r) => {
                const m = roleMeta[r] || { label: r, code: r.slice(0, 2), sub: '' };
                const active = u.role === r;
                return `
                  <button type="button" class="role-menu-item ${active ? 'active' : ''}" role="menuitemradio" aria-checked="${active ? 'true' : 'false'}" data-switch-role="${r}">
                    <span class="role-menu-badge">${esc(m.code)}</span>
                    <span class="min-w-0">
                      <span class="block role-menu-title">${esc(m.label)}</span>
                      <span class="block role-menu-sub">${esc(m.sub)}</span>
                    </span>
                    ${active ? '<svg class="role-menu-check" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
                  </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
      const trigger = sbSwitcher.querySelector('#header-role-select');
      const panel = sbSwitcher.querySelector('#header-role-panel');
      const closeMenu = () => {
        panel?.classList.remove('open');
        trigger?.setAttribute('aria-expanded', 'false');
      };
      trigger?.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !panel.classList.contains('open');
        panel.classList.toggle('open', willOpen);
        trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
      sbSwitcher.querySelectorAll('[data-switch-role]').forEach((item) => {
        item.addEventListener('click', () => {
          const nextRole = item.dataset.switchRole;
          closeMenu();
          if (nextRole === appState.user?.role) return;
          cleanupQuizRunner();
          enterSandboxRole(nextRole);
          showToast(`Switched to ${roleMeta[nextRole]?.label || nextRole} view`, 'success');
        });
      });
      if (!window.__unipulseRoleMenuBound) {
        window.__unipulseRoleMenuBound = true;
        document.addEventListener('click', (e) => {
          const wrap = document.getElementById('header-role-menu');
          const p = document.getElementById('header-role-panel');
          const t = document.getElementById('header-role-select');
          if (wrap && p && !wrap.contains(e.target)) {
            p.classList.remove('open');
            t?.setAttribute('aria-expanded', 'false');
          }
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            document.getElementById('header-role-panel')?.classList.remove('open');
            document.getElementById('header-role-select')?.setAttribute('aria-expanded', 'false');
          }
        });
      }
    } else {
      sbBanner.classList.add('hidden');
      sbBanner.classList.remove('flex');
    }
  }

  // Right Panel User Header & Contextual Widgets (Hireism Reference Fidelity)
  renderRightPanel();
}

function renderRightPanel() {
  const s = getStore();
  const u = appState.user;
  if (!u) return;

  // 1. Full Monthly Calendar Grid (Exact match to reference UI)
  const calSec = document.getElementById('rp-calendar-section');
  if (calSec) {
    const heads = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const eventDays = new Set([10, 18, 22, 24, 28]);
    // Dec 2026 starts on Tuesday (2 muted leading days: 29, 30)
    const cells = [
      { n: 29, m: true }, { n: 30, m: true },
      ...Array.from({ length: 31 }, (_, i) => ({ n: i + 1, m: false })),
      { n: 1, m: true }, { n: 2, m: true }
    ];
    calSec.innerHTML = `
      <div>
        <div class="text-sm font-bold text-slate-900 mb-3">Calendar</div>
        <div class="flex items-center justify-between text-xs font-semibold text-slate-700 mb-3 px-1">
          <span class="text-slate-400">&lt;</span>
          <span>December 2026</span>
          <span class="text-slate-400">&gt;</span>
        </div>
        <div class="cal-grid">
          ${heads.map((h) => `<div class="cal-head">${h}</div>`).join('')}
          ${cells
            .map((c) => {
              const isAct = !c.m && appState.selectedCalDay === c.n;
              const hasEv = !c.m && eventDays.has(c.n);
              return `<button type="button" ${c.m ? 'disabled' : `data-cal-day="${c.n}"`} class="cal-cell ${c.m ? 'muted' : ''} ${isAct ? 'active' : ''}">
                <span>${c.n}</span>
                ${hasEv && !isAct ? '<span class="w-1 h-1 rounded-full bg-[#1D63ED] mt-0.5"></span>' : ''}
              </button>`;
            })
            .join('')}
        </div>
      </div>
    `;
    calSec.querySelectorAll('[data-cal-day]').forEach((b) => {
      b.addEventListener('click', () => {
        appState.selectedCalDay = Number(b.dataset.calDay);
        renderRightPanel();
      });
    });
  }

  // 2. Today's Schedule (Exact match to time blocks + blue vertical bar + Now badge)
  const queueSec = document.getElementById('rp-queue-section');
  if (queueSec) {
    const slots =
      u.role === 'ACCOUNTS'
        ? [
            { t1: '09:30 AM', t2: '10:30 AM', title: 'Fee Clearance Desk', room: 'Admin Block G1', now: true },
            { t1: '11:00 AM', t2: '12:00 PM', title: 'Hall Ticket Verification', room: 'Exam Cell 102', now: false },
            { t1: '02:00 PM', t2: '03:00 PM', title: 'Library Overdue Audit', room: 'Central Library', now: false }
          ]
        : [
            { t1: '08:30 AM', t2: '09:15 AM', title: 'CS301 Data Structures', room: 'Turing Room 204', now: false },
            { t1: '09:30 AM', t2: '10:15 AM', title: 'CS302 Database Systems', room: 'Turing Room 205', now: true },
            { t1: '11:15 AM', t2: '12:00 PM', title: 'CS303 Operating Systems', room: 'Systems Lab 1', now: false },
            { t1: '02:00 PM', t2: '02:45 PM', title: 'Mentor Review Session', room: 'Faculty Wing 301', now: false }
          ];

    queueSec.innerHTML = `
      <div>
        <div class="flex items-center justify-between mb-3">
          <div class="text-sm font-bold text-slate-900">Today's Schedule</div>
          <button type="button" class="text-[11px] font-semibold text-[#1D63ED] hover:underline" data-rp-nav="${u.role === 'ACCOUNTS' ? 'fees' : 'courses'}">${u.role === 'ACCOUNTS' ? 'Fee Ledger' : 'View Courses'}</button>
        </div>
        <div class="space-y-2.5">
          ${slots
            .map(
              (sl) => `
            <div class="schedule-slot ${sl.now ? 'active-now' : ''}">
              <div class="text-[10.5px] font-semibold text-slate-500 leading-tight shrink-0 w-14">
                <div>${sl.t1}</div>
                <div class="text-slate-400 font-normal">${sl.t2}</div>
              </div>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-semibold text-slate-900 truncate">${sl.title}</div>
                <div class="text-[11px] text-slate-500 truncate">${sl.room}</div>
              </div>
              ${sl.now ? '<span class="px-2 py-0.5 rounded-md bg-[#1D63ED] text-white text-[10px] font-semibold shrink-0">Now</span>' : ''}
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
    queueSec.querySelectorAll('[data-rp-nav]').forEach((el) => el.addEventListener('click', () => navigateTo(el.dataset.rpNav)));
  }

  // 3. Smart Reminders (Strictly role-scoped & feature-gated so every link works for the active role)
  const spotSec = document.getElementById('rp-spotlight-section');
  if (spotSec) {
    const features = s.settings.features;
    const pendingQ = s.questions.filter((q) => q.reviewStatus === 'SUBMITTED').length;
    const shortage = getVisibleStudents().filter((st) => Number(st.overallAttendancePct) < 75).length;
    const dueCount = s.students.filter((st) => Number(st.balanceDue) > 0).length;

    const reminders =
      u.role === 'ACCOUNTS'
        ? [
            { bg: '#EFF6FF', color: '#1D63ED', title: 'Pending Fee Balances', sub: `${dueCount} student(s) with dues`, route: 'fees' },
            { bg: '#FFFBEB', color: '#D97706', title: 'Exam Clearance', sub: 'Verify hall ticket eligibility', route: isFeatureEnabled('hallTicketBonafide', features) ? 'hall-tickets' : 'students' },
            { bg: '#ECFDF5', color: '#15803D', title: 'Campus Desk', sub: 'Library, hostel & helpdesk', route: isFeatureEnabled('campusOps', features) ? 'campus-ops' : 'notices' }
          ]
        : u.role === 'STUDENT'
          ? [
              { bg: '#F5F3FF', color: '#7C3AED', title: 'Online Quizzes', sub: 'Check open cohort quizzes', route: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks' },
              { bg: '#ECFDF5', color: '#15803D', title: 'Classroom QR', sub: 'Mark live 45s attendance', route: 'attendance' },
              { bg: '#FFFBEB', color: '#D97706', title: 'Fee & Hall Ticket', sub: 'View ledger & admit card', route: 'fees' }
            ]
          : u.role === 'PARENT'
            ? [
                { bg: '#EFF6FF', color: '#1D63ED', title: 'Fee Balance & UPI QR', sub: 'Pay dues or view receipts', route: 'fees' },
                { bg: '#F5F3FF', color: '#7C3AED', title: 'Hostel Gatepass', sub: 'Authorize guardian consent', route: isFeatureEnabled('campusOps', features) ? 'campus-ops' : 'notices' },
                { bg: '#ECFDF5', color: '#15803D', title: 'Marks & Grade Card', sub: 'Review CBCS SGPA & backlogs', route: 'marks' }
              ]
            : [
              { bg: '#F5F3FF', color: '#7C3AED', title: 'Online Quizzes', sub: 'Manage timed assessments', route: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks' },
              { bg: '#FFFBEB', color: '#D97706', title: 'Pending Reviews', sub: `${pendingQ} questions awaiting HOD`, route: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'courses' },
              { bg: '#ECFDF5', color: '#15803D', title: 'Attendance Watch', sub: `${shortage} student(s) below 75%`, route: 'attendance' }
            ];

    spotSec.innerHTML = `
      <div>
        <div class="text-sm font-bold text-slate-900 mb-3">Smart Reminders</div>
        <div class="space-y-2">
          ${reminders
            .map(
              (rm) => `
            <div class="flex items-center gap-3 p-2.5 rounded-xl border border-slate-100 hover:border-blue-200 transition cursor-pointer" style="background:${rm.bg}" data-rp-nav="${rm.route}">
              <span class="w-8 h-8 rounded-lg bg-white flex items-center justify-center shrink-0 shadow-xs" style="color:${rm.color}">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-semibold text-slate-900 truncate">${rm.title}</div>
                <div class="text-[11px] text-slate-500 truncate">${rm.sub}</div>
              </div>
              <svg width="13" height="13" class="text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
            </div>`
            )
            .join('')}
        </div>
      </div>
    `;
    spotSec.querySelectorAll('[data-rp-nav]').forEach((el) => el.addEventListener('click', () => navigateTo(el.dataset.rpNav)));
  }
}

// ============================================================================
// Main View Router
// ============================================================================
function renderAll() {
  if (!appState.user) return;
  const s = getStore();
  // Enforce strict RBAC & Feature Flag route guard on every render / role switch
  if (!isRouteAllowedForUser(appState.route, appState.user, s.settings.features)) {
    appState.route = 'dashboard';
    if (window.location.hash !== '#dashboard') {
      window.location.hash = '#dashboard';
    }
  }
  renderSidebarAndChrome();
  updateInstallUiVisibility();
  updateAlertsToggleUi();
  updatePageSeo(appState.route);

  const root = document.getElementById('view-root');
  if (!root) return;

  switch (appState.route) {
    case 'dashboard': renderDashboardView(root); break;
    case 'students': renderStudentsView(root); break;
    case 'courses': renderCoursesView(root); break;
    case 'attendance': renderAttendanceView(root); break;
    case 'electives': renderElectivesView(root); break;
    case 'promotion': renderPromotionView(root); break;
    case 'question-bank': renderQuestionBankView(root); break;
    case 'paper-builder': renderPaperBuilderView(root); break;
    case 'quizzes': renderQuizzesView(root); break;
    case 'assignments': renderAssignmentsView(root); break;
    case 'marks': renderMarksView(root); break;
    case 'hall-tickets': renderHallTicketsView(root); break;
    case 'fees': renderFeesView(root); break;
    case 'campus-ops': renderCampusOpsView(root); break;
    case 'smart-classroom': renderSmartClassroomView(root, getFutureCtx()); break;
    case 'smart-campus': renderSmartCampusHubView(root, getFutureCtx()); break;
    case 'placements': renderPlacementsView(root); break;
    case 'notices': renderNoticesView(root); break;
    case 'feature-store': renderFeatureStoreView(root); break;
    case 'settings': renderSettingsView(root); break;
    default: renderDashboardView(root);
  }
}

function getFutureCtx() {
  return {
    user: appState.user,
    esc,
    fmtINR,
    sanitizeUrl,
    generateSvgQr,
    showToast,
    openModal,
    closeModal,
    triggerPrint
  };
}

// ============================================================================
// VIEW 1: Dashboard (Exact Reference UI Layout + Pure-SVG Analytics)
// ============================================================================
function renderDashboardView(root) {
  const s = getStore();
  const u = appState.user;
  const students = getVisibleStudents();
  const features = s.settings.features;

  const totalStudents = students.length;
  const shortageCount = students.filter((st) => Number(st.overallAttendancePct) < Number(s.settings.university.minAttendancePct || 75)).length;
  const totalCollected = s.fees.filter((f) => f.status === 'PAID').reduce((acc, f) => acc + Number(f.amountPaid || 0), 0);
  const pendingQ = s.questions.filter((q) => q.reviewStatus === 'SUBMITTED').length;
  const activeQuizzes = s.quizzes.filter((q) => q.status === 'PUBLISHED').length;

  const myStudent = getCurrentStudentRecord();
  const childPendingGatepasses = myStudent
    ? s.gatepasses.filter((g) => g.studentId === myStudent.studentId && g.status === 'PENDING' && (g.parentConsent || 'PENDING') === 'PENDING').length
    : 0;
  const childMentorNotes = myStudent
    ? s.mentorNotes.filter((n) => n.studentId === myStudent.studentId)
    : [];

  const heroSubtitle =
    u.role === 'PARENT' && myStudent
      ? `Guardian Portal for ${myStudent.fullName} (${myStudent.studentId} | ${myStudent.programCode} Year ${myStudent.currentYear} Sem ${myStudent.currentSemester}) | Attendance ${myStudent.overallAttendancePct}% | CGPA ${myStudent.cgpa} | Mentor: ${myStudent.mentorName || 'Assigned Faculty'}`
      : u.role === 'STUDENT' && myStudent
        ? `Enrollment ${myStudent.studentId} | ${myStudent.programCode} Year ${myStudent.currentYear} / Sem ${myStudent.currentSemester} | Attendance ${myStudent.overallAttendancePct}% | CGPA ${myStudent.cgpa}`
        : u.role === 'HOD'
          ? `Department overview: ${totalStudents} CSE students, ${pendingQ} questions awaiting your review, and ${shortageCount} students below 75% attendance.`
          : u.role === 'FACULTY'
            ? `You have ${s.questions.filter((q) => q.authorUid === u.uid).length} authored questions, ${activeQuizzes} active quizzes, and ${s.quizAttempts.filter((a) => a.gradingStatus === 'SUBMITTED').length} submissions pending grading.`
            : u.role === 'ACCOUNTS'
              ? `Total fee collections ${fmtINR(totalCollected)} | ${students.filter((st) => st.balanceDue > 0).length} students with pending fee balances and hall ticket clearances.`
              : `There are ${totalStudents} active students, ${pendingQ} questions waiting for review, and ${shortageCount} students below 75% attendance.`;

  const heroCta =
    u.role === 'PARENT' ? { label: 'Pay Fee via UPI QR', route: 'fees' }
      : u.role === 'STUDENT' ? { label: isFeatureEnabled('onlineQuizzes', features) ? 'Attempt Live Quiz' : 'View Marks', route: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks' }
        : u.role === 'HOD' ? { label: isFeatureEnabled('questionBank', features) ? 'Review Questions' : 'Open Students', route: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'students' }
          : u.role === 'FACULTY' ? { label: isFeatureEnabled('questionBank', features) ? 'Open Question Bank' : 'Mark Attendance', route: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'attendance' }
            : u.role === 'ACCOUNTS' ? { label: 'Open Fee Ledger', route: 'fees' }
              : { label: isFeatureEnabled('promotionEngine', features) ? 'Review Promotion' : 'Open Students', route: isFeatureEnabled('promotionEngine', features) ? 'promotion' : 'students' };

  const totalDues = students.reduce((acc, st) => acc + Number(st.balanceDue || 0), 0);
  const dueStudentsCount = students.filter((st) => Number(st.balanceDue || 0) > 0).length;
  const hallTicketReadyCount = students.filter(
    (st) => (Number(st.overallAttendancePct) >= Number(s.settings.university.minAttendancePct || 75) || st.attendanceCondoned) && Number(st.balanceDue || 0) <= 0
  ).length;
  const openDeskItems = s.helpdeskTickets.filter((t) => t.status !== 'RESOLVED').length + s.bookLoans.filter((l) => l.status === 'OVERDUE').length;
  const myQuestionsCount = s.questions.filter((q) => q.authorUid === u.uid).length;
  const pendingQuizGrade = s.quizAttempts.filter((a) => a.gradingStatus === 'SUBMITTED').length;
  const pendingSubGrade = s.submissions.filter((x) => x.status === 'SUBMITTED').length;

  // 4 Pastel KPI Cards with Mini SVG Wave Sparklines (Strictly role-scoped!)
  const kpiCards =
    u.role === 'PARENT' && myStudent
      ? [
          { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'qr', label: 'Child Attendance', value: `${myStudent.overallAttendancePct}%`, sub: Number(myStudent.overallAttendancePct) < 75 ? 'Below 75% warning' : 'Meets requirement', route: 'attendance' },
          { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'award', label: 'Child CGPA', value: `${myStudent.cgpa}`, sub: `${myStudent.activeBacklogs} active backlog(s)`, route: 'marks' },
          { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'wallet', label: 'Fee Balance', value: myStudent.balanceDue > 0 ? fmtINR(myStudent.balanceDue) : 'Paid', sub: `Paid ${fmtINR(myStudent.paidFee)}`, route: 'fees' },
          { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'building', label: 'Gatepass Consent', value: `${childPendingGatepasses}`, sub: childPendingGatepasses > 0 ? 'Awaiting parent action' : 'All requests updated', route: 'campus-ops' }
        ]
      : u.role === 'STUDENT' && myStudent
        ? [
            { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'qr', label: 'Attendance', value: `${myStudent.overallAttendancePct}%`, sub: 'Overall semester rate', route: 'attendance' },
            { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'award', label: 'Current CGPA', value: `${myStudent.cgpa}`, sub: `${myStudent.activeBacklogs} active backlog(s)`, route: 'marks' },
            { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'clock', label: 'Open Quizzes', value: `${activeQuizzes}`, sub: `Semester ${myStudent.currentSemester}`, route: 'quizzes' },
            { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'wallet', label: 'Fee Balance', value: myStudent.balanceDue > 0 ? fmtINR(myStudent.balanceDue) : 'Paid', sub: `Paid ${fmtINR(myStudent.paidFee)}`, route: 'fees' }
          ]
        : u.role === 'ACCOUNTS'
          ? [
              { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'wallet', label: 'Fees Collected', value: fmtINR(totalCollected), sub: `${s.fees.filter((f) => f.status === 'PAID').length} paid receipt(s)`, route: 'fees' },
              { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'users', label: 'Pending Fee Dues', value: fmtINR(totalDues), sub: `${dueStudentsCount} student(s) with dues`, route: 'fees' },
              { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'ticket', label: 'Hall Tickets Ready', value: `${hallTicketReadyCount}/${totalStudents}`, sub: 'Fee & attendance cleared', route: isFeatureEnabled('hallTicketBonafide', features) ? 'hall-tickets' : 'students' },
              { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'building', label: 'Campus Desk Queue', value: `${openDeskItems}`, sub: 'Open tickets & overdue books', route: isFeatureEnabled('campusOps', features) ? 'campus-ops' : 'students' }
            ]
          : u.role === 'FACULTY'
            ? [
                { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'database', label: 'My Questions', value: `${myQuestionsCount}`, sub: `${s.questions.length} total in bank`, route: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'courses' },
                { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'clock', label: 'Online Quizzes', value: `${activeQuizzes}`, sub: `${pendingQuizGrade} pending grading`, route: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'marks' },
                { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'link', label: 'Assignments', value: `${s.assignments.length}`, sub: `${pendingSubGrade} submission(s) to grade`, route: isFeatureEnabled('assignmentsHub', features) ? 'assignments' : 'marks' },
                { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'qr', label: 'Attendance Alerts', value: `${shortageCount}`, sub: 'Below 75% threshold', route: 'attendance' }
              ]
            : u.role === 'HOD'
              ? [
                  { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'users', label: 'Dept Students', value: `${totalStudents}`, sub: 'CSE Department cohort', route: 'students' },
                  { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'database', label: 'Pending Reviews', value: `${pendingQ}`, sub: 'Questions awaiting HOD', route: 'question-bank' },
                  { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'award', label: 'Good Standing', value: `${students.filter((st) => st.activeBacklogs === 0).length}/${totalStudents}`, sub: 'Zero active backlogs', route: 'marks' },
                  { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'qr', label: 'Attendance Alerts', value: `${shortageCount}`, sub: 'Below 75% threshold', route: 'attendance' }
                ]
              : [
                  { cls: 'pastel-kpi-blue', stroke: '#1D63ED', icon: 'users', label: 'Enrolled Students', value: `${totalStudents}`, sub: `Across ${s.programs.length} programs`, route: 'students' },
                  { cls: 'pastel-kpi-green', stroke: '#16A34A', icon: 'database', label: 'Question Bank', value: `${s.questions.length}`, sub: `${pendingQ} pending approval`, route: 'question-bank' },
                  { cls: 'pastel-kpi-purple', stroke: '#7C3AED', icon: 'clock', label: 'Online Quizzes', value: `${activeQuizzes}`, sub: `${s.quizAttempts.length} submissions`, route: 'quizzes' },
                  { cls: 'pastel-kpi-amber', stroke: '#D97706', icon: 'wallet', label: 'Fees Collected', value: fmtINR(totalCollected), sub: `${shortageCount} attendance alerts`, route: 'fees' }
                ];

  // Role-specific 2 stacked right-side quick tool cards (feature-flag safe)
  const toolCards =
    u.role === 'PARENT'
      ? [
          { title: 'Parent Verification & Grade Card', desc: 'Review verified academic summary or print A4 grade card.', btn: 'View Marks & Grade Card', route: 'marks', tint: '#EFF6FF' },
          { title: isFeatureEnabled('campusOps', features) ? 'Hostel Gatepass & Mentor Desk' : 'Campus Notices', desc: isFeatureEnabled('campusOps', features) ? 'Authorize pending leave gatepasses or message campus staff.' : 'Read pinned parent circulars and exam alerts.', btn: isFeatureEnabled('campusOps', features) ? 'Review Gatepasses' : 'Open Notices', route: isFeatureEnabled('campusOps', features) ? 'campus-ops' : 'notices', tint: '#F5F3FF' }
        ]
      : u.role === 'ADMIN'
        ? [
            { title: isFeatureEnabled('promotionEngine', features) ? 'Promotion Wizard' : 'Students Directory', desc: isFeatureEnabled('promotionEngine', features) ? 'Preview eligibility and promote cohorts in bulk.' : 'Manage enrollments, ID cards, and records.', btn: isFeatureEnabled('promotionEngine', features) ? 'Run Promotion' : 'View Students', route: isFeatureEnabled('promotionEngine', features) ? 'promotion' : 'students', tint: '#EFF6FF' },
            { title: 'Feature Store', desc: 'Toggle campus modules and plan presets live.', btn: 'Manage Modules', route: 'feature-store', tint: '#F5F3FF' }
          ]
        : u.role === 'HOD'
          ? [
              { title: isFeatureEnabled('questionBank', features) ? 'Question Approval Queue' : 'Courses & Faculty', desc: isFeatureEnabled('questionBank', features) ? 'Review and approve faculty questions before exam printing.' : 'Review department courses and faculty load.', btn: isFeatureEnabled('questionBank', features) ? 'Review Queue' : 'Open Courses', route: isFeatureEnabled('questionBank', features) ? 'question-bank' : 'courses', tint: '#EFF6FF' },
              { title: isFeatureEnabled('promotionEngine', features) ? 'Department Promotion Check' : 'Marks Moderation', desc: isFeatureEnabled('promotionEngine', features) ? 'Preview cohort eligibility and submit to Registrar.' : 'Audit department SGPA and backlog trends.', btn: isFeatureEnabled('promotionEngine', features) ? 'Preview Eligibility' : 'Open Marks', route: isFeatureEnabled('promotionEngine', features) ? 'promotion' : 'marks', tint: '#F5F3FF' }
            ]
          : u.role === 'STUDENT'
            ? [
                { title: 'Classroom QR Check in', desc: 'Mark live attendance with 45 second classroom codes.', btn: 'Check In Now', route: 'attendance', tint: '#EFF6FF' },
                { title: isFeatureEnabled('hallTicketBonafide', features) ? 'Hall Ticket & Bonafide' : 'Marks & Transcript', desc: isFeatureEnabled('hallTicketBonafide', features) ? 'Download verified exam admit cards and certificates.' : 'Review CBCS grades and GPA breakdown.', btn: 'Open Documents', route: isFeatureEnabled('hallTicketBonafide', features) ? 'hall-tickets' : 'marks', tint: '#F5F3FF' }
              ]
            : u.role === 'ACCOUNTS'
              ? [
                  { title: 'Fee Ledger & UPI QR', desc: 'Collect payments and generate instant receipts.', btn: 'Collect Payment', route: 'fees', tint: '#EFF6FF' },
                  { title: isFeatureEnabled('hallTicketBonafide', features) ? 'Hall Ticket Desk' : 'Students Directory', desc: 'Verify fee clearance and issue exam admit cards.', btn: 'Verify Clearance', route: isFeatureEnabled('hallTicketBonafide', features) ? 'hall-tickets' : 'students', tint: '#F5F3FF' }
                ]
              : [
                  { title: isFeatureEnabled('questionBank', features) ? 'A4 Exam Paper Builder' : 'Marks & SGPA', desc: isFeatureEnabled('questionBank', features) ? 'Build Set A/B/C papers and separate answer keys.' : 'Enter internal and external scores.', btn: isFeatureEnabled('questionBank', features) ? 'Create Paper' : 'Open Marks', route: isFeatureEnabled('questionBank', features) ? 'paper-builder' : 'marks', tint: '#EFF6FF' },
                  { title: isFeatureEnabled('onlineQuizzes', features) ? 'Online Quiz Studio' : 'Attendance & QR', desc: isFeatureEnabled('onlineQuizzes', features) ? 'Publish timed quizzes and sync scores to marks.' : 'Launch rotating classroom QR attendance.', btn: isFeatureEnabled('onlineQuizzes', features) ? 'Open Quizzes' : 'Open Attendance', route: isFeatureEnabled('onlineQuizzes', features) ? 'quizzes' : 'attendance', tint: '#F5F3FF' }
                ];

  // Quick Links Horizontal Strip (role- and feature-filtered)
  const quickLinks = NAV_GROUPS.flatMap((g) => g.items)
    .filter((it) => it.id !== 'dashboard' && it.roles.includes(u.role) && (!it.feature || isFeatureEnabled(it.feature, features)))
    .slice(0, 7);

  // Department dual-bar chart stats
  const deptStats = s.departments.map((d) => {
    const dStus = s.students.filter((st) => st.deptId === d.deptId);
    const avgAtt = dStus.length ? Math.round(dStus.reduce((a, b) => a + Number(b.overallAttendancePct || 0), 0) / dStus.length) : 0;
    const avgCgpaPct = dStus.length ? Math.round((dStus.reduce((a, b) => a + Number(b.cgpa || 0), 0) / dStus.length) * 10) : 0;
    return { code: d.code, avgAtt, avgCgpaPct };
  });

  // Donut Ring clearance metric
  const clearedCount = students.filter((st) => Number(st.overallAttendancePct) >= 75 && Number(st.activeBacklogs) === 0).length;
  const clearPct = students.length ? Math.round((clearedCount / students.length) * 100) : 100;
  const donutDash = 226.2;
  const donutOffset = donutDash * (1 - clearPct / 100);

  // Risk alert students
  const riskStudents = students
    .filter((st) => Number(st.overallAttendancePct) < 75 || Number(st.activeBacklogs) > 0)
    .slice(0, 3);

  const roleDashboardTitle =
    u.role === 'ADMIN' ? 'Admin Dashboard'
      : u.role === 'HOD' ? 'HOD Dashboard'
        : u.role === 'FACULTY' ? 'Faculty Dashboard'
          : u.role === 'ACCOUNTS' ? 'Finance & Exam Dashboard'
            : u.role === 'PARENT' ? 'Parent Guardian Dashboard'
              : 'Student Dashboard';

  const emergencyNotice = s.notices.find((n) => n.isEmergency);
  const emergencyRead = emergencyNotice && (emergencyNotice.readByUids || []).includes(u.uid);

  root.innerHTML = `
    <div class="space-y-5">
      ${
        emergencyNotice
          ? `
        <div class="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-red-900">
            <span class="badge badge-red mr-1.5">URGENT BROADCAST</span>
            <strong>${esc(emergencyNotice.title)}:</strong> ${esc(emergencyNotice.body)}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-[11px] font-semibold text-red-700">${(emergencyNotice.readByUids || []).length} read</span>
            ${emergencyRead ? '<span class="badge badge-green">Acknowledged</span>' : `<button type="button" id="btn-ack-emergency" data-ack-id="${emergencyNotice.id}" class="btn-danger-soft text-[11px] py-1">Mark as Read</button>`}
          </div>
        </div>`
          : ''
      }
      <div class="flex items-center justify-between">
        <h1 class="text-lg font-bold text-slate-900">${esc(roleDashboardTitle)}</h1>
        <span class="text-xs text-slate-400">Active Listeners: <strong class="text-slate-700">${getActiveListenerCount()}</strong></span>
      </div>

      <!-- Row 1: Sky-Blue Welcome Banner + 2 Stacked Tool Cards -->
      <section class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="welcome-banner lg:col-span-2">
          <div class="hidden sm:flex w-20 h-20 rounded-2xl bg-white/90 border border-blue-100 items-center justify-center shrink-0 shadow-xs">
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#1D63ED" stroke-width="1.7"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>
          </div>
          <div class="flex-1 min-w-0">
            <h2 class="text-xl font-bold text-slate-900 tracking-tight">${getTimeGreeting()}, ${esc(u.fullName.split(' ').slice(0, 2).join(' '))}</h2>
            <p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(heroSubtitle)}</p>
            <div class="mt-3.5 flex flex-wrap gap-2">
              <button type="button" class="btn-primary text-xs" data-dash-nav="${heroCta.route}">${esc(heroCta.label)}</button>
              ${u.role === 'PARENT' && myStudent ? `<button type="button" id="btn-dash-parent-digest" class="btn-secondary text-xs">Parent Verification Pass</button><button type="button" id="btn-dash-parent-grade" class="btn-secondary text-xs">Print Grade Card</button>` : `<button type="button" class="btn-secondary text-xs" data-dash-nav="notices">Campus Notices</button>`}
            </div>
          </div>
        </div>

        <div class="flex flex-col gap-3">
          ${toolCards
            .map(
              (tc) => `
            <div class="card p-4 flex-1 flex flex-col justify-between" style="background:linear-gradient(135deg, #FFFFFF 55%, ${tc.tint} 100%);">
              <div>
                <div class="text-xs font-bold text-slate-900">${esc(tc.title)}</div>
                <p class="text-[11px] text-slate-500 mt-0.5">${esc(tc.desc)}</p>
              </div>
              <div class="mt-2.5">
                <button type="button" class="btn-secondary text-[11px] py-1 px-3" data-dash-nav="${tc.route}">${esc(tc.btn)}</button>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </section>

      <!-- Row 2: 4 Pastel KPI Cards with Mini SVG Wave Sparklines -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        ${kpiCards
          .map(
            (k) => `
          <div class="pastel-kpi ${k.cls}" data-dash-nav="${k.route}">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-xs font-semibold text-slate-600">${esc(k.label)}</div>
                <div class="text-2xl font-bold text-slate-900 mt-1 tabular-nums">${esc(k.value)}</div>
                <div class="text-[11px] text-slate-500 mt-0.5">${esc(k.sub)}</div>
              </div>
              <span class="w-9 h-9 rounded-xl bg-white/80 flex items-center justify-center shrink-0" style="color:${k.stroke}">
                <span class="w-4 h-4">${navIconSvg(k.icon)}</span>
              </span>
            </div>
            <svg viewBox="0 0 140 24" class="w-full h-5 mt-3" fill="none" aria-hidden="true">
              <path d="M2 18 Q 22 10, 42 15 T 82 11 T 118 14 T 138 6" stroke="${k.stroke}" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
            </svg>
          </div>`
          )
          .join('')}
      </section>

      <!-- Row 3: Quick Links Horizontal Bar -->
      <section class="card p-4">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-xs font-bold text-slate-900">Quick Links</h2>
          <span class="text-[11px] text-slate-400">Shortcuts for your role</span>
        </div>
        <div class="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          ${quickLinks
            .map(
              (ql, idx) => `
            <button type="button" class="quick-link-tile" data-dash-nav="${ql.id}">
              <span class="w-8 h-8 rounded-lg flex items-center justify-center" style="background:${['#EFF6FF', '#ECFDF5', '#F5F3FF', '#FFFBEB', '#FEF2F2', '#ECFEFF', '#EEF2FF'][idx % 7]};color:${['#1D63ED', '#16A34A', '#7C3AED', '#D97706', '#DC2626', '#0891B2', '#4F46E5'][idx % 7]}">
                <span class="w-4 h-4">${navIconSvg(ql.icon)}</span>
              </span>
              <span class="text-[11px] font-semibold text-slate-700 truncate w-full text-center">${esc(ql.shortLabel || ql.label)}</span>
            </button>`
            )
            .join('')}
        </div>
      </section>

      <!-- Row 4: 3-Column Analytics & Activity Bento Grid -->
      <section class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <!-- Col 1: Upcoming Activities + Student Risk Alerts -->
        <div class="space-y-4">
          <div class="card p-4">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-xs font-bold text-slate-900">Upcoming Notices</h2>
              <button type="button" class="text-[11px] font-semibold text-[#1D63ED]" data-dash-nav="notices">View All</button>
            </div>
            <div class="space-y-2.5">
              ${s.notices
                .slice(0, 3)
                .map(
                  (n, idx) => `
                <div class="flex items-start gap-2.5 cursor-pointer" data-dash-nav="notices">
                  <div class="w-10 py-1 rounded-lg bg-blue-50 text-center shrink-0">
                    <div class="text-[9px] font-bold text-[#1D63ED] uppercase">DEC</div>
                    <div class="text-xs font-bold text-slate-900">${24 + idx}</div>
                  </div>
                  <div class="min-w-0">
                    <div class="text-xs font-semibold text-slate-800 truncate">${esc(n.title)}</div>
                    <div class="text-[11px] text-slate-400">${esc(n.category)} | ${esc(n.postedByName)}</div>
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>

          <div class="card p-4">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-xs font-bold text-slate-900">Student Risk Alerts</h2>
              <button type="button" class="text-[11px] font-semibold text-[#1D63ED]" data-dash-nav="${u.role === 'ACCOUNTS' ? 'students' : 'attendance'}">View All</button>
            </div>
            <div class="space-y-2">
              ${
                riskStudents.length
                  ? riskStudents
                      .map((st) => {
                        const high = st.overallAttendancePct < 70 || st.activeBacklogs >= 2;
                        return `
                        <div class="flex items-center justify-between gap-2 text-xs">
                          <div class="min-w-0">
                            <div class="font-semibold text-slate-800 truncate">${esc(st.fullName)}</div>
                            <div class="text-[10.5px] text-slate-400">Att ${st.overallAttendancePct}% | ${st.activeBacklogs} BL</div>
                          </div>
                          <span class="badge ${high ? 'badge-red' : 'badge-amber'}">${high ? 'High Risk' : 'Watch'}</span>
                        </div>`;
                      })
                      .join('')
                  : '<p class="text-xs text-emerald-600">No students flagged at risk.</p>'
              }
            </div>
          </div>
        </div>

        <!-- Col 2: Academic Standing Donut Ring -->
        <div class="card p-4 flex flex-col justify-between">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-xs font-bold text-slate-900">${u.role === 'ACCOUNTS' ? 'Fee & Exam Clearance' : 'Academic Clearance'}</h2>
            <button type="button" class="text-[11px] font-semibold text-[#1D63ED]" data-dash-nav="${u.role === 'ACCOUNTS' ? 'fees' : ['STUDENT', 'PARENT'].includes(u.role) ? 'marks' : 'students'}">View All</button>
          </div>
          <div class="flex items-center justify-around gap-4 my-auto py-3">
            <div class="relative w-24 h-24 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 84 84" class="w-full h-full -rotate-90">
                <circle cx="42" cy="42" r="36" fill="none" stroke="#E2E8F0" stroke-width="7"/>
                <circle cx="42" cy="42" r="36" fill="none" stroke="#1D63ED" stroke-width="7" stroke-linecap="round" stroke-dasharray="${donutDash}" stroke-dashoffset="${donutOffset.toFixed(1)}"/>
              </svg>
              <div class="absolute text-center">
                <div class="text-base font-bold text-slate-900">${clearPct}%</div>
                <div class="text-[9px] text-slate-400">Cleared</div>
              </div>
            </div>
            <div class="space-y-1.5 text-xs flex-1">
              <div class="flex justify-between"><span class="text-slate-500">Total Students</span><strong class="text-slate-900">${students.length}</strong></div>
              <div class="flex justify-between"><span class="text-slate-500">Good Standing</span><strong class="text-emerald-600">${clearedCount}</strong></div>
              <div class="flex justify-between"><span class="text-slate-500">&lt;75% Shortage</span><strong class="text-red-600">${shortageCount}</strong></div>
              ${
                u.role === 'ACCOUNTS'
                  ? `<div class="flex justify-between"><span class="text-slate-500">Fee Cleared</span><strong class="text-[#1D63ED]">${students.length - dueStudentsCount}/${students.length}</strong></div>`
                  : `<div class="flex justify-between"><span class="text-slate-500">Active Quizzes</span><strong class="text-[#1D63ED]">${activeQuizzes}</strong></div>`
              }
            </div>
          </div>
        </div>

        <!-- Col 3: Dual-Bar Performance Overview Chart -->
        <div class="card p-4 flex flex-col justify-between">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-xs font-bold text-slate-900">Department Performance</h2>
            <span class="text-[10.5px] text-slate-400">Attendance vs CGPA</span>
          </div>
          <svg viewBox="0 0 250 155" class="w-full h-auto" role="img" aria-label="Department Performance Chart">
            <line x1="18" y1="25" x2="238" y2="25" stroke="#F1F5F9"/>
            <line x1="18" y1="70" x2="238" y2="70" stroke="#F1F5F9"/>
            <line x1="18" y1="115" x2="238" y2="115" stroke="#E2E8F0"/>
            ${deptStats
              .map((d, i) => {
                const h1 = Math.max(10, Math.round((d.avgAtt / 100) * 88));
                const h2 = Math.max(10, Math.round((d.avgCgpaPct / 100) * 88));
                const x = 32 + i * 72;
                return `
                <rect x="${x}" y="${115 - h1}" width="18" height="${h1}" rx="4" fill="#1D63ED"/>
                <rect x="${x + 22}" y="${115 - h2}" width="18" height="${h2}" rx="4" fill="#93C5FD"/>
                <text x="${x + 20}" y="132" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">${esc(d.code)}</text>`;
              })
              .join('')}
          </svg>
          <div class="flex items-center justify-center gap-4 text-[10.5px] text-slate-500 pt-1">
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-[#1D63ED]"></span>Avg Attendance %</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-sm bg-[#93C5FD]"></span>Avg CGPA %</span>
          </div>
        </div>
      </section>

      ${
        (u.role === 'STUDENT' || u.role === 'PARENT') && myStudent
          ? `
        <section class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="card p-4">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-xs font-bold text-slate-900">Year & Semester Promotion Timeline</h2>
              <span class="badge badge-indigo">Year ${myStudent.currentYear} / Sem ${myStudent.currentSemester}</span>
            </div>
            ${
              (myStudent.promotionHistory || []).length
                ? `<div class="space-y-2">
                    ${myStudent.promotionHistory
                      .map(
                        (ph) => `
                      <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                        <div>
                          <div class="font-semibold text-slate-900">Year ${ph.fromYear} Sem ${ph.fromSem} to Year ${ph.toYear} Sem ${ph.toSem}</div>
                          <div class="text-[11px] text-slate-500">Batch ${esc(ph.batchId)} | ${esc(ph.dateStr)}</div>
                        </div>
                        <span class="badge badge-green">${esc(ph.outcome)}</span>
                      </div>`
                      )
                      .join('')}
                  </div>`
                : `<p class="text-xs text-slate-500 py-3">Currently in first academic cohort (${esc(myStudent.academicSession)}).</p>`
            }
          </div>

          <div class="card p-4">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-xs font-bold text-slate-900">Faculty Mentor Notes & Guidance</h2>
              <span class="text-[11px] text-slate-500">Mentor: <strong>${esc(myStudent.mentorName || 'Assigned Faculty')}</strong></span>
            </div>
            ${
              childMentorNotes.length
                ? `<div class="space-y-2">
                    ${childMentorNotes
                      .map(
                        (mn) => `
                      <div class="p-2.5 rounded-xl bg-blue-50/50 border border-blue-100 text-xs">
                        <div class="flex items-center justify-between">
                          <strong class="text-slate-900">${esc(mn.topic)}</strong>
                          <span class="text-[10.5px] text-slate-400">${esc(mn.dateStr)}</span>
                        </div>
                        <p class="text-slate-600 mt-1">${esc(mn.summary)}</p>
                        ${mn.followUpDate ? `<div class="text-[10.5px] text-[#1D63ED] mt-1">Next follow up: ${esc(mn.followUpDate)}</div>` : ''}
                      </div>`
                      )
                      .join('')}
                  </div>`
                : `<p class="text-xs text-slate-500 py-3">No mentor remarks logged yet for this semester.</p>`
            }
          </div>
        </section>`
          : ''
      }
    </div>
  `;

  root.querySelectorAll('[data-dash-nav]').forEach((el) => {
    el.addEventListener('click', () => navigateTo(el.dataset.dashNav));
  });
  root.querySelector('#btn-dash-parent-digest')?.addEventListener('click', () => {
    if (myStudent) openParentDigestModal(myStudent.studentId, getFutureCtx());
  });
  root.querySelector('#btn-dash-parent-grade')?.addEventListener('click', () => {
    if (myStudent) printGradeCard(myStudent.studentId);
  });
  root.querySelector('#btn-ack-emergency')?.addEventListener('click', async (e) => {
    await markNoticeRead(e.target.dataset.ackId, u);
    showToast('Emergency broadcast acknowledged.', 'success');
  });
  root.querySelectorAll('[data-select-row]').forEach((tr) => {
    tr.addEventListener('click', () => {
      appState.selectedTableRowId = tr.dataset.selectRow;
      renderDashboardView(root);
    });
  });
}

// ============================================================================
// VIEW 2: Students Directory, ID Cards, Condonation & Promotion Timeline
// ============================================================================
function renderStudentsView(root) {
  const s = getStore();
  const u = appState.user;
  const q = appState.searchQuery.toLowerCase();
  const list = getVisibleStudents().filter(
    (st) => !q || st.fullName.toLowerCase().includes(q) || st.studentId.toLowerCase().includes(q) || st.programCode.toLowerCase().includes(q)
  );

  const earlyWarnings = computeEarlyWarningList(list, s.marks);

  root.innerHTML = `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Students Directory & Early Warning Radar</h1>
          <p class="text-xs text-slate-500">Automated risk detection, parent verification digests, ID cards, and academic transcripts</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="btn-export-students-csv" class="btn-secondary text-xs">Export CSV</button>
          ${u.role === 'ADMIN' ? `<button type="button" id="btn-bulk-users-stu" class="btn-secondary text-xs">Bulk Upload Users</button><button type="button" id="btn-new-student" class="btn-primary text-xs">+ New Admission</button>` : ''}
        </div>
      </div>

      ${
        earlyWarnings.length
          ? `
        <div class="card p-4 border-l-4 border-l-red-500">
          <div class="flex items-center justify-between mb-2">
            <h2 class="text-xs font-bold text-slate-900">Early Warning Radar (${earlyWarnings.length} Students Need Attention)</h2>
            <span class="badge badge-red">Mentor Intervention Queue</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            ${earlyWarnings
              .slice(0, 3)
              .map(
                (ew) => `
              <div class="p-3 rounded-xl bg-red-50/50 border border-red-100 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <div class="font-bold text-slate-900 truncate">${esc(ew.student.fullName)}</div>
                  <div class="text-[11px] text-red-700 truncate">${esc(ew.flags.join(' | '))}</div>
                </div>
                <button type="button" class="btn-secondary text-[10.5px] py-1 px-2 shrink-0" data-parent-digest="${ew.student.studentId}">Parent Digest</button>
              </div>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }

      <div class="card p-4">
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead>
              <tr>
                <th>Student ID / Name</th>
                <th>Program</th>
                <th>Year / Sem</th>
                <th>CGPA / Backlogs</th>
                <th>Attendance</th>
                <th>Fee Balance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (st) => `
                <tr>
                  <td>
                    <div class="font-bold text-slate-900">${esc(st.fullName)}</div>
                    <div class="text-[11px] text-slate-400">${esc(st.studentId)} | ${esc(st.rollNo)}</div>
                  </td>
                  <td><span class="badge badge-indigo">${esc(st.programCode)}</span></td>
                  <td class="font-semibold">Y${st.currentYear} / Sem ${st.currentSemester}<div class="text-[10.5px] text-slate-400">${esc(st.enrollmentStatus)}</div></td>
                  <td>
                    <span class="font-bold">${st.cgpa}</span>
                    ${st.activeBacklogs > 0 ? `<span class="badge badge-amber ml-1">${st.activeBacklogs} BL</span>` : `<span class="badge badge-green ml-1">Clear</span>`}
                  </td>
                  <td>
                    <span class="font-bold ${st.overallAttendancePct < 75 ? 'text-rose-600' : 'text-emerald-600'}">${st.overallAttendancePct}%</span>
                    ${st.attendanceCondoned ? `<span class="badge badge-purple ml-1">Condoned</span>` : ''}
                  </td>
                  <td class="font-semibold ${st.balanceDue > 0 ? 'text-amber-600' : 'text-emerald-600'}">${st.balanceDue > 0 ? fmtINR(st.balanceDue) : 'Paid'}</td>
                  <td>
                    <div class="flex flex-wrap gap-1.5">
                      <button type="button" class="btn-secondary text-[11px] py-1 px-2" data-print-id="${st.studentId}">ID Card</button>
                      <button type="button" class="btn-secondary text-[11px] py-1 px-2" data-print-grade="${st.studentId}">Transcript</button>
                      <button type="button" class="btn-secondary text-[11px] py-1 px-2" data-parent-digest="${st.studentId}">Parent Digest</button>
                      ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-mentor-notes="${st.studentId}">Mentor Notes</button>` : ''}
                      ${u.role === 'ACCOUNTS' && st.balanceDue > 0 ? `<button type="button" class="btn-pill-sm" data-quick-fee="${st.studentId}">Collect Fee</button>` : ''}
                      ${u.role === 'ADMIN' ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-toggle-condone="${st.studentId}">${st.attendanceCondoned ? 'Uncondone' : 'Condone'}</button>` : ''}
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-export-students-csv')?.addEventListener('click', () => {
    downloadCsv(
      'unipulse-students.csv',
      ['StudentID', 'RollNo', 'FullName', 'Program', 'Year', 'Semester', 'Status', 'CGPA', 'Backlogs', 'AttendancePct', 'BalanceDue'],
      list.map((st) => [st.studentId, st.rollNo, st.fullName, st.programCode, st.currentYear, st.currentSemester, st.enrollmentStatus, st.cgpa, st.activeBacklogs, st.overallAttendancePct, st.balanceDue])
    );
  });

  root.querySelector('#btn-new-student')?.addEventListener('click', () => openNewAdmissionModal());
  root.querySelector('#btn-bulk-users-stu')?.addEventListener('click', () => openBulkUserUploadModal());

  root.querySelectorAll('[data-print-id]').forEach((b) => {
    b.addEventListener('click', () => printStudentIdCard(b.dataset.printId));
  });
  root.querySelectorAll('[data-print-grade]').forEach((b) => {
    b.addEventListener('click', () => printGradeCard(b.dataset.printGrade));
  });
  root.querySelectorAll('[data-parent-digest]').forEach((b) => {
    b.addEventListener('click', () => openParentDigestModal(b.dataset.parentDigest, getFutureCtx()));
  });
  root.querySelectorAll('[data-mentor-notes]').forEach((b) => {
    b.addEventListener('click', () => openMentorNotesModal(b.dataset.mentorNotes));
  });
  root.querySelectorAll('[data-quick-fee]').forEach((b) => {
    b.addEventListener('click', () => openCollectFeeModal(b.dataset.quickFee));
  });
  root.querySelectorAll('[data-toggle-condone]').forEach((b) => {
    b.addEventListener('click', async () => {
      const st = s.students.find((x) => x.studentId === b.dataset.toggleCondone);
      if (!st) return;
      await upsertDocument('students', st.studentId, { attendanceCondoned: !st.attendanceCondoned }, u, 'TOGGLE_CONDONATION');
      showToast(`Attendance condonation ${!st.attendanceCondoned ? 'enabled' : 'removed'} for ${st.fullName}`, 'success');
    });
  });
}

function openNewAdmissionModal() {
  const s = getStore();
  openModal(
    'New Student Admission',
    `
    <form id="form-new-admission" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Full Name</label><input name="fullName" class="field-input" required placeholder="e.g., Aditya Verma" /></div>
        <div><label class="field-label">Email</label><input name="email" type="email" class="field-input" required placeholder="aditya@unipulse.edu" /></div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="field-label">Program</label>
          <select name="programId" class="field-select">
            ${s.programs.map((p) => `<option value="${p.programId}">${esc(p.code)} ,  ${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div><label class="field-label">Phone</label><input name="phone" class="field-input" value="+91 98765 00099" /></div>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <div><label class="field-label">Year</label><input name="currentYear" type="number" min="1" max="4" value="1" class="field-input" /></div>
        <div><label class="field-label">Semester</label><input name="currentSemester" type="number" min="1" max="8" value="1" class="field-input" /></div>
        <div><label class="field-label">Scholarship %</label><input name="scholarshipPct" type="number" min="0" max="100" value="0" class="field-input" /></div>
      </div>
      <div class="pt-2 flex justify-end gap-2">
        <button type="button" class="btn-secondary" id="cancel-adm">Cancel</button>
        <button type="submit" class="btn-primary">Admit Student</button>
      </div>
    </form>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#cancel-adm').addEventListener('click', closeModal);
        dlg.querySelector('#form-new-admission').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const prog = s.programs.find((p) => p.programId === fd.get('programId')) || s.programs[0];
          const num = String(s.students.length + 1).padStart(3, '0');
          const studentId = `UNI-2026-${num}`;
          const totalFee = Number(prog.annualTuitionFee) + Number(prog.examFeePerSem);
          const sch = Number(fd.get('scholarshipPct') || 0);
          const netFee = Math.round(totalFee * (1 - sch / 100));

          await upsertDocument(
            'students',
            studentId,
            {
              studentId,
              rollNo: `26${prog.code.slice(0, 3)}${num}`,
              fullName: String(fd.get('fullName')).trim(),
              email: String(fd.get('email')).trim(),
              phone: String(fd.get('phone')).trim(),
              gender: 'O',
              dob: '2006-05-15',
              bloodGroup: 'O+',
              guardianName: 'Parent / Guardian',
              guardianPhone: '+91 94370 00000',
              deptId: prog.deptId,
              programId: prog.programId,
              programCode: prog.code,
              admissionYear: 2026,
              currentYear: Number(fd.get('currentYear')),
              currentSemester: Number(fd.get('currentSemester')),
              section: 'A',
              academicSession: s.settings.university.currentSession || '2026 to 2027',
              enrollmentStatus: 'ACTIVE',
              cgpa: 0,
              activeBacklogs: 0,
              overallAttendancePct: 100,
              attendanceCondoned: false,
              scholarshipPct: sch,
              totalFeeDue: netFee,
              paidFee: 0,
              balanceDue: netFee,
              mentorUid: 'demo-faculty-uid',
              mentorName: 'Prof. Siddharth Sen',
              hostelRoom: 'Day Scholar',
              userUid: '',
              enrolledElectives: [],
              promotionHistory: []
            },
            appState.user,
            'NEW_ADMISSION'
          );
          closeModal();
          showToast(`Admitted ${studentId} successfully.`, 'success');
        });
      }
    }
  );
}

function openMentorNotesModal(studentId) {
  const s = getStore();
  const u = appState.user;
  const st = s.students.find((x) => x.studentId === studentId);
  if (!st) return;
  const notes = s.mentorNotes.filter((n) => n.studentId === studentId);
  openModal(
    `Mentor Notes & Counseling Log (${st.fullName})`,
    `
    <div class="space-y-4">
      <div class="space-y-2 max-h-56 overflow-y-auto">
        ${
          notes.length
            ? notes
                .map(
                  (mn) => `
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div class="flex items-center justify-between">
                  <strong class="text-slate-900">${esc(mn.topic)}</strong>
                  <span class="text-[10.5px] text-slate-400">${esc(mn.dateStr)}</span>
                </div>
                <p class="text-slate-600 mt-1">${esc(mn.summary)}</p>
                ${mn.followUpDate ? `<div class="text-[10.5px] text-[#1D63ED] mt-1">Follow up: ${esc(mn.followUpDate)}</div>` : ''}
              </div>`
                )
                .join('')
            : '<p class="text-xs text-slate-500">No mentor notes logged yet for this student.</p>'
        }
      </div>
      <form id="form-mentor-note" class="space-y-3 pt-3 border-t border-slate-100">
        <div><label class="field-label">Topic</label><input name="topic" class="field-input" required placeholder="Attendance review, backlog study plan..." /></div>
        <div><label class="field-label">Counseling Summary</label><textarea name="summary" rows="2" class="field-textarea" required placeholder="Action items discussed with student or parent..."></textarea></div>
        <div><label class="field-label">Next Follow Up Date</label><input name="followUpDate" type="date" class="field-input" value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}" /></div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Save Mentor Note</button></div>
      </form>
    </div>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-mentor-note').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          await upsertDocument(
            'mentorNotes',
            null,
            {
              studentId: st.studentId,
              mentorUid: u.uid,
              dateStr: new Date().toISOString().slice(0, 10),
              topic: String(fd.get('topic')).trim(),
              summary: String(fd.get('summary')).trim(),
              followUpDate: fd.get('followUpDate') || ''
            },
            u,
            'ADD_MENTOR_NOTE'
          );
          closeModal();
          showToast(`Saved mentor note for ${st.fullName}.`, 'success');
        });
      }
    }
  );
}

// ============================================================================
// VIEW 3: Departments, Atomic HOD Handover & Subject-Wise Course Assignments
// ============================================================================
function renderCoursesView(root) {
  const s = getStore();
  const u = appState.user;
  const myStudent = getCurrentStudentRecord();
  const isScopedLearner = u.role === 'STUDENT' || u.role === 'PARENT';
  const emergencyNotice = s.notices.find((n) => n.isEmergency);
  const emergencyRead = emergencyNotice && (emergencyNotice.readByUids || []).includes(u.uid);

  const deptFilter = appState.courseDeptFilter || 'ALL';
  const visibleDepts =
    u.role === 'HOD' && u.departmentId && u.departmentId !== 'ALL'
      ? s.departments.filter((d) => d.deptId === u.departmentId)
      : deptFilter === 'ALL'
        ? s.departments
        : s.departments.filter((d) => d.deptId === deptFilter);

  const visibleCourses = s.courses.filter((c) => {
    if (u.role === 'HOD' && u.departmentId && u.departmentId !== 'ALL' && c.deptId !== u.departmentId) return false;
    if (deptFilter !== 'ALL' && c.deptId !== deptFilter) return false;
    if (appState.courseFacultyOnly && u.role === 'FACULTY' && c.facultyUid !== u.uid) return false;
    return true;
  });

  const myEnrollments =
    isScopedLearner && myStudent
      ? (s.courseEnrollments || []).filter((e) => e.studentId === myStudent.studentId)
      : [];

  const coursesHeaderTitle =
    u.role === 'ADMIN'
      ? 'Departments, HOD Handover &amp; Subject Assignments'
      : u.role === 'HOD'
        ? 'Department Courses &amp; Subject Rosters'
        : u.role === 'FACULTY'
          ? 'Courses &amp; Assigned Subject Rosters'
          : 'Assigned Subjects &amp; Course Catalog';

  const coursesHeaderSubtitle =
    u.role === 'ADMIN'
      ? 'Manage unlimited departments, atomic HOD rotations, CBCS courses, and subject wise student rosters'
      : u.role === 'HOD'
        ? 'Manage department courses and assign cohorts or individual students to each subject'
        : u.role === 'FACULTY'
          ? 'Review teaching courses, inspect subject wise student rosters, and export class lists'
          : 'Review assigned subjects, faculty allocations, and the university CBCS course catalog';

  root.innerHTML = `
    <div class="space-y-5">
      ${
        emergencyNotice
          ? `
        <div class="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-red-900">
            <span class="badge badge-red mr-1.5">URGENT BROADCAST</span>
            <strong>${esc(emergencyNotice.title)}:</strong> ${esc(emergencyNotice.body)}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-[11px] font-semibold text-red-700">${(emergencyNotice.readByUids || []).length} read</span>
            ${emergencyRead ? '<span class="badge badge-green">Acknowledged</span>' : `<button type="button" id="btn-ack-emergency" data-ack-id="${emergencyNotice.id}" class="btn-danger-soft text-[11px] py-1">Mark as Read</button>`}
          </div>
        </div>`
          : ''
      }
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">${coursesHeaderTitle}</h1>
          <p class="text-xs text-slate-500">${coursesHeaderSubtitle}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${u.role === 'ADMIN' ? '<button type="button" id="btn-new-dept" class="btn-secondary text-xs">+ Add Department</button>' : ''}
          ${['ADMIN', 'HOD'].includes(u.role) ? '<button type="button" id="btn-new-course" class="btn-primary text-xs">+ Add Course</button>' : ''}
        </div>
      </div>

      ${
        isScopedLearner && myStudent
          ? `
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 class="text-sm font-extrabold text-slate-900">${u.role === 'PARENT' ? `Assigned Subjects for ${esc(myStudent.fullName)}` : 'My Assigned Subjects'} (${myEnrollments.length})</h2>
              <p class="text-xs text-slate-500">${esc(myStudent.programCode)} | Year ${myStudent.currentYear} / Sem ${myStudent.currentSemester} | Section ${esc(myStudent.section || 'A')}</p>
            </div>
            <span class="badge badge-indigo">${esc(myStudent.academicSession)}</span>
          </div>
          ${
            myEnrollments.length
              ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  ${myEnrollments
                    .map(
                      (en) => `
                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-[#1D63ED]">${esc(en.courseCode)}</span>
                        <span class="badge ${en.enrollmentType === 'ELECTIVE' ? 'badge-purple' : en.enrollmentType === 'BACKLOG' ? 'badge-amber' : 'badge-green'}">${esc(en.enrollmentType)}</span>
                      </div>
                      <div class="font-semibold text-slate-900">${esc(en.courseTitle)}</div>
                      <div class="text-[11px] text-slate-500">Faculty: ${esc(en.facultyName || 'TBA')} | Sec ${esc(en.section)}</div>
                    </div>`
                    )
                    .join('')}
                </div>`
              : '<p class="text-xs text-slate-500">No explicit subject assignments recorded yet.</p>'
          }
        </div>`
          : ''
      }

      <!-- Department Filter & Scalable Controls -->
      <div class="card p-3.5 flex flex-wrap items-center gap-3">
        <select id="course-dept-filter" class="field-select text-xs w-auto">
          <option value="ALL">All Departments (${s.departments.length})</option>
          ${s.departments.map((d) => `<option value="${esc(d.deptId)}" ${deptFilter === d.deptId ? 'selected' : ''}>${esc(d.code)} | ${esc(d.name)}</option>`).join('')}
        </select>
        ${
          u.role === 'FACULTY'
            ? `<label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer"><input type="checkbox" id="chk-faculty-courses" ${appState.courseFacultyOnly ? 'checked' : ''} /> Only my assigned courses</label>`
            : ''
        }
        <span class="ml-auto text-xs font-semibold text-slate-500">${visibleDepts.length} Dept(s) | ${visibleCourses.length} Course(s) | ${(s.courseEnrollments || []).length} Subject Assignments</span>
      </div>

      <!-- Departments & Atomic HOD Handover Cards -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        ${visibleDepts
          .map((d) => {
            const dCourses = s.courses.filter((c) => c.deptId === d.deptId).length;
            const dStudents = s.students.filter((st) => st.deptId === d.deptId).length;
            const histCount = (d.hodHistory || []).length;
            return `
            <div class="card p-4 flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="badge badge-indigo">${esc(d.code)}</span>
                  <span class="text-[11px] text-slate-400">${esc(d.building)}</span>
                </div>
                <div class="font-extrabold text-sm text-slate-900">${esc(d.name)}</div>
                <div class="text-xs text-slate-500 mt-1">HOD: <strong class="text-slate-800">${esc(d.hodName || 'Unassigned')}</strong></div>
                <div class="text-[11px] text-slate-400 mt-1">${dCourses} Course(s) | ${dStudents} Student(s)${histCount ? ` | ${histCount} past HOD term(s)` : ''}</div>
              </div>
              ${
                u.role === 'ADMIN'
                  ? `<div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button type="button" class="btn-secondary text-[11px] py-1 px-2.5" data-hod-handover="${esc(d.deptId)}">Change / Handover HOD</button>
                    </div>`
                  : ''
              }
            </div>`;
          })
          .join('')}
      </div>

      <!-- CBCS Course Catalog & Subject-Wise Assignment Roster -->
      <div class="card p-5">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 class="text-sm font-extrabold text-slate-900">CBCS Course Catalog &amp; Subject Rosters (${visibleCourses.length})</h2>
        </div>
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead>
              <tr><th>Code</th><th>Course Title</th><th>Type</th><th>Year / Sem</th><th>Credits</th><th>Faculty</th><th>Assigned</th>${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? '<th>Roster</th>' : ''}</tr>
            </thead>
            <tbody>
              ${visibleCourses
                .map((c) => {
                  const assignedCount = (s.courseEnrollments || []).filter((e) => e.courseId === c.courseId).length;
                  const displayCount = Math.max(assignedCount, Number(c.enrolledCount || 0));
                  return `
                <tr>
                  <td class="font-bold text-[#1D63ED]">${esc(c.code)}</td>
                  <td class="font-semibold">${esc(c.title)}</td>
                  <td><span class="badge ${c.type === 'ELECTIVE' ? 'badge-purple' : 'badge-slate'}">${esc(c.type)}</span></td>
                  <td>Y${c.year} / Sem ${c.semester}</td>
                  <td class="font-bold">${c.credits}</td>
                  <td>${esc(c.facultyName)}</td>
                  <td><span class="font-semibold text-slate-900">${assignedCount}</span> <span class="text-[11px] text-slate-400">mapped (${displayCount}/${c.maxSeats})</span></td>
                  ${
                    ['ADMIN', 'HOD'].includes(u.role)
                      ? `<td><button type="button" class="btn-pill-sm" data-assign-course="${esc(c.courseId)}">Assign Students</button></td>`
                      : u.role === 'FACULTY'
                        ? `<td><button type="button" class="btn-secondary text-[11px] py-1 px-2.5" data-view-roster="${esc(c.courseId)}">View Roster</button></td>`
                        : ''
                  }
                </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-ack-emergency')?.addEventListener('click', async (e) => {
    await markNoticeRead(e.target.dataset.ackId, u);
    showToast('Emergency broadcast acknowledged.', 'success');
  });

  root.querySelector('#course-dept-filter')?.addEventListener('change', (e) => {
    appState.courseDeptFilter = e.target.value;
    renderCoursesView(root);
  });

  root.querySelector('#chk-faculty-courses')?.addEventListener('change', (e) => {
    appState.courseFacultyOnly = Boolean(e.target.checked);
    renderCoursesView(root);
  });

  root.querySelector('#btn-new-dept')?.addEventListener('click', () => openAddDepartmentModal());

  root.querySelectorAll('[data-hod-handover]').forEach((b) => {
    b.addEventListener('click', () => openHodHandoverModal(b.dataset.hodHandover));
  });

  root.querySelectorAll('[data-assign-course]').forEach((b) => {
    b.addEventListener('click', () => openSubjectAssignmentModal(b.dataset.assignCourse, false));
  });

  root.querySelectorAll('[data-view-roster]').forEach((b) => {
    b.addEventListener('click', () => openSubjectAssignmentModal(b.dataset.viewRoster, true));
  });

  root.querySelector('#btn-new-course')?.addEventListener('click', () => {
    openModal(
      'Add CBCS Course',
      `
      <form id="form-new-course" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Course Code</label><input name="code" class="field-input" required placeholder="CS401" /></div>
          <div><label class="field-label">Type</label><select name="type" class="field-select"><option>CORE</option><option>LAB</option><option>ELECTIVE</option></select></div>
        </div>
        <div><label class="field-label">Course Title</label><input name="title" class="field-input" required placeholder="Artificial Intelligence & Machine Learning" /></div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="field-label">Department</label><select name="deptId" class="field-select">${s.departments.map((d) => `<option value="${esc(d.deptId)}">${esc(d.code)}</option>`).join('')}</select></div>
          <div><label class="field-label">Program</label><select name="programId" class="field-select">${s.programs.map((p) => `<option value="${esc(p.programId)}">${esc(p.code)}</option>`).join('')}</select></div>
          <div><label class="field-label">Semester</label><input name="semester" type="number" min="1" max="8" value="4" class="field-input" /></div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="field-label">Credits</label><input name="credits" type="number" min="1" max="6" value="4" class="field-input" /></div>
          <div><label class="field-label">Assigned Faculty</label><input name="facultyName" class="field-input" value="Prof. Siddharth Sen" /></div>
          <div><label class="field-label">Max Seats</label><input name="maxSeats" type="number" min="10" max="200" value="60" class="field-input" /></div>
        </div>
        <div class="flex justify-end pt-1"><button type="submit" class="btn-primary text-xs">Save Course</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-course').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const prog = s.programs.find((p) => p.programId === fd.get('programId')) || s.programs[0];
            const deptId = sanitizeDocId(fd.get('deptId')) || prog.deptId;
            const code = sanitizeDocId(String(fd.get('code') || '').toUpperCase());
            if (!code) {
              showToast('Course code must be 2 to 40 letters, numbers, hyphens, or underscores.', 'error');
              return;
            }
            const sem = Number(fd.get('semester') || 1);
            await upsertDocument(
              'courses',
              code,
              {
                courseId: code,
                code,
                title: String(fd.get('title')).trim(),
                deptId,
                programId: prog.programId,
                year: Math.ceil(sem / 2),
                semester: sem,
                credits: Number(fd.get('credits') || 4),
                type: fd.get('type'),
                maxSeats: Number(fd.get('maxSeats') || 60),
                enrolledCount: 0,
                facultyUid: u.uid,
                facultyName: String(fd.get('facultyName') || u.fullName).trim(),
                syllabusUnits: ['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4'],
                status: 'ACTIVE'
              },
              u,
              'CREATE_COURSE'
            );
            closeModal();
            showToast(`Added course ${code}.`, 'success');
          });
        }
      }
    );
  });
}

function openAddDepartmentModal() {
  const s = getStore();
  const u = appState.user;
  if (!u || u.role !== 'ADMIN') return;
  const staffCandidates = s.users.filter((x) => ['FACULTY', 'HOD', 'ADMIN'].includes(x.role) && x.status === 'ACTIVE');

  openModal(
    'Add University Department',
    `
    <form id="form-new-dept" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Department Code</label><input name="code" class="field-input uppercase" required placeholder="MECH" /></div>
        <div><label class="field-label">Academic Building</label><input name="building" class="field-input" required placeholder="Visvesvaraya Block" /></div>
      </div>
      <div><label class="field-label">Department Full Name</label><input name="name" class="field-input" required placeholder="Mechanical Engineering" /></div>
      <div>
        <label class="field-label">Initial Department Head (Optional)</label>
        <select name="hodUid" class="field-select">
          <option value="">Assign later</option>
          ${staffCandidates.map((st) => `<option value="${esc(st.uid)}">${esc(st.fullName)} (${esc(st.role)} | ${esc(st.email)})</option>`).join('')}
        </select>
      </div>
      <div class="flex justify-end pt-1"><button type="submit" class="btn-primary text-xs">Create Department</button></div>
    </form>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-new-dept').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const cleanCode = sanitizeDocId(String(fd.get('code') || '').toUpperCase().replace(/^DEPT-/, ''));
          if (!cleanCode) {
            showToast('Department code must contain only letters and numbers (for example MECH, CIVIL, LAW).', 'error');
            return;
          }
          const deptId = `DEPT-${cleanCode}`;
          const hodUid = String(fd.get('hodUid') || '').trim();
          const hodUser = staffCandidates.find((x) => x.uid === hodUid);
          await upsertDocument(
            'departments',
            deptId,
            {
              deptId,
              code: cleanCode,
              name: String(fd.get('name')).trim(),
              building: String(fd.get('building')).trim(),
              hodUid: hodUser ? hodUser.uid : '',
              hodName: hodUser ? hodUser.fullName : 'Unassigned',
              status: 'ACTIVE',
              hodHistory: []
            },
            u,
            'CREATE_DEPARTMENT'
          );
          if (hodUser) {
            await handoverDepartmentHod(deptId, hodUser.uid, 'Initial HOD appointment', u);
          }
          closeModal();
          showToast(`Created department ${cleanCode} (${deptId}).`, 'success');
        });
      }
    }
  );
}

function openHodHandoverModal(deptId) {
  const s = getStore();
  const u = appState.user;
  if (!u || u.role !== 'ADMIN') return;
  const dept = s.departments.find((d) => d.deptId === deptId || d.id === deptId);
  if (!dept) return;

  const eligibleStaff = s.users.filter((x) => ['FACULTY', 'HOD', 'ADMIN'].includes(x.role) && x.status === 'ACTIVE');

  openModal(
    `Atomic HOD Handover (${dept.code})`,
    `
    <div class="space-y-4">
      <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 text-xs space-y-1">
        <div class="font-bold text-slate-900">${esc(dept.name)} (${esc(dept.deptId)})</div>
        <div class="text-slate-600">Current HOD: <strong>${esc(dept.hodName || 'Unassigned')}</strong></div>
        <div class="text-[11px] text-slate-500">Handover atomically updates the previous HOD back to Faculty, promotes the newly selected staff member to HOD for ${esc(dept.code)}, and logs the rotation in Audit Logs.</div>
      </div>

      <form id="form-hod-handover" class="space-y-3">
        <div>
          <label class="field-label">Appoint New Department Head</label>
          <select name="newHodUid" class="field-select" required>
            ${eligibleStaff
              .map(
                (st) => `<option value="${esc(st.uid)}" ${st.uid === dept.hodUid ? 'selected' : ''}>${esc(st.fullName)} (${esc(st.role)} | ${esc(st.departmentId || 'ALL')})</option>`
              )
              .join('')}
          </select>
        </div>
        <div>
          <label class="field-label">Handover Order / Reason</label>
          <input name="note" class="field-input" value="Scheduled academic department HOD rotation" required />
        </div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Confirm Atomic Handover</button></div>
      </form>

      <div class="pt-3 border-t border-slate-100">
        <div class="text-xs font-bold text-slate-800 mb-2">Previous HOD Tenure History (${(dept.hodHistory || []).length})</div>
        <div class="space-y-1.5 max-h-40 overflow-y-auto">
          ${
            (dept.hodHistory || []).length
              ? dept.hodHistory
                  .map(
                    (h) => `
                  <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-[11px] flex items-center justify-between gap-2">
                    <div><strong>${esc(h.hodName)}</strong><div class="text-slate-500">${esc(h.note || '')}</div></div>
                    <span class="text-slate-400 shrink-0">${esc(h.fromDate)} to ${esc(h.toDate)}</span>
                  </div>`
                  )
                  .join('')
              : '<p class="text-[11px] text-slate-400">No previous HOD transitions recorded yet.</p>'
          }
        </div>
      </div>
    </div>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-hod-handover').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const res = await handoverDepartmentHod(dept.deptId, fd.get('newHodUid'), fd.get('note'), u);
            closeModal();
            showToast(`HOD handover complete: ${res.newHod.fullName} is now HOD of ${dept.code}.`, 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      }
    }
  );
}

function openSubjectAssignmentModal(courseId, readOnly = false) {
  const s = getStore();
  const u = appState.user;
  const course = s.courses.find((c) => c.courseId === courseId || c.id === courseId);
  if (!course) return;

  const roster = (s.courseEnrollments || []).filter((e) => e.courseId === course.courseId);
  const enrolledIds = new Set(roster.map((e) => e.studentId));
  const eligibleStudents = getVisibleStudents()
    .filter((st) => st.enrollmentStatus === 'ACTIVE')
    .sort((a, b) => Number(enrolledIds.has(a.studentId)) - Number(enrolledIds.has(b.studentId)));

  openModal(
    `${readOnly ? 'Subject Roster' : 'Assign Students'}: ${course.code} (${course.title})`,
    `
    <div class="space-y-4">
      <div class="p-3 rounded-xl bg-blue-50/70 border border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <strong>${esc(course.code)}</strong> | Sem ${course.semester} | ${course.credits} Credits | Faculty: <strong>${esc(course.facultyName)}</strong>
        </div>
        <span class="badge badge-indigo">${roster.length} Assigned / ${course.maxSeats} Max</span>
      </div>

      ${
        !readOnly
          ? `
        <!-- 1-Click Cohort Bulk Subject Assignment -->
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div class="text-xs font-bold text-slate-900">Bulk Assign Entire Cohort (1 Click Batch)</div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select id="asg-prog" class="field-select text-xs">
              ${s.programs.map((p) => `<option value="${esc(p.programId)}" ${p.programId === course.programId ? 'selected' : ''}>${esc(p.code)}</option>`).join('')}
            </select>
            <input id="asg-sem" type="number" min="1" max="8" value="${course.semester}" class="field-input text-xs" title="Semester" />
            <select id="asg-sec" class="field-select text-xs">
              <option value="ALL">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
            </select>
            <select id="asg-type" class="field-select text-xs">
              <option value="CORE" ${course.type === 'CORE' ? 'selected' : ''}>CORE</option>
              <option value="LAB" ${course.type === 'LAB' ? 'selected' : ''}>LAB</option>
              <option value="ELECTIVE" ${course.type === 'ELECTIVE' ? 'selected' : ''}>ELECTIVE</option>
              <option value="BACKLOG">BACKLOG</option>
            </select>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span id="asg-match-hint" class="text-[11px] text-slate-500">Matches active students in selected program, semester, and section.</span>
            <button type="button" id="btn-bulk-assign-cohort" class="btn-primary text-xs">Assign Matching Cohort</button>
          </div>
        </div>

        <!-- Individual Student Assign (Elective / Backlog Repeater) -->
        <div class="flex flex-wrap items-center gap-2">
          <select id="asg-single-stu" class="field-select text-xs flex-1 min-w-[200px]">
            ${eligibleStudents
              .map(
                (st) => `<option value="${esc(st.studentId)}">${esc(st.fullName)} (${esc(st.rollNo)} | ${esc(st.programCode)} Sem ${st.currentSemester})${enrolledIds.has(st.studentId) ? ' [Assigned]' : ''}</option>`
              )
              .join('')}
          </select>
          <select id="asg-single-type" class="field-select text-xs w-auto">
            <option value="${esc(course.type)}">${esc(course.type)}</option>
            <option value="ELECTIVE">ELECTIVE</option>
            <option value="BACKLOG">BACKLOG</option>
          </select>
          <button type="button" id="btn-assign-single-stu" class="btn-secondary text-xs shrink-0">+ Assign Student</button>
        </div>`
          : ''
      }

      <!-- Enrolled Roster Table -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-bold text-slate-900">Assigned Student Roster (${roster.length})</h3>
          <button type="button" id="btn-export-roster-csv" class="btn-secondary text-[11px] py-1 px-2.5">Export Roster CSV</button>
        </div>
        <div class="erp-table-wrap max-h-60 overflow-y-auto border border-slate-100 rounded-xl">
          <table class="erp-table text-xs">
            <thead><tr><th>Student</th><th>Roll No</th><th>Section</th><th>Type</th>${!readOnly ? '<th>Action</th>' : ''}</tr></thead>
            <tbody>
              ${
                roster.length
                  ? roster
                      .map(
                        (r) => `
                      <tr>
                        <td class="font-bold text-slate-900">${esc(r.studentName)}<div class="text-[10.5px] font-normal text-slate-400">${esc(r.studentId)}</div></td>
                        <td>${esc(r.rollNo)}</td>
                        <td>Sec ${esc(r.section || 'A')}</td>
                        <td><span class="badge ${r.enrollmentType === 'ELECTIVE' ? 'badge-purple' : r.enrollmentType === 'BACKLOG' ? 'badge-amber' : 'badge-green'}">${esc(r.enrollmentType)}</span></td>
                        ${!readOnly ? `<td><button type="button" class="btn-danger-soft text-[11px] py-1" data-rm-enroll="${esc(r.id)}">Remove</button></td>` : ''}
                      </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="${readOnly ? 4 : 5}" class="text-center text-slate-400 py-4">No students assigned to ${esc(course.code)} yet.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
    `,
    {
      large: true,
      onOpen: (dlg) => {
        const progEl = dlg.querySelector('#asg-prog');
        const semEl = dlg.querySelector('#asg-sem');
        const secEl = dlg.querySelector('#asg-sec');
        const typeEl = dlg.querySelector('#asg-type');
        const hintEl = dlg.querySelector('#asg-match-hint');

        const getMatchingCohort = () => {
          const pId = progEl?.value;
          const sem = Number(semEl?.value || 0);
          const sec = secEl?.value || 'ALL';
          return eligibleStudents.filter(
            (st) => st.programId === pId && Number(st.currentSemester) === sem && (sec === 'ALL' || (st.section || 'A') === sec)
          );
        };

        const refreshHint = () => {
          if (!hintEl) return;
          const matches = getMatchingCohort();
          hintEl.textContent = `${matches.length} active student(s) match selected program, semester, and section.`;
        };
        [progEl, semEl, secEl].forEach((el) => el?.addEventListener('change', refreshHint));
        refreshHint();

        dlg.querySelector('#btn-bulk-assign-cohort')?.addEventListener('click', async () => {
          const matches = getMatchingCohort();
          if (!matches.length) {
            showToast('No active students match those cohort filters.', 'warning');
            return;
          }
          const res = await assignStudentsToCourseBatch(
            course.courseId,
            matches.map((x) => x.studentId),
            typeEl.value,
            secEl.value === 'ALL' ? '' : secEl.value,
            u
          );
          showToast(`Assigned ${res.assigned} student(s) to ${course.code}.`, 'success');
          openSubjectAssignmentModal(course.courseId, readOnly);
        });

        dlg.querySelector('#btn-assign-single-stu')?.addEventListener('click', async () => {
          const sid = dlg.querySelector('#asg-single-stu')?.value;
          const tVal = dlg.querySelector('#asg-single-type')?.value || course.type;
          if (!sid) return;
          await assignStudentsToCourseBatch(course.courseId, [sid], tVal, '', u);
          showToast(`Assigned ${sid} to ${course.code}.`, 'success');
          openSubjectAssignmentModal(course.courseId, readOnly);
        });

        dlg.querySelectorAll('[data-rm-enroll]').forEach((b) => {
          b.addEventListener('click', async () => {
            await removeStudentFromCourse(b.dataset.rmEnroll, course.courseId, u);
            showToast(`Removed student from ${course.code}.`, 'info');
            openSubjectAssignmentModal(course.courseId, readOnly);
          });
        });

        dlg.querySelector('#btn-export-roster-csv')?.addEventListener('click', () => {
          downloadCsv(
            `unipulse-roster-${course.code.toLowerCase()}.csv`,
            ['CourseCode', 'StudentID', 'RollNo', 'StudentName', 'Section', 'EnrollmentType', 'Faculty'],
            roster.map((r) => [r.courseCode, r.studentId, r.rollNo, r.studentName, r.section, r.enrollmentType, r.facultyName])
          );
        });
      }
    }
  );
}

// ============================================================================
// VIEW 4: Classroom Rotating 45s QR Attendance & <75% Shortage Tracker
// ============================================================================
function renderAttendanceView(root) {
  const s = getStore();
  const u = appState.user;
  const qrEnabled = isFeatureEnabled('rotatingQrAttendance', s.settings.features);
  const minPct = Number(s.settings.university.minAttendancePct || 75);
  const shortageStudents = getVisibleStudents().filter((st) => Number(st.overallAttendancePct) < minPct);
  const activeQr = s.qrSessions.find((q) => q.status === 'ACTIVE');
  const visibleAttendance =
    u.role === 'STUDENT' || u.role === 'PARENT'
      ? s.attendance.filter((a) => a.studentId === u.linkedStudentId)
      : s.attendance;
  const myStudent = getCurrentStudentRecord();

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Classroom Attendance &amp; Rotating QR</h1>
          <p class="text-xs text-neutral-500">45 second rotating classroom QR codes with server verified expiry and below ${minPct}% attendance tracking</p>
        </div>
      </div>

      ${
        qrEnabled
          ? `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          ${
            ['ADMIN', 'HOD', 'FACULTY'].includes(u.role)
              ? `
            <div class="card p-5">
              <div class="flex items-center justify-between mb-3">
                <h2 class="text-sm font-extrabold text-slate-900">Projector Rotating QR Session</h2>
                <span class="badge badge-indigo">45s Server Expiry</span>
              </div>
              <div class="flex gap-2 mb-4">
                <select id="qr-course-select" class="field-select text-xs">
                  ${s.courses.map((c) => `<option value="${c.courseId}">${esc(c.code)} ,  ${esc(c.title)}</option>`).join('')}
                </select>
                <button type="button" id="btn-launch-qr" class="btn-primary text-xs shrink-0">Start / Rotate QR</button>
              </div>
              <div id="qr-projector-stage" class="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#F5F9FF] border border-[#DBEAFE]">
                ${
                  activeQr
                    ? `
                  <div class="qr-ring-wrap">
                    <svg class="qr-ring-svg" viewBox="0 0 210 210">
                      <circle class="qr-ring-bg" cx="105" cy="105" r="98"/>
                      <circle id="qr-ring-circle" class="qr-ring-progress" cx="105" cy="105" r="98" stroke-dasharray="615.75" stroke-dashoffset="0"/>
                    </svg>
                    ${generateSvgQr(activeQr.token, 136)}
                  </div>
                  <div class="mt-3 text-center">
                    <div class="text-xs text-slate-500">Live Session Token (${esc(activeQr.courseCode)})</div>
                    <div class="text-lg font-extrabold tracking-widest text-[#1D63ED] select-all">${esc(activeQr.token)}</div>
                    <div id="qr-countdown-text" class="text-xs font-bold text-slate-600 mt-1">Expires in 45s | ${(activeQr.presentStudentIds || []).length} checked in</div>
                  </div>`
                    : `<p class="text-xs text-slate-500 py-8">Click <strong>Start / Rotate QR</strong> to launch a 45-second classroom attendance code.</p>`
                }
              </div>
            </div>`
              : u.role === 'PARENT' && myStudent
                ? `
            <div class="card p-5 space-y-3">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-extrabold text-slate-900">Child Attendance Overview</h2>
                <span class="badge ${Number(myStudent.overallAttendancePct) >= minPct ? 'badge-green' : 'badge-red'}">${myStudent.overallAttendancePct}% Overall</span>
              </div>
              <p class="text-xs text-slate-600">Viewing verified classroom attendance records for <strong>${esc(myStudent.fullName)}</strong> (${esc(myStudent.programCode)} Sem ${myStudent.currentSemester}). Minimum required threshold is <strong>${minPct}%</strong>.</p>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex items-center justify-between">
                <span>Faculty Mentor: <strong>${esc(myStudent.mentorName || 'Assigned Faculty')}</strong></span>
                <span class="badge ${myStudent.attendanceCondoned ? 'badge-purple' : 'badge-slate'}">${myStudent.attendanceCondoned ? 'Condonation Active' : 'Standard Policy'}</span>
              </div>
            </div>`
                : `
            <div class="card p-5">
              <h2 class="text-sm font-extrabold text-slate-900 mb-2">Student Classroom QR Check In</h2>
              <p class="text-xs text-neutral-500 mb-4">Enter or scan the live 45 second code projected by your faculty to record classroom attendance.</p>
              ${activeQr ? `<div class="mb-3 p-2.5 rounded-xl bg-blue-50 border border-blue-100 text-xs text-blue-800">Active Classroom Session Detected: <strong class="select-all">${esc(activeQr.token)}</strong> (${esc(activeQr.courseCode)})</div>` : ''}
              <form id="form-qr-checkin" class="flex gap-2">
                <input id="input-qr-token" class="field-input uppercase font-bold tracking-wider" placeholder="e.g., UP-CS301-XXXXX" value="${activeQr ? esc(activeQr.token) : ''}" required />
                <button type="submit" class="btn-primary shrink-0">Check In</button>
              </form>
            </div>`
          }

          <!-- <75% Attendance Shortage Alert Panel -->
          <div class="card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-sm font-extrabold text-slate-900">&lt;${minPct}% Attendance Shortage Alerts</h2>
              <span class="badge badge-red">${shortageStudents.length} Flagged</span>
            </div>
            ${
              shortageStudents.length
                ? `<div class="space-y-2.5">
                    ${shortageStudents
                      .map(
                        (st) => `
                      <div class="flex items-center justify-between p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                        <div>
                          <div class="text-xs font-bold text-slate-900">${esc(st.fullName)} <span class="text-slate-400">(${esc(st.studentId)})</span></div>
                          <div class="text-[11px] text-rose-600 font-semibold">${st.overallAttendancePct}% Attendance | ${esc(st.programCode)} Sem ${st.currentSemester}</div>
                        </div>
                        <a href="https://wa.me/${st.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`UniPulse Alert: Dear ${st.fullName}, your attendance is ${st.overallAttendancePct}% (below ${minPct}%). Please attend classes regularly.`)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-[11px] py-1 px-2.5">WhatsApp Alert</a>
                      </div>`
                      )
                      .join('')}
                  </div>`
                : `<p class="text-xs text-emerald-600 font-semibold py-6 text-center">All visible students meet the ${minPct}% attendance requirement.</p>`
            }
          </div>
        </div>`
          : `<div class="card p-4 text-xs text-amber-700 bg-amber-50 border-amber-200">Rotating QR Attendance is currently OFF in Feature Store. Manual attendance ledger remains active below.</div>`
      }

      <!-- Recent Attendance Ledger -->
      <div class="card p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-extrabold text-slate-900">Recent Attendance Records (${visibleAttendance.length})</h2>
          ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? `<button type="button" id="btn-manual-att" class="btn-secondary text-xs">+ Manual Mark</button>` : ''}
        </div>
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead><tr><th>Date</th><th>Course</th><th>Student</th><th>Status</th><th>Method</th></tr></thead>
            <tbody>
              ${visibleAttendance
                .slice(0, 15)
                .map(
                  (a) => `
                <tr>
                  <td>${esc(a.dateStr)}</td>
                  <td class="font-bold text-[#1D63ED]">${esc(a.courseCode)}</td>
                  <td class="font-semibold">${esc(a.studentName)} <span class="text-[11px] text-slate-400">(${esc(a.studentId)})</span></td>
                  <td><span class="badge ${a.status === 'PRESENT' ? 'badge-green' : 'badge-red'}">${esc(a.status)}</span></td>
                  <td><span class="badge badge-slate">${esc(a.verifiedVia)}</span></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  // Wire Rotating QR Launch
  root.querySelector('#btn-launch-qr')?.addEventListener('click', async () => {
    const courseId = root.querySelector('#qr-course-select').value;
    const course = s.courses.find((c) => c.courseId === courseId) || s.courses[0];
    const sess = await startRotatingQrSession({ course, actor: u });
    appState.activeQrSession = sess;
    showToast(`Live 45s QR started for ${course.code}: ${sess.token}`, 'success');
    renderAttendanceView(root);
    startQrCountdownVisual(sess);
  });

  if (activeQr) startQrCountdownVisual(activeQr);

  // Wire Student Check-In
  root.querySelector('#form-qr-checkin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = root.querySelector('#input-qr-token').value;
    try {
      await checkInRotatingQrTransaction(token, u.linkedStudentId, u);
      showToast('Attendance marked PRESENT via Rotating QR.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Wire Manual Mark
  root.querySelector('#btn-manual-att')?.addEventListener('click', () => {
    openModal(
      'Mark Manual Attendance',
      `
      <form id="form-manual-att" class="space-y-3">
        <div>
          <label class="field-label">Course</label>
          <select name="courseId" class="field-select">${s.courses.map((c) => `<option value="${c.courseId}">${esc(c.code)} ,  ${esc(c.title)}</option>`).join('')}</select>
        </div>
        <div>
          <label class="field-label">Student</label>
          <select name="studentId" class="field-select">${getVisibleStudents().map((st) => `<option value="${st.studentId}">${esc(st.fullName)} (${esc(st.studentId)})</option>`).join('')}</select>
        </div>
        <div>
          <label class="field-label">Status</label>
          <select name="status" class="field-select"><option value="PRESENT">PRESENT</option><option value="ABSENT">ABSENT</option><option value="LATE">LATE</option></select>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="submit" class="btn-primary">Save Attendance</button>
        </div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-manual-att').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const c = s.courses.find((x) => x.courseId === fd.get('courseId'));
            const st = s.students.find((x) => x.studentId === fd.get('studentId'));
            await upsertDocument(
              'attendance',
              null,
              {
                dateStr: new Date().toISOString().slice(0, 10),
                courseId: c.courseId,
                courseCode: c.code,
                programId: c.programId,
                semester: c.semester,
                studentId: st.studentId,
                studentName: st.fullName,
                status: fd.get('status'),
                verifiedVia: 'MANUAL',
                markedByUid: u.uid
              },
              u,
              'MANUAL_ATTENDANCE'
            );
            closeModal();
            showToast(`Marked ${st.fullName} as ${fd.get('status')}`, 'success');
          });
        }
      }
    );
  });
}

function startQrCountdownVisual(session) {
  if (appState.activeQrInterval) clearInterval(appState.activeQrInterval);
  const expiryMs = session.expiresAt?.toMillis ? session.expiresAt.toMillis() : new Date(session.expiresAt).getTime();
  const totalSec = 45;
  const circumference = 615.75;

  const tick = () => {
    const circle = document.getElementById('qr-ring-circle');
    const txt = document.getElementById('qr-countdown-text');
    if (!circle || !txt) {
      clearInterval(appState.activeQrInterval);
      return;
    }
    const remSec = Math.max(0, Math.ceil((expiryMs - Date.now()) / 1000));
    const offset = circumference * (1 - remSec / totalSec);
    circle.style.strokeDashoffset = String(Math.min(circumference, offset));
    circle.classList.toggle('urgent', remSec <= 10);
    txt.textContent = remSec > 0 ? `Expires in ${remSec}s | ${(session.presentStudentIds || []).length} checked in` : 'Expired ,  Click Start / Rotate QR for next 45s token';
    if (remSec <= 0) clearInterval(appState.activeQrInterval);
  };
  tick();
  appState.activeQrInterval = setInterval(tick, 1000);
}

// ============================================================================
// VIEW 5: CBCS Elective Course Registration (Atomic Seat-Cap `runTransaction`)
// ============================================================================
function renderElectivesView(root) {
  const s = getStore();
  const u = appState.user;
  const myStudent = getCurrentStudentRecord();
  const electives = s.courses.filter((c) => c.type === 'ELECTIVE');

  root.innerHTML = `
    <div class="space-y-5">
      <div>
        <h1 class="text-xl font-extrabold text-slate-900">CBCS Elective Course Registration</h1>
        <p class="text-xs text-neutral-500">Seat limits are enforced automatically during registration to prevent overbooking</p>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        ${electives
          .map((c) => {
            const pct = Math.min(100, Math.round((c.enrolledCount / Math.max(1, c.maxSeats)) * 100));
            const full = c.enrolledCount >= c.maxSeats;
            const alreadyIn = myStudent && (myStudent.enrolledElectives || []).includes(c.courseId);
            return `
            <div class="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="badge badge-indigo">${esc(c.code)}</span>
                  <span class="badge ${full ? 'badge-red' : 'badge-green'}">${c.enrolledCount}/${c.maxSeats} Seats</span>
                </div>
                <h3 class="font-extrabold text-sm text-slate-900">${esc(c.title)}</h3>
                <p class="text-xs text-slate-500 mt-1">Faculty: ${esc(c.facultyName)} | ${c.credits} Credits</p>
                <div class="w-full h-2 rounded-full bg-slate-100 mt-3 overflow-hidden">
                  <div class="h-full rounded-full ${full ? 'bg-rose-500' : 'bg-[#1D63ED]'}" style="width:${pct}%"></div>
                </div>
              </div>
              ${
                u.role === 'STUDENT'
                  ? `<button type="button" class="${alreadyIn ? 'btn-secondary' : 'btn-primary'} w-full text-xs" data-enroll-elective="${c.courseId}" ${alreadyIn || full ? 'disabled' : ''}>
                      ${alreadyIn ? 'Enrolled' : full ? 'Seats Full' : 'Enroll Now (Atomic)'}
                    </button>`
                  : `<div class="text-[11px] text-slate-400">${c.maxSeats - c.enrolledCount} seats remaining</div>`
              }
            </div>`;
          })
          .join('')}
      </div>
    </div>
  `;

  root.querySelectorAll('[data-enroll-elective]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await enrollElectiveTransaction(b.dataset.enrollElective, u.linkedStudentId, u);
        showToast('Enrolled in CBCS elective.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ============================================================================
// VIEW 6: Question Bank Studio (Separated `questionKeys` + HOD Review Queue)
// ============================================================================
function renderQuestionBankView(root) {
  const s = getStore();
  const u = appState.user;
  const filtered = s.questions.filter((q) => {
    if (appState.qbFilterCourse !== 'ALL' && q.courseCode !== appState.qbFilterCourse) return false;
    if (appState.qbFilterType !== 'ALL' && q.type !== appState.qbFilterType) return false;
    if (appState.qbFilterStatus !== 'ALL' && q.reviewStatus !== appState.qbFilterStatus) return false;
    if (appState.searchQuery && !q.questionText.toLowerCase().includes(appState.searchQuery.toLowerCase())) return false;
    return true;
  });

  const keyById = new Map(s.questionKeys.map((k) => [k.id || k.questionId, k]));

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Question Bank Studio</h1>
          <p class="text-xs text-neutral-500">Author, review, and organize tagged exam questions. Answer keys remain strictly restricted to faculty and examiners.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="btn-qb-import" class="btn-secondary text-xs">Bulk JSON Import</button>
          <button type="button" id="btn-qb-new" class="btn-primary text-xs">+ Create Question</button>
        </div>
      </div>

      <!-- Filter Strip -->
      <div class="card p-3.5 flex flex-wrap gap-3 items-center">
        <select id="qb-filter-course" class="field-select text-xs w-auto">
          <option value="ALL">All Courses</option>
          ${[...new Set(s.courses.map((c) => c.code))].map((code) => `<option value="${code}" ${appState.qbFilterCourse === code ? 'selected' : ''}>${code}</option>`).join('')}
        </select>
        <select id="qb-filter-type" class="field-select text-xs w-auto">
          <option value="ALL">All Types</option>
          ${['MCQ', 'SHORT', 'LONG', 'TRUE_FALSE', 'NUMERICAL'].map((t) => `<option value="${t}" ${appState.qbFilterType === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
        <select id="qb-filter-status" class="field-select text-xs w-auto">
          <option value="ALL">All Review Status</option>
          ${['DRAFT', 'SUBMITTED', 'APPROVED', 'REVISION'].map((st) => `<option value="${st}" ${appState.qbFilterStatus === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
        <span class="ml-auto text-xs font-bold text-slate-500">${filtered.length} Questions</span>
      </div>

      <!-- Question Cards -->
      <div class="space-y-3">
        ${filtered
          .map((q) => {
            const key = keyById.get(q.id);
            const stCls = q.reviewStatus === 'APPROVED' ? 'badge-green' : q.reviewStatus === 'SUBMITTED' ? 'badge-amber' : q.reviewStatus === 'REVISION' ? 'badge-red' : 'badge-slate';
            return `
            <div class="card p-4">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div class="flex flex-wrap items-center gap-2 text-xs text-neutral-500 font-mono">
                  <span class="font-medium text-neutral-900">${esc(q.courseCode)}</span>
                  <span>/</span>
                  <span>${esc(q.unit)}</span>
                  <span>/</span>
                  <span>${esc(q.type)}</span>
                  <span>/</span>
                  <span>${esc(q.difficulty)}</span>
                  <span>/</span>
                  <span>${q.marks}M</span>
                  <span class="badge ${stCls} ml-1">${esc(q.reviewStatus)}</span>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${['ADMIN', 'HOD'].includes(u.role) && q.reviewStatus !== 'APPROVED' ? `<button type="button" class="btn-pill-sm" data-qb-approve="${q.id}">Approve</button>` : ''}
                  ${['ADMIN', 'HOD'].includes(u.role) && q.reviewStatus === 'SUBMITTED' ? `<button type="button" class="btn-danger-soft text-[11px] py-1" data-qb-revise="${q.id}">Return</button>` : ''}
                  ${u.role === 'FACULTY' && ['DRAFT', 'REVISION'].includes(q.reviewStatus) ? `<button type="button" class="btn-pill-sm" data-qb-submit="${q.id}">Submit to HOD</button>` : ''}
                  ${['ADMIN', 'HOD'].includes(u.role) || (u.role === 'FACULTY' && q.authorUid === u.uid) ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-qb-edit="${q.id}">Edit</button>` : ''}
                  <button type="button" class="btn-secondary text-[11px] py-1 px-2" data-qb-dup="${q.id}">Duplicate</button>
                </div>
              </div>
              <div class="text-[14px] font-medium text-neutral-900 leading-snug">${esc(q.questionText)}</div>
              ${q.options?.length ? `<div class="mt-2.5 flex flex-wrap gap-2">${q.options.map((opt, idx) => `<span class="text-xs px-2.5 py-1 rounded-md bg-neutral-50 border border-neutral-200 text-neutral-700">${String.fromCharCode(65 + idx)}. ${esc(opt)}</span>`).join('')}</div>` : ''}
              <div class="mt-3 px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-200/80 text-xs text-neutral-700 flex flex-wrap items-baseline gap-x-2">
                <span class="font-mono text-[11px] text-emerald-700 font-medium">Answer key (${esc(q.id)}):</span>
                <span class="font-medium text-neutral-900">${esc(key?.correctAnswer || 'N/A')}</span>
                ${key?.rubricNotes ? `<span class="text-neutral-500">(${esc(key.rubricNotes)})</span>` : ''}
              </div>
            </div>`;
          })
          .join('')}
      </div>
    </div>
  `;

  root.querySelector('#qb-filter-course').addEventListener('change', (e) => { appState.qbFilterCourse = e.target.value; renderQuestionBankView(root); });
  root.querySelector('#qb-filter-type').addEventListener('change', (e) => { appState.qbFilterType = e.target.value; renderQuestionBankView(root); });
  root.querySelector('#qb-filter-status').addEventListener('change', (e) => { appState.qbFilterStatus = e.target.value; renderQuestionBankView(root); });

  root.querySelector('#btn-qb-new').addEventListener('click', () => openQuestionEditorModal());
  root.querySelector('#btn-qb-import').addEventListener('click', () => openBulkQuestionImportModal());

  root.querySelectorAll('[data-qb-approve]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('questions', b.dataset.qbApprove, { reviewStatus: 'APPROVED', reviewComment: `Approved by ${u.fullName}` }, u, 'APPROVE_QUESTION');
      showToast('Question approved for Exam Papers and Online Quizzes.', 'success');
    });
  });

  root.querySelectorAll('[data-qb-revise]').forEach((b) => {
    b.addEventListener('click', async () => {
      const note = prompt('Revision feedback for Faculty:', 'Please clarify rubric & marks breakdown.');
      if (note === null) return;
      await upsertDocument('questions', b.dataset.qbRevise, { reviewStatus: 'REVISION', reviewComment: note }, u, 'RETURN_QUESTION');
      showToast('Returned question to Faculty for revision.', 'warning');
    });
  });

  root.querySelectorAll('[data-qb-submit]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('questions', b.dataset.qbSubmit, { reviewStatus: 'SUBMITTED' }, u, 'SUBMIT_QUESTION');
      showToast('Submitted question to HOD Review Queue.', 'success');
    });
  });

  root.querySelectorAll('[data-qb-edit]').forEach((b) => {
    b.addEventListener('click', () => {
      const orig = s.questions.find((x) => x.id === b.dataset.qbEdit);
      const origKey = keyById.get(b.dataset.qbEdit);
      if (orig) openQuestionEditorModal(orig, origKey);
    });
  });

  root.querySelectorAll('[data-qb-dup]').forEach((b) => {
    b.addEventListener('click', async () => {
      const orig = s.questions.find((x) => x.id === b.dataset.qbDup);
      const origKey = keyById.get(b.dataset.qbDup);
      if (!orig) return;
      await saveQuestionWithKey(
        { ...orig, id: null, questionText: `${orig.questionText} (Copy)`, reviewStatus: 'DRAFT', authorUid: u.uid, authorName: u.fullName },
        { correctAnswer: origKey?.correctAnswer || '', rubricNotes: origKey?.rubricNotes || '', explanation: origKey?.explanation || '' },
        u
      );
      showToast('Duplicated question and answer key.', 'success');
    });
  });
}

function openQuestionEditorModal(editQ = null, editKey = null) {
  const s = getStore();
  const u = appState.user;
  const isEdit = Boolean(editQ);
  openModal(
    isEdit ? `Edit Question (${editQ.id})` : 'Create Tagged Question & Protected Answer Key',
    `
    <form id="form-new-question" class="space-y-3">
      <div class="grid grid-cols-3 gap-2.5">
        <div>
          <label class="field-label">Course</label>
          <select name="courseId" class="field-select">${s.courses.map((c) => `<option value="${c.courseId}" ${editQ?.courseId === c.courseId ? 'selected' : ''}>${esc(c.code)}</option>`).join('')}</select>
        </div>
        <div><label class="field-label">Unit</label><input name="unit" class="field-input" value="${esc(editQ?.unit || 'Unit 1')}" required /></div>
        <div>
          <label class="field-label">Type</label>
          <select name="type" class="field-select">${['MCQ', 'TRUE_FALSE', 'NUMERICAL', 'SHORT', 'LONG'].map((t) => `<option ${editQ?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
      </div>
      <div class="grid grid-cols-4 gap-2.5">
        <div><label class="field-label">Difficulty</label><select name="difficulty" class="field-select">${['EASY', 'MEDIUM', 'HARD'].map((d) => `<option ${(editQ?.difficulty || 'MEDIUM') === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
        <div><label class="field-label">Bloom Level</label><select name="bloomLevel" class="field-select">${['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'].map((bl) => `<option ${(editQ?.bloomLevel || 'APPLY') === bl ? 'selected' : ''}>${bl}</option>`).join('')}</select></div>
        <div><label class="field-label">Marks</label><input name="marks" type="number" min="1" max="20" value="${editQ?.marks ?? 2}" class="field-input" required /></div>
        <div><label class="field-label">Negative</label><input name="negativeMarks" type="number" step="0.25" min="0" value="${editQ?.negativeMarks ?? 0.5}" class="field-input" /></div>
      </div>
      <div><label class="field-label">Question Text (Student Safe, NO answer here)</label><textarea name="questionText" rows="2" class="field-textarea" required placeholder="Enter full question stem...">${esc(editQ?.questionText || '')}</textarea></div>
      <div><label class="field-label">Options (comma separated, for MCQ or True/False)</label><input name="options" class="field-input" value="${esc((editQ?.options || []).join(', '))}" placeholder="Option A, Option B, Option C, Option D" /></div>
      <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
        <div class="text-[11px] font-semibold text-emerald-800">Faculty Only Answer Key and Rubric</div>
        <div><label class="field-label">Correct Answer (Exact match for automatic grading)</label><input name="correctAnswer" class="field-input" value="${esc(editKey?.correctAnswer || '')}" required placeholder="e.g., Option B or 15" /></div>
        <div><label class="field-label">Rubric / Explanation</label><input name="rubricNotes" class="field-input" value="${esc(editKey?.rubricNotes || '')}" placeholder="Step by step marking scheme..." /></div>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        <button type="submit" class="btn-primary">${isEdit ? 'Update Question & Key' : 'Save Question & Key'}</button>
      </div>
    </form>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-new-question').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const course = s.courses.find((c) => c.courseId === fd.get('courseId')) || s.courses[0];
          const optsRaw = String(fd.get('options') || '').trim();
          const options = optsRaw ? optsRaw.split(',').map((x) => x.trim()).filter(Boolean) : [];
          await saveQuestionWithKey(
            {
              ...(editQ ? { id: editQ.id } : {}),
              deptId: course.deptId,
              programId: course.programId,
              courseId: course.courseId,
              courseCode: course.code,
              semester: course.semester,
              unit: fd.get('unit'),
              type: fd.get('type'),
              difficulty: fd.get('difficulty'),
              bloomLevel: fd.get('bloomLevel'),
              marks: Number(fd.get('marks')),
              negativeMarks: Number(fd.get('negativeMarks') || 0),
              questionText: String(fd.get('questionText')).trim(),
              options,
              authorUid: editQ?.authorUid || u.uid,
              authorName: editQ?.authorName || u.fullName,
              reviewStatus: u.role === 'FACULTY' ? 'SUBMITTED' : 'APPROVED',
              reviewComment: '',
              usageCount: editQ?.usageCount || 0
            },
            {
              correctAnswer: String(fd.get('correctAnswer')).trim(),
              rubricNotes: String(fd.get('rubricNotes')).trim(),
              explanation: String(fd.get('rubricNotes')).trim()
            },
            u
          );
          closeModal();
          showToast('Saved question and separated answer key.', 'success');
        });
      }
    }
  );
}

function openBulkQuestionImportModal() {
  const s = getStore();
  const u = appState.user;
  const sample = JSON.stringify(
    [
      {
        courseCode: 'CS301',
        unit: 'Unit 2',
        type: 'MCQ',
        difficulty: 'EASY',
        bloomLevel: 'REMEMBER',
        marks: 2,
        questionText: 'Which pointer is updated when inserting at the front of a singly linked list?',
        options: ['head', 'tail only', 'middle', 'none'],
        correctAnswer: 'head',
        rubricNotes: 'O(1) head pointer update.'
      }
    ],
    null,
    2
  );
  openModal(
    'Bulk JSON Import to Question Bank',
    `
    <p class="text-xs text-neutral-500 mb-2">Paste a JSON array of questions. Answer keys are automatically separated and protected from student access.</p>
    <textarea id="bulk-json-input" rows="9" class="field-textarea font-mono text-xs">${esc(sample)}</textarea>
    <div class="flex justify-end mt-3"><button type="button" id="btn-run-bulk-import" class="btn-primary text-xs">Import Questions</button></div>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#btn-run-bulk-import').addEventListener('click', async () => {
          try {
            const arr = JSON.parse(dlg.querySelector('#bulk-json-input').value);
            if (!Array.isArray(arr)) throw new Error('JSON must be an array.');
            for (const item of arr) {
              const c = s.courses.find((x) => x.code === item.courseCode) || s.courses[0];
              await saveQuestionWithKey(
                {
                  deptId: c.deptId,
                  programId: c.programId,
                  courseId: c.courseId,
                  courseCode: c.code,
                  semester: c.semester,
                  unit: item.unit || 'Unit 1',
                  type: item.type || 'MCQ',
                  difficulty: item.difficulty || 'MEDIUM',
                  bloomLevel: item.bloomLevel || 'APPLY',
                  marks: Number(item.marks || 2),
                  negativeMarks: Number(item.negativeMarks || 0),
                  questionText: item.questionText,
                  options: item.options || [],
                  authorUid: u.uid,
                  authorName: u.fullName,
                  reviewStatus: u.role === 'FACULTY' ? 'SUBMITTED' : 'APPROVED',
                  reviewComment: '',
                  usageCount: 0
                },
                { correctAnswer: item.correctAnswer || '', rubricNotes: item.rubricNotes || '', explanation: item.rubricNotes || '' },
                u
              );
            }
            closeModal();
            showToast(`Imported ${arr.length} question(s) safely.`, 'success');
          } catch (err) {
            showToast(`Import failed: ${err.message}`, 'error');
          }
        });
      }
    }
  );
}

// ============================================================================
// VIEW 7: Blueprint A4 Paper Generator & Faculty Answer Key Printer
// ============================================================================
function renderPaperBuilderView(root) {
  const s = getStore();
  const u = appState.user;
  const draft = appState.paperDraft;
  const courseQuestions = s.questions.filter((q) => q.courseId === draft.courseId && (q.reviewStatus === 'APPROVED' || q.authorUid === u.uid));
  const selectedObjs = draft.selectedIds.map((id) => s.questions.find((q) => q.id === id)).filter(Boolean);
  const totalMarks = selectedObjs.reduce((acc, q) => acc + Number(q.marks || 0), 0);

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Blueprint A4 Exam Paper Generator</h1>
          <p class="text-xs text-slate-500">Automatically pick or manually select approved questions to print A4 Question Papers and separate Faculty Answer Keys</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" id="btn-autopick-paper" class="btn-secondary text-xs">Auto Pick Blueprint</button>
          <button type="button" id="btn-save-paper" class="btn-secondary text-xs">Save Blueprint</button>
          <select id="pb-set-select" class="field-select text-xs w-auto py-1.5">
            <option value="ORIGINAL">Original Order</option>
            <option value="SET-A">Shuffled Set A</option>
            <option value="SET-B">Shuffled Set B</option>
            <option value="SET-C">Shuffled Set C</option>
          </select>
          <button type="button" id="btn-print-paper" class="btn-primary text-xs">Print A4 Paper</button>
          <button type="button" id="btn-print-key" class="btn-secondary text-xs">Print Answer Key</button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="card p-5 space-y-3">
          <h2 class="text-sm font-extrabold text-slate-900">Exam Blueprint Config</h2>
          <div>
            <label class="field-label">Course</label>
            <select id="pb-course" class="field-select text-xs">
              ${s.courses.map((c) => `<option value="${c.courseId}" ${draft.courseId === c.courseId ? 'selected' : ''}>${esc(c.code)} ,  ${esc(c.title)}</option>`).join('')}
            </select>
          </div>
          <div><label class="field-label">Exam Title</label><input id="pb-title" class="field-input text-xs" value="${esc(draft.title)}" /></div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="field-label">Duration (mins)</label><input id="pb-dur" type="number" class="field-input text-xs" value="${draft.durationMins}" /></div>
            <div><label class="field-label">Total Marks</label><input class="field-input text-xs font-bold bg-slate-50" value="${totalMarks} Marks" readonly /></div>
          </div>
          <div><label class="field-label">Instructions</label><textarea id="pb-inst" rows="2" class="field-textarea text-xs">${esc(draft.instructions)}</textarea></div>
          <div class="pt-2 border-t border-slate-100">
            <div class="text-xs font-bold text-slate-700 mb-2">Saved Question Papers (${s.questionPapers.length})</div>
            <div class="space-y-1.5">
              ${s.questionPapers
                .map(
                  (p) => `
                <div class="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <span class="truncate font-semibold">${esc(p.title)}</span>
                  <button type="button" class="text-[#1D63ED] font-bold ml-2 shrink-0" data-load-paper="${p.id}">Load</button>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card p-5 lg:col-span-2">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Select Questions (${selectedObjs.length} Selected | ${totalMarks} Marks)</h2>
          <div class="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            ${courseQuestions
              .map((q) => {
                const checked = draft.selectedIds.includes(q.id);
                return `
                <label class="flex items-start gap-3 p-3 rounded-xl border ${checked ? 'border-[#1D63ED] bg-[#EFF6FF]/40' : 'border-slate-100 bg-white'} cursor-pointer">
                  <input type="checkbox" class="mt-1 rounded text-[#1D63ED]" data-pb-toggle="${q.id}" ${checked ? 'checked' : ''} />
                  <div class="flex-1 min-w-0">
                    <div class="flex flex-wrap gap-1.5 mb-1">
                      <span class="badge badge-slate">${esc(q.type)}</span>
                      <span class="badge badge-indigo">${q.marks}M</span>
                      <span class="badge badge-purple">${esc(q.unit)} | ${esc(q.bloomLevel)}</span>
                    </div>
                    <div class="text-xs font-semibold text-slate-800">${esc(q.questionText)}</div>
                  </div>
                </label>`;
              })
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#pb-course').addEventListener('change', (e) => {
    draft.courseId = e.target.value;
    const c = s.courses.find((x) => x.courseId === draft.courseId);
    draft.title = `${c?.code || ''} ${c?.title || ''} ,  University Examination`;
    draft.selectedIds = s.questions.filter((q) => q.courseId === draft.courseId && q.reviewStatus === 'APPROVED').slice(0, 6).map((q) => q.id);
    renderPaperBuilderView(root);
  });
  root.querySelector('#pb-title').addEventListener('input', (e) => { draft.title = e.target.value; });
  root.querySelector('#pb-dur').addEventListener('input', (e) => { draft.durationMins = Number(e.target.value || 90); });
  root.querySelector('#pb-inst').addEventListener('input', (e) => { draft.instructions = e.target.value; });

  root.querySelectorAll('[data-pb-toggle]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.dataset.pbToggle;
      if (chk.checked) draft.selectedIds = [...new Set([...draft.selectedIds, id])];
      else draft.selectedIds = draft.selectedIds.filter((x) => x !== id);
      renderPaperBuilderView(root);
    });
  });

  root.querySelector('#btn-autopick-paper').addEventListener('click', () => {
    const mcqs = courseQuestions.filter((q) => ['MCQ', 'TRUE_FALSE', 'NUMERICAL'].includes(q.type)).slice(0, 5);
    const shorts = courseQuestions.filter((q) => q.type === 'SHORT').slice(0, 2);
    const longs = courseQuestions.filter((q) => q.type === 'LONG').slice(0, 1);
    draft.selectedIds = [...mcqs, ...shorts, ...longs].map((q) => q.id);
    showToast(`Selected ${draft.selectedIds.length} balanced blueprint questions.`, 'success');
    renderPaperBuilderView(root);
  });

  root.querySelector('#btn-save-paper').addEventListener('click', async () => {
    const c = s.courses.find((x) => x.courseId === draft.courseId) || s.courses[0];
    await upsertDocument(
      'questionPapers',
      null,
      {
        title: draft.title,
        examType: draft.examType,
        deptId: c.deptId,
        programId: c.programId,
        courseId: c.courseId,
        courseCode: c.code,
        semester: c.semester,
        durationMins: draft.durationMins,
        totalMarks,
        instructions: draft.instructions,
        sections: [{ label: 'All Selected Questions', ruleText: draft.instructions, questionIds: draft.selectedIds }],
        createdByUid: u.uid,
        createdByName: u.fullName,
        status: 'APPROVED'
      },
      u,
      'SAVE_PAPER_BLUEPRINT'
    );
    showToast('Saved Exam Paper Blueprint.', 'success');
  });

  root.querySelectorAll('[data-load-paper]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = s.questionPapers.find((x) => x.id === btn.dataset.loadPaper);
      if (!p) return;
      draft.courseId = p.courseId;
      draft.title = p.title;
      draft.durationMins = p.durationMins;
      draft.instructions = p.instructions;
      draft.selectedIds = (p.sections || []).flatMap((sec) => sec.questionIds || []);
      renderPaperBuilderView(root);
    });
  });

  root.querySelector('#btn-print-paper').addEventListener('click', () => printExamPaper(false, root.querySelector('#pb-set-select')?.value || 'ORIGINAL'));
  root.querySelector('#btn-print-key').addEventListener('click', () => printExamPaper(true, root.querySelector('#pb-set-select')?.value || 'ORIGINAL'));
}

function printExamPaper(includeAnswerKey, setCode = 'ORIGINAL') {
  const s = getStore();
  const draft = appState.paperDraft;
  const uni = s.settings.university;
  let qs = draft.selectedIds.map((id) => s.questions.find((q) => q.id === id)).filter(Boolean);
  if (setCode !== 'ORIGINAL') {
    qs = seededShuffle(qs, `${draft.courseId}-${setCode}`).map((q) => ({
      ...q,
      options: q.options?.length ? seededShuffle(q.options, `${q.id}-${setCode}`) : []
    }));
  }
  const keyMap = new Map(s.questionKeys.map((k) => [k.id || k.questionId, k]));
  const totalMarks = qs.reduce((a, b) => a + Number(b.marks || 0), 0);

  const html = `
    <div style="border-bottom:2px solid #0F172A;padding-bottom:10px;margin-bottom:14px;text-align:center;">
      <div style="font-size:18px;font-weight:800;text-transform:uppercase;">${esc(uni.universityName)}</div>
      <div style="font-size:12px;color:#475569;">${esc(uni.tagline)} | Session ${esc(uni.currentSession)} ${setCode !== 'ORIGINAL' ? `| <strong>PAPER ${esc(setCode)}</strong>` : ''}</div>
      <div style="font-size:14px;font-weight:700;margin-top:6px;">${esc(draft.title)} ${includeAnswerKey ? ', CONFIDENTIAL FACULTY ANSWER KEY' : ''}</div>
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:8px;font-weight:600;">
        <span>Course: ${esc(draft.courseId)}</span>
        <span>Time: ${draft.durationMins} Minutes</span>
        <span>Max Marks: ${totalMarks}</span>
      </div>
    </div>
    <p style="font-size:11.5px;margin-bottom:12px;"><strong>Instructions:</strong> ${esc(draft.instructions)}</p>
    <table class="print-table">
      <thead><tr><th style="width:42px;">Q#</th><th>Question ${includeAnswerKey ? '&amp; Marking Scheme' : ''}</th><th style="width:60px;">Marks</th></tr></thead>
      <tbody>
        ${qs
          .map((q, idx) => {
            const key = keyMap.get(q.id);
            return `
            <tr class="print-avoid-break">
              <td><strong>${idx + 1}</strong></td>
              <td>
                <div>${esc(q.questionText)}</div>
                ${q.options?.length ? `<div style="margin-top:4px;font-size:11px;">${q.options.map((o, i) => `(${String.fromCharCode(65 + i)}) ${esc(o)}`).join(' &nbsp;&nbsp; ')}</div>` : ''}
                ${includeAnswerKey ? `<div style="margin-top:6px;padding:5px 8px;background:#ECFDF5;border:1px solid #10B981;font-size:11px;"><strong>Answer:</strong> ${esc(key?.correctAnswer || ', ')} | <strong>Rubric:</strong> ${esc(key?.rubricNotes || ', ')}</div>` : ''}
              </td>
              <td style="text-align:center;font-weight:700;">${q.marks}</td>
            </tr>`;
          })
          .join('')}
      </tbody>
    </table>
  `;

  triggerPrint(includeAnswerKey ? 'print-answer-key' : 'print-question-paper', html);
}

// ============================================================================
// VIEW 8: Timed Online Quiz Builder, Student Runner & Auto-Grader
// ============================================================================
function renderQuizzesView(root) {
  const s = getStore();
  const u = appState.user;

  // If Student is actively inside the Timed Quiz Runner, render the full runner UI!
  if (appState.activeQuizRunner) {
    renderActiveQuizRunner(root);
    return;
  }

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Timed Online Quizzes & Automated Grading</h1>
          <p class="text-xs text-neutral-500">Publish timed quizzes for cohorts, grade submissions in bulk, and sync verified scores directly into internal marks.</p>
        </div>
        ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? `<button type="button" id="btn-publish-quiz" class="btn-primary text-xs">+ Publish Timed Quiz</button>` : ''}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${s.quizzes
          .map((qz) => {
            const attempts = s.quizAttempts.filter((a) => a.quizId === qz.id);
            const myAttempt = ['STUDENT', 'PARENT'].includes(u.role) ? attempts.find((a) => a.studentId === u.linkedStudentId) : null;
            return `
            <div class="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <span class="badge badge-indigo">${esc(qz.courseCode)} | Sem ${qz.targetSemester}</span>
                  <span class="badge ${qz.status === 'PUBLISHED' ? 'badge-green' : 'badge-slate'}">${esc(qz.status)}</span>
                </div>
                <h3 class="font-extrabold text-sm text-slate-900">${esc(qz.title)}</h3>
                <div class="text-xs text-slate-500 mt-1">${qz.questionSnapshots?.length || 0} Questions | ${qz.durationMins} mins | ${qz.totalMarks} Marks</div>
              </div>

              ${
                u.role === 'PARENT'
                  ? myAttempt
                    ? `<div class="p-3 rounded-xl bg-blue-50 border border-blue-100 text-xs flex items-center justify-between">
                        <span><strong>Completed.</strong> Status: ${esc(myAttempt.gradingStatus)} ${myAttempt.tabSwitchCount > 0 ? `| Tab switches: ${myAttempt.tabSwitchCount}` : ''}</span>
                        <span class="font-extrabold text-[#1D63ED]">${myAttempt.autoScore !== null ? `${myAttempt.autoScore} / ${qz.totalMarks}` : 'Awaiting Grading'}</span>
                      </div>`
                    : `<div class="p-3 rounded-xl bg-amber-50 border border-amber-100 text-xs text-amber-800">Not attempted yet by your ward.</div>`
                  : u.role === 'STUDENT'
                    ? myAttempt
                      ? `<div class="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-xs flex items-center justify-between">
                          <span><strong>Submitted.</strong> Status: ${esc(myAttempt.gradingStatus)} ${myAttempt.tabSwitchCount > 0 ? `| Tab switches: ${myAttempt.tabSwitchCount}` : ''}</span>
                          <span class="font-extrabold text-emerald-700">${myAttempt.autoScore !== null ? `${myAttempt.autoScore} / ${qz.totalMarks}` : 'Awaiting Grading'}</span>
                        </div>`
                      : `<button type="button" class="btn-primary w-full text-xs" data-start-quiz="${qz.id}">Start Timed Quiz (${qz.durationMins} mins)</button>`
                    : `<div class="space-y-2.5 pt-2 border-t border-slate-100">
                        <div class="text-xs text-slate-600 font-semibold">${attempts.length} Attempt(s) | ${attempts.filter((a) => a.gradingStatus === 'SUBMITTED').length} Pending Grading</div>
                        <div class="flex flex-wrap gap-2">
                          <button type="button" class="btn-primary text-xs" data-grade-quiz="${qz.id}">Grade Quiz Submissions</button>
                          <button type="button" class="btn-secondary text-xs" data-sync-marks="${qz.id}">Sync to Internal Marks</button>
                        </div>
                      </div>`
              }
            </div>`;
          })
          .join('')}
      </div>

      <!-- Submissions Table (Staff) -->
      ${
        ['ADMIN', 'HOD', 'FACULTY'].includes(u.role)
          ? `
        <div class="card p-5">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Recent Quiz Submissions</h2>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Student</th><th>Quiz</th><th>Tab Switches</th><th>Score</th><th>Status</th></tr></thead>
              <tbody>
                ${s.quizAttempts
                  .map(
                    (a) => `
                  <tr>
                    <td class="font-bold">${esc(a.studentName)} <span class="text-[11px] text-slate-400">(${esc(a.studentId)})</span></td>
                    <td>${esc(a.quizId)}</td>
                    <td><span class="badge ${a.tabSwitchCount > 0 ? 'badge-amber' : 'badge-green'}">${a.tabSwitchCount}</span></td>
                    <td class="font-extrabold text-[#1D63ED]">${a.autoScore !== null ? a.autoScore : 'Pending'}</td>
                    <td><span class="badge ${a.gradingStatus === 'SYNCED_TO_MARKS' ? 'badge-green' : a.gradingStatus === 'GRADED' ? 'badge-indigo' : 'badge-amber'}">${esc(a.gradingStatus)}</span></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
          : ''
      }
    </div>
  `;

  root.querySelector('#btn-publish-quiz')?.addEventListener('click', () => openPublishQuizModal());
  root.querySelectorAll('[data-start-quiz]').forEach((b) => {
    b.addEventListener('click', () => startStudentQuizRunner(b.dataset.startQuiz));
  });
  root.querySelectorAll('[data-grade-quiz]').forEach((b) => {
    b.addEventListener('click', async () => {
      const res = await gradeQuizSubmissionsBatch(b.dataset.gradeQuiz, u);
      showToast(`Graded ${res.gradedCount} submission(s) successfully.`, 'success');
    });
  });
  root.querySelectorAll('[data-sync-marks]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        const count = await syncQuizToInternalMarksBatch(b.dataset.syncMarks, u);
        showToast(`Synced ${count} graded score(s) into Internal Marks and recalculated CBCS SGPA.`, 'success');
      } catch (err) {
        showToast(err.message, 'warning');
      }
    });
  });
}

function openPublishQuizModal() {
  const s = getStore();
  const u = appState.user;
  const objectiveQs = s.questions.filter((q) => q.reviewStatus === 'APPROVED' && ['MCQ', 'TRUE_FALSE', 'NUMERICAL'].includes(q.type));

  openModal(
    'Publish Timed Online Quiz',
    `
    <form id="form-pub-quiz" class="space-y-3">
      <div><label class="field-label">Quiz Title</label><input name="title" class="field-input" required placeholder="e.g., CS301 Unit 3 Rapid Assessment" /></div>
      <div class="grid grid-cols-3 gap-2.5">
        <div><label class="field-label">Course</label><select name="courseId" class="field-select">${s.courses.map((c) => `<option value="${c.courseId}">${esc(c.code)}</option>`).join('')}</select></div>
        <div><label class="field-label">Duration (mins)</label><input name="durationMins" type="number" value="10" min="2" max="120" class="field-input" /></div>
        <div><label class="field-label">Target Sem</label><input name="targetSemester" type="number" value="3" min="1" max="8" class="field-input" /></div>
      </div>
      <div>
        <label class="field-label">Select Approved Objective Questions (${objectiveQs.length} available)</label>
        <div class="max-h-48 overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2">
          ${objectiveQs
            .map(
              (q) => `
            <label class="flex items-start gap-2 text-xs p-1.5 hover:bg-slate-50 rounded-lg cursor-pointer">
              <input type="checkbox" name="qIds" value="${q.id}" checked class="mt-0.5" />
              <span><strong>${esc(q.courseCode)} (${q.marks}M):</strong> ${esc(q.questionText)}</span>
            </label>`
            )
            .join('')}
        </div>
      </div>
      <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Publish Quiz to Cohort</button></div>
    </form>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-pub-quiz').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const qIds = fd.getAll('qIds');
          if (!qIds.length) { showToast('Select at least one objective question.', 'warning'); return; }
          const course = s.courses.find((c) => c.courseId === fd.get('courseId')) || s.courses[0];
          // Strip answers completely when snapshotting questions into `quizzes`
          const snapshots = qIds
            .map((id) => s.questions.find((q) => q.id === id))
            .filter(Boolean)
            .map((q) => ({ id: q.id, type: q.type, marks: q.marks, negativeMarks: q.negativeMarks, questionText: q.questionText, options: q.options || [] }));
          const totalMarks = snapshots.reduce((a, b) => a + Number(b.marks || 0), 0);

          await upsertDocument(
            'quizzes',
            null,
            {
              title: String(fd.get('title')).trim(),
              deptId: course.deptId,
              programId: course.programId,
              courseId: course.courseId,
              courseCode: course.code,
              targetYear: course.year,
              targetSemester: Number(fd.get('targetSemester')),
              durationMins: Number(fd.get('durationMins')),
              totalMarks,
              questionIds: qIds,
              questionSnapshots: snapshots,
              startAt: new Date().toISOString(),
              endAt: new Date(Date.now() + 7 * 86400000).toISOString(),
              shuffleQuestions: false,
              status: 'PUBLISHED',
              gradedByFaculty: false,
              createdByUid: u.uid,
              createdByName: u.fullName
            },
            u,
            'PUBLISH_QUIZ'
          );
          closeModal();
          showToast('Quiz published. Students can attempt it now.', 'success');
        });
      }
    }
  );
}

function startStudentQuizRunner(quizId) {
  const s = getStore();
  const quiz = s.quizzes.find((q) => q.id === quizId);
  if (!quiz) return;

  const runner = {
    quiz,
    currentIndex: 0,
    answers: {},
    marked: new Set(),
    remainingSec: Number(quiz.durationMins || 10) * 60,
    tabSwitchCount: 0,
    timerId: null,
    visHandler: null
  };

  runner.visHandler = () => {
    if (document.hidden && appState.activeQuizRunner) {
      appState.activeQuizRunner.tabSwitchCount += 1;
      showToast(`Focus warning: Tab switch #${appState.activeQuizRunner.tabSwitchCount} logged.`, 'warning');
    }
  };
  document.addEventListener('visibilitychange', runner.visHandler);

  runner.timerId = setInterval(() => {
    if (!appState.activeQuizRunner) { clearInterval(runner.timerId); return; }
    appState.activeQuizRunner.remainingSec -= 1;
    const el = document.getElementById('quiz-timer-badge');
    if (el) {
      const m = Math.floor(appState.activeQuizRunner.remainingSec / 60);
      const sec = String(appState.activeQuizRunner.remainingSec % 60).padStart(2, '0');
      el.textContent = `${m}:${sec}`;
    }
    if (appState.activeQuizRunner.remainingSec <= 0) {
      submitActiveQuizRunner(true);
    }
  }, 1000);

  appState.activeQuizRunner = runner;
  renderAll();
}

async function submitActiveQuizRunner(isAuto = false) {
  const runner = appState.activeQuizRunner;
  if (!runner) return;
  clearInterval(runner.timerId);
  document.removeEventListener('visibilitychange', runner.visHandler);

  const u = appState.user;
  const stu = getCurrentStudentRecord();
  const attemptId = `${runner.quiz.id}_${u.linkedStudentId}`;

  await upsertDocument(
    'quizAttempts',
    attemptId,
    {
      quizId: runner.quiz.id,
      studentId: u.linkedStudentId,
      studentName: stu?.fullName || u.fullName,
      programId: stu?.programId || runner.quiz.programId,
      currentSemester: stu?.currentSemester || runner.quiz.targetSemester,
      answers: runner.answers,
      tabSwitchCount: runner.tabSwitchCount,
      submittedAt: new Date().toISOString(),
      autoScore: null,
      gradingStatus: 'SUBMITTED',
      gradedByUid: ''
    },
    u,
    'SUBMIT_QUIZ'
  );

  appState.activeQuizRunner = null;
  showToast(isAuto ? 'Time expired. Quiz submitted automatically.' : 'Quiz submitted. Switch to Faculty to grade and sync marks.', 'success');
  renderAll();
}

function renderActiveQuizRunner(root) {
  const runner = appState.activeQuizRunner;
  const qs = runner.quiz.questionSnapshots || [];
  const q = qs[runner.currentIndex];
  const m = Math.floor(runner.remainingSec / 60);
  const sec = String(runner.remainingSec % 60).padStart(2, '0');

  root.innerHTML = `
    <div class="space-y-4">
      <div class="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span class="badge badge-indigo">${esc(runner.quiz.courseCode)} | Live Exam Mode</span>
          <h1 class="text-base font-extrabold text-slate-900 mt-1">${esc(runner.quiz.title)}</h1>
        </div>
        <div class="flex items-center gap-3">
          <span class="badge ${runner.tabSwitchCount > 0 ? 'badge-amber' : 'badge-green'}">Tab Switches: ${runner.tabSwitchCount}</span>
          <span id="quiz-timer-badge" class="px-3 py-1.5 rounded-xl bg-[#1D63ED] text-white font-extrabold text-sm">${m}:${sec}</span>
          <button type="button" id="btn-submit-quiz-now" class="btn-primary text-xs" style="background:#10B981;">Submit Quiz</button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div class="card p-5 lg:col-span-3 space-y-4">
          <div class="flex items-center justify-between text-xs text-slate-500">
            <span class="font-bold">Question ${runner.currentIndex + 1} of ${qs.length}</span>
            <span>+${q.marks} Marks ${q.negativeMarks ? `| -${q.negativeMarks} Negative` : ''}</span>
          </div>
          <div class="text-base font-bold text-slate-900 leading-relaxed">${esc(q.questionText)}</div>

          ${
            q.options?.length
              ? `<div class="space-y-2.5">
                  ${q.options
                    .map((opt) => {
                      const sel = runner.answers[q.id] === opt;
                      return `
                      <div class="quiz-option-card ${sel ? 'selected' : ''}" data-pick-opt="${esc(opt)}">
                        <span class="w-4 h-4 rounded-full border-2 ${sel ? 'border-[#1D63ED] bg-[#1D63ED]' : 'border-slate-300'} shrink-0"></span>
                        <span class="text-sm">${esc(opt)}</span>
                      </div>`;
                    })
                    .join('')}
                </div>`
              : `<div><label class="field-label">Your Numerical / Short Answer</label><input id="quiz-text-ans" class="field-input" value="${esc(runner.answers[q.id] || '')}" placeholder="Type exact answer..." /></div>`
          }

          <div class="flex items-center justify-between pt-3 border-t border-slate-100">
            <button type="button" id="btn-quiz-mark" class="btn-secondary text-xs">${runner.marked.has(q.id) ? 'Unmark Review' : 'Mark for Review'}</button>
            <div class="flex gap-2">
              <button type="button" id="btn-quiz-prev" class="btn-secondary text-xs" ${runner.currentIndex === 0 ? 'disabled' : ''}>Previous</button>
              <button type="button" id="btn-quiz-next" class="btn-primary text-xs" ${runner.currentIndex >= qs.length - 1 ? 'disabled' : ''}>Next</button>
            </div>
          </div>
        </div>

        <div class="card p-4">
          <div class="text-xs font-extrabold text-slate-800 mb-3">Question Palette</div>
          <div class="flex flex-wrap gap-2">
            ${qs
              .map((item, idx) => {
                const cls = [
                  'quiz-palette-btn',
                  idx === runner.currentIndex ? 'current' : '',
                  runner.marked.has(item.id) ? 'marked' : runner.answers[item.id] ? 'answered' : ''
                ].join(' ');
                return `<button type="button" class="${cls}" data-jump-q="${idx}">${idx + 1}</button>`;
              })
              .join('')}
          </div>
          <div class="mt-4 text-[11px] text-slate-500 space-y-1">
            <div><span class="status-dot bg-emerald-500"></span>Answered</div>
            <div><span class="status-dot bg-amber-500"></span>Marked for Review</div>
            <div><span class="status-dot bg-slate-300"></span>Unvisited</div>
          </div>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-pick-opt]').forEach((el) => {
    el.addEventListener('click', () => {
      runner.answers[q.id] = el.dataset.pickOpt;
      renderActiveQuizRunner(root);
    });
  });
  root.querySelector('#quiz-text-ans')?.addEventListener('input', (e) => {
    runner.answers[q.id] = e.target.value;
  });
  root.querySelector('#btn-quiz-mark').addEventListener('click', () => {
    if (runner.marked.has(q.id)) runner.marked.delete(q.id);
    else runner.marked.add(q.id);
    renderActiveQuizRunner(root);
  });
  root.querySelector('#btn-quiz-prev').addEventListener('click', () => {
    runner.currentIndex = Math.max(0, runner.currentIndex - 1);
    renderActiveQuizRunner(root);
  });
  root.querySelector('#btn-quiz-next').addEventListener('click', () => {
    runner.currentIndex = Math.min(qs.length - 1, runner.currentIndex + 1);
    renderActiveQuizRunner(root);
  });
  root.querySelectorAll('[data-jump-q]').forEach((b) => {
    b.addEventListener('click', () => {
      runner.currentIndex = Number(b.dataset.jumpQ);
      renderActiveQuizRunner(root);
    });
  });
  root.querySelector('#btn-submit-quiz-now').addEventListener('click', () => submitActiveQuizRunner(false));
}

// ============================================================================
// VIEW 9: Year & Semester Bulk Promotion Wizard (Dry-Run + Overrides + Rollback)
// ============================================================================
function renderPromotionView(root) {
  const s = getStore();
  const u = appState.user;
  const pf = appState.promoFilter;
  const uni = s.settings.university;
  const prog = s.programs.find((p) => p.programId === pf.programId) || s.programs[0];

  root.innerHTML = `
    <div class="space-y-5">
      <div>
        <h1 class="text-xl font-extrabold text-slate-900">Year &amp; Semester Bulk Promotion Wizard</h1>
        <p class="text-xs text-neutral-500">Preview cohort eligibility, apply Registrar overrides, execute bulk promotions, and roll back any batch safely.</p>
      </div>

      <!-- Cohort Selector & Policy Thresholds -->
      <div class="card p-5 space-y-4">
        <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label class="field-label">Program</label>
            <select id="pr-program" class="field-select text-xs">
              ${s.programs.map((p) => `<option value="${p.programId}" ${pf.programId === p.programId ? 'selected' : ''}>${esc(p.code)}</option>`).join('')}
            </select>
          </div>
          <div><label class="field-label">Current Year</label><input id="pr-year" type="number" min="1" max="4" value="${pf.year}" class="field-input text-xs" /></div>
          <div><label class="field-label">Current Sem</label><input id="pr-sem" type="number" min="1" max="8" value="${pf.semester}" class="field-input text-xs" /></div>
          <div><label class="field-label">Target Session</label><input id="pr-session" value="${esc(pf.newSession)}" class="field-input text-xs" /></div>
          <div class="flex items-end"><button type="button" id="btn-run-dryrun" class="btn-primary w-full text-xs py-2.5">Run Eligibility Check</button></div>
        </div>
        <div class="flex flex-wrap gap-3 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span>Policy Rules: Min Attendance <strong>${uni.minAttendancePct}%</strong></span>
          <span>| Min CGPA <strong>${uni.minPromotionCGPA}</strong></span>
          <span>| Max Active Backlogs <strong>${uni.maxActiveBacklogs}</strong></span>
          <span>| Fee Clearance Required: <strong>${uni.requireFeeClearanceForPromotion ? 'YES' : 'NO'}</strong></span>
        </div>
      </div>

      <!-- Dry-Run Interactive Diff Table -->
      ${
        appState.promoDryRun
          ? `
        <div class="card p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-extrabold text-slate-900">Eligibility Preview (${appState.promoDryRun.length} Students)</h2>
              <p class="text-xs text-slate-500">Review classifications. ${u.role === 'ADMIN' ? 'Admin can override any row with a mandatory reason.' : 'HOD Preview Mode. Submit to Registrar or Admin for execution.'}</p>
            </div>
            ${
              u.role === 'ADMIN' && appState.promoDryRun.length
                ? `<button type="button" id="btn-exec-promotion" class="btn-primary text-xs">Execute bulk promotion</button>`
                : ''
            }
          </div>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Student</th><th>CGPA / BL / Att</th><th>Auto Decision</th><th>Reason</th>${u.role === 'ADMIN' ? '<th>Admin Override</th>' : ''}</tr></thead>
              <tbody>
                ${appState.promoDryRun
                  .map((ev, idx) => {
                    const eff = ev.overrideDecision || ev.autoDecision;
                    return `
                    <tr>
                      <td class="font-bold">${esc(ev.student.fullName)}<div class="text-[11px] text-slate-400">${esc(ev.student.studentId)}</div></td>
                      <td class="text-xs">CGPA <strong>${ev.student.cgpa}</strong> | BL <strong>${ev.student.activeBacklogs}</strong> | Att <strong>${ev.student.overallAttendancePct}%</strong></td>
                      <td><span class="badge promo-${eff}">${esc(eff)}</span></td>
                      <td class="text-xs text-slate-600">${esc(ev.reason)}</td>
                      ${
                        u.role === 'ADMIN'
                          ? `<td>
                              <div class="flex gap-1.5">
                                <select data-ov-dec="${idx}" class="field-select text-[11px] py-1">
                                  <option value="">(Auto)</option>
                                  <option value="PROMOTE" ${ev.overrideDecision === 'PROMOTE' ? 'selected' : ''}>PROMOTE</option>
                                  <option value="PROMOTE_WITH_BACKLOG" ${ev.overrideDecision === 'PROMOTE_WITH_BACKLOG' ? 'selected' : ''}>PROMOTE_WITH_BACKLOG</option>
                                  <option value="DETAIN" ${ev.overrideDecision === 'DETAIN' ? 'selected' : ''}>DETAIN</option>
                                  <option value="GRADUATE_ALUMNI" ${ev.overrideDecision === 'GRADUATE_ALUMNI' ? 'selected' : ''}>GRADUATE_ALUMNI</option>
                                </select>
                                <input data-ov-reason="${idx}" class="field-input text-[11px] py-1" placeholder="Override reason" value="${esc(ev.overrideReason || '')}" />
                              </div>
                            </td>`
                          : ''
                      }
                    </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
          : ''
      }

      <!-- Promotion History Logs + 1-Click Rollback -->
      <div class="card p-5">
        <h2 class="text-sm font-extrabold text-slate-900 mb-3">Promotion Batch History &amp; Rollback</h2>
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead><tr><th>Batch ID</th><th>Cohort Transition</th><th>Counts</th><th>Executed By</th><th>Action</th></tr></thead>
            <tbody>
              ${s.promotionLogs
                .map(
                  (log) => `
                <tr>
                  <td class="font-bold text-[#1D63ED]">${esc(log.batchId)}<div class="text-[10.5px] text-slate-400">${esc(log.dateStr)}</div></td>
                  <td>${esc(log.programCode)}: Y${log.fromYear}/S${log.fromSemester} to Y${log.toYear}/S${log.toSemester}</td>
                  <td class="text-xs">Promoted: <strong>${log.counts?.promoted || 0}</strong> | BL: <strong>${log.counts?.promotedWithBacklog || 0}</strong> | Detained: <strong>${log.counts?.detained || 0}</strong> | Alumni: <strong>${log.counts?.graduated || 0}</strong></td>
                  <td class="text-xs">${esc(log.executedByName)}</td>
                  <td>
                    ${
                      log.rolledBack
                        ? `<span class="badge badge-slate">Rolled Back</span>`
                        : u.role === 'ADMIN'
                          ? `<button type="button" class="btn-danger-soft text-[11px]" data-rollback-batch="${log.batchId}">Rollback Batch</button>`
                          : `<span class="badge badge-green">Committed</span>`
                    }
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-run-dryrun').addEventListener('click', () => {
    pf.programId = root.querySelector('#pr-program').value;
    pf.year = Number(root.querySelector('#pr-year').value);
    pf.semester = Number(root.querySelector('#pr-sem').value);
    pf.newSession = root.querySelector('#pr-session').value;

    const selectedProg = s.programs.find((p) => p.programId === pf.programId) || prog;
    const cohort = getVisibleStudents().filter(
      (st) => st.programId === pf.programId && Number(st.currentYear) === pf.year && Number(st.currentSemester) === pf.semester && st.enrollmentStatus === 'ACTIVE'
    );

    const isFinalSem = pf.semester >= Number(selectedProg.totalSemesters);
    appState.promoDryRun = cohort.map((st) => {
      const reasons = [];
      const attOk = Number(st.overallAttendancePct) >= Number(uni.minAttendancePct) || st.attendanceCondoned;
      const cgpaOk = Number(st.cgpa) >= Number(uni.minPromotionCGPA);
      const blOk = Number(st.activeBacklogs) <= Number(uni.maxActiveBacklogs);
      const feeOk = !uni.requireFeeClearanceForPromotion || Number(st.balanceDue) <= 0;

      if (!attOk) reasons.push(`Att ${st.overallAttendancePct}% < ${uni.minAttendancePct}%`);
      if (!cgpaOk) reasons.push(`CGPA ${st.cgpa} < ${uni.minPromotionCGPA}`);
      if (!blOk) reasons.push(`${st.activeBacklogs} backlogs > max ${uni.maxActiveBacklogs}`);
      if (!feeOk) reasons.push(`Pending fee ${fmtINR(st.balanceDue)}`);

      let autoDecision = 'PROMOTE';
      if (!attOk || !cgpaOk || !blOk || !feeOk) {
        autoDecision = 'DETAIN';
      } else if (isFinalSem && Number(st.activeBacklogs) === 0) {
        autoDecision = 'GRADUATE_ALUMNI';
        reasons.push('Completed final semester with 0 backlogs');
      } else if (Number(st.activeBacklogs) > 0) {
        autoDecision = 'PROMOTE_WITH_BACKLOG';
        reasons.push(`Promoted carrying ${st.activeBacklogs} active backlog(s)`);
      } else {
        reasons.push('All university promotion criteria cleared');
      }

      return { student: st, autoDecision, reason: reasons.join(' | '), overrideDecision: '', overrideReason: '' };
    });

    showToast(`Evaluated ${cohort.length} student(s) in ${selectedProg.code} Sem ${pf.semester}.`, 'info');
    renderPromotionView(root);
  });

  root.querySelectorAll('[data-ov-dec]').forEach((sel) => {
    sel.addEventListener('change', () => {
      appState.promoDryRun[Number(sel.dataset.ovDec)].overrideDecision = sel.value;
      renderPromotionView(root);
    });
  });
  root.querySelectorAll('[data-ov-reason]').forEach((inp) => {
    inp.addEventListener('input', () => {
      appState.promoDryRun[Number(inp.dataset.ovReason)].overrideReason = inp.value;
    });
  });

  root.querySelector('#btn-exec-promotion')?.addEventListener('click', async () => {
    const missingReason = appState.promoDryRun.find((ev) => ev.overrideDecision && !ev.overrideReason.trim());
    if (missingReason) {
      showToast(`Provide a mandatory override reason for ${missingReason.student.fullName}.`, 'warning');
      return;
    }
    const selectedProg = s.programs.find((p) => p.programId === pf.programId) || prog;
    const log = await executeBatchPromotion({
      program: selectedProg,
      fromYear: pf.year,
      fromSemester: pf.semester,
      newSession: pf.newSession,
      evaluations: appState.promoDryRun,
      actor: u
    });
    appState.promoDryRun = null;
    showToast(`Batch ${log.batchId} committed. Updated ${log.records.length} students.`, 'success');
  });

  root.querySelectorAll('[data-rollback-batch]').forEach((b) => {
    b.addEventListener('click', async () => {
      if (!confirm(`Rollback batch ${b.dataset.rollbackBatch} and restore all students to their previous Year/Semester?`)) return;
      await rollbackPromotionBatch(b.dataset.rollbackBatch, u);
      showToast(`Batch ${b.dataset.rollbackBatch} rolled back cleanly.`, 'success');
    });
  });
}

// ============================================================================
// VIEW 10: Assignments Hub (Link-Based Zero-Storage Submissions + Rubric Grading)
// ============================================================================
function renderAssignmentsView(root) {
  const s = getStore();
  const u = appState.user;

  const emergencyNotice = s.notices.find((n) => n.isEmergency);
  const emergencyRead = emergencyNotice && (emergencyNotice.readByUids || []).includes(u.uid);

  root.innerHTML = `
    <div class="space-y-5">
      ${
        emergencyNotice
          ? `
        <div class="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-red-900">
            <span class="badge badge-red mr-1.5">URGENT BROADCAST</span>
            <strong>${esc(emergencyNotice.title)}:</strong> ${esc(emergencyNotice.body)}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-[11px] font-semibold text-red-700">${(emergencyNotice.readByUids || []).length} read</span>
            ${emergencyRead ? '<span class="badge badge-green">Acknowledged</span>' : `<button type="button" id="btn-ack-emergency" data-ack-id="${emergencyNotice.id}" class="btn-danger-soft text-[11px] py-1">Mark as Read</button>`}
          </div>
        </div>`
          : ''
      }
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Assignments Hub & Rubric Grading</h1>
          <p class="text-xs text-slate-500">Collect GitHub or Google Drive submission links with automatic deadline checks and structured rubric scoring</p>
        </div>
        ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? `<button type="button" id="btn-new-asg" class="btn-primary text-xs">+ Create Assignment</button>` : ''}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${s.assignments
          .map((asg) => {
            const subs = s.submissions.filter((x) => x.assignmentId === asg.id);
            const mySub = ['STUDENT', 'PARENT'].includes(u.role) ? subs.find((x) => x.studentId === u.linkedStudentId) : null;
            return `
            <div class="card p-5 space-y-3">
              <div class="flex items-center justify-between">
                <span class="badge badge-indigo">${esc(asg.courseCode)} | Max ${asg.maxMarks}M</span>
                <span class="text-xs font-semibold text-slate-500">Due: ${esc(asg.dueDate)}</span>
              </div>
              <h3 class="font-extrabold text-sm text-slate-900">${esc(asg.title)}</h3>
              <p class="text-xs text-slate-600">${esc(asg.instructions)}</p>
              <div class="text-[11px] p-2 rounded-lg bg-slate-50 border border-slate-100 text-slate-500"><strong>Rubric:</strong> ${esc(asg.rubric)}</div>
              ${
                u.role === 'PARENT'
                  ? mySub
                    ? `<div class="p-2.5 rounded-xl bg-blue-50 border border-blue-100 text-xs">
                        <div><strong>Submitted (${mySub.isLate ? 'LATE' : 'ON TIME'})</strong> | Score: <strong>${mySub.marksAwarded !== null ? `${mySub.marksAwarded}/${asg.maxMarks}` : 'Pending'}</strong></div>
                        ${mySub.feedback ? `<div class="mt-1 text-slate-600">Faculty remark: ${esc(mySub.feedback)}</div>` : ''}
                      </div>`
                    : `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-100 text-xs text-amber-800">Submission pending by your ward.</div>`
                  : u.role === 'STUDENT'
                    ? mySub
                      ? `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-xs">
                          <div><strong>Submitted:</strong> <a href="${esc(sanitizeUrl(mySub.submissionUrl))}" target="_blank" rel="noopener noreferrer" class="text-[#1D63ED] underline">${esc(mySub.submissionUrl)}</a> (${mySub.isLate ? 'LATE' : 'ON TIME'})</div>
                          <div class="mt-1">Score: <strong>${mySub.marksAwarded !== null ? `${mySub.marksAwarded}/${asg.maxMarks}` : 'Pending'}</strong> ${mySub.feedback ? `| ${esc(mySub.feedback)}` : ''}</div>
                        </div>`
                      : `<button type="button" class="btn-primary w-full text-xs" data-submit-asg="${asg.id}">Submit GitHub / Drive Link</button>`
                    : `<div class="text-xs font-bold text-slate-700">${subs.length} Submission(s)</div>`
              }
            </div>`;
          })
          .join('')}
      </div>

      ${
        ['ADMIN', 'HOD', 'FACULTY'].includes(u.role)
          ? `
        <div class="card p-5">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Student Submissions Queue</h2>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Student</th><th>Link</th><th>Timeliness</th><th>Score</th><th>Action</th></tr></thead>
              <tbody>
                ${s.submissions
                  .map(
                    (sub) => `
                  <tr>
                    <td class="font-bold">${esc(sub.studentName)}</td>
                    <td><a href="${esc(sanitizeUrl(sub.submissionUrl))}" target="_blank" rel="noopener noreferrer" class="text-xs text-[#1D63ED] underline">${esc(sub.submissionUrl)}</a></td>
                    <td><span class="badge ${sub.isLate ? 'badge-red' : 'badge-green'}">${sub.isLate ? 'LATE' : 'ON_TIME'}</span></td>
                    <td class="font-bold">${sub.marksAwarded !== null ? sub.marksAwarded : ', '}</td>
                    <td><button type="button" class="btn-secondary text-[11px] py-1" data-grade-sub="${sub.id}">Grade</button></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
          : ''
      }
    </div>
  `;

  root.querySelector('#btn-new-asg')?.addEventListener('click', () => {
    openModal(
      'Create Link Based Assignment',
      `
      <form id="form-new-asg" class="space-y-3">
        <div><label class="field-label">Course</label><select name="courseId" class="field-select">${s.courses.map((c) => `<option value="${c.courseId}">${esc(c.code)} | ${esc(c.title)}</option>`).join('')}</select></div>
        <div><label class="field-label">Title</label><input name="title" class="field-input" required /></div>
        <div><label class="field-label">Instructions</label><textarea name="instructions" rows="2" class="field-textarea" required></textarea></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Due Date</label><input name="dueDate" type="date" class="field-input" required value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}" /></div>
          <div><label class="field-label">Max Marks</label><input name="maxMarks" type="number" value="20" class="field-input" /></div>
        </div>
        <div><label class="field-label">Rubric Breakdown</label><input name="rubric" class="field-input" value="Implementation (12M) | Docs (8M)" /></div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Publish Assignment</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-asg').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const c = s.courses.find((x) => x.courseId === fd.get('courseId'));
            await upsertDocument('assignments', null, {
              courseId: c.courseId, courseCode: c.code, programId: c.programId, semester: c.semester,
              title: fd.get('title'), instructions: fd.get('instructions'), dueDate: fd.get('dueDate'),
              maxMarks: Number(fd.get('maxMarks')), rubric: fd.get('rubric'), createdByUid: u.uid
            }, u, 'CREATE_ASSIGNMENT');
            closeModal();
            showToast('Assignment published.', 'success');
          });
        }
      }
    );
  });

  root.querySelectorAll('[data-submit-asg]').forEach((b) => {
    b.addEventListener('click', () => {
      const asg = s.assignments.find((x) => x.id === b.dataset.submitAsg);
      openModal(
        `Submit Assignment (${asg.courseCode})`,
        `
        <form id="form-sub-asg" class="space-y-3">
          <div><label class="field-label">GitHub / Google Drive / Live URL</label><input name="url" type="url" class="field-input" required placeholder="https://github.com/..." /></div>
          <div><label class="field-label">Notes</label><textarea name="notes" rows="2" class="field-textarea"></textarea></div>
          <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Submit Link</button></div>
        </form>
        `,
        {
          onOpen: (dlg) => {
            dlg.querySelector('#form-sub-asg').addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const cleanUrl = sanitizeUrl(fd.get('url'));
              if (cleanUrl === '#') {
                showToast('Please enter a valid http:// or https:// URL.', 'error');
                return;
              }
              const isLate = new Date().toISOString().slice(0, 10) > asg.dueDate;
              await upsertDocument('submissions', null, {
                assignmentId: asg.id, studentId: u.linkedStudentId, studentName: u.fullName,
                submissionUrl: cleanUrl, notes: fd.get('notes'), submittedAt: new Date().toISOString(),
                isLate, marksAwarded: null, feedback: '', status: 'SUBMITTED'
              }, u, 'SUBMIT_ASSIGNMENT');
              closeModal();
              showToast(`Submitted (${isLate ? 'LATE' : 'ON TIME'}).`, 'success');
            });
          }
        }
      );
    });
  });

  root.querySelectorAll('[data-grade-sub]').forEach((b) => {
    b.addEventListener('click', async () => {
      const score = prompt('Enter Marks Awarded (e.g., 18):', '18');
      if (score === null) return;
      const fb = prompt('Feedback Note:', 'Well structured solution.');
      await upsertDocument('submissions', b.dataset.gradeSub, { marksAwarded: Number(score), feedback: fb || '', status: 'GRADED' }, u, 'GRADE_ASSIGNMENT');
      showToast('Assignment graded.', 'success');
    });
  });
}

// ============================================================================
// VIEW 11: Marks, CBCS SGPA/CGPA & Re-Evaluation Requests
// ============================================================================
function renderMarksView(root) {
  const s = getStore();
  const u = appState.user;
  const visibleMarks = ['STUDENT', 'PARENT'].includes(u.role) ? s.marks.filter((m) => m.studentId === u.linkedStudentId) : s.marks;

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Internal/External Marks, CBCS SGPA &amp; Backlogs</h1>
          <p class="text-xs text-slate-500">10 Point CBCS Grade Scale (O=10 down to F=0 Backlog) with automatic SGPA and CGPA calculation</p>
        </div>
        <div class="flex gap-2">
          ${['STUDENT', 'PARENT'].includes(u.role) ? `<button type="button" id="btn-print-my-grade" class="btn-secondary text-xs">Print A4 Grade Card</button>` : ''}
          ${u.role === 'STUDENT' ? `<button type="button" id="btn-req-reeval" class="btn-primary text-xs">Request Recheck</button>` : ''}
          ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? `<button type="button" id="btn-enter-marks" class="btn-primary text-xs">+ Enter / Update Marks</button>` : ''}
        </div>
      </div>

      <div class="card p-5">
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead><tr><th>Student</th><th>Course / Sem</th><th>Internal</th><th>External</th><th>Total %</th><th>Grade / GP</th><th>Status</th></tr></thead>
            <tbody>
              ${visibleMarks
                .map(
                  (m) => `
                <tr>
                  <td class="font-bold">${esc(m.studentName)}<div class="text-[11px] text-slate-400">${esc(m.studentId)}</div></td>
                  <td><span class="badge badge-indigo">${esc(m.courseCode)}</span> Sem ${m.semester} (${m.credits} Cr)</td>
                  <td>${m.internalScore}/${m.internalMax}</td>
                  <td>${m.externalScore}/${m.externalMax}</td>
                  <td class="font-bold">${m.totalPct}%</td>
                  <td class="font-extrabold text-[#1D63ED]">${esc(m.letterGrade)} (${m.gradePoint})</td>
                  <td><span class="badge ${m.resultStatus === 'PASS' ? 'badge-green' : 'badge-red'}">${esc(m.resultStatus)}</span></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Re-Evaluation Requests -->
      ${
        isFeatureEnabled('hallTicketBonafide', s.settings.features)
          ? `
        <div class="card p-5">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Marks Recheck Requests (${s.reevalRequests.length})</h2>
          <div class="space-y-2">
            ${s.reevalRequests
              .filter((r) => !['STUDENT', 'PARENT'].includes(u.role) || r.studentId === u.linkedStudentId)
              .map(
                (r) => `
              <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div>
                  <strong>${esc(r.studentName)} | ${esc(r.courseCode)} (Current: ${r.currentScore}%)</strong>
                  <div class="text-slate-500 mt-0.5">${esc(r.reason)}</div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="badge ${r.status === 'REVISED' ? 'badge-green' : 'badge-amber'}">${esc(r.status)}</span>
                  ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) && r.status === 'PENDING' ? `<button type="button" class="btn-pill-sm" data-resolve-reeval="${r.id}">Mark Revised</button>` : ''}
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>`
          : ''
      }
    </div>
  `;

  root.querySelector('#btn-print-my-grade')?.addEventListener('click', () => printGradeCard(u.linkedStudentId));
  root.querySelector('#btn-req-reeval')?.addEventListener('click', () => {
    const courseCode = prompt('Enter Course Code for marks recheck (for example CS303):', 'CS303');
    if (!courseCode) return;
    const cleanCode = courseCode.trim().toUpperCase();
    const matchedMark = s.marks.find((m) => m.studentId === u.linkedStudentId && m.courseCode.toUpperCase() === cleanCode);
    const reason = prompt('Reason for marks recheck:', 'Requesting step marking verification.');
    if (!reason || !reason.trim()) return;
    upsertDocument('reevalRequests', null, {
      studentId: u.linkedStudentId, studentName: u.fullName, courseId: matchedMark?.courseId || cleanCode, courseCode: cleanCode,
      semester: matchedMark?.semester || getCurrentStudentRecord()?.currentSemester || 3, currentScore: matchedMark ? matchedMark.totalPct : 0,
      reason: reason.trim(), status: 'PENDING', reviewerNotes: ''
    }, u, 'REQUEST_REEVAL').then(() => showToast('Marks recheck request submitted.', 'success'));
  });

  root.querySelectorAll('[data-resolve-reeval]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('reevalRequests', b.dataset.resolveReeval, { status: 'REVISED', reviewerNotes: `Reviewed by ${u.fullName}` }, u, 'RESOLVE_REEVAL');
      showToast('Marks recheck updated to REVISED.', 'success');
    });
  });

  root.querySelector('#btn-enter-marks')?.addEventListener('click', () => {
    openModal(
      'Enter / Update CBCS Marks',
      `
      <form id="form-marks" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Student</label><select name="studentId" class="field-select">${getVisibleStudents().map((st) => `<option value="${st.studentId}">${esc(st.fullName)} (${esc(st.studentId)})</option>`).join('')}</select></div>
          <div><label class="field-label">Course</label><select name="courseId" class="field-select">${s.courses.map((c) => `<option value="${c.courseId}">${esc(c.code)} ,  ${esc(c.title)}</option>`).join('')}</select></div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Internal (Max 30)</label><input name="internal" type="number" min="0" max="30" value="25" class="field-input" required /></div>
          <div><label class="field-label">External (Max 70)</label><input name="external" type="number" min="0" max="70" value="58" class="field-input" required /></div>
        </div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Compute Grade &amp; Save</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-marks').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const st = s.students.find((x) => x.studentId === fd.get('studentId'));
            const c = s.courses.find((x) => x.courseId === fd.get('courseId'));
            const internal = Number(fd.get('internal'));
            const external = Number(fd.get('external'));
            const grade = computeCbcsGrade(internal, 30, external, 70);
            const markId = `${c.courseId}_${st.studentId}_${st.currentSemester}`;
            await upsertDocument('marks', markId, {
              studentId: st.studentId, studentName: st.fullName, programId: st.programId,
              courseId: c.courseId, courseCode: c.code, credits: c.credits, semester: st.currentSemester,
              examType: 'REGULAR', internalScore: internal, internalMax: 30, externalScore: external, externalMax: 70,
              ...grade, isLocked: false, updatedByUid: u.uid
            }, u, 'UPDATE_MARKS');
            recalculateStudentSandboxStats(st.studentId);
            closeModal();
            showToast(`Saved ${grade.letterGrade} (${grade.totalPct}%) for ${st.fullName}`, 'success');
          });
        }
      }
    );
  });
}

// ============================================================================
// VIEW 12: Exam Hall-Tickets & Bonafide Certificates (A4 Print + SVG QR)
// ============================================================================
function renderHallTicketsView(root) {
  const s = getStore();
  const minPct = Number(s.settings.university.minAttendancePct || 75);
  const students = getVisibleStudents();

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Exam Hall Tickets, Seating & Bonafide</h1>
          <p class="text-xs text-slate-500">Automatically checks fee clearance and attendance to unlock A4 admit cards and alternating room seating sheets</p>
        </div>
        ${!['STUDENT', 'PARENT'].includes(appState.user.role) ? '<button type="button" id="btn-zigzag-seating" class="btn-primary text-xs">Room Seating Generator</button>' : ''}
      </div>

      <div class="card p-5">
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead><tr><th>Student</th><th>Attendance Check</th><th>Fee Clearance</th><th>Hall Ticket</th><th>Bonafide</th></tr></thead>
            <tbody>
              ${students
                .map((st) => {
                  const attOk = Number(st.overallAttendancePct) >= minPct || st.attendanceCondoned;
                  const feeOk = Number(st.balanceDue) <= 0;
                  const unlocked = attOk && feeOk;
                  return `
                  <tr>
                    <td class="font-bold">${esc(st.fullName)}<div class="text-[11px] text-slate-400">${esc(st.studentId)} | ${esc(st.programCode)} Sem ${st.currentSemester}</div></td>
                    <td><span class="badge ${attOk ? 'badge-green' : 'badge-red'}">${st.overallAttendancePct}% ${st.attendanceCondoned ? '(Condoned)' : ''}</span></td>
                    <td><span class="badge ${feeOk ? 'badge-green' : 'badge-amber'}">${feeOk ? 'Cleared' : `Due ${fmtINR(st.balanceDue)}`}</span></td>
                    <td>
                      <button type="button" class="${unlocked ? 'btn-primary' : 'btn-secondary'} text-[11px] py-1 px-2.5" data-print-ht="${st.studentId}" ${unlocked ? '' : 'disabled'}>
                        ${unlocked ? 'Print Hall Ticket' : 'Locked'}
                      </button>
                    </td>
                    <td><button type="button" class="btn-secondary text-[11px] py-1 px-2.5" data-print-bonafide="${st.studentId}">Print Bonafide</button></td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-print-ht]').forEach((b) => b.addEventListener('click', () => printHallTicket(b.dataset.printHt)));
  root.querySelectorAll('[data-print-bonafide]').forEach((b) => b.addEventListener('click', () => printBonafide(b.dataset.printBonafide)));
  root.querySelector('#btn-zigzag-seating')?.addEventListener('click', () => openZigZagSeatingModal(getFutureCtx()));
}

// ============================================================================
// VIEW 13: Fee Ledger, Scholarships, Dynamic UPI QR & 10% Cap Enforcement
// ============================================================================
function renderFeesView(root) {
  const s = getStore();
  const u = appState.user;
  const students = getVisibleStudents();
  const visibleFees = ['STUDENT', 'PARENT'].includes(u.role) ? s.fees.filter((f) => f.studentId === u.linkedStudentId) : s.fees;
  const uni = s.settings.university;

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Fee Ledger, Scholarships &amp; Dynamic UPI QR</h1>
          <p class="text-xs text-neutral-500">Record tuition payments, generate dynamic UPI QR codes, and enforce the 10% concession cap for Accounts staff.</p>
        </div>
        <div class="flex gap-2">
          <button type="button" id="btn-export-fees" class="btn-secondary text-xs">Export CSV</button>
          ${['ADMIN', 'ACCOUNTS'].includes(u.role) ? `<button type="button" id="btn-collect-fee" class="btn-primary text-xs">+ Collect Payment</button>` : ''}
        </div>
      </div>

      <!-- Student Balance + Dynamic UPI QR Card -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="card p-5 lg:col-span-2">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Student Fee Balances</h2>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Student</th><th>Total Fee</th><th>Paid</th><th>Balance</th><th>Action</th></tr></thead>
              <tbody>
                ${students
                  .slice(0, 10)
                  .map(
                    (st) => `
                  <tr>
                    <td class="font-bold">${esc(st.fullName)}<div class="text-[11px] text-slate-400">${esc(st.studentId)}</div></td>
                    <td>${fmtINR(st.totalFeeDue)}</td>
                    <td class="text-emerald-600 font-semibold">${fmtINR(st.paidFee)}</td>
                    <td class="font-extrabold ${st.balanceDue > 0 ? 'text-amber-600' : 'text-emerald-600'}">${fmtINR(st.balanceDue)}</td>
                    <td>
                      <div class="flex gap-1.5">
                        ${st.balanceDue > 0 ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-show-upi="${st.studentId}">UPI QR</button><button type="button" class="btn-secondary text-[11px] py-1 px-2" data-inst-plan="${st.studentId}">Installments</button>` : `<span class="badge badge-green">Cleared</span>`}
                        ${['ADMIN', 'ACCOUNTS'].includes(u.role) && st.balanceDue > 0 ? `<a href="https://wa.me/${st.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`UniPulse Fee Reminder: Balance due is ${fmtINR(st.balanceDue)} for ${st.fullName} (${st.studentId}). Pay via UPI ${uni.upiId}.`)}" target="_blank" rel="noopener noreferrer" class="btn-secondary text-[11px] py-1 px-2">WhatsApp</a>` : ''}
                      </div>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card p-5 flex flex-col items-center justify-center text-center" id="upi-qr-box">
          <span class="badge badge-indigo mb-2">Dynamic UPI Fee QR</span>
          ${generateSvgQr(`upi://pay?pa=${uni.upiId}&pn=${uni.shortCode}&cu=INR`, 148)}
          <div class="text-xs font-bold text-slate-800 mt-3">${esc(uni.upiId)}</div>
          <p class="text-[11px] text-slate-400 mt-1">Click any student's <strong>UPI QR</strong> button to generate an exact amount payment QR.</p>
        </div>
      </div>

      <!-- Receipts Ledger -->
      <div class="card p-5">
        <h2 class="text-sm font-extrabold text-slate-900 mb-3">Fee Receipts (${visibleFees.length})</h2>
        <div class="erp-table-wrap">
          <table class="erp-table">
            <thead><tr><th>Receipt #</th><th>Student</th><th>Head / Mode</th><th>Concession</th><th>Paid</th><th>Action</th></tr></thead>
            <tbody>
              ${visibleFees
                .map(
                  (f) => `
                <tr>
                  <td class="font-bold text-[#1D63ED]">${esc(f.receiptNo)}<div class="text-[10.5px] text-slate-400">${esc(f.dateStr)}</div></td>
                  <td class="font-semibold">${esc(f.studentName)}</td>
                  <td>${esc(f.feeHead)} | <span class="badge badge-slate">${esc(f.paymentMode)}</span></td>
                  <td>${f.concessionPct}% (${fmtINR(f.concessionAmount)})</td>
                  <td class="font-extrabold text-emerald-700">${fmtINR(f.amountPaid)}</td>
                  <td>
                    <div class="flex gap-1.5">
                      <button type="button" class="btn-secondary text-[11px] py-1 px-2" data-print-rcpt="${f.id}">Print</button>
                      ${u.role === 'ADMIN' && f.status !== 'VOID' ? `<button type="button" class="btn-danger-soft text-[11px] py-1" data-void-fee="${f.id}">Void</button>` : ''}
                    </div>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#btn-export-fees')?.addEventListener('click', () => {
    downloadCsv('unipulse-fees.csv', ['ReceiptNo', 'Date', 'StudentID', 'StudentName', 'Head', 'ConcessionPct', 'AmountPaid', 'Mode', 'Status'],
      visibleFees.map((f) => [f.receiptNo, f.dateStr, f.studentId, f.studentName, f.feeHead, f.concessionPct, f.amountPaid, f.paymentMode, f.status]));
  });

  root.querySelector('#btn-collect-fee')?.addEventListener('click', () => openCollectFeeModal());

  root.querySelectorAll('[data-show-upi]').forEach((b) => {
    b.addEventListener('click', () => {
      const st = s.students.find((x) => x.studentId === b.dataset.showUpi);
      if (!st) return;
      const uri = `upi://pay?pa=${uni.upiId}&pn=${uni.shortCode}&am=${st.balanceDue}&tn=${st.studentId}&cu=INR`;
      const box = root.querySelector('#upi-qr-box');
      box.innerHTML = `
        <span class="badge badge-green mb-2">${esc(st.fullName)} | ${fmtINR(st.balanceDue)}</span>
        ${generateSvgQr(uri, 152)}
        <div class="text-xs font-bold text-slate-800 mt-3">${esc(uni.upiId)}</div>
        <div class="text-[10.5px] text-slate-400 break-all mt-1">${esc(uri)}</div>
      `;
    });
  });

  root.querySelectorAll('[data-print-rcpt]').forEach((b) => b.addEventListener('click', () => printFeeReceipt(b.dataset.printRcpt)));
  root.querySelectorAll('[data-inst-plan]').forEach((b) => b.addEventListener('click', () => openInstallmentSchedulerModal(b.dataset.instPlan, getFutureCtx())));
  root.querySelectorAll('[data-void-fee]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('fees', b.dataset.voidFee, { status: 'VOID' }, u, 'VOID_RECEIPT');
      showToast('Receipt marked VOID (immutable ledger preserved).', 'warning');
    });
  });
}

function openCollectFeeModal(preselectStudentId = '') {
  const s = getStore();
  const u = appState.user;
  const maxConc = u.role === 'ACCOUNTS' ? 10 : 100;
  const preSt = s.students.find((x) => x.studentId === preselectStudentId);
  const defaultAmt = preSt && preSt.balanceDue > 0 ? preSt.balanceDue : 23500;

  openModal(
    'Collect Student Fee Payment',
    `
    <form id="form-collect-fee" class="space-y-3">
      <div><label class="field-label">Student</label><select name="studentId" class="field-select">${s.students.map((st) => `<option value="${st.studentId}" ${preselectStudentId === st.studentId ? 'selected' : ''}>${esc(st.fullName)} (${esc(st.studentId)}) | Due ${fmtINR(st.balanceDue)}</option>`).join('')}</select></div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Fee Head</label><select name="feeHead" class="field-select"><option>TUITION</option><option>EXAM</option><option>HOSTEL</option><option>LIBRARY_FINE</option><option>OTHER</option></select></div>
        <div><label class="field-label">Payment Mode</label><select name="paymentMode" class="field-select"><option>UPI</option><option>BANK</option><option>CARD</option><option>CASH</option></select></div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div><label class="field-label">Base Amount (₹)</label><input name="baseAmount" type="number" min="100" value="${defaultAmt}" class="field-input" required /></div>
        <div><label class="field-label">Concession % (Max ${maxConc}% for ${u.role})</label><input name="concessionPct" type="number" min="0" max="${maxConc}" value="0" class="field-input" /></div>
      </div>
      <div><label class="field-label">Reference / UTR Number</label><input name="referenceNo" class="field-input" placeholder="UPI / NEFT Ref #" /></div>
      <div class="flex justify-end pt-2"><button type="submit" class="btn-primary text-xs">Record Payment</button></div>
    </form>
    `,
    {
      onOpen: (dlg) => {
        dlg.querySelector('#form-collect-fee').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const rcpt = await collectFeeTransaction({
              studentId: fd.get('studentId'),
              feeHead: fd.get('feeHead'),
              baseAmount: Number(fd.get('baseAmount')),
              concessionPct: Number(fd.get('concessionPct')),
              paymentMode: fd.get('paymentMode'),
              referenceNo: fd.get('referenceNo'),
              actor: u
            });
            closeModal();
            showToast(`Receipt ${rcpt.receiptNo} recorded (${fmtINR(rcpt.amountPaid)})!`, 'success');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      }
    }
  );
}

// ============================================================================
// VIEW 14: Campus Ops Desk (Library, Hostel Gatepasses & Helpdesk Tickets)
// ============================================================================
function renderCampusOpsView(root) {
  const s = getStore();
  const u = appState.user;
  const isParent = u.role === 'PARENT';
  const isScoped = u.role === 'STUDENT' || isParent;
  const tab = appState.campusOpsTab;
  const myStudent = getCurrentStudentRecord();

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Campus Operations Desk</h1>
          <p class="text-xs text-slate-500">${isParent ? 'Monitor library loans, authorize child hostel gatepasses, and contact campus helpdesk' : 'Library stock & overdue fines | Hostel room allocation & gatepasses | Student helpdesk'}</p>
        </div>
        <div class="flex gap-1.5 bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
          <button type="button" data-ops-tab="library" class="px-3 py-1.5 rounded-lg ${tab === 'library' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Library</button>
          <button type="button" data-ops-tab="hostel" class="px-3 py-1.5 rounded-lg ${tab === 'hostel' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Hostel &amp; Gatepass</button>
          <button type="button" data-ops-tab="helpdesk" class="px-3 py-1.5 rounded-lg ${tab === 'helpdesk' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Helpdesk</button>
        </div>
      </div>

      ${
        tab === 'library'
          ? `
        <div class="grid grid-cols-1 ${isParent ? '' : 'lg:grid-cols-2'} gap-5">
          ${
            !isParent
              ? `
          <div class="card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-sm font-extrabold text-slate-900">Library Catalog (${s.libraryBooks.length})</h2>
              ${['ADMIN', 'ACCOUNTS'].includes(u.role) ? '<button type="button" id="btn-add-book" class="btn-secondary text-xs">+ Add Book</button>' : ''}
            </div>
            <div class="space-y-2.5">
              ${s.libraryBooks
                .map(
                  (b) => `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div>
                    <div class="text-xs font-bold text-slate-900">${esc(b.title)}</div>
                    <div class="text-[11px] text-slate-500">${esc(b.author)} | Shelf ${esc(b.shelfCode)}</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="badge ${b.availableCopies > 0 ? 'badge-green' : 'badge-red'}">${b.availableCopies}/${b.totalCopies}</span>
                    ${['ADMIN', 'ACCOUNTS'].includes(u.role) && b.availableCopies > 0 ? `<button type="button" class="btn-pill-sm" data-issue-book="${b.id}">Issue</button>` : ''}
                  </div>
                </div>`
                )
                .join('')}
            </div>
          </div>`
              : ''
          }
          <div class="card p-5">
            <h2 class="text-sm font-extrabold text-slate-900 mb-3">${isParent ? 'Child Borrowed Books & Library Dues' : 'Active & Overdue Book Loans'}</h2>
            <div class="space-y-2.5">
              ${s.bookLoans
                .filter((l) => !isScoped || l.studentId === u.linkedStudentId)
                .map(
                  (l) => `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div class="font-bold">${esc(l.bookTitle)}</div>
                    <div class="text-slate-500">${esc(l.studentName)} | Due ${esc(l.dueDate)} ${l.fineAmount > 0 ? `| Fine ${fmtINR(l.fineAmount)}` : ''}</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="badge ${l.status === 'RETURNED' ? 'badge-green' : l.status === 'OVERDUE' ? 'badge-red' : 'badge-amber'}">${esc(l.status)}</span>
                    ${['ADMIN', 'ACCOUNTS'].includes(u.role) && l.status !== 'RETURNED' ? `<button type="button" class="btn-secondary text-[11px] py-1" data-return-loan="${l.id}">Return</button>` : ''}
                  </div>
                </div>`
                )
                .join('') || '<p class="text-xs text-slate-500">No active library loans.</p>'}
            </div>
          </div>
        </div>`
          : tab === 'hostel'
            ? `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card p-5">
            <h2 class="text-sm font-extrabold text-slate-900 mb-3">${isParent ? 'Child Hostel Residence' : 'Hostel Room Allocation'}</h2>
            <div class="space-y-2.5">
              ${
                isParent && myStudent
                  ? `<div class="p-4 rounded-xl bg-blue-50/60 border border-blue-100 text-xs space-y-1.5">
                      <div class="font-bold text-slate-900">${esc(myStudent.fullName)} (${esc(myStudent.studentId)})</div>
                      <div class="text-slate-600">Assigned Room: <strong>${esc(myStudent.hostelRoom || 'Day Scholar')}</strong></div>
                      <div class="text-slate-500">Guardian Contact on File: ${esc(myStudent.guardianName)} (${esc(myStudent.guardianPhone)})</div>
                    </div>`
                  : s.hostelRooms
                      .map(
                        (r) => `
                      <div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                        <div><strong>${esc(r.roomNo)}</strong> (${esc(r.block)})<div class="text-slate-500">Occupants: ${(r.occupantStudentIds || []).join(', ') || 'Vacant'}</div></div>
                        <div class="flex items-center gap-1.5 shrink-0">
                          <span class="badge ${r.status === 'FULL' ? 'badge-amber' : 'badge-green'}">${(r.occupantStudentIds || []).length}/${r.capacity} ${esc(r.status)}</span>
                          ${['ADMIN', 'ACCOUNTS'].includes(u.role) && (r.occupantStudentIds || []).length < r.capacity ? `<button type="button" class="btn-pill-sm" data-alloc-room="${r.id}">Allocate</button>` : ''}
                        </div>
                      </div>`
                      )
                      .join('')
              }
            </div>
          </div>
          <div class="card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-sm font-extrabold text-slate-900">Leave Gatepasses &amp; Guardian Consent</h2>
              ${u.role === 'STUDENT' ? `<button type="button" id="btn-req-gatepass" class="btn-primary text-xs">+ Request Gatepass</button>` : ''}
            </div>
            <div class="space-y-2.5">
              ${s.gatepasses
                .filter((g) => !isScoped || g.studentId === u.linkedStudentId)
                .map(
                  (g) => `
                <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <strong>${esc(g.studentName)} (${esc(g.roomNo)})</strong>
                    <div class="text-slate-500">${esc(g.reason)} | ${esc(g.outDate)} to ${esc(g.expectedReturn)}</div>
                    <div class="mt-1 flex flex-wrap items-center gap-1.5">
                      <span class="badge ${g.parentConsent === 'APPROVED' ? 'badge-green' : g.parentConsent === 'DECLINED' ? 'badge-red' : 'badge-slate'}">Parent Consent: ${esc(g.parentConsent || 'PENDING')}</span>
                      ${g.parentNote ? `<span class="text-[11px] text-slate-500">"${esc(g.parentNote)}"</span>` : ''}
                    </div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <span class="badge ${g.status === 'APPROVED' ? 'badge-green' : g.status === 'REJECTED' ? 'badge-red' : 'badge-amber'}">${esc(g.status)}</span>
                    ${isParent && g.status === 'PENDING' ? `<button type="button" class="btn-primary text-[11px] py-1 px-2.5" data-parent-gp-ok="${g.id}">Grant Consent</button><button type="button" class="btn-danger-soft text-[11px] py-1" data-parent-gp-no="${g.id}">Decline</button>` : ''}
                    ${['ADMIN', 'ACCOUNTS', 'HOD'].includes(u.role) && g.status === 'PENDING' ? `<button type="button" class="btn-pill-sm" data-approve-gp="${g.id}">Approve</button>` : ''}
                  </div>
                </div>`
                )
                .join('') || '<p class="text-xs text-slate-500">No gatepass requests on record.</p>'}
            </div>
          </div>
        </div>`
            : `
        <div class="card p-5">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-extrabold text-slate-900">${isParent ? 'Parent Inquiries & Support Desk' : 'Student & Parent Helpdesk Tickets'}</h2>
            ${isScoped ? `<button type="button" id="btn-new-ticket" class="btn-primary text-xs">${isParent ? '+ Raise Parent Inquiry' : '+ Raise Ticket'}</button>` : ''}
          </div>
          <div class="space-y-2.5">
            ${s.helpdeskTickets
              .filter((t) => !isScoped || t.studentId === u.linkedStudentId)
              .map(
                (t) => `
              <div class="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div>
                  <span class="badge badge-indigo mr-1">${esc(t.category)}</span>
                  <strong>${esc(t.subject)}</strong> | ${esc(t.studentName)}
                  <div class="text-slate-500 mt-1">${esc(t.description)}</div>
                  ${t.resolutionNote ? `<div class="text-[11px] text-emerald-700 mt-1">Resolution: ${esc(t.resolutionNote)}</div>` : ''}
                </div>
                <div class="flex items-center gap-2">
                  <span class="badge ${t.status === 'RESOLVED' ? 'badge-green' : 'badge-amber'}">${esc(t.status)}</span>
                  ${!isScoped && t.status !== 'RESOLVED' ? `<button type="button" class="btn-pill-sm" data-resolve-tkt="${t.id}">Resolve</button>` : ''}
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>`
      }
    </div>
  `;

  root.querySelectorAll('[data-ops-tab]').forEach((b) => b.addEventListener('click', () => { appState.campusOpsTab = b.dataset.opsTab; renderCampusOpsView(root); }));
  root.querySelector('#btn-add-book')?.addEventListener('click', () => {
    openModal(
      'Add Library Book',
      `
      <form id="form-new-book" class="space-y-3">
        <div><label class="field-label">Book Title</label><input name="title" class="field-input" required /></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Author</label><input name="author" class="field-input" required /></div>
          <div><label class="field-label">ISBN</label><input name="isbn" class="field-input" value="978-0135957059" /></div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="field-label">Category</label><input name="category" class="field-input" value="Computer Science" /></div>
          <div><label class="field-label">Copies</label><input name="copies" type="number" min="1" value="5" class="field-input" /></div>
          <div><label class="field-label">Shelf Code</label><input name="shelfCode" class="field-input" value="CS-D1" /></div>
        </div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Add to Catalog</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-book').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const copies = Number(fd.get('copies') || 1);
            await upsertDocument('libraryBooks', null, {
              isbn: fd.get('isbn'), title: String(fd.get('title')).trim(), author: String(fd.get('author')).trim(),
              category: fd.get('category'), totalCopies: copies, availableCopies: copies, shelfCode: fd.get('shelfCode')
            }, u, 'ADD_LIBRARY_BOOK');
            closeModal();
            showToast('Book added to library catalog.', 'success');
          });
        }
      }
    );
  });
  root.querySelectorAll('[data-issue-book]').forEach((b) => {
    b.addEventListener('click', async () => {
      const stuId = sanitizeDocId(prompt('Enter Student ID to issue book (e.g., UNI-2025-001):', 'UNI-2025-001'));
      if (!stuId) return;
      try {
        await issueBookTransaction(b.dataset.issueBook, stuId, u);
        showToast('Book issued successfully.', 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });
  });
  root.querySelectorAll('[data-return-loan]').forEach((b) => {
    b.addEventListener('click', async () => {
      const res = await returnBookTransaction(b.dataset.returnLoan, u);
      showToast(`Book returned. Overdue fine: ${fmtINR(res?.fineAmount || 0)}`, 'success');
    });
  });
  root.querySelectorAll('[data-alloc-room]').forEach((b) => {
    b.addEventListener('click', async () => {
      const rawId = prompt('Enter Student ID to allocate to this room (for example UNI-2025-004):', 'UNI-2025-004');
      if (rawId === null) return;
      const stuId = sanitizeDocId(rawId);
      if (!stuId) { showToast('Invalid Student ID format.', 'error'); return; }
      try {
        await allocateHostelRoomTransaction(b.dataset.allocRoom, stuId, u);
        showToast(`Allocated hostel room to ${stuId}.`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });
  });
  root.querySelector('#btn-req-gatepass')?.addEventListener('click', async () => {
    const reason = prompt('Reason for leave gatepass:', 'Family visit');
    if (!reason) return;
    await upsertDocument('gatepasses', null, {
      studentId: u.linkedStudentId, studentName: u.fullName, roomNo: getCurrentStudentRecord()?.hostelRoom || 'H-A204',
      reason, outDate: new Date().toISOString().slice(0, 10), expectedReturn: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
      status: 'PENDING', parentConsent: 'PENDING', parentNote: '', approvedByUid: ''
    }, u, 'REQUEST_GATEPASS');
    showToast('Gatepass submitted for parent consent and warden approval.', 'success');
  });
  root.querySelectorAll('[data-parent-gp-ok]').forEach((b) => {
    b.addEventListener('click', async () => {
      const note = prompt('Optional guardian note for hostel warden:', 'Confirmed with family. Approved to travel.');
      if (note === null) return;
      await cosignGatepassAsParent(b.dataset.parentGpOk, 'APPROVED', note, u);
      showToast('Parent consent recorded for hostel warden review.', 'success');
    });
  });
  root.querySelectorAll('[data-parent-gp-no]').forEach((b) => {
    b.addEventListener('click', async () => {
      const note = prompt('Reason for declining gatepass consent:', 'Please stay on campus before exams.');
      if (note === null) return;
      await cosignGatepassAsParent(b.dataset.parentGpNo, 'DECLINED', note, u);
      showToast('Gatepass consent declined by guardian.', 'warning');
    });
  });
  root.querySelectorAll('[data-approve-gp]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('gatepasses', b.dataset.approveGp, { status: 'APPROVED', approvedByUid: u.uid }, u, 'APPROVE_GATEPASS');
      showToast('Gatepass approved.', 'success');
    });
  });
  root.querySelector('#btn-new-ticket')?.addEventListener('click', async () => {
    const subject = prompt(isParent ? 'Parent Inquiry Subject (for example Fee Query, Mentor Meeting, or Attendance):' : 'Ticket Subject (for example Bonafide Certificate or Fee Query):');
    if (!subject || !subject.trim()) return;
    const stuName = myStudent?.fullName || u.fullName;
    await upsertDocument('helpdeskTickets', null, {
      studentId: u.linkedStudentId, studentName: stuName, category: isParent ? 'FEE_QUERY' : 'BONAFIDE', subject: subject.trim(),
      description: isParent ? `Submitted by Guardian (${u.fullName}) via Parent Portal.` : 'Submitted via Student Portal.',
      priority: 'MEDIUM', status: 'OPEN',
      resolutionNote: '', assignedToRole: 'ACCOUNTS'
    }, u, 'CREATE_TICKET');
    showToast(isParent ? 'Parent inquiry submitted to campus desk.' : 'Helpdesk ticket raised.', 'success');
  });
  root.querySelectorAll('[data-resolve-tkt]').forEach((b) => {
    b.addEventListener('click', async () => {
      await upsertDocument('helpdeskTickets', b.dataset.resolveTkt, { status: 'RESOLVED', resolutionNote: `Resolved by ${u.fullName}` }, u, 'RESOLVE_TICKET');
      showToast('Helpdesk ticket resolved.', 'success');
    });
  });
}

// ============================================================================
// VIEW 15: Placement Cell & Graduated Alumni Portal
// ============================================================================
function renderPlacementsView(root) {
  const s = getStore();
  const u = appState.user;
  const myStudent = getCurrentStudentRecord();
  const alumni = s.students.filter((st) => st.enrollmentStatus === 'ALUMNI');

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Placement Drives, Skill Passport & Alumni</h1>
          <p class="text-xs text-slate-500">Matches CGPA and backlog eligibility automatically with verified student placement readiness scores</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${myStudent ? `<button type="button" id="btn-my-passport" class="btn-primary text-xs">${u.role === 'PARENT' ? 'Child Skill Passport' : 'My Skill Passport'}</button>` : `<button type="button" id="btn-sample-passport" class="btn-secondary text-xs">Preview Skill Passport</button>`}
          ${['ADMIN', 'HOD'].includes(u.role) ? '<button type="button" id="btn-new-drive" class="btn-primary text-xs">+ Add Placement Drive</button>' : ''}
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${s.placementDrives
          .map((d) => {
            const eligible = myStudent && Number(myStudent.cgpa) >= d.minCGPA && Number(myStudent.activeBacklogs) <= d.maxBacklogs;
            const applied = myStudent && (d.applicantIds || []).includes(myStudent.studentId);
            return `
            <div class="card p-5 space-y-3">
              <div class="flex items-center justify-between">
                <span class="badge badge-indigo">₹${d.packageLPA} LPA</span>
                <span class="badge ${d.status === 'OPEN' ? 'badge-green' : 'badge-slate'}">${esc(d.status)} | ${esc(d.driveDate)}</span>
              </div>
              <div>
                <h3 class="font-extrabold text-base text-slate-900">${esc(d.companyName)}</h3>
                <div class="text-xs text-slate-500">${esc(d.roleTitle)} | Min CGPA ${d.minCGPA} | Max Backlogs ${d.maxBacklogs}</div>
              </div>
              <div class="flex gap-2 text-xs">
                <span class="badge badge-slate">Applied: ${(d.applicantIds || []).length}</span>
                <span class="badge badge-amber">Shortlisted: ${(d.shortlistedIds || []).length}</span>
                <span class="badge badge-green">Offered: ${(d.offeredIds || []).length}</span>
              </div>
              ${
                u.role === 'STUDENT'
                  ? `<button type="button" class="${applied ? 'btn-secondary' : 'btn-primary'} w-full text-xs" data-apply-drive="${d.id}" ${applied || !eligible ? 'disabled' : ''}>
                      ${applied ? 'Applied' : eligible ? 'Apply Now' : 'Not Eligible (Check CGPA/Backlogs)'}
                    </button>`
                  : ''
              }
            </div>`;
          })
          .join('')}
      </div>

      <div class="card p-5">
        <h2 class="text-sm font-extrabold text-slate-900 mb-3">Graduated Alumni Showcase (${alumni.length})</h2>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${alumni
            .map(
              (a) => `
            <div class="p-3.5 rounded-xl bg-[#F5F9FF] border border-[#DBEAFE] flex items-center gap-3">
              <div class="w-10 h-10 rounded-full bg-[#1D63ED] text-white font-bold text-xs flex items-center justify-center">${esc(initials(a.fullName))}</div>
              <div>
                <div class="text-xs font-extrabold text-slate-900">${esc(a.fullName)}</div>
                <div class="text-[11px] text-slate-500">${esc(a.programCode)} | CGPA ${a.cgpa}</div>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-apply-drive]').forEach((b) => {
    b.addEventListener('click', async () => {
      const drv = s.placementDrives.find((x) => x.id === b.dataset.applyDrive);
      if (!drv || !myStudent) return;
      const nextIds = [...new Set([...(drv.applicantIds || []), myStudent.studentId])];
      await upsertDocument('placementDrives', drv.id, { applicantIds: nextIds }, u, 'APPLY_PLACEMENT');
      showToast(`Applied to ${drv.companyName}!`, 'success');
    });
  });
  root.querySelector('#btn-my-passport')?.addEventListener('click', () => openSkillPassportModal(myStudent.studentId, getFutureCtx()));
  root.querySelector('#btn-sample-passport')?.addEventListener('click', () => openSkillPassportModal(s.students[0]?.studentId, getFutureCtx()));
  root.querySelector('#btn-new-drive')?.addEventListener('click', () => {
    openModal(
      'Post Campus Placement Drive',
      `
      <form id="form-new-drive" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Company Name</label><input name="companyName" class="field-input" required placeholder="Infosys / TCS Digital" /></div>
          <div><label class="field-label">Role Title</label><input name="roleTitle" class="field-input" required placeholder="Software Engineer" /></div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="field-label">Package (LPA)</label><input name="packageLPA" type="number" step="0.5" value="12" class="field-input" /></div>
          <div><label class="field-label">Min CGPA</label><input name="minCGPA" type="number" step="0.1" value="7.0" class="field-input" /></div>
          <div><label class="field-label">Drive Date</label><input name="driveDate" type="date" value="2027-02-15" class="field-input" /></div>
        </div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Publish Drive</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-drive').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            await upsertDocument('placementDrives', null, {
              companyName: String(fd.get('companyName')).trim(), roleTitle: String(fd.get('roleTitle')).trim(),
              packageLPA: Number(fd.get('packageLPA') || 10), driveDate: fd.get('driveDate'),
              eligibleProgramIds: ['PROG-BTECH-CSE', 'PROG-MBA'], minCGPA: Number(fd.get('minCGPA') || 7),
              maxBacklogs: 0, applicantIds: [], shortlistedIds: [], offeredIds: [], status: 'OPEN'
            }, u, 'CREATE_PLACEMENT_DRIVE');
            closeModal();
            showToast('Placement drive published.', 'success');
          });
        }
      }
    );
  });
}

// ============================================================================
// VIEW 16: Campus Notices & Announcements
// ============================================================================
function renderNoticesView(root) {
  const s = getStore();
  const u = appState.user;
  const visibleNotices = s.notices.filter(
    (n) =>
      u.role === 'ADMIN' ||
      !n.targetRole ||
      n.targetRole === 'ALL' ||
      n.targetRole === u.role ||
      (u.role === 'PARENT' && n.targetRole === 'STUDENT')
  );

  const emergencyNotice = s.notices.find((n) => n.isEmergency);
  const emergencyRead = emergencyNotice && (emergencyNotice.readByUids || []).includes(u.uid);

  root.innerHTML = `
    <div class="space-y-5">
      ${
        emergencyNotice
          ? `
        <div class="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-red-900">
            <span class="badge badge-red mr-1.5">URGENT BROADCAST</span>
            <strong>${esc(emergencyNotice.title)}:</strong> ${esc(emergencyNotice.body)}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <span class="text-[11px] font-semibold text-red-700">${(emergencyNotice.readByUids || []).length} read</span>
            ${emergencyRead ? '<span class="badge badge-green">Acknowledged</span>' : `<button type="button" id="btn-ack-emergency" data-ack-id="${emergencyNotice.id}" class="btn-danger-soft text-[11px] py-1">Mark as Read</button>`}
          </div>
        </div>`
          : ''
      }
      <div class="flex items-center justify-between">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Campus Notices &amp; Circulars</h1>
          <p class="text-xs text-slate-500">Live pinned announcements triggering browser alerts for subscribed campus members</p>
        </div>
        ${['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS'].includes(u.role) ? `<button type="button" id="btn-post-notice" class="btn-primary text-xs">+ Post Notice</button>` : ''}
      </div>
      <div class="space-y-3">
        ${visibleNotices
          .map(
            (n) => `
          <div class="card p-5 ${n.pinned ? 'border-l-4 border-l-[#1D63ED]' : ''}">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-2">
                ${n.isEmergency ? `<span class="badge badge-red">EMERGENCY</span>` : ''}
                ${n.pinned ? `<span class="badge badge-indigo">PINNED</span>` : ''}
                <span class="badge badge-slate">${esc(n.category)}</span>
                <span class="text-[11px] text-slate-400">Read by ${(n.readByUids || []).length} user(s)</span>
              </div>
              <div class="flex items-center gap-2">
                ${(n.readByUids || []).includes(u.uid) ? '<span class="badge badge-green">Read</span>' : `<button type="button" class="btn-pill-sm" data-read-notice="${n.id}">Mark Read</button>`}
                <span class="text-[11px] text-slate-400">By ${esc(n.postedByName)}</span>
              </div>
            </div>
            <h3 class="text-sm font-extrabold text-slate-900">${esc(n.title)}</h3>
            <p class="text-xs text-slate-600 mt-1 leading-relaxed">${esc(n.body)}</p>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;

  root.querySelector('#btn-post-notice')?.addEventListener('click', () => {
    openModal(
      'Post Campus Notice',
      `
      <form id="form-notice" class="space-y-3">
        <div><label class="field-label">Title</label><input name="title" class="field-input" required /></div>
        <div><label class="field-label">Message</label><textarea name="body" rows="3" class="field-textarea" required></textarea></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Category</label><select name="category" class="field-select"><option>ACADEMIC</option><option>EXAM</option><option>FEE</option><option>PLACEMENT</option><option>EVENT</option></select></div>
          <div><label class="field-label">Target Role</label><select name="targetRole" class="field-select"><option>ALL</option><option>STUDENT</option><option>PARENT</option><option>FACULTY</option></select></div>
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="inline-flex items-center gap-2 text-xs font-semibold"><input type="checkbox" name="pinned" checked /> Pin to top and notify users</label>
          ${['ADMIN', 'HOD'].includes(u.role) ? '<label class="inline-flex items-center gap-2 text-xs font-semibold text-red-700"><input type="checkbox" name="isEmergency" /> High priority Emergency Broadcast (flashes on all dashboards)</label>' : ''}
        </div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Publish Notice</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-notice').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const title = String(fd.get('title')).trim();
            const body = String(fd.get('body')).trim();
            await upsertDocument('notices', null, {
              title, body, category: fd.get('category'), targetRole: fd.get('targetRole'),
              targetDeptId: 'ALL', pinned: Boolean(fd.get('pinned')), isEmergency: Boolean(fd.get('isEmergency')),
              readByUids: [u.uid], postedByName: u.fullName
            }, u, 'POST_NOTICE');
            closeModal();
            dispatchCampusNotification({ category: 'notices', title: `New Notice: ${title}`, body, url: './#notices' });
          });
        }
      }
    );
  });

  root.querySelectorAll('[data-read-notice]').forEach((b) => {
    b.addEventListener('click', async () => {
      await markNoticeRead(b.dataset.readNotice, u);
      showToast('Notice read receipt recorded.', 'success');
    });
  });
}

// ============================================================================
// VIEW 17: Feature Store & Tier Presets (`STARTER`, `GROWTH`, `PRO` + Listener Meter)
// ============================================================================
function renderFeatureStoreView(root) {
  const s = getStore();
  const u = appState.user;
  const features = s.settings.features;
  const activeListeners = getActiveListenerKeys();

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-extrabold text-slate-900">Feature Store &amp; Modular Tier Presets</h1>
          <p class="text-xs text-neutral-500">Enable or disable campus modules live. Inactive modules pause live data sync automatically to reduce database usage.</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="badge badge-indigo">Active Firestore Listeners: ${activeListeners.length}</span>
        </div>
      </div>

      <!-- 3 Tier Preset Cards -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
        ${['STARTER', 'GROWTH', 'PRO']
          .map((tier) => {
            const isCurr = features.tierPreset === tier;
            const desc =
              tier === 'STARTER' ? 'Core ERP only (Students, Courses, Manual Attendance, Marks, Fees, Notices).'
                : tier === 'GROWTH' ? 'Adds Question Bank + A4 Papers, Promotion Engine, Rotating QR, Assignments & Hall Tickets.'
                  : 'All 9 Modules ON including Timed Online Quizzes, CBCS Electives, Campus Ops & Placements.';
            return `
            <div class="card p-5 ${isCurr ? 'ring-2 ring-[#1D63ED] bg-[#F5F9FF]' : ''}">
              <div class="flex items-center justify-between mb-2">
                <span class="font-extrabold text-base text-slate-900">${tier}</span>
                ${isCurr ? `<span class="badge badge-indigo">Active Plan</span>` : ''}
              </div>
              <p class="text-xs text-slate-500 mb-4">${desc}</p>
              <button type="button" class="${isCurr ? 'btn-secondary' : 'btn-primary'} w-full text-xs" data-apply-tier="${tier}">
                ${isCurr ? 'Current Preset' : `Switch to ${tier}`}
              </button>
            </div>`;
          })
          .join('')}
      </div>

      <!-- Individual 9 Feature Module Toggles -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${FEATURE_MODULES.map((mod) => {
          const on = isFeatureEnabled(mod.key, features);
          return `
          <div class="card p-4 flex items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-extrabold text-sm text-slate-900">${esc(mod.name)}</span>
                <span class="badge badge-slate">${mod.minTier}+</span>
              </div>
              <p class="text-xs text-slate-500 mt-1">${esc(mod.description)}</p>
              <div class="text-[10.5px] text-slate-400 mt-2">
                Listeners: ${mod.listenerKeys.length ? mod.listenerKeys.map((k) => `<code>${k}</code>`).join(', ') : '<em>Shared Core</em>'}
                ${mod.dependsOn.length ? ` | Requires: <strong>${mod.dependsOn.join(', ')}</strong>` : ''}
              </div>
            </div>
            <label class="toggle-switch mt-1">
              <input type="checkbox" data-toggle-feature="${mod.key}" ${on ? 'checked' : ''} />
              <span class="toggle-slider"></span>
            </label>
          </div>`;
        }).join('')}
      </div>

      <!-- Live Listener Registry Inspector -->
      <div class="card p-4">
        <div class="text-xs font-extrabold text-slate-800 mb-2">Active Listener Registry (${activeListeners.length} subscriptions)</div>
        <div class="flex flex-wrap gap-1.5">
          ${activeListeners.map((k) => `<span class="badge badge-green">${esc(k)}</span>`).join('')}
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-apply-tier]').forEach((b) => {
    b.addEventListener('click', async () => {
      const preset = TIER_PRESETS[b.dataset.applyTier];
      await updateFeatureFlags(preset, u);
      showToast(`Switched campus plan to ${b.dataset.applyTier}. Active listeners: ${getActiveListenerCount()}`, 'success');
    });
  });

  root.querySelectorAll('[data-toggle-feature]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const next = applyFeatureToggle(features, chk.dataset.toggleFeature, chk.checked);
      await updateFeatureFlags(next, u);
      showToast(`${chk.dataset.toggleFeature} turned ${chk.checked ? 'ON' : 'OFF'} | Active listeners: ${getActiveListenerCount()}`, 'info');
    });
  });
}

// ============================================================================
// VIEW 18: Settings, Alert Preferences, Users/RBAC, Demo Provisioner & Audit Logs
// ============================================================================
function renderSettingsView(root) {
  const s = getStore();
  const u = appState.user;
  const prefs = loadAlertPrefs();
  const uni = s.settings.university;

  root.innerHTML = `
    <div class="space-y-5">
      <div>
        <h1 class="text-xl font-extrabold text-slate-900">Settings, Alerts &amp; Administration</h1>
        <p class="text-xs text-slate-500">Manage live notification preferences${u.role === 'ADMIN' ? ', University Config, RBAC Users, Demo Tools & Immutable Audit Logs' : ''}</p>
      </div>

      <!-- Per-User Notification Preferences (Available to ALL 5 Roles) -->
      <div class="card p-5 space-y-3">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-sm font-extrabold text-slate-900">Live Browser Alert Preferences</h2>
            <p class="text-xs text-neutral-500">Saved on this device and synced with your account preferences when signed in.</p>
          </div>
          <button type="button" id="btn-test-alert" class="btn-secondary text-xs">Send Test Notification</button>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
          ${[
            ['enabled', 'Master Alerts'],
            ['quizzes', 'Quizzes & Marks'],
            ['notices', 'Pinned Notices'],
            ['attendance', 'Attendance'],
            ['approvals', 'Approvals & Fees']
          ]
            .map(
              ([k, lbl]) => `
            <label class="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs font-semibold cursor-pointer">
              <input type="checkbox" data-pref-key="${k}" ${prefs[k] ? 'checked' : ''} />
              <span>${lbl}</span>
            </label>`
            )
            .join('')}
        </div>
      </div>

      ${
        u.role === 'ADMIN'
          ? `
        <!-- Demo & Firebase Seeding Tools -->
        <div class="card p-5 space-y-3 border-l-4 border-l-amber-400">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-extrabold text-slate-900">Campus Demo Seeder &amp; Six Role Account Setup</h2>
              <p class="text-xs text-neutral-500">Populate sample campus records or create demo role accounts for testing. Remove demo accounts before launching to students.</p>
            </div>
            <span class="badge badge-indigo">Active Listeners: ${getActiveListenerCount()}</span>
          </div>
          <div class="flex flex-wrap gap-2.5">
            <button type="button" id="btn-seed-demo" class="btn-primary text-xs">Seed Demo University Data</button>
            <button type="button" id="btn-provision-roles" class="btn-secondary text-xs">Provision 6 Demo Role Accounts</button>
            <button type="button" id="btn-clear-demo" class="btn-danger-soft text-xs">Clear Seeded Demo Data</button>
          </div>
        </div>

        <!-- University Policy Config -->
        <div class="card p-5">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">University Identity &amp; Promotion Rules</h2>
          <form id="form-uni-settings" class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div><label class="field-label">University Name</label><input name="universityName" class="field-input text-xs" value="${esc(uni.universityName)}" /></div>
            <div><label class="field-label">Academic Session</label><input name="currentSession" class="field-input text-xs" value="${esc(uni.currentSession)}" /></div>
            <div><label class="field-label">Official UPI ID</label><input name="upiId" class="field-input text-xs" value="${esc(uni.upiId)}" /></div>
            <div><label class="field-label">Min Attendance %</label><input name="minAttendancePct" type="number" class="field-input text-xs" value="${uni.minAttendancePct}" /></div>
            <div><label class="field-label">Min Promotion CGPA</label><input name="minPromotionCGPA" type="number" step="0.1" class="field-input text-xs" value="${uni.minPromotionCGPA}" /></div>
            <div><label class="field-label">Max Active Backlogs</label><input name="maxActiveBacklogs" type="number" class="field-input text-xs" value="${uni.maxActiveBacklogs}" /></div>
            <div class="md:col-span-3 flex justify-end"><button type="submit" class="btn-primary text-xs">Save University Settings</button></div>
          </form>
        </div>

        <!-- User Accounts & Student ID Linking -->
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 class="text-sm font-extrabold text-slate-900">User Accounts and Role Directory (${s.users.length})</h2>
              <p class="text-xs text-slate-500">Approve pending student signups, link Student IDs, or provision new staff accounts.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" id="btn-bulk-upload-users" class="btn-secondary text-xs">Bulk Upload (CSV / Excel)</button>
              <button type="button" id="btn-create-staff" class="btn-primary text-xs">+ Create User Account</button>
            </div>
          </div>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Name / Email</th><th>Role</th><th>Dept / Student Link</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                ${s.users
                  .map(
                    (usr) => `
                  <tr>
                    <td class="font-bold">${esc(usr.fullName)}<div class="text-[11px] font-normal text-slate-400">${esc(usr.email)}</div></td>
                    <td><span class="badge badge-indigo">${esc(usr.role)}</span></td>
                    <td class="text-xs">${esc(usr.departmentId || 'ALL')} ${usr.linkedStudentId ? `| ${esc(usr.linkedStudentId)}` : ''}</td>
                    <td><span class="badge ${usr.status === 'ACTIVE' ? 'badge-green' : 'badge-amber'}">${esc(usr.status)}</span></td>
                    <td>
                      <div class="flex flex-wrap gap-1.5">
                        ${['STUDENT', 'PARENT'].includes(usr.role) ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-link-student="${esc(usr.uid)}">${usr.role === 'PARENT' ? 'Link Child ID' : 'Link Student ID'}</button>` : ''}
                        ${usr.uid !== u.uid ? `<button type="button" class="btn-secondary text-[11px] py-1 px-2" data-toggle-user-status="${esc(usr.uid)}">${usr.status === 'ACTIVE' ? 'Disable' : 'Activate'}</button>` : '<span class="text-[11px] text-slate-400">Current Admin</span>'}
                      </div>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Immutable Audit Logs -->
        <div class="card p-5">
          <h2 class="text-sm font-extrabold text-slate-900 mb-3">Immutable Audit Logs (${s.auditLogs.length})</h2>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Details</th></tr></thead>
              <tbody>
                ${s.auditLogs
                  .slice(0, 15)
                  .map(
                    (l) => `
                  <tr>
                    <td><span class="badge badge-indigo">${esc(l.action)}</span></td>
                    <td class="text-xs font-semibold">${esc(l.actorName)} (${esc(l.actorRole)})</td>
                    <td class="text-xs"><code>${esc(l.targetCollection)}/${esc(l.targetId)}</code></td>
                    <td class="text-xs text-slate-500">${esc(l.details)}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
          : ''
      }
    </div>
  `;

  root.querySelectorAll('[data-pref-key]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const next = { ...loadAlertPrefs(), [chk.dataset.prefKey]: chk.checked };
      if (chk.dataset.prefKey === 'enabled' && chk.checked && 'Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
      }
      saveAlertPrefsLocal(next);
      await updateNotificationPrefs(u.uid, next).catch(() => {});
      showToast('Notification preferences updated.', 'success');
    });
  });

  root.querySelector('#btn-test-alert')?.addEventListener('click', () => {
    dispatchCampusNotification({
      category: 'notices',
      title: 'UniPulse Test Alert',
      body: 'Live browser alerts and direct navigation are working properly.',
      url: './#notices'
    });
  });

  root.querySelector('#btn-bulk-upload-users')?.addEventListener('click', () => openBulkUserUploadModal());

  root.querySelector('#btn-create-staff')?.addEventListener('click', () => {
    openModal(
      'Create Managed User Account',
      `
      <form id="form-new-staff" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Full Name</label><input name="fullName" class="field-input" required /></div>
          <div><label class="field-label">Email</label><input name="email" type="email" class="field-input" required /></div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Temporary Password</label><input name="password" type="password" minlength="6" value="Welcome@123" class="field-input" required /></div>
          <div>
            <label class="field-label">Role</label>
            <select name="role" class="field-select"><option>FACULTY</option><option>HOD</option><option>ACCOUNTS</option><option>STUDENT</option><option>PARENT</option><option>ADMIN</option></select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Department</label><select name="departmentId" class="field-select">${s.departments.map((d) => `<option value="${esc(d.deptId)}">${esc(d.code)} | ${esc(d.name)}</option>`).join('')}<option value="ALL">ALL</option></select></div>
          <div><label class="field-label">Linked Student ID (optional)</label><input name="linkedStudentId" class="field-input" placeholder="e.g., UNI-2025-002" /></div>
        </div>
        <div class="flex justify-end pt-2"><button type="submit" class="btn-primary text-xs">Create Account</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-staff').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              if (isSandboxMode()) {
                await upsertDocument('users', `usr-${Date.now()}`, {
                  uid: `usr-${Date.now()}`,
                  fullName: fd.get('fullName'),
                  email: fd.get('email'),
                  role: fd.get('role'),
                  departmentId: fd.get('departmentId'),
                  linkedStudentId: fd.get('linkedStudentId') || '',
                  status: 'ACTIVE',
                  isDemo: false
                }, u, 'CREATE_USER');
              } else {
                await createManagedUser({
                  fullName: fd.get('fullName'),
                  email: fd.get('email'),
                  password: fd.get('password'),
                  role: fd.get('role'),
                  departmentId: fd.get('departmentId'),
                  linkedStudentId: fd.get('linkedStudentId') || ''
                });
              }
              closeModal();
              showToast('User account created and activated.', 'success');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        }
      }
    );
  });

  root.querySelectorAll('[data-link-student]').forEach((b) => {
    b.addEventListener('click', async () => {
      const targetUid = b.dataset.linkStudent;
      const rawId = prompt('Enter Student / Child ID to link (for example UNI-2025-001):', 'UNI-2025-001');
      if (rawId === null) return;
      const stuId = sanitizeDocId(rawId);
      if (!stuId) { showToast('Invalid Student ID format.', 'error'); return; }
      await upsertDocument('users', targetUid, { linkedStudentId: stuId, status: 'ACTIVE' }, u, 'LINK_STUDENT_ACCOUNT');
      showToast(`Linked ${stuId} and activated account.`, 'success');
    });
  });

  root.querySelectorAll('[data-toggle-user-status]').forEach((b) => {
    b.addEventListener('click', async () => {
      const target = s.users.find((x) => x.uid === b.dataset.toggleUserStatus);
      if (!target) return;
      const nextStatus = target.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
      await upsertDocument('users', target.uid, { status: nextStatus }, u, 'TOGGLE_USER_STATUS');
      showToast(`${target.fullName} marked ${nextStatus}.`, 'info');
    });
  });

  root.querySelector('#btn-seed-demo')?.addEventListener('click', async () => {
    const res = await seedDemoDataToFirestore(u);
    showToast(`Seeded ${res.totalDocs} university demo documents.`, 'success');
  });

  root.querySelector('#btn-provision-roles')?.addEventListener('click', async () => {
    if (isSandboxMode()) {
      showToast('In Demo Mode all 6 roles are already active in the top bar switcher. Connect live credentials to create cloud accounts.', 'info');
      return;
    }
    try {
      const results = await provisionDemoRoleAccounts();
      const okCount = results.filter((r) => r.ok).length;
      showToast(`Created ${okCount} of 5 Demo Role accounts cleanly.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  root.querySelector('#btn-clear-demo')?.addEventListener('click', async () => {
    if (!confirm('Clear seeded demo documents?')) return;
    const res = await clearDemoData(u);
    showToast(res.message, 'warning');
  });

  root.querySelector('#form-uni-settings')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await updateUniversitySettings(
      {
        universityName: fd.get('universityName'),
        currentSession: fd.get('currentSession'),
        upiId: fd.get('upiId'),
        minAttendancePct: Number(fd.get('minAttendancePct')),
        minPromotionCGPA: Number(fd.get('minPromotionCGPA')),
        maxActiveBacklogs: Number(fd.get('maxActiveBacklogs'))
      },
      u
    );
    showToast('University settings saved.', 'success');
  });
}

// ============================================================================
// ADMIN Bulk User Upload Engine (CSV + Excel .xlsx/.xls + Dry-Run Validation)
// ============================================================================
function parseCsvRecords(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  return rows.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (cols[idx] ?? '').trim(); });
    return obj;
  });
}

async function parseUploadedUserSpreadsheet(file) {
  const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 5 MB upload limit. Please split it into smaller batches.');
  }
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') {
    const text = await file.text();
    return parseCsvRecords(text);
  }
  if (ext === 'xlsx' || ext === 'xls') {
    let XLSX;
    try {
      XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    } catch {
      throw new Error('Could not load Excel parser offline. Save your spreadsheet as CSV in Excel and upload the CSV file.');
    }
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
    return rawRows.map((r) => {
      const norm = {};
      Object.entries(r).forEach(([k, v]) => {
        norm[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')] = String(v ?? '').trim();
      });
      return norm;
    });
  }
  throw new Error('Unsupported file format. Please upload a .csv, .xlsx, or .xls file.');
}

function normalizeBulkUserRow(raw, idx, seenEmails, existingEmails, baseStudentNum) {
  const fullName = raw.fullname || raw.name || '';
  const email = (raw.email || '').toLowerCase().trim();
  const role = (raw.role || 'STUDENT').toUpperCase().trim();
  const rawDept = (raw.departmentid || raw.department || raw.dept || 'DEPT-CSE').toUpperCase().trim();
  const departmentId = rawDept === 'ALL' ? 'ALL' : rawDept.startsWith('DEPT-') ? rawDept : `DEPT-${rawDept}`;
  const programRaw = (raw.programid || raw.program || 'PROG-BTECH-CSE').toUpperCase().trim();
  const programId = programRaw.startsWith('PROG-') ? programRaw : `PROG-${programRaw}`;
  const semester = Math.max(1, Math.min(8, Number(raw.semester || raw.sem || 1) || 1));
  const phone = raw.phone || raw.mobile || '';
  const tempPassword = raw.temppassword || raw.password || 'Welcome@123';
  const designation = raw.designation || '';
  let linkedStudentId = (raw.linkedstudentid || raw.studentid || raw.childid || '').toUpperCase().trim();

  const validRoles = ['ADMIN', 'HOD', 'FACULTY', 'ACCOUNTS', 'STUDENT', 'PARENT'];
  const errors = [];
  if (!fullName) errors.push('Missing full name');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Invalid email');
  if (!validRoles.includes(role)) errors.push(`Invalid role (${role})`);
  if (tempPassword.length < 6) errors.push('Password under 6 chars');
  if (email && seenEmails.has(email)) errors.push('Duplicate email in file');
  if (role === 'PARENT' && !linkedStudentId) errors.push('Parent requires linkedStudentId');
  if (linkedStudentId && !sanitizeDocId(linkedStudentId)) errors.push('Invalid Student ID characters');
  if (!sanitizeDocId(departmentId)) errors.push('Invalid departmentId');

  if (email) seenEmails.add(email);
  if (role === 'STUDENT' && !linkedStudentId) {
    linkedStudentId = `UNI-2026-${String(baseStudentNum + idx).padStart(3, '0')}`;
  }

  return {
    rowNum: idx + 2,
    fullName,
    email,
    role,
    departmentId,
    programId,
    semester,
    phone,
    tempPassword,
    designation: designation || (role === 'PARENT' ? `Guardian (${linkedStudentId})` : role),
    linkedStudentId: ['STUDENT', 'PARENT'].includes(role) ? linkedStudentId : '',
    isExisting: existingEmails.has(email),
    valid: errors.length === 0,
    errorText: errors.join(', ')
  };
}

function openBulkUserUploadModal() {
  const s = getStore();
  const u = appState.user;
  if (!u || u.role !== 'ADMIN') return;

  let parsedRows = [];
  let importResults = [];

  openModal(
    'Bulk Upload Users (CSV or Excel)',
    `
    <div class="space-y-4">
      <div class="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div class="text-slate-700">
          Upload a <strong>.csv</strong>, <strong>.xlsx</strong>, or <strong>.xls</strong> file to create Students, Faculty, Parents, HODs, Accounts, or Admins in one batch.
        </div>
        <button type="button" id="btn-dl-bulk-template" class="btn-secondary text-[11.5px] py-1 px-3 shrink-0">Download CSV Template</button>
      </div>

      <div class="space-y-2.5">
        <label class="field-label" for="input-bulk-user-file">Select CSV or Excel File</label>
        <input id="input-bulk-user-file" type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" class="field-input text-xs py-2" />
        <label class="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input id="chk-bulk-create-student" type="checkbox" checked />
          <span>Automatically create Student Directory enrollment records for STUDENT rows</span>
        </label>
      </div>

      <div id="bulk-preview-area" class="hidden space-y-3">
        <div id="bulk-summary-pills" class="flex flex-wrap gap-2 text-xs"></div>
        <div class="erp-table-wrap max-h-56 overflow-y-auto border border-slate-100 rounded-xl">
          <table class="erp-table text-xs">
            <thead><tr><th>Row</th><th>Name &amp; Email</th><th>Role</th><th>Dept / Student Link</th><th>Validation</th></tr></thead>
            <tbody id="bulk-preview-tbody"></tbody>
          </table>
        </div>
      </div>

      <div id="bulk-progress-wrap" class="hidden space-y-2">
        <div class="flex items-center justify-between text-xs font-semibold text-slate-700">
          <span id="bulk-progress-label">Preparing upload...</span>
          <span id="bulk-progress-pct">0%</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
          <div id="bulk-progress-bar" class="h-full bg-[#1D63ED] transition-all" style="width:0%"></div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <button type="button" id="btn-dl-bulk-report" class="btn-secondary text-xs hidden">Download Result Report CSV</button>
        <div class="flex gap-2 ml-auto">
          <button type="button" id="btn-bulk-run-import" class="btn-primary text-xs" disabled>Import Valid Users</button>
        </div>
      </div>
    </div>
    `,
    {
      large: true,
      onOpen: (dlg) => {
        const fileInput = dlg.querySelector('#input-bulk-user-file');
        const previewArea = dlg.querySelector('#bulk-preview-area');
        const summaryPills = dlg.querySelector('#bulk-summary-pills');
        const previewTbody = dlg.querySelector('#bulk-preview-tbody');
        const progressWrap = dlg.querySelector('#bulk-progress-wrap');
        const progressLabel = dlg.querySelector('#bulk-progress-label');
        const progressPct = dlg.querySelector('#bulk-progress-pct');
        const progressBar = dlg.querySelector('#bulk-progress-bar');
        const btnRun = dlg.querySelector('#btn-bulk-run-import');
        const btnReport = dlg.querySelector('#btn-dl-bulk-report');
        const chkCreateStudent = dlg.querySelector('#chk-bulk-create-student');

        dlg.querySelector('#btn-dl-bulk-template').addEventListener('click', () => {
          downloadCsv(
            'unipulse-users-template.csv',
            ['fullName', 'email', 'role', 'departmentId', 'linkedStudentId', 'programId', 'semester', 'phone', 'tempPassword'],
            [
              ['Aarav Sharma', 'aarav.sharma@unipulse.edu.in', 'STUDENT', 'DEPT-CSE', 'UNI-2026-101', 'PROG-BTECH-CSE', 1, '+91 98765 51001', 'Welcome@123'],
              ['Mrs. Sunita Sharma', 'sunita.sharma@unipulse.edu.in', 'PARENT', 'DEPT-CSE', 'UNI-2026-101', '', '', '+91 98765 51002', 'Welcome@123'],
              ['Prof. Nikhil Verma', 'nikhil.verma@unipulse.edu.in', 'FACULTY', 'DEPT-ECE', '', '', '', '+91 98765 51003', 'Welcome@123'],
              ['Dr. Shalini Rao', 'shalini.rao@unipulse.edu.in', 'HOD', 'DEPT-MBA', '', '', '', '+91 98765 51004', 'Welcome@123'],
              ['Rakesh Menon', 'rakesh.menon@unipulse.edu.in', 'ACCOUNTS', 'ALL', '', '', '', '+91 98765 51005', 'Welcome@123']
            ]
          );
          showToast('Downloaded sample CSV template. Open it in Excel or Google Sheets.', 'info');
        });

        fileInput.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          btnReport.classList.add('hidden');
          progressWrap.classList.add('hidden');
          try {
            const rawRecords = await parseUploadedUserSpreadsheet(file);
            if (!rawRecords.length) {
              showToast('No user rows found in the uploaded file.', 'warning');
              return;
            }
            if (rawRecords.length > 500) {
              showToast('Maximum 500 rows per upload batch. Please split larger spreadsheets.', 'warning');
              return;
            }
            const seenEmails = new Set();
            const existingEmails = new Set(s.users.map((x) => (x.email || '').toLowerCase()));
            const baseNum = s.students.length + 101;
            parsedRows = rawRecords.map((r, i) => normalizeBulkUserRow(r, i, seenEmails, existingEmails, baseNum));

            const validCount = parsedRows.filter((r) => r.valid).length;
            const errCount = parsedRows.length - validCount;

            summaryPills.innerHTML = `
              <span class="badge badge-slate">Total Rows: ${parsedRows.length}</span>
              <span class="badge badge-green">Valid Ready: ${validCount}</span>
              ${errCount > 0 ? `<span class="badge badge-red">Errors Skipped: ${errCount}</span>` : ''}
            `;

            previewTbody.innerHTML = parsedRows
              .map(
                (r) => `
              <tr>
                <td class="text-slate-400">#${r.rowNum}</td>
                <td><div class="font-bold text-slate-900">${esc(r.fullName || 'Missing')}</div><div class="text-[11px] text-slate-500">${esc(r.email || 'Missing')}</div></td>
                <td><span class="badge badge-indigo">${esc(r.role)}</span></td>
                <td class="text-[11px]">${esc(r.departmentId)} ${r.linkedStudentId ? `| ${esc(r.linkedStudentId)}` : ''}</td>
                <td>${r.valid ? `<span class="badge badge-green">${r.isExisting ? 'Ready (Sync)' : 'Valid'}</span>` : `<span class="badge badge-red">${esc(r.errorText)}</span>`}</td>
              </tr>`
              )
              .join('');

            previewArea.classList.remove('hidden');
            btnRun.disabled = validCount === 0;
            btnRun.textContent = `Import ${validCount} Valid User(s)`;
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        btnRun.addEventListener('click', async () => {
          const validRows = parsedRows.filter((r) => r.valid);
          if (!validRows.length) return;
          btnRun.disabled = true;
          fileInput.disabled = true;
          progressWrap.classList.remove('hidden');
          importResults = [];
          const createStuRecords = Boolean(chkCreateStudent.checked);
          let createdCount = 0;
          let failedCount = 0;

          for (let i = 0; i < validRows.length; i++) {
            const r = validRows[i];
            const pct = Math.round(((i + 1) / validRows.length) * 100);
            progressLabel.textContent = `Importing ${i + 1} of ${validRows.length}: ${r.fullName} (${r.role})`;
            progressPct.textContent = `${pct}%`;
            progressBar.style.width = `${pct}%`;

            try {
              let createdUid = '';
              if (isSandboxMode()) {
                const existing = s.users.find((x) => (x.email || '').toLowerCase() === r.email);
                createdUid = existing ? existing.uid : `usr-bulk-${Date.now()}-${i}`;
                await upsertDocument('users', createdUid, {
                  uid: createdUid,
                  fullName: r.fullName,
                  email: r.email,
                  role: r.role,
                  departmentId: r.departmentId,
                  linkedStudentId: r.linkedStudentId,
                  designation: r.designation,
                  phone: r.phone,
                  status: 'ACTIVE',
                  isDemo: false
                }, u);
              } else {
                const createdProf = await createManagedUser({
                  email: r.email,
                  password: r.tempPassword,
                  fullName: r.fullName,
                  role: r.role,
                  departmentId: r.departmentId,
                  linkedStudentId: r.linkedStudentId,
                  designation: r.designation,
                  phone: r.phone,
                  isDemo: false
                });
                createdUid = createdProf?.uid || '';
                // Gentle pacing to respect Firebase Auth client rate limits
                if (i < validRows.length - 1) await new Promise((res) => setTimeout(res, 180));
              }

              // Auto-create Student Directory record for STUDENT rows if checked and not already present
              if (r.role === 'STUDENT' && createStuRecords && r.linkedStudentId && !s.students.some((st) => st.studentId === r.linkedStudentId)) {
                const prog = s.programs.find((p) => p.programId === r.programId) || s.programs[0];
                const totalFee = Number(prog.annualTuitionFee || 110000) + Number(prog.examFeePerSem || 3500);
                await upsertDocument('students', r.linkedStudentId, {
                  studentId: r.linkedStudentId,
                  rollNo: `26${prog.code.replace(/[^A-Z]/g, '').slice(0, 3)}${String(i + 1).padStart(3, '0')}`,
                  fullName: r.fullName,
                  email: r.email,
                  phone: r.phone || '+91 98765 00000',
                  gender: 'Other',
                  dob: '2006-05-15',
                  bloodGroup: 'O+',
                  guardianName: `Guardian of ${r.fullName}`,
                  guardianPhone: r.phone || '+91 98765 00000',
                  deptId: prog.deptId,
                  programId: prog.programId,
                  programCode: prog.code,
                  admissionYear: 2026,
                  currentYear: Math.ceil(r.semester / 2),
                  currentSemester: r.semester,
                  section: 'A',
                  academicSession: s.settings.university.currentSession || '2026 to 2027',
                  enrollmentStatus: 'ACTIVE',
                  cgpa: 0,
                  activeBacklogs: 0,
                  overallAttendancePct: 100,
                  attendanceCondoned: false,
                  scholarshipPct: 0,
                  totalFeeDue: totalFee,
                  paidFee: 0,
                  balanceDue: totalFee,
                  mentorUid: 'demo-faculty-uid',
                  mentorName: 'Prof. Siddharth Sen',
                  hostelRoom: '',
                  userUid: createdUid,
                  enrolledElectives: [],
                  promotionHistory: []
                }, u);
              }

              createdCount += 1;
              importResults.push({ row: r.rowNum, fullName: r.fullName, email: r.email, role: r.role, linkedStudentId: r.linkedStudentId, status: 'SUCCESS', message: 'Imported cleanly' });
            } catch (err) {
              failedCount += 1;
              importResults.push({ row: r.rowNum, fullName: r.fullName, email: r.email, role: r.role, linkedStudentId: r.linkedStudentId, status: 'FAILED', message: err.message });
            }
          }

          progressLabel.textContent = `Completed: ${createdCount} imported, ${failedCount} failed.`;
          btnReport.classList.remove('hidden');
          fileInput.disabled = false;
          await logAudit(u, 'BULK_USER_IMPORT', 'users', `batch-${Date.now()}`, `Imported ${createdCount} user(s), ${failedCount} failed.`);
          showToast(`Bulk upload finished: ${createdCount} imported, ${failedCount} failed.`, failedCount > 0 ? 'warning' : 'success');
          renderAll();
        });

        btnReport.addEventListener('click', () => {
          downloadCsv(
            'unipulse-bulk-import-report.csv',
            ['Row', 'FullName', 'Email', 'Role', 'LinkedStudentID', 'Status', 'Message'],
            importResults.map((x) => [x.row, x.fullName, x.email, x.role, x.linkedStudentId, x.status, x.message])
          );
        });
      }
    }
  );
}

// ============================================================================
// Dedicated Print Builders (ID Card, Grade Card, Hall Ticket, Bonafide, Receipt)
// ============================================================================
function printStudentIdCard(studentId) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  const uni = s.settings.university;
  if (!st) return;
  triggerPrint(
    'print-student-id',
    `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1D63ED;padding-bottom:6px;margin-bottom:8px;">
      <div>
        <div style="font-size:11px;font-weight:800;color:#312E81;">${esc(uni.shortCode)} UNIVERSITY</div>
        <div style="font-size:8.5px;color:#64748B;">OFFICIAL STUDENT ID | ${esc(uni.currentSession)}</div>
      </div>
      <div style="width:26px;height:26px;border-radius:50%;background:#1D63ED;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;">${esc(initials(st.fullName))}</div>
    </div>
    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
      <div style="font-size:9.5px;line-height:1.5;">
        <div style="font-size:12px;font-weight:800;color:#0F172A;">${esc(st.fullName)}</div>
        <div><strong>ID:</strong> ${esc(st.studentId)} (${esc(st.rollNo)})</div>
        <div><strong>Program:</strong> ${esc(st.programCode)} | Y${st.currentYear}/S${st.currentSemester}</div>
        <div><strong>Blood Group:</strong> ${esc(st.bloodGroup)} | <strong>Phone:</strong> ${esc(st.phone)}</div>
      </div>
      ${generateSvgQr(`UNIPULSE-ID:${st.studentId}`, 66)}
    </div>
    `
  );
}

function printGradeCard(studentId) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  const uni = s.settings.university;
  if (!st) return;
  const stMarks = s.marks.filter((m) => m.studentId === studentId);
  triggerPrint(
    'print-grade-card',
    `
    <div style="text-align:center;border-bottom:2px solid #0F172A;padding-bottom:10px;margin-bottom:12px;">
      <div style="font-size:18px;font-weight:800;">${esc(uni.universityName)}</div>
      <div style="font-size:12px;">CBCS SEMESTER GRADE CARD / TRANSCRIPT | SESSION ${esc(uni.currentSession)}</div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:12px;">
      <div><strong>Student:</strong> ${esc(st.fullName)} (${esc(st.studentId)})<br/><strong>Program:</strong> ${esc(st.programCode)} | Year ${st.currentYear} / Sem ${st.currentSemester}</div>
      <div style="text-align:right;"><strong>CGPA:</strong> ${st.cgpa} / 10<br/><strong>Active Backlogs:</strong> ${st.activeBacklogs}</div>
    </div>
    <table class="print-table">
      <thead><tr><th>Course</th><th>Credits</th><th>Internal</th><th>External</th><th>Total %</th><th>Grade</th><th>GP</th><th>Result</th></tr></thead>
      <tbody>
        ${stMarks.map((m) => `<tr><td>${esc(m.courseCode)}</td><td>${m.credits}</td><td>${m.internalScore}/${m.internalMax}</td><td>${m.externalScore}/${m.externalMax}</td><td>${m.totalPct}%</td><td><strong>${esc(m.letterGrade)}</strong></td><td>${m.gradePoint}</td><td>${esc(m.resultStatus)}</td></tr>`).join('')}
      </tbody>
    </table>
    <div style="margin-top:28px;display:flex;justify-content:space-between;font-size:11px;">
      <span>Controller of Examinations</span>
      <span>Verified via UniPulse OS</span>
    </div>
    `
  );
}

function printHallTicket(studentId) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  const uni = s.settings.university;
  if (!st) return;
  const myCourses = s.courses.filter((c) => c.programId === st.programId && Number(c.semester) === Number(st.currentSemester));
  triggerPrint(
    'print-hall-ticket',
    `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0F172A;padding-bottom:10px;margin-bottom:14px;">
      <div>
        <div style="font-size:17px;font-weight:800;">${esc(uni.universityName)}</div>
        <div style="font-size:13px;font-weight:700;color:#312E81;">EXAMINATION HALL TICKET / ADMIT CARD</div>
        <div style="font-size:11px;">Session ${esc(uni.currentSession)} | Verified Fee &amp; Attendance Cleared</div>
      </div>
      ${generateSvgQr(`HALLTICKET:${st.studentId}:${uni.currentSession}`, 84)}
    </div>
    <div style="font-size:12px;margin-bottom:12px;line-height:1.6;">
      <strong>Candidate Name:</strong> ${esc(st.fullName)} &nbsp;|&nbsp; <strong>Enrollment ID:</strong> ${esc(st.studentId)} &nbsp;|&nbsp; <strong>Roll No:</strong> ${esc(st.rollNo)}<br/>
      <strong>Program:</strong> ${esc(st.programCode)} &nbsp;|&nbsp; <strong>Semester:</strong> ${st.currentSemester} &nbsp;|&nbsp; <strong>Attendance:</strong> ${st.overallAttendancePct}%
    </div>
    <table class="print-table">
      <thead><tr><th>Course Code</th><th>Subject Title</th><th>Credits</th><th>Invigilator Signature</th></tr></thead>
      <tbody>
        ${myCourses.map((c) => `<tr><td><strong>${esc(c.code)}</strong></td><td>${esc(c.title)}</td><td>${c.credits}</td><td></td></tr>`).join('')}
      </tbody>
    </table>
    <div style="margin-top:32px;display:flex;justify-content:space-between;font-size:11px;">
      <span>Candidate Signature</span>
      <span>Controller of Examinations</span>
    </div>
    `
  );
}

function printBonafide(studentId) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  const uni = s.settings.university;
  if (!st) return;
  triggerPrint(
    'print-bonafide',
    `
    <div style="text-align:center;border-bottom:2px solid #0F172A;padding-bottom:12px;margin-bottom:20px;">
      <div style="font-size:19px;font-weight:800;">${esc(uni.universityName)}</div>
      <div style="font-size:11.5px;color:#475569;">${esc(uni.address)} | ${esc(uni.phone)}</div>
      <div style="font-size:15px;font-weight:800;margin-top:14px;text-decoration:underline;">BONAFIDE STUDENT CERTIFICATE</div>
    </div>
    <div style="font-size:13px;line-height:1.9;text-align:justify;">
      This is to certify that <strong>${esc(st.fullName)}</strong> (Enrollment No: <strong>${esc(st.studentId)}</strong>, Roll No: <strong>${esc(st.rollNo)}</strong>) is a bonafide full-time student of this University, currently enrolled in <strong>${esc(st.programCode)} ,  Year ${st.currentYear}, Semester ${st.currentSemester}</strong> for the Academic Session <strong>${esc(uni.currentSession)}</strong>.
      <br/><br/>
      To the best of our records, their conduct and academic standing are satisfactory. This certificate is issued on request for official / scholarship / banking purposes.
    </div>
    <div style="margin-top:36px;display:flex;justify-content:space-between;align-items:flex-end;">
      <div>${generateSvgQr(`BONAFIDE:${st.studentId}:${new Date().toISOString().slice(0, 10)}`, 86)}<div style="font-size:10px;margin-top:4px;">Scan to verify authenticity</div></div>
      <div style="text-align:right;font-size:12px;">
        <strong>Office of the Registrar</strong><br/>
        ${esc(uni.universityName)}<br/>
        Date: ${new Date().toISOString().slice(0, 10)}
      </div>
    </div>
    `
  );
}

function printFeeReceipt(feeId) {
  const s = getStore();
  const f = s.fees.find((x) => x.id === feeId);
  const uni = s.settings.university;
  if (!f) return;
  triggerPrint(
    'print-fee-receipt',
    `
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #0F172A;padding-bottom:8px;margin-bottom:10px;">
      <div>
        <div style="font-size:14px;font-weight:800;">${esc(uni.universityName)}</div>
        <div style="font-size:11px;">OFFICIAL FEE RECEIPT | <strong>${esc(f.receiptNo)}</strong></div>
      </div>
      ${generateSvgQr(`RECEIPT:${f.receiptNo}:${f.amountPaid}`, 68)}
    </div>
    <div style="font-size:11.5px;line-height:1.7;">
      <strong>Date:</strong> ${esc(f.dateStr)} &nbsp;|&nbsp; <strong>Status:</strong> ${esc(f.status)}<br/>
      <strong>Student:</strong> ${esc(f.studentName)} (${esc(f.studentId)}) | ${esc(f.programCode)} Sem ${f.semester}<br/>
      <strong>Fee Head:</strong> ${esc(f.feeHead)} &nbsp;|&nbsp; <strong>Mode:</strong> ${esc(f.paymentMode)} (${esc(f.referenceNo)})
    </div>
    <table class="print-table">
      <tr><th>Base Amount</th><td>${fmtINR(f.baseAmount)}</td></tr>
      <tr><th>Concession (${f.concessionPct}%)</th><td>- ${fmtINR(f.concessionAmount)}</td></tr>
      <tr><th>Amount Paid</th><td><strong>${fmtINR(f.amountPaid)}</strong></td></tr>
      <tr><th>Balance Remaining</th><td>${fmtINR(f.balanceAfter)}</td></tr>
    </table>
    `
  );
}

// ============================================================================
// Bootstrap & Event Wiring
// ============================================================================
function wireStaticChromeEvents() {
  // Auth overlay tabs
  const tabIn = document.getElementById('tab-signin');
  const tabReg = document.getElementById('tab-register');
  const formIn = document.getElementById('signin-form');
  const formReg = document.getElementById('register-form');
  const titleEl = document.getElementById('auth-form-title');
  const errEl = document.getElementById('auth-error-msg');

  tabIn?.addEventListener('click', () => {
    tabIn.classList.add('active');
    tabReg.classList.remove('active');
    formIn.classList.remove('hidden');
    formReg.classList.add('hidden');
    titleEl.textContent = 'Sign in to UniPulse';
    errEl.textContent = '';
  });

  tabReg?.addEventListener('click', () => {
    tabReg.classList.add('active');
    tabIn.classList.remove('active');
    formReg.classList.remove('hidden');
    formIn.classList.add('hidden');
    titleEl.textContent = 'Student signup';
    errEl.textContent = '';
  });

  formIn?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    try {
      await signInWithEmail(document.getElementById('signin-email').value, document.getElementById('signin-password').value);
    } catch (err) {
      errEl.textContent = err.message;
    }
  });

  formReg?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    try {
      await registerStudentAccount({
        fullName: document.getElementById('reg-name').value,
        email: document.getElementById('reg-email').value,
        password: document.getElementById('reg-password').value
      });
      showToast('Student account created (PENDING_LINK)! Ask Admin to link your Student ID.', 'success');
    } catch (err) {
      errEl.textContent = err.message;
    }
  });

  document.getElementById('btn-forgot-password')?.addEventListener('click', async () => {
    const email = document.getElementById('signin-email').value;
    if (!email) { errEl.textContent = 'Enter your email first.'; return; }
    try {
      await sendPasswordReset(email);
      showToast(`Password reset link sent to ${email}`, 'success');
    } catch (err) { errEl.textContent = err.message; }
  });

  // 5-Role Demo Mode Toggle (Open Local Demo vs Fill Firebase Login)
  let demoClickMode = 'SANDBOX';
  const btnModeSb = document.getElementById('demo-mode-sandbox');
  const btnModeFb = document.getElementById('demo-mode-firebase');

  btnModeSb?.addEventListener('click', () => {
    demoClickMode = 'SANDBOX';
    btnModeSb.classList.add('active');
    btnModeFb.classList.remove('active');
  });
  btnModeFb?.addEventListener('click', () => {
    demoClickMode = 'FIREBASE';
    btnModeFb.classList.add('active');
    btnModeSb.classList.remove('active');
  });

  // Press '/' anywhere outside inputs to focus global search
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      const searchEl = document.getElementById('global-search');
      if (searchEl && appState.user) {
        e.preventDefault();
        searchEl.focus();
      }
    }
  });

  // Password Show/Hide Toggle
  const passToggle = document.getElementById('btn-toggle-pass');
  const passInput = document.getElementById('signin-password');
  passToggle?.addEventListener('click', () => {
    const isPass = passInput.type === 'password';
    passInput.type = isPass ? 'text' : 'password';
    passToggle.textContent = isPass ? 'Hide' : 'Show';
  });

  // Live Interactive Spatial Pass Preview on Hover
  const spatialMeta = {
    ADMIN: { tag: 'ADMIN CLEARANCE', m1: '9 / 9 Pro', m2: 'All Depts', m3: 'Full Control', hl: 'Promotion engine, Feature Store, and Audit logs' },
    HOD: { tag: 'DEPARTMENT HEAD', m1: '7 Modules', m2: 'CSE Dept', m3: 'Approvals', hl: 'Question bank approvals and promotion eligibility' },
    FACULTY: { tag: 'FACULTY DESK', m1: '6 Modules', m2: 'Assigned', m3: 'Authoring', hl: 'Question studio, A4 papers, quizzes, and QR attendance' },
    ACCOUNTS: { tag: 'FINANCE & EXAMS', m1: '4 Modules', m2: 'Campus', m3: '10% Cap', hl: 'UPI fee ledger, hall tickets, library, and hostel' },
    STUDENT: { tag: 'STUDENT PORTAL', m1: 'Self View', m2: 'Sem 3 CSE', m3: 'Protected', hl: 'Live quizzes, QR check in, grades, and electives' },
    PARENT: { tag: 'GUARDIAN PORTAL', m1: 'Child View', m2: 'Ananya Patra', m3: 'Consent & Fees', hl: 'Attendance, CGPA, UPI fees, gatepass consent, and mentor desk' }
  };

  const updateSpatialPreview = (role) => {
    const prof = DEMO_ROLE_PROFILES[role];
    const meta = spatialMeta[role];
    if (!prof || !meta) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('sp-role-tag', meta.tag);
    set('sp-role-name', prof.fullName);
    set('sp-role-sub', prof.designation);
    set('sp-role-avatar', initials(prof.fullName));
    set('sp-metric-1', meta.m1);
    set('sp-metric-2', meta.m2);
    set('sp-metric-3', meta.m3);
    set('sp-role-highlight', meta.hl);
  };

  document.querySelectorAll('[data-demo-role]').forEach((btn) => {
    btn.addEventListener('mouseenter', () => updateSpatialPreview(btn.dataset.demoRole));
    btn.addEventListener('focus', () => updateSpatialPreview(btn.dataset.demoRole));
    btn.addEventListener('click', () => {
      const role = btn.dataset.demoRole;
      const profile = DEMO_ROLE_PROFILES[role];
      updateSpatialPreview(role);
      if (demoClickMode === 'FIREBASE' && isFirebaseConfigured()) {
        document.getElementById('signin-email').value = profile.email;
        if (document.getElementById('chk-fill-demo-pass')?.checked) {
          document.getElementById('signin-password').value = DEMO_PASSWORD;
        }
        showToast(`Filled ${role} credentials. Click Sign in to continue.`, 'info');
      } else {
        enterSandboxRole(role);
      }
    });
  });

  // Status text on Auth Overlay
  const fbStat = document.getElementById('auth-firebase-status');
  if (fbStat) {
    fbStat.textContent = isFirebaseConfigured() ? 'Online' : 'Demo mode';
  }

  // Sidebar & Topbar controls
  document.getElementById('btn-toggle-rail')?.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-collapsed');
  });
  document.getElementById('btn-mobile-menu')?.addEventListener('click', () => {
    document.body.classList.toggle('mobile-nav-open');
  });
  document.getElementById('mobile-backdrop')?.addEventListener('click', () => {
    document.body.classList.remove('mobile-nav-open');
  });
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);
  document.getElementById('btn-alerts-toggle')?.addEventListener('click', toggleAlertsFromUserClick);
  document.getElementById('btn-header-profile')?.addEventListener('click', () => navigateTo('settings'));

  const handleQuickAction = () => {
    const r = appState.user?.role;
    if (r === 'ADMIN') openNewAdmissionModal();
    else if (r === 'FACULTY' || r === 'HOD') openQuestionEditorModal();
    else if (r === 'ACCOUNTS') openCollectFeeModal();
    else if (r === 'PARENT') navigateTo('fees');
    else navigateTo('attendance');
  };
  document.getElementById('sidebar-quick-cta')?.addEventListener('click', handleQuickAction);
  document.getElementById('btn-topbar-add')?.addEventListener('click', handleQuickAction);

  document.getElementById('global-search')?.addEventListener('input', (e) => {
    appState.searchQuery = e.target.value;
    renderAll();
  });

  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    cleanupQuizRunner();
    unsubscribeAllListeners();
    if (appState.activeQrInterval) clearInterval(appState.activeQrInterval);
    await signOutUser();
  });

  window.addEventListener('hashchange', () => {
    const hashRoute = window.location.hash.replace('#', '') || 'dashboard';
    if (hashRoute !== appState.route && appState.user) {
      appState.route = hashRoute;
      renderAll();
    }
  });
}

// Initialize App
wireStaticChromeEvents();
initPwaAndServiceWorker();
appState.alertsEnabled = Boolean(loadAlertPrefs().enabled);

subscribeStore(() => {
  if (appState.user && !appState.activeQuizRunner) {
    renderAll();
  }
});

function revealAppReady() {
  if (!document.body.classList.contains('pre-ready')) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.body.classList.remove('pre-ready');
    });
  });
}

initAuthListener((userProfile, mode, errorMsg) => {
  const authOverlay = document.getElementById('auth-overlay');
  const appShell = document.getElementById('app-shell');

  if (!userProfile) {
    appState.user = null;
    unsubscribeAllListeners();
    authOverlay?.classList.remove('hidden');
    appShell?.classList.add('hidden');
    if (errorMsg) showToast(errorMsg, 'error');
    revealAppReady();
    return;
  }

  appState.user = userProfile;
  appState.mode = mode;
  authOverlay?.classList.add('hidden');
  appShell?.classList.remove('hidden');

  const initialHash = window.location.hash.replace('#', '');
  appState.route = initialHash || 'dashboard';

  initDataLayer(mode, userProfile);
  renderAll();
  revealAppReady();
});
