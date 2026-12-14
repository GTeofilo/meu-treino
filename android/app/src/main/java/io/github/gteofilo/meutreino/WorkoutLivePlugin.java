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
        WorkoutService.State s = parseState(call.getData());
        org.json.JSONObject next = call.getData().optJSONObject("nextState");
        if (next != null) s.nextState = parseState(next);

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

    private static WorkoutService.State parseState(org.json.JSONObject o) {
        WorkoutService.State s = new WorkoutService.State();
        s.exercise = o.optString("exercise", "Treino");
        s.detail = o.optString("detail", "");
        s.uid = o.optString("uid", "");
        Number setIndex = number(o, "setIndex");
        Number weight = number(o, "weight");
        Number reps = number(o, "reps");
        Number restSec = number(o, "restSec");
        Number restEnd = number(o, "restEnd");
        Number sessionStart = number(o, "sessionStart");
        s.setIndex = setIndex != null ? setIndex.intValue() : -1;
        s.weight = weight != null ? weight.doubleValue() : null;
        s.reps = reps != null ? reps.intValue() : null;
        s.restSec = restSec != null ? restSec.intValue() : 0;
        s.restEnd = restEnd != null ? restEnd.longValue() : 0;
        s.sessionStart = sessionStart != null ? sessionStart.longValue() : System.currentTimeMillis();
        s.nextLabel = o.has("nextLabel") && !o.isNull("nextLabel") ? o.optString("nextLabel") : null;
        return s;
    }

    /** Any JSON number (PluginCall.getDouble/getInt skip Long values such as timestamps). */
    private static Number number(org.json.JSONObject o, String name) {
        Object v = o.opt(name);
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

    @PluginMethod
    public void stop(PluginCall call) {
        WorkoutService service = WorkoutService.instance;
        if (service != null) service.finish();
        else getContext().stopService(new Intent(getContext(), WorkoutService.class));
        call.resolve();
    }
}
