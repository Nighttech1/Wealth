package ru.nighttech.wealth.sms;
import org.junit.Test;
import static org.junit.Assert.*;
public class ParserTest {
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
