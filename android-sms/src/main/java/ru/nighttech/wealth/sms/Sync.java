package ru.nighttech.wealth.sms;

import android.app.job.*;
import android.content.*;
import android.database.Cursor;
import android.provider.Telephony;
import android.content.pm.PackageManager;
import android.Manifest;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.Collections;
import java.util.concurrent.*;
import org.json.JSONObject;

public class Sync extends JobService {
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ConcurrentMap<JobParameters,Future<?>> jobs=new ConcurrentHashMap<>();
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("device",MODE_PRIVATE);}
    static boolean active(Context c){return prefs(c).contains("token");}
    static void schedule(Context c){
        JobScheduler j=c.getSystemService(JobScheduler.class);
        ComponentName service=new ComponentName(c,Sync.class);
        j.schedule(new JobInfo.Builder(41,service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15*60*1000L).setPersisted(true).build());
        watchInbox(c);
        requestUpload(c);
    }
    static void requestUpload(Context context) {
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        JobInfo.Builder job = new JobInfo.Builder(42,new ComponentName(context,Sync.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
        if (android.os.Build.VERSION.SDK_INT >= 31 &&
                scheduler.schedule(job.setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return;
        if (android.os.Build.VERSION.SDK_INT >= 31) job.setExpedited(false);
        scheduler.schedule(job.setMinimumLatency(0).build());
    }
    static void watchInbox(Context context) {
        JobInfo.TriggerContentUri inbox = new JobInfo.TriggerContentUri(
                Telephony.Sms.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS);
        context.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(43, new ComponentName(context, Sync.class))
                .addTriggerContentUri(inbox).setTriggerContentUpdateDelay(1000)
                .setTriggerContentMaxDelay(3000).build());
    }
    static void requestDay(Context context, java.time.LocalDate day) {
        requestRange(context,day,day);
    }
    static void requestRange(Context context, LocalDate from, LocalDate until) {
        if (!active(context) || from.isAfter(until) || until.isAfter(LocalDate.now())) return;
        String dates = from.equals(until) ? from.toString() : from+" — "+until;
        prefs(context).edit().putString("pending_day", from.toString()).putString("pending_until",until.toString())
                .putString("day_report","Проверка за " + dates + " в очереди Android.").commit();
        runForeground(context, false);
        schedule(context);
    }
    private static String deliveryProblem(Exception error) {
        if (error instanceof SecurityException) return "Проверьте разрешение на чтение SMS.";
        if (error instanceof Wire.HttpFailure) {
            int code = ((Wire.HttpFailure)error).status;
            return code == 401 || code == 403 ? "Сервер отклонил привязку телефона." : "Сервер вернул HTTP " + code + ".";
        }
        if (error instanceof java.net.SocketTimeoutException) return "Сервер не ответил вовремя.";
        if (error instanceof java.net.UnknownHostException || error instanceof java.net.ConnectException)
            return "Не удалось подключиться к wealth.nighttech.ru.";
        return "Проверка не завершена.";
    }
    public boolean onStartJob(JobParameters job){
        if (job.getJobId() == 43) {
            if (active(this)) {
                requestUpload(this);
                watchInbox(this);
            }
            return false;
        }
        jobs.put(job,worker.submit(()->{
            boolean retry=false;
            try{scan(this);}
            catch(Exception e){
                prefs(this).edit().putString("status",deliveryProblem(e) + " Android повторит проверку.").apply();
                if(prefs(this).contains("pending_day")) prefs(this).edit()
                    .putString("day_report","Проверка за "+prefs(this).getString("pending_day","")+" ожидает повторной доставки.").apply();
                retry=true;
            }
            final boolean again=retry;
            new android.os.Handler(getMainLooper()).post(()->{
                if(jobs.remove(job)!=null)jobFinished(job,again);
            });
        }));
        return true;
    }
    public boolean onStopJob(JobParameters job){
        Future<?> f=jobs.remove(job); if(f!=null)f.cancel(true);
        return active(this);
    }
    // A foreground action can read the inbox immediately even when Android defers jobs.
    static void runForeground(Context context, boolean recoverToday) {
        Context app = context.getApplicationContext();
        worker.execute(() -> {
            SharedPreferences p = prefs(app);
            String token = p.getString("token",null);
            if (token==null || app.checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED) return;
            try {
                if (recoverToday && !p.contains("pending_day")) {
                    LocalDate today = LocalDate.now();
                    ZoneId zone = ZoneId.systemDefault();
                    long from = Math.max(today.atStartOfDay(zone).toInstant().toEpochMilli(), p.getLong("since",0));
                    scanRange(app,p,token,0,from,today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli(),
                              false,new StringBuilder());
                }
                scan(app);
            } catch (Exception error) {
                if (token.equals(p.getString("token",null))) {
                    p.edit().putString("status",deliveryProblem(error)+" Android повторит проверку.").apply();
                    schedule(app);
                }
            }
        });
    }
    static void scan(Context context) throws Exception {
        SharedPreferences p=prefs(context);
        String token=p.getString("token",null);
        if(token==null)return;
        if(context.checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED)
            throw new SecurityException();
        String selected = p.getString("pending_day",null);
        if (selected != null) {
            java.time.LocalDate day = java.time.LocalDate.parse(selected);
            java.time.ZoneId zone = java.time.ZoneId.systemDefault();
            long from = day.atStartOfDay(zone).toInstant().toEpochMilli();
            LocalDate last = LocalDate.parse(p.getString("pending_until",selected));
            long until = last.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
            StringBuilder report = new StringBuilder();
            String dates = day.equals(last) ? day.toString() : day+" — "+last;
            p.edit().putString("day_report", "Проверяем SMS за " + dates + "…").apply();
            scanRange(context,p,token,0,from,until,false,report);
            if (selected.equals(p.getString("pending_day",null)) && last.toString().equals(p.getString("pending_until",selected))
                    && token.equals(p.getString("token",null))) {
                Set<String> imported = new HashSet<>(p.getStringSet("checked_ranges",Collections.emptySet()));
                imported.add(day+"/"+last);
                p.edit().remove("pending_day").remove("pending_until").putStringSet("checked_ranges",imported).putString("day_report",dates + " · проверка входящих от ВТБ и Т-Банка\n" +
                    (report.length()==0 ? "SMS от поддерживаемых отправителей за эту дату не найдены." : report.toString())).commit();
            }
        }
        if(!token.equals(p.getString("token",null))) return;
        boolean upgrade = !p.getBoolean("parser_scan_v10",false);
        long start = p.getLong(upgrade ? "parser_cursor_v10" : "cursor",0);
        scanRange(context,p,token,start,p.getLong("since",System.currentTimeMillis()),Long.MAX_VALUE,upgrade,null);
        if(!token.equals(p.getString("token",null))) return;
        if (upgrade) replayKnownDates(context,p,token);
        if(token.equals(p.getString("token",null))) p.edit().putBoolean("parser_scan_v10",true)
                .putString("status","Входящие проверены: "+new java.util.Date()).apply();
        if(token.equals(p.getString("token",null)))p.edit().remove("last_delivery_error").apply();
    }

    private static void replayKnownDates(Context context, SharedPreferences p, String token) throws Exception {
        // Before version 0.8 a manual scan retained its last report and unresolved row dates.
        long since = p.getLong("since",System.currentTimeMillis());
        ZoneId zone = ZoneId.systemDefault();
        Set<String> ranges = new HashSet<>(p.getStringSet("checked_ranges",Collections.emptySet()));
        String report = p.getString("day_report","");
        if (report.matches("(?s)^\\d{4}-\\d{2}-\\d{2} · .*")) {
            String date = report.substring(0,10);
            ranges.add(date+"/"+date);
        }
        for (Map.Entry<String,?> entry : p.getAll().entrySet()) {
            if (entry.getKey().startsWith("review_sms:") && entry.getValue() instanceof Long && (Long)entry.getValue()<since) {
                LocalDate date = Instant.ofEpochMilli((Long)entry.getValue()).atZone(zone).toLocalDate();
                ranges.add(date+"/"+date);
            }
        }
        for (String range : ranges) {
            String[] days = range.split("/");
            long from = LocalDate.parse(days[0]).atStartOfDay(zone).toInstant().toEpochMilli();
            long until = LocalDate.parse(days[1]).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli();
            if (from < since) scanRange(context,p,token,0,from,Math.min(until,since),false,new StringBuilder());
        }
        if (token.equals(p.getString("token",null))) p.edit().putStringSet("checked_ranges",ranges).commit();
    }

    private static void scanRange(Context context,SharedPreferences p,String token,long start,long from,long until,
                           boolean upgrade,StringBuilder report) throws Exception {
        long deliveredThrough = p.getLong("cursor",0);
        String filter="_id>? AND date>=? AND date<? AND address COLLATE NOCASE IN ("+
                String.join(",",Collections.nCopies(Parser.SENDERS.length,"?"))+")";
        String[] args=new String[Parser.SENDERS.length+3];
        args[0]=Long.toString(start);args[1]=Long.toString(from);args[2]=Long.toString(until);
        System.arraycopy(Parser.SENDERS,0,args,3,Parser.SENDERS.length);
        try(Cursor rows=context.getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                new String[]{"_id","address","date","body"},filter,args,"_id ASC")){
            if(rows==null)throw new java.io.IOException();
            while(rows.moveToNext()){
                if(Thread.currentThread().isInterrupted() || !token.equals(p.getString("token",null)))throw new InterruptedException();
                long id=rows.getLong(0),date=rows.getLong(2);
                String bank=Parser.bank(rows.getString(1));
                String body=rows.getString(3);
                Parser.Result result=Parser.inspect(bank,body);
                Long amount=result.amount;
                String category=amount==null ? null : Parser.category(body,amount);
                String[] balance=amount==null ? null : Parser.balance(body);
                boolean historical=id<=deliveredThrough;
                SharedPreferences.Editor checkpoint=p.edit();
                if(bank!=null && amount!=null){
                    UUID event=UUID.nameUUIDFromBytes((bank+":"+id+":"+date+":"+amount).getBytes(StandardCharsets.UTF_8));
                    JSONObject data=new JSONObject().put("event_id",event.toString()).put("bank",bank)
                        .put("received_at",Instant.ofEpochMilli(date).toString()).put("kopecks",amount);
                    if(balance!=null)data.put("card_suffix",balance[0]).put("balance_kopecks",Long.parseLong(balance[1]));
                    if(category!=null)data.put("category",category);
                    else if (amount < 0) {
                        String mcc = Parser.unknownMcc(body);
                        if (mcc != null) data.put("mcc",mcc);
                        else {
                            String label = Parser.bankLabel(body);
                            if (label != null) data.put("bank_label", label);
                        }
                    }
                    Counterparty party=Counterparty.extract(bank,body,amount);
                    if (party!=null) data.put("counterparty_kind",party.kind).put("counterparty",party.name);
                    try {
                        JSONObject reply;
                        try {
                            reply=Wire.post("events",token,data);
                        } catch (Wire.HttpFailure rejected) {
                            if (party==null || rejected.status!=422) throw rejected;
                            data.remove("counterparty"); data.remove("counterparty_kind");
                            reply=Wire.post("events",token,data);
                        }
                        if(!reply.getBoolean("ok")) throw new java.io.IOException();
                        checkpoint.putLong("last_confirmed_sms",Math.max(date,p.getLong("last_confirmed_sms",0)));
                    } catch(Exception error) {
                        if (token.equals(p.getString("token",null))) p.edit().putString("last_delivery_error",
                            ("vtb".equals(bank)?"ВТБ":"Т-Банк") + " · " + new java.util.Date(date) +
                            " · распознано; сервер пока не подтвердил доставку").apply();
                        throw error;
                    }
                    if(report==null && !historical)checkpoint.putInt("sent",p.getInt("sent",0)+1);
                } else if(report==null && !historical)checkpoint.putInt("skipped",p.getInt("skipped",0)+1);
                // Keep each unresolved receipt visible until a later scan actually delivers it.
                String reviewKey = "review_sms:" + id;
                if (amount == null && !result.status.startsWith("служебное") && !result.status.startsWith("не найдена сумма"))
                    checkpoint.putLong(reviewKey,date);
                else if (p.contains(reviewKey)) checkpoint.remove(reviewKey);
                if (report != null) {
                    if (report.length() < 24000) {
                        String clock = new java.text.SimpleDateFormat("dd.MM HH:mm",java.util.Locale.ROOT).format(new java.util.Date(date));
                        report.append(clock).append(" · ").append("vtb".equals(bank)?"ВТБ":"Т-Банк").append(" · ")
                                .append(amount==null ? result.status : "принято сервером").append('\n');
                    } else if (report.charAt(report.length()-1)=='\n') report.append("Остальные строки проверены; список сокращён.");
                    if (!token.equals(p.getString("token",null))) return;
                    if (!checkpoint.commit()) throw new java.io.IOException();
                    continue;
                }
                if (amount==null && !result.status.startsWith("служебное")) {
                    checkpoint.putString("last_skip", ("vtb".equals(bank) ? "ВТБ" : "Т-Банк") + " · " +
                            new java.util.Date(date) + " · " + result.status);
                }
                if ("tbank".equals(bank)) {
                    checkpoint.putLong("last_tbank_inbox",date);
                    if (amount!=null) checkpoint.putLong("last_tbank_parsed",date);
                }
                if(!token.equals(p.getString("token",null)))return;
                if(upgrade)checkpoint.putLong("parser_cursor_v10",id);
                if(!checkpoint.putLong("cursor",Math.max(deliveredThrough,id)).commit())throw new java.io.IOException();
            }
        }
    }
}
