package ru.nighttech.wealth.sms;

import java.util.Locale;
import java.math.BigDecimal;
import java.util.regex.*;

final class Parser {
    static final String[] SENDERS={"VTB","VTB24","VTB-Bank","T-Bank","TBank","Tinkoff","TinkoffBank"};
    private static final Pattern CREDIT=Pattern.compile("пополнени[ея]|зачислен[оаие]|поступлени[ея]|поступил[оиа]|возврат");
    private static final Pattern DEBIT=Pattern.compile("покупка|оплата|списани[ея]|списано|снятие");
    private static final Pattern MONEY=Pattern.compile("(?<![\\d.,])([0-9]{1,3}(?: [0-9]{3})+|[0-9]+)([.,][0-9]{2})?\\s*(?:₽|руб(?:лей|ля|ль)?\\.?|р\\.|р\\b|rub\\b|rur\\b)");
    private static final Pattern IGNORE=Pattern.compile("код|пароль|подтверд|отказ|отклон|недостаточ|заявк|попытк|запрос|отмен|не выполн|не провед|неуспеш|не прош|не соверш|otp|password|code");
    private static final Pattern MCC = Pattern.compile("(?iu)\\b(?:mcc|мсс)(?:[-\\s]+код)?\\s*[:=#-]?\\s*(\\d{4})\\b");
    private static final Pattern[] LABELS = {
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:супермаркеты?|продукты|продуктовые магазины|пят[её]рочка|pyaterochka|perekrestok|перекр[её]сток|вкусвилл|vkusvill)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:кафе|рестораны?|fast food|фастфуд|вкусно и точка)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:аптека|аптеки|apteka|pharmacy)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:транспорт|яндекс[ ._-]*такси|yandex[ ._-]*taxi|мосгортранс)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)категория\\s*[:=-]\\s*одежда\\b")
    };
    private static final String[] LINES = {"food", "restaurants", "medicine", "transport", "clothes"};

    static String category(String body, long amount) {
        if (amount >= 0 || body == null) return null;
        Matcher m = MCC.matcher(body);
        if (m.find()) {
            String code = m.group(1);
            if (m.find()) return null;
            switch (code) {
                case "5411": case "5499": return "food";
                case "5812": case "5814": return "restaurants";
                case "5912": return "medicine";
                case "4111": case "4121": return "transport";
                case "5651": case "5691": return "clothes";
                default: return null;
            }
        }
        String line = null;
        for (int i = 0; i < LABELS.length; i++) {
            if (!LABELS[i].matcher(body).find()) continue;
            if (line != null) return null;
            line = LINES[i];
        }
        return line;
    }
    static String bank(String sender) {
        for(int i=0;i<SENDERS.length;i++) if(SENDERS[i].equalsIgnoreCase(sender)) return i<3?"vtb":"tbank";
        return null;
    }
    static Long parse(String body) {
        if(body==null || body.length()>2048) return null;
        String s=body.toLowerCase(Locale.ROOT).replace('\u00a0',' ').replace('\u202f',' ');
        if(IGNORE.matcher(MCC.matcher(s).replaceAll(" ")).find()) return null;
        s=s.split("баланс|остаток|доступно|доступный лимит",2)[0];
        boolean credit=CREDIT.matcher(s).find(), debit=DEBIT.matcher(s).find();
        if(credit==debit) return null;
        Matcher m=MONEY.matcher(s);
        if(!m.find()) return null;
        String amount=m.group(1).replace(" ","")+(m.group(2)==null?"":m.group(2).replace(',','.'));
        if(m.find() || amount.length()>14) return null;
        long value=new BigDecimal(amount).movePointRight(2).longValueExact();
        return value<=0 || value>100000000000000L ? null : (credit?value:-value);
    }
}
