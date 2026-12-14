package io.github.gteofilo.meutreino;

import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;

/**
 * Bridge between the workout screen (JS) and the lock screen notification (WorkoutService).
 * JS sends the current exercise/set with update(); taps on the notification come back as
 * "action" events. The database is only written by JS.
 */
@CapacitorPlugin(name = "WorkoutLive")
public class WorkoutLivePlugin extends Plugin {

    private static WorkoutLivePlugin current;
    /** Taps that happened while the bridge was not loaded. */
    private static final List<JSObject> pending = new ArrayList<>();

    @Override
    public void load() {
        synchronized (pending) {
            current = this;
            for (JSObject e : pending) notifyListeners("action", e, true);
            pending.clear();
        }
    }

    /** Whether the app is on screen: then the app beeps itself and the card stays quiet. */
    static volatile boolean appVisible = true;

    @Override
    protected void handleOnResume() {
        appVisible = true;
        // Back from the settings, notification access may have changed.
        WorkoutService service = WorkoutService.instance;
        if (service != null) service.restartMusic();
    }

    @Override
    protected void handleOnPause() {
        appVisible = false;
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (pending) {
            if (current == this) current = null;
        }
    }

    /** Called by the service when a notification button is tapped. */
    static void emit(JSObject data) {
        synchronized (pending) {
            if (current != null) current.notifyListeners("action", data, true);
            else pending.add(data);
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        WorkoutService.State s = new WorkoutService.State();
        s.exercise = call.getString("exercise", "Treino");
        s.detail = call.getString("detail", "");
        s.uid = call.getString("uid", "");
        Number setIndex = number(call, "setIndex");
        Number weight = number(call, "weight");
        Number reps = number(call, "reps");
        Number restSec = number(call, "restSec");
        Number restEnd = number(call, "restEnd");
        Number sessionStart = number(call, "sessionStart");
        s.setIndex = setIndex != null ? setIndex.intValue() : -1;
        s.weight = weight != null ? weight.doubleValue() : null;
        s.reps = reps != null ? reps.intValue() : null;
        s.restSec = restSec != null ? restSec.intValue() : 0;
        s.restEnd = restEnd != null ? restEnd.longValue() : 0;
        s.sessionStart = sessionStart != null ? sessionStart.longValue() : System.currentTimeMillis();
        s.nextLabel = call.getString("nextLabel");

        WorkoutService service = WorkoutService.instance;
        if (service != null) {
            service.apply(s);
            call.resolve();
            return;
        }
        WorkoutService.pendingState = s;
        try {
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), WorkoutService.class));
            call.resolve();
        } catch (Exception e) {
            // e.g. ForegroundServiceStartNotAllowedException when the app is not in the foreground.
            call.reject("Não foi possível mostrar o treino na tela de bloqueio: " + e.getMessage());
        }
    }

    /** Any JSON number (PluginCall.getDouble/getInt skip Long values such as timestamps). */
    private static Number number(PluginCall call, String name) {
        Object v = call.getData().opt(name);
        return v instanceof Number ? (Number) v : null;
    }

    /** Background image of the card: the app's background (data URL), or none. */
    @PluginMethod
    public void setBackground(PluginCall call) {
        String image = call.getString("image");
        android.graphics.Bitmap bmp = null;
        if (image != null && !image.isEmpty()) {
            try {
                bmp = WorkoutService.makeBackground(image);
            } catch (Exception e) {
                bmp = null; // unreadable image: plain card
            }
        }
        WorkoutService.background = bmp;
        WorkoutService service = WorkoutService.instance;
        if (service != null) service.refresh();
        call.resolve();
    }

    /** Whether "Acesso a notificações" is on (song name on the workout card). */
    @PluginMethod
    public void musicAccess(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", MusicWatcher.hasAccess(getContext()));
        call.resolve(r);
    }

    /** Opens the system screen where the user turns on notification access for the app. */
    @PluginMethod
    public void openMusicAccess(PluginCall call) {
        android.content.ComponentName component = new android.content.ComponentName(getContext(), MediaListener.class);
        Intent intent;
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            intent = new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(android.provider.Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString());
        } else {
            intent = new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            // Some phones lack the per-app screen: open the list instead.
            getContext().startActivity(new Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        WorkoutService service = WorkoutService.instance;
        if (service != null) service.finish();
        else getContext().stopService(new Intent(getContext(), WorkoutService.class));
        call.resolve();
    }
}
