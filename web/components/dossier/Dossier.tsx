"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Hotspot } from "@/lib/types";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import TemperamentBadge from "./TemperamentBadge";

export interface DossierProps {
  hotspots: Hotspot[];
}

function pct(t: number): string {
  return `${Math.round(t * 100)}%`;
}

/* A labelled row inside the "Where" block. Hairline-separated, not a card. */
function WhereRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="shrink-0 text-xs text-text-secondary">{label}</span>
      <span className="text-right text-sm text-text-primary">{value}</span>
    </div>
  );
}

/* Copy-to-clipboard control for the lat/lng pair. */
function CoordRow({ lat, lng }: { lat: number; lng: number }) {
  const [copied, setCopied] = useState(false);
  const text = `${lat}, ${lng}`;

  function copy() {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  }

  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="shrink-0 text-xs text-text-secondary">Coordinates</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-sm tabular-nums text-text-primary">{text}</span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy coordinates"
          className="rounded-sm border border-slate-4 px-1.5 py-0.5 text-[10px] font-medium text-text-secondary transition-colors duration-100 ease-in-out hover:border-slate-5 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

/* Section wrapper: a quiet sentence-case label + body. No uppercase eyebrows,
   no nested card chrome — sections are separated by the parent's hairlines. */
function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 px-4 py-3">
      <h3 className="text-xs font-medium text-text-secondary">{label}</h3>
      {children}
    </section>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className="rounded-full border border-slate-4 bg-slate-2 px-2.5 py-1 text-xs text-text-primary"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}

/* 24-bar hour-of-day intensity strip — adapted from the old Scorecard DowChart
   (7 -> 24 bars). Hottest hour reads via height; the busiest window is named in
   prose below it so color is never the sole cue. */
