package ru.nighttech.wealth.sms;
import org.junit.Test;
import static org.junit.Assert.*;
public class ParserTest {
 @Test public void spend(){assertEquals(Long.valueOf(-123450),Parser.parse("Оплата 1 234,50 руб. Баланс 3000 руб."));}
 @Test public void income(){assertEquals(Long.valueOf(50000),Parser.parse("Карта *1234. Зачисление 500 ₽"));}
 @Test public void privateOrAmbiguous(){for(String s:new String[]{"Код 000000 для оплаты 100 ₽","Отказ. Покупка 10 ₽","Покупка 50 ₽ комиссия 5 ₽","Остаток 20 руб.","Оплата 20 USD"})assertNull(Parser.parse(s));}
 @Test public void sender(){assertEquals("vtb",Parser.bank("vtb"));assertNull(Parser.bank("FakeVTB"));}
}
