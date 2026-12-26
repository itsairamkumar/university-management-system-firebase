/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Central Feature Toggle Engine (featureFlags.js)
 *
 * Educational Architecture Pattern:
 * Every advanced module in UniPulse OS is registered here with:
 * - Tier availability (`STARTER`, `GROWTH`, `PRO`)
 * - Dependencies (e.g., `onlineQuizzes` requires `questionBank`)
 * - Routes it unlocks in the UI router
 * - Firestore `onSnapshot` listener keys managed by `db.js`
 *
 * When an ADMIN toggles a module OFF in `settings/features`, `db.js` immediately
 * invokes the unsubscribe handles for all `listenerKeys` mapped to that feature, 
 * stopping live reads right away to stay well within Firebase Spark free-tier quotas.
 */

export const FEATURE_MODULES = [
  {
    key: 'questionBank',
    name: 'Question Bank & A4 Paper Generator',
    shortName: 'Question Bank',
    category: 'Assessments & Exams',
    minTier: 'GROWTH',
    dependsOn: [],
    routes: ['question-bank', 'paper-builder'],
    listenerKeys: ['questions', 'questionKeys', 'questionPapers'],
    description:
      'Faculty write tagged questions with private answer keys, send them for HOD review, and print A4 exam papers and marking keys.'
  },
  {
    key: 'onlineQuizzes',
    name: 'Timed Online Quiz & Automatic Grading',
    shortName: 'Online Quizzes',
    category: 'Assessments & Exams',
    minTier: 'PRO',
    dependsOn: ['questionBank'],
    routes: ['quizzes'],
    listenerKeys: ['quizzes', 'quizAttempts'],
    description:
      'Publish timed quizzes for a class, track tab switches, grade submissions in bulk from private answer keys, and copy scores into internal marks.'
  },
  {
    key: 'promotionEngine',
    name: 'Year & Semester Bulk Promotion Engine',
    shortName: 'Promotion Wizard',
    category: 'Academics',
    minTier: 'GROWTH',
    dependsOn: [],
    routes: ['promotion'],
    listenerKeys: ['promotionRules', 'promotionLogs'],
    description:
      'Check promotion eligibility in advance, apply Registrar overrides, promote an entire batch together, and roll back if needed.'
  },
  {
    key: 'rotatingQrAttendance',
    name: 'Rotating Classroom QR & <75% Shortage',
    shortName: 'Rotating QR Attendance',
    category: 'Academics',
    minTier: 'GROWTH',
    dependsOn: [],
    routes: ['attendance'],
    listenerKeys: ['qrSessions'],
    description:
      '45 second rotating classroom QR tokens with strict server expiry checks, plus automatic attendance shortage alerts below the threshold.'
  },
  {
    key: 'electivesPortal',
    name: 'CBCS Elective Course Registration',
    shortName: 'Electives Portal',
    category: 'Academics',
    minTier: 'PRO',
    dependsOn: [],
    routes: ['electives'],
    listenerKeys: [],
    description:
      'Seat limited CBCS elective course registration with live capacity checks to prevent overbooking.'
  },
  {
    key: 'assignmentsHub',
    name: 'Link Based Assignments & Rubric Grading',
    shortName: 'Assignments Hub',
    category: 'Assessments & Exams',
    minTier: 'GROWTH',
    dependsOn: [],
    routes: ['assignments'],
    listenerKeys: ['assignments', 'submissions'],
    description:
      'Students submit GitHub or Google Drive links before the deadline (marked on time or late) and faculty grade with clear rubrics.'
  },
  {
    key: 'hallTicketBonafide',
    name: 'Exam Hall Tickets, Backlogs & Bonafide',
    shortName: 'Hall Tickets & Bonafide',
    category: 'Assessments & Exams',
    minTier: 'GROWTH',
    dependsOn: [],
    routes: ['hall-tickets'],
    listenerKeys: ['reevalRequests'],
    description:
      'Checks fee clearance and attendance rules automatically (with Registrar condonation) to unlock printable A4 Exam Admit Cards, recheck requests, and Bonafide Certificates.'
  },
  {
    key: 'campusOps',
    name: 'Library, Hostel Gatepass & Helpdesk',
    shortName: 'Campus Ops Desk',
    category: 'Campus & Finance',
    minTier: 'PRO',
    dependsOn: [],
    routes: ['campus-ops'],
    listenerKeys: ['libraryBooks', 'bookLoans', 'hostelRooms', 'gatepasses', 'helpdeskTickets'],
    description:
      'Library issue/return with atomic stock & overdue fines, Hostel room allocation & leave gatepasses, and Student Helpdesk ticketing.'
  },
  {
    key: 'placementCell',
    name: 'Placement Drives & Alumni Portal',
    shortName: 'Placement & Alumni',
    category: 'Campus & Finance',
    minTier: 'PRO',
    dependsOn: [],
    routes: ['placements'],
    listenerKeys: ['placementDrives'],
    description:
      'Campus recruitment drives with CGPA/backlog eligibility matching, application pipeline tracking, Skill Passport, and graduated Alumni showcase.'
  },
  {
    key: 'smartCampus',
    name: 'Smart Classroom, Lab Booking & Approval Chain',
    shortName: 'Smart Campus Hub',
    category: 'Campus & Finance',
    minTier: 'PRO',
    dependsOn: [],
    routes: ['smart-classroom', 'smart-campus'],
    listenerKeys: ['classPolls', 'classDoubts', 'roomBookings', 'studyResources', 'substitutions', 'approvalChains', 'campusLive'],
    description:
      'Live classroom polls and doubt queue, lab and hall booking calendar, link based study vault, shuttle and canteen live status, substitute faculty finder, and multi step approval tracking.'
  }
];

