# Product

## Register

product

## Users

**Primary — Bengaluru Traffic Police (BTP) enforcement analysts.** At a desk,
planning where to deploy limited patrols. Their job: identify where parking
violations cause the most *congestion impact* (not just the most tickets), and
allocate enforcement accordingly — and they must be able to **trust the numbers**
enough to act on them.

**Secondary — hackathon judges.** A short (~3 minute) guided demo audience evaluating
the Flipkart Gridlock submission. They reward rigor, honesty, and an interface that
reads as a real, deployable tool.

## Product Purpose

Parking-induced-congestion intelligence built entirely from BTP enforcement data. It
turns 248k violation records into: a **validated impact-forecast model** (it forecasts
the held-out period's worst hotspots, AUC 0.82 vs 0.77 baseline), a **prescriptive ROI
view** (deploy K patrols → cover Y% of citywide congestion impact), an **explainable
hotspot scorecard**, and an **honest enforcement severity-mix** view. Success is a
credible, defensible decision tool that **never overclaims** — it states the boundary
of what enforcement-only data can prove (the streetlight effect) and treats that
integrity as a feature, not a footnote.

## Brand Personality

Credible · rigorous · restrained. A "credible-dark ops console" — confidence through
*evidence*, not flash. The voice is precise and quietly authoritative: it shows its
work, names its uncertainty, and lets real numbers carry the weight. Calm under a
3-minute demo; trustworthy on an analyst's desk.

## Anti-references

- Gamer-neon / crypto dashboards (glow for glow's sake).
- The SaaS hero-metric template (big gradient number + supporting stats).
- Any interface that **overclaims** — presenting inferred "hidden blind spots" as fact.
  The data-integrity guard exists precisely to refuse this.
- Generic "AI-made" slop: identical card grids, tracked-uppercase eyebrows on every
  section, decorative glassmorphism.

## Design Principles

- **Show the evidence, not just the score.** Every headline number is one click from
  its breakdown (severity composition, validation, the curve behind a claim).
- **Honesty is a feature.** State the data's limits in the UI (the integrity badge,
  the "insufficient observation" confidence layer, the roadmap). Refusing to overclaim
  is the differentiator.
- **The tool disappears into the task.** Earned familiarity (Linear / Stripe-grade
  trust); standard affordances, no invented controls, no gratuitous motion.
- **Restraint over spectacle.** One cool + one warm accent; drama comes from the data
  (the dark map, the glowing hotspots), not the chrome.
- **Lead with what's provable.** Validation and ROI front the narrative; the
  severity-mix is an honest secondary beat, never the headline.

## Accessibility & Inclusion

- WCAG-aware contrast (body text ≥ 4.5:1; low-confidence/disabled text is the only
  intentional exception and is never used for body copy).
- `prefers-reduced-motion` honored on every animation (crossfade / instant fallback).
- Color is never the sole signal: the sequential and diverging map scales are
  color-blind-conscious, and the confidence treatment pairs muted color with a text
  label, not hue alone.
