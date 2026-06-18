# ParkSense AI

AI-driven **parking-induced congestion intelligence** (Flipkart Gridlock hackathon).
Turns Bengaluru parking-violation data into a hotspot **Congestion Impact Score**, an
**explainable scorecard**, and a **prescriptive enforcement patrol plan**.

> Status: active development (2-day hackathon build). See [CLAUDE.md](CLAUDE.md) for the
> rules of the road and [docs/superpowers/specs/](docs/superpowers/specs/) for the full design.

## How it fits together

```
data/<csv>  ──python pipeline──▶  artifacts/*.json  ──Next.js (static)──▶  Vercel demo URL
 (gitignored)     (offline, ML)      (committed, small)      (the UI)
```

No live backend: the dataset is frozen, so all analytics + ML run **offline** and ship as JSON.

## Repo layout

| Path | What it is | Who owns it |
|---|---|---|
| `pipeline/` | Python: load → enrich → hotspots → forecast → priority → export | data/ML |
| `artifacts/` | Generated JSON the web app consumes (committed) | data/ML |
| `web/` | Next.js + Tailwind + shadcn + MapLibre/deck.gl dashboard | frontend |
| `docs/superpowers/` | Design spec + implementation plans | shared |

Frontend teammates can work **without the raw CSV** — they consume the committed `artifacts/*.json`.

## Setup

```bash
# 1. Python pipeline
pip install -r requirements.txt
# 2. Place the dataset (from organisers) here — it is gitignored, never committed:
#    data/jan to may police violation_anonymized791b166.csv
# 3. Generate artifacts:
python -m pipeline.run
# 4. Web app
cd web && npm install && npm run dev
```

## For contributors

- **Read [CLAUDE.md](CLAUDE.md) first** — it lists the dataset gotchas (no clearance-duration
  column, IST timezone, real date range is Nov 2023–Apr 2024) and locked decisions (static, no backend).
- All scoring weights/thresholds live in `pipeline/config.py` — change them there, not inline.
- Work on feature branches and open PRs against `main`; keep the raw CSV out of git.
- Run `python -m pytest -q` before pushing pipeline changes.
