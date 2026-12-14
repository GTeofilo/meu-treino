package io.github.gteofilo.meutreino;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import android.util.TypedValue;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import com.getcapacitor.JSObject;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;

/**
 * Keeps an ongoing notification with the current exercise, set, weight/reps controls and the
 * rest countdown while a workout is running. It is visible and usable on the lock screen:
 * the buttons run in the background (no unlock needed) and are forwarded to JS.
 */
public class WorkoutService extends Service {

    static final class State {
        String exercise;
        String detail;
        String uid;
        /** -1 when there is no set to register (exercise or workout complete). */
        int setIndex;
        Double weight;
        Integer reps;
        int restSec;
        /** Rest end (epoch ms), 0 when not resting. */
        long restEnd;
        long sessionStart;
        /** Name of the next exercise, null on the last one. */
        String nextLabel;
    }

    static final double WEIGHT_STEP = 2.5;

    private static final String CHANNEL = "treino-ativo";
    private static final int NOTIFICATION_ID = 7001;
    private static final String ACTION_WEIGHT_DOWN = "weightDown";
    private static final String ACTION_WEIGHT_UP = "weightUp";
    private static final String ACTION_REPS_DOWN = "repsDown";
    private static final String ACTION_REPS_UP = "repsUp";
    private static final String ACTION_DONE = "done";
    private static final String ACTION_NEXT = "next";

    static volatile WorkoutService instance;
    /** App background image, cropped and darkened for the notification; null = plain card. */
    static volatile Bitmap background;
    /*
     * Kept small: the notification (both layouts, each with its own copy of the bitmap) has to
     * fit in a binder transaction (~1 MB). RGB_565 halves the size; it is a dark backdrop anyway.
     */
    private static final int BG_WIDTH = 400;
    private static final int BG_HEIGHT = 200;
    static volatile State pendingState;

