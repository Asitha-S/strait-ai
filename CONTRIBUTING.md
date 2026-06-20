# Contributing to ParkSense AI

- Read [CLAUDE.md](CLAUDE.md) first — it lists the dataset gotchas (no clearance-duration column, IST timezone, real date range is Nov 2023–Apr 2024) and locked decisions (static, no backend).
- All scoring weights/thresholds live in `pipeline/config.py` — change them there, not inline.
- Work on feature branches and open PRs against `main`; keep the raw CSV out of git.
- Run `python -m pytest -q` before pushing pipeline changes.
