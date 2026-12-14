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
        /** What to show after "Próximo" (sent by the app ahead of time). */
        State nextState;
    }

    static final double WEIGHT_STEP = 2.5;
    private static final long REST_OVER_LABEL_MS = 60_000;

    private static final String CHANNEL = "treino-ativo";
    private static final int NOTIFICATION_ID = 7001;
    private static final String ACTION_WEIGHT_DOWN = "weightDown";
    private static final String ACTION_WEIGHT_UP = "weightUp";
    private static final String ACTION_REPS_DOWN = "repsDown";
    private static final String ACTION_REPS_UP = "repsUp";
    private static final String ACTION_DONE = "done";
    private static final String ACTION_NEXT = "next";
    private static final String ACTION_REST_MINUS = "restMinus";
    private static final String ACTION_REST_PLUS = "restPlus";
    private static final String ACTION_REST_SKIP = "restSkip";
    private static final long REST_STEP = 15000;
    private static final String ACTION_MUSIC_PREV = "musicPrev";
    private static final String ACTION_MUSIC_PLAY = "musicPlay";
    private static final String ACTION_MUSIC_NEXT = "musicNext";

    static volatile WorkoutService instance;
    /** App background image, cropped and darkened for the notification; null = plain card. */
    static volatile Bitmap background;
    /** Average colour of the (darkened) background: paints the whole card around the image. */
    static volatile int backgroundColor;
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
    /** End of the last rest, kept for the "Descanso acabou" label after the app clears it. */
    private long lastRestEnd;
    private final Runnable hideRestOver = this::render;
    private MusicWatcher music;
    /** Last ± tap on the card: app updates arriving right after it must not undo the new value. */
    private long lastEditAt;
    private String lastEditKey = "";
    /** Rest changed on the card: late updates from the app keep the card's rest for a moment. */
    private long restEditAt;
    /** Exercise left with "Próximo": late updates still showing it are ignored for a while. */
    private String leftUid;
    private long leftAt;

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
            music = new MusicWatcher(this, this::render);
            music.start();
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
        if (leftUid != null) {
            // The app may still be asleep and send the exercise we just left: keep the new one.
            if (s.uid.equals(leftUid) && SystemClock.uptimeMillis() - leftAt < 5000) return;
            leftUid = null;
        }
        if (old != null && SystemClock.uptimeMillis() - restEditAt < 3000) s.restEnd = old.restEnd;
        if (s.restEnd > 0) lastRestEnd = s.restEnd;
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

    /** Notification access may have been granted or revoked in the settings. */
    void restartMusic() {
        if (music != null) music.start();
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
        Bitmap one = Bitmap.createScaledBitmap(out, 1, 1, true);
        backgroundColor = one.getPixel(0, 0);
        one.recycle();
        return out;
    }

    void finish() {
        if (music != null) music.stop();
        handler.removeCallbacks(restOver);
        handler.removeCallbacks(hideRestOver);
        getSystemService(AlarmManager.class).cancel(restAlarmIntent());
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
        if (instance == this) instance = null;
    }

    /* ---------------- buttons ---------------- */

    private void onButton(String action) {
        if (music != null) {
            switch (action) {
                case ACTION_MUSIC_PREV:
                    music.previous();
                    return;
                case ACTION_MUSIC_PLAY:
                    music.playPause();
                    return;
                case ACTION_MUSIC_NEXT:
                    music.next();
                    return;
                default:
                    break;
            }
        }
        State s = state;
        if (s == null) return;
        if (ACTION_REST_MINUS.equals(action) || ACTION_REST_PLUS.equals(action) || ACTION_REST_SKIP.equals(action)) {
            long now = System.currentTimeMillis();
            if (s.restEnd <= now) return;
            int seconds;
            if (ACTION_REST_PLUS.equals(action)) {
                s.restEnd += REST_STEP;
                seconds = 15;
            } else if (ACTION_REST_MINUS.equals(action) && s.restEnd - REST_STEP > now + 1000) {
                s.restEnd -= REST_STEP;
                seconds = -15;
            } else {
                s.restEnd = 0; // skipped (or −15s past the end): no "Descanso acabou" either
                seconds = 0;
            }
            lastRestEnd = s.restEnd;
            if (s.nextState != null) s.nextState.restEnd = s.restEnd;
            restEditAt = SystemClock.uptimeMillis();
            JSObject data = new JSObject();
            data.put("type", "rest");
            data.put("uid", s.uid);
            data.put("setIndex", s.setIndex);
            data.put("seconds", seconds);
            WorkoutLivePlugin.emit(data);
            render();
            scheduleRestOver();
            return;
        }
        if (ACTION_NEXT.equals(action)) {
            if (s.nextLabel == null) return;
            emit("next", s);
            State n = s.nextState;
            if (n != null) {
                // Switch right away; the app follows when it runs.
                n.restEnd = Math.max(n.restEnd, s.restEnd);
                leftUid = s.uid;
                leftAt = SystemClock.uptimeMillis();
                state = n;
                render();
                scheduleRestOver();
            }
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
        lastRestEnd = s.restEnd;
        if (alertedFor != s.restEnd) {
            alertedFor = s.restEnd;
            if (!WorkoutLivePlugin.appVisible) alert();
        }
        render();
        // The "Descanso acabou" label goes away after a minute.
        handler.removeCallbacks(hideRestOver);
        handler.postDelayed(hideRestOver, REST_OVER_LABEL_MS + 500);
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
            setClock(v, s, resting, lastRestEnd);
            v.setViewVisibility(R.id.live_done, canLog ? View.VISIBLE : View.GONE);
            v.setOnClickPendingIntent(R.id.live_done, buttonIntent(ACTION_DONE));
        }
        applyBackground(small, R.id.live_values);
        applyBackground(big, R.id.live_weight, R.id.live_reps, R.id.live_track);

        small.setTextViewText(R.id.live_values, canLog ? formatWeight(s.weight) + " kg × " + formatReps(s.reps) : "");
        small.setViewVisibility(R.id.live_values, canLog ? View.VISIBLE : View.GONE);

        big.setViewVisibility(R.id.live_controls, canLog ? View.VISIBLE : View.GONE);
        big.setTextViewText(R.id.live_weight, formatWeight(s.weight) + " kg");
        big.setTextViewText(R.id.live_reps, formatReps(s.reps) + " reps");
        big.setOnClickPendingIntent(R.id.live_weight_down, buttonIntent(ACTION_WEIGHT_DOWN));
        big.setOnClickPendingIntent(R.id.live_weight_up, buttonIntent(ACTION_WEIGHT_UP));
        big.setOnClickPendingIntent(R.id.live_reps_down, buttonIntent(ACTION_REPS_DOWN));
        big.setOnClickPendingIntent(R.id.live_reps_up, buttonIntent(ACTION_REPS_UP));
        big.setViewVisibility(R.id.live_rest_controls, resting ? View.VISIBLE : View.GONE);
        big.setOnClickPendingIntent(R.id.live_rest_minus, buttonIntent(ACTION_REST_MINUS));
        big.setOnClickPendingIntent(R.id.live_rest_plus, buttonIntent(ACTION_REST_PLUS));
        big.setOnClickPendingIntent(R.id.live_rest_skip, buttonIntent(ACTION_REST_SKIP));
        big.setViewVisibility(R.id.live_next, s.nextLabel != null ? View.VISIBLE : View.GONE);
        if (s.nextLabel != null) big.setTextViewText(R.id.live_next, "Próximo: " + s.nextLabel + " ›");
        big.setOnClickPendingIntent(R.id.live_next, buttonIntent(ACTION_NEXT));

        String title = music != null ? music.title() : null;
        String artist = music != null ? music.artist() : null;
        Boolean playing = music != null ? music.playing() : null;
        big.setTextViewText(R.id.live_track, title != null ? "♪ " + title + (artist != null ? " · " + artist : "") : "♪");
        big.setTextViewText(R.id.live_play, playing == null ? "⏯" : playing ? "⏸" : "▶");
        big.setOnClickPendingIntent(R.id.live_prev, buttonIntent(ACTION_MUSIC_PREV));
        big.setOnClickPendingIntent(R.id.live_play, buttonIntent(ACTION_MUSIC_PLAY));
        big.setOnClickPendingIntent(R.id.live_music_next, buttonIntent(ACTION_MUSIC_NEXT));

        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openApp = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_workout)
            .setContentTitle(s.exercise)
            .setContentText(s.detail)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(small)
            .setCustomBigContentView(big)
            .setContentIntent(openApp)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            // Not setSilent(): it puts the card in a "silent" group that lock screens collapse.
            // The channel has no sound or vibration, and setOnlyAlertOnce keeps updates quiet.
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setShowWhen(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (background != null) {
            // Foreground service cards may be colorized: the whole card (header and margins included)
            // takes the image's colour, so the image reads as the card's background.
            builder.setColorized(true).setColor(backgroundColor);
        }
        return builder.build();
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
    /** Rest countdown while resting; "Descanso acabou" for a minute after; otherwise nothing. */
    private static void setClock(RemoteViews v, State s, boolean resting, long lastRestEnd) {
        long nowWall = System.currentTimeMillis();
        if (resting) {
            v.setViewVisibility(R.id.live_clock_label, View.VISIBLE);
            v.setViewVisibility(R.id.live_clock, View.VISIBLE);
            v.setTextViewText(R.id.live_clock_label, "Descanso");
            v.setChronometer(R.id.live_clock, SystemClock.elapsedRealtime() + (s.restEnd - nowWall), null, true);
            v.setChronometerCountDown(R.id.live_clock, true);
            return;
        }
        v.setChronometer(R.id.live_clock, SystemClock.elapsedRealtime(), null, false);
        v.setViewVisibility(R.id.live_clock, View.GONE);
        boolean justRested = lastRestEnd > 0 && nowWall - lastRestEnd < REST_OVER_LABEL_MS;
        v.setViewVisibility(R.id.live_clock_label, justRested ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.live_clock_label, "Descanso acabou");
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