export const TIER_PRESETS = {
  STARTER: {
    tierPreset: 'STARTER',
    questionBank: false,
    onlineQuizzes: false,
    promotionEngine: false,
    rotatingQrAttendance: false,
    electivesPortal: false,
    assignmentsHub: false,
    hallTicketBonafide: false,
    campusOps: false,
    placementCell: false,
    smartCampus: false
  },
  GROWTH: {
    tierPreset: 'GROWTH',
    questionBank: true,
    onlineQuizzes: false,
    promotionEngine: true,
    rotatingQrAttendance: true,
    electivesPortal: false,
    assignmentsHub: true,
    hallTicketBonafide: true,
    campusOps: false,
    placementCell: false,
    smartCampus: false
  },
  PRO: {
    tierPreset: 'PRO',
    questionBank: true,
    onlineQuizzes: true,
    promotionEngine: true,
    rotatingQrAttendance: true,
    electivesPortal: true,
    assignmentsHub: true,
    hallTicketBonafide: true,
    campusOps: true,
    placementCell: true,
    smartCampus: true
  }
};

export const DEFAULT_FEATURE_STATE = { ...TIER_PRESETS.PRO };

/**
 * Checks whether a feature flag is enabled AND all its dependencies are enabled.
 */
export function isFeatureEnabled(flagKey, featureState = DEFAULT_FEATURE_STATE) {
  if (!flagKey) return true; // Core ERP module
  const meta = FEATURE_MODULES.find((m) => m.key === flagKey);
  if (!meta) return true;
  if (!featureState || !featureState[flagKey]) return false;
  return meta.dependsOn.every((dep) => Boolean(featureState[dep]));
}

/**
 * Enforces dependency integrity when toggling a flag ON or OFF.
 * - Turning ON `onlineQuizzes` auto-enables `questionBank`.
 * - Turning OFF `questionBank` auto-disables `onlineQuizzes`.
 */
export function applyFeatureToggle(currentState, flagKey, nextValue) {
  const next = { ...currentState, [flagKey]: Boolean(nextValue) };
  if (nextValue) {
    const meta = FEATURE_MODULES.find((m) => m.key === flagKey);
    if (meta) {
      meta.dependsOn.forEach((dep) => {
        next[dep] = true;
      });
    }
  } else {
    FEATURE_MODULES.forEach((m) => {
      if (m.dependsOn.includes(flagKey)) {
        next[m.key] = false;
      }
    });
  }
  next.tierPreset = detectMatchingTier(next);
  return next;
}

/**
 * Detects whether the current flag map matches STARTER, GROWTH, PRO, or CUSTOM.
 */
export function detectMatchingTier(state) {
  for (const tierName of ['STARTER', 'GROWTH', 'PRO']) {
    const preset = TIER_PRESETS[tierName];
    const matches = FEATURE_MODULES.every((m) => Boolean(state[m.key]) === Boolean(preset[m.key]));
    if (matches) return tierName;
  }
  return 'CUSTOM';
}

export function getTierBadgeMeta(tierPreset) {
  switch (tierPreset) {
    case 'PRO':
      return { label: 'PRO TIER', cls: 'badge-indigo' };
    case 'GROWTH':
      return { label: 'GROWTH TIER', cls: 'badge-green' };
    case 'STARTER':
      return { label: 'STARTER TIER', cls: 'badge-slate' };
    default:
      return { label: 'CUSTOM PLAN', cls: 'badge-purple' };
  }
}

export function getFeatureListenerKeys(flagKey) {
  const meta = FEATURE_MODULES.find((m) => m.key === flagKey);
  return meta ? meta.listenerKeys : [];
}

export function getFeatureForRoute(route) {
  const meta = FEATURE_MODULES.find((m) => m.routes.includes(route));
  return meta ? meta.key : null;
}
