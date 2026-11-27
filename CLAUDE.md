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
- Lessons are `.mdx` files exporting `lesson` metadata and listed in `src/content/registry.ts`, which validates the catalog at build time. Case studies add a config in `src/content/studies.ts`; its tests require every sample solution to pass every rubric check.
- Each lesson widget has a pure model in `src/lib/widgets/` with tests; the React widget in `components/learn/widgets/` stays thin. Newer models are grouped by theme (`foundations`, `traffic`, `data`, `distributed`), with matching `*Widgets.tsx` files. Randomness must come from `seededRandom` so widgets render identically each time.
- Every concept lesson uses the standard structure (In plain words, When to use it, How to use it, Pros and cons, Trade-offs interviewers probe, Common mistakes, an `interview` Callout, then the quiz). `e2e/learning.spec.ts` fails if a section is missing. Inside MDX, wrap anything with curly braces or angle brackets in backticks.
- Every lesson declares a `level` (beginner, intermediate, advanced). Reading order is track, then level, then `order`, so an order number only has to be unique within its level.
- `@xyflow/react` here is 13.0.3 and differs from the public docs: change events are `Changeset` objects (`.applyTo`, `.getByType`), and there is no `colorMode` prop.
- `next.config.ts` sets `partialPrefetching: false` on purpose: with it on, unknown lesson URLs return a 200 soft 404. `dynamicParams` is unsupported under Cache Components, so pages await `params` and call `notFound()`.
- Accessibility is tested with axe in light and dark themes. Use `text-zinc-600 dark:text-zinc-400` for secondary text (not `text-zinc-500`), `bg-sky-700` for filled buttons, and underline links that sit inside running text.
- E2E: `PW_CHANNEL=chrome npm run e2e` uses an installed Chrome. Tests wait for `networkidle` so the page has hydrated before they click.
