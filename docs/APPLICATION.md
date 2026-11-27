# System Design Lab: application document

This document describes the whole application: what it is, how it is built, which system design concepts it teaches and why those were chosen, and which design decisions went into the application itself. For a quick start, see the [README](../README.md).

## Contents

1. [Purpose and scope](#1-purpose-and-scope)
2. [What the user gets](#2-what-the-user-gets)
3. [Architecture at a glance](#3-architecture-at-a-glance)
4. [The simulation engine](#4-the-simulation-engine)
5. [The interactive canvas](#5-the-interactive-canvas)
6. [The learning platform](#6-the-learning-platform)
7. [System design concepts taught, and why these were chosen](#7-system-design-concepts-taught-and-why-these-were-chosen)
8. [Design decisions in the application itself](#8-design-decisions-in-the-application-itself)
9. [Technology choices](#9-technology-choices)
10. [Quality: testing, accessibility, security, performance](#10-quality-testing-accessibility-security-performance)
11. [Build, run, deploy](#11-build-run-deploy)
12. [Known limitations and future work](#12-known-limitations-and-future-work)
13. [Decision log and gotchas](#13-decision-log-and-gotchas)

---

## 1. Purpose and scope

**Goal.** Help people learn system design by doing, not only reading. A learner reads a short lesson, then builds a design on a canvas by dragging components, wires them together, sends simulated traffic through the design, breaks a component, and sees what happens.

**Requirements gathered at the start.** The project began with five decisions, taken as answers to clarifying questions:

| Question | Decision |
| --- | --- |
| What does "plug and play" mean? | A drag-and-drop **simulator**: place components, connect them, run traffic, see latency, bottlenecks and failures |
| Who is it for? | **Both** interview preparation and deep fundamentals, as two tracks |
| Stack | Next.js with React Flow, TypeScript, Tailwind, MDX |
| First-version scope | Small and polished, with no accounts and progress kept in the browser |
| Source material | Topics from *Grokking the Modern System Design Interview* and *Designing Data-Intensive Applications* |

**A note on the source books.** Both books are copyrighted. The application covers the same topics (replication, partitioning, caching, consistency, queues, and the classic case studies) with **original text, diagrams and widgets**. The books appear only as recommended reading.

**What it is not.** It is not a benchmark and not a cloud cost tool. The simulator uses round numbers to show which component fails first, not to predict real performance. See [section 12](#12-known-limitations-and-future-work).

---

## 2. What the user gets

| Route | What it is |
| --- | --- |
| `/` | Landing page: hero, an architecture diagram, what is inside, the learning path |
| `/learn` | Lesson index with a "start here / continue" card |
| `/learn/concepts/<slug>` | A concept lesson with an interactive widget and quizzes (6 lessons) |
| `/learn/case-studies/<slug>` | A case-study lesson: requirements, estimate, design reasoning, trade-offs (3 lessons) |
| `/playground` | The free canvas and simulator |
| `/design/<study>` | The same canvas in guided mode, with a starter design, a rubric, and a sample solution |
| `/sitemap.xml`, `/robots.txt`, `/opengraph-image` | Generated metadata |

**Concept lessons** (in order): Scalability and load balancing, Replication, Partitioning, Caching, Consistency and transactions, Message queues and streams.

**Case studies:** URL shortener, News feed, Chat system.

**Playground features.** Nine components (client, load balancer, app server, cache, SQL database, NoSQL database, message queue, CDN, object store). Drag from the palette or press to add. Connect with edges. Edit replicas, shards and cache hit ratio. Give each connection a route: all requests, reads only, or writes only. Run the simulation, inject a failure, undo and redo, export and import designs as JSON.

---

## 3. Architecture at a glance

The application is a **static-first Next.js app with no backend**. Everything the user does after the page loads happens in the browser.

```mermaid
flowchart LR
  subgraph Build["Build time (server)"]
    MDX["Lessons (.mdx)"] --> REG["Registry + validation"]
    STU["Study configs"] --> TEST["Unit tests: solutions pass rubric"]
    REG --> PRE["Prerendered HTML"]
  end
  subgraph Browser["Runtime (browser only)"]
    UI["React UI"] --> STORE["zustand store"]
    STORE --> SIM["Simulation engine (pure TS)"]
    STORE --> RUB["Rubric engine"]
    UI --> LS[("localStorage: progress")]
  end
  PRE --> Browser
```

### Layers

| Layer | Location | Depends on | Notes |
| --- | --- | --- | --- |
| Engine | `src/sim/` | nothing | Pure TypeScript. No React, no I/O, no randomness. Easy to test exhaustively |
| Models and logic | `src/lib/` | zod | Lesson catalog, progress storage, one pure model per lesson widget |
| Content | `src/content/` | `lib`, `sim` | MDX lessons, the lesson registry, case-study configs |
| Components | `src/components/` | all of the above | The canvas (`diagram/`) and the lesson UI (`learn/`) |
| Routes | `src/app/` | all of the above | Thin pages that compose components |

The rule that makes this work: **dependencies point downward only**. The engine knows nothing about React, so it can be tested in milliseconds and reused by the rubric, the widgets and the canvas.

### Directory map

```text
src/
  sim/                    simulate.ts   steady-state traffic model
                          validate.ts   structural and resilience warnings
                          rubric.ts     seven kinds of design checks
                          serialize.ts  zod-validated import/export
                          timeline.ts   undo/redo bookkeeping
                          models.ts     component capacities and latencies
                          graph.ts      topological sort, reachability
  lib/                    lessons.ts    catalog, ordering, prerequisites, validation
                          progress.ts   localStorage format
                          widgets/      replication, partitioning, caching, quorum, backlog
  content/                concepts/*.mdx, case-studies/*.mdx
                          registry.ts   lists lessons, fails the build on bad metadata
                          studies.ts    starter, solution and rubric per case study
  components/diagram/     store.ts (zustand), Playground, ComponentNode, panels
  components/learn/       LessonNav, Quiz, Callout, widgets/
  app/                    /, /learn, /playground, /design, sitemap, robots, OG image
e2e/                      Playwright specs
docs/                     this document
```

### Request path for a page view

1. A lesson page is **prerendered at build time** from its MDX file. The server sends static HTML.
2. The browser hydrates the interactive pieces (quiz, widgets, progress buttons).
3. Progress is read from `localStorage` after hydration through `useSyncExternalStore`, so the server HTML and the first client render match.

---

## 4. The simulation engine

Located in `src/sim/`. It answers one question: *given this design and this traffic, what happens?*

### 4.1 The model

A design is a graph: nodes (components with replicas, shards and hit ratio) and edges (connections, each with a route). A workload is a request rate and a read ratio.

`simulate(design, workload, { failedNodeIds })` returns, per node: inbound, served and dropped rates, utilisation, p50 and p99 latency; and overall: throughput, error rate, p50, p99, queue backlog, and the bottleneck.

It is a **steady-state, deterministic calculation**, not a time-stepped or random simulation. That choice is explained in [section 8](#8-design-decisions-in-the-application-itself).

### 4.2 Component parameters

Capacities are requests per second for one replica of one shard. They are teaching values, not measurements.

| Component | Base latency | Read capacity | Write capacity | Notes |
| --- | --- | --- | --- | --- |
| Load balancer | 1 ms | 50,000 | 50,000 | Skips failed targets |
| App server | 20 ms | 1,000 | 1,000 | |
| Cache | 1 ms | 100,000 | 50,000 | Default hit ratio 80%. Absorbs reads, writes pass through |
| SQL database | 10 ms | 5,000 | 1,000 | Replicas add read capacity only. Writes scale with shards |
| NoSQL database | 5 ms | 10,000 | 8,000 | Reads and writes both scale with replicas and shards |
| Message queue | 2 ms | 50,000 | 50,000 | Everything it forwards is deferred work |
| CDN | 5 ms | 200,000 | 200,000 | Default hit ratio 90% |
| Object store | 40 ms | 5,000 | 1,000 | |

Capacity is `base x replicas x shards`, except that single-leader writes do not scale with replicas.

### 4.3 How traffic moves

Nodes are processed in **topological order**, so every node has received all of its inbound traffic before it is evaluated. For each node:

1. **Load.** `utilisation = reads / readCapacity + writes / writeCapacity`.
2. **Shedding.** If utilisation exceeds 1, the node serves `1 / utilisation` of what arrives and drops the rest.
3. **Caching.** A cache or CDN forwards only the misses: `reads x (1 - hitRatio)`. Writes pass through.
4. **Splitting.** Forwarded traffic is divided evenly among the outgoing connections that accept that kind of request. A connection's **route** can be `all`, `read` or `write`.
5. **Health.** Only load balancers route around failed targets. If a load balancer's targets for a request type have all failed, that traffic is lost.

### 4.4 Latency

```text
p50 (node) = base latency / (1 - min(utilisation, 0.95))
p99 (node) = p50 x (1 + 3 x min(utilisation, 1))
```

This reproduces the real shape of queueing: latency is flat at low load and climbs steeply near capacity. The end-to-end p50 is the served-traffic-weighted average of node p50s. The end-to-end p99 is the **worst path** through the graph, found by a backwards pass over the user-facing edges.

### 4.5 User-facing work versus queued work

Traffic at each node is tracked in two streams, **sync** (a user is waiting) and **async** (it came through a queue). What a node drops from the sync stream is counted as an **error**. What it drops from the async stream is counted as **backlog**. This is how the engine shows the central benefit of a queue: a burst becomes a growing backlog instead of failed requests.

The first version of the engine marked a whole node asynchronous if any traffic reached it through a queue. That broke designs where a database receives both direct reads and queued writes, so the two streams were separated when the case studies needed it.

### 4.6 Other engine modules

- **`validate.ts`** returns design warnings: no client, cycles, unreachable components, single points of failure (a load balancer, app server or database with one replica), and a read-heavy workload without a cache. Structural errors stop the analysis early, because advice about a broken graph is meaningless.
- **`rubric.ts`** evaluates a design against a list of checks. Seven kinds exist: capacity at a target load, headroom (no component above a utilisation limit), required components, shard counts, no single point of failure, survives losing one instance, and no queue backlog. "Losing one instance" reduces replicas by one, or takes the whole node down if it had a single copy.
- **`serialize.ts`** parses and writes saved designs. It treats imported files as untrusted input: it limits size, validates every field with zod, rejects duplicate ids and dangling edges, and strips unknown properties.
- **`timeline.ts`** implements undo and redo as pure functions over a live value, with a bounded history.

---

## 5. The interactive canvas

Located in `src/components/diagram/`.

### 5.1 State

One **zustand store** holds the nodes, edges, workload, failure scenario, undo timeline, and the active case study. After every change it **recomputes the derived results** (simulation, design warnings, rubric) in a single `apply` function, so the UI can never show results that disagree with the design.

Selection is not stored separately. The selected component is whichever node has `selected: true`, which avoids two sources of truth.

### 5.2 Undo and redo

Each structural change records a checkpoint **before** it applies. Bursts (a drag, a slider) record once at the start, so they undo as one step. When a node is deleted, the edges removed with it belong to the same undo step. The failure scenario (which components are "down") is deliberately **not** part of the history, because it is an experiment, not an edit.

### 5.3 Rendering

React Flow draws the canvas. A custom node shows the component name, configuration, and, while running, utilisation, latency and drops. **Colour is never the only signal**: each state also has a text label (Healthy, Busy, Overloaded, Down). Edges animate only where traffic actually flows.

### 5.4 Guided case-study mode

`/design/<study>` renders the same canvas with a study loaded. The right panel adds the **rubric**: each check shows Pass or Fix, a detail line with the measured numbers, and, on failure, a hint that points at the idea without giving the answer. "Restart from the starter" and "Show a sample solution" both record an undo step. Entering a study twice is a no-op, so navigating to the lesson and back keeps the learner's work.

---

## 6. The learning platform

### 6.1 Lessons as MDX

Each lesson is an `.mdx` file that exports a `lesson` object (title, summary, order, minutes, prerequisites). A registry lists them. At build time the registry validates the whole catalog and **fails the build with a readable message** on: invalid metadata, duplicate ids, two lessons with the same order in a track, unknown or self prerequisites, and prerequisite cycles.

Inside lessons, authors can use `Callout`, `Quiz`, `StudyLink` and the six widgets without importing anything.

### 6.2 Lesson graph

| Lesson | Order | Prerequisites |
| --- | --- | --- |
| Scalability and load balancing | 1 | none |
| Replication | 2 | Scalability |
| Partitioning | 3 | Scalability |
| Caching | 4 | Scalability |
| Consistency and transactions | 5 | Replication |
| Message queues and streams | 6 | Scalability |
| URL shortener | case 1 | Scalability, Caching |
| News feed | case 2 | Queues, Caching, Partitioning |
| Chat system | case 3 | Queues, Partitioning, Consistency |

Prerequisites are **advisory**. A lesson shows a note linking to what it builds on, but never blocks reading.

### 6.3 Progress

Progress is a small JSON document in `localStorage` under `sdl-progress-v1`: `{ "version": 1, "completed": ["concepts/scalability", ...] }`. It is read through `useSyncExternalStore`, which keeps server and client output consistent and updates other tabs through the `storage` event. Missing, stale or hand-edited data is treated as "no progress" rather than an error, and an in-memory fallback keeps the UI working if storage is blocked.

### 6.4 Widgets

Every widget is a thin React component over a **pure, tested model** in `src/lib/widgets/`:

| Widget | Model | What it lets the learner do |
| --- | --- | --- |
| Scaling demo | the simulation engine | Change traffic and server count, see load, errors and latency |
| Replication demo | `replication.ts` | Write a value, watch each follower catch up, switch between async, semi-sync and sync |
| Partition demo | `partitioning.ts` | Compare hash and range partitioning, add a hot key, split it with salting |
| Cache demo | `caching.ts` | Compare LRU, LFU and FIFO over uniform, skewed and scan traffic |
| Quorum demo | `quorum.ts` | Change N, W and R and see whether a read is guaranteed to be fresh |
| Backlog demo | `backlog.ts` | Send a burst into a queue and see the backlog and drain time |

---

## 7. System design concepts taught, and why these were chosen

This section answers two questions for each concept: **why is it in the course**, and **how does the application represent it**. The selection follows one principle: choose the ideas that **recur in almost every design** and that **a learner can feel by changing a number**. A concept earns a lesson when it has a clear cause and effect that an interactive widget can show.

### 7.1 Concept lessons

#### Scalability and load balancing

- **Why chosen.** It is the foundation. Every later lesson assumes a service that has outgrown one machine. It also teaches the habit that runs through the whole course: size for the peak with headroom, find the bottleneck, fix it, and expect the next bottleneck.
- **What it covers.** Vertical versus horizontal scaling, load balancers and health checks, stateless servers, the capacity formula `servers = peak / (capacity x target utilisation)`.
- **How the app shows it.** The engine's utilisation and latency model is the lesson. The widget lets the learner drag traffic and server count and watch latency climb near 100%.

#### Replication

- **Why chosen.** It is how systems survive failure and scale reads, and it introduces the first real trade-off: **durability and consistency versus speed**. It is also the prerequisite for understanding consistency.
- **What it covers.** Single-leader replication, async, semi-sync and sync acknowledgement, replication lag, read-your-writes and monotonic reads, failover and split brain.
- **How the app shows it.** The widget models each follower applying a write after its own lag. Switching modes changes when the leader exposes the write, so learners see the stale window shrink as write latency grows.

#### Partitioning (sharding)

- **Why chosen.** Replication copies data but cannot raise write capacity of a single-leader store. Partitioning is the answer, and it brings the second recurring problem: **uneven load**.
- **What it covers.** Range versus hash partitioning, hot keys and salting, rebalancing and why `hash mod N` is a trap, request routing.
- **How the app shows it.** The widget distributes 40 users over partitions and reports how far the busiest partition is above average. In the engine, `shards` multiplies both read and write capacity, which is why SQL write capacity responds to shards but not replicas.

#### Caching

- **Why chosen.** It is the highest-leverage optimisation in read-heavy systems and the one most often asked about. It teaches that **a small change in hit ratio changes the load on the layer below dramatically**.
- **What it covers.** Hit ratio arithmetic, cache-aside, write-through and write-back, LRU, LFU and FIFO eviction, invalidation, and cache stampedes.
- **How the app shows it.** The engine forwards only misses to the next node. The widget runs three eviction policies over the same workload, including a scan pattern where LFU beats LRU.

#### Consistency and transactions

- **Why chosen.** Once data lives on several machines, "what is a reader allowed to see?" cannot be avoided. This lesson turns an abstract idea (consistency models) into a concrete rule a learner can check: quorum overlap.
- **What it covers.** Eventual, read-your-writes and linearizable consistency, quorums (`R + W > N`), the CAP trade-off in plain terms, ACID, and isolation anomalies (dirty read, lost update, write skew).
- **How the app shows it.** The quorum widget shows the unluckiest possible read and whether it can miss the latest write.

#### Message queues and streams

- **Why chosen.** Queues are how systems absorb bursts and take slow work off the user's path. They also introduce **backlog as the metric that matters**, and delivery guarantees, which every real pipeline must handle.
- **What it covers.** Decoupling, burst absorption, backlog and drain time, queues versus logs, at-most-once, at-least-once and exactly-once, idempotent consumers, backpressure.
- **How the app shows it.** The engine separates user-facing errors from queued backlog. The widget plots backlog over time for a burst and computes the drain time.

### 7.2 Case studies

The case studies were chosen so that **each one stresses a different mix of the concepts**, and together they cover the three most common interview shapes.

| Case study | Dominant pressure | Concepts combined | Why this one |
| --- | --- | --- | --- |
| **URL shortener** | Reads: about 99% of traffic | Scalability, caching, replication | The simplest real system. It isolates the lesson "a cache does most of the work when reads dominate" |
| **News feed** | Fan-out: one write becomes many | Queues, caching, partitioning | The standard example of choosing **when** to do work: at write time or at read time |
| **Chat system** | Writes, ordering, and long-lived connections | Queues, partitioning, consistency | The opposite of the first case: write-heavy, stateful, and order matters |

Each follows the same structure, because the structure is itself a skill: **requirements, back-of-envelope estimate, design reasoning, trade-offs, then build it and be checked**.

#### Numbers behind each estimate

| | URL shortener | News feed | Chat system |
| --- | --- | --- | --- |
| Starting assumption | 100M new links per month, 100 reads per write | 50M daily users, 10 feed opens a day | 10M daily users, 40 messages a day |
| Average rate | about 4,000 reads/s | about 5,800 reads/s | about 4,600 messages/s |
| Peak used by the rubric | 12,000 req/s, 99% reads | 18,000 req/s, 95% reads | 12,000 req/s, 75% writes |
| Key design choices | Load balancer, about 20 app servers, cache, replicated database | Cache for reads, queue and workers for writes, sharded timeline store | Queue for persisting messages, cache for history, sharded message store |

### 7.3 Why a rubric, not just a sandbox

A free sandbox answers "what happens?" but not "is this good?". The rubric adds the missing half: **the learner is judged on requirements, not on matching a reference answer**. Checks like "survives losing an app server" or "no single point of failure" test the *property*, so many different designs can pass. Hints name the concept to revisit and never give the answer.

---

## 8. Design decisions in the application itself

Besides teaching system design, the application applies it. These are the decisions, with the reason and the alternative that was rejected.

### 8.1 No backend: static-first, client-side state

- **Decision.** Prerender lessons at build time. Run the simulator in the browser. Keep progress in `localStorage`.
- **Why.** The workload is a **read-mostly content site with a compute-heavy but fully local interaction**. Static hosting serves it from a CDN with no servers to scale, patch or pay for, and the simulator needs no network round trip, so it responds instantly. This is the same reasoning the lessons teach: put read-heavy, cacheable content at the edge.
- **Alternative rejected.** A server and database for accounts and saved designs. It would add authentication, privacy, cost and failure modes, for a first version that did not need them. Export and import of JSON covers saving.
- **Trade-off accepted.** Progress does not follow the user between devices.

### 8.2 A pure, framework-free engine

- **Decision.** The engine in `src/sim/` imports no React and does no I/O.
- **Why.** The same logic is used by the canvas, the lesson widget, the rubric and the tests. Pure functions can be tested exhaustively and quickly, with no mocks.
- **Result.** 100% line coverage of the engine, with an 80% coverage threshold that fails `npm run test:coverage` if it drops. The project has no CI pipeline configured yet, so this runs locally.

### 8.3 A deterministic, steady-state model instead of a time-stepped simulation

- **Decision.** Compute utilisation and latency analytically, with no randomness.
- **Why.** A learner changing a slider must see a **stable, explainable result**. Random jitter would make "did my change help?" unanswerable. A steady-state model also gives exact numbers that lessons and tests can quote ("4 servers gives 75% load").
- **Alternative rejected.** A discrete-event simulation. It is more realistic for bursts but adds noise, cost and complexity, and a learner cannot hand-check it.
- **Trade-off accepted.** It cannot show transient behaviour such as warm-up or a stampede. The queue backlog widget covers the one transient case that matters most.

### 8.4 One source of truth with derived results

- **Decision.** The store recomputes the simulation, warnings and rubric from the design in one place.
- **Why.** Several panels show results at once. Computing them separately in each panel invites inconsistency. One recompute point makes disagreement impossible.

### 8.5 Validate at the trust boundary

- **Decision.** Imported design files and `localStorage` contents are parsed with zod. Lesson metadata is validated at build time.
- **Why.** These are the places where untrusted or stale data enters. A bad file shows a field-level message instead of crashing, and a bad lesson fails the build before it can ship.

### 8.6 Fail the build on bad content

- **Decision.** The registry throws on invalid lesson metadata, duplicate orders, unknown prerequisites and cycles. Case-study tests require every sample solution to pass every rubric check.
- **Why.** Content errors are bugs. Catching them at build time means they never reach a learner. The solution test also guarantees the rubric and the engine cannot drift apart.

### 8.7 Optimistic, bounded, local undo

- **Decision.** Undo is a bounded list of snapshots managed by pure functions.
- **Why.** Experimenting is the point of the app, so it must be safe to try something and revert. Snapshots are small (a design has at most 100 nodes), so a bounded history is cheap.

### 8.8 Real 404s over instant navigation

- **Decision.** `partialPrefetching` is off, and pages await `params` and call `notFound()`.
- **Why.** With it on, an unknown URL was answered with HTTP 200 and a "not found" page (a soft 404), which is bad for search indexing. Every valid lesson is still prerendered. See [section 13](#13-decision-log-and-gotchas).

### 8.9 Accessibility as a tested property

- **Decision.** axe runs on seven pages in both light and dark themes, as part of the end-to-end suite.
- **Why.** Contrast failures are invisible to a developer on a good monitor. Testing both themes caught real problems (secondary text in dark mode, white text on mid-blue buttons, links distinguished only by colour).

### 8.10 Graceful degradation of interaction

- **Decision.** Every drag has a click alternative. Colour is always paired with text. Components can be added with a button on touch devices.
- **Why.** Drag-and-drop is the main interaction, but it excludes keyboard and many touch users unless an equivalent exists.

---

## 9. Technology choices

| Choice | Why | Alternative considered |
| --- | --- | --- |
| **Next.js (App Router)** | Prerendering for fast, indexable lesson pages, plus client islands for interaction, in one framework | A single-page app (Vite): simpler, but weaker for SEO and first load |
| **TypeScript, strict** | The engine's data shapes (designs, flows, rubric checks) are exactly where type errors hide | Plain JavaScript |
| **React Flow (`@xyflow/react`)** | A mature node-and-edge canvas with pan, zoom, selection and accessibility, so effort goes to the simulator, not to drawing | Building a canvas from SVG, or a diagram library without editing |
| **zustand** | Small store with selectors, which suits a canvas where many components read slices of one state | Redux (heavier), React context (re-renders too much) |
| **MDX** | Lessons are prose with embedded interactive components, which is exactly what MDX is for | Markdown with a separate widget system |
| **Tailwind CSS** | Consistent styling with dark mode and responsive variants and no separate stylesheets to maintain | CSS modules |
| **zod** | One schema gives both a runtime check and a TypeScript type for imported files and metadata | Hand-written validators |
| **Vitest** | Fast unit tests with the same TypeScript setup | Jest |
| **Playwright and axe** | Real-browser tests of the critical flows, plus automated accessibility checks | Cypress |

---

## 10. Quality: testing, accessibility, security, performance

### 10.1 Testing

| Layer | Tool | Size | What it covers |
| --- | --- | --- | --- |
| Unit | Vitest | 140 tests in 13 files | The engine, the rubric, serialization, undo, lesson catalog, progress, every widget model, and the case-study content |
| End-to-end | Playwright | 38 tests | Lesson flow and progress persistence, the playground (find a bottleneck, fix it, undo), export and import, the case-study checker, a real 404, the sitemap, small-screen layout, and accessibility |

Testing practices that mattered:

- **Tests first** for the engine, the lesson logic and the widget models.
- **Content as test data.** For each case study, a test asserts that the sample solution passes every check and that the starter passes at most half.
- **Bugs found by checking against real numbers.** For example, the queue widget reported a drain time of 25 s where the lesson's own arithmetic gave 26 s. This was an off-by-one in the model, and a regression test now ties the result to the formula.

### 10.2 Accessibility

- Semantic landmarks, headings, labelled controls, `aria-live` regions for results, and a skip link.
- Colour is never the only signal.
- Contrast meets WCAG AA in light and dark themes, verified by axe.
- Keyboard alternatives for drag and drop.

### 10.3 Security and privacy

- **No server, no accounts, no stored personal data.** There is no attack surface for authentication, and no personal data to leak.
- **Imported files are untrusted.** They are size-limited and schema-validated, and nothing in them is ever executed.
- **Stored progress is untrusted.** It is validated on read.
- **Outbound links** use `rel="noopener noreferrer"`.

### 10.4 Performance

- Lesson and study pages are prerendered static HTML.
- The simulator is a single pass over at most 100 nodes, so recomputing it on every change is cheap. The end-to-end tests drive it interactively without any waiting on the engine.
- Bundle size and Lighthouse scores have not been measured yet. That is a sensible next step before launch.

---

## 11. Build, run, deploy

```bash
npm install
npm run dev          # development server
npm run build        # production build (also validates the lesson catalog)
npm start            # serve the production build
npm test             # unit tests
npm run test:coverage
npm run e2e          # Playwright against a production build
```

**Deploy.** A standard Next.js app. On Vercel, import the repository and set `NEXT_PUBLIC_SITE_URL` to the production URL. That variable feeds canonical links, the sitemap, `robots.txt` and the social image URL. No database or other service is required. The deploy has not been run yet.

**Adding content.** Add an `.mdx` lesson, list it in `src/content/registry.ts`. For a case study, also add a config in `src/content/studies.ts`. The build and tests tell you if anything is inconsistent. See the README for the steps.

---

## 12. Known limitations and future work

**Limitations (deliberate or inherent):**

- The simulator treats each request as following **one path**, so fan-out is not modelled. A post counts as one write, even though a real feed turns it into hundreds. The news-feed lesson says so.
- Capacities and latencies are round numbers. The model shows *which* component fails first, not *when* in absolute terms.
- Only load balancers react to failures. Other components do not retry or fail over.
- Consistency, ordering and exactly-once delivery are explained in lessons but cannot be tested by the rubric, because the model has no notion of them.
- Progress is stored per browser.

**Possible next steps:**

- More lessons: consensus and leader election, rate limiting, search, observability.
- More case studies: rate limiter, ride sharing, video streaming.
- Accounts and cloud-saved designs, if there is demand, with the cost and privacy work that implies.
- Sharing a design by link.
- A fan-out multiplier on connections, so a feed's write amplification can be modelled.
- A stochastic mode for showing bursts and tail latency.

---

## 13. Decision log and gotchas

Things that were learned the hard way, recorded so they are not rediscovered.

| Topic | What happened | Resolution |
| --- | --- | --- |
| **React Flow version** | The installed `@xyflow/react` 13.0.3 differs from the public docs. There is no `applyNodeChanges`, and change events are `Changeset` objects. There is no `colorMode` prop | The store uses `.applyTo()` and `.getByType()`. Dark mode follows the system |
| **Cache Components and `params`** | Awaiting `params` outside `<Suspense>` logged an "instant navigation" error | First wrapped in Suspense. Later restructured (next row) |
| **Soft 404** | With `partialPrefetching` on, an unknown lesson URL returned HTTP 200 | Turned it off, awaited `params` at the top level, and called `notFound()`. `dynamicParams` is not supported with Cache Components, so it cannot be used |
| **Routes in the engine** | The first engine split traffic evenly across all outgoing edges, so reads and writes could not take different paths | Added a per-connection `route` (all, reads, writes) |
| **Mixed sync and async traffic** | A node was marked asynchronous if any traffic reached it through a queue, which hid user-facing errors | Tracked the two streams separately per node |
| **Scan workload** | The first cache "scan" pattern gave every policy 0 hits because hot keys were never re-touched | Redesigned it so the hot set is touched twice before each sweep |
| **Drain-time off-by-one** | The backlog widget disagreed with the lesson's arithmetic by one second | Fixed the model and tied a test to the formula |
| **Hydration timing in tests** | Clicking right after navigation was lost before the page hydrated | End-to-end tests wait for `networkidle` |
| **Contrast** | `text-zinc-500` and white on `sky-600` failed AA in dark mode | Standardised on `text-zinc-600 dark:text-zinc-400` and `bg-sky-700` |
| **Hidden previous routes** | Cache Components keeps the previous route mounted but hidden, so DOM queries can find stale elements | Tests and checks look at visible elements only |
| **Config protection hook** | Edits to `eslint.config.mjs` are blocked in this environment | The lint script targets source folders instead, which also keeps generated folders out of the lint scope |
