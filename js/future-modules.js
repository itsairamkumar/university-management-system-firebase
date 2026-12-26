/**
 * Copyright (c) 2026 A Sairam Kumar Patro | https://itsairamkumar.com
 *
 * UniPulse OS | Smart Campus & Future-Ready Modules (js/future-modules.js)
 * Decoupled ES module housing:
 * 1. Auto Set-A / Set-B / Set-C Exam Paper & Answer Key Shuffler
 * 2. Automated Early-Warning Student Risk Radar
 * 3. Live Substitute Faculty Finder (Free-Slot Matcher)
 * 4. Read-Only Parent Verification Pass & Weekly WhatsApp Digest
 * 5. Auto Late-Fee & Installment Scheduler with Per-Installment UPI QR
 * 6. Live Classroom Doubt Queue & Real-Time MCQ Polls
 * 7. Live Lab & Smart Classroom Booking Calendar (Atomic)
 * 8. Link-Based Peer-to-Peer Study Resource Vault
 * 9. Live Campus Shuttle & Canteen Token Status Board
 * 10. Student Skill Passport & Placement Readiness Score
 * 11. Live Exam Invigilation & Zig-Zag Seating Plan Generator
 * 12. Audit-Grade Multi-Step Digital Approval Chain
 */

import {
  getStore,
  upsertDocument,
  bookCampusRoomTransaction,
  votePollTransaction,
  advanceApprovalChainStep
} from './db.js';

let smartCampusTab = 'bookings';
let smartClassTab = 'polls';
let selectedSubSlot = '11:15 AM to 12:00 PM';

