import { describe, expect, it } from "vitest";
import {
  assignPartitions,
  bloomAdd,
  bloomFalsePositiveRate,
  bloomFill,
  bloomHas,
  buildIndex,
  collisionProbability,
  compareIds,
  consumerLag,
  createBloom,
  generateSnowflakes,
  idleConsumers,
  makeSnowflake,
  optimalHashCount,
  parseSnowflake,
  postingList,
  rebalanceMoves,
  search,
  slidingCounts,
  tokenize,
  tumblingWindows,
} from "./data";

describe("snowflake ids", () => {
  const T = 1_700_000_000_000 + 5_000;

  it("packs and unpacks the three fields", () => {
    const id = makeSnowflake({ timestampMs: T, machineId: 17, sequence: 42 });
    expect(parseSnowflake(id)).toEqual({ timestampMs: T, machineId: 17, sequence: 42 });
  });

  it("rejects fields that do not fit their bits", () => {
    expect(() => makeSnowflake({ timestampMs: T, machineId: 1024, sequence: 0 })).toThrow(RangeError);
    expect(() => makeSnowflake({ timestampMs: T, machineId: 0, sequence: 4096 })).toThrow(RangeError);
    expect(() => makeSnowflake({ timestampMs: 1000, machineId: 0, sequence: 0 })).toThrow(RangeError);
  });

  it("orders ids by time first", () => {
    const early = makeSnowflake({ timestampMs: T, machineId: 900, sequence: 4000 });
    const late = makeSnowflake({ timestampMs: T + 1, machineId: 0, sequence: 0 });
    expect(compareIds(early, late)).toBe(-1);
    expect(compareIds(late, early)).toBe(1);
    expect(compareIds(early, early)).toBe(0);
  });

  it("a machine counts up within one millisecond, and machines never collide", () => {
    const ids = generateSnowflakes([
      { timestampMs: T, machineId: 1 },
      { timestampMs: T, machineId: 1 },
      { timestampMs: T, machineId: 2 },
      { timestampMs: T + 1, machineId: 1 },
    ]);
    expect(ids.map((x) => x.parts.sequence)).toEqual([0, 1, 0, 0]);
    expect(new Set(ids.map((x) => x.id)).size).toBe(4);
  });

  it("two physical nodes sharing a machine id produce duplicate ids", () => {
    const ids = generateSnowflakes([
      { timestampMs: T, machineId: 5, node: 1 },
      { timestampMs: T, machineId: 5, node: 2 },
    ]);
    expect(ids[0].id).toBe(ids[1].id);
  });

  it("waits for the next millisecond when a machine runs out of sequence numbers", () => {
    const burst = Array.from({ length: 4097 }, () => ({ timestampMs: T, machineId: 3 }));
    const ids = generateSnowflakes(burst);
    expect(ids[4095].parts).toMatchObject({ timestampMs: T, sequence: 4095 });
    expect(ids[4096].parts).toMatchObject({ timestampMs: T + 1, sequence: 0 });
  });

  it("estimates the chance of a random id collision", () => {
    expect(collisionProbability(122, 1e9)).toBeLessThan(1e-18);
    expect(collisionProbability(32, 100_000)).toBeCloseTo(0.688, 2);
    expect(collisionProbability(32, 1)).toBe(0);
  });
});

describe("bloom filters", () => {
  const m = 4000;
  const n = 400;
  const k = 7;
  const members = Array.from({ length: n }, (_, i) => `member-${i}`);
  const filled = members.reduce((f, item) => bloomAdd(f, item), createBloom(m, k));

  it("never forgets an item it has seen", () => {
    expect(members.every((item) => bloomHas(filled, item))).toBe(true);
  });

  it("does not change the original when adding", () => {
    const empty = createBloom(100, 3);
    bloomAdd(empty, "x");
    expect(bloomHas(empty, "x")).toBe(false);
    expect(bloomFill(empty)).toBe(0);
  });

  it("produces false positives close to the theory", () => {
    const trials = 20_000;
    const falsePositives = Array.from({ length: trials }, (_, i) => `stranger-${i}`).filter((s) => bloomHas(filled, s)).length;
    const observed = falsePositives / trials;
    const theory = bloomFalsePositiveRate(m, n, k);
    expect(theory).toBeCloseTo(0.0082, 3);
    expect(observed).toBeGreaterThan(theory / 3);
    expect(observed).toBeLessThan(theory * 3);
  });

  it("picks the best number of hash functions", () => {
    expect(optimalHashCount(4000, 400)).toBe(7);
    expect(optimalHashCount(10, 1000)).toBe(1);
    const best = bloomFalsePositiveRate(m, n, optimalHashCount(m, n));
    expect(best).toBeLessThan(bloomFalsePositiveRate(m, n, 1));
    expect(best).toBeLessThan(bloomFalsePositiveRate(m, n, 20));
  });

  it("fills up as items are added", () => {
    expect(bloomFill(filled)).toBeGreaterThan(0.3);
    expect(bloomFill(filled)).toBeLessThan(0.7);
  });
});

