# Ai Template

[![Formatted with Biome](https://img.shields.io/badge/Formatted_with-Biome-60a5fa?style=flat&logo=biome)](https://biomejs.dev)

Central store for agent file templates (`AGENTS.md`, `CLAUDE.md`, skills) plus the `agentkit` CLI that injects them into new projects.

## Requirements

- Node.js >= 24 (runs TypeScript natively, no build step)
- git

## Install

Clone this repository, then alias the CLI:

```sh
alias agentkit="node /path/to/agentkit/bin/agentkit"
```

The CLI keeps a local cache of this store at `~/.cache/agentkit/repo` (override with the `AGENTKIT_CACHE` env var; the remote can be overridden with `AGENTKIT_SOURCE`).

## Commands

| Command                               | Description                                                                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agentkit list`                       | List available templates, skills and variants                                                                                                                                       |
| `agentkit update`                     | Clone or update the local cache of the central store                                                                                                                                |
| `agentkit init [options]`             | Inject a template into the current project, scaffold `docs/`, write the manifest. Options: `--claude`, `--variant <name>`, `--skill a,b` / `--interactive`, `--global`, `--var k=v` |
| `agentkit add [options]`              | Add skills (`--skill a,b`), variants (`--variant x`) or agent templates (`--agent-template AGENTS.md`) to an initialized project. Options: `--global`, `--var k=v`                  |
| `agentkit sync [--force] [--restore]` | Reapply central templates per the manifest without losing local changes                                                                                                             |
| `agentkit status`                     | Show which manifest items are modified or missing locally                                                                                                                           |
| `agentkit merge <template>`           | Three-way merge of a locally modified item with the central version                                                                                                                 |

## Templating

Templates may contain `{{name}}` placeholders. Values are provided with `--var name=value` (repeatable) on `init` and `sync`; `project_name` is auto-detected from the project build file (`package.json`, then `Cargo.toml`, then `settings.gradle`/`settings.gradle.kts`) or, failing that, the directory name. Unresolved placeholders are left as-is and reported as warnings, never blocking.

## Skills and variants

- Each skill is a directory `templates/skills/<name>/` containing `SKILL.md` and its files. Inject it into a project with `init --skill <name>` (lands in `.agents/skills/<name>/` of the project) or `add --skill <name> --global` (lands in `~/.agents/skills/`). Injected skills are tracked in the manifest like any other item, so `sync` updates them.
- Variants are directories `templates/variants/<name>/` whose files are copied to the project root with `init --variant <name>`. On an already initialized project, `add --variant <name>` copies the other files to the project root and stores the variant's `AGENTS.md` as a managed block (`<!-- agentkit:variant:<name> -->`) in `docs/AGENTS.local.md`, so `sync`/`status`/`merge` update only that block and never touch the rest of the file.

## Repository layout

```
agentkit.json     # central config: metadata, source, default scaffold
bin/agentkit      # CLI entry point (source = executable, no build)
src/              # CLI modules
templates/        # AGENTS.md, CLAUDE.md, skills/, variants/
scaffold/         # skeletons copied into projects on init
docs/             # project docs (ADR/, AGENTS.local.md)
```
