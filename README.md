# Gym Manager

Management system for a gym business in Cameroon: members, subscriptions,
payments, offline check-in and daily sales.

- `CLAUDE.md`: the project brief (read this first)
- `SETUP.md`: tools, packages and accounts
- `TASKS.md`: who does what

## Backend: run it on your computer

You need Python 3.12 or newer.

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # Windows: copy .env.example .env
python manage.py migrate
python manage.py bootstrap_org --org "Fusion Fitness" --gym "Main gym" --city Douala \
    --owner-name "Demo Owner" --owner-phone 690000001 \
    --manager-name "Demo Manager" --manager-phone 690000002
python manage.py runserver
```

Then open:
- http://localhost:8000/api/v1/health: should say `"status": "ok"`
- http://localhost:8000/api/v1/docs: every endpoint, and you can try them. Log in with
  `POST /auth/login`, copy the `token`, click **Authorize** and paste it.

By default the database is a local SQLite file. To use PostgreSQL like production,
set `DATABASE_URL` in `backend/.env`.

## Tests

```bash
cd backend
python -m pytest
```

GitHub runs the same tests on PostgreSQL for every pull request (`.github/workflows/ci.yml`).
Do not merge a pull request with red tests.

## API basics (for the frontend)

- Base URL: `/api/v1/`
- Log in: `POST /auth/login` with `{"phone": "690000002", "pin": "2222"}`. Returns
  `{"token", "expires_at", "user"}`.
- Send the token on every other request: `Authorization: Bearer <token>`.
- A `401` means the token is missing or expired: send the user back to the login screen.
- Every error looks like `{"code": "...", "message": "...", "details": {...}}`. Show `message`
  to the user. Use `code` in code (it never changes, even when messages are translated).
- Money is in FCFA, always whole numbers. Times are in UTC; show them in Africa/Douala time.
