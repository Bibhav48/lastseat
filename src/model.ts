export const strategies = {
  naive: {
    label: "Naive check",
    desc: "Read, then write without a guard.",
    detail:
      "Multiple buyers can see the seat as free. Each updates the row from that old decision, overwriting the previous owner. Each successful commit sends a confirmation.",
    sql: "SELECT owner FROM seats WHERE id = $1;\n-- If empty, wait for checkout, then\nUPDATE seats SET owner = $2 WHERE id = $1;",
  },
  lock: {
    label: "Row lock",
    desc: "One buyer checks out at a time.",
    detail:
      "SELECT FOR UPDATE locks this seat before checking it. The next buyer waits and then sees the committed owner. This keeps the lock through the checkout delay.",
    sql: "SELECT owner FROM seats\nWHERE id = $1 FOR UPDATE;\n-- If empty, finish checkout\nUPDATE seats SET owner = $2 WHERE id = $1;",
  },
  version: {
    label: "Optimistic locking",
    desc: "Reject a stale version at checkout.",
    detail:
      "Buyers read the same version. The first update advances it. A later update with an old version changes zero rows, so that buyer gets no confirmation.",
    sql: "UPDATE seats SET owner = $2,\n  version = version + 1\nWHERE id = $1 AND owner IS NULL\n  AND version = $3;",
  },
  atomic: {
    label: "Atomic update",
    desc: "Check and claim in one statement.",
    detail:
      "Each buyer waits the checkout delay, then issues one conditional update. PostgreSQL checks the availability condition again after a competing update. Only one buyer changes the row.",
    sql: "UPDATE seats SET owner = $2\nWHERE id = $1 AND owner IS NULL;",
  },
};
export type Method = keyof typeof strategies;
export const methods = Object.keys(strategies) as Method[];
export type Config = {
  strategy: Method;
  buyers: number;
  delay: number;
  drop: number;
};
export type Status = "confirmed" | "rejected" | "dropped";
export type Attempt = {
  buyer: number;
  start: number;
  acquired?: number;
  readSent?: number;
  read?: number;
  write?: number;
  end: number;
  status: Status;
};
export type Run = Config & {
  trace: Attempt[];
  owner: number;
  elapsed: number;
  confirmed: number;
  rejected: number;
  dropped: number;
  p50: number;
  p95: number;
  p99: number;
  rate: number;
  recorded: boolean;
};
export type Source = "checking" | "offline" | "live" | "local";
export const ms = (us: number) =>
  (us / 1000).toFixed(us < 100000 ? 2 : 1) + " ms";
export const id = (n: number) => "#" + String(n).padStart(3, "0");
export const fmt = (n: number) => n.toLocaleString("en-US");
export const stage = (a: Attempt, t: number) => {
  if (t >= a.end) return a.status;
  if (t < a.start) return "ready";
  if (a.write !== undefined && t >= a.write) return "writing";
  if (a.read !== undefined && t >= a.read)
    return a.write !== undefined ? "available" : "taken";
  if (a.readSent !== undefined && t >= a.readSent) return "reading";
  if (a.acquired !== undefined && t >= a.acquired) return "connected";
  return "queued";
};
export function summarize(run: Run, t: number) {
  let confirmed = 0,
    rejected = 0,
    dropped = 0;
  for (const a of run.trace)
    if (t >= a.end) {
      if (a.status === "confirmed") confirmed++;
      else if (a.status === "rejected") rejected++;
      else dropped++;
    }
  return {
    confirmed,
    rejected,
    dropped,
    pending: run.buyers - confirmed - rejected - dropped,
  };
}
export function same(a: Config, b: Config) {
  return a.buyers === b.buyers && a.delay === b.delay && a.drop === b.drop;
}
declare global {
  interface Window {
    lastSeatArchive?: Record<string, Run>;
  }
}
export async function loadRun(c: Config, recorded: boolean): Promise<Run> {
  const route = recorded
    ? `/traces/${c.strategy}-${c.buyers}.json`
    : "/api/run";
  const result = window.lastSeatArchive
    ? Response.json(window.lastSeatArchive[route])
    : await fetch(route, {
        method: recorded ? "GET" : "POST",
        headers: recorded ? {} : { "Content-Type": "application/json" },
        body: recorded ? undefined : JSON.stringify(c),
        signal: AbortSignal.timeout(25000),
      });
  if (!result.ok)
    throw new Error(
      result.status === 429
        ? "The lab is busy. Try again in a minute."
        : "The database is unavailable.",
    );
  const data: Run = await result.json();
  if (
    !same(data, c) ||
    data.strategy !== c.strategy ||
    data.trace?.length !== c.buyers
  )
    throw new Error("Trace settings do not match.");
  return { ...data, recorded };
}

// Prefer the final owner and a buyer that saw the same free row.
export function focusPair(r: Run) {
  const owner = r.trace.find((a) => a.buyer === r.owner);
  if (!owner) return [];
  const contenders = r.trace
    .filter((a) => a.buyer !== r.owner && a.status !== "dropped")
    .sort((a, b) => a.end - b.end);
  const other =
    contenders.find((a) => a.status === "confirmed") ??
    contenders.find((a) => a.write !== undefined) ??
    contenders[0];
  return other ? [owner, other].sort((a, b) => a.end - b.end) : [owner];
}
export function eventList(a: Attempt) {
  const events = [{ at: a.start, label: "Requested" }];
  if (a.read !== undefined)
    events.push({
      at: a.read,
      label: a.write !== undefined ? "Read free" : "Read taken",
    });
  if (a.write !== undefined) events.push({ at: a.write, label: "Sent update" });
  events.push({
    at: a.end,
    label: a.status === "confirmed" ? "Confirmed" : "Rejected",
  });
  return events;
}
