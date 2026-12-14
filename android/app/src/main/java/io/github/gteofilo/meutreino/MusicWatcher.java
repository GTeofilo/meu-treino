package io.github.gteofilo.meutreino;

import android.content.Context;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;

/**
 * Music controls for the workout card. Commands work with any player (Spotify, YouTube Music…)
 * as media keys, like Bluetooth headphones. No special permission: the song name is not read
 * (that needs notification access, which Play Protect blocks for apps installed from outside the Play Store).
 */
final class MusicWatcher {

    private final Context ctx;
    private final Runnable onChange;
    private final Handler handler = new Handler(Looper.getMainLooper());

    MusicWatcher(Context ctx, Runnable onChange) {
        this.ctx = ctx;
        this.onChange = onChange;
    }

    void start() {}

    void stop() {
        handler.removeCallbacksAndMessages(null);
    }

    String title() {
        return null;
    }

    String artist() {
        return null;
    }

    /** Whether some app is playing audio right now. */
    Boolean playing() {
        AudioManager audio = ctx.getSystemService(AudioManager.class);
        return audio != null && audio.isMusicActive();
    }

    void playPause() {
        key(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE);
    }

    void next() {
        key(KeyEvent.KEYCODE_MEDIA_NEXT);
    }

    void previous() {
        key(KeyEvent.KEYCODE_MEDIA_PREVIOUS);
    }

    /** Same as a headphone button: goes to the player that played last. */
    private void key(int code) {
        AudioManager audio = ctx.getSystemService(AudioManager.class);
        long t = SystemClock.uptimeMillis();
        audio.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0));
        audio.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0));
        // The player takes a moment to start/stop: update the ⏯ icon afterwards.
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(onChange, 700);
        handler.postDelayed(onChange, 2000);
    }
}
