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

## Commit messages and pull request titles

Write commit messages and pull request titles in English, starting with a conventional prefix:
`feat:` (something new), `fix:` (a bug fix), `chore:` (upkeep), and likewise `refactor:`, `docs:`, `test:`, `style:` when they fit.
For example: `feat: tap "+" to put a thing into the week`.

## Instagram card news

Posts for the @achievee.app Instagram account (one emotion drawing per post) are made with the `card-news` skill in `.claude/skills/card-news/`. Read its `SKILL.md` before making one: it holds the confirmed slide layout, the renderer, and the owner's taste rules.

## Design skills

`.claude/skills/` also holds seven design skills from wondelai/skills (MIT): `ux-heuristics`, `design-everyday-things`, `web-typography`, `microinteractions`, `hooked-ux`, `lean-ux`, `design-sprint`. Load the one that fits before designing or reviewing a screen. Spacing sits on the 4px scale (`--s1`…`--s7`: 4, 8, 12, 16, 24, 32, 48); a label sits closer to its own control than to the section above it; text fields are 16px on phones.
