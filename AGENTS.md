<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Deploying

Deploy only when the owner asks. Every deploy goes through a pull request, so each one leaves a record:

1. Open a pull request from the work branch into `main` that says what changed.
2. Merge it right away with a merge commit (not squash or rebase), so the branch history stays in `main`.
3. Wait for the Vercel status on the merged commit to report success, then bring the work branch up to date with `main`.

Never push straight to `main`, and never force-push.
