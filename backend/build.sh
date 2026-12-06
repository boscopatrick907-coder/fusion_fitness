#!/usr/bin/env bash
# Render runs this on every deploy (see render.yaml). Any failing step stops
# the deploy, and the previous version keeps running.
set -o errexit -o nounset -o pipefail

pip install -r requirements.txt

# Refuse to deploy with unsafe production settings.
python manage.py check --deploy --fail-level WARNING

python manage.py collectstatic --no-input

# Database changes. Migrations are written so the old code still works with
# the new tables for the few seconds before the new version starts.
python manage.py migrate --no-input
python manage.py createcachetable   # login rate-limit counters (no-op if it exists)

# Go-live clean start (docs/RUNBOOK.md, "Clean start"): does nothing unless
# CLEAN_START_GYM is set in Render's environment, and runs only once per gym.
python manage.py clean_start --from-env

# Demo data for testing before go-live (docs/RUNBOOK.md): does nothing unless
# SEED_DEMO_GYM is set, refuses once the gym is live, runs once.
python manage.py seed_demo --from-env
