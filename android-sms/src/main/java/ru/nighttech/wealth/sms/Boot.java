package ru.nighttech.wealth.sms;
import android.content.*;
public class Boot extends BroadcastReceiver {
    public void onReceive(Context c, Intent i){
        if(Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) && Sync.active(c)) Sync.schedule(c);
    }
}
