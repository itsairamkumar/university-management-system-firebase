/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS ,  Realistic Indian University Demo Dataset (demo-data.js)
 *
 * Reused cleanly by BOTH:
 * 1. Local Sandbox Demo Mode (instant in-memory evaluation before Firebase setup)
 * 2. Live Firestore `writeBatch()` Seeder (Admin -> Settings & Demo Tools)
 *
 * Notice how `questions` NEVER contain `correctAnswer` ,  all solutions and rubrics
 * live strictly inside `questionKeys` so students can never inspect answers in DevTools.
 */

import { TIER_PRESETS } from './featureFlags.js';

export const DEMO_PASSWORD = 'DemoUser@123';

export const DEMO_ROLE_PROFILES = {
  ADMIN: {
    uid: 'demo-admin-uid',
    email: 'admin@demo.unipulse.app',
    fullName: 'Dr. Arvind Deshmukh',
    role: 'ADMIN',
    departmentId: 'ALL',
    linkedStudentId: '',
    designation: 'Vice Chancellor & Registrar',
    maxWeeklyCredits: 0,
    phone: '+91 98201 11001',
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: true },
    status: 'ACTIVE',
    isDemo: true
  },
  HOD: {
    uid: 'demo-hod-uid',
    email: 'hod@demo.unipulse.app',
    fullName: 'Dr. Kavita Mohanty',
    role: 'HOD',
    departmentId: 'DEPT-CSE',
    linkedStudentId: '',
    designation: 'Professor and HOD, Computer Science',
    maxWeeklyCredits: 12,
    phone: '+91 98201 11002',
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: true },
    status: 'ACTIVE',
    isDemo: true
  },
  FACULTY: {
    uid: 'demo-faculty-uid',
    email: 'faculty@demo.unipulse.app',
    fullName: 'Prof. Siddharth Sen',
    role: 'FACULTY',
    departmentId: 'DEPT-CSE',
    linkedStudentId: '',
    designation: 'Associate Professor (DS & DBMS)',
    maxWeeklyCredits: 16,
    phone: '+91 98201 11003',
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: true },
    status: 'ACTIVE',
    isDemo: true
  },
  ACCOUNTS: {
    uid: 'demo-accounts-uid',
    email: 'accounts@demo.unipulse.app',
    fullName: 'Suresh Nair',
    role: 'ACCOUNTS',
    departmentId: 'ALL',
    linkedStudentId: '',
    designation: 'Finance & Exam Controller Desk',
    maxWeeklyCredits: 0,
    phone: '+91 98201 11004',
    notificationPrefs: { enabled: true, quizzes: false, notices: true, attendance: false, approvals: true },
    status: 'ACTIVE',
    isDemo: true
  },
  STUDENT: {
    uid: 'demo-student-uid',
    email: 'student@demo.unipulse.app',
    fullName: 'Ananya Patra',
    role: 'STUDENT',
    departmentId: 'DEPT-CSE',
    linkedStudentId: 'UNI-2025-001',
    designation: 'B.Tech CSE, Year 2, Sem 3',
    maxWeeklyCredits: 0,
    phone: '+91 98765 40001',
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: false },
    status: 'ACTIVE',
    isDemo: true
  },
  PARENT: {
    uid: 'demo-parent-uid',
    email: 'parent@demo.unipulse.app',
    fullName: 'Mr. Rajesh Patra',
    role: 'PARENT',
    departmentId: 'DEPT-CSE',
    linkedStudentId: 'UNI-2025-001',
    designation: 'Guardian of Ananya Patra (B.Tech CSE)',
    maxWeeklyCredits: 0,
    phone: '+91 98610 11220',
    notificationPrefs: { enabled: true, quizzes: true, notices: true, attendance: true, approvals: true },
    status: 'ACTIVE',
    isDemo: true
  }
};

