package ru.nighttech.wealth.sms;
import android.content.*;
public class Boot extends BroadcastReceiver {
    public void onReceive(Context c, Intent i){
        if((Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) && Sync.active(c)) Sync.schedule(c);
    }
}