describe("search", () => {
  const docs = [
    "The cache makes reads fast",
    "A cache cache cache stores hot data",
    "Databases store data on disk",
    "Fast reads need an index",
  ];
  const index = buildIndex(docs);

  it("lowercases, strips punctuation and drops stop words", () => {
    expect(tokenize("The Quick, brown FOX!")).toEqual(["quick", "brown", "fox"]);
    expect(tokenize("")).toEqual([]);
  });

  it("lists the documents that contain a term", () => {
    expect(postingList(index, "cache")).toEqual([0, 1]);
    expect(postingList(index, "reads")).toEqual([0, 3]);
    expect(postingList(index, "missing")).toEqual([]);
  });

  it("requires every query term to match", () => {
    expect(search(index, "fast reads").map((h) => h.doc).sort()).toEqual([0, 3]);
    expect(search(index, "cache disk")).toEqual([]);
  });

  it("ranks a document that repeats the term higher", () => {
    const hits = search(index, "cache");
    expect(hits.map((h) => h.doc)).toEqual([1, 0]);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it("gives rarer terms more weight", () => {
    const rare = search(index, "disk")[0].score;
    const common = search(index, "data")[0].score;
    expect(rare).toBeGreaterThan(common);
  });

  it("returns nothing for an empty query", () => {
    expect(search(index, "the of")).toEqual([]);
  });
});

describe("stream windows", () => {
  const ev = (eventTime: number, value = 1) => ({ eventTime, arrivalTime: 0, value });
  // Arrival order: 1, 5, 12, then a straggler with event time 3, then 25.
  const events = [ev(1), ev(5), ev(12), ev(3), ev(25)];

  it("groups in-order events into tumbling windows", () => {
    const { windows, late } = tumblingWindows([ev(1), ev(5), ev(12)], 10, 0);
    expect(windows).toEqual([
      { start: 0, end: 10, count: 2, sum: 2 },
      { start: 10, end: 20, count: 1, sum: 1 },
    ]);
    expect(late).toEqual([]);
  });

  it("drops an out-of-order event once its window has closed", () => {
    const { windows, late } = tumblingWindows(events, 10, 0);
    expect(late).toHaveLength(1);
    expect(windows[0]).toMatchObject({ start: 0, count: 2 });
  });

  it("allowed lateness keeps the window open for stragglers", () => {
    const { windows, late } = tumblingWindows(events, 10, 5);
    expect(late).toEqual([]);
    expect(windows[0]).toMatchObject({ start: 0, count: 3 });
  });

  it("counts events in overlapping sliding windows", () => {
    const counts = slidingCounts([ev(1), ev(5), ev(12)], 10, 5);
    expect(counts.map((w) => [w.start, w.count])).toEqual([
      [0, 2],
      [5, 2],
      [10, 1],
    ]);
  });
});

describe("consumer groups", () => {
  it("spreads partitions across consumers", () => {
    expect(assignPartitions(6, 3)).toEqual([[0, 3], [1, 4], [2, 5]]);
  });

  it("leaves extra consumers idle", () => {
    const a = assignPartitions(4, 6);
    expect(idleConsumers(a)).toBe(2);
    expect(assignPartitions(4, 0)).toEqual([]);
  });

  it("counts the partitions that change owner when the group resizes", () => {
    expect(rebalanceMoves(assignPartitions(6, 3), assignPartitions(6, 4))).toBe(3);
    expect(rebalanceMoves(assignPartitions(6, 3), assignPartitions(6, 3))).toBe(0);
  });

  it("keeps lag at zero when consumers keep up", () => {
    const lag = consumerLag({ partitions: 4, consumers: 4, producePerPartition: 100, consumePerConsumer: 150, seconds: 30 });
    expect(lag).toEqual([0, 0, 0, 0]);
  });

  it("lets lag grow when there are too few consumers", () => {
    const lag = consumerLag({ partitions: 4, consumers: 2, producePerPartition: 100, consumePerConsumer: 150, seconds: 10 });
    // Each consumer splits 150 between two partitions: 75 per partition against 100 produced.
    expect(lag.every((l) => l === 250)).toBe(true);
  });

  it("does not help to add consumers beyond the partition count", () => {
    const at = (consumers: number) => consumerLag({ partitions: 2, consumers, producePerPartition: 200, consumePerConsumer: 100, seconds: 10 });
    expect(at(4)).toEqual(at(2));
  });
});
