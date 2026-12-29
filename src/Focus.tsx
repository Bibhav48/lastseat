import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  ScanSearch,
} from "lucide-react";
import { useMemo } from "react";
import {
  type Run,
  focusPair,
  eventList,
  id,
  strategies,
  ms,
  type Attempt,
} from "./model";

function Lane({
  buyer,
  time,
  run,
  seek,
}: {
  buyer: Attempt;
  time: number;
  run: Run;
  seek: (t: number) => void;
}) {
  const completed = buyer.end <= time;
  const events = eventList(buyer);
  const active = events.findLast((e) => e.at <= time);
  return (
    <div className="lane">
      <div className="row">
        <b>Buyer {id(buyer.buyer)}</b>
        <span className={completed ? buyer.status : ""}>
          {active?.label ?? "Waiting"}
        </span>
      </div>
      <div className="track">
        <i
          style={{
            width: Math.min(100, (100 * buyer.end) / run.elapsed) + "%",
          }}
        />
        {buyer.read !== undefined && buyer.readSent !== undefined && (
          <i
            className="read-segment"
            style={{
              left: (100 * buyer.readSent) / run.elapsed + "%",
              width: (100 * (buyer.read - buyer.readSent)) / run.elapsed + "%",
            }}
          />
        )}
        {buyer.write !== undefined && (
          <i
            className="change-segment"
            style={{
              left: (100 * buyer.write) / run.elapsed + "%",
              width: (100 * (buyer.end - buyer.write)) / run.elapsed + "%",
            }}
          />
        )}
        <b style={{ left: (100 * time) / run.elapsed + "%" }} />
      </div>
      <div className="moments">
        {events.slice(1).map((e) => (
          <button
            key={e.label}
            onClick={() => seek(e.at)}
            className={e.at <= time ? "passed" : ""}
          >
            {e.label}
            <small>{ms(e.at)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
function explain(run: Run, pair: Attempt[]) {
  if (!run.confirmed)
    return "Every buyer dropped out before joining the queue.";
  if (pair.length < 2) return "Only one buyer attempted checkout.";
  if (run.confirmed > 1)
    return "Both buyers read “free” and got confirmations. Only the last buyer to write kept the seat.";
  if (run.strategy === "lock")
    return "The first buyer held a row lock. The next buyer read the seat only after it was taken.";
  if (run.strategy === "version" && pair.every((a) => a.write !== undefined))
    return "Both saw the same version. The first write changed it, so the stale update affected zero rows.";
  if (run.strategy === "atomic")
    return "Each update checks availability as it writes. Once the seat is taken, no other update can claim it.";
  return "Only one buyer saw the seat free in this run. Try a longer checkout delay to increase overlap.";
}
export function Focus({
  run,
  time,
  playing,
  seek,
  reset,
  play,
  again,
}: {
  run: Run;
  time: number;
  playing: boolean;
  seek: (v: number) => void;
  reset: () => void;
  play: () => void;
  again: () => void;
}) {
  const pair = useMemo(() => focusPair(run), [run]);
  const events = useMemo(
    () =>
      Array.from(
        new Set([
          0,
          ...pair.flatMap((a) => eventList(a).map((e) => e.at)),
          run.elapsed,
        ]),
      ).sort((a, b) => a - b),
    [pair, run],
  );
  const prev = events.findLast((e) => e < time),
    next = events.find((e) => e > time);
  const overlap =
    pair.length === 2 &&
    pair.every((a) => a.write !== undefined && a.read !== undefined)
      ? Math.max(...pair.map((a) => a.read!))
      : undefined;
  const done = time >= run.elapsed;
  return (
    <section className="panel focus">
      <div className="row">
        <h2>{run.recorded ? "Saved replay" : "Sale replay"}</h2>
        <button className="back" onClick={reset}>
          <ArrowLeft />
          Settings
        </button>
      </div>
      <div className="row focus-label">
        <span>{strategies[run.strategy].label}</span>
        <span>
          {ms(time)} / {ms(run.elapsed)}
        </span>
      </div>
      {pair.map((a) => (
        <Lane key={a.buyer} buyer={a} run={run} seek={seek} time={time} />
      ))}
      <div className="analysis">
        <div className="row">
          <strong>
            {done
              ? run.confirmed > 1
                ? `${run.confirmed} confirmations, one seat`
                : run.owner
                  ? "One confirmed booking"
                  : "No bookings"
              : "Inside the transaction"}
          </strong>
        </div>
        <p>{explain(run, pair)}</p>
        {overlap !== undefined && (
          <button onClick={() => seek(overlap)}>
            <ScanSearch />
            Jump to both reads
          </button>
        )}
      </div>
      <div className="transport">
        <button
          onClick={() => prev !== undefined && seek(prev)}
          disabled={prev === undefined}
          aria-label="Previous event"
        >
          <ChevronLeft />
        </button>
        <button onClick={play}>
          {playing ? (
            <>
              <Pause />
              Pause
            </>
          ) : done ? (
            <>
              <RotateCcw />
              Replay
            </>
          ) : (
            <>
              <Play />
              Resume
            </>
          )}
        </button>
        <button
          onClick={() => next !== undefined && seek(next)}
          disabled={next === undefined}
          aria-label="Next event"
        >
          <ChevronRight />
        </button>
      </div>
      <div className="row again">
        <button
          className="outline"
          onClick={again}
          aria-label="Run same sale again"
          title="Run same sale again"
        >
          <RotateCcw />
        </button>
        <button className="primary" onClick={reset}>
          New sale
          <ArrowRight />
        </button>
      </div>
    </section>
  );
}
