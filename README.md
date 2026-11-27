# System Design Lab

An interactive web app for learning system design. Read short lessons, then drag components onto a canvas and watch the design handle traffic, fail, and recover.

- **28 concept lessons in three levels** (beginner, intermediate, advanced), each with an interactive widget and quizzes. They run from estimation, APIs and databases through load balancing, consistent hashing, rate limiting and resilience, to consensus, distributed transactions, CRDTs and multi-region design.
- **13 case studies** (URL shortener, rate limiter, news feed, typeahead, notification system, file sync, chat system, video streaming, web crawler, ride sharing, payments, key-value store, ticket booking), each with a back-of-envelope estimate, a guided canvas with a starter design and a sample solution, and a rubric that checks your design.
- **A traffic simulator** behind a drag-and-drop canvas: utilisation, latency, errors, queue backlog, and failure injection.

All lesson text is original. It covers the same topics as books such as *Designing Data-Intensive Applications* and *Grokking the System Design Interview*, which are recommended reading and are not copied here.

For the full picture (architecture, the simulation model, which system design concepts are taught and why, and the design decisions behind the app itself), see [docs/APPLICATION.md](docs/APPLICATION.md).

## Run it

Requires Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Vitest) |
| `npm run test:coverage` | Unit tests with an 80% coverage gate on `src/sim` |
| `npm run e2e` | End-to-end and accessibility tests (Playwright) against a production build |

For the end-to-end tests, either install Playwright's browser once with `npx playwright install chromium`, or point at an installed Chrome with `PW_CHANNEL=chrome npm run e2e`.

## How it is laid out

```text
src/
  sim/            The simulation engine. Pure TypeScript: no React, no I/O.
                  simulate, validate, rubric, serialize (zod), timeline (undo)
  lib/            Lesson catalog and progress storage, plus one model per lesson widget (lib/widgets)
  content/        Lessons (.mdx), the lesson registry, and the case-study configs (studies.ts)
  components/
    diagram/      The React Flow canvas, zustand store, and panels
    learn/        Lesson navigation, quiz, callout, and widgets
  app/            Routes: /, /learn, /learn/[track]/[slug], /playground, /design/[study]
e2e/              Playwright specs
```

The simulator is a deterministic steady-state model, not a benchmark. Capacities and latencies in `src/sim/models.ts` are round numbers chosen to teach which component fails first. A request follows one path, so fan-out is not modelled, and the lessons say so where it matters.

## Add a lesson

1. Create `src/content/concepts/<slug>.mdx` (or `case-studies/`). Start it with the metadata export:

   ```mdx
   export const lesson = {
     title: "Replication",
     summary: "One sentence shown on cards and in search results.",
     level: "intermediate", // beginner, intermediate or advanced
     order: 2, // position within its track and level
     minutes: 7,
     prerequisites: ["concepts/scalability"],
   };
   ```

2. Import it and add one line in `src/content/registry.ts`.

Concept lessons follow a standard structure, which the end-to-end tests check: **In plain words** (an analogy and key terms), the explanation and widget, **When to use it, and when not to**, **How to use it, step by step**, **Pros and cons**, **Trade-offs interviewers probe**, **Common mistakes**, an **In the interview** callout (`<Callout type="interview">`), and the quiz. Copy an existing lesson, for example `src/content/concepts/caching.mdx`, as a template.

The build fails with a readable message if the metadata is invalid, an order number repeats, a prerequisite does not exist, or prerequisites form a cycle. Inside MDX, `Callout`, `Quiz`, `StudyLink` and the widgets (`ScalingDemo`, `ReplicationDemo`, ...) are available without imports. Avoid a bare `<` or `{` in prose, because MDX reads them as code.

## Add a case study

1. Write the lesson `.mdx` as above, ending with `<StudyLink id="your-study">Design it on the canvas</StudyLink>`.
2. Add a config in `src/content/studies.ts`: a starter design, a sample solution, and a list of rubric checks (capacity, headroom, required components, shards, no single point of failure, surviving a loss, no backlog).
3. `npm test` checks that the sample solution passes every check and that the starter fails at least half, so the rubric cannot drift away from the engine.

## Deploy

The app is a standard Next.js app and deploys to Vercel with no special configuration.

1. Import the repository in Vercel (framework preset: Next.js). The defaults for install and build commands work.
2. Set `NEXT_PUBLIC_SITE_URL` to the production URL, for example `https://your-domain.example`. It feeds canonical links, the sitemap and `robots.txt`.
3. Deploy. Every lesson and study is prerendered, and unknown URLs return a real 404.

User progress is stored in the browser (`localStorage`). There is no database and there are no accounts.
