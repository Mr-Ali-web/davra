"""Create the application database on first boot when it is missing.

The Render workspace already holds one Postgres instance; DAVRA uses its own
logical database on that instance. The start command runs this script before
uvicorn, so a fresh database is created and then seeded by the app on startup.
"""

from __future__ import annotations

import os

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict


def _plain(url: str) -> str:
    return url.replace("postgresql+psycopg://", "postgresql://", 1)


def main() -> int:
    app_url = _plain(os.getenv("DATABASE_URL", "").strip())
    admin_url = _plain(os.getenv("DB_ADMIN_URL", "").strip())
    if not app_url:
        return 0
    dbname = conninfo_to_dict(app_url).get("dbname")
    if not dbname:
        return 0

    try:
        with psycopg.connect(app_url, connect_timeout=10) as conn:
            conn.execute("select 1")
        print(f"database {dbname} already exists")
        return 0
    except psycopg.OperationalError as exc:
        if getattr(exc, "sqlstate", None) != "3D000" and "does not exist" not in str(exc):
            raise

    if not admin_url:
        raise RuntimeError(
            f"database {dbname} does not exist and DB_ADMIN_URL is not set to create it"
        )
    with psycopg.connect(admin_url, autocommit=True, connect_timeout=10) as conn:
        exists = conn.execute(
            "select 1 from pg_database where datname = %s", (dbname,)
        ).fetchone()
        if not exists:
            conn.execute(sql.SQL("create database {}").format(sql.Identifier(dbname)))
            print(f"created database {dbname}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
