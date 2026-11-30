package ru.nighttech.wealth.sms;

import org.junit.Test;
import static org.junit.Assert.*;

public class CounterpartyTest {
    private void verify(String bank, String sms, long expectedAmount, String kind, String expectedName) {
        Long amount = Parser.inspect(bank,sms).amount;
        assertEquals(sms, Long.valueOf(expectedAmount), amount);
        Counterparty party = Counterparty.extract(bank,sms,amount);
        if (kind == null) assertNull(sms,party);
        else {
            assertNotNull(sms,party);
            assertEquals(sms,kind,party.kind);
            assertEquals(sms,expectedName,party.name);
        }
    }

    @Test public void fieldBoundariesLeaveCardBalanceCategoryAndTerminalOut() {
        verify("vtb","Оплата 250р Карта*1234 Лавка Севера Баланс 4000р 18:05",-25000,"merchant","Лавка Севера");
        verify("tbank","Покупка. Карта *1234. 359 RUB. VKUSVILL. Доступно 1 255 RUB",-35900,"merchant","VKUSVILL");
        for (String brand : new String[]{"OZON.RU","YA_EDA","SHOP 1234"})
            verify("tbank","Покупка 150 ₽. " + brand + ". Остаток 900 ₽",-15000,"merchant",brand);
        verify("tbank","Покупка в Яндекс Маркет на 350 ₽. Категория: Маркетплейсы",-35000,"merchant","Яндекс Маркет");
        verify("vtb","Оплата СБП 45 ₽ в 5ka. MCC 5411",-4500,"merchant","5ka");
        verify("tbank","Возврат 130 ₽. Магазин: Ромашка. Терминал 654321",13000,"merchant","Ромашка");
        verify("vtb","Оплата 30р Карта*8350 Магазин Баланс 110,55р 18:18",-3000,null,null);
        verify("vtb","Оплата СБП 800р Счет*7310 Прием платежей Баланс 140,55р 18:15",-80000,null,null);
    }

    @Test public void vtbBranchSuffixStaysWithTheMerchant() {
        for (String name : new String[]{"ТК Lenta-321", "TK Lenta-321", "ТК Лента-1324",
                                        "Север Маркет", "Q-SHOP", "Книжный магазин", "TEST SHOP1"}) {
            String body = "Оплата 73,21р Карта*1234 " + name.replace(' ', '\n') + " Баланс 900,00р";
            verify("vtb", body, -7321, "merchant", name);
        }
        for (String name : new String[]{"MARKET-12345", "MARKET *321", "MARKET 321", "PIN-321"}) {
            verify("vtb", "Оплата 75р Карта*1234 " + name + " Баланс 800р", -7500, null, null);
        }
    }

    @Test public void payeeOrPayerFollowsDirectionAndPreservesNames() {
        verify("vtb","Перевод 12500р Счет*7310\nАнна К. Баланс 8132.55р 23:43",-1250000,"person","Анна К.");
        verify("tbank","Перевод по СБП 700 ₽. Получатель: Мария Николаевна Р. Баланс 2300 ₽",-70000,"person","Мария Николаевна Р.");
        verify("tbank","Вам перевели 400 ₽. Отправитель: Андрей Петрович Б. Сообщение: За ужин",40000,"person","Андрей Петрович Б.");
        verify("vtb","Входящий перевод от Софья М. 9 000 руб. Карта*1234",900000,"person","Софья М.");
        verify("tbank","Зачисление 1500 руб. Отправитель: ООО Север. Остаток 2000 руб.",150000,"organization","ООО Север");
        verify("vtb","Зачисление 500 ₽. Отправитель: ООО «Лавка». Баланс 500 ₽",50000,"organization","ООО «Лавка»");
        verify("tbank","Перевод клиенту Оксана 960 ₽",-96000,"person","Оксана");
    }

    @Test public void unsafeOrUnspecifiedPartyIsLeftForReview() {
        for (String descriptor : new String[]{"Терминал 123456", "+7 900 555 0102", "1234 5678 9012 3456",
                                             "shop@example.org", "https://bank.example", "02:49", "неизвестный магазин"}) {
            verify("vtb","Покупка 350 ₽ " + descriptor + ". Баланс 2000 ₽",-35000,null,null);
        }
        verify("tbank","Вам перевели 100 ₽. Отправитель: +7 900 111 22 33",10000,null,null);
        assertNull(Parser.inspect("tbank","Перевод от +7 900 111 22 33 100 ₽").amount);
        assertNull(Parser.inspect("tbank","Перевод -100 ₽. Отправитель: Анна К.").amount);
        verify("vtb","Перевод клиенту 100 ₽. Комментарий: Иван Иванов",-10000,null,null);
        assertNull(Parser.inspect("tbank","Код: 123456. Перевод от Мария П. 100 ₽").amount);
        assertNull(Parser.inspect("vtb","Если вам перевели 200 ₽, обратитесь в банк").amount);
    }
}
