import { useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChartNoAxesColumn,
  Pause,
  Play,
  RotateCcw,
  Code2,
} from "lucide-react";
import {
  type Attempt,
  type Run,
  type Config,
  type Method,
  id,
  ms,
  fmt,
  stage,
  strategies,
  summarize,
  same,
} from "./model";

export function Outcome({ run }: { run: Run }) {
  const extra = Math.max(0, run.confirmed - 1);
  return (
    <div className={"outcome " + (extra ? "bad" : "")} role="status">
      <strong>
        {extra
          ? `Oversold by ${extra}`
          : run.confirmed
            ? "One seat, one winner"
            : "No sale"}
      </strong>
      <span>
        {extra
          ? `${run.confirmed} buyers got a confirmation. Only ${id(run.owner)} kept the seat.`
          : run.confirmed
            ? `Buyer ${id(run.owner)} got the seat. No duplicate confirmations.`
            : "All buyers abandoned checkout."}
      </span>
    </div>
  );
}

export function Comparison({
  history,
  onSelect,
  chart = false,
}: {
  history: Run[];
  onSelect: (run: Run) => void;
  chart?: boolean;
}) {
  const [metric, setMetric] = useState<"elapsed" | "confirmed" | "p95">(
    "confirmed",
  );
  const [chosen, setChosen] = useState<Run | null>(null);
  const list = chosen
    ? history.filter((r) => same(chosen, r) && chosen.recorded === r.recorded)
    : history;
  if (!list.length)
    return <p className="hint">Start a sale to compare runs.</p>;
  return (
    <div className="comparisons">
      <p>Each row is one measured run. Select a strategy to replay it.</p>
      {chart ? (
        <div className="compare-grid">
          <div className="chart-title">
            <h3>Compare by</h3>
            <select
              aria-label="Metric"
              value={metric}
              onChange={(e) => setMetric(e.target.value as typeof metric)}
            >
              <option value="confirmed">Confirmations</option>
              <option value="elapsed">Total time</option>
              <option value="p95">P95 latency</option>
            </select>
          </div>
          {history.map((r) => (
            <button
              key={r.strategy}
              onClick={() => onSelect(r)}
              className={r.confirmed > 1 ? "oversold" : ""}
            >
              <span>
                {strategies[r.strategy].label}
                <small>
                  {r.confirmed > 1
                    ? "Oversold by " + (r.confirmed - 1)
                    : r.confirmed
                      ? "One winner"
                      : "No sale"}
                </small>
              </span>
              <i>
                <i
                  style={{
                    display: r[metric] === 0 ? "none" : "block",
                    width:
                      (100 * r[metric]) /
                        Math.max(1, ...history.map((a) => a[metric])) +
                      "%",
                  }}
                />
              </i>
              <b>{metric === "confirmed" ? r.confirmed : ms(r[metric])}</b>
            </button>
          ))}
        </div>
      ) : (
        <label className="filter">
          <input
            type="checkbox"
            checked={!!chosen}
            onChange={(e) => setChosen(e.target.checked ? history[0] : null)}
          />{" "}
          Match the latest run’s buyer count, delay, drop rate and source
        </label>
      )}
      <div className="scrolltable">
        <table>
          <thead>
            <tr>
              <th>Strategy</th>
              <th>Buyers</th>
              <th>Delay</th>
              <th>Drop</th>
              <th>Confirmed</th>
              <th>P95</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i}>
                <td>
                  <button onClick={() => onSelect(r)}>
                    {strategies[r.strategy].label}{" "}
                    <small>{r.recorded ? "Recorded" : "Live run"}</small>
                  </button>
                </td>
                <td>{fmt(r.buyers)}</td>
                <td>{r.delay} ms</td>
                <td>{r.drop}%</td>
                <td className={r.confirmed > 1 ? "orange" : "green"}>
                  {r.confirmed}
                </td>
                <td>{ms(r.p95)}</td>
                <td>{ms(r.elapsed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        The atomic strategy waits before testing the seat. Other strategies skip
        the checkout delay when they read a taken seat. Timings include
        connection queues and the checkout delay. Compare repeated runs under
        the same conditions. A single run isn’t a speed ranking.
      </p>
    </div>
  );
}
export function Explanation({ method }: { method: Method }) {
  const m = strategies[method];
  return (
    <div className="explain">
      <h3>{m.label}</h3>
      <p>{m.detail}</p>
      <pre>{m.sql}</pre>
      <p className="hint">
        Simplified SQL. Each attempt runs inside a PostgreSQL transaction at
        Read Committed isolation.
      </p>
    </div>
  );
}

function Details({
  run,
  t,
  seek,
}: {
  run: Run;
  t: number;
  seek: (t: number) => void;
}) {
  const [page, setPage] = useState(0),
    [only, setOnly] = useState(false);
  const data = run.trace
    .filter((a) => !only || a.status === "confirmed")
    .sort((a, b) => a.end - b.end || a.buyer - b.buyer);
  const pages = Math.ceil(data.length / 10);
  const cell = (v?: number) =>
    v === undefined ? (
      "—"
    ) : (
      <button
        onClick={() => seek(v)}
        title="Jump to this event"
        className={v > t ? "future" : ""}
      >
        {ms(v)}
      </button>
    );
  return (
    <div className="trace">
      <div className="trace-head">
        <h3>Buyer trace</h3>
        <label className="filter">
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => {
              setPage(0);
              setOnly(e.target.checked);
            }}
          />{" "}
          Confirmations only
        </label>
      </div>
      <div className="scrolltable">
        <table>
          <thead>
            <tr>
              <th>Buyer</th>
              <th>Connection</th>
              <th>Read</th>
              {run.strategy === "lock" && <th>Locking read</th>}
              <th>Write sent</th>
              <th>Finished</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(page * 10, page * 10 + 10).map((a) => (
              <tr key={a.buyer}>
                <td>
                  {id(a.buyer)}
                  {a.buyer === run.owner && t >= run.elapsed ? " · owner" : ""}
                </td>
                <td>{cell(a.acquired)}</td>
                <td>{cell(a.read)}</td>
                {run.strategy === "lock" && (
                  <td>
                    {a.readSent !== undefined && a.read !== undefined
                      ? ms(a.read - a.readSent)
                      : "—"}
                  </td>
                )}
                <td>{cell(a.write)}</td>
                <td>{cell(a.end)}</td>
                <td className={stage(a, t)}>{stage(a, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <span>
          Click a timestamp to inspect it. Times start at the release of all
          buyers.{" "}
          {run.strategy === "lock" &&
            "Locking read is a duration including query time, network and lock waits."}
        </span>
        {pages > 1 && (
          <div>
            <button
              aria-label="Previous buyers"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            {page + 1} / {pages}
            <button
              aria-label="Next buyers"
              disabled={page >= pages - 1}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type Props = {
  config: Config;
  run: Run | null;
  time: number;
  playing: boolean;
  speed: number;
  onPlay: () => void;
  setSpeed: (n: number) => void;
  seek: (v: number) => void;
  compare: () => void;
  busy: boolean;
};
const segments = (items: Attempt[], t: number) => items.map((a) => stage(a, t));
export function Replay({
  config,
  run,
  time,
  playing,
  speed,
  onPlay,
  setSpeed,
  seek,
  compare,
  busy,
}: Props) {
  const c = run ?? config,
    n = c.buyers;
  const counts = run
    ? summarize(run, time)
    : { confirmed: 0, rejected: 0, dropped: 0, pending: n };
  const cells = run
    ? segments(run.trace, time)
    : Array<string>(n).fill("ready");
  const [details, setDetails] = useState(false);
  const finished = run && time >= run.elapsed;
  return (
    <section className="panel activity">
      <div className="row">
        <h2>
          <Activity />
          Buyer activity
        </h2>
        <div className="key">
          {[
            ["Pending", counts.pending],
            ["Confirmed", counts.confirmed],
            ["Rejected", counts.rejected],
            ...(c.drop ? [["Dropped", counts.dropped]] : []),
          ].map(([label, num]) => (
            <span key={label} className={"key-" + label}>
              <i />
              {label} <b>{fmt(+num)}</b>
            </span>
          ))}
        </div>
      </div>
      <div className={"cells n" + n} aria-label={n + " buyers in this sale"}>
        {cells.map((s, i) => (
          <span key={i} className={s} title={id(i + 1) + " · " + s} />
        ))}
      </div>
      {!run ? (
        <div className="waiting">
          {busy ? "Waiting for PostgreSQL…" : "Each bar represents one buyer."}
          <button className="link" onClick={compare} disabled={busy}>
            <ChartNoAxesColumn />
            Compare strategies
          </button>
        </div>
      ) : (
        <>
          <div className="player">
            <button
              className="play"
              aria-label={playing ? "Pause" : finished ? "Replay" : "Play"}
              onClick={onPlay}
            >
              {playing ? <Pause /> : finished ? <RotateCcw /> : <Play />}
            </button>
            <span>{ms(time)}</span>
            <input
              aria-label="Transaction replay"
              type="range"
              min={0}
              max={run.elapsed}
              value={time}
              step={1}
              onChange={(e) => seek(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right,var(--accent) ${(100 * time) / run.elapsed}%,#383a40 0)`,
              }}
            />
            <span>{ms(run.elapsed)}</span>
            <button
              className="speed"
              title="Change replay speed"
              onClick={() =>
                setSpeed(
                  speed === 1
                    ? 2
                    : speed === 2
                      ? 0.25
                      : speed === 0.25
                        ? 0.5
                        : 1,
                )
              }
            >
              {speed}×
            </button>
          </div>
          <div className="run-info">
            {run.recorded ? "Recorded PostgreSQL run" : "PostgreSQL run"} ·{" "}
            {strategies[run.strategy].label} · {fmt(n)} buyers · {run.delay} ms
            delay · {run.drop}% drop · Slowed replay
          </div>
          {finished && <Outcome run={run} />}
          <div className="stats">
            {[
              ["Duration", ms(run.elapsed)],
              ["Throughput", fmt(run.rate) + "/s"],
              ["Median", ms(run.p50)],
              ["P95", ms(run.p95)],
              ["P99", ms(run.p99)],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <div className="row actions">
            <button
              aria-expanded={details}
              onClick={() => setDetails(!details)}
            >
              <Code2 />
              Inspect transactions{" "}
              <ChevronDown className={details ? "flip" : ""} />
            </button>
            <button className="link" onClick={compare} disabled={busy}>
              <ChartNoAxesColumn />
              Compare strategies
            </button>
          </div>
          {details && (
            <>
              <Details run={run} t={time} seek={seek} />
              <Explanation method={run.strategy} />
            </>
          )}
        </>
      )}
    </section>
  );
}
