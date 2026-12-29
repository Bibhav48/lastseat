import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Minus,
  Plus,
  RotateCcw,
  Scan,
  Ticket,
  X,
} from "lucide-react";
import { type Run, id, ms, summarize, fmt } from "./model";

function Sparks({ run, time }: { run: Run; time: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext("2d")!;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(c.clientWidth * ratio),
      h = Math.round(c.clientHeight * ratio);
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    ctx.clearRect(0, 0, w, h);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const a of run.trace) {
      if (a.status === "dropped" || time < a.start || time >= a.end) continue;
      const angle = a.buyer * 2.39996;
      const from = a.acquired ?? a.end;
      const p =
        time < from
          ? 1 - (0.27 * (time - a.start)) / Math.max(1, from - a.start)
          : 0.73 * (1 - (time - from) / Math.max(1, a.end - from));
      const dx = w * 0.65 * Math.cos(angle),
        dy = h * 0.86 * Math.sin(angle);
      const x = w * 0.5 + p * dx,
        y = h * 0.646 + p * dy;
      const tail = ctx.createLinearGradient(x, y, x + dx * 0.1, y + dy * 0.1);
      const active = time >= from;
      tail.addColorStop(0, active ? "#ffb470" : "#eeeeff75");
      tail.addColorStop(1, "transparent");
      ctx.lineWidth = ratio * (active ? 1.6 : 0.8);
      ctx.strokeStyle = tail;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * 0.1, y + dy * 0.1);
      ctx.stroke();
      ctx.fillStyle = active ? "#fff4c7" : "#ffffff8c";
      ctx.beginPath();
      ctx.arc(x, y, ratio * (active ? 2.2 : 1), 0, 2 * Math.PI);
      ctx.fill();
    }
  }, [run, time]);
  return <canvas ref={canvas} aria-hidden="true" className="sparks" />;
}

type Props = {
  run: Run | null;
  time: number;
  busy: boolean;
  reset: () => void;
};
export function Arena({ run, time, busy, reset }: Props) {
  const [zoom, setZoom] = useState(1),
    [large, setLarge] = useState(false);
  const counts = run ? summarize(run, time) : null,
    n = counts?.confirmed ?? 0;
  const done = !!run && time >= run.elapsed;
  const expanded = useRef<HTMLDialogElement>(null);
  function view(enlarged: boolean) {
    return (
      <div
        className={
          "arena " + (enlarged ? "large " : "") + (done ? "finish" : "")
        }
        aria-label="Section A, row 7, seat 14"
      >
        <div className="world" style={{ transform: `scale(${zoom})` }}>
          <img
            src="/arena.webp"
            alt="Concert hall with one bright orange seat in the center section"
            draggable="false"
          />
        </div>
        <div className="shade" />
        {run && !done && <Sparks time={time} run={run} />}
        <div className="hud">
          <div className="hud-tag">
            <i />
            {busy
              ? "Running transactions"
              : done
                ? "Sale complete"
                : run
                  ? run.recorded
                    ? "Recorded replay"
                    : "Transaction replay"
                  : "1 seat available"}
          </div>
          <button
            className="glass"
            aria-label={enlarged ? "Close expanded view" : "Expand arena"}
            title={enlarged ? "Close" : "Expand arena"}
            onClick={() =>
              enlarged ? expanded.current?.close() : setLarge(true)
            }
          >
            {enlarged ? <X /> : <Scan />}
          </button>
        </div>
        <div className={"pin " + (done ? "sold" : "")} aria-hidden="true">
          <i />
        </div>
        <div className="pointer">
          <div className="seat-tag">
            {done
              ? n > 1
                ? `${n} confirmations`
                : n === 1
                  ? "Sold to " + id(run.owner)
                  : "Unsold"
              : busy
                ? "Selling…"
                : run
                  ? ms(time)
                  : "Last seat"}
          </div>
          <span />
        </div>
        <div className="arena-foot">
          <div className="location">
            <Ticket />
            <span>Section A</span>
            <b />
            Row 07
            <b />
            Seat 14
          </div>
          <div className="zoom">
            <button
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, z - 0.5))}
              aria-label="Zoom out"
            >
              <Minus />
            </button>
            <button onClick={() => setZoom(1)} aria-label="Reset view">
              <Crosshair />
            </button>
            <button
              disabled={zoom >= 3}
              onClick={() => setZoom((z) => Math.min(3, z + 0.5))}
              aria-label="Zoom in"
            >
              <Plus />
            </button>
          </div>
        </div>
        {done && !enlarged && (
          <button
            className="reset glass"
            title="Clear result"
            aria-label="Clear result"
            onClick={reset}
          >
            <RotateCcw />
          </button>
        )}
        {run && !done && (
          <div className="queue">{fmt(counts!.pending)} pending</div>
        )}
      </div>
    );
  }
  useEffect(() => {
    if (large) expanded.current?.showModal();
  }, [large]);
  return (
    <>
      {view(false)}
      <dialog
        className="expanded"
        ref={expanded}
        onClose={() => setLarge(false)}
        aria-label="Expanded arena"
      >
        {large && view(true)}
      </dialog>
    </>
  );
}
