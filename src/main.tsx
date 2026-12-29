import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CircleHelp,
  Clock3,
  GitBranch,
  History,
  LoaderCircle,
  LockKeyhole,
  MousePointerClick,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  Zap,
  RotateCcw,
  ChartNoAxesColumn,
  ChevronRight,
} from "lucide-react";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import { Focus } from "./Focus";
import { Arena } from "./Arena";
import { Comparison, Explanation, Replay } from "./Replay";
import {
  type Method,
  type Source,
  type Run,
  type Config,
  strategies,
  methods,
  fmt,
  loadRun,
} from "./model";
import { cue } from "./sound";

const icons = [MousePointerClick, LockKeyhole, GitBranch, Zap];
const defaults: Config = { strategy: "naive", buyers: 100, delay: 20, drop: 0 };

function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={wide ? "wide" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <div className="row">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Help({ strategy }: { strategy: Method }) {
  const [method, setMethod] = useState(strategy);
  return (
    <div className="help">
      <p>
        Can 100 people buy the same ticket? Start with a naive check, then run
        the same sale with a guard in place.
      </p>
      <ol>
        <li>
          <b>One row, one seat.</b> A Go process releases all buyers together.
          Each participating buyer uses a separate transaction against a fresh
          row, with up to 12 database connections at once.
        </li>
        <li>
          <b>Watch the replay.</b> Each bar is a buyer. The arena slows the
          measured timestamps down to a few seconds. The moving dots illustrate
          requests. Open the trace for exact events.
        </li>
        <li>
          <b>Count confirmations.</b> Only one owner fits in the row. With the
          naive check, a later write can replace a buyer who already received a
          confirmation.
        </li>
      </ol>
      <label className="select">
        Explore the SQL
        <select
          value={method}
          onChange={(e) => setMethod(e.target.value as Method)}
        >
          {methods.map((k) => (
            <option key={k} value={k}>
              {strategies[k].label}
            </option>
          ))}
        </select>
      </label>
      <Explanation method={method} />
      <p className="hint">
        Latency starts when a buyer begins and includes time waiting for a
        connection. Throughput counts completed attempts per second, excluding
        dropouts. A read timestamp includes any row-lock wait. These are
        end-to-end observations, not standalone lock timings.
      </p>
    </div>
  );
}

function App() {
  const [config, setConfig] = useState(defaults);
  const [run, setRun] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>([]);
  const [source, setSource] = useState<Source>("checking");
  const [recordOnly, setRecordOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [sound, setSound] = useState(false);
  const [modal, setModal] = useState<
    "help" | "history" | "settings" | "compare" | null
  >(null);
  const [draft, setDraft] = useState(defaults);
  const [draftRecorded, setDraftRecorded] = useState(false);
  const [batch, setBatch] = useState<Run[]>([]);
  const soundRef = useRef(sound);
  const frame = useRef(0);
  const arenaTop = useRef<HTMLDivElement>(null);
  const recorded =
    recordOnly ||
    source === "offline" ||
    (source !== "local" && config.buyers === 1000);
  const time = run ? Math.round(run.elapsed * progress) : 0;
  useEffect(() => {
    if (window.lastSeatArchive) {
      setSource("offline");
      return;
    }
    fetch("/api/run", { signal: AbortSignal.timeout(4500) })
      .then((r) => r.json())
      .then((r) =>
        setSource(!r.configured ? "offline" : r.local ? "local" : "live"),
      )
      .catch(() => setSource("offline"));
  }, []);
  useEffect(() => {
    if (!playing || !run) return;
    let prev = performance.now(),
      handle = 0;
    const tick = (now: number) => {
      frame.current = Math.min(
        1,
        frame.current + (Math.max(0, now - prev) * speed) / 5600,
      );
      prev = now;
      setProgress(frame.current);
      if (frame.current < 1) handle = requestAnimationFrame(tick);
      else {
        setPlaying(false);
        if (soundRef.current) cue(run.confirmed === 1);
      }
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [playing, run, speed]);
  function move(p: number) {
    frame.current = p;
    setProgress(p);
  }
  function reset() {
    setPlaying(false);
    move(0);
    setRun(null);
    setMessage("");
  }
  function change(p: Partial<Config>) {
    reset();
    const next = { ...config, ...p };
    if (next.buyers === 1000 && source !== "local") {
      next.delay = 20;
      next.drop = 0;
    }
    setConfig(next);
  }
  function show(r: Run) {
    setRecordOnly(
      r.recorded &&
        source !== "offline" &&
        !(r.buyers === 1000 && source !== "local"),
    );
    setRun(r);
    setConfig({
      strategy: r.strategy,
      buyers: r.buyers,
      delay: r.delay,
      drop: r.drop,
    });
    setModal(null);
    move(0);
    setSpeed(1);
    setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) move(1);
    if (
      window.innerWidth <= 850 ||
      arenaTop.current!.getBoundingClientRect().top < 0
    )
      arenaTop.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }
  async function start(all = false, fromDisk = recorded) {
    if (busy) return;
    reset();
    setBusy(true);
    if (sound) cue();
    if (!all && window.innerWidth <= 850)
      arenaTop.current?.scrollIntoView({ block: "start" });
    try {
      const results: Run[] = [];
      for (const strategy of all ? methods : [config.strategy]) {
        const r = await loadRun({ ...config, strategy }, fromDisk);
        results.push(r);
      }
      setHistory((old) => [...results, ...old].slice(0, 32));
      if (all) {
        setBatch(results);
        setModal("compare");
      } else show(results[0]);
    } catch (e) {
      setMessage(
        fromDisk
          ? "The recording could not load. Check your connection."
          : e instanceof Error && e.message.startsWith("The lab")
            ? e.message
            : "Live run unavailable. Retry or use a saved trace.",
      );
    } finally {
      setBusy(false);
    }
  }
  const baseSettings = config.delay === 20 && config.drop === 0;
  const locked = busy || source === "checking";
  const openSettings = () => {
    setDraftRecorded(recorded);
    setDraft(config);
    setModal("settings");
  };
  const play = () => {
    if (run && time >= run.elapsed) {
      move(0);
      setPlaying(true);
    } else setPlaying(!playing);
  };
  const seek = (v: number) => {
    if (run) {
      setPlaying(false);
      move(v / run.elapsed);
    }
  };
  return (
    <>
      <header className="top">
        <div className="wrap nav">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            LastSeat
          </div>
          <div className="nav-actions">
            <span
              className={"status " + (recorded ? "off" : "")}
              title={
                recorded
                  ? "Saved PostgreSQL experiments"
                  : source === "local"
                    ? "Local PostgreSQL · 12 connection pool"
                    : "PostgreSQL experiments"
              }
            >
              <i />
              {source === "checking"
                ? "Connecting"
                : recorded
                  ? "Recorded mode"
                  : "PostgreSQL"}
            </span>
            <button
              className="icon"
              aria-label={sound ? "Mute sound" : "Enable sound"}
              title={sound ? "Mute sound" : "Enable sound"}
              onClick={() => {
                soundRef.current = !sound;
                if (!sound) cue();
                setSound(!sound);
              }}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            <button className="how" onClick={() => setModal("help")}>
              <CircleHelp />
              How it works
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="intro">
          <div>
            <h1>
              One seat. <em>{fmt(config.buyers)} buyers.</em>
            </h1>
            <p>
              Race for the last ticket and see which strategy prevents double
              booking.
            </p>
          </div>
          <button
            className="outline"
            aria-label="Run history"
            onClick={() => setModal("history")}
            disabled={busy}
          >
            <History />
            Run history{history.length > 0 && <span>{history.length}</span>}
          </button>
        </div>
        <div className="board" ref={arenaTop}>
          <Arena run={run} time={time} busy={busy} reset={reset} />
          {run ? (
            <Focus
              run={run}
              time={time}
              playing={playing}
              seek={seek}
              play={play}
              reset={reset}
              again={() => start(false, run.recorded)}
            />
          ) : (
            <section className="panel settings">
              <div className="row">
                <h2>Sale settings</h2>
                <button
                  className="icon adjust"
                  disabled={locked}
                  onClick={openSettings}
                  title="Advanced settings"
                  aria-label="Advanced settings"
                >
                  <SlidersHorizontal />
                  {(!baseSettings || recordOnly) && <i />}
                </button>
              </div>
              <fieldset disabled={locked}>
                <legend>Concurrent buyers</legend>
                <div className="counts">
                  {[10, 50, 100, 1000].map((n) => (
                    <button
                      key={n}
                      aria-pressed={n === config.buyers}
                      onClick={() => change({ buyers: n })}
                    >
                      {fmt(n)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset disabled={locked}>
                <legend>Reservation strategy</legend>
                <div className="strategies">
                  {methods.map((k, i) => {
                    const picked = config.strategy === k,
                      Icon = icons[i];
                    return (
                      <button
                        key={k}
                        aria-pressed={picked}
                        onClick={() => change({ strategy: k })}
                      >
                        <Icon />
                        <span>
                          {strategies[k].label}
                          <small>{strategies[k].desc}</small>
                        </span>
                        <i>{picked && <Check />}</i>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {recorded && (
                <div className="notice">
                  {config.buyers === 1000 && source === "live"
                    ? "1,000 buyers uses a saved run."
                    : "Using a saved PostgreSQL run."}{" "}
                  20 ms delay · no dropouts.
                </div>
              )}
              {!baseSettings && !recorded && (
                <div className="notice">
                  {config.delay} ms delay · {config.drop}% drop probability
                </div>
              )}
              <button
                className="primary"
                onClick={() => start()}
                disabled={locked}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    Running sale…
                  </>
                ) : recorded ? (
                  <>
                    <RotateCcw />
                    Play recorded sale
                  </>
                ) : (
                  <>
                    Start sale
                    <ArrowRight />
                  </>
                )}
              </button>
              {message && (
                <div className="error" role="alert">
                  {message}
                  {!recorded && (
                    <button
                      onClick={() => {
                        setRecordOnly(true);
                        change({ delay: 20, drop: 0 });
                      }}
                    >
                      Use recorded mode
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
        <Replay
          key={run ? history.indexOf(run) : -1}
          config={config}
          run={run}
          time={time}
          playing={playing}
          speed={speed}
          busy={locked}
          setSpeed={setSpeed}
          compare={() => start(true)}
          onPlay={play}
          seek={seek}
        />
        <footer>
          <a className="portfolio-link" href="https://www.bibhavadhikari.com.np/">
            Bibhav’s portfolio <ArrowUpRight aria-hidden="true" />
          </a>
          <button onClick={() => setModal("help")}>
            <BookOpen />
            Under the hood <ChevronRight />
          </button>
        </footer>
      </main>
      {modal && (
        <Modal
          title={
            {
              help: "How it works",
              settings: "Advanced settings",
              history: "Run history",
              compare: "Strategy comparison",
            }[modal]
          }
          close={() => setModal(null)}
          wide={modal === "history" || modal === "compare"}
        >
          {modal === "help" && <Help strategy={config.strategy} />}
          {modal === "history" && (
            <>
              {!history.length ? (
                <div className="empty">
                  <Clock3 />
                  <h3>No runs yet</h3>
                  <p>
                    Start a sale to save its replay here. The last 32 runs stay
                    in this tab until you reload.
                  </p>
                </div>
              ) : (
                <Comparison history={history} onSelect={show} />
              )}
            </>
          )}
          {modal === "compare" && (
            <>
              <div className="compare-head">
                <ChartNoAxesColumn /> {fmt(config.buyers)} buyers ·{" "}
                {config.delay} ms delay · {config.drop}% drop probability
              </div>
              <Comparison history={batch} onSelect={show} chart />
            </>
          )}
          {modal === "settings" && (
            <div className="options">
              <label className="filter">
                <input
                  type="checkbox"
                  checked={draftRecorded}
                  disabled={
                    source === "offline" ||
                    (draft.buyers === 1000 && source !== "local")
                  }
                  onChange={(e) => {
                    setDraftRecorded(e.target.checked);
                    setDraft({ ...draft, delay: 20, drop: 0 });
                  }}
                />
                Use recorded PostgreSQL runs
              </label>
              <p className="hint">
                {draftRecorded
                  ? "Recordings use 20 ms checkout with all buyers participating."
                  : "Run live queries or explore saved traces without connecting to the database."}
              </p>
              <fieldset disabled={draftRecorded}>
                <label>
                  Checkout delay <b>{draft.delay} ms</b>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={draft.delay}
                    onChange={(e) =>
                      setDraft({ ...draft, delay: +e.target.value })
                    }
                  />
                </label>
                <p>
                  Wait before attempting a write. With a row lock this holds the
                  lock open. Atomic updates wait before checking availability.
                </p>
                <label>
                  Drop probability <b>{draft.drop}%</b>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={5}
                    value={draft.drop}
                    onChange={(e) =>
                      setDraft({ ...draft, drop: +e.target.value })
                    }
                  />
                </label>
                <p>
                  Chance that each buyer abandons before joining the database
                  queue.
                </p>
              </fieldset>
              <div className="row">
                <button
                  onClick={() => setDraft({ ...draft, delay: 20, drop: 0 })}
                >
                  Reset defaults
                </button>
                <button
                  className="primary"
                  onClick={() => {
                    setRecordOnly(
                      draftRecorded &&
                        source !== "offline" &&
                        !(draft.buyers === 1000 && source !== "local"),
                    );
                    change(draft);
                    setModal(null);
                  }}
                >
                  Apply settings
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