    /** Written by the plugin thread and the button handler (main thread). */
    private volatile State state;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable restOver = this::onRestOver;
    /** Rest end already alerted (one alert per rest). */
    private long alertedFor;
    /** Last ± tap on the card: app updates arriving right after it must not undo the new value. */
    private long lastEditAt;
    private String lastEditKey = "";

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (state == null) {
            state = pendingState;
            pendingState = null;
            if (state == null) {
                // Restarted without data (should not happen with START_NOT_STICKY): nothing to show.
                stopSelf();
                return START_NOT_STICKY;
            }
            int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, build(), type);
            instance = this;
            scheduleRestOver();
        }
        String action = intent != null ? intent.getAction() : null;
        if (action != null) onButton(action);
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // App swiped away from recents: the screen that records sets is gone, so stop as well.
        finish();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(restOver);
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    void apply(State s) {
        State old = state;
        if (old != null && editKey(s).equals(lastEditKey) && SystemClock.uptimeMillis() - lastEditAt < 2000) {
            s.weight = old.weight;
            s.reps = old.reps;
        }
        state = s;
        render();
        scheduleRestOver();
    }

    void refresh() {
        render();
    }

    /** Decodes a data URL image, crops it to the card shape and darkens it so white text reads well. */
    static Bitmap makeBackground(String dataUrl) {
        byte[] bytes = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
        int sample = 1;
        while (bounds.outWidth / (sample * 2) >= BG_WIDTH && bounds.outHeight / (sample * 2) >= BG_HEIGHT) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        Bitmap src = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        if (src == null) return null;

        Bitmap out = Bitmap.createBitmap(BG_WIDTH, BG_HEIGHT, Bitmap.Config.RGB_565);
        Canvas canvas = new Canvas(out);
        float scale = Math.max(BG_WIDTH / (float) src.getWidth(), BG_HEIGHT / (float) src.getHeight());
        float w = src.getWidth() * scale;
        float h = src.getHeight() * scale;
        RectF dst = new RectF((BG_WIDTH - w) / 2, (BG_HEIGHT - h) / 2, (BG_WIDTH + w) / 2, (BG_HEIGHT + h) / 2);
        canvas.drawBitmap(src, null, dst, new Paint(Paint.FILTER_BITMAP_FLAG));
        canvas.drawColor(Color.argb(150, 0, 0, 0));
        src.recycle();
        return out;
    }

    void finish() {
        handler.removeCallbacks(restOver);
        getSystemService(AlarmManager.class).cancel(restAlarmIntent());
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
        if (instance == this) instance = null;
    }

    /* ---------------- buttons ---------------- */

    private void onButton(String action) {
        State s = state;
        if (s == null) return;
        if (ACTION_NEXT.equals(action)) {
            if (s.nextLabel != null) emit("next", s);
            return;
        }
        if (s.setIndex < 0) return;
        switch (action) {
            case ACTION_WEIGHT_DOWN:
                s.weight = Math.max(0, (s.weight == null ? 0 : s.weight) - WEIGHT_STEP);
                break;
            case ACTION_WEIGHT_UP:
                s.weight = (s.weight == null ? 0 : s.weight) + WEIGHT_STEP;
                break;
            case ACTION_REPS_DOWN:
                s.reps = Math.max(0, (s.reps == null ? 0 : s.reps) - 1);
                break;
            case ACTION_REPS_UP:
                s.reps = (s.reps == null ? 0 : s.reps) + 1;
                break;
            case ACTION_DONE:
                emit("done", s);
                // Show it right away; the app sends the next set when it has saved this one.
                s.setIndex = -1;
                s.detail = "Série registrada ✓";
                if (s.restSec > 0) s.restEnd = System.currentTimeMillis() + s.restSec * 1000L;
                render();
                scheduleRestOver();
                return;
            default:
                return;
        }
        lastEditAt = SystemClock.uptimeMillis();
        lastEditKey = editKey(s);
        emit("values", s);
        render();
    }

    private static String editKey(State s) {
        return s.uid + ":" + s.setIndex;
    }

    private static void emit(String type, State s) {
        JSObject data = new JSObject();
        data.put("type", type);
        data.put("uid", s.uid);
        data.put("setIndex", s.setIndex);
        if (s.weight != null) data.put("weight", s.weight);
        if (s.reps != null) data.put("reps", s.reps);
        WorkoutLivePlugin.emit(data);
    }

    /* ---------------- notification ---------------- */

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Treino em andamento", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Série atual, carga e descanso na tela de bloqueio durante o treino");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    private void scheduleRestOver() {
        handler.removeCallbacks(restOver);
        AlarmManager alarms = getSystemService(AlarmManager.class);
        PendingIntent alarm = restAlarmIntent();
        alarms.cancel(alarm);
        State s = state;
        if (s == null) return;
        long left = s.restEnd - System.currentTimeMillis();
        if (left <= 0) return;
        // Redraw on time while awake; the alarm also fires with the screen off and the CPU asleep.
        handler.postDelayed(restOver, left + 300);
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, s.restEnd, alarm);
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, s.restEnd, alarm);
        }
    }

    private PendingIntent restAlarmIntent() {
        Intent i = new Intent(this, RestAlarmReceiver.class);
        return PendingIntent.getBroadcast(this, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /**
     * Rest is over: update the card and, when the app is not on screen (phone locked or in another
     * app), vibrate and play the notification sound. With the app open, the app itself beeps.
     */
    void onRestOver() {
        State s = state;
        if (s == null || s.restEnd <= 0 || s.restEnd > System.currentTimeMillis() + 1000) return;
        if (alertedFor != s.restEnd) {
            alertedFor = s.restEnd;
            if (!WorkoutLivePlugin.appVisible) alert();
        }
        render();
    }

    private void alert() {
        PowerManager.WakeLock lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MeuTreino:rest");
        lock.acquire(4000);
        try {
            Vibrator vibrator = getSystemService(Vibrator.class);
            if (vibrator != null && vibrator.hasVibrator()) {
                AudioAttributes alarm = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
                vibrator.vibrate(VibrationEffect.createWaveform(new long[] { 0, 250, 120, 250 }, -1), alarm);
            }
            Ringtone sound = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
            if (sound != null) {
                sound.setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                );
                sound.play();
            }
        } catch (Exception e) {
            // An alert that can't play must never break the workout card.
        }
    }

    private void render() {
        if (state == null) return;
        getSystemService(NotificationManager.class).notify(NOTIFICATION_ID, build());
    }

    private Notification build() {
        State s = state;
        RemoteViews small = new RemoteViews(getPackageName(), R.layout.notification_workout_small);
        RemoteViews big = new RemoteViews(getPackageName(), R.layout.notification_workout_big);
        boolean canLog = s.setIndex >= 0;
        boolean resting = s.restEnd > System.currentTimeMillis();

        for (RemoteViews v : new RemoteViews[] { small, big }) {
            v.setTextViewText(R.id.live_exercise, s.exercise);
            v.setTextViewText(R.id.live_detail, s.detail);
            setClock(v, s, resting);
            v.setViewVisibility(R.id.live_done, canLog ? View.VISIBLE : View.GONE);
            v.setOnClickPendingIntent(R.id.live_done, buttonIntent(ACTION_DONE));
        }
        applyBackground(small, R.id.live_values);
        applyBackground(big, R.id.live_weight, R.id.live_reps);

        small.setTextViewText(R.id.live_values, canLog ? formatWeight(s.weight) + " kg × " + formatReps(s.reps) : "");
        small.setViewVisibility(R.id.live_values, canLog ? View.VISIBLE : View.GONE);

        big.setViewVisibility(R.id.live_controls, canLog ? View.VISIBLE : View.GONE);
        big.setTextViewText(R.id.live_weight, formatWeight(s.weight) + " kg");
        big.setTextViewText(R.id.live_reps, formatReps(s.reps) + " reps");
        big.setOnClickPendingIntent(R.id.live_weight_down, buttonIntent(ACTION_WEIGHT_DOWN));
        big.setOnClickPendingIntent(R.id.live_weight_up, buttonIntent(ACTION_WEIGHT_UP));
        big.setOnClickPendingIntent(R.id.live_reps_down, buttonIntent(ACTION_REPS_DOWN));
        big.setOnClickPendingIntent(R.id.live_reps_up, buttonIntent(ACTION_REPS_UP));
        big.setViewVisibility(R.id.live_next, s.nextLabel != null ? View.VISIBLE : View.GONE);
        if (s.nextLabel != null) big.setTextViewText(R.id.live_next, "Próximo: " + s.nextLabel + " ›");
        big.setOnClickPendingIntent(R.id.live_next, buttonIntent(ACTION_NEXT));

        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openApp = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_workout)
            .setContentTitle(s.exercise)
            .setContentText(s.detail)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(small)
            .setCustomBigContentView(big)
            .setContentIntent(openApp)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    /** Background image behind the content, with white text on top (the image is darkened). */
    private static void applyBackground(RemoteViews v, int... extraTextIds) {
        Bitmap bg = background;
        if (bg == null) {
            v.setViewVisibility(R.id.live_bg, View.GONE);
            return;
        }
        v.setImageViewBitmap(R.id.live_bg, bg);
        v.setViewVisibility(R.id.live_bg, View.VISIBLE);
        if (Build.VERSION.SDK_INT >= 31) v.setViewOutlinePreferredRadius(R.id.live_bg, 12, TypedValue.COMPLEX_UNIT_DIP);
        int[] common = { R.id.live_exercise, R.id.live_detail, R.id.live_clock_label, R.id.live_clock };
        for (int id : common) v.setTextColor(id, Color.WHITE);
        for (int id : extraTextIds) v.setTextColor(id, Color.WHITE);
    }

    /** Rest countdown while resting, otherwise the workout time. */
    private static void setClock(RemoteViews v, State s, boolean resting) {
        long nowWall = System.currentTimeMillis();
        long nowElapsed = SystemClock.elapsedRealtime();
        if (resting) {
            v.setTextViewText(R.id.live_clock_label, "Descanso");
            v.setChronometer(R.id.live_clock, nowElapsed + (s.restEnd - nowWall), null, true);
            v.setChronometerCountDown(R.id.live_clock, true);
        } else {
            boolean justRested = s.restEnd > 0 && nowWall - s.restEnd < 60_000;
            v.setTextViewText(R.id.live_clock_label, justRested ? "Descanso acabou · treino" : "Treino");
            v.setChronometer(R.id.live_clock, nowElapsed - (nowWall - s.sessionStart), null, true);
            v.setChronometerCountDown(R.id.live_clock, false);
        }
    }

    private PendingIntent buttonIntent(String action) {
        Intent i = new Intent(this, WorkoutService.class).setAction(action);
        // Service PendingIntents run without unlocking the phone (activities would ask to unlock).
        return PendingIntent.getService(this, action.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static String formatWeight(Double w) {
        if (w == null) return "—";
        return new DecimalFormat("0.##", new DecimalFormatSymbols(Locale.forLanguageTag("pt-BR"))).format(w);
    }

    private static String formatReps(Integer r) {
        return r == null ? "—" : String.valueOf(r);
    }
}
