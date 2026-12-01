from uuid import UUID, uuid4

from psycopg.rows import dict_row

from app.config import settings
from app.db import db_connection


def get_or_create_default_user_id() -> UUID:
    """Личная версия без входа: один пользователь по DEV_USER_EMAIL."""
    email = settings.dev_user_email.lower()
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "SELECT id FROM public.users WHERE email = %s",
                (email,),
            )
            row = cur.fetchone()
            if row is None:
                uid = uuid4()
                cur.execute(
                    """
                    INSERT INTO public.users (id, email, display_name)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (email) DO NOTHING RETURNING id
                    """,
                    (uid, email, "Владелец"),
                )
                row = cur.fetchone()
                if row is None:
                    row = cur.execute("SELECT id FROM public.users WHERE email=%s",(email,)).fetchone()
            conn.commit()
    return row["id"]
