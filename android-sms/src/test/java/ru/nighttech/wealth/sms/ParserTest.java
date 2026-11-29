package ru.nighttech.wealth.sms;
import org.junit.Test;
import static org.junit.Assert.*;
public class ParserTest {
 @Test public void explicitBalances() {
    assertArrayEquals(new String[]{"1234","123450"},Parser.balance("МИР *1234 Оплата 5 ₽. Остаток: 1 234,50 руб."));
    assertNull(Parser.balance("Карта *1234 Оплата 5 ₽. Доступно 500 ₽"));
    assertNull(Parser.balance("Карта *1234 Покупка 5 ₽. Кредитный лимит 50 ₽. Баланс 500 ₽"));
    assertNull(Parser.balance("Оплата 5 ₽. Остаток 500 ₽"));
    assertNull(Parser.balance("С *1234 на *5678. Остаток 500 ₽"));
    assertEquals("gym",Parser.category("Оплата 800 ₽ фитнес-клуб",-80000));
 }
 @Test public void tbankVariants(){
    assertEquals("tbank",Parser.bank("Т-Банк"));
    assertEquals("tbank",Parser.bank("Т‑Банк"));
    assertNull(Parser.bank("Credit-Т-Банк"));
    assertEquals(Long.valueOf(-35000),Parser.parse("Платёж 350 ₽ по карте *1234. Баланс 2000 ₽"));
    assertEquals(Long.valueOf(50000),Parser.parse("Входящий перевод 500 RUB"));
    assertNull(Parser.parse("Код для подтверждения. Платёж 350 ₽"));
 }
 @Test public void dayReplayAndSalaryExamples(){
    assertEquals(Long.valueOf(-40000),Parser.parse("Оплата 400 ₽. Баланс 1 475 ₽"));
    assertEquals("7999",Parser.unknownMcc("Оплата 400 ₽ MCC 7999"));
    assertNull(Parser.unknownMcc("MCC 7999 MCC 5912"));
    assertEquals(Long.valueOf(2500000),Parser.parse("Зарплата 25 000 ₽. Остаток 28 000 ₽"));
    assertEquals("income-gip",Parser.category("Зарплата 25 000 ₽",2500000));
    assertNull(Parser.parse("Ожидается зарплата 25 000 ₽"));
 }
 @Test public void outgoingTransfersAndSafeDiagnostics() {
    assertEquals("vtb",Parser.bank("ВТБ"));
    assertNull(Parser.bank("ВТБ-поддержка"));
    for(String s:new String[]{"Вы перевели 100 ₽ по СБП","Перевод клиенту 100 руб.",
            "Перевод СБП: −100 RUB. Баланс 500 RUB"}) assertEquals(Long.valueOf(-10000),Parser.parse(s));
    assertEquals(Long.valueOf(10000),Parser.parse("Перевод СБП: +100 RUB"));
    assertNull(Parser.parse("Перевод СБП: 100 RUB"));
    assertNull(Parser.parse("Перевод клиенту 100 RUB, комиссия 10 RUB"));
    assertNull(Parser.parse("Код 123456. Перевод клиенту 100 RUB"));
    assertEquals("не определено направление операции",Parser.inspect("Перевод СБП 100 ₽").status);
    assertEquals(Long.valueOf(10000),Parser.parse("Вам перевели 100 ₽"));
 }
 @Test public void vtbBookedPersonTransfer() {
    String receipt="Перевод 12500р Счет*7310\nАнна К. Баланс 8132.55р 23:43";
    assertEquals(Long.valueOf(-1250000),Parser.inspect("vtb",receipt).amount);
    assertArrayEquals(new String[]{"7310","813255"},Parser.balance(receipt));
    assertEquals(Long.valueOf(-1250000),Parser.inspect("vtb",receipt.replace("12500р","12 500,00 ₽").replace("Счет","Счёт")).amount);
    assertNull(Parser.inspect("tbank",receipt).amount);
    assertNull(Parser.inspect("vtb","Перевод 12500р Счет*7310").amount);
    assertNull(Parser.inspect("vtb",receipt.replace("Анна К.","без направления")).amount);
    assertNull(Parser.inspect("vtb","Код подтверждения. "+receipt).amount);
    assertEquals(Long.valueOf(1250000),Parser.inspect("vtb",receipt.replace("Перевод ","Входящий перевод ")).amount);
 }
 @Test public void neighboringVtbReceiptsUseTransactionAmount() {
    assertEquals(Long.valueOf(1500),Parser.inspect("vtb",
        "Поступление кешбэка за покупки у партнеров 15р Счет*7310 Баланс 940,55р 18:10").amount);
    assertEquals(Long.valueOf(-80000),Parser.inspect("vtb",
        "Оплата СБП 800р Счет*7310 Прием платежей Баланс 140,55р 18:15").amount);
    assertEquals(Long.valueOf(-3000),Parser.inspect("vtb",
        "Оплата 30р Карта*8350 Магазин Баланс 110,55р 18:18").amount);
 }
 @Test public void spend(){assertEquals(Long.valueOf(-123450),Parser.parse("Оплата 1 234,50 руб. Баланс 3000 руб."));}
 @Test public void income(){assertEquals(Long.valueOf(50000),Parser.parse("Карта *1234. Зачисление 500 ₽"));}
 @Test public void privateOrAmbiguous(){for(String s:new String[]{"Код 000000 для оплаты 100 ₽","Отказ. Покупка 10 ₽","Покупка 50 ₽ комиссия 5 ₽","Остаток 20 руб.","Оплата 20 USD"})assertNull(Parser.parse(s));}
 @Test public void sender(){assertEquals("vtb",Parser.bank("vtb"));assertNull(Parser.bank("FakeVTB"));}
    @org.junit.Test public void budgetCategories() {
        org.junit.Assert.assertEquals("food",Parser.category("Оплата 350 ₽ MCC-код: 5411",-35000));
        org.junit.Assert.assertEquals(Long.valueOf(-35000),Parser.parse("Оплата 350 ₽ MCC-код: 5411"));
        org.junit.Assert.assertEquals("medicine",Parser.category("Покупка 350 ₽ APTEKA",-35000));
        org.junit.Assert.assertNull(Parser.category("Покупка 350 ₽ неизвестный магазин",-35000));
        org.junit.Assert.assertNull(Parser.category("покупка кафе аптека",-35000));
        org.junit.Assert.assertNull(Parser.category("Возврат в кафе",35000));
        org.junit.Assert.assertNull(Parser.parse("Код 123456 для покупки 350 ₽ MCC 5411"));
    }
}
