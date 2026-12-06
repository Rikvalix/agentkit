---

name: issue-writing
description: Guidelines for writing GitHub issues on any repository — mandatory body format, labels, gh CLI workflow (create/edit/sub-issues), verification and error handling. Use when the user asks to create, edit, or structure a GitHub issue, or mentions an issue, ticket, or bug report.
---

# Issue Writing Skill (repository-agnostic)

Use this skill whenever GitHub issues must be created, edited, or structured on **any**
repository. Substitute the target repository everywhere:

```bash
REPO="<owner>/<repo>"   # e.g. REPO="DoeJohn/cookingApi"
```

## 0. Target repository

- Always confirm the target repository from explicit evidence: `owner/repo` given by the
  user, a GitHub URL, or a repo preselected in the session. Never pick a repo by fuzzy
  search, and never create a new repository to hold issues.
- If several candidate repos remain, ask the user to choose before writing anything.

## 1. Language and tone

- Always write issues in **English**, whatever the project's working language.
- Titles are short and action-oriented (prefix with a domain when useful:
  `SEO: ...`, `Fix: ...`, `Bug: ...`, `i18n: ...`).
- Bodies describe **business rules in prose** — the no-code rule lives in section 2.

## 2. Mandatory body format

Every issue body must contain exactly these three sections, in this order:

```markdown
### Goal

Short summary of the objective.

### How ?

- Business rules describing what must be done (no code).

### Acceptance criteria

- Business validations (checkable statements).
- Test: concrete test to run when the feature supports it.
```

The three headers are always the English ones above. Rules:

- The "How ?" section describes **what** and **why**, never **how** in code (no code blocks,
  no file-level implementation details).
- The acceptance section must always end with a `Test:` line when the change can be
  exercised (UI, build, HTTP call, crawl, etc.).
- Cross-reference related issues with Markdown links
  (`[#N](https://github.com/<owner>/<repo>/issues/N)`).
- Never invent issue numbers or IDs — always read them from `gh`.

## 3. Labels

- Check the target repo's existing labels first: `gh label list --repo "$REPO"`.
- Reuse them (`bug`, `enhancement`, `documentation`, ...). Typical mapping:
  broken behavior → `bug`; new capability → `enhancement`; adjust to the project's own
  labels when they exist (e.g. `seo`).
- If a needed label is missing, create it once:
  `gh label create <name> --repo "$REPO" --description "..." --color <hex>`.
- Pass labels at creation with `--label <name>` (repeatable).

## 4. Creating an issue (gh CLI)

1. Check for duplicates: `gh issue list --repo "$REPO" --state all --limit 100`
2. Write the title and body to temp files with **quoted heredocs and unique delimiters**,
   then create — never inline the title in double quotes (backticks and `$(...)` would be
   executed by the shell):

   ```bash
   cat > /tmp/issue-title.txt <<'__ISSUE_TITLE_XXXX__'
   Title here
   __ISSUE_TITLE_XXXX__

   cat > /tmp/issue-body.md <<'__ISSUE_BODY_XXXX__'
   ### Goal
   ...
   __ISSUE_BODY_XXXX__

   gh issue create --repo "$REPO" \
     --title "$(cat /tmp/issue-title.txt)" \
     --body-file /tmp/issue-body.md \
     --label <label>
   ```

3. Report the returned issue URL to the user and verify with
   `gh issue list --repo "$REPO" --state open`.

## 5. Editing an issue

```bash
gh issue edit <number> --repo "$REPO" \
  --title "$(cat /tmp/issue-title.txt)" \
  --body-file /tmp/issue-body.md
```

Read the current body first (`gh issue view <number> --repo "$REPO" --json body --jq .body`)
so the edit stays minimal and no unrelated content is lost.

## 6. Sub-issues

If `gh sub-issue` is unavailable in the installed gh version, use this workflow:

1. Create the parent issue, then the child issues as normal issues whose body starts
   with a link to the parent, e.g. `Sub-issue of [#N](https://github.com/<owner>/<repo>/issues/N).`
2. Link them with the GraphQL `addSubIssue` mutation:

   ```bash
   P=$(gh issue view <parent> --repo "$REPO" --json id --jq .id)
   C=$(gh issue view <child>  --repo "$REPO" --json id --jq .id)
   gh api graphql \
     -f query='mutation($parent:ID!,$child:ID!){addSubIssue(input:{issueId:$parent,subIssueId:$child}){clientMutationId}}' \
     -f parent="$P" -f child="$C"
   ```

3. Verify:
   `gh issue view <parent> --repo "$REPO" --json subIssues --jq '.subIssues.nodes[] | "#\(.number) \(.title)"'`

If `gh sub-issue create --parent <n>` exists in the installed version, prefer it.

## 7. Splitting a topic into issues

When one request covers several independent work items (e.g. an audit with priorities):

- group findings by theme and priority (P0/P1/P2 or equivalent),
- create one issue per work item, each with the mandatory format,
- link them together in the bodies when they belong to the same epic,
- use sub-issues (section 6) only when a real parent/child relationship exists
  (e.g. "add English" → "translate the site" + "translate blog articles").

## 8. Error handling

- If `gh` fails with an auth error, run `gh auth status` and ask the user to `gh auth login`.
- If creation fails because a duplicate exists, find it with
  `gh issue list --repo "$REPO" --state all --search "<title>"` and edit that issue instead.
- If a label already exists, `gh label create` fails — ignore the error and reuse the existing label.
- Always verify the result (`gh issue view <number> --repo "$REPO"`) before reporting success.
