---
description: Enforce all project rules and user-defined system requirements from AGENTS.md
alwaysApply: true
---

<!-- AUTO-SYNCED FROM AGENTS.md — Do not edit directly. Update AGENTS.md and run `npm run sync:rules`. -->

# SYB Hedayat Academy Desk — Master Rules & System Requirements

## 0. Mandatory AI Operating Contract (Read First)

- **Single Source of Truth**: `AGENTS.md` is the authoritative specification for all project rules, coding standards, and user-defined system requirements across **every AI assistant** (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot, Gemini CLI, OpenCode, Trae, Devin, Windsurf, etc.).
- **Strict Adherence**: Every rule and requirement in this document is **mandatory** during all development, refactoring, UI changes, and bug fixes.
- **Immutability Until Changed by User**: Never silently ignore, weaken, bypass, or delete any requirement. Every rule remains in effect indefinitely until the user explicitly instructs a change.
- **Conflict Handling**: If a new user request conflicts with an existing rule in `AGENTS.md`, stop and notify the user before proceeding, asking whether to update the rule or follow the existing one.
- **Living Document Maintenance & Automatic Multi-AI Sync**: Whenever the user asks to add, edit, or remove a rule or requirement, update `AGENTS.md` directly in the appropriate section (adding subsections as needed), keep entries concise and testable, append a dated entry to **Section 8 (Change Log)**, and **immediately run `npm run sync:rules`** (without waiting for the user to ask) so every AI tool's rule file stays 100% synced:
  - `AGENTS.md` — Master file (Antigravity, Devin, OpenCode, Codex, Windsurf)
  - `CLAUDE.md` — Claude Code (full synced copy)
  - `GEMINI.md` — Gemini CLI (full synced copy)
  - `.github/copilot-instructions.md` — GitHub Copilot (full synced copy)
  - `.cursor/rules/project-rules.mdc` — Cursor (`alwaysApply: true` + full synced copy)
  - `.trae/rules/project_rules.md` — Trae IDE (`alwaysApply: true` + full synced copy)
  - `opencode.json` — OpenCode config (`instructions` referencing `AGENTS.md` and any split `docs/rules/*.md` files)
  If `npm run sync:rules` cannot be run in an environment, update all listed target files directly so they remain identical to `AGENTS.md`.
- **Size Management**: Keep `AGENTS.md` under **15 KB** so it always fits cleanly inside **Devin's 16 KiB** auto-load limit as well as Antigravity's 24 KB limit. If it approaches 15 KB, split detailed domain specs into `docs/rules/<topic>.md`, reference them from `AGENTS.md` with a mandatory instruction to read them before editing related code, and run `npm run sync:rules` so `opencode.json` includes them automatically.
- **Proactive Engineering Care**: While implementing user requirements, also take care of data validation, edge cases (loading, empty, and error states), auth/security hygiene, responsive behavior, avoiding regressions in existing features, and verifying the build (`npm run build`) after code changes.

---

## 1. Project Baseline & Tech Stack

