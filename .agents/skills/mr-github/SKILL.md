---

name: mr-github
description: "Load when the user explicitly asks to create/open a merge request (GitHub pull request) for the current branch — e.g. 'ouvre une MR', 'create a PR', 'open a merge request'. Also invocable via /mr-github. Never create a PR unless the user asks for it."
---

# mr-github

Creates a GitHub pull request for the current branch of the current repository.

## Triggers

- The user explicitly requests a merge request / pull request (e.g. "ouvre une MR", "create a PR").
- Direct invocation with `/mr-github`.
- Never create a PR on your own initiative.

## Steps

1. Resolve `owner` and `repo` from the git remote: parse `git remote get-url origin` (support both `git@github.com:owner/repo.git` and `https://github.com/owner/repo(.git)`).
2. Determine `head` (current branch) and `base` (default: `main`).
3. Push the branch if it is not on the remote yet: `git push -u origin <branch>`.
4. Deduplicate: call `list_pull_requests` with `state: "open"` and `head: "<owner>:<branch>"`. If a PR already exists for this branch, report its URL and stop.
5. Build the title:
   - Detect a linked issue from the branch name first (`issue-<num>-<slug>` → #num), then from commit messages (`fixes #num`, `closes #num`). Fetch the issue title via `issue_read` / `search_issues` and use it (or a title directly inspired by it).
   - If no issue is linked, propose a title derived from the branch name / latest commit (Conventional Commits, e.g. `feat/user-profile` → `feat: user profile`).
6. Write the body in English following the [PR body](#pr-body) rules below.
7. Whether or not an issue is linked, show the exact proposed title and full body together and ask a single question: "Do you approve this title and description for publication?"
   - Wait for explicit approval of both before creating the PR. If the user requests edits, apply them and repeat this step with the complete revised proposal. Stop if the user declines.
8. Create the PR with `create_pull_request` (owner, repo, head, base, title, body) using the approved title and body verbatim. Not a draft, no reviewers unless the user explicitly asks.
9. Report the PR URL to the user.

## PR body

Written in English. Fill it from the real changes: `git log main..<branch>` and `git diff main...<branch>`.

- **Sections**: strictly `## Goal` then `## Summary`, in this order. If a linked issue was detected (step 5), add a `Closes #<num>` line.
- **Goal**: a recap of the linked issue and its stakes — the problem it addresses and why it matters. If no issue is linked, state the goal of the change directly. A few sentences of prose; no code blocks, no diffs, no diagrams.
- **Summary**: a plain-text recap of the changes only — a few sentences or short prose bullets describing what changed and why. No code blocks, no diffs, no pseudocode, no diagrams (no Mermaid, no file trees). Do not add a `git diff --stat` file list.

## Conventions

- Branch names and commit messages follow Conventional Commits 1.0.0 (see the repo's AGENTS.md).
- PR title and body are in English, even when the site content is in French.
