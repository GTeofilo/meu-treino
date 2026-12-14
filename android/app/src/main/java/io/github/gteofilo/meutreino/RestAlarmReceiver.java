package io.github.gteofilo.meutreino;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Exact alarm at the end of the rest: wakes the phone so the workout card can alert. */
public class RestAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        WorkoutService service = WorkoutService.instance;
        if (service != null) service.onRestOver();
    }
}
