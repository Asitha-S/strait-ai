import { DIVERGING_HEX, SEQUENTIAL_HEX } from "@/lib/design/tokens";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col gap-10 px-8 py-12 md:px-16 md:py-20">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-accent-primary">
          Strait AI · Bengaluru BTP
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-text-primary">
          Parking-Induced Congestion Intelligence
        </h1>
        <p className="max-w-2xl text-base text-text-secondary">
          Hotspot Congestion Impact Score, explainable scorecards, and a
          prescriptive patrol plan — built from 298,450 violation records
          across Nov 2023 – Apr 2024.
        </p>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="rounded-lg border border-slate-4 bg-slate-1 p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
            Citywide Impact Score
          </p>
          <p className="mt-2 font-mono text-2xl text-text-primary">72.4</p>
        </article>
        <article className="rounded-lg border border-slate-4 bg-slate-1 p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
            Active Hotspots
          </p>
          <p className="mt-2 font-mono text-2xl text-text-primary">169</p>
        </article>
        <article className="rounded-lg border border-accent-alert/40 bg-slate-1 p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-text-secondary">
            High-Severity Junctions
          </p>
          <p className="mt-2 font-mono text-2xl text-accent-alert">14</p>
        </article>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium text-text-primary">
          Congestion intensity (sequential)
        </h2>
        <div className="flex h-8 w-full max-w-xl overflow-hidden rounded-md border border-slate-4">
          {SEQUENTIAL_HEX.map((hex) => (
            <div key={hex} className="flex-1" style={{ backgroundColor: hex }} />
          ))}
        </div>
        <div className="flex w-full max-w-xl justify-between text-xs text-text-muted">
          <span>low</span>
          <span>high</span>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium text-text-primary">
          Severity-mix (diverging)
        </h2>
        <div className="flex h-8 w-full max-w-xl overflow-hidden rounded-md border border-slate-4">
          {DIVERGING_HEX.map((hex) => (
            <div key={hex} className="flex-1" style={{ backgroundColor: hex }} />
          ))}
        </div>
        <div className="flex w-full max-w-xl justify-between text-xs text-text-muted">
          <span>under expected</span>
          <span>as expected</span>
          <span>over expected</span>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-text-primary">
          Insufficient observation
        </h2>
        <div
          className="h-8 w-full max-w-xl rounded-md border border-slate-4 bg-confidence-muted"
          aria-hidden
        />
        <p className="text-xs text-text-muted">
          Map cells below the minimum observation threshold render muted —
          paired with a label, never color alone.
        </p>
      </section>
    </main>
  );
}
