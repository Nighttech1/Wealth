"""Monthly intended purchases and sales. Amounts are in rubles."""
import re
from datetime import date
from decimal import Decimal

from fastapi import HTTPException

from app.db import db_connection

USAGE = "Финплан ГГГГ-ММ [покупка|продажа СУММА НАЗВАНИЕ]. Сумма 0 убирает строку."


def command(owner, event_id, text):
    parts = text.split(maxsplit=3)
    if not parts or not re.fullmatch(r"20\d{2}-(0[1-9]|1[012])", parts[0]):
        raise HTTPException(422, USAGE)
    month = date.fromisoformat(parts[0] + "-01")
    with db_connection() as conn:
        if len(parts) > 1:
            if len(parts) != 4 or parts[1].lower() not in ("покупка", "продажа"):
                raise HTTPException(422, USAGE)
            if not re.fullmatch(r"\d{1,12}([.,]\d{1,2})?", parts[2]) or len(parts[3]) > 120:
                raise HTTPException(422, USAGE)
            side = parts[1].lower()
            amount = Decimal(parts[2].replace(",", "."))
            name, marker, account = parts[3].partition(" @счёт ")
            name = " ".join(name.split())
            if not name or marker and (side != "покупка" or not account.strip()):
                raise HTTPException(422, USAGE)
            key = name.casefold()
            receipt = "Финплан " + text
            saved = conn.execute("""INSERT INTO director_value_receipts VALUES (%s,%s,%s)
                ON CONFLICT DO NOTHING RETURNING event_id""", (owner,event_id,receipt)).fetchone()
            if not saved:
                prior = conn.execute("SELECT command FROM director_value_receipts WHERE user_id=%s AND event_id=%s",
                                     (owner,event_id)).fetchone()
                if prior[0] != receipt:
                    raise HTTPException(409, "Идентификатор команды уже использован.")
            elif amount:
                aid = order = None
                if marker:
                    account_name, linked, order_id = account.partition(" @заявка ")
                    matches = conn.execute("""SELECT account_id FROM tinvest_accounts
                        WHERE user_id=%s AND active AND lower(name)=lower(%s)""",
                        (owner, account_name.strip())).fetchall()
                    if len(matches)!=1 or linked and not order_id.strip():
                        raise HTTPException(422, "Укажи точное уникальное название счёта и проверь номер заявки.")
                    aid = matches[0][0]
                    order = order_id.strip() or None
                from psycopg.errors import UniqueViolation
                try:
                    conn.execute("""INSERT INTO wealth_monthly_trade_plan
                          (user_id,month,side,asset_key,name,amount,reserve_account,broker_order_id)
                        VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (user_id,month,side,asset_key)
                        DO UPDATE SET name=EXCLUDED.name, amount=EXCLUDED.amount,
                            reserve_account=CASE WHEN %s THEN EXCLUDED.reserve_account ELSE wealth_monthly_trade_plan.reserve_account END,
                            broker_order_id=CASE WHEN %s THEN EXCLUDED.broker_order_id ELSE wealth_monthly_trade_plan.broker_order_id END""",
                        (owner,month,side,key,name,amount,aid,order,bool(marker),bool(marker)))
                except UniqueViolation:
                    raise HTTPException(409, "Эта заявка уже связана с другой строкой плана.") from None
            else:
                conn.execute("DELETE FROM wealth_monthly_trade_plan WHERE user_id=%s AND month=%s AND side=%s AND asset_key=%s",
                             (owner,month,side,key))
        rows = conn.execute("""SELECT side,name,amount FROM wealth_monthly_trade_plan
            WHERE user_id=%s AND month=%s ORDER BY side,asset_key""", (owner,month)).fetchall()
    return {"reply": "Финплан " + parts[0] + "\n" + ("\n".join(f"{s} · {n} · {a} ₽" for s,n,a in rows) or "Пока пусто"),
            "items": [{"side":s,"name":n,"amount":float(a)} for s,n,a in rows]}
