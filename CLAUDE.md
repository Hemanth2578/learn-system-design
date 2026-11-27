# CLAUDE.md

Interactive system-design learning app: concept lessons, case studies, and a drag-and-drop traffic simulator.

## Commands
- `npm run dev` / `npm run build` / `npm run lint` / `npm run typecheck`
- `npm test` (Vitest), `npm run test:coverage` (80% gate on `src/sim`), `npm run e2e` (Playwright)

## Conventions
- Next.js here has breaking changes: read `node_modules/next/dist/docs/` before writing Next code (see AGENTS.md).
- `src/sim/` is a pure TypeScript engine: no React, no I/O, seeded randomness only. Write tests first.
- `src/components/diagram/` holds the React Flow canvas and widgets. Lessons live in `content/` (MDX).
- Content is original. Do not copy text or diagrams from Grokking or DDIA.
- Immutable updates, small files, validate imported JSON with zod.
