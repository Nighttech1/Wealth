package ru.nighttech.wealth.sms;

import android.app.job.*;
import android.content.*;
import android.database.Cursor;
import android.provider.Telephony;
import android.content.pm.PackageManager;
import android.Manifest;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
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
        j.schedule(new JobInfo.Builder(42,service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(0).build());
    }
    static void watchInbox(Context context) {
        JobInfo.TriggerContentUri inbox = new JobInfo.TriggerContentUri(
                Telephony.Sms.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS);
        context.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(43, new ComponentName(context, Sync.class))
                .addTriggerContentUri(inbox).setTriggerContentUpdateDelay(1000)
                .setTriggerContentMaxDelay(3000).build());
    }
    static void rescanToday(Context context) {
        worker.execute(() -> {
            if (!active(context)) return;
            java.util.Calendar day = java.util.Calendar.getInstance();
            day.set(java.util.Calendar.HOUR_OF_DAY, 0);
            day.set(java.util.Calendar.MINUTE, 0);
            day.set(java.util.Calendar.SECOND, 0);
            day.set(java.util.Calendar.MILLISECOND, 0);
            SharedPreferences p = prefs(context);
            p.edit().putLong("since", Math.min(day.getTimeInMillis(), p.getLong("since", day.getTimeInMillis())))
                    .remove("parser_cursor_v5").remove("parser_scan_v5").commit();
            schedule(context);
        });
    }
    public boolean onStartJob(JobParameters job){
        if (job.getJobId() == 43) {
            if (active(this)) {
                getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(42, new ComponentName(this, Sync.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(0).build());
                watchInbox(this);
            }
            return false;
        }
        jobs.put(job,worker.submit(()->{
            boolean retry=false;
            try{scan();}
            catch(Exception e){
                prefs(this).edit().putString("status","Доставка приостановлена. Проверьте сеть, разрешение и привязку.").apply();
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
    void scan() throws Exception {
        SharedPreferences p=prefs(this);
        String token=p.getString("token",null);
        if(token==null)return;
        if(checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED)
            throw new SecurityException();
        long deliveredThrough = p.getLong("cursor",0);
        boolean upgrade = !p.getBoolean("parser_scan_v5",false);
        long start = upgrade ? p.getLong("parser_cursor_v5",0) : deliveredThrough;
        String filter="_id>? AND date>=? AND address COLLATE NOCASE IN ("+
                String.join(",",Collections.nCopies(Parser.SENDERS.length,"?"))+")";
        String[] args=new String[Parser.SENDERS.length+2];
        args[0]=Long.toString(start);args[1]=Long.toString(p.getLong("since",System.currentTimeMillis()));
        System.arraycopy(Parser.SENDERS,0,args,2,Parser.SENDERS.length);
        try(Cursor rows=getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI,
                new String[]{"_id","address","date","body"},filter,args,"_id ASC")){
            if(rows==null)throw new java.io.IOException();
            while(rows.moveToNext()){
                if(Thread.currentThread().isInterrupted() || !token.equals(p.getString("token",null)))return;
                long id=rows.getLong(0),date=rows.getLong(2);
                String bank=Parser.bank(rows.getString(1));
                String body=rows.getString(3);
                Long amount=Parser.parse(body);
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
                    if(!Wire.post("events",token,data).getBoolean("ok"))throw new java.io.IOException();
                    if(!historical)checkpoint.putInt("sent",p.getInt("sent",0)+1);
                } else if(!historical)checkpoint.putInt("skipped",p.getInt("skipped",0)+1);
                if ("tbank".equals(bank)) {
                    checkpoint.putLong("last_tbank_inbox",date);
                    if (amount!=null) checkpoint.putLong("last_tbank_parsed",date);
                }
                if(!token.equals(p.getString("token",null)))return;
                if(upgrade)checkpoint.putLong("parser_cursor_v5",id);
                if(!checkpoint.putLong("cursor",Math.max(deliveredThrough,id)).commit())throw new java.io.IOException();
            }
        }
        p.edit().putBoolean("parser_scan_v5",true).putString("status","Проверено: "+new java.util.Date()).apply();
    }
}
