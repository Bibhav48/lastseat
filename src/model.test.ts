import { test, expect } from "bun:test";
import {
  methods,
  stage,
  summarize,
  eventList,
  focusPair,
  type Run,
  ms,
  id,
  same,
} from "./model";
for (const strategy of methods)
  for (const buyers of [10, 50, 100, 1000]) {
    test(strategy + " × " + buyers, async () => {
      const r: Run = await Bun.file(
        "public/traces/" + strategy + "-" + buyers + ".json",
      ).json();
      expect(r.strategy).toBe(strategy);
      expect(same(r, { buyers, strategy, delay: 20, drop: 0 })).toBe(true);
      expect(r.trace.length).toBe(buyers);
      expect(r.trace[r.owner - 1].status).toBe("confirmed");
      expect(r.confirmed).toBeGreaterThanOrEqual(strategy === "naive" ? 2 : 1);
      if (strategy !== "naive") expect(r.confirmed).toBe(1);
      expect(summarize(r, r.elapsed)).toEqual({
        confirmed: r.confirmed,
        rejected: r.rejected,
        dropped: 0,
        pending: 0,
      });
      expect(summarize(r, 0).pending).toBe(buyers);
      expect(Math.max(...r.trace.map((a) => a.end))).toBe(r.elapsed);
      for (const [i, a] of r.trace.entries()) {
        expect(a.buyer).toBe(i + 1);
        const times = [
          a.start,
          a.acquired,
          a.readSent,
          a.read,
          a.write,
          a.end,
        ].filter((t) => t !== undefined);
        expect(times).toEqual([...times].sort((a, b) => a - b));
        expect(stage(a, r.elapsed)).toBe(a.status);
        expect(a.read === undefined).toBe(strategy === "atomic");
        expect(eventList(a).at(-1)?.at).toBe(a.end);
      }
      const pair = focusPair(r);
      expect(pair.length).toBe(2);
      expect(pair.some((a) => a.buyer === r.owner)).toBe(true);
      if (strategy === "naive")
        expect(pair.every((a) => a.status === "confirmed")).toBe(true);
    });
  }
test("event boundaries", () => {
  const a = {
    buyer: 5,
    start: 2,
    acquired: 3,
    readSent: 4,
    read: 5,
    write: 6,
    end: 7,
    status: "confirmed" as const,
  };
  expect([1, 2, 3, 4, 5, 6, 7].map((t) => stage(a, t))).toEqual([
    "ready",
    "queued",
    "connected",
    "reading",
    "available",
    "writing",
    "confirmed",
  ]);
  expect(ms(25120)).toBe("25.12 ms");
  expect(id(5)).toBe("#005");
  expect(id(1000)).toBe("#1000");
});
test("no buyers reach the database", () => {
  const r = {
    buyers: 1,
    owner: 0,
    trace: [{ buyer: 1, start: 2, end: 3, status: "dropped" }],
  } as Run;
  expect(focusPair(r)).toEqual([]);
  expect(summarize(r, 3)).toEqual({
    confirmed: 0,
    rejected: 0,
    dropped: 1,
    pending: 0,
  });
});
