"""Owner-only polling process. Tokens and private replies never enter logs."""
import logging
import os
import time
from uuid import NAMESPACE_URL, uuid5

import httpx


def main():
    token = os.environ["TELEGRAM_BOT_TOKEN"].strip()
    owner = int(os.environ["TELEGRAM_OWNER_ID"])
    key = os.environ["WEALTH_BOT_KEY"]
    if not token or owner <= 0 or len(key) < 32:
        raise SystemExit("Configure Telegram owner, token and Wealth password")
    history = []
    offset = None
    with httpx.Client(base_url=f"https://api.telegram.org/bot{token}/", timeout=60, proxy=os.getenv("WEALTH_TELEGRAM_PROXY") or None) as tg, \
         httpx.Client(base_url=os.getenv("WEALTH_INTERNAL_API","http://api:8000"), headers={"Authorization": "Bearer " + key}, timeout=55) as api:
        while True:
            try:
                batch = tg.post("getUpdates", json={"offset":offset, "timeout":30, "allowed_updates":["message"]})
                batch.raise_for_status()
                for update in batch.json()["result"]:
                    msg = update.get("message", {})
                    chat = msg.get("chat", {})
                    if chat.get("type") == "private" and chat.get("id") == owner and msg.get("from", {}).get("id") == owner:
                        text = msg.get("text", "")
                        reply = "Отправьте текстовую команду, например «Сводка»."
                        if text == "/lock":
                            res = api.post("/api/v1/session/lock")
                            reply = res.json()["reply"] if res.is_success else "Не удалось отозвать доступ."
                        elif text in {"/login", "/start login", "/password"}:
                            path = "/api/v1/session/setup" if text == "/password" else "/api/v1/session/ticket"
                            res = api.post(path)
                            reply = res.json()["reply"] if res.is_success else "Не удалось создать ссылку."
                        elif text:
                            event = uuid5(NAMESPACE_URL, f"wealth:telegram:{owner}:{msg['message_id']}")
                            res = api.post("/api/v1/director/message", json={"text":text, "event_id":str(event), "history":history})
                            if res.status_code >= 500:
                                reply = "Сервис временно недоступен. Проверьте список заявок перед повтором."
                            else:
                                data = res.json()
                                reply = str(data.get("reply") or data.get("detail") or "Ошибка запроса")
                                if res.is_success:
                                    history = (history + [{"role":"user","content":text[:3500]},
                                                          {"role":"assistant","content":reply[:3500]}])[-8:]
                        sent = tg.post("sendMessage", json={"chat_id":owner, "text":reply[:4096], "link_preview_options":{"is_disabled":True}})
                        sent.raise_for_status()
                    offset = update["update_id"] + 1
            except (httpx.HTTPError, ValueError, KeyError):
                logging.warning("Telegram or Wealth unavailable; retrying")
                time.sleep(5)


if __name__ == "__main__":
    main()
