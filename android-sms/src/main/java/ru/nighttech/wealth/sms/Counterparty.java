package ru.nighttech.wealth.sms;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Extract only a bounded, named field from an already recognized bank receipt. */
final class Counterparty {
    final String kind;
    final String name;
    private Counterparty(String kind, String name) { this.kind = kind; this.name = name; }

    private static Pattern pattern(String source) {
        return Pattern.compile(source, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    }
    private static final Pattern META = pattern("(?<![\\p{L}\\d])(?:баланс|остаток|доступно|доступный лимит|"
        + "категория|mcc|мсс|комиссия|комментарий|сообщение|назначение|терминал|terminal|"
        + "операция №|rrn|референс|открыть чек)(?!\\p{L})");
    private static final String CARD = "(?:карта|карты|карте|сч[её]т|мир|visa|mastercard)?\\s*[*•]+\\s*\\d{4}(?!\\d)";
    private static final Pattern LEADING_CARD = pattern("^[\\s.,:;-]*(?:(?:по|с)\\s+)?"+CARD+"[\\s.,:;-]*");
    private static final Pattern TRAILING_CARD = pattern("(?:[.,;]\\s*|\\s+)(?:(?:на|по|с)\\s+)?"+CARD+"[.\\s]*$");
    private static final Pattern IN = pattern("(?<!\\p{L})(?:отправитель|плательщик|от компании|от)(?!\\p{L})[\\s:=-]+");
    private static final Pattern OUT = pattern("(?<!\\p{L})(?:получатель|получателю|кому|клиенту)(?!\\p{L})[\\s:=-]+");
    private static final Pattern SHOP = pattern("(?<!\\p{L})(?:(?:торговая точка|место покупки|магазин|продавец|merchant)\\s*[:=]\\s*|"
        + "(?:оплата|покупка|возврат)(?:\\s+по\\s+СБП)?\\s+в\\s+)");
    private static final Pattern SALE = pattern("(?<!\\p{L})(?:оплата|покупка|плат[её]ж|возврат)(?!\\p{L})");
    private static final Pattern TRANSFER = pattern("(?<!\\p{L})(?:перевод|перевели|зачисление|поступление|пополнение|зарплата|заработная плата)(?!\\p{L})");
    private static final Pattern LEGAL = pattern("^(?:ООО|АО|ПАО|ИП|НКО|LLC|LTD)\\s+");
    private static final Pattern PERSON = Pattern.compile(
        "(?:[\\p{Lu}][\\p{L}’'-]{1,30}\\s+){0,2}[\\p{Lu}][\\p{L}’'-]{1,30}(?:\\s+[\\p{Lu}]\\.?(?:\\s*[\\p{Lu}]\\.?)?)?");
    private static final Pattern GENERIC = pattern("^(?:магазин|при[её]м платежей|перевод|операция|оплата|покупка|"
        + "карт[аеуы]|сбп|онлайн|пополнение|физическое лицо|юридическое лицо|неизвестный магазин|по СБП)$");
    private static final Pattern UNSAFE = pattern("(?<!\\p{L})(?:баланс|сбп|перевод|оплата|покупка|плат[её]ж|"
        + "пополнение|зачисление|зарплата|поступление|руб(?:л[ьяей]+)?|rub|rur|карт[аеуы]|сч[её]т[ауе]?|"
        + "сумм[аеуы]|номер|телефон|пароль|код|pin|otp|реквизиты|чек|дата|отправитель|получатель|"
        + "вам|вы|спасибо|через|успешно|отмен[ае]н|на|из|от|для|будет)(?!\\p{L})"
        + "|\\d{5}");
    private static final Pattern SAFE = Pattern.compile("[\\p{L}\\d][\\p{L}\\d ’'«»\"&*_.-]*");
    private static final Pattern PRE_AMOUNT = pattern("\\s+(?:на сумму|в размере|на|сумма)\\s*[:=]?\\s*$");

    private static String clean(String raw, boolean merchant) {
        raw = PRE_AMOUNT.matcher(raw).replaceFirst("");
        raw = raw.replaceFirst("(?iu)[.,;\\s]+(?:(?:по|через)\\s+)?СБП[.\\s]*$", "");
        raw = TRAILING_CARD.matcher(raw).replaceFirst("");
        String value = raw.replaceAll("^[\\s.,;:]+|[\\s,;:]+$", "")
                          .replaceAll("\\s+", " ");
        if (value.endsWith(".") && !value.matches(".*\\s\\p{Lu}\\.")) value = value.substring(0, value.length()-1).trim();
        if (value.length() >= 2 && (value.startsWith("«") && value.endsWith("»") || value.startsWith("\"") && value.endsWith("\"")))
            value = value.substring(1,value.length()-1).trim();
        // Merchant descriptors may end with a branch number ("Market-123" or "SHOP 1234").
        // Only permit the extra digit group as the final suffix of a name ending in a letter.
        boolean shopNumber = merchant && value.matches("[^0-9]*\\p{L}(?:-[0-9]{1,4}| [0-9]{4})");
        if (!shopNumber && (value.matches(".*[0-9]{3}.*") || value.matches(".*(?:^|\\s|[*_])\\d+(?:$|\\s).*"))) return null;
        if (value.length() < 2 || value.length() > 64 || value.split(" ").length > 6
                || !SAFE.matcher(value).matches() || !value.matches(".*\\p{L}.*")
                || UNSAFE.matcher(value).find() || GENERIC.matcher(value).matches()
                || value.replaceAll("\\D", "").length() > 4) return null;
        return value;
    }

    private static String field(String text, Matcher marker, int amountStart, int amountEnd, boolean merchant) {
        if (!marker.find()) return null;
        int start = marker.end();
        int end = start <= amountStart ? amountStart : text.length();
        if (start > amountStart && start < amountEnd || start > end || marker.find()) return null;
        return clean(text.substring(start, end), merchant);
    }

    private static Counterparty party(String value) {
        if (value == null || value.matches(".*[0-9]{4}.*") || value.matches("(?iu).*\\p{L}\\.(?:ru|рф|org|net|com)\\.?$")) return null;
        if (LEGAL.matcher(value).find()) return new Counterparty("organization", value);
        if (!PERSON.matcher(value).matches()) return null;
        return new Counterparty("person", value);
    }

    static Counterparty extract(String bank, String body, long amount) {
        if (!("vtb".equals(bank) || "tbank".equals(bank)) || body == null || body.length() > 2048) return null;
        String text = body.replace('\u00a0',' ').replace('\u202f',' ').trim();
        Matcher metadata = META.matcher(text);
        if (metadata.find()) text = text.substring(0, metadata.start());
        Matcher money = Parser.MONEY.matcher(text);
        if (!money.find()) return null;
        int start = money.start(), end = money.end();
        String tail = text.substring(end);
        if (SALE.matcher(text).find()) {
            Matcher shop = SHOP.matcher(text);
            String value = field(text, shop, start, end, true);
            if (value == null) value = clean(LEADING_CARD.matcher(tail).replaceFirst("").replaceFirst("(?iu)^\\s*в\\s+", ""), true);
            if (value == null && text.substring(end).trim().isEmpty()) {
                Matcher sale = SALE.matcher(text);
                if (sale.find()) value = clean(text.substring(sale.end(), start), true);
            }
            return value == null ? null : new Counterparty("merchant", value);
        }
        if (!TRANSFER.matcher(text).find()) return null;
        Counterparty named = party(field(text, (amount > 0 ? IN : OUT).matcher(text), start, end, false));
        if (named != null) return named;
        // VTB's booked transfer can put the recipient directly after the masked account.
        if ("vtb".equals(bank)) {
            Matcher card = LEADING_CARD.matcher(tail);
            if (card.find()) {
                String raw = tail.substring(card.end());
                Counterparty candidate = party(clean(raw, false));
                if (candidate != null && (raw.contains(" ") || LEGAL.matcher(raw).find())) return candidate;
            }
        }
        return null;
    }
}
