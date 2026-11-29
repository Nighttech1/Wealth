package ru.nighttech.wealth.sms;

import java.util.Locale;
import java.math.BigDecimal;
import java.util.regex.*;

final class Parser {
    private static final String[] VTB={"VTB","VTB24","VTB-Bank","ВТБ","ВТБ24","ВТБ-Банк","ВТБ-БАНК","Втб","втб"};
    private static final String[] TBANK={"T-Bank","TBank","Tinkoff","TinkoffBank","T-BANK","Т-Банк","Т-БАНК","Т-банк","ТБанк","ТБАНК","Тинькофф","ТИНЬКОФФ","T‑Bank","Т‑Банк"};
    static final String[] SENDERS = new String[VTB.length + TBANK.length];
    static {
        System.arraycopy(VTB,0,SENDERS,0,VTB.length);
        System.arraycopy(TBANK,0,SENDERS,VTB.length,TBANK.length);
    }
    private static final Pattern PHONE = Pattern.compile("\\+7[ (.-]*[0-9]{3}[ ).-]*[0-9]{3}[ .-]*[0-9]{2}[ .-]*[0-9]{2}(?![0-9])");
    private static final Pattern IDENTIFIED_PAYER = Pattern.compile("(?iu)(?<!\\p{L})(?:(?:отправитель|плательщик)\\s*[:=]|от\\s+\\p{L})");
    private static final Pattern IDENTIFIED_PAYEE = Pattern.compile("(?iu)(?<!\\p{L})(?:получатель|кому)\\s*[:=]");
    private static final Pattern CREDIT=Pattern.compile("зарплата|заработная плата|пополнени[ея]|зачислен[оаие]|поступлени[ея]|поступил[оиа]|входящий перевод|перевод от|возврат|вам (?:успешно )?перевели");
    private static final Pattern DEBIT=Pattern.compile("покупка|оплата|списани[ея]|списано|снятие|плат[её]ж|исходящий перевод|перевод по сбп на|перевод на карту");
    private static final Pattern SENT = Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:вы (?:успешно )?перевели|перевод (?:клиенту|получателю)|отправлен перевод|перевод отправлен)(?![\\p{L}\\d])");
    private static final Pattern TRANSFER = Pattern.compile("(?iu)(?<![\\p{L}\\d])перевод(?![\\p{L}\\d])");
    static final Pattern MONEY=Pattern.compile("(?iu)(?<![\\d.,])([0-9]{1,3}(?: [0-9]{3})+|[0-9]+)([.,][0-9]{2})?\\s*(?:₽|руб(?:лей|ля|ль)?\\.?|р\\.|р(?![\\p{L}0-9])|rub\\b|rur\\b)");
    private static final Pattern IGNORE=Pattern.compile("код|пароль|подтверд|отказ|отклон|недостаточ|заявк|попытк|запрос|отмен|получател[ья] подтверд|запланирован|предстоит|ожидается|будет зачислен|будет выплачен|будет списан|не выполн|не провед|неуспеш|не прош|не соверш|не отправлен|не перевед[её]н|будет отправлен|планируете|можете (?:совершить|сделать|отправить)|если вам|как перевести|otp|password|code");
    private static final Pattern MCC = Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:mcc|мсс)(?:[-\\s]+код)?\\s*[:=#-]?\\s*(\\d{4})(?![\\p{L}\\d])");
    private static final Pattern[] LABELS = {
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:супермаркеты?|продукты|продуктовые магазины|пят[её]рочка|pyaterochka|perekrestok|перекр[её]сток|вкусвилл|vkusvill)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:кафе|рестораны?|fast food|фастфуд|вкусно и точка)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:аптека|аптеки|apteka|pharmacy)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:транспорт|яндекс[ ._-]*такси|yandex[ ._-]*taxi|мосгортранс)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)категория\\s*[:=-]\\s*одежда(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)\\bбассейн\\b"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:спортзал|world class|фитнес-клуб)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)(?<![\\p{L}\\d])(?:tele2|теле2)(?![\\p{L}\\d])"),
        Pattern.compile("(?iu)\\bантикафе\\b")
    };
    private static final String[] LINES = {"food", "restaurants", "medicine", "transport", "clothes", "pool", "gym", "tele2", "anticafe"};

    static String category(String body, long amount) {
        if (body == null) return null;
        String lower = body.toLowerCase(Locale.ROOT);
        if (lower.contains("между своими счетами")) return "own-transfer";
        if (amount > 0 && (lower.contains("зарплата") || lower.contains("заработная плата"))) return "income-gip";
        if (amount >= 0) return null;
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
    private static final String[] BANK_LABELS = {"Дом и ремонт","Автоуслуги","Автомобили","АЗС","Топливо",
            "Маркетплейсы","Электроника","Цветы","Книги","Развлечения","Красота","Здоровье","Образование",
            "ЖКХ","Связь","Путешествия","Отели","Авиабилеты","Ж/д билеты","Кино","Такси","Спорт"};
    static String bankLabel(String body) {
        for (String label : BANK_LABELS) {
            if (Pattern.compile("(?iu)категория\\s*[:=-]\\s*" + Pattern.quote(label)
                    + "(?=\\s*(?:[.;,]|$))").matcher(body).find()) return label;
        }
        return null;
    }
    static String unknownMcc(String body) {
        Matcher m = MCC.matcher(body);
        if (!m.find()) return null;
        String code = m.group(1);
        return m.find() ? null : code;
    }

    private static final Pattern SUFFIX = Pattern.compile("(?:[*•]+|(?:карта|карте|карты|мир|mir|visa|mastercard)\\s*[-:]?\\s*)([0-9]{4})(?![0-9])");
    private static final Pattern BALANCE = Pattern.compile("(?:баланс|остаток)(?:\\s+(?:по карте|на сч[её]те))?\\s*[:=]?\\s*");
    // VTB's receipt for an unsigned outgoing transfer ends with the payee and the booked balance.
    private static final Pattern VTB_PAYEE_TRANSFER = Pattern.compile(
            "перевод\\s+" + MONEY.pattern() + "\\s+(?:сч[её]т|карта)\\s*\\*\\d{4}\\s+"
            + "(?!от\\s)[а-яё][а-яё-]{1,40}(?:\\s+[а-яё][а-яё-]{1,40})?\\s+[а-яё]\\.\\s+"
            + "баланс\\s+" + MONEY.pattern() + "(?:\\s+(?:[01]\\d|2[0-3]):[0-5]\\d)?");
    static String[] balance(String body) {
        String s=body.toLowerCase(Locale.ROOT).replace('\u00a0',' ').replace('\u202f',' ');
        if(s.contains("кредит") || s.contains("лимит")) return null;
        Matcher card=SUFFIX.matcher(s), label=BALANCE.matcher(s);
        if(!card.find() || !label.find()) return null;
        String suffix=card.group(1);
        if(card.find()) return null;
        Matcher value=MONEY.matcher(s.substring(label.end()));
        if(!value.lookingAt() || label.find()) return null;
        String digits=value.group(1).replace(" ","")+(value.group(2)==null?"":value.group(2).replace(',','.'));
        if(digits.length()>14) return null;
        return new String[]{suffix,new BigDecimal(digits).movePointRight(2).toPlainString()};
    }
    static String bank(String sender) {
        for(int i=0;i<SENDERS.length;i++) if(SENDERS[i].equalsIgnoreCase(sender)) return i<VTB.length?"vtb":"tbank";
        return null;
    }
    static class Result {
        final Long amount;
        final String status;
        Result(Long amount,String status) { this.amount=amount; this.status=status; }
    }
    static Long parse(String body) { return inspect(body).amount; }
    static Result inspect(String body) { return inspect(null,body); }
    static Result inspect(String bank, String body) {
        if(body==null || body.length()>2048) return new Result(null,"формат текста не поддерживается");
        String s=body.toLowerCase(Locale.ROOT).replace('\u00a0',' ').replace('\u202f',' ');
        if(IGNORE.matcher(MCC.matcher(s).replaceAll(" ")).find()) return new Result(null,"служебное сообщение или операция не подтверждена");
        boolean vtbPayeeTransfer = "vtb".equals(bank) && VTB_PAYEE_TRANSFER.matcher(s.trim()).matches();
        s=s.split("баланс|остаток|доступно|доступный лимит",2)[0];
        boolean credit=CREDIT.matcher(s).find(), debit=DEBIT.matcher(s).find();
        if(!credit && !debit) debit=vtbPayeeTransfer || SENT.matcher(s).find();
        if(!credit && !debit && TRANSFER.matcher(s).find()) {
            credit=IDENTIFIED_PAYER.matcher(s).find();
            debit=IDENTIFIED_PAYEE.matcher(s).find();
        }
        if(credit && debit) return new Result(null,"противоречивое направление операции");
        Matcher original=MONEY.matcher(s);
        String beforePhoneRemoval=original.find() ? original.group() : null;
        s=PHONE.matcher(s).replaceAll(" ");
        Matcher m=MONEY.matcher(s);
        if(!m.find()) return new Result(null,"не найдена сумма операции в рублях");
        // The established delivery ID includes the amount. Ambiguous phone digits must
        // never produce a second booking at another amount when an old receipt is replayed.
        if(!m.group().equals(beforePhoneRemoval)) return new Result(null,"нельзя однозначно определить сумму");
        char sign=m.start()>0 ? s.charAt(m.start()-1) : ' ';
        if (credit && (sign=='-' || sign=='−') || debit && sign=='+')
            return new Result(null,"противоречивое направление операции");
        if(!credit && !debit) {
            if(TRANSFER.matcher(s).find() && (sign=='-' || sign=='−' || sign=='+')) {
                credit=sign=='+';
            } else return new Result(null,"не определено направление операции");
        }
        String amount=m.group(1).replace(" ","")+(m.group(2)==null?"":m.group(2).replace(',','.'));
        if(m.find() || amount.length()>14) return new Result(null,"нельзя однозначно определить сумму");
        long value=new BigDecimal(amount).movePointRight(2).longValueExact();
        return value<=0 || value>100000000000000L ? new Result(null,"сумма вне диапазона") : new Result(credit?value:-value,"распознано");
    }
}