export function createDemoDataset() {
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  const settings = {
    university: {
      universityName: 'UniPulse Institute of Technology & Management',
      tagline: 'NAAC A+ Accredited Autonomous University',
      shortCode: 'UNIPULSE',
      currentSession: '2026 to 2027',
      currency: 'INR',
      upiId: 'unipulse.fees@okicici',
      address: 'Knowledge Park IV, Bhubaneswar, Odisha 751024',
      phone: '+91 674 272 8800',
      email: 'registrar@unipulse.edu.in',
      minAttendancePct: 75,
      minPromotionCGPA: 4.5,
      maxActiveBacklogs: 2,
      requireFeeClearanceForPromotion: false,
      libraryFinePerDay: 5,
      updatedAt: nowIso
    },
    features: {
      ...TIER_PRESETS.PRO,
      updatedAt: nowIso,
      updatedByUid: 'demo-admin-uid'
    }
  };

  const users = Object.values(DEMO_ROLE_PROFILES).map((u) => ({
    ...u,
    createdAt: nowIso,
    lastLoginAt: nowIso
  }));

  const departments = [
    { deptId: 'DEPT-CSE', code: 'CSE', name: 'Computer Science & Engineering', hodUid: 'demo-hod-uid', hodName: 'Dr. Kavita Mohanty', building: 'Turing Academic Block', status: 'ACTIVE', hodHistory: [{ hodUid: 'prev-cse-01', hodName: 'Dr. Subhashis Panda', fromDate: '2022-07-01', toDate: '2025-06-30', note: 'Completed 3 year HOD term' }] },
    { deptId: 'DEPT-ECE', code: 'ECE', name: 'Electronics & Communication', hodUid: '', hodName: 'Dr. Ramesh Kulkarni', building: 'Tesla Innovation Wing', status: 'ACTIVE', hodHistory: [] },
    { deptId: 'DEPT-MBA', code: 'MBA', name: 'School of Management Studies', hodUid: '', hodName: 'Dr. Meera Iyer', building: 'Chanakya Management Tower', status: 'ACTIVE', hodHistory: [] }
  ];

  const programs = [
    { programId: 'PROG-BTECH-CSE', code: 'BTECH-CSE', name: 'B.Tech in Computer Science & Engg.', deptId: 'DEPT-CSE', totalYears: 4, totalSemesters: 8, annualTuitionFee: 115000, examFeePerSem: 3500, status: 'ACTIVE' },
    { programId: 'PROG-BCA', code: 'BCA', name: 'Bachelor of Computer Applications', deptId: 'DEPT-CSE', totalYears: 3, totalSemesters: 6, annualTuitionFee: 68000, examFeePerSem: 2500, status: 'ACTIVE' },
    { programId: 'PROG-MBA', code: 'MBA', name: 'Master of Business Administration', deptId: 'DEPT-MBA', totalYears: 2, totalSemesters: 4, annualTuitionFee: 145000, examFeePerSem: 4000, status: 'ACTIVE' }
  ];

  const courses = [
    { courseId: 'CS301', code: 'CS301', title: 'Data Structures & Algorithms', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 4, type: 'CORE', maxSeats: 60, enrolledCount: 48, facultyUid: 'demo-faculty-uid', facultyName: 'Prof. Siddharth Sen', syllabusUnits: ['Unit 1: Asymptotic Analysis & Arrays', 'Unit 2: Linked Lists, Stacks & Queues', 'Unit 3: Trees, BST & AVL', 'Unit 4: Graphs & Shortest Paths'], status: 'ACTIVE' },
    { courseId: 'CS302', code: 'CS302', title: 'Database Management Systems', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 4, type: 'CORE', maxSeats: 60, enrolledCount: 48, facultyUid: 'demo-faculty-uid', facultyName: 'Prof. Siddharth Sen', syllabusUnits: ['Unit 1: ER Model & Relational Algebra', 'Unit 2: SQL & Normalization', 'Unit 3: Transactions & ACID', 'Unit 4: Indexing & B+ Trees'], status: 'ACTIVE' },
    { courseId: 'CS303', code: 'CS303', title: 'Operating Systems', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 3, type: 'CORE', maxSeats: 60, enrolledCount: 46, facultyUid: 'demo-hod-uid', facultyName: 'Dr. Kavita Mohanty', syllabusUnits: ['Unit 1: Processes & Threads', 'Unit 2: CPU Scheduling & Deadlocks', 'Unit 3: Memory & Virtual Paging', 'Unit 4: File Systems'], status: 'ACTIVE' },
    { courseId: 'CS305E', code: 'CS305E', title: 'Cloud Native & Firebase Architecture', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 3, type: 'ELECTIVE', maxSeats: 30, enrolledCount: 27, facultyUid: 'demo-faculty-uid', facultyName: 'Prof. Siddharth Sen', syllabusUnits: ['Unit 1: NoSQL Data Modeling', 'Unit 2: Security Rules & RBAC', 'Unit 3: Offline-First PWAs'], status: 'ACTIVE' },
    { courseId: 'CS306E', code: 'CS306E', title: 'Applied Generative AI & LLMs', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 3, type: 'ELECTIVE', maxSeats: 25, enrolledCount: 24, facultyUid: 'demo-hod-uid', facultyName: 'Dr. Kavita Mohanty', syllabusUnits: ['Unit 1: Transformers & Embeddings', 'Unit 2: RAG Pipelines', 'Unit 3: AI Safety & Evaluation'], status: 'ACTIVE' },
    { courseId: 'CS307E', code: 'CS307E', title: 'Cybersecurity & Ethical Hacking', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 2, semester: 3, credits: 3, type: 'ELECTIVE', maxSeats: 20, enrolledCount: 20, facultyUid: 'demo-faculty-uid', facultyName: 'Prof. Siddharth Sen', syllabusUnits: ['Unit 1: OWASP Top 10', 'Unit 2: Cryptography', 'Unit 3: Network Defense'], status: 'ACTIVE' },
    { courseId: 'CS701', code: 'CS701', title: 'Distributed Systems & Microservices', deptId: 'DEPT-CSE', programId: 'PROG-BTECH-CSE', year: 4, semester: 8, credits: 4, type: 'CORE', maxSeats: 60, enrolledCount: 38, facultyUid: 'demo-hod-uid', facultyName: 'Dr. Kavita Mohanty', syllabusUnits: ['Unit 1: Consensus & Raft', 'Unit 2: Event-Driven Design'], status: 'ACTIVE' },
    { courseId: 'BCA101', code: 'BCA101', title: 'Web Foundations & JavaScript ES6+', deptId: 'DEPT-CSE', programId: 'PROG-BCA', year: 1, semester: 1, credits: 4, type: 'CORE', maxSeats: 60, enrolledCount: 40, facultyUid: 'demo-faculty-uid', facultyName: 'Prof. Siddharth Sen', syllabusUnits: ['Unit 1: Semantic HTML5 & CSS', 'Unit 2: Modern JS & DOM'], status: 'ACTIVE' },
    { courseId: 'MBA201', code: 'MBA201', title: 'Corporate Finance & Analytics', deptId: 'DEPT-MBA', programId: 'PROG-MBA', year: 2, semester: 4, credits: 4, type: 'CORE', maxSeats: 45, enrolledCount: 32, facultyUid: 'demo-admin-uid', facultyName: 'Dr. Meera Iyer', syllabusUnits: ['Unit 1: Valuation', 'Unit 2: Capital Budgeting'], status: 'ACTIVE' }
  ];

  // 20 Realistic Indian University Students across Year 1 to 4, backlogs, shortages & graduating cohorts
  const studentSeeds = [
    ['UNI-2025-001', '23CSE001', 'Ananya Patra', 'student@demo.unipulse.app', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'A', 'ACTIVE', 8.42, 1, 86, false, 10, 118500, 95000, 'H-A204', 'demo-student-uid'],
    ['UNI-2025-002', '23CSE002', 'Rohan Deshpande', 'rohan.d@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'A', 'ACTIVE', 9.15, 0, 92, false, 20, 118500, 118500, 'H-B112', ''],
    ['UNI-2025-003', '23CSE003', 'Sneha Kulkarni', 'sneha.k@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'A', 'ACTIVE', 7.85, 0, 68, false, 0, 118500, 80000, 'H-A208', ''],
    ['UNI-2025-004', '23CSE004', 'Vikramaditya Rao', 'vikram.r@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'A', 'ACTIVE', 4.10, 3, 62, false, 0, 118500, 60000, 'Day Scholar', ''],
    ['UNI-2025-005', '23CSE005', 'Meenakshi Sundaram', 'meenakshi.s@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'B', 'ACTIVE', 8.76, 0, 89, false, 15, 118500, 118500, 'H-A210', ''],
    ['UNI-2025-006', '23CSE006', 'Kabir Malhotra', 'kabir.m@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'B', 'ACTIVE', 6.55, 2, 77, false, 0, 118500, 100000, 'H-B118', ''],
    ['UNI-2025-007', '23CSE007', 'Ishita Banerjee', 'ishita.b@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2025, 2, 3, 'B', 'ACTIVE', 7.90, 0, 71, true, 0, 118500, 118500, 'Day Scholar', ''],
    ['UNI-2025-008', '24CSE008', 'Aarav Mishra', 'aarav.m@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2026, 1, 1, 'A', 'ACTIVE', 8.10, 0, 91, false, 10, 118500, 118500, 'H-B101', ''],
    ['UNI-2025-009', '24CSE009', 'Diya Chakraborty', 'diya.c@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2026, 1, 1, 'A', 'ACTIVE', 8.65, 0, 94, false, 15, 118500, 95000, 'H-A105', ''],
    ['UNI-2025-010', '22CSE010', 'Pranav Joshi', 'pranav.j@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2024, 3, 5, 'A', 'ACTIVE', 8.30, 0, 84, false, 0, 118500, 118500, 'H-B210', ''],
    ['UNI-2025-011', '22CSE011', 'Ritika Sharma', 'ritika.s@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2024, 3, 5, 'A', 'ACTIVE', 7.40, 1, 79, false, 0, 118500, 90000, 'Day Scholar', ''],
    ['UNI-2025-012', '21CSE012', 'Siddharth Nair', 'sid.nair@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2023, 4, 8, 'A', 'ACTIVE', 9.28, 0, 90, false, 25, 118500, 118500, 'H-B304', ''],
    ['UNI-2025-013', '21CSE013', 'Tanvi Gokhale', 'tanvi.g@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2023, 4, 8, 'A', 'ACTIVE', 8.85, 0, 87, false, 10, 118500, 118500, 'H-A302', ''],
    ['UNI-2025-014', '21CSE014', 'Devansh Verma', 'devansh.v@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2023, 4, 8, 'A', 'ACTIVE', 7.62, 0, 82, false, 0, 118500, 110000, 'Day Scholar', ''],
    ['UNI-2025-015', '21CSE015', 'Niharika Das', 'niharika.d@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BTECH-CSE', 'BTECH-CSE', 2023, 4, 8, 'A', 'ALUMNI', 9.04, 0, 93, false, 20, 118500, 118500, 'Graduated', ''],
    ['UNI-2025-016', '25BCA016', 'Harshvardhan Patel', 'harsh.p@unipulse.edu', 'M', 'DEPT-CSE', 'PROG-BCA', 'BCA', 2025, 1, 1, 'A', 'ACTIVE', 7.50, 0, 80, false, 0, 70500, 70500, 'Day Scholar', ''],
    ['UNI-2025-017', '25BCA017', 'Pooja Menon', 'pooja.m@unipulse.edu', 'F', 'DEPT-CSE', 'PROG-BCA', 'BCA', 2025, 2, 3, 'A', 'ACTIVE', 8.20, 0, 88, false, 10, 70500, 50000, 'H-A115', ''],
    ['UNI-2025-018', '24MBA018', 'Arjun Singhania', 'arjun.s@unipulse.edu', 'M', 'DEPT-MBA', 'PROG-MBA', 'MBA', 2025, 2, 4, 'A', 'ACTIVE', 8.92, 0, 91, false, 15, 149000, 149000, 'H-B401', ''],
    ['UNI-2025-019', '24MBA019', 'Shreya Kapoor', 'shreya.k@unipulse.edu', 'F', 'DEPT-MBA', 'PROG-MBA', 'MBA', 2025, 2, 4, 'A', 'ACTIVE', 8.45, 0, 85, false, 0, 149000, 120000, 'H-A402', ''],
    ['UNI-2025-020', '24MBA020', 'Nikhil Subramanian', 'nikhil.s@unipulse.edu', 'M', 'DEPT-MBA', 'PROG-MBA', 'MBA', 2025, 2, 4, 'A', 'ACTIVE', 6.12, 1, 69, false, 0, 149000, 100000, 'Day Scholar', '']
  ];

  const students = studentSeeds.map((s, idx) => {
    const [
      studentId, rollNo, fullName, email, gender, deptId, programId, programCode,
      admissionYear, currentYear, currentSemester, section, enrollmentStatus,
      cgpa, activeBacklogs, overallAttendancePct, attendanceCondoned,
      scholarshipPct, totalFeeDue, paidFee, hostelRoom, userUid
    ] = s;
    return {
      studentId,
      rollNo,
      fullName,
      email,
      phone: `+91 98765 ${String(40001 + idx)}`,
      gender,
      dob: `200${4 + (idx % 3)}-0${(idx % 9) + 1}-1${idx % 9}`,
      bloodGroup: ['O+', 'A+', 'B+', 'AB+'][idx % 4],
      guardianName: `Mr. ${fullName.split(' ')[1] || 'Kumar'} (Parent)`,
      guardianPhone: `+91 94370 ${String(21001 + idx)}`,
      deptId,
      programId,
      programCode,
      admissionYear,
      currentYear,
      currentSemester,
      section,
      academicSession: '2026 to 2027',
      enrollmentStatus,
      cgpa,
      activeBacklogs,
      overallAttendancePct,
      attendanceCondoned,
      scholarshipPct,
      totalFeeDue,
      paidFee,
      balanceDue: Math.max(0, totalFeeDue - paidFee),
      mentorUid: deptId === 'DEPT-CSE' ? 'demo-faculty-uid' : 'demo-admin-uid',
      mentorName: deptId === 'DEPT-CSE' ? 'Prof. Siddharth Sen' : 'Dr. Meera Iyer',
      hostelRoom,
      userUid,
      enrolledElectives: studentId === 'UNI-2025-001' ? ['CS305E'] : [],
      promotionHistory: currentYear > 1
        ? [
            {
              fromYear: currentYear - 1,
              fromSem: Math.max(1, currentSemester - 2),
              toYear: currentYear,
              toSem: currentSemester,
              outcome: activeBacklogs > 0 ? 'PROMOTE_WITH_BACKLOG' : 'PROMOTE',
              batchId: 'PROMO-2025-SEED',
              dateStr: '2026-06-15'
            }
          ]
        : [],
      createdAt: nowIso,
      updatedAt: nowIso
    };
  });

  // 26 Tagged Question Bank Items (NO correctAnswer inside `questions`!)
  // Matching secret solutions live strictly in `questionKeys` below.
  const qBankRaw = [
    // CS301 Data Structures (12 questions)
    ['Q-CS301-01', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 1', 'MCQ', 'EASY', 'REMEMBER', 2, 0.5, 'What is the worst-case time complexity of binary search on a sorted array of n elements?', ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'], 'APPROVED', 'O(log n)', 'Each comparison halves the search space.'],
    ['Q-CS301-02', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 2', 'MCQ', 'EASY', 'UNDERSTAND', 2, 0.5, 'Which data structure follows the Last-In-First-Out (LIFO) principle?', ['Queue', 'Stack', 'Min-Heap', 'Hash Table'], 'APPROVED', 'Stack', 'Push and pop occur at the top of the stack.'],
    ['Q-CS301-03', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 3', 'MCQ', 'MEDIUM', 'APPLY', 2, 0.5, 'In an AVL tree, the balance factor of every node must belong to which set?', ['{-2, -1, 0}', '{-1, 0, 1}', '{0, 1, 2}', '{-1, 1}'], 'APPROVED', '{-1, 0, 1}', 'Height difference between left and right subtrees is at most 1.'],
    ['Q-CS301-04', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 4', 'MCQ', 'MEDIUM', 'ANALYZE', 2, 0.5, 'Which algorithm finds shortest paths from a single source in a graph with non-negative edge weights?', ['Kruskal', 'Prim', 'Dijkstra', 'Floyd-Warshall'], 'APPROVED', 'Dijkstra', 'Dijkstra greedily expands the minimum-distance unvisited vertex.'],
    ['Q-CS301-05', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 3', 'TRUE_FALSE', 'EASY', 'UNDERSTAND', 2, 0, 'In-order traversal of a Binary Search Tree always visits nodes in non-decreasing sorted order.', ['True', 'False'], 'APPROVED', 'True', 'Left subtree <= Root <= Right subtree guarantees sorted in-order output.'],
    ['Q-CS301-06', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 3', 'NUMERICAL', 'MEDIUM', 'APPLY', 2, 0, 'What is the maximum number of nodes in a binary tree of height 3 (root at height 0)? Enter an integer.', [], 'APPROVED', '15', '2^(h+1) - 1 = 2^4 - 1 = 15 nodes.'],
    ['Q-CS301-07', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 2', 'SHORT', 'MEDIUM', 'APPLY', 5, 0, 'Convert the infix expression A + B * (C - D) / E to postfix notation showing stack states.', [], 'APPROVED', 'ABCD-*E/+', 'Award 2M for operator precedence rules, 3M for step-by-step stack trace.'],
    ['Q-CS301-08', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 3', 'SHORT', 'MEDIUM', 'ANALYZE', 5, 0, 'Explain LL and LR rotations in AVL trees with a neat diagram.', [], 'APPROVED', 'LL uses single right rotation; LR uses left rotation on left child then right rotation on root.', 'Award 2.5M per rotation with valid balance factors.'],
    ['Q-CS301-09', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 4', 'SHORT', 'HARD', 'EVALUATE', 5, 0, 'Compare BFS and DFS traversal in terms of data structure used, space complexity, and applications.', [], 'APPROVED', 'BFS uses Queue O(V) for shortest unweighted path; DFS uses Stack/Recursion O(h) for cycle/topological sort.', 'Structured comparison table earns full 5 marks.'],
    ['Q-CS301-10', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 4', 'LONG', 'HARD', 'CREATE', 10, 0, 'Trace Dijkstra’s shortest path algorithm on a 6-vertex weighted directed graph and prove why it fails with negative edge weights.', [], 'APPROVED', 'Include priority queue relaxation steps (6M) + counterexample with negative edge (4M).', 'Full derivation + complexity O((V+E) log V).'],
    ['Q-CS301-11', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 1', 'LONG', 'MEDIUM', 'ANALYZE', 10, 0, 'Derive the recurrence relation and solve using Master Theorem for Merge Sort and Quick Sort (best & worst cases).', [], 'SUBMITTED', 'Merge Sort T(n)=2T(n/2)+O(n) -> O(n log n); Quick Sort worst O(n^2).', 'Pending HOD verification.'],
    ['Q-CS301-12', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS301', 'CS301', 3, 'Unit 2', 'MCQ', 'EASY', 'REMEMBER', 2, 0.5, 'Deleting the head node of a singly linked list takes what time complexity?', ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'], 'SUBMITTED', 'O(1)', 'Simply advance head = head.next.'],

    // CS302 DBMS (10 questions)
    ['Q-CS302-01', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 2', 'MCQ', 'EASY', 'REMEMBER', 2, 0.5, 'Which normal form eliminates transitive functional dependencies on non-prime attributes?', ['1NF', '2NF', '3NF', '4NF'], 'APPROVED', '3NF', 'Third Normal Form removes transitive dependencies.'],
    ['Q-CS302-02', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 3', 'MCQ', 'MEDIUM', 'UNDERSTAND', 2, 0.5, 'In ACID properties, which property ensures that a committed transaction survives a system crash?', ['Atomicity', 'Consistency', 'Isolation', 'Durability'], 'APPROVED', 'Durability', 'Write-ahead logging guarantees durability.'],
    ['Q-CS302-03', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 4', 'TRUE_FALSE', 'EASY', 'UNDERSTAND', 2, 0, 'In a B+ Tree, all actual data pointers are stored only at the leaf nodes, linked sequentially.', ['True', 'False'], 'APPROVED', 'True', 'Leaf-level linked list accelerates range queries.'],
    ['Q-CS302-04', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 2', 'NUMERICAL', 'MEDIUM', 'APPLY', 2, 0, 'If relation R has 4 rows and relation S has 5 rows, how many rows are in R CROSS JOIN S?', [], 'APPROVED', '20', 'Cartesian product yields 4 * 5 = 20 tuples.'],
    ['Q-CS302-05', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 3', 'MCQ', 'HARD', 'ANALYZE', 2, 0.5, 'Which concurrency protocol guarantees conflict serializability using growing and shrinking lock phases?', ['Two-Phase Locking (2PL)', 'Read Uncommitted', 'Snapshot Only', 'Round Robin'], 'APPROVED', 'Two-Phase Locking (2PL)', '2PL ensures serializable schedules.'],
    ['Q-CS302-06', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 1', 'SHORT', 'EASY', 'UNDERSTAND', 5, 0, 'Differentiate between Primary Key, Candidate Key, and Super Key with an example.', [], 'APPROVED', 'Super key uniquely identifies tuples; Candidate is minimal super key; Primary is chosen candidate.', 'Award 2M definitions + 3M example.'],
    ['Q-CS302-07', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 2', 'SHORT', 'MEDIUM', 'APPLY', 5, 0, 'Normalize an unnormalized Student-Course enrollment table up to BCNF.', [], 'APPROVED', 'Split into Student(sid, name), Course(cid, title), Enrollment(sid, cid, grade).', 'Check lossless join & dependency preservation.'],
    ['Q-CS302-08', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 3', 'LONG', 'HARD', 'EVALUATE', 10, 0, 'Explain Conflict Serializability and View Serializability with precedence graph construction.', [], 'APPROVED', 'Draw precedence graph; acyclic graph => conflict serializable.', '6M theory + 4M worked schedule.'],
    ['Q-CS302-09', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 4', 'LONG', 'MEDIUM', 'CREATE', 10, 0, 'Construct a B+ Tree of order 4 by inserting keys 10, 20, 5, 6, 12, 30, 7, 17 step-by-step.', [], 'SUBMITTED', 'Show splits at keys 6, 12, and 17 with leaf pointers.', 'Pending HOD approval.'],
    ['Q-CS302-10', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS302', 'CS302', 3, 'Unit 2', 'MCQ', 'MEDIUM', 'APPLY', 2, 0.5, 'Which SQL clause filters grouped aggregate rows after GROUP BY?', ['WHERE', 'HAVING', 'ORDER BY', 'DISTINCT'], 'APPROVED', 'HAVING', 'WHERE filters before grouping; HAVING filters groups.'],

    // CS303 Operating Systems (4 questions)
    ['Q-CS303-01', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS303', 'CS303', 3, 'Unit 2', 'MCQ', 'EASY', 'REMEMBER', 2, 0.5, 'Which of the following is NOT a necessary Coffman condition for deadlock?', ['Mutual Exclusion', 'Hold and Wait', 'Preemption', 'Circular Wait'], 'APPROVED', 'Preemption', 'No Preemption is required for deadlock.'],
    ['Q-CS303-02', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS303', 'CS303', 3, 'Unit 3', 'SHORT', 'MEDIUM', 'APPLY', 5, 0, 'Explain Belady’s Anomaly with a FIFO page replacement reference string.', [], 'APPROVED', '1,2,3,4,1,2,5,1,2,3,4,5 causes 9 faults with 3 frames and 10 faults with 4 frames.', 'Classic OS example.'],
    ['Q-CS303-03', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS303', 'CS303', 3, 'Unit 2', 'LONG', 'HARD', 'ANALYZE', 10, 0, 'Illustrate Banker’s Safety Algorithm for deadlock avoidance with Need, Allocation, and Available matrices.', [], 'APPROVED', 'Compute Need = Max - Allocation; find safe sequence.', '4M concept + 6M matrix trace.'],
    ['Q-CS303-04', 'DEPT-CSE', 'PROG-BTECH-CSE', 'CS303', 'CS303', 3, 'Unit 1', 'MCQ', 'EASY', 'UNDERSTAND', 2, 0.5, 'Which scheduling algorithm gives minimum average waiting time for a given set of processes?', ['FCFS', 'SJF (Non-preemptive)', 'Round Robin', 'Priority'], 'DRAFT', 'SJF (Non-preemptive)', 'Shortest Job First is provably optimal for average wait time.']
  ];

  const questions = qBankRaw.map((q) => ({
    id: q[0],
    deptId: q[1],
    programId: q[2],
    courseId: q[3],
    courseCode: q[4],
    semester: q[5],
    unit: q[6],
    type: q[7],
    difficulty: q[8],
    bloomLevel: q[9],
    marks: q[10],
    negativeMarks: q[11],
    questionText: q[12],
    options: q[13],
    authorUid: q[3] === 'CS303' ? 'demo-hod-uid' : 'demo-faculty-uid',
    authorName: q[3] === 'CS303' ? 'Dr. Kavita Mohanty' : 'Prof. Siddharth Sen',
    reviewStatus: q[14],
    reviewComment: q[14] === 'APPROVED' ? 'Verified against CBCS syllabus.' : '',
    usageCount: q[14] === 'APPROVED' ? 2 : 0,
    createdAt: nowIso,
    updatedAt: nowIso
  }));

  // Strictly separated Answer Keys collection (students CANNOT read this!)
  const questionKeys = qBankRaw.map((q) => ({
    id: q[0],
    questionId: q[0],
    courseId: q[3],
    authorUid: q[3] === 'CS303' ? 'demo-hod-uid' : 'demo-faculty-uid',
    correctAnswer: q[15],
    rubricNotes: q[16],
    explanation: q[16],
    updatedAt: nowIso
  }));

  // 2 Blueprint Question Papers
  const questionPapers = [
    {
      id: 'PAPER-CS301-MID',
      title: 'CS301 Data Structures Mid Semester Examination',
      examType: 'MID_SEM',
      deptId: 'DEPT-CSE',
      programId: 'PROG-BTECH-CSE',
      courseId: 'CS301',
      courseCode: 'CS301',
      semester: 3,
      durationMins: 90,
      totalMarks: 32,
      instructions: 'Answer all sections. Calculators are not permitted. Show clear algorithmic steps.',
      sections: [
        { label: 'Section A: Objective and Numerical (6 x 2M = 12M)', ruleText: 'Attempt all 6 questions.', questionIds: ['Q-CS301-01', 'Q-CS301-02', 'Q-CS301-03', 'Q-CS301-04', 'Q-CS301-05', 'Q-CS301-06'] },
        { label: 'Section B: Short Analytical (2 x 5M = 10M)', ruleText: 'Attempt any two questions.', questionIds: ['Q-CS301-07', 'Q-CS301-08'] },
        { label: 'Section C: Long Problem Solving (1 x 10M = 10M)', ruleText: 'Mandatory design question.', questionIds: ['Q-CS301-10'] }
      ],
      createdByUid: 'demo-faculty-uid',
      createdByName: 'Prof. Siddharth Sen',
      status: 'APPROVED',
      createdAt: nowIso
    },
    {
      id: 'PAPER-CS302-END',
      title: 'CS302 DBMS End Semester Examination Paper',
      examType: 'END_SEM',
      deptId: 'DEPT-CSE',
      programId: 'PROG-BTECH-CSE',
      courseId: 'CS302',
      courseCode: 'CS302',
      semester: 3,
      durationMins: 180,
      totalMarks: 30,
      instructions: 'Draw neat ER / B+ Tree diagrams wherever required.',
      sections: [
        { label: 'Section A: Concept Check (5 x 2M = 10M)', ruleText: 'All questions compulsory.', questionIds: ['Q-CS302-01', 'Q-CS302-02', 'Q-CS302-03', 'Q-CS302-04', 'Q-CS302-05'] },
        { label: 'Section B: Normalization and Keys (2 x 5M = 10M)', ruleText: 'Answer both.', questionIds: ['Q-CS302-06', 'Q-CS302-07'] },
        { label: 'Section C: Serializability (1 x 10M = 10M)', ruleText: 'Detailed proof.', questionIds: ['Q-CS302-08'] }
      ],
      createdByUid: 'demo-faculty-uid',
      createdByName: 'Prof. Siddharth Sen',
      status: 'APPROVED',
      createdAt: nowIso
    }
  ];

  // Helper to build answer-free snapshots for quizzes
  const snapshotQuestions = (ids) =>
    ids
      .map((id) => questions.find((q) => q.id === id))
      .filter(Boolean)
      .map((q) => ({
        id: q.id,
        type: q.type,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        questionText: q.questionText,
        options: q.options || []
      }));

  // 2 Timed Online Quizzes (NO correct answers embedded!)
  const quizzes = [
    {
      id: 'QUIZ-CS301-LIVE',
      title: 'CS301 Live Quiz: Trees, Graphs and Complexity',
      deptId: 'DEPT-CSE',
      programId: 'PROG-BTECH-CSE',
      courseId: 'CS301',
      courseCode: 'CS301',
      targetYear: 2,
      targetSemester: 3,
      durationMins: 15,
      totalMarks: 12,
      questionIds: ['Q-CS301-01', 'Q-CS301-02', 'Q-CS301-03', 'Q-CS301-04', 'Q-CS301-05', 'Q-CS301-06'],
      questionSnapshots: snapshotQuestions(['Q-CS301-01', 'Q-CS301-02', 'Q-CS301-03', 'Q-CS301-04', 'Q-CS301-05', 'Q-CS301-06']),
      startAt: nowIso,
      endAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      shuffleQuestions: false,
      status: 'PUBLISHED',
      gradedByFaculty: false,
      createdByUid: 'demo-faculty-uid',
      createdByName: 'Prof. Siddharth Sen',
      createdAt: nowIso
    },
    {
      id: 'QUIZ-CS302-ACID',
      title: 'CS302 Internal Assessment: SQL, 3NF and ACID',
      deptId: 'DEPT-CSE',
      programId: 'PROG-BTECH-CSE',
      courseId: 'CS302',
      courseCode: 'CS302',
      targetYear: 2,
      targetSemester: 3,
      durationMins: 12,
      totalMarks: 10,
      questionIds: ['Q-CS302-01', 'Q-CS302-02', 'Q-CS302-03', 'Q-CS302-04', 'Q-CS302-10'],
      questionSnapshots: snapshotQuestions(['Q-CS302-01', 'Q-CS302-02', 'Q-CS302-03', 'Q-CS302-04', 'Q-CS302-10']),
      startAt: nowIso,
      endAt: new Date(Date.now() + 5 * 86400000).toISOString(),
      shuffleQuestions: true,
      status: 'PUBLISHED',
      gradedByFaculty: true,
      createdByUid: 'demo-faculty-uid',
      createdByName: 'Prof. Siddharth Sen',
      createdAt: nowIso
    }
  ];

  // Seed 2 submitted quiz attempts (Ananya hasn't taken QUIZ-CS301-LIVE yet so Student Demo can attempt it!)
  const quizAttempts = [
    {
      id: 'QUIZ-CS301-LIVE_UNI-2025-002',
      quizId: 'QUIZ-CS301-LIVE',
      studentId: 'UNI-2025-002',
      studentName: 'Rohan Deshpande',
      programId: 'PROG-BTECH-CSE',
      currentSemester: 3,
      answers: {
        'Q-CS301-01': 'O(log n)',
        'Q-CS301-02': 'Stack',
        'Q-CS301-03': '{-1, 0, 1}',
        'Q-CS301-04': 'Dijkstra',
        'Q-CS301-05': 'True',
        'Q-CS301-06': '15'
      },
      tabSwitchCount: 0,
      submittedAt: nowIso,
      autoScore: null,
      gradingStatus: 'SUBMITTED',
      gradedByUid: ''
    },
    {
      id: 'QUIZ-CS302-ACID_UNI-2025-001',
      quizId: 'QUIZ-CS302-ACID',
      studentId: 'UNI-2025-001',
      studentName: 'Ananya Patra',
      programId: 'PROG-BTECH-CSE',
      currentSemester: 3,
      answers: {
        'Q-CS302-01': '3NF',
        'Q-CS302-02': 'Durability',
        'Q-CS302-03': 'True',
        'Q-CS302-04': '20',
        'Q-CS302-10': 'HAVING'
      },
      tabSwitchCount: 0,
      submittedAt: nowIso,
      autoScore: 10,
      gradingStatus: 'GRADED',
      gradedByUid: 'demo-faculty-uid'
    }
  ];

  const promotionRules = [
    { id: 'RULE-BTECH-CSE', programId: 'PROG-BTECH-CSE', minAttendancePct: 75, minCGPA: 4.5, maxActiveBacklogs: 2, requireFeeClearance: false, updatedAt: nowIso },
    { id: 'RULE-BCA', programId: 'PROG-BCA', minAttendancePct: 75, minCGPA: 4.5, maxActiveBacklogs: 2, requireFeeClearance: false, updatedAt: nowIso },
    { id: 'RULE-MBA', programId: 'PROG-MBA', minAttendancePct: 75, minCGPA: 5.0, maxActiveBacklogs: 1, requireFeeClearance: true, updatedAt: nowIso }
  ];

  const promotionLogs = [
    {
      id: 'PROMO-2025-SEED',
      batchId: 'PROMO-2025-SEED',
      dateStr: '2026-06-15',
      programId: 'PROG-BTECH-CSE',
      programCode: 'BTECH-CSE',
      fromYear: 1,
      fromSemester: 2,
      toYear: 2,
      toSemester: 3,
      newSession: '2026 to 2027',
      counts: { promoted: 5, promotedWithBacklog: 2, detained: 0, graduated: 0 },
      records: [
        { studentId: 'UNI-2025-001', prevYear: 1, prevSem: 2, prevStatus: 'ACTIVE', newYear: 2, newSem: 3, newStatus: 'ACTIVE', overrideReason: '' }
      ],
      executedByUid: 'demo-admin-uid',
      executedByName: 'Dr. Arvind Deshmukh',
      rolledBack: false,
      rolledBackAt: '',
      createdAt: '2026-06-15T10:00:00.000Z'
    }
  ];

  const qrSessions = [];

  const attendance = [
    { id: 'ATT-001', dateStr: todayStr, courseId: 'CS301', courseCode: 'CS301', programId: 'PROG-BTECH-CSE', semester: 3, studentId: 'UNI-2025-001', studentName: 'Ananya Patra', status: 'PRESENT', verifiedVia: 'ROTATING_QR', markedByUid: 'demo-faculty-uid', createdAt: nowIso },
    { id: 'ATT-002', dateStr: todayStr, courseId: 'CS301', courseCode: 'CS301', programId: 'PROG-BTECH-CSE', semester: 3, studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', status: 'PRESENT', verifiedVia: 'ROTATING_QR', markedByUid: 'demo-faculty-uid', createdAt: nowIso },
    { id: 'ATT-003', dateStr: todayStr, courseId: 'CS301', courseCode: 'CS301', programId: 'PROG-BTECH-CSE', semester: 3, studentId: 'UNI-2025-003', studentName: 'Sneha Kulkarni', status: 'ABSENT', verifiedVia: 'MANUAL', markedByUid: 'demo-faculty-uid', createdAt: nowIso },
    { id: 'ATT-004', dateStr: todayStr, courseId: 'CS301', courseCode: 'CS301', programId: 'PROG-BTECH-CSE', semester: 3, studentId: 'UNI-2025-004', studentName: 'Vikramaditya Rao', status: 'ABSENT', verifiedVia: 'MANUAL', markedByUid: 'demo-faculty-uid', createdAt: nowIso }
  ];

  const marks = [
    { id: 'CS301_UNI-2025-001_3', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', programId: 'PROG-BTECH-CSE', courseId: 'CS301', courseCode: 'CS301', credits: 4, semester: 3, examType: 'REGULAR', internalScore: 26, internalMax: 30, externalScore: 58, externalMax: 70, totalPct: 84, letterGrade: 'A+', gradePoint: 9, resultStatus: 'PASS', isLocked: false, updatedByUid: 'demo-faculty-uid', updatedAt: nowIso },
    { id: 'CS302_UNI-2025-001_3', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', programId: 'PROG-BTECH-CSE', courseId: 'CS302', courseCode: 'CS302', credits: 4, semester: 3, examType: 'REGULAR', internalScore: 28, internalMax: 30, externalScore: 63, externalMax: 70, totalPct: 91, letterGrade: 'O', gradePoint: 10, resultStatus: 'PASS', isLocked: false, updatedByUid: 'demo-faculty-uid', updatedAt: nowIso },
    { id: 'CS303_UNI-2025-001_3', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', programId: 'PROG-BTECH-CSE', courseId: 'CS303', courseCode: 'CS303', credits: 3, semester: 3, examType: 'BACKLOG', internalScore: 14, internalMax: 30, externalScore: 22, externalMax: 70, totalPct: 36, letterGrade: 'F', gradePoint: 0, resultStatus: 'BACKLOG', isLocked: false, updatedByUid: 'demo-hod-uid', updatedAt: nowIso },
    { id: 'CS301_UNI-2025-002_3', studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', programId: 'PROG-BTECH-CSE', courseId: 'CS301', courseCode: 'CS301', credits: 4, semester: 3, examType: 'REGULAR', internalScore: 29, internalMax: 30, externalScore: 64, externalMax: 70, totalPct: 93, letterGrade: 'O', gradePoint: 10, resultStatus: 'PASS', isLocked: false, updatedByUid: 'demo-faculty-uid', updatedAt: nowIso },
    { id: 'CS302_UNI-2025-002_3', studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', programId: 'PROG-BTECH-CSE', courseId: 'CS302', courseCode: 'CS302', credits: 4, semester: 3, examType: 'REGULAR', internalScore: 27, internalMax: 30, externalScore: 60, externalMax: 70, totalPct: 87, letterGrade: 'A+', gradePoint: 9, resultStatus: 'PASS', isLocked: false, updatedByUid: 'demo-faculty-uid', updatedAt: nowIso },
    { id: 'CS301_UNI-2025-004_3', studentId: 'UNI-2025-004', studentName: 'Vikramaditya Rao', programId: 'PROG-BTECH-CSE', courseId: 'CS301', courseCode: 'CS301', credits: 4, semester: 3, examType: 'REGULAR', internalScore: 12, internalMax: 30, externalScore: 21, externalMax: 70, totalPct: 33, letterGrade: 'F', gradePoint: 0, resultStatus: 'BACKLOG', isLocked: false, updatedByUid: 'demo-faculty-uid', updatedAt: nowIso }
  ];

  const reevalRequests = [
    { id: 'REEVAL-001', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', courseId: 'CS303', courseCode: 'CS303', semester: 3, currentScore: 36, reason: 'Requesting totaling check on Section B Q4 (Virtual Memory paging diagram).', status: 'PENDING', reviewerNotes: '', createdAt: nowIso }
  ];

  const assignments = [
    { id: 'ASG-CS301-01', courseId: 'CS301', courseCode: 'CS301', programId: 'PROG-BTECH-CSE', semester: 3, title: 'Implement Self Balancing AVL Tree Visualizer', instructions: 'Submit a public GitHub repository URL with a clear README and complexity benchmarks.', dueDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10), maxMarks: 20, rubric: 'Code Quality (8M), Rotations Accuracy (8M), Docs (4M)', createdByUid: 'demo-faculty-uid', createdAt: nowIso },
    { id: 'ASG-CS302-01', courseId: 'CS302', courseCode: 'CS302', programId: 'PROG-BTECH-CSE', semester: 3, title: 'Design Normalized Hospital ER Schema and SQL Queries', instructions: 'Submit a Google Drive PDF or GitHub Gist link containing 3NF schema and 10 complex joins.', dueDate: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10), maxMarks: 20, rubric: 'Normalization (10M), Query Accuracy (10M)', createdByUid: 'demo-faculty-uid', createdAt: nowIso }
  ];

  const submissions = [
    { id: 'SUB-001', assignmentId: 'ASG-CS302-01', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', submissionUrl: 'https://github.com/ananya-patra/dbms-hospital-3nf', notes: 'Included BCNF proof and indexing benchmarks.', submittedAt: nowIso, isLate: false, marksAwarded: 18, feedback: 'Strong normalization work and clean SQL indexing.', status: 'GRADED' },
    { id: 'SUB-002', assignmentId: 'ASG-CS301-01', studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', submissionUrl: 'https://github.com/rohan-d/avl-visualizer-js', notes: 'Interactive SVG AVL tree rotations.', submittedAt: nowIso, isLate: false, marksAwarded: null, feedback: '', status: 'SUBMITTED' }
  ];

  const fees = [
    { id: 'FEE-2026-001', receiptNo: 'RCPT-2026-001', dateStr: '2026-07-12', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', programCode: 'BTECH-CSE', semester: 3, feeHead: 'TUITION', baseAmount: 100000, concessionPct: 5, concessionAmount: 5000, amountPaid: 95000, paymentMode: 'UPI', referenceNo: 'UPI4192837465', balanceAfter: 23500, collectedByUid: 'demo-accounts-uid', status: 'PAID', createdAt: '2026-07-12T09:30:00.000Z' },
    { id: 'FEE-2026-002', receiptNo: 'RCPT-2026-002', dateStr: '2026-07-15', studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', programCode: 'BTECH-CSE', semester: 3, feeHead: 'TUITION', baseAmount: 118500, concessionPct: 0, concessionAmount: 0, amountPaid: 118500, paymentMode: 'BANK', referenceNo: 'NEFT88271625', balanceAfter: 0, collectedByUid: 'demo-accounts-uid', status: 'PAID', createdAt: '2026-07-15T11:15:00.000Z' },
    { id: 'FEE-2026-003', receiptNo: 'RCPT-2026-003', dateStr: '2026-08-02', studentId: 'UNI-2025-018', studentName: 'Arjun Singhania', programCode: 'MBA', semester: 4, feeHead: 'TUITION', baseAmount: 149000, concessionPct: 0, concessionAmount: 0, amountPaid: 149000, paymentMode: 'UPI', referenceNo: 'UPI9928172635', balanceAfter: 0, collectedByUid: 'demo-accounts-uid', status: 'PAID', createdAt: '2026-08-02T14:20:00.000Z' }
  ];

  const libraryBooks = [
    { id: 'LIB-001', isbn: '978-0262046305', title: 'Introduction to Algorithms (CLRS 4th Ed.)', author: 'Cormen, Leiserson, Rivest, Stein', category: 'Computer Science', totalCopies: 12, availableCopies: 10, shelfCode: 'CS-A1' },
    { id: 'LIB-002', isbn: '978-0078022159', title: 'Database System Concepts', author: 'Silberschatz, Korth, Sudarshan', category: 'Computer Science', totalCopies: 10, availableCopies: 9, shelfCode: 'CS-B2' },
    { id: 'LIB-003', isbn: '978-1119800361', title: 'Operating System Concepts (10th Ed.)', author: 'Silberschatz, Galvin, Gagne', category: 'Systems', totalCopies: 8, availableCopies: 8, shelfCode: 'CS-C1' },
    { id: 'LIB-004', isbn: '978-0134757599', title: 'Corporate Finance (5th Ed.)', author: 'Jonathan Berk, Peter DeMarzo', category: 'Management', totalCopies: 6, availableCopies: 5, shelfCode: 'MB-A4' }
  ];

  const bookLoans = [
    { id: 'LOAN-001', bookId: 'LIB-001', bookTitle: 'Introduction to Algorithms (CLRS 4th Ed.)', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', issuedDate: '2026-12-01', dueDate: '2026-12-15', returnedDate: '', fineAmount: 40, status: 'OVERDUE' },
    { id: 'LOAN-002', bookId: 'LIB-002', bookTitle: 'Database System Concepts', studentId: 'UNI-2025-002', studentName: 'Rohan Deshpande', issuedDate: todayStr, dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), returnedDate: '', fineAmount: 0, status: 'ISSUED' }
  ];

  const hostelRooms = [
    { id: 'ROOM-A204', block: 'Girls Block A', roomNo: 'H-A204', capacity: 2, occupantStudentIds: ['UNI-2025-001', 'UNI-2025-003'], status: 'FULL' },
    { id: 'ROOM-B112', block: 'Boys Block B', roomNo: 'H-B112', capacity: 2, occupantStudentIds: ['UNI-2025-002'], status: 'AVAILABLE' },
    { id: 'ROOM-B304', block: 'Boys Block B', roomNo: 'H-B304', capacity: 2, occupantStudentIds: ['UNI-2025-012'], status: 'AVAILABLE' }
  ];

  const gatepasses = [
    { id: 'GP-001', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', roomNo: 'H-A204', reason: 'Weekend family visit to Cuttack', outDate: todayStr, expectedReturn: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), status: 'PENDING', parentConsent: 'PENDING', parentNote: '', approvedByUid: '', createdAt: nowIso }
  ];

  const placementDrives = [
    { id: 'DRV-001', companyName: 'Razorpay Technologies', roleTitle: 'Software Engineer I (Full Stack & Cloud)', packageLPA: 18.5, driveDate: '2027-01-18', eligibleProgramIds: ['PROG-BTECH-CSE'], minCGPA: 7.5, maxBacklogs: 0, applicantIds: ['UNI-2025-012', 'UNI-2025-013', 'UNI-2025-015'], shortlistedIds: ['UNI-2025-012', 'UNI-2025-015'], offeredIds: ['UNI-2025-015'], status: 'OPEN' },
    { id: 'DRV-002', companyName: 'Deloitte India Consulting', roleTitle: 'Business Technology Analyst', packageLPA: 11.2, driveDate: '2027-01-25', eligibleProgramIds: ['PROG-BTECH-CSE', 'PROG-MBA'], minCGPA: 7.0, maxBacklogs: 0, applicantIds: ['UNI-2025-014', 'UNI-2025-018'], shortlistedIds: ['UNI-2025-018'], offeredIds: [], status: 'OPEN' }
  ];

  const helpdeskTickets = [
    { id: 'TKT-001', studentId: 'UNI-2025-001', studentName: 'Ananya Patra', category: 'BONAFIDE', subject: 'Bonafide Certificate for Education Loan Renewal', description: 'Need official bonafide certificate mentioning current academic session 2026 to 2027.', priority: 'HIGH', status: 'OPEN', resolutionNote: '', assignedToRole: 'ACCOUNTS', createdAt: nowIso, updatedAt: nowIso },
    { id: 'TKT-002', studentId: 'UNI-2025-003', studentName: 'Sneha Kulkarni', category: 'FEE_QUERY', subject: 'Installment Extension Request', description: 'Requesting 10 day extension for balance semester fee.', priority: 'MEDIUM', status: 'IN_PROGRESS', resolutionNote: 'Under review by Finance Desk.', assignedToRole: 'ACCOUNTS', createdAt: nowIso, updatedAt: nowIso }
  ];

  const notices = [
    { id: 'NTC-001', title: 'End Semester Exam Form & Hall Ticket Window Open', body: 'Students with 75% or higher attendance and cleared tuition dues can download Hall Tickets directly from UniPulse.', category: 'EXAM', targetRole: 'ALL', targetDeptId: 'ALL', pinned: true, isEmergency: false, readByUids: ['demo-admin-uid', 'demo-faculty-uid'], postedByName: 'Dr. Arvind Deshmukh', createdAt: nowIso },
    { id: 'NTC-002', title: 'CS301 Live Sprint Quiz Scheduled This Week', body: 'B.Tech CSE Year 2 Sem 3 students must complete the 15 minute timed quiz under Online Quizzes before Friday 6 PM.', category: 'ACADEMIC', targetRole: 'STUDENT', targetDeptId: 'DEPT-CSE', pinned: true, isEmergency: false, readByUids: ['demo-student-uid'], postedByName: 'Prof. Siddharth Sen', createdAt: nowIso },
    { id: 'NTC-003', title: 'Razorpay Campus Placement Drive: Pre Placement Talk', body: 'Eligible Final Year CSE and Alumni candidates (CGPA 7.5 or higher, 0 backlogs) are invited to Auditorium Hall 1.', category: 'PLACEMENT', targetRole: 'ALL', targetDeptId: 'DEPT-CSE', pinned: false, isEmergency: false, readByUids: [], postedByName: 'Placement Cell', createdAt: nowIso },
    { id: 'NTC-004', title: 'Guardian Academic Review & Fee Advisory', body: 'Parents can review semester attendance, CBCS grades, mentor remarks, and authorize hostel gatepasses directly from the Parent Portal.', category: 'ACADEMIC', targetRole: 'PARENT', targetDeptId: 'ALL', pinned: true, isEmergency: false, readByUids: [], postedByName: 'Dr. Arvind Deshmukh', createdAt: nowIso }
  ];

  // Future-Ready Real-Time Collections
  const classPolls = [
    {
      id: 'POLL-CS301-01',
      courseCode: 'CS301',
      question: 'Which rotation fixes a Left-Right (LR) imbalance in an AVL Tree?',
      options: ['Single Right Rotation', 'Left on child then Right on root', 'Single Left Rotation', 'Double Right Rotation'],
      votes: { '0': 4, '1': 19, '2': 2, '3': 1 },
      votedUids: ['demo-faculty-uid'],
      status: 'OPEN',
      createdByName: 'Prof. Siddharth Sen',
      createdAt: nowIso
    }
  ];

  const classDoubts = [
    { id: 'DBT-001', courseCode: 'CS301', text: 'Can we trace one more example of B+ Tree leaf node splitting during deletion?', authorLabel: 'Anonymous Student', anonymous: true, upvotes: 7, upvotedUids: [], status: 'OPEN', answer: '', createdAt: nowIso },
    { id: 'DBT-002', courseCode: 'CS302', text: 'Difference between 3NF and BCNF when candidate keys overlap?', authorLabel: 'Ananya Patra', anonymous: false, upvotes: 4, upvotedUids: [], status: 'RESOLVED', answer: 'BCNF requires every determinant to be a super key, even for prime attributes.', createdAt: nowIso }
  ];

  const roomBookings = [
    { id: 'BK-001', roomName: 'AI & Cloud Lab 1', dateStr: todayStr, slot: '10:00 AM to 12:00 PM', purpose: 'CS301 AVL Tree Practical', bookedByUid: 'demo-faculty-uid', bookedByName: 'Prof. Siddharth Sen', status: 'CONFIRMED', createdAt: nowIso },
    { id: 'BK-002', roomName: 'Turing Seminar Hall', dateStr: todayStr, slot: '02:00 PM to 04:00 PM', purpose: 'Razorpay Pre Placement Talk', bookedByUid: 'demo-hod-uid', bookedByName: 'Dr. Kavita Mohanty', status: 'CONFIRMED', createdAt: nowIso }
  ];

  const studyResources = [
    { id: 'RES-001', courseCode: 'CS301', title: 'CS301 Complete DSA Notes & Complexity Cheat Sheet', type: 'NOTES', url: 'https://github.com/unipulse-notes/cs301-dsa-handbook', contributor: 'Rohan Deshpande (Topper)', verified: true, upvotes: 24, createdAt: nowIso },
    { id: 'RES-002', courseCode: 'CS302', title: 'DBMS Past 5 Years End Semester Question Papers (PYQ)', type: 'PYQ', url: 'https://drive.google.com/drive/folders/unipulse-cs302-pyq', contributor: 'Prof. Siddharth Sen', verified: true, upvotes: 31, createdAt: nowIso },
    { id: 'RES-003', courseCode: 'CS303', title: 'Operating Systems Deadlocks & Paging Roadmap', type: 'ROADMAP', url: 'https://github.com/unipulse-notes/os-exam-roadmap', contributor: 'Meenakshi Sundaram', verified: true, upvotes: 16, createdAt: nowIso }
  ];

  const substitutions = [
    { id: 'SUBF-001', dateStr: todayStr, slot: '11:15 AM to 12:00 PM', courseCode: 'CS303', originalFaculty: 'Dr. Kavita Mohanty', substituteFaculty: 'Prof. Siddharth Sen', room: 'Systems Lab 1', status: 'ASSIGNED', createdAt: nowIso }
  ];

  const approvalChains = [
    {
      id: 'APR-001',
      type: 'MEDICAL_LEAVE',
      studentId: 'UNI-2025-001',
      studentName: 'Ananya Patra',
      subject: 'Three Day Medical Leave with Attendance Condonation',
      currentStage: 'HOD',
      status: 'IN_PROGRESS',
      steps: [
        { stage: 'STUDENT', actor: 'Ananya Patra', status: 'COMPLETED', note: 'Submitted medical certificate link', time: '2026-12-21 09:15' },
        { stage: 'MENTOR', actor: 'Prof. Siddharth Sen', status: 'COMPLETED', note: 'Verified and recommended', time: '2026-12-21 11:40' },
        { stage: 'HOD', actor: 'Dr. Kavita Mohanty', status: 'PENDING', note: 'Awaiting HOD approval', time: '' },
        { stage: 'REGISTRAR', actor: 'Dr. Arvind Deshmukh', status: 'WAITING', note: 'Final approval', time: '' }
      ],
      createdAt: nowIso
    },
    {
      id: 'APR-002',
      type: 'GATEPASS',
      studentId: 'UNI-2025-002',
      studentName: 'Rohan Deshpande',
      subject: 'Hackathon Travel Outstation Pass (IIT Bhubaneswar)',
      currentStage: 'REGISTRAR',
      status: 'IN_PROGRESS',
      steps: [
        { stage: 'STUDENT', actor: 'Rohan Deshpande', status: 'COMPLETED', note: 'Uploaded event invitation', time: '2026-12-22 10:00' },
        { stage: 'MENTOR', actor: 'Prof. Siddharth Sen', status: 'COMPLETED', note: 'Approved academic duty leave', time: '2026-12-22 12:10' },
        { stage: 'HOD', actor: 'Dr. Kavita Mohanty', status: 'COMPLETED', note: 'Cleared by CSE Dept', time: '2026-12-22 15:20' },
        { stage: 'REGISTRAR', actor: 'Dr. Arvind Deshmukh', status: 'PENDING', note: 'Pending final seal', time: '' }
      ],
      createdAt: nowIso
    }
  ];

  const campusLive = [
    { id: 'CANTEEN', kind: 'CANTEEN', nowServing: 42, lastIssued: 47, waitMins: 6, updatedAt: nowIso },
    { id: 'BUS-01', kind: 'SHUTTLE', routeName: 'Campus Gate 1 to Patia Square', nextTime: '05:15 PM', status: 'BOARDING', seatsLeft: 12, updatedAt: nowIso },
    { id: 'BUS-02', kind: 'SHUTTLE', routeName: 'Campus Gate 1 to Railway Station', nextTime: '05:45 PM', status: 'ON_TIME', seatsLeft: 24, updatedAt: nowIso },
    { id: 'BUS-03', kind: 'SHUTTLE', routeName: 'Hostel Block A to City Center', nextTime: '06:10 PM', status: 'ON_TIME', seatsLeft: 30, updatedAt: nowIso }
  ];

  const mentorNotes = [
    { id: 'MN-001', studentId: 'UNI-2025-001', mentorUid: 'demo-faculty-uid', dateStr: todayStr, topic: 'CS303 Backlog Recovery Plan', summary: 'Reviewed Virtual Memory & Deadlocks; scheduled extra tutorial before supplementary exam.', followUpDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), createdAt: nowIso }
  ];

  // Subject-wise Student Course Enrollments (Core cohort + Elective + Backlog mapping)
  const courseEnrollments = [];
  students.forEach((st) => {
    courses
      .filter((c) => c.type !== 'ELECTIVE' && c.programId === st.programId && Number(c.semester) === Number(st.currentSemester))
      .forEach((c) => {
        courseEnrollments.push({
          id: `${c.courseId}_${st.studentId}`,
          courseId: c.courseId,
          courseCode: c.code,
          courseTitle: c.title,
          deptId: c.deptId,
          programId: c.programId,
          semester: c.semester,
          section: st.section || 'A',
          studentId: st.studentId,
          studentName: st.fullName,
          rollNo: st.rollNo,
          facultyUid: c.facultyUid,
          facultyName: c.facultyName,
          enrollmentType: c.type,
          academicSession: st.academicSession,
          assignedByUid: 'demo-admin-uid',
          createdAt: nowIso
        });
      });
    (st.enrolledElectives || []).forEach((elecId) => {
      const c = courses.find((x) => x.courseId === elecId);
      if (!c) return;
      courseEnrollments.push({
        id: `${c.courseId}_${st.studentId}`,
        courseId: c.courseId,
        courseCode: c.code,
        courseTitle: c.title,
        deptId: c.deptId,
        programId: c.programId,
        semester: c.semester,
        section: st.section || 'A',
        studentId: st.studentId,
        studentName: st.fullName,
        rollNo: st.rollNo,
        facultyUid: c.facultyUid,
        facultyName: c.facultyName,
        enrollmentType: 'ELECTIVE',
        academicSession: st.academicSession,
        assignedByUid: 'demo-admin-uid',
        createdAt: nowIso
      });
    });
  });

  const auditLogs = [
    { id: 'AUD-001', action: 'SYSTEM_SEED', actorUid: 'demo-admin-uid', actorName: 'Dr. Arvind Deshmukh', actorRole: 'ADMIN', targetCollection: 'settings', targetId: 'features', details: 'Initialized UniPulse OS PRO feature preset with realistic demo campus dataset.', createdAt: nowIso }
  ];

  return {
    settings,
    users,
    departments,
    programs,
    courses,
    courseEnrollments,
    students,
    questions,
    questionKeys,
    questionPapers,
    quizzes,
    quizAttempts,
    promotionRules,
    promotionLogs,
    qrSessions,
    attendance,
    marks,
    reevalRequests,
    assignments,
    submissions,
    fees,
    libraryBooks,
    bookLoans,
    hostelRooms,
    gatepasses,
    placementDrives,
    helpdeskTickets,
    notices,
    mentorNotes,
    auditLogs,
    classPolls,
    classDoubts,
    roomBookings,
    studyResources,
    substitutions,
    approvalChains,
    campusLive
  };
}
