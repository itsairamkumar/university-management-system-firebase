# UniPulse ERP

[![License: MIT](https://img.shields.io/badge/License-MIT-1D63ED?style=flat-square)](LICENSE)
[![Tech: Firebase & JavaScript](https://img.shields.io/badge/Built%20With-Firebase%20%7C%20JavaScript%20%7C%20Tailwind-0F172A?style=flat-square)](#what-powers-the-app)
[![PWA Ready](https://img.shields.io/badge/App-Installable%20PWA-7C3AED?style=flat-square)](#key-features-in-plain-language)
[![Live Link](https://img.shields.io/badge/Live%20Link-itsairamkumar.com-1D63ED?style=flat-square)](https://itsairamkumar.com)

UniPulse ERP is a web application built to run day to day college and university work from one clean screen. It handles student admissions, departments, subject rosters, attendance, question papers, online quizzes, fees, hostel requests, placements, and parent updates without needing any complex build setup or paid file storage.

- **Live Link:** [https://itsairamkumar.com](https://itsairamkumar.com)
- **Created By:** A Sairam Kumar Patro
- **License:** [MIT License](LICENSE)

> **Need the Complete Project Source Files?**  
> For the complete project source files, custom college setup, or dedicated institutional support, kindly contact **[itsairamkumar.com](https://itsairamkumar.com)**.

---

## Real College Problems and How UniPulse Solves Them

Most colleges still juggle spreadsheets, printed registers, WhatsApp groups, and disconnected software. Here is what usually goes wrong on campus and how this system fixes it in practice.

| Common Campus Problem | How UniPulse ERP Solves It |
| :--- | :--- |
| Adding 200 new students, teachers, or parents one by one takes days and leads to typing mistakes. | Admins upload a single CSV or Excel sheet. The app checks every row before saving, blocks bad entries, creates login accounts safely, and generates a download report. |
| Colleges keep adding new departments like Mechanical, Civil, or Law, while older tools only support fixed branches. | Admins can add unlimited new departments at any time. Every dropdown, filter, and department card updates automatically without touching database rules. |
| When a Department Head (HOD) changes after a few years, someone forgets to remove old permissions or update records. | One click HOD Handover shifts the outgoing HOD back to Faculty, grants HOD access to the new head, saves past tenure history, and writes a permanent audit record in one step. |
| Assigning core subjects, electives, and backlog papers to hundreds of students causes roster confusion. | Admins and HODs assign an entire Program, Semester, and Section to a subject in one click, or add and remove individual students. Teachers get clean class lists, and students see their exact subjects. |
| Students take photos of a static attendance QR code and share it with absent friends outside the classroom. | Teachers start a live QR code on the projector that expires every 45 seconds and checks the real server clock, stopping late or shared check ins. |
| Question paper answer keys leak or get seen by students in the browser developer console. | Question text and secret answer keys live in two completely separate database collections. Security rules block students and finance staff from ever reading answer keys. |
| Making different question paper sets before mid semester exams wastes hours of teacher time. | Teachers generate Set A, Set B, and Set C shuffled question papers with matching private answer keys from one approved blueprint in a single click. |
| Struggling students are noticed too late, right before final exams. | The Early Warning Radar automatically flags students whose attendance drops below 75% or who carry active backlogs so mentors can step in early. |
| End of year student promotion across batches is messy, and one mistake is hard to undo. | The Promotion Wizard previews every student first (Promote, Promote with Backlog, Detain, or Graduate to Alumni), allows justified overrides, runs in safe batches, and supports one click rollback. |
| Accounts clerks accidentally give unapproved fee discounts or miscalculate late fines. | Accounts staff face a strict 10% maximum discount limit enforced by database rules, along with automatic late fee calculation, installment splits, and dynamic UPI QR receipts. |
| Parents stay in the dark about attendance, exam scores, fees, or hostel leave requests. | Parents get their own dedicated login tied only to their child. They can check grades, pay fees via UPI QR, co sign hostel gatepasses, and view a weekly summary. |
| Small colleges pay too much for features they do not need yet. | The Feature Store lets Admins switch between Starter, Growth, and Pro plans or toggle individual modules off. Turned off modules stop listening to the database immediately to save cloud read costs. |

---

## Every User Role and Their Exact Responsibilities

UniPulse ERP splits the campus into six distinct roles. Every person sees only the pages and actions meant for their job, backed by strict Cloud Firestore Security Rules.

| Role | Who Uses It | Daily Responsibilities Inside UniPulse | Strict Access Limits |
| :--- | :--- | :--- | :--- |
| **Admin** | Vice Chancellor, Registrar, System Owner | Add new departments and rotate HODs with tenure history. Admit students and bulk upload CSV or Excel user lists. Turn modules on or off in Feature Store. Set attendance and promotion rules, run or roll back bulk promotions, condone attendance shortages, approve final papers, manage user accounts, and review permanent audit logs. | Full campus oversight with every sensitive action logged permanently so changes stay traceable. |
| **HOD** | Head of Department | Track department pass rates, faculty workload, and students under 75% attendance. Review, approve, or send back teacher questions and exam blueprints. Assign cohorts to department subjects. Review promotion eligibility dry runs, moderate marks, handle escalated tickets, and assign substitute teachers when someone is on leave. | Scoped strictly to their own department. Cannot edit Feature Store toggles, change system user roles, collect fees, give fee waivers, or wipe demo data. |
| **Faculty** | Professors, Lecturers, Class Mentors | Write and organize subject questions with separate marking schemes. Build A4 exam papers and Set A / B / C shuffled sets. Publish timed online quizzes, run auto grading, and push scores into internal marks. Start 45 second classroom QR attendance, grade link based assignments, enter internal and external marks, run live classroom polls, log mentor counseling notes, and export class rosters. | Can only edit their own questions and assigned classes. Zero access to fee collection, scholarships, bulk promotion controls, other departments' private answer keys, or admin settings. |
| **Accounts** | Finance Officer, Controller of Exams Desk | Manage student fee ledgers, record full or partial payments, generate UPI QR codes, and reprint fee receipts. Track installments and automatic late fines. Verify fee and attendance clearance to issue printable Exam Hall Tickets and Bonafide Certificates. Manage library book issue, returns, overdue fines, and hostel room records. | Concessions are capped at 10% in both the screen and database rules. Zero access to the Question Bank, Answer Keys, Online Quizzes, Marks entry, Promotion controls, or Admin settings. |
| **Student** | Enrolled Students and Graduated Alumni | Check personal attendance, CGPA, assigned subjects, fee balance, and promotion timeline. Mark attendance using the live 45 second classroom QR token. Take published timed online quizzes. Pick open CBCS electives with live seat limits. Submit GitHub or Drive assignment links, request re evaluations, print unlocked Hall Tickets and receipts, apply to eligible placement drives, view their Skill Passport, use study notes, and raise helpdesk or hostel gatepass requests. | Locked strictly to their own student ID. Cannot view any other student's records, cannot read secret answer keys, and cannot change their own role or status. |
| **Parent** | Father, Mother, or Legal Guardian | Monitor their child's live attendance, SGPA/CGPA, backlogs, assigned subjects, and mentor counseling remarks. View the student fee ledger, pay dues with instant UPI QR, and download receipts. Co sign and approve hostel leave gatepasses before warden sign off. Open the weekly Read Only Parent Digest, check campus notices, and contact campus helpdesk on their child's behalf. | Locked strictly to their linked child's record. Cannot take quizzes, mark classroom attendance, view other students, or access staff and admin tools. |

---

## Key Features

- **Works Instantly Without Setup:** Open the app and pick any of the six demo roles (`Admin`, `HOD`, `Faculty`, `Accounts`, `Student`, `Parent`) in Sandbox mode to test every button before connecting Firebase.
- **Zero Paid File Storage Needed:** Assignments accept clean GitHub or Google Drive links, student avatars use clean initials, and all QR codes (Attendance, UPI Fees, ID Cards, Hall Tickets, Bonafides) are drawn directly in the browser as crisp SVGs.
- **Ready for Printing:** Clean A4 print layouts hide menus automatically so Question Papers, Answer Keys, Transcripts, Hall Tickets, Bonafide Certificates, Seating Charts, Student ID Cards, and Fee Receipts print cleanly on paper or PDF.
- **Campus Utilities Built In:** Includes a Live Classroom Doubt Queue and Polls, Smart Classroom and Lab Booking (blocks double booking), Substitute Teacher Finder, Peer Study Notes Vault, Campus Shuttle and Canteen Queue Status, and a step by step Digital Approval Tracker.
- **Installable Like a Native App (PWA):** Works smoothly on desktops, tablets, and phones (`320px` to large screens) with a custom Install App button, iPhone Safari install steps, offline shell caching, and opt in live desktop alerts.

---

## What Powers the App

- **Interface:** Clean HTML5, precompiled Tailwind CSS (`css/tailwind.min.css`), custom responsive styles (`css/styles.css`), and modular Vanilla JavaScript (`js/*.js`) with no bundler required.
- **Cloud Database & Login:** Firebase Authentication (including a secondary Auth instance so Admins can create new accounts without getting logged out) and Cloud Firestore with offline browser caching, atomic transactions, batched writes, and strict role based security rules (`firebase/firestore.rules`).

---

## Complete Source Files & Contact

If you need the **complete project source files**, custom university branding, live Firebase setup, or dedicated institutional support, kindly contact:

- **Website:** [https://itsairamkumar.com](https://itsairamkumar.com)
- **Author:** A Sairam Kumar Patro

---

## License

Copyright (c) 2026 **A Sairam Kumar Patro**.  
Licensed under the **[MIT License](LICENSE)**.
