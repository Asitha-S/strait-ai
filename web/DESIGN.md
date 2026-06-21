# Design

Visual system for Strait AI — a credible-dark ops console. Source of truth for tokens
is [app/globals.css](app/globals.css) (`@theme`) and [lib/design/tokens.ts](lib/design/tokens.ts)
(deck.gl RGB tuples + ramps); a test (`__tests__/tokens-sync.test.ts`) keeps them in sync.
Established via `design-for-ai`; keep variants within this system (identity preservation).

## Theme

**Dark.** Physical scene: a BTP analyst reading incident severity on a desk monitor in
a dim ops room, plus a projected demo. The map is the centerpiece, and glowing
deck.gl hotspots read strongest over a dark basemap. Dark is chosen for the data, not
for "tools look cool dark."

Color strategy: **Restrained** — tinted-slate neutrals carry the surface; one cool
primary + one warm alert accent; the saturated color lives in the *data* (the map
scales), not the chrome.

## Color

Never pure `#000`/`#fff`; neutrals are blue-shifted near-black. All values Lab-checked
for monotonic lightness/chroma.

**Slate background scale (elevation 0→5):**
`--slate-0 #0a0e14` (canvas) · `-1 #10151d` (surface/panels) · `-2 #161c26` (raised) ·
`-3 #1d2531` (overlay) · `-4 #2a333f` (hairline borders) · `-5 #3a4555` (strong border/focus).

**Text:** `--text-primary #e7ecf2` (16.3:1) · `--text-secondary #8a97a8` (6.5:1) ·
`--text-muted #5a6472` (3.2:1 — low-confidence / disabled ONLY, never body).

**Accents (complementary pair):** `--accent-primary #3db7e8` (interactive, selected,
links; 8.4:1) + `-dim #1d6f96` · `--accent-alert #f2563d` (high-severity, urgent; 5.7:1)
+ `-dim #8a3326`. Accent = action / selection / state only, never decoration.

**Sequential — congestion intensity (low→high), 8 stops** `--seq-0..7`:
`#16202c → #163c49 → #0e5a66 → #0c7a78 → #1b9b73 → #6fae3d → #d9a53b → #f2563d`
(teal→amber→alert-red, YlOrRd-style). For burden & forecast-risk map layers.

**Diverging — severity-mix (under↔expected↔over), 7 stops** `--div-under-3..over-3`:
`#2e76a6 … #7a828f (neutral mid) … #f2563d`. Chroma rises away from the low-chroma midpoint.

**Low-confidence / insufficient-observation:** `--confidence-muted #3a4150`, fg
`#6b7585`, pattern opacity `0.45`. Always paired with a text label — never color alone.

## Typography

One-family-per-role product typography:
- **Inter** (`--font-sans`) — UI, labels, body, headings.
- **JetBrains Mono** (`--font-mono`) with tabular numerals (`font-feature-settings:"tnum"`)
  — all stat / KPI / data numbers.
Pairing is on a contrast axis (humanist sans + monospace), not two similar sans.

Fixed rem scale (product UIs view at consistent DPI; not fluid/clamp): `--text-xs 12px`
· `sm 14px` · `base 16px` · `lg 20px` · `xl 26px` · `2xl 34px` (KPI numbers) · `3xl 44px`
(hero stat). ≥25% delta between used steps.

## Components

Product vocabulary, consistent across the surface (default/hover/focus/active/disabled/
loading/error where interactive):
- **App shell:** header bar (KPI strip) · central map region · right-hand panel column.
- **Panels:** scorecard, validation, coverage/what-if, integrity badge — slate-1 surfaces,
  slate-4 hairlines. No nested cards; not everything is a card.
- **Integrity badge:** sober, muted; reads the live `gap_rank_correlation` — professional,
  not theatrical.
- Skeletons (not center spinners) for loading; empty states that teach.

## Layout

Structural responsiveness (collapse panel column / reflow), not fluid type. Vary spacing
for rhythm. Semantic z-index scale (map < panels < dropdown < modal < toast < tooltip).

## Motion

Conveys state, not decoration. Durations `--duration-micro 100ms` (press/hover) ·
`standard 300ms` (panel open, tab) · `complex 500ms` (transitions). Easing: `--ease-out-expo`
(entries) · `--ease-in-expo` (exits) · `--ease-in-out` (toggles). No bounce/elastic. Every
animation has a `prefers-reduced-motion` fallback (already global in globals.css).

## Absolute bans (project-specific)

No gamer-neon, no hero-metric template, no overclaiming visuals, no identical card grids,
no tracked-uppercase eyebrows, no decorative glassmorphism, no side-stripe borders.