- **Application**: `syb-hedayat-academy-desk` (React + Vite SPA)
- **Frontend**: React 18 (`react`, `react-dom` `^18.3.1`), Vite 6 (`vite` `^6.0.7`, `@vitejs/plugin-react` `^4.3.4`)
- **Styling**: Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite` `^4.3.5`)
- **Backend / Database / Auth**: Supabase (`@supabase/supabase-js` `^2.57.0`)
- **Icons**: Lucide React (`lucide-react` `^0.468.0`)
- **Spreadsheets**: SheetJS (`xlsx` `^0.18.5`)

---

## 2. System Vision & Core Requirements

_(No custom system requirements added yet. Add entries here whenever the user defines how the system should work.)_

---

## 3. Modules, Features & Business Logic

### 3.1 SYB Agent (AI Chat Panel)

- The agent is the admin's operations assistant with full database CRUD rights, applying confirmed changes in real time. Never show database-audit/sync-audit suggestions, prompts, or buttons to the admin.
- Welcome cards, follow-up pills, and quick actions suggest admin tasks: pending fees, follow-ups, adding demos, and today's/week's schedule.
- Model routing: `meta/muse-ember-1.1` (Muse) is the default and is tried first; free ZenMux models auto-switch silently in order when one fails. Never display model names, badges, or a selector in the UI.
- Do not display tab/section pickers (`Add tab`, `Focus section`) in the chat composer; the agent reads academy context automatically.
- Always show transparent live thinking progress (step-by-step activity and streamed reasoning) while the agent works.
- Always name students, demos, leads, and teachers properly in replies and summaries - never by roll number/ID or vague "this student/demo". Sent prompts must be copyable and editable without undoing saved changes.
- The chat panel opens in `compact` layout by default (a user-chosen size persists); responsiveness must hold from 320px phones to full screen.

### 3.2 Events & Calendar

- Today's Events always include regular classes, demos, and academy events by default (`classes` enabled), matching real daily activity even with no manual events.

### 3.3 Teacher Schedule & Conflict Prevention

> **Detailed Spec**: Read [academy-operations.md](docs/rules/academy-operations.md) before editing scheduling, payouts, payment, or sync logic.

- **Strict No-Overlap + 1-Hour Buffer**: Every booking (regular class, demo, coverup) reserves `max(actualDuration, 60)` minutes from start time. Block overlapping bookings for the same teacher across all days of a student's weekly schedule.
- **Single Demo-Only Spare-Slot Exception**: Strictly for demos (never regular enrollments or coverup classes), if a regular student is absent on that date, mark them `Absent` or `Excused` first before assigning the demo.
- **Coverup Classes**: Missed regular classes (`Absent`/`Excused`) link bi-directionally to `Coverup` classes (`makeupForDate`), block duplicate active coverups per missed date, need a free 1-hour teacher window, and sync across Attendance, Schedule, Calendar, and Teacher Payouts.
- **Joining-Date Attendance Start**: Enrolled attendance/class tracking starts exactly on the joining date. Every missed class from then on requires a Coverup Class and auto-opens a coverup task in **Tasks**.
- **Student Attendance Calendar**: Clicking any student opens a monthly calendar marking Present, Absent, Excused, Coverup, and Pending days with off-days disabled, day-click class/teacher details, inline marking, and 1-click coverup scheduling.
- **Related Students & Shared-Class Exception**: Record `relatedTo`/`relationType`. Separate-study siblings require different teachers or 1-hour apart slots; sharing the same teacher at the exact same start time requires `studyTogether`, `relationNotes` (or `notes`), and explicit admin confirmation (`sharedConfirmed`).
- **Issues Tab**: Lists existing overlaps (excluding `Absent`/`Excused`-freed demo slots) with direct Edit and attendance actions.

### 3.4 Teacher Payouts, Conducted Classes & Punctuality

- **Conducted Regular & Coverup Classes Only**: Pay counts only conducted non-demo classes (`!cancelled`, `studentMark === 'Present'`, `teacherMark === 'Present'`, `conducted !== false`). Teacher attendance alone is not payable; demos are unpaid; teacher attendance tracks punctuality & progress only.
- **Dedicated `Teacher Payouts` Page**: Shows payable conducted classes, non-conducted classes, unpaid demos, punctuality %, breakdown, month/all-time filter, and `.xlsx` export.

### 3.5 Demo Status, Follow-ups, Enrollment Payment Gate & Pending Tasks

- Maintain every demo's status (past `Scheduled` demos auto-create follow-up tasks).
- **Payment Gate & Follow-ups**: Unpaid committed or post-demo students (`payment` not `Paid`/`Free`) stay in **`Follow-ups`** (`status: 'Follow-up'`), never active `Enrolled` Students, avoiding missing-teacher/timing tasks. Unpaid students with no active classes are flagged there for 1-click move or payment confirmation.
- Personal email is optional on demos/follow-ups but **required for enrolled students**: enrollment proceeds, a `Medium` priority task (never `Urgent`) opens in Tasks and clears only after the email is added. Student details offer quick copy.
- Fee, `paymentAmount`, `plan`, and `days` are optional on demos/follow-ups but mandatory (with `Paid`/`Free`) once `Enrolled` - missing items auto-create and auto-complete tasks in **Tasks**.

### 3.6 Payment Details, Fee Plans & Quick Share

- **Standard Fee Plans**: `2 days a week = 3,000 PKR/month`, `3 days a week = 4,000 PKR/month`, `4 days a week = 5,000 PKR/month`, `5 days a week = 6,000 PKR/month` (auto-suggested on plan/day selection).
- **Dedicated `Payment Details` Page**: Displays HBL QR code (`/hbl-qr.png`), Bank (`HBL`), Account Title (`Shaheryaar`), Account Number (`53117000249203`), IBAN (`PK53HABB0053117000249203`), Branch (`IBB LAKE CITY BR, LHR`), and a plain-text **Quick Share** generator (no links) for fee plans and bank details.

---

## 4. Roles, Permissions & Security

- Never commit secrets, API keys, service-role tokens, or `.env.local` values into source code or version control.
- Respect authentication boundaries and Supabase Row-Level Security (RLS) policies; never bypass access or permission checks in client code.

_(Add user-defined role, access control, and permission requirements here.)_

---

## 5. Database & Data Integrity Rules

- **Pure & Transparent Cross-System Synchronization**: Any create, update, attendance mark, or delete in one section (`Students`, `Demos`, `Enrollment Intake`, `Schedule`, `Attendance`, `Teachers`, `Leads`, `Zoom Accounts`, `Tasks`, `Events`) must synchronously propagate to all linked sections, derived views, and auto-tasks in one atomic update so the entire desk stays 100% consistent.

---

## 6. UI / UX & Design Rules

### 6.1 Styling: Tailwind CSS v4 only

- Style everything with **Tailwind CSS v4 utility classes**. This includes new pages, components, and one-off tweaks.
- **No custom CSS.** Do not add classes, selectors, or rules to `src/style.css` or any other stylesheet, and do not create new stylesheets.
- `src/style.css` may only contain: the Google Fonts import, `@import "tailwindcss"`, the `@theme` design tokens, and a minimal `@layer base` (e.g. a body default). Component/element styling belongs in JSX classNames.
- Prefer the theme tokens defined in `@theme` over hard-coded hex values:
  `bg-brand`, `bg-brand-2`, `bg-mint`, `border-line`, `text-muted`, `text-ink`, `bg-pale`, `text-gold`, `text-danger`, `font-display`.
- Use built-in utilities and variants instead of hand-written CSS: `hover:`, `focus:`, `disabled:`, `sm:`, `md:`, `max-[650px]:`, etc.
- Avoid arbitrary values (`text-[13px]`, `bg-[#123456]`) when a token or standard utility already covers the need.
- Inline `style` is only allowed for values that must be computed at runtime (e.g. dynamic widths or data-driven colors).
- The sign-in page (`function LoginScreen` in `src/main.jsx`) is the reference implementation of this style.

### 6.2 Layout, UX & Interaction Rules

- Use plain, non-technical academy-administration English everywhere in UI copy (e.g. `Dashboard`, `Enrollment Intake`, `Staff Access`, `Weekly Classes`, `Board View`, `Reminders`, `Save Backup`). Never expose developer, database, or technical jargon (`JSON`, `dataset`, `database audit`, `sync fixes`, `Kanban`, `layers`, `modules`, `tables`, `templates`, `slots`) to academy admins.

---

## 7. Engineering, Code Quality & Verification Standards

- Preserve existing working functionality unless explicitly asked to change or remove it.
- Handle loading, empty, and error states gracefully across all UI flows and async operations.
- Keep code modular, readable, and consistent with existing project patterns; avoid duplicating logic.
- Run `npm run build` after code changes to verify there are no syntax or build errors before reporting completion.

---

## 8. Change Log

- **2026-12-11**: Initialized master rules & system requirements structure in `AGENTS.md`, preserved existing Tailwind CSS v4 styling rules, and added cross-AI bridge pointer files (`CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/project-rules.mdc`).
- **2026-12-11**: Added support for OpenCode (`opencode.json`), Trae (`.trae/rules/project_rules.md`), and Devin (`AGENTS.md` 15 KB size cap), switched all AI rule files to full auto-synced copies via `scripts/sync-rules.mjs` (`npm run sync:rules`), and made automatic syncing mandatory on every rule change.
- **2026-12-11**: Added SYB Agent panel requirements in Section 3.1 (admin-task suggestions instead of DB audits, Muse-first free-model auto routing, compact-by-default responsive panel) and synced all AI rule files.
- **2026-12-11**: Added Events & Calendar rule in Section 3.2 (Today's Events includes regular classes, demos, and academy events by default) and Plain Admin Language rule in Section 6.2, and synced all AI rule files.
- **2026-12-11**: Updated SYB Agent rules in Section 3.1 (hide all model names/selectors from UI, remove composer tab/section pickers, and show transparent live thinking steps & streamed reasoning) and synced all AI rule files.
- **2026-12-11**: Added Teacher Schedule & Conflict Prevention rules in Section 3.3 (strict teacher conflict blocking across regular classes & demos, multi-day student enrollment checks, single demo-only `Absent`/`Excused` spare-slot exception, and `Issues` tab for existing conflicts) and synced all AI rule files.
- **2026-12-11**: Added 1-hour minimum teacher scheduling buffer window and Coverup / Makeup Class rules in Section 3.3 and synced all AI rule files.
- **2026-12-11**: Added Teacher Payouts, Conducted Classes & Punctuality rules in Section 3.4 (conducted regular/coverup classes only for pay, unpaid demos, teacher attendance for punctuality tracking, and `Teacher Payouts` page) and synced all AI rule files.
- **2026-12-11**: Added Related Students & Shared-Class Exception rules in Section 3.3 (siblings/relatives studying together with explicit confirmation & notes vs separate teachers/times when studying separately) and synced all AI rule files.
- **2026-12-11**: Added Demo Status, Enrollment Data & Pending Tasks rules in Section 3.5 and synced all AI rule files.
- **2026-12-11**: Split detailed operations rules into `docs/rules/academy-operations.md` (keeping `AGENTS.md` under 15 KB), added Cross-System Sync rule (Section 5) and Payment Details, Fee Plans & Quick Share rule (Section 3.6), and synced all AI rule files.
- **2026-12-11**: Added Follow-ups pipeline & Enrollment Payment Gate rule in Section 3.5 and `docs/rules/academy-operations.md`, keeping unpaid committed/post-demo students out of active `Enrolled` Students until payment is confirmed (`Paid`/`Free`), and synced all AI rule files.
- **2026-12-11**: Added Student Attendance Calendar Modal (disabled off-days, day-click class/teacher details, inline marking) and synced Coverup Class ledger rules in Section 3.3 and `docs/rules/academy-operations.md`, and synced all AI rule files.
- **2026-12-11**: Required proper names (never IDs or vague "this student/demo") in SYB Agent output and copy/edit of sent prompts without undoing saved changes (Section 3.1), and synced all AI rule files.
- **2026-12-11**: Added Joining-Date Attendance Start rule in Section 3.3 (tracking starts on the joining date; every missed class auto-opens a Coverup Class task), detailed in `docs/rules/academy-operations.md`, and synced.
