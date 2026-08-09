# Claude Code Guide — clockout

## Diary Workflow

This project follows the discuss-then-commit diary loop and `diary.md` conventions documented in the `webapp-paradigms` skill's `reference/diary-workflow.md` (global, shared across apps — load it if the rule details are unclear, or before changing them).

`diary.md` lives at the repo root. Commit messages follow Conventional Commits (see the `conventional-commits` skill) — never add `Co-Authored-By` lines. Prefer `git restore <file>` over the Edit tool when reverting a tracked file to its last committed state.

## Project Commands

```sh
pnpm install        # install dependencies
pnpm dev            # start dev server
pnpm start          # production server
pnpm test           # run all tests (unit + e2e)
pnpm test:unit      # unit tests (Node built-in runner)
pnpm test:e2e       # Playwright e2e suite (tests/e2e.spec.ts)
pnpm typecheck      # tsc --noEmit
pnpm check          # Biome lint + format (auto-fix)
pnpm release:patch  # bump/commit/tag/push -> triggers the deploy pipeline
```

## Stack

## Layout
