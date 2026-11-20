from uuid import UUID, uuid4

from fastapi import APIRouter
from psycopg.rows import dict_row

from app.api_models import LoginRequest, LoginResponse
from app.auth import create_access_token
from app.db import db_connection

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest) -> LoginResponse:
    email = body.email.strip().lower()
    with db_connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            cur.execute(
                "SELECT id, email, display_name FROM public.users WHERE email = %s",
                (email,),
            )
            row = cur.fetchone()
            if row is None:
                user_id = uuid4()
                cur.execute(
                    """
                    INSERT INTO public.users (id, email, display_name)
                    VALUES (%s, %s, %s)
                    RETURNING id, email, display_name
                    """,
                    (user_id, email, body.display_name),
                )
                row = cur.fetchone()
            elif body.display_name and not row.get("display_name"):
                cur.execute(
                    "UPDATE public.users SET display_name = %s WHERE id = %s",
                    (body.display_name, row["id"]),
                )
                row["display_name"] = body.display_name
        conn.commit()

    uid: UUID = row["id"]
    token = create_access_token(uid, row["email"])
    return LoginResponse(
        access_token=token,
        user_id=uid,
        email=row["email"],
        display_name=row.get("display_name"),
    )
