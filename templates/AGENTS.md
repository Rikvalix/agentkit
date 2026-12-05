# AGENTS.md — {{project_name}}

Generic guidelines for AI agents working on this project.

## Project context

Project-specific context, stack and business rules live in `docs/AGENTS.local.md`. Architecture decisions are recorded in `docs/ADR/`. This file only holds rules that apply to every project; never put business rules here.

## Session workflow

- On a fresh session without history, assess progress from `git log --oneline` and the plan referenced in `docs/AGENTS.local.md`, then resume at the first unfinished item.
- Never commit directly to the default branch; work on a dedicated branch.
- Commit messages follow Conventional Commits.

## Precedence

1. Explicit user instructions in the current session
2. Project specs and plan (see `docs/AGENTS.local.md`)
3. This file
4. Agent defaults
