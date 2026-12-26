# UniPulse ERP

A modular, role based University Management System and Campus ERP built with Vanilla JavaScript ES Modules, Tailwind CSS, Progressive Web App (PWA) capabilities, Firebase Authentication, and Cloud Firestore.

Designed to run with zero build step and zero Firebase Storage dependency, UniPulse ERP supports instant local Sandbox testing alongside full real time Firebase deployment with strict Firestore Security Rules.

**Author:** A Sairam Kumar Patro  
**Website:** [itsairamkumar.com](https://itsairamkumar.com)

---

## Core Architecture Highlights

- **Feature Toggleable Modular Platform (`js/featureFlags.js`):** Switch live between `STARTER`, `GROWTH`, and `PRO` presets or toggle any of the 9 advanced modules individually. Disabled modules automatically detach Firestore `onSnapshot` listeners to keep Spark free tier read usage low.
- **Six Role RBAC Matrix:** Strict client UI gating paired with production Cloud Firestore rules (`firebase/firestore.rules`) across `ADMIN`, `HOD`, `FACULTY`, `ACCOUNTS`, `STUDENT`, and `PARENT` roles.
- **Unlimited Departments and Atomic HOD Handover:** Add unlimited departments dynamically and rotate Department Heads atomically via `writeBatch()`, automatically updating user roles, department records, tenure history, and immutable audit logs.
- **Subject Wise Student Assignment Engine:** Bulk assign full cohorts or individual elective and backlog repeaters to courses via `courseEnrollments`, synced automatically with CBCS elective seat cap transactions.
- **Assessment and Examination Suite:** Faculty Question Bank with separated student unreadable `questionKeys`, HOD approval workflow, Auto Set A / Set B / Set C paper shuffler, printable A4 Question Papers and Answer Keys, Timed Online Quiz Runner with tab focus monitoring, and Exam Seating Plan Generator.
- **Bulk User Import (CSV and Excel) and Promotion Engine:** Dry run validated bulk user import with downloadable templates and CSV error reports, plus Year and Semester Bulk Promotion Wizard with manual overrides and one click rollback.
- **Campus Operations and Guardian Portal:** Rotating 45 second Classroom QR Attendance validated against Firestore `request.time`, `<75%` shortage alerts, Fee Ledger with 10% accounts concession cap and dynamic UPI QR receipts, Early Warning Radar, Parent Gatepass Co-Sign, Library, Hostel, Helpdesk, Placements, and Skill Passport.
- **Installable PWA and Live Browser Alerts:** Custom install prompt (`beforeinstallprompt` + iOS Safari guide), offline app shell caching (`sw.js`), and initial snapshot gated desktop notifications.

---

## Role Based Access Matrix

| Role | Primary Scope | Key Capabilities |
| :--- | :--- | :--- |
| **ADMIN** | University wide | All modules, Feature Store, Bulk User Upload, Dynamic Departments, Atomic HOD Handover, Bulk Promotion and Rollback, Audit Logs |
| **HOD** | Assigned department | Department Dashboard, Question Bank Approval Queue, Subject Cohort Assignment, Promotion Dry Run, Marks Moderation, Substitute Finder |
| **FACULTY** | Assigned courses and mentees | Question Bank Studio, Blueprint Paper and Set Shuffler, Online Quizzes, Rotating QR Attendance, Assignments, Marks Entry, Live Polls |
| **ACCOUNTS** | Finance and Exam Desk | Fee Ledger, UPI QR Receipts, 10% Capped Concessions, Auto Late Fee Scheduler, Hall Ticket Verification, Bonafide, Library and Hostel |
| **STUDENT** | Linked student record | Assigned Subjects, QR Check In, Timed Quizzes, CBCS Electives, Assignments, Grade Card, Fee Receipts, Hall Ticket, Placements, Study Vault |
| **PARENT** | Linked child record | Child Attendance and SGPA Overview, Assigned Subjects, Fee Ledger and UPI Payment, Hostel Gatepass Consent, Weekly Digest, Helpdesk |

---

## Project Structure

```text
unipulse-erp/
├── index.html                  # Semantic HTML5 shell, SEO metadata, modals, print sheets
├── manifest.json               # PWA manifest and standalone launch shortcuts
├── sw.js                       # App shell cache, Firebase network bypass, notification routing
├── css/
│   ├── styles.css              # Design tokens, responsive shell, modal and A4 print styles
│   └── tailwind.min.css        # Precompiled utility stylesheet (zero CDN runtime warning)
├── firebase/
│   ├── firebase-config.js      # Modular Web SDK v11 init, offline cache, Secondary Auth helper
│   └── firestore.rules         # Production 6 role RBAC, separated answer keys, QR time checks
└── js/
    ├── app.js                  # Router, views, print templates, PWA and notification engine
    ├── auth.js                 # Email/Password Auth, Secondary Auth provisioning, Sandbox switcher
    ├── db.js                   # Dual adapter (Firestore live + in memory Sandbox), batches, transactions
    ├── demo-data.js            # Complete seed dataset across all collections and 6 demo roles
    ├── featureFlags.js         # Feature registry, tier presets, route and listener mapping
    └── future-modules.js       # Set shuffler, Early Warning Radar, Polls, Bookings, Seating Plan
```

---

## Quick Start

### 1. Run Locally (Instant Sandbox Mode)
Serve the folder with any static HTTP server (required for ES Modules and Service Worker):

```bash
npx serve .
# or using Python
python -m http.server 8080
```

Open `http://localhost:8080` and click any of the 6 role tiles under **Quick role preview** (`Admin`, `HOD`, `Faculty`, `Accounts`, `Student`, `Parent`) to test every module immediately without configuring Firebase.

### 2. Connect Live Firebase Project
1. Create a project in [Firebase Console](https://console.firebase.google.com).
2. Enable **Authentication** (Email and Password sign in provider) and add your deployment domain under **Authentication > Settings > Authorized domains**.
3. Create a **Cloud Firestore** database in production mode.
4. Copy the rules from `firebase/firestore.rules` into **Firestore Database > Rules** and click **Publish**.
5. Paste your Firebase Web App config into `firebase/firebase-config.js`.
6. Create your initial Admin user in Firebase Authentication and add a matching `users/{uid}` document in Firestore with `role: "ADMIN"` and `status: "ACTIVE"`.
7. Sign in as Admin, open **Administration > Settings**, seed demo data if desired, or upload real users via **Bulk Upload Users**.

### 3. Production Security Checklist
- Restrict your Firebase Web API Key in Google Cloud Console (`APIs and Services > Credentials`) to allowed HTTP referrers (`https://itsairamkumar.com/*`, `https://your-domain/*`).
- Disable or delete any demo user accounts before opening the portal to live students.
- Verify `firebase/firestore.rules` is published without open test mode rules.

---

## License and Copyright

Copyright (c) 2026 **A Sairam Kumar Patro**. All rights reserved.  
Licensed under the MIT License. See [LICENSE](LICENSE) for full terms.

Website: [https://itsairamkumar.com](https://itsairamkumar.com)
