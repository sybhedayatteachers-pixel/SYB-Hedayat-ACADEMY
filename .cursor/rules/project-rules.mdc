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

- The agent is the admin's operations assistant: it holds all database CRUD rights and applies confirmed changes in real time. Never show database-audit/sync-audit suggestions, prompts, or buttons to the admin.
- Welcome cards, follow-up pills, and quick actions must suggest admin tasks: pending student fees, follow-ups, adding demos, and today's/week's class schedule.
- Model routing: `meta/muse-ember-1.1` (Muse) is the default and is tried first; free ZenMux models auto-switch silently in order when one fails. Never display AI model names, model badges, or a model selector in the UI.
- Do not display tab/section pickers (`Add tab`, `Focus section`) in the chat composer; the agent reads academy context automatically.
- Always show transparent live thinking progress (step-by-step activity and streamed reasoning) while the agent works.
- The chat panel opens in `compact` layout by default (a user-chosen size persists); responsiveness must hold from 320px phones to full screen.

### 3.2 Events & Calendar

- Today's Events must always include regular classes, demos, and academy events by default (`classes` enabled by default), matching real daily academy activity even when no manual academy events exist.

### 3.3 Teacher Schedule & Conflict Prevention

- **Strict No-Overlap Booking**: If a teacher has any regular class (weekly or dated) or demo booked at an overlapping time, block assigning any new demo or regular class to that teacher at that time.
- **Multi-Day Enrollment Check**: When enrolling, editing, or reassigning a student (across Students, Weekly Schedule, Enrollment Intake, or SYB Agent), if the teacher's regular classes or upcoming demos conflict on **any** of the student's class days and times, block the assignment and show the exact conflicting day, time, and student or demo.
- **Single Demo-Only Spare-Slot Exception**: The only exception — strictly for **demos** (never for regular classes or recurring enrollments) — is when the conflicting regular student is not taking class on that specific date (did not attend or informed absence). Only **after** that student's attendance for that date is marked **`Absent`** or **`Excused`** (or that single dated class is cancelled) may a demo be assigned to that teacher at that time for that date.
- **1-Hour Teacher Buffer Window**: Although classes and demos are typically 30 minutes, every teacher booking (regular class, demo, or coverup class) reserves a **minimum 1-hour (60-minute) scheduling window** from start time (`max(actualDuration, 60)` minutes) for error and time management. No overlapping booking may be scheduled within that 1-hour window.
- **Coverup / Makeup Classes**: When a student misses a regular class (`Absent` or `Excused`), a **Coverup Class** may be scheduled for that student on another date and time **only if** the teacher has no conflicting demo, regular class (weekly or dated), or coverup class within the 1-hour scheduling window on that date and time. Coverup classes cannot use the Demo-only spare-slot override, and once scheduled they also block new demos or classes for that teacher within their 1-hour window.
- **Related Students & Shared-Class Exception**: Students and demos may record a family relationship (`relatedTo`, `relationType`). If related students study **separately**, keep the relation recorded and assign different teachers or separate non-overlapping 1-hour windows. Multiple related students may share the same teacher at the **exact same start time** (demo or regular class) **only** when `relatedTo`, `relationType`, `studyTogether`, `relationNotes` (or `notes`), and explicit admin confirmation (`sharedConfirmed`) are all provided; unrelated overlaps remain blocked.
- **Issues Tab**: Maintain a dedicated **`Issues`** navigation tab listing all existing/historical teacher timing conflicts across regular classes and demos (excluding demo-vs-regular overlaps properly freed via `Absent`/`Excused` attendance), with direct edit and attendance-marking resolution actions.

### 3.4 Teacher Payouts, Conducted Classes & Punctuality

- **Payable Classes = Conducted Regular & Coverup Classes Only**: Teacher pay is calculated strictly from regular classes (including coverup classes) that were **actually conducted** (`!cancelled`, `type !== 'Demo'`, `studentMark === 'Present'`, `teacherMark === 'Present'`, and `conducted !== false`). Teacher attendance alone (e.g., teacher `Present` while student is `Absent`/`Excused`) is **not** payable.
- **Demos Tracked as Unpaid**: Demos taken by a teacher (`Done`, `Successful`, `Unsuccessful`, `Not joining`) are tracked and shown alongside classes for visibility, but demos are **unpaid** and excluded from payable class totals.
- **Teacher Attendance = Punctuality & Progress Record**: Track teacher attendance (`Present`, `Absent`, `Excused`) on classes strictly for punctuality rate and progress records, never as the sole basis for payment.
- **Dedicated Teacher Payouts Page**: Maintain a **`Teacher Payouts`** navigation page showing each teacher's conducted payable classes (regular & coverup), non-conducted classes, unpaid demos taken, punctuality rate, per-class breakdown, month/all-time filtering, and spreadsheet export.

### 3.5 Demo Status, Enrollment Data & Pending Tasks

- **Demo Status Maintenance**: Maintain every demo's status (`Scheduled` -> `Done`, `Successful`, `Unsuccessful`, `Not joining`, `No show`, or `Cancelled`). Past demos still `Scheduled` automatically create a pending follow-up task.
- **Optional Pre-Capture on Demos**: Fee (`fee`), amount paid (`paymentAmount`), classes per week (`plan`), and preferred days (`days`) may be captured on a demo early and carry over on enrollment.
- **Mandatory Enrollment Data & Auto-Tasks**: Every enrolled student must have confirmed payment (`Paid`/`Free`), monthly fee (`fee`), amount paid (`paymentAmount`), classes per week (`plan`), and specific class days (`days`). Unconfirmed/partial payment or missing enrollment details automatically create open tasks in **Tasks** and auto-complete once filled.

---

## 4. Roles, Permissions & Security

- Never commit secrets, API keys, service-role tokens, or `.env.local` values into source code or version control.
- Respect authentication boundaries and Supabase Row-Level Security (RLS) policies; never bypass access or permission checks in client code.

_(Add user-defined role, access control, and permission requirements here.)_

---

## 5. Database & Data Integrity Rules

_(No custom schema, naming, validation, or data-flow rules added yet. Add entries here as the user defines them.)_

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
