# DAVRA — Architecture

## Stack

- **Backend:** FastAPI + SQLAlchemy 2 + Pydantic, PostgreSQL (Render), Telegram Bot API via webhook.
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4, Telegram Mini App SDK, deployed on Vercel.
- **Hosting:** Render web service `davra-api` (`backend/`), Render free Postgres, Vercel project `frontend`.

## Backend modules (`backend/app/`)

| Module | Responsibility |
| --- | --- |
| `main.py` | App wiring, CORS, routers, startup bootstrap + seed |
| `models.py` | Tables: `users`, `crews`, `memberships`, `challenges`, `questions`, `attempts`, `answers`, `reports`, `duels`, `xp_ledger` |
| `scoring.py` | Brain/Social scoring, level curve, `range_board`, `weekly_board`, `user_total_xp` (attempts + ledger) |
| `duel_ops.py` | Duel resolution, XP ledger `award_xp`, `resolve_due_duels` |
| `seasons.py` | Month bounds, season info, season board + rank delta vs previous month |
| `achievements.py` | User stats aggregation + achievement progress/unlock |
| `serializers.py` | Profile, public profile, crew, challenge serializers |
| `routers/*.py` | `auth`, `me`, `crews`, `challenges`, `attempts`, `leaderboard` (+ `/seasons/current`), `duels`, `users`, `reports`, `admin`, `bot_webhook` |
| `security.py` | Telegram `initData` HMAC validation, session tokens |
| `seed.py` | Daily Brain/Social challenge seeding, demo content |

## New API endpoints

- `POST /api/duels` — create duel for today's Brain Battle (`{opponent_id}`)
- `GET /api/duels` — `today`, `incoming`, `outgoing`, `active`, `history`, `stats`
- `GET /api/duels/{id}` — duel detail (participants only)
- `POST /api/duels/{id}/accept`, `POST /api/duels/{id}/decline` — opponent responds
- `GET /api/seasons/current` — season info, crew standings, rank deltas, `my_crew`
- `GET /api/users/search?q=` — find players by name/username (min 2 chars)
- `GET /api/users/{id}` — public profile with stats + achievements
- `GET /api/me` now includes `stats` and `achievements`

## Duel lifecycle

`pending → accepted → completed | expired` (or `pending → declined`).

Resolution runs lazily (`resolve_due_duels`) when a Brain attempt finishes, when duels/profile are read, and when duels are created. XP entries are keyed by `(user_id, reason, ref_type, ref_id)` with a unique constraint, so resolution is idempotent.

## XP model

- Attempt XP stays on `attempts.xp` (Brain speed scoring, Social).
- Bonus XP (duels and future rewards) lives in `xp_ledger`.
- `user_total_xp = SUM(attempts.xp) + SUM(xp_ledger.amount)`.

## Season model

Season = calendar month (server timezone `Asia/Tashkent`). `range_board(db, start, end)` reuses daily crew entries. `rank_delta = prev_rank - rank` using the previous month's final board; `null` for new crews.

## Anti-cheat & integrity

- Server-side answer validation and timing; too-fast finishes flagged.
- Duel scores are never stored separately — they read the participant's attempt XP, so no client can submit a score.
- One active duel per pair per day; invitation limit 10/day; unique ledger keys.

## Deploy

- Backend: Render auto-runs `python bootstrap_db.py && uvicorn app.main:app --host 0.0.0.0 --port $PORT`; new tables are created by SQLAlchemy `create_all` on startup (`bootstrap_db.py` ensures the logical DB exists).
- Frontend: `npm run build` → Vercel; `VITE_API_URL=https://davra-api.onrender.com`.
