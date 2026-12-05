# AGENTS.md — {{project_name}} (Nuxt variant)

Generic agent guidelines plus a Nuxt starting point. Project-specific context and business rules still live in `docs/AGENTS.local.md`.

## Commands

| Action               | Command          |
| -------------------- | ---------------- |
| Install dependencies | `pnpm install`   |
| Dev server           | `pnpm dev`       |
| Lint / format        | `pnpm lint`      |
| Typecheck            | `pnpm typecheck` |
| Production build     | `pnpm build`     |

## Conventions

- Components use `<script setup lang="ts">` with typed props.
- Run lint, typecheck and build before any commit.

## Precedence

1. Explicit user instructions in the current session
2. Project specs and plan (see `docs/AGENTS.local.md`)
3. This file
4. Agent defaults