// Deterministic seeded shuffle for Set-A / Set-B / Set-C question papers
export function seededShuffle(list, seedStr) {
  const arr = [...list];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function computeEarlyWarningList(students, marks) {
  return students
    .map((st) => {
      const stMarks = marks.filter((m) => m.studentId === st.studentId);
      const avgPct = stMarks.length
        ? Math.round(stMarks.reduce((a, b) => a + Number(b.totalPct || 0), 0) / stMarks.length)
        : Math.round(Number(st.cgpa || 0) * 10);
      let riskPoints = 0;
      const flags = [];
      if (Number(st.overallAttendancePct) < 70) { riskPoints += 45; flags.push(`Critical attendance ${st.overallAttendancePct}%`); }
      else if (Number(st.overallAttendancePct) < 75) { riskPoints += 25; flags.push(`Low attendance ${st.overallAttendancePct}%`); }
      if (Number(st.activeBacklogs) >= 2) { riskPoints += 40; flags.push(`${st.activeBacklogs} active backlogs`); }
      else if (Number(st.activeBacklogs) === 1) { riskPoints += 20; flags.push('1 active backlog'); }
      if (avgPct < 55) { riskPoints += 25; flags.push(`Low score avg ${avgPct}%`); }
      const level = riskPoints >= 50 ? 'HIGH' : riskPoints >= 25 ? 'MEDIUM' : 'LOW';
      return { student: st, riskPoints, level, flags, avgPct };
    })
    .filter((r) => r.riskPoints > 0)
    .sort((a, b) => b.riskPoints - a.riskPoints);
}

export function computePlacementReadiness(student, store) {
  const cgpaScore = Math.min(40, Math.round((Number(student.cgpa || 0) / 10) * 40));
  const attScore = Math.min(20, Math.round((Number(student.overallAttendancePct || 0) / 100) * 20));
  const blPenalty = Number(student.activeBacklogs || 0) * 12;
  const mySubs = store.submissions.filter((x) => x.studentId === student.studentId).length;
  const myQuizzes = store.quizAttempts.filter((x) => x.studentId === student.studentId).length;
  const activityScore = Math.min(40, mySubs * 12 + myQuizzes * 12 + 16);
  const total = Math.max(10, Math.min(100, cgpaScore + attScore + activityScore - blPenalty));
  const badges = [];
  if (student.cgpa >= 8.5) badges.push('Dean Honor Roll');
  if (student.overallAttendancePct >= 85) badges.push('Attendance Leader');
  if (student.activeBacklogs === 0) badges.push('Zero Backlog');
  if (mySubs > 0) badges.push('Verified Project Builder');
  return { total, cgpaScore, attScore, activityScore, badges };
}

// ============================================================================
// 1. Live Classroom (Doubt Queue + Live Polls + Link-Based Study Vault)
// ============================================================================
export function renderSmartClassroomView(root, ctx) {
  const s = getStore();
  const u = ctx.user;
  const { esc, sanitizeUrl, showToast, openModal, closeModal } = ctx;

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold text-slate-900">Smart Classroom & Study Vault</h1>
          <p class="text-xs text-slate-500">Live MCQ classroom polls, anonymous doubt queue, and peer-curated notes and PYQ links</p>
        </div>
        <div class="flex gap-1.5 bg-white p-1 rounded-xl border border-slate-200 text-xs font-semibold">
          <button type="button" data-sc-tab="polls" class="px-3 py-1.5 rounded-lg ${smartClassTab === 'polls' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Live Polls & Doubts</button>
          <button type="button" data-sc-tab="vault" class="px-3 py-1.5 rounded-lg ${smartClassTab === 'vault' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Study Resource Vault</button>
        </div>
      </div>

      ${
        smartClassTab === 'polls'
          ? `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <!-- Live Polls -->
          <div class="card p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">Live Classroom Polls (${s.classPolls.length})</h2>
              ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? '<button type="button" id="btn-new-poll" class="btn-primary text-xs">+ Launch Poll</button>' : ''}
            </div>
            ${s.classPolls
              .map((poll) => {
                const totalVotes = Object.values(poll.votes || {}).reduce((a, b) => a + Number(b || 0), 0);
                const hasVoted = (poll.votedUids || []).includes(u.uid);
                return `
                <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div class="flex items-center justify-between">
                    <span class="badge badge-indigo">${esc(poll.courseCode)}</span>
                    <span class="text-[11px] font-semibold text-slate-500">${totalVotes} votes | ${esc(poll.status)}</span>
                  </div>
                  <div class="text-sm font-semibold text-slate-900">${esc(poll.question)}</div>
                  <div class="space-y-2">
                    ${(poll.options || [])
                      .map((opt, idx) => {
                        const count = Number(poll.votes?.[String(idx)] || 0);
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                        return `
                        <button type="button" data-vote-poll="${poll.id}" data-vote-idx="${idx}" ${hasVoted || poll.status !== 'OPEN' ? 'disabled' : ''} class="w-full text-left p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-300 transition cursor-pointer disabled:cursor-default">
                          <div class="flex justify-between text-xs font-medium text-slate-800 mb-1">
                            <span>${esc(opt)}</span>
                            <span class="font-bold text-[#1D63ED]">${pct}% (${count})</span>
                          </div>
                          <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div class="h-full rounded-full bg-[#1D63ED]" style="width:${pct}%"></div>
                          </div>
                        </button>`;
                      })
                      .join('')}
                  </div>
                </div>`;
              })
              .join('')}
          </div>

          <!-- Live Anonymous Doubt Queue -->
          <div class="card p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">Classroom Doubt Queue (${s.classDoubts.length})</h2>
              <button type="button" id="btn-ask-doubt" class="btn-secondary text-xs">+ Ask Doubt</button>
            </div>
            <div class="space-y-2.5">
              ${s.classDoubts
                .map(
                  (d) => `
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5">
                      <span class="badge badge-indigo">${esc(d.courseCode)}</span>
                      <span class="text-[11px] text-slate-500">${esc(d.authorLabel)}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button type="button" class="btn-pill-sm" data-upvote-doubt="${d.id}">Upvote (${d.upvotes || 0})</button>
                      <span class="badge ${d.status === 'RESOLVED' ? 'badge-green' : 'badge-amber'}">${esc(d.status)}</span>
                    </div>
                  </div>
                  <div class="text-xs font-semibold text-slate-900">${esc(d.text)}</div>
                  ${d.answer ? `<div class="p-2 rounded-lg bg-emerald-50 border border-emerald-100 text-xs text-emerald-900"><strong>Faculty Answer:</strong> ${esc(d.answer)}</div>` : ''}
                  ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) && d.status !== 'RESOLVED' ? `<button type="button" class="btn-secondary text-[11px] py-1" data-answer-doubt="${d.id}">Reply & Resolve</button>` : ''}
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>`
          : `
        <!-- Link-Based Peer-to-Peer Study Resource Vault -->
        <div class="card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-sm font-bold text-slate-900">Curated Study Notes, PYQs & Roadmaps (${s.studyResources.length})</h2>
              <p class="text-xs text-slate-500">Verified GitHub and Drive links shared by faculty and senior toppers</p>
            </div>
            <button type="button" id="btn-add-resource" class="btn-primary text-xs">+ Share Link</button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            ${s.studyResources
              .map(
                (r) => `
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
                <div>
                  <div class="flex items-center justify-between mb-1.5">
                    <span class="badge badge-indigo">${esc(r.courseCode)} | ${esc(r.type)}</span>
                    ${r.verified ? '<span class="badge badge-green">Verified</span>' : ''}
                  </div>
                  <div class="text-sm font-bold text-slate-900">${esc(r.title)}</div>
                  <div class="text-[11px] text-slate-500 mt-1">Shared by ${esc(r.contributor)}</div>
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-slate-200/70">
                  <a href="${esc(sanitizeUrl(r.url))}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold text-[#1D63ED] hover:underline">Open Resource</a>
                  <button type="button" class="btn-pill-sm" data-upvote-res="${r.id}">Helpful (${r.upvotes || 0})</button>
                </div>
              </div>`
              )
              .join('')}
          </div>
        </div>`
      }
    </div>
  `;

  root.querySelectorAll('[data-sc-tab]').forEach((b) =>
    b.addEventListener('click', () => { smartClassTab = b.dataset.scTab; renderSmartClassroomView(root, ctx); })
  );

  root.querySelectorAll('[data-vote-poll]').forEach((b) => {
    b.addEventListener('click', async () => {
      try {
        await votePollTransaction(b.dataset.votePoll, Number(b.dataset.voteIdx), u);
        showToast('Vote recorded live.', 'success');
      } catch (err) { showToast(err.message, 'warning'); }
    });
  });

  root.querySelector('#btn-new-poll')?.addEventListener('click', () => {
    openModal(
      'Launch Live Classroom Poll',
      `
      <form id="form-new-poll" class="space-y-3">
        <div><label class="field-label">Course</label><select name="courseCode" class="field-select">${s.courses.map((c) => `<option value="${c.code}">${esc(c.code)}</option>`).join('')}</select></div>
        <div><label class="field-label">Poll Question</label><input name="question" class="field-input" required placeholder="Enter quick comprehension check question..." /></div>
        <div><label class="field-label">Options (comma separated)</label><input name="options" class="field-input" required value="Option A, Option B, Option C, Option D" /></div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Launch Live Poll</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-new-poll').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const opts = String(fd.get('options')).split(',').map((x) => x.trim()).filter(Boolean);
            await upsertDocument('classPolls', null, {
              courseCode: fd.get('courseCode'), question: fd.get('question'), options: opts,
              votes: {}, votedUids: [], status: 'OPEN', createdByName: u.fullName
            }, u, 'LAUNCH_POLL');
            closeModal();
            showToast('Live classroom poll launched.', 'success');
          });
        }
      }
    );
  });

  root.querySelector('#btn-ask-doubt')?.addEventListener('click', () => {
    openModal(
      'Submit Classroom Doubt',
      `
      <form id="form-ask-doubt" class="space-y-3">
        <div><label class="field-label">Course</label><select name="courseCode" class="field-select">${s.courses.map((c) => `<option value="${c.code}">${esc(c.code)}</option>`).join('')}</select></div>
        <div><label class="field-label">Your Doubt</label><textarea name="text" rows="3" class="field-textarea" required placeholder="Ask your question clearly..."></textarea></div>
        <label class="inline-flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" name="anonymous" checked /> Post anonymously to class board</label>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Post Doubt</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-ask-doubt').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const anon = Boolean(fd.get('anonymous'));
            await upsertDocument('classDoubts', null, {
              courseCode: fd.get('courseCode'), text: fd.get('text'),
              authorLabel: anon ? 'Anonymous Student' : u.fullName, anonymous: anon,
              upvotes: 1, upvotedUids: [u.uid], status: 'OPEN', answer: ''
            }, u, 'POST_DOUBT');
            closeModal();
            showToast('Doubt added to live classroom queue.', 'success');
          });
        }
      }
    );
  });

  root.querySelectorAll('[data-upvote-doubt]').forEach((b) => {
    b.addEventListener('click', async () => {
      const d = s.classDoubts.find((x) => x.id === b.dataset.upvoteDoubt);
      if (!d) return;
      const upvoters = d.upvotedUids || [];
      if (upvoters.includes(u.uid)) {
        showToast('You already upvoted this doubt.', 'info');
        return;
      }
      await upsertDocument('classDoubts', d.id, { upvotes: Number(d.upvotes || 0) + 1, upvotedUids: [...upvoters, u.uid] }, u);
    });
  });

  root.querySelectorAll('[data-answer-doubt]').forEach((b) => {
    b.addEventListener('click', async () => {
      const ans = prompt('Enter faculty explanation to resolve this doubt:');
      if (!ans || !ans.trim()) return;
      await upsertDocument('classDoubts', b.dataset.answerDoubt, { answer: ans.trim(), status: 'RESOLVED' }, u, 'RESOLVE_DOUBT');
      showToast('Doubt resolved live.', 'success');
    });
  });

  root.querySelector('#btn-add-resource')?.addEventListener('click', () => {
    openModal(
      'Share Study Resource Link',
      `
      <form id="form-add-res" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Course</label><select name="courseCode" class="field-select">${s.courses.map((c) => `<option value="${c.code}">${esc(c.code)}</option>`).join('')}</select></div>
          <div><label class="field-label">Type</label><select name="type" class="field-select"><option>NOTES</option><option>PYQ</option><option>ROADMAP</option><option>VIDEO</option></select></div>
        </div>
        <div><label class="field-label">Resource Title</label><input name="title" class="field-input" required /></div>
        <div><label class="field-label">URL (GitHub / Google Drive / Web)</label><input name="url" type="url" class="field-input" required placeholder="https://..." /></div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Add to Vault</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-add-res').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const cleanUrl = sanitizeUrl(fd.get('url'));
            if (cleanUrl === '#') {
              showToast('Please enter a valid http:// or https:// resource URL.', 'error');
              return;
            }
            await upsertDocument('studyResources', null, {
              courseCode: fd.get('courseCode'), type: fd.get('type'), title: fd.get('title'),
              url: cleanUrl, contributor: u.fullName, verified: ['ADMIN', 'HOD', 'FACULTY'].includes(u.role), upvotes: 1
            }, u, 'ADD_STUDY_RESOURCE');
            closeModal();
            showToast('Study resource published to vault.', 'success');
          });
        }
      }
    );
  });

  root.querySelectorAll('[data-upvote-res]').forEach((b) => {
    b.addEventListener('click', async () => {
      const r = s.studyResources.find((x) => x.id === b.dataset.upvoteRes);
      if (!r) return;
      await upsertDocument('studyResources', r.id, { upvotes: Number(r.upvotes || 0) + 1 }, u);
    });
  });
}

// ============================================================================
// 2. Smart Campus Hub (Lab Booking, Substitute Finder, Shuttle/Canteen, Approvals)
// ============================================================================
export function renderSmartCampusHubView(root, ctx) {
  const s = getStore();
  const u = ctx.user;
  const { esc, showToast, openModal, closeModal } = ctx;
  const isParent = u.role === 'PARENT';
  if (isParent && !['live', 'approvals'].includes(smartCampusTab)) {
    smartCampusTab = 'approvals';
  }
  const canteen = s.campusLive.find((x) => x.kind === 'CANTEEN') || { id: 'CANTEEN', nowServing: 42, lastIssued: 47, waitMins: 6 };
  const shuttles = s.campusLive.filter((x) => x.kind === 'SHUTTLE');

  // Faculty free-slot simulation for Substitute Finder
  const facultyList = [
    { name: 'Prof. Siddharth Sen', dept: 'DEPT-CSE', busySlots: ['08:30 AM to 09:15 AM', '09:30 AM to 10:15 AM'] },
    { name: 'Dr. Kavita Mohanty', dept: 'DEPT-CSE', busySlots: ['11:15 AM to 12:00 PM'] },
    { name: 'Dr. Ramesh Kulkarni', dept: 'DEPT-ECE', busySlots: ['09:30 AM to 10:15 AM'] },
    { name: 'Dr. Meera Iyer', dept: 'DEPT-MBA', busySlots: ['02:00 PM to 02:45 PM'] }
  ];

  root.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold text-slate-900">Smart Campus Hub</h1>
          <p class="text-xs text-slate-500">Lab and hall bookings, live faculty substitution, shuttle and canteen status, and digital approval tracking</p>
        </div>
        <div class="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs font-semibold">
          ${!isParent ? `<button type="button" data-hub-tab="bookings" class="px-3 py-1.5 rounded-lg ${smartCampusTab === 'bookings' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Lab & Hall Booking</button>` : ''}
          ${!isParent ? `<button type="button" data-hub-tab="substitutes" class="px-3 py-1.5 rounded-lg ${smartCampusTab === 'substitutes' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Substitute Finder</button>` : ''}
          <button type="button" data-hub-tab="live" class="px-3 py-1.5 rounded-lg ${smartCampusTab === 'live' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">${isParent ? 'Campus Shuttle' : 'Shuttle & Canteen'}</button>
          <button type="button" data-hub-tab="approvals" class="px-3 py-1.5 rounded-lg ${smartCampusTab === 'approvals' ? 'bg-[#1D63ED] text-white' : 'text-slate-600'}">Approval Chain</button>
        </div>
      </div>

      ${
        smartCampusTab === 'bookings'
          ? `
        <div class="card p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-slate-900">Confirmed Lab & Hall Bookings (${s.roomBookings.length})</h2>
            ${['ADMIN', 'HOD', 'FACULTY'].includes(u.role) ? '<button type="button" id="btn-book-room" class="btn-primary text-xs">+ Book Lab / Hall</button>' : ''}
          </div>
          <div class="erp-table-wrap">
            <table class="erp-table">
              <thead><tr><th>Venue</th><th>Date</th><th>Time Slot</th><th>Purpose</th><th>Booked By</th><th>Status</th></tr></thead>
              <tbody>
                ${s.roomBookings
                  .map(
                    (b) => `
                  <tr>
                    <td class="font-bold text-slate-900">${esc(b.roomName)}</td>
                    <td>${esc(b.dateStr)}</td>
                    <td><span class="badge badge-indigo">${esc(b.slot)}</span></td>
                    <td>${esc(b.purpose)}</td>
                    <td>${esc(b.bookedByName)}</td>
                    <td><span class="badge badge-green">${esc(b.status)}</span></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`
          : smartCampusTab === 'substitutes'
            ? `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card p-5 space-y-3">
            <h2 class="text-sm font-bold text-slate-900">Free Faculty Slot Matcher</h2>
            <div class="flex gap-2">
              <select id="sub-slot-select" class="field-select text-xs">
                ${['08:30 AM to 09:15 AM', '09:30 AM to 10:15 AM', '11:15 AM to 12:00 PM', '02:00 PM to 02:45 PM']
                  .map((sl) => `<option ${selectedSubSlot === sl ? 'selected' : ''}>${sl}</option>`)
                  .join('')}
              </select>
            </div>
            <div id="sub-faculty-list" class="space-y-2">
              ${facultyList
                .map((f) => {
                  const busy = f.busySlots.includes(selectedSubSlot);
                  return `
                  <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div><strong>${esc(f.name)}</strong><div class="text-[11px] text-slate-500">${esc(f.dept.replace('DEPT-', ''))} Dept</div></div>
                    <div class="flex items-center gap-2">
                      <span class="badge ${busy ? 'badge-red' : 'badge-green'}">${busy ? 'Busy' : 'Available'}</span>
                      ${!busy && ['ADMIN', 'HOD'].includes(u.role) ? `<button type="button" class="btn-pill-sm" data-assign-sub="${esc(f.name)}">Assign</button>` : ''}
                    </div>
                  </div>`;
                })
                .join('')}
            </div>
          </div>

          <div class="card p-5 space-y-3">
            <h2 class="text-sm font-bold text-slate-900">Active Substitutions (${s.substitutions.length})</h2>
            <div class="space-y-2">
              ${s.substitutions
                .map(
                  (sub) => `
                <div class="p-3 rounded-xl bg-blue-50/60 border border-blue-100 text-xs">
                  <div class="font-bold text-slate-900">${esc(sub.courseCode)} | ${esc(sub.slot)} (${esc(sub.room)})</div>
                  <div class="text-slate-600 mt-0.5">Substitute: <strong>${esc(sub.substituteFaculty)}</strong> (for ${esc(sub.originalFaculty)})</div>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>`
            : smartCampusTab === 'live'
              ? `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card p-5 space-y-4">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">Canteen Live Queue Token</h2>
              <span class="badge badge-green">Est. Wait: ${canteen.waitMins || 5} mins</span>
            </div>
            <div class="grid grid-cols-2 gap-3 text-center">
              <div class="p-4 rounded-xl bg-blue-50 border border-blue-100">
                <div class="text-xs text-slate-500">Now Serving Token</div>
                <div class="text-3xl font-bold text-[#1D63ED] mt-1">#${canteen.nowServing}</div>
              </div>
              <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div class="text-xs text-slate-500">Last Issued Token</div>
                <div class="text-3xl font-bold text-slate-900 mt-1">#${canteen.lastIssued}</div>
              </div>
            </div>
            <div class="flex gap-2">
              ${!isParent ? `<button type="button" id="btn-take-token" class="btn-primary flex-1 text-xs">Take Next Token (#${Number(canteen.lastIssued) + 1})</button>` : '<span class="text-xs text-slate-500">Live campus dining wait status (view only)</span>'}
              ${['ADMIN', 'ACCOUNTS'].includes(u.role) ? '<button type="button" id="btn-serve-next" class="btn-secondary text-xs">Serve Next</button>' : ''}
            </div>
          </div>

          <div class="card p-5 space-y-3">
            <h2 class="text-sm font-bold text-slate-900">Campus Shuttle Live Board</h2>
            <div class="space-y-2.5">
              ${shuttles
                .map(
                  (bus) => `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div class="font-bold text-slate-900">${esc(bus.routeName)}</div>
                    <div class="text-[11px] text-slate-500">Next Departure: <strong>${esc(bus.nextTime)}</strong> | ${bus.seatsLeft} seats left</div>
                  </div>
                  <span class="badge ${bus.status === 'BOARDING' ? 'badge-green' : 'badge-indigo'}">${esc(bus.status)}</span>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>`
              : `
        <!-- Multi-Step Digital Approval Chain -->
        <div class="space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-slate-900">Digital Approval Pipelines (${s.approvalChains.filter((a) => !['STUDENT', 'PARENT'].includes(u.role) || a.studentId === u.linkedStudentId).length})</h2>
            ${!isParent ? '<button type="button" id="btn-new-approval" class="btn-primary text-xs">+ New Request</button>' : '<span class="badge badge-indigo">Child Request Tracker</span>'}
          </div>
          ${s.approvalChains
            .filter((a) => !['STUDENT', 'PARENT'].includes(u.role) || a.studentId === u.linkedStudentId)
            .map(
              (a) => `
            <div class="card p-5 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span class="badge badge-indigo mr-1.5">${esc(a.type)}</span>
                  <strong class="text-sm text-slate-900">${esc(a.subject)}</strong>
                  <div class="text-xs text-slate-500 mt-0.5">${esc(a.studentName)} (${esc(a.studentId)})</div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="badge ${a.status === 'APPROVED' ? 'badge-green' : a.status === 'REJECTED' ? 'badge-red' : 'badge-amber'}">${esc(a.status)}</span>
                  ${
                    a.status === 'IN_PROGRESS' &&
                    (u.role === 'ADMIN' ||
                      (a.currentStage === 'MENTOR' && u.role === 'FACULTY') ||
                      (a.currentStage === 'HOD' && u.role === 'HOD'))
                      ? `<button type="button" class="btn-primary text-xs py-1" data-apr-ok="${a.id}">Approve (${esc(a.currentStage)})</button><button type="button" class="btn-danger-soft text-xs py-1" data-apr-no="${a.id}">Reject</button>`
                      : ''
                  }
                </div>
              </div>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                ${(a.steps || [])
                  .map(
                    (st) => `
                  <div class="p-3 rounded-xl border ${st.status === 'COMPLETED' ? 'bg-emerald-50/70 border-emerald-200' : st.status === 'PENDING' ? 'bg-blue-50/70 border-blue-200' : st.status === 'REJECTED' ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}">
                    <div class="flex items-center justify-between text-[10.5px] font-bold">
                      <span>${esc(st.stage)}</span>
                      <span>${esc(st.status)}</span>
                    </div>
                    <div class="text-xs font-semibold text-slate-800 mt-1 truncate">${esc(st.actor)}</div>
                    <div class="text-[10.5px] text-slate-500 mt-0.5">${esc(st.note)}</div>
                    ${st.time ? `<div class="text-[10px] text-slate-400 mt-1">${esc(st.time)}</div>` : ''}
                  </div>`
                  )
                  .join('')}
              </div>
            </div>`
            )
            .join('')}
        </div>`
      }
    </div>
  `;

  root.querySelectorAll('[data-hub-tab]').forEach((b) =>
    b.addEventListener('click', () => { smartCampusTab = b.dataset.hubTab; renderSmartCampusHubView(root, ctx); })
  );

  root.querySelector('#btn-book-room')?.addEventListener('click', () => {
    openModal(
      'Book Campus Lab or Seminar Hall',
      `
      <form id="form-book-room" class="space-y-3">
        <div><label class="field-label">Venue</label><select name="roomName" class="field-select"><option>AI & Cloud Lab 1</option><option>Systems Lab 2</option><option>Turing Seminar Hall</option><option>Auditorium Hall 1</option></select></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="field-label">Date</label><input name="dateStr" type="date" class="field-input" value="${new Date().toISOString().slice(0, 10)}" required /></div>
          <div><label class="field-label">Time Slot</label><select name="slot" class="field-select"><option>08:00 AM to 10:00 AM</option><option>10:00 AM to 12:00 PM</option><option>02:00 PM to 04:00 PM</option><option>04:00 PM to 06:00 PM</option></select></div>
        </div>
        <div><label class="field-label">Purpose</label><input name="purpose" class="field-input" required placeholder="Workshop / Practical Exam / Club Meet" /></div>
        <div class="flex justify-end"><button type="submit" class="btn-primary text-xs">Confirm Booking</button></div>
      </form>
      `,
      {
        onOpen: (dlg) => {
          dlg.querySelector('#form-book-room').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              await bookCampusRoomTransaction({
                roomName: fd.get('roomName'), dateStr: fd.get('dateStr'),
                slot: fd.get('slot'), purpose: fd.get('purpose'), actor: u
              });
              closeModal();
              showToast('Venue booked with conflict protection.', 'success');
            } catch (err) { showToast(err.message, 'error'); }
          });
        }
      }
    );
  });

  root.querySelector('#sub-slot-select')?.addEventListener('change', (e) => {
    selectedSubSlot = e.target.value;
    renderSmartCampusHubView(root, ctx);
  });

  root.querySelectorAll('[data-assign-sub]').forEach((b) => {
    b.addEventListener('click', async () => {
      const slot = selectedSubSlot;
      await upsertDocument('substitutions', null, {
        dateStr: new Date().toISOString().slice(0, 10), slot, courseCode: 'CS303',
        originalFaculty: 'On Leave Faculty', substituteFaculty: b.dataset.assignSub, room: 'Turing 204', status: 'ASSIGNED'
      }, u, 'ASSIGN_SUBSTITUTE');
      showToast(`Assigned ${b.dataset.assignSub} for ${slot}.`, 'success');
    });
  });

  root.querySelector('#btn-take-token')?.addEventListener('click', async () => {
    const nextToken = Number(canteen.lastIssued) + 1;
    await upsertDocument('campusLive', 'CANTEEN', { lastIssued: nextToken, waitMins: Math.max(2, (nextToken - canteen.nowServing) * 2) }, u);
    showToast(`Your Canteen Queue Token is #${nextToken}.`, 'success');
  });

  root.querySelector('#btn-serve-next')?.addEventListener('click', async () => {
    const nextServe = Math.min(Number(canteen.lastIssued), Number(canteen.nowServing) + 1);
    await upsertDocument('campusLive', 'CANTEEN', { nowServing: nextServe, waitMins: Math.max(1, (canteen.lastIssued - nextServe) * 2) }, u);
    showToast(`Now serving Canteen Token #${nextServe}.`, 'info');
  });

  root.querySelector('#btn-new-approval')?.addEventListener('click', async () => {
    const subject = prompt('Request subject (for example Medical Leave or Event Duty Pass):', 'Two Day Academic Conference Leave');
    if (!subject || !subject.trim()) return;
    const nowStamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    await upsertDocument('approvalChains', null, {
      type: 'ACADEMIC_LEAVE',
      studentId: u.linkedStudentId || 'UNI-2025-001',
      studentName: u.fullName,
      subject: subject.trim(),
      currentStage: 'MENTOR',
      status: 'IN_PROGRESS',
      steps: [
        { stage: 'STUDENT', actor: u.fullName, status: 'COMPLETED', note: 'Request submitted', time: nowStamp },
        { stage: 'MENTOR', actor: 'Prof. Siddharth Sen', status: 'PENDING', note: 'Awaiting review', time: '' },
        { stage: 'HOD', actor: 'Dr. Kavita Mohanty', status: 'WAITING', note: 'Department check', time: '' },
        { stage: 'REGISTRAR', actor: 'Dr. Arvind Deshmukh', status: 'WAITING', note: 'Final seal', time: '' }
      ]
    }, u, 'START_APPROVAL_CHAIN');
    showToast('Multi step approval request started.', 'success');
  });

  root.querySelectorAll('[data-apr-ok]').forEach((b) => {
    b.addEventListener('click', async () => {
      await advanceApprovalChainStep(b.dataset.aprOk, 'APPROVE', `Approved by ${u.fullName}`, u);
      showToast('Step approved and forwarded.', 'success');
    });
  });

  root.querySelectorAll('[data-apr-no]').forEach((b) => {
    b.addEventListener('click', async () => {
      await advanceApprovalChainStep(b.dataset.aprNo, 'REJECT', `Rejected by ${u.fullName}`, u);
      showToast('Approval request rejected.', 'warning');
    });
  });
}

// ============================================================================
// 3. Modals: Parent Digest, Skill Passport, Zig-Zag Exam Seating, Installments
// ============================================================================
export function openParentDigestModal(studentId, ctx) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  if (!st) return;
  const { esc, fmtINR, generateSvgQr, openModal } = ctx;
  const verifyCode = `PAR-${st.studentId}`;
  const msg = `UniPulse Weekly Parent Digest (${verifyCode}): ${st.fullName} (${st.programCode} Sem ${st.currentSemester}) | Attendance: ${st.overallAttendancePct}% | CGPA: ${st.cgpa} | Active Backlogs: ${st.activeBacklogs} | Fee Balance: ${fmtINR(st.balanceDue)}.`;

  openModal(
    `Parent Verification Digest (${st.fullName})`,
    `
    <div class="space-y-4">
      <div class="flex items-center justify-between p-4 rounded-xl bg-blue-50/70 border border-blue-100">
        <div>
          <div class="text-xs text-slate-500">Read Only Parent Verification Code</div>
          <div class="text-lg font-bold text-[#1D63ED]">${esc(verifyCode)}</div>
          <div class="text-xs text-slate-600 mt-1">Guardian: ${esc(st.guardianName)} (${esc(st.guardianPhone)})</div>
        </div>
        ${generateSvgQr(`UNIPULSE-PARENT:${verifyCode}`, 76)}
      </div>
      <div class="grid grid-cols-4 gap-2 text-center text-xs">
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">Attendance</div><div class="font-bold text-slate-900 mt-0.5">${st.overallAttendancePct}%</div></div>
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">CGPA</div><div class="font-bold text-slate-900 mt-0.5">${st.cgpa}</div></div>
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">Backlogs</div><div class="font-bold text-slate-900 mt-0.5">${st.activeBacklogs}</div></div>
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">Fee Due</div><div class="font-bold text-slate-900 mt-0.5">${fmtINR(st.balanceDue)}</div></div>
      </div>
      <div class="flex justify-end gap-2">
        <a href="https://wa.me/${st.guardianPhone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener noreferrer" class="btn-primary text-xs">Send WhatsApp Weekly Digest</a>
      </div>
    </div>
    `
  );
}

export function openSkillPassportModal(studentId, ctx) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  if (!st) return;
  const { esc, generateSvgQr, openModal } = ctx;
  const score = computePlacementReadiness(st, s);

  openModal(
    `Student Skill Passport (${st.fullName})`,
    `
    <div class="space-y-4">
      <div class="flex items-center justify-between p-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100">
        <div>
          <span class="badge badge-indigo">Placement Readiness Score</span>
          <div class="text-3xl font-bold text-[#1D63ED] mt-1">${score.total} / 100</div>
          <div class="text-xs text-slate-600 mt-0.5">${esc(st.programCode)} | CGPA ${st.cgpa} | Attendance ${st.overallAttendancePct}%</div>
        </div>
        ${generateSvgQr(`SKILL-PASSPORT:${st.studentId}:${score.total}`, 82)}
      </div>
      <div>
        <div class="text-xs font-bold text-slate-800 mb-2">Verified Academic & Skill Badges</div>
        <div class="flex flex-wrap gap-1.5">
          ${score.badges.map((b) => `<span class="badge badge-green">${esc(b)}</span>`).join('') || '<span class="text-xs text-slate-400">Complete quizzes and projects to unlock badges.</span>'}
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2 text-xs text-center">
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">CGPA Weight</div><div class="font-bold">${score.cgpaScore}/40</div></div>
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">Consistency</div><div class="font-bold">${score.attScore}/20</div></div>
        <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-100"><div class="text-slate-400">Quizzes & Labs</div><div class="font-bold">${score.activityScore}/40</div></div>
      </div>
    </div>
    `
  );
}

export function openZigZagSeatingModal(ctx) {
  const s = getStore();
  const { esc, openModal, triggerPrint } = ctx;
  const cohortA = s.students.filter((st) => st.programCode === 'BTECH-CSE');
  const cohortB = s.students.filter((st) => st.programCode !== 'BTECH-CSE');

  // Alternating Zig-Zag interleaving so adjacent seats never share the same exam paper
  const seats = [];
  let ia = 0; let ib = 0;
  for (let idx = 0; idx < 20; idx++) {
    const pickA = idx % 2 === 0;
    const stu = pickA ? (cohortA[ia++] || cohortB[ib++]) : (cohortB[ib++] || cohortA[ia++]);
    if (stu) seats.push({ seatNo: `R${Math.floor(idx / 4) + 1}-C${(idx % 4) + 1}`, stu });
  }

  openModal(
    'Exam Hall Alternating Seating Plan (Room 204)',
    `
    <div class="space-y-4">
      <p class="text-xs text-slate-500">Alternates B.Tech CSE and BCA/MBA candidates across 4 columns so adjacent seats never receive the same exam paper.</p>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
        ${seats
          .map(
            (item) => `
          <div class="p-2.5 rounded-xl border ${item.stu.programCode === 'BTECH-CSE' ? 'bg-blue-50/70 border-blue-200' : 'bg-emerald-50/70 border-emerald-200'} text-xs">
            <div class="font-bold text-slate-900">${esc(item.seatNo)}</div>
            <div class="truncate font-semibold">${esc(item.stu.fullName)}</div>
            <div class="text-[10px] text-slate-500">${esc(item.stu.rollNo)} | ${esc(item.stu.programCode)}</div>
          </div>`
          )
          .join('')}
      </div>
      <div class="flex justify-end"><button type="button" id="btn-print-seating" class="btn-primary text-xs">Print A4 Invigilation Sheet</button></div>
    </div>
    `,
    {
      large: true,
      onOpen: (dlg) => {
        dlg.querySelector('#btn-print-seating').addEventListener('click', () => {
          triggerPrint(
            'print-hall-ticket',
            `
            <h2 style="text-align:center;margin-bottom:10px;">EXAMINATION ALTERNATING SEATING & INVIGILATION SHEET (ROOM 204)</h2>
            <table class="print-table">
              <thead><tr><th>Seat</th><th>Roll No</th><th>Student Name</th><th>Program</th><th>Answer Sheet No</th><th>Signature</th></tr></thead>
              <tbody>
                ${seats.map((it) => `<tr><td><strong>${esc(it.seatNo)}</strong></td><td>${esc(it.stu.rollNo)}</td><td>${esc(it.stu.fullName)}</td><td>${esc(it.stu.programCode)}</td><td></td><td></td></tr>`).join('')}
              </tbody>
            </table>
            `
          );
        });
      }
    }
  );
}

export function openInstallmentSchedulerModal(studentId, ctx) {
  const s = getStore();
  const st = s.students.find((x) => x.studentId === studentId);
  const uni = s.settings.university;
  if (!st) return;
  const { esc, fmtINR, generateSvgQr, openModal } = ctx;
  const bal = Number(st.balanceDue || 0);
  const perInst = Math.ceil(bal / 3);
  const lateFee = bal > 0 ? 150 : 0; // Example 3-day overdue auto fine (50/day)

  const plan = [
    { label: 'Installment 1 (Overdue 3 days)', due: '2026-12-20', amt: perInst, fine: lateFee },
    { label: 'Installment 2', due: '2027-01-20', amt: perInst, fine: 0 },
    { label: 'Installment 3 (Final)', due: '2027-02-20', amt: Math.max(0, bal - perInst * 2), fine: 0 }
  ];

  openModal(
    `Installment & Late Fee Scheduler (${st.fullName})`,
    `
    <div class="space-y-3">
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
        Balance Due: <strong>${fmtINR(bal)}</strong> | Automatic Late Fee Policy: ₹50/day after due date.
      </div>
      ${plan
        .map((p) => {
          const total = p.amt + p.fine;
          const upi = `upi://pay?pa=${uni.upiId}&pn=${uni.shortCode}&am=${total}&tn=${st.studentId}&cu=INR`;
          return `
          <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div class="text-xs">
              <div class="font-bold text-slate-900">${esc(p.label)}</div>
              <div class="text-slate-500">Due: ${esc(p.due)} | Principal: ${fmtINR(p.amt)} ${p.fine > 0 ? `| Late Fine: ${fmtINR(p.fine)}` : ''}</div>
              <div class="font-bold text-[#1D63ED] mt-0.5">Payable: ${fmtINR(total)}</div>
            </div>
            ${generateSvgQr(upi, 64)}
          </div>`;
        })
        .join('')}
    </div>
    `
  );
}
