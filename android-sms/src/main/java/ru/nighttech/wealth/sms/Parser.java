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
    static String bank(String sender) {
        for(int i=0;i<SENDERS.length;i++) if(SENDERS[i].equalsIgnoreCase(sender)) return i<3?"vtb":"tbank";
        return null;
    }
    static Long parse(String body) {
        if(body==null || body.length()>2048) return null;
        String s=body.toLowerCase(Locale.ROOT).replace('\u00a0',' ').replace('\u202f',' ');
        if(IGNORE.matcher(s).find()) return null;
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