function HourStrip({ values = [] }: { values?: number[] }) {
  if (values.length < 24) return null;
  const max = Math.max(...values, 1e-6);
  return (
    <div
      className="flex h-12 items-end gap-px"
      role="img"
      aria-label="Hourly violation intensity, midnight to 23:00"
    >
      {values.map((v, i) => {
        const peak = v >= max;
        return (
          <Tooltip key={i}>
            <TooltipTrigger
              className="flex h-full flex-1 items-end overflow-hidden rounded-[1px] bg-slate-3"
            >
              <div
                className={`w-full rounded-[1px] ${peak ? "bg-accent-primary" : "bg-accent-primary/45"}`}
                style={{ height: `${Math.max((v / max) * 100, 6)}%` }}
              />
            </TooltipTrigger>
            <TooltipContent side="top" align="center">
              {String(i).padStart(2, "0")}:00 — {v.toLocaleString()} violation{v === 1 ? "" : "s"}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* 7-bar day-of-week intensity strip — mirrors HourStrip. */
function DayStrip({ values = [] }: { values?: number[] }) {
  if (values.length < 7) return null;
  const max = Math.max(...values, 1e-6);
  return (
    <div role="img" aria-label="Violation count by day of week">
      <div className="flex h-10 items-end gap-px">
        {values.map((v, i) => {
          const peak = v >= max;
          return (
            <Tooltip key={i}>
              <TooltipTrigger className="flex h-full flex-1 items-end overflow-hidden rounded-[1px] bg-slate-3">
                <div
                  className={`w-full rounded-[1px] ${peak ? "bg-accent-primary" : "bg-accent-primary/45"}`}
                  style={{ height: `${Math.max((v / max) * 100, 6)}%` }}
                />
              </TooltipTrigger>
              <TooltipContent side="top" align="center">
                {DAYS[i]}: {v.toLocaleString()} violation{v === 1 ? "" : "s"}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      <div className="mt-1 flex gap-px">
        {DAYS.map((d) => (
          <span key={d} className="flex-1 text-center text-[10px] text-text-secondary">{d}</span>
        ))}
      </div>
    </div>
  );
}

const VEHICLE_PALETTE = [
  "bg-seq-3",
  "bg-seq-4",
  "bg-seq-5",
  "bg-seq-6",
  "bg-slate-5",
] as const;

/* Vehicle mix as proportional bars. The pipeline already emits the top types
   plus a single merged "OTHER" bucket, so we render it as-is (re-bucketing here
   would manufacture a second "other" row and a duplicate React key). */
function VehicleMix({ mix }: { mix: Hotspot["vehicle_mix"] }) {
  const rows = [...mix].sort((a, b) => b.count - a.count);
  const total = rows.reduce((sum, v) => sum + v.count, 0) || 1;

  return (
    <ul className="flex flex-col gap-1.5">
      {rows.map((v, i) => (
        <Tooltip key={`${v.type}-${i}`}>
          <TooltipTrigger className="flex items-center gap-2">
            <span className="w-16 shrink-0 truncate text-xs text-text-secondary">{v.type}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-3">
              <div
                className={`h-full rounded-full ${VEHICLE_PALETTE[i] ?? "bg-slate-5"}`}
                style={{ width: `${(v.count / total) * 100}%` }}
              />
            </div>
            <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums text-text-primary">
              {v.count.toLocaleString()}
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" align="center">
            {v.type}: {((v.count / total) * 100).toFixed(0)}% of vehicles
          </TooltipContent>
        </Tooltip>
      ))}
    </ul>
  );
}

/* Forecast sparkline — a thin filled trend, distinct from the bar treatments. */
function Sparkline({ values = [] }: { values?: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const w = 100;
  const h = 28;
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = i * step;
    const y = h - ((v - min) / span) * (h - 4) - 2;
    return [x, y] as const;
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${w},${h} L0,${h} Z`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="h-7 w-full"
      role="img"
      aria-label="Daily risk forecast trend for the coming week"
    >
      <path d={area} fill="var(--accent-primary)" fillOpacity={0.12} />
      <path d={line} fill="none" stroke="var(--accent-primary)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Detail dossier — docks over the right edge of the map when a hotspot is
 * selected and answers the six questions an officer asks about a place:
 * where, how bad, when, what, who, and what's next. Renders nothing when no
 * cell is selected. The impact score is a labelled inline stat, never a hero
 * number.
 */
export default function Dossier({ hotspots }: DossierProps) {
  const selectedCellId = useStore((s) => s.selectedCellId);
  const selectCell = useStore((s) => s.selectCell);

  if (!selectedCellId) return null;
  const hotspot = hotspots.find((h) => h.cell_id === selectedCellId);
  if (!hotspot) return null;

  const repeats = hotspot.repeat_offenders ?? [];

  return (
    <aside
      role="region"
      aria-label="Hotspot detail"
      className="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-full flex-col border-l border-slate-4 bg-slate-1 shadow-2xl shadow-black/40 motion-safe:animate-[dossier-in_300ms_cubic-bezier(0.16,1,0.3,1)]"
    >
      {/* Block 1 — Where (also the panel header / identity) */}
      <header className="flex items-start justify-between gap-3 border-b border-slate-4 px-4 py-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate text-lg font-semibold leading-tight text-text-primary">
            {hotspot.area}
          </h2>
          <p className="truncate text-sm text-text-secondary">{hotspot.address}</p>
        </div>
        <button
          type="button"
          onClick={() => selectCell(null)}
          aria-label="Close hotspot detail"
          className="-mr-1 shrink-0 rounded-md p-1 text-text-secondary transition-colors duration-100 ease-in-out hover:bg-slate-2 hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-primary"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="flex flex-1 flex-col divide-y divide-slate-4 overflow-y-auto">
        <TooltipProvider>
        <Block label="Location">
          <div className="flex flex-col">
            <WhereRow label="Nearest junction" value={hotspot.nearest_junction ?? "—"} />
            <WhereRow label="Police station" value={hotspot.police_station} />
            <CoordRow lat={hotspot.lat} lng={hotspot.lng} />
          </div>
          {hotspot.context_tags.length > 0 && (
            <div className="pt-1">
              <Chips items={hotspot.context_tags} />
            </div>
          )}
        </Block>

        {/* Block 2 — How bad / what kind. Impact is an inline labelled stat, not a hero number. */}
        <Block label="Congestion Impact">
          <div className="flex items-baseline gap-4">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-xl tabular-nums text-text-primary">
                {hotspot.cis_100.toFixed(0)}
              </span>
              <span className="text-xs text-text-secondary">/100</span>
            </div>
            <span className="self-center text-[10px] text-text-secondary">score</span>
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-xl tabular-nums text-text-primary">
                {hotspot.volume.toLocaleString()}
              </span>
              <span className="text-xs text-text-secondary">violations</span>
            </div>
          </div>
          <p className="text-sm text-text-secondary">{hotspot.dominant_pattern}</p>
        </Block>

        {/* Block 2b — Temperament: what KIND of problem (time-shape), and the action it implies.
            Two cells with the same impact above can land here with opposite prescriptions. */}
        {hotspot.temperament && (
          <Block label="Temperament">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <TemperamentBadge value={hotspot.temperament} />
                <span className="text-xs text-text-secondary">
                  active{" "}
                  <span className="font-mono tabular-nums text-text-primary">
                    {hotspot.active_weeks ?? 0}
                  </span>{" "}
                  wk · persistence{" "}
                  <span className="font-mono tabular-nums text-text-primary">
                    {pct(hotspot.persistence ?? 0)}
                  </span>
                </span>
              </div>
              {hotspot.prescription && (
                <p className="text-sm leading-snug text-text-secondary">{hotspot.prescription}</p>
              )}
            </div>
          </Block>
        )}

        {/* Block 3 — When */}
        <Block label="Time Patterns">
          <HourStrip values={hotspot.hour_profile} />
          <DayStrip values={hotspot.dow_counts} />
          <div className="flex items-center justify-between text-xs">
            <span className="text-text-secondary">
              Weekday violations{" "}
              <span className="font-mono tabular-nums text-text-primary">
                {hotspot.day_profile.weekday.toLocaleString()}
              </span>
            </span>
            <span className="text-text-secondary">
              Weekend violations{" "}
              <span className="font-mono tabular-nums text-text-primary">
                {hotspot.day_profile.weekend.toLocaleString()}
              </span>
            </span>
          </div>
          <p className="text-sm text-text-primary" title="The 2 hours with the most violations, and the single day with the highest count">
            Peak hours: {hotspot.best_window} &middot; Worst day: {hotspot.worst_day}
          </p>
        </Block>

        {/* Block 4 — What */}
        <Block label="Violation Types">
          <Chips items={hotspot.top_subtypes} />
          {hotspot.vehicle_mix.length > 0 && (
            <div className="pt-1">
              <VehicleMix mix={hotspot.vehicle_mix} />
            </div>
          )}
        </Block>

        {/* Block 5 — Who */}
        <Block label="Repeat Offenders">
          {repeats.length === 0 ? (
            <p className="text-sm text-text-secondary">No repeat offenders recorded here.</p>
          ) : (
            <ul className="flex flex-col">
              {repeats.slice(0, 5).map((o) => (
                <li key={o.vehicle_number} className="flex items-center justify-between gap-3 py-1">
                  <span className="font-mono text-sm text-text-primary">{o.vehicle_number}</span>
                  <span className="flex items-baseline gap-2 text-xs text-text-secondary">
                    {o.vehicle_type}
                    <span className="font-mono tabular-nums text-text-primary">
                      {o.count} violations
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Block>

        {/* Block 6 — Forecast */}
        <Block label="Risk Forecast">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-text-primary">
              <span className="font-mono tabular-nums">{pct(hotspot.risk_next_week)}</span> recurrence risk next week
            </span>
            {hotspot.anomaly_flag && (
              <span className="flex items-center gap-1.5 rounded-full border border-accent-alert/40 bg-accent-alert/10 px-2.5 py-1 text-xs font-medium text-accent-alert">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-alert" aria-hidden />
                Heating up
              </span>
            )}
          </div>
          <Sparkline values={hotspot.forecast_daily} />
        </Block>
        </TooltipProvider>
      </div>
    </aside>
  );
}
