package ru.nighttech.wealth.sms;

import android.app.Activity;
import android.app.job.JobScheduler;
import android.os.Bundle;
import android.widget.*;
import android.Manifest;
import android.content.pm.PackageManager;
import org.json.JSONObject;

public class Home extends Activity {
    private static final String PRIVACY =
            "С момента включения читаем входящие от ВТБ и Т-Банка. На wealth.nighttech.ru передаются банк, время, сумма, статья бюджета и, когда они указаны, название магазина, имя отправителя или получателя, остаток и последние четыре цифры карты. Полный текст, коды и номера телефонов остаются на телефоне. После обновления ранее доступные SMS с даты привязки проверяются повторно. Более ранние сообщения можно выбрать по дате или за период.";
    final SmsReport report = new SmsReport();
    String diagnostics;
    String pairingCode = "";
    TextView status;
    Button pair;
    java.time.LocalDate selectedDay, selectedUntil;
    final android.content.SharedPreferences.OnSharedPreferenceChangeListener changed = (prefs,key) -> refresh();
    @Override protected void onStart() {
        super.onStart();
        Sync.prefs(this).registerOnSharedPreferenceChangeListener(changed);
        refresh();
        if (Sync.active(this)) Sync.runForeground(this,true);
    }
    @Override protected void onStop() {
        Sync.prefs(this).unregisterOnSharedPreferenceChangeListener(changed);
        super.onStop();
    }
    @Override public void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if(selectedDay!=null) state.putString("selected_day",selectedDay.toString());
        if(selectedUntil!=null) state.putString("selected_until",selectedUntil.toString());
    }
    void checkDay(java.time.LocalDate day) { checkRange(day,day); }
    void checkRange(java.time.LocalDate day, java.time.LocalDate until) {
        if (!Sync.active(this)) { status.setText("Сначала привяжите телефон."); return; }
        selectedDay=day; selectedUntil=until;
        if(checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.READ_SMS},3);
        else Sync.requestRange(this,day,until);
    }
    void refresh(){
        android.content.SharedPreferences p=Sync.prefs(this);
        boolean linked = Sync.active(this);
        findViewById(R.id.today).setVisibility(linked ? android.view.View.VISIBLE : android.view.View.GONE);
        findViewById(R.id.range).setVisibility(linked ? android.view.View.VISIBLE : android.view.View.GONE);
        pair.setVisibility(linked ? android.view.View.GONE : android.view.View.VISIBLE);
        long inbox=p.getLong("last_tbank_inbox",0), parsed=p.getLong("last_tbank_parsed",0);
        String diagnostic=parsed>0 ? "Последняя операция Т-Банка: "+new java.util.Date(parsed)
                : inbox>0 ? "SMS Т-Банка найдено. Денежная операция не распознана."
                : "Входящих SMS Т-Банка после привязки пока не найдено. Проверьте обычные SMS, доступ к ним и уведомления банка.";
        int unresolved=0;
        long oldest=Long.MAX_VALUE;
        for (java.util.Map.Entry<String,?> entry : p.getAll().entrySet()) {
            if (entry.getKey().startsWith("review_sms:") && entry.getValue() instanceof Long) {
                unresolved++;
                oldest=Math.min(oldest,(Long)entry.getValue());
            }
        }
        String review=unresolved==0 ? "" : "\nТребуют проверки: " + unresolved
                + ". Проверьте SMS за дату, начиная с "
                + new java.text.SimpleDateFormat("dd.MM.yyyy",java.util.Locale.ROOT).format(new java.util.Date(oldest)) + ".";
        long confirmed = p.getLong("last_confirmed_sms",0);
        String latest = confirmed>0 ? "\nПоследняя SMS-операция, принятая Wealth: "+new java.util.Date(confirmed) : "";
        status.setText(linked ? "Телефон привязан · Доставлено: " + p.getInt("sent",0)
                + " · Пропущено: " + p.getInt("skipped",0) : "Сбор выключен");
        report.show(p.getString("day_report", ""), findViewById(R.id.reportTitle), findViewById(R.id.empty));
        diagnostics = (linked?"Телефон привязан":"Сбор выключен")+"\n"+
                p.getString("status","")+"\nДоставлено: "+p.getInt("sent",0)+" · Пропущено: "+p.getInt("skipped",0)+"\n"+diagnostic + latest + review +
                (p.contains("last_delivery_error") ? "\n"+p.getString("last_delivery_error","") : "") +
                (unresolved>0 && p.contains("last_skip") ? "\nПоследний пропуск: "+p.getString("last_skip","") : "");
    }
    public void onCreate(Bundle b){
        super.onCreate(b);
        if(b!=null && b.containsKey("selected_day")) selectedDay=java.time.LocalDate.parse(b.getString("selected_day"));
        if(b!=null && b.containsKey("selected_until")) selectedUntil=java.time.LocalDate.parse(b.getString("selected_until"));
        setContentView(R.layout.home);
        status=findViewById(R.id.status);
        pair=findViewById(R.id.pair);
        ListView list=findViewById(R.id.report);
        list.setEmptyView(findViewById(R.id.empty));
        list.setAdapter(report);
        pair.setOnClickListener(v -> pairingDialog());
        findViewById(R.id.today).setOnClickListener(v -> checkDay(java.time.LocalDate.now()));
        findViewById(R.id.range).setOnClickListener(v -> selectRange());
        findViewById(R.id.more).setOnClickListener(v -> showActions(v));
        refresh();
    }

    void showActions(android.view.View anchor) {
        PopupMenu menu = new PopupMenu(this, anchor);
        if (Sync.active(this)) {
            menu.getMenu().add(0,1,0,"Проверить SMS за дату");
            menu.getMenu().add(0,2,1,"Проверить доставку");
        }
        menu.getMenu().add(0,3,2,"Состояние доставки");
        menu.getMenu().add(0,4,3,"Какие данные передаются");
        if (Sync.active(this)) menu.getMenu().add(0,5,4,"Остановить и отвязать");
        menu.setOnMenuItemClickListener(item -> {
            switch (item.getItemId()) {
                case 1: selectDay(); break;
                case 2:
                    if (checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED)
                        requestPermissions(new String[]{Manifest.permission.READ_SMS},2);
                    else { Sync.runForeground(this,true); Sync.schedule(this); }
                    break;
                case 3: new android.app.AlertDialog.Builder(this).setTitle("Состояние доставки")
                            .setMessage(diagnostics).setPositiveButton("Закрыть",null).show(); break;
                case 4: new android.app.AlertDialog.Builder(this).setTitle("Банковские SMS")
                            .setMessage(PRIVACY).setPositiveButton("Закрыть",null).show(); break;
                case 5: new android.app.AlertDialog.Builder(this).setMessage("Остановить сбор SMS и отвязать этот телефон?")
                            .setNegativeButton("Отмена", null).setPositiveButton("Отвязать",(d,w)->{
                                getSystemService(JobScheduler.class).cancelAll();
                                Sync.prefs(this).edit().clear().commit(); refresh();
                            }).show(); break;
                default: return false;
            }
            return true;
        });
        menu.show();
    }

    void pairingDialog() {
        EditText code = new EditText(this);
        code.setSingleLine(true);
        code.setHint("Одноразовый код из Wealth");
        code.setText(pairingCode);
        android.app.AlertDialog dialog = new android.app.AlertDialog.Builder(this)
                .setTitle("Привязать телефон").setMessage(PRIVACY).setView(code)
                .setNegativeButton("Отмена", null).setPositiveButton("Привязать",null).create();
        dialog.show();
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            pairingCode = code.getText().toString().trim();
            if (pairingCode.length()<20) { code.setError("Получите код в разделе банковских SMS на сайте Wealth."); return; }
            dialog.dismiss();
            if (checkSelfPermission(Manifest.permission.READ_SMS)!=PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.READ_SMS},1);
            else bind();
        });
    }
    void selectDay() {
            java.time.LocalDate yesterday=java.time.LocalDate.now().minusDays(1);
            android.app.DatePickerDialog picker=new android.app.DatePickerDialog(this,
                (view,y,m,d)->checkDay(java.time.LocalDate.of(y,m+1,d)),
                yesterday.getYear(),yesterday.getMonthValue()-1,yesterday.getDayOfMonth());
            picker.getDatePicker().setMaxDate(System.currentTimeMillis());
            picker.show();
    }
    void selectRange() {
            java.time.LocalDate todayDate=java.time.LocalDate.now();
            java.time.LocalDate start=todayDate.minusDays(6);
            android.app.DatePickerDialog first=new android.app.DatePickerDialog(this,(view,y,m,d)->{
                java.time.LocalDate from=java.time.LocalDate.of(y,m+1,d);
                android.app.DatePickerDialog last=new android.app.DatePickerDialog(this,
                        (endView,ey,em,ed)->checkRange(from,java.time.LocalDate.of(ey,em+1,ed)),
                        todayDate.getYear(),todayDate.getMonthValue()-1,todayDate.getDayOfMonth());
                last.setTitle("Последний день периода");
                last.getDatePicker().setMinDate(from.atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli());
                last.getDatePicker().setMaxDate(System.currentTimeMillis());
                last.show();
            },start.getYear(),start.getMonthValue()-1,start.getDayOfMonth());
            first.setTitle("Первый день периода"); first.getDatePicker().setMaxDate(System.currentTimeMillis()); first.show();
    }
    public void onRequestPermissionsResult(int req,String[] perms,int[] result){
        super.onRequestPermissionsResult(req,perms,result);
        if(req==3 && result.length>0 && result[0]==PackageManager.PERMISSION_GRANTED){if(selectedDay!=null) Sync.requestRange(this,selectedDay,selectedUntil==null?selectedDay:selectedUntil);return;}
        if(req==2 && result.length>0 && result[0]==PackageManager.PERMISSION_GRANTED){Sync.runForeground(this,true);Sync.schedule(this);refresh();return;}
        if(req==1 && result.length>0 && result[0]==PackageManager.PERMISSION_GRANTED){ if(pairingCode.isEmpty()) pairingDialog(); else bind(); }
        else status.setText("Доступ к SMS не выдан. Сбор выключен.");
    }
    void bind(){
        pair.setEnabled(false);String value=pairingCode;
        Sync.worker.execute(()->{
            try{
                String token=Wire.post("pair",null,new JSONObject().put("code",value)).getString("token");
                Sync.prefs(this).edit().putString("token",token).putLong("since",System.currentTimeMillis()).commit();
                Sync.schedule(this);runOnUiThread(()->{pairingCode="";refresh();pair.setEnabled(true);});
            }catch(Exception e){runOnUiThread(()->{status.setText("Не удалось привязать. Проверьте сеть и срок кода.");pair.setEnabled(true);});}
        });
    }
}
