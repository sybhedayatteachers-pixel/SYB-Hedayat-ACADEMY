# Change Log Archive

Older entries from Section 8 of `AGENTS.md`, archived to keep `AGENTS.md` under its 15 KB size cap. Newer entries stay in `AGENTS.md`.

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
