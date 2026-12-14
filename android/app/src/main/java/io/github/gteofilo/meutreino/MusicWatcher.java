package io.github.gteofilo.meutreino;

import android.content.ComponentName;
import android.content.Context;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import androidx.core.app.NotificationManagerCompat;
import java.util.List;

/**
 * Music controls for the workout card. Commands work with any player (Spotify, YouTube Music…)
 * as media keys, like Bluetooth headphones. With notification access granted, it also follows
 * the player's session to show the song and the play/pause state.
 */
final class MusicWatcher {

    private final Context ctx;
    private final Runnable onChange;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaSessionManager sessions;
    private MediaController controller;

    private final MediaSessionManager.OnActiveSessionsChangedListener sessionsListener = this::pick;
    private final MediaController.Callback callback = new MediaController.Callback() {
        @Override
        public void onMetadataChanged(MediaMetadata metadata) {
            onChange.run();
        }

        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            onChange.run();
        }

        @Override
        public void onSessionDestroyed() {
            refresh();
        }
    };

    MusicWatcher(Context ctx, Runnable onChange) {
        this.ctx = ctx;
        this.onChange = onChange;
    }

    static boolean hasAccess(Context c) {
        return NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName());
    }

    private ComponentName listener() {
        return new ComponentName(ctx, MediaListener.class);
    }

    /** Starts following the player (no-op without notification access). Safe to call again. */
    void start() {
        stop();
        if (!hasAccess(ctx)) return;
        try {
            sessions = ctx.getSystemService(MediaSessionManager.class);
            sessions.addOnActiveSessionsChangedListener(sessionsListener, listener(), handler);
            pick(sessions.getActiveSessions(listener()));
        } catch (SecurityException e) {
            sessions = null; // access was revoked in the meantime
        }
    }

    void stop() {
        if (sessions != null) sessions.removeOnActiveSessionsChangedListener(sessionsListener);
        sessions = null;
        setController(null);
    }

    private void refresh() {
        if (sessions == null) return;
        try {
            pick(sessions.getActiveSessions(listener()));
        } catch (SecurityException e) {
            setController(null);
        }
    }

    /** The player that is playing; otherwise the most recent one. */
    private void pick(List<MediaController> list) {
        MediaController best = null;
        if (list != null) {
            for (MediaController c : list) {
                if (c.getPackageName().equals(ctx.getPackageName())) continue;
                PlaybackState st = c.getPlaybackState();
                if (st != null && st.getState() == PlaybackState.STATE_PLAYING) {
                    best = c;
                    break;
                }
                if (best == null) best = c;
            }
        }
        setController(best);
        onChange.run();
    }

    private void setController(MediaController c) {
        if (controller != null) controller.unregisterCallback(callback);
        controller = c;
        if (c != null) c.registerCallback(callback, handler);
    }

    /** Song title, or null when unknown. */
    String title() {
        MediaMetadata m = controller != null ? controller.getMetadata() : null;
        return m != null ? m.getString(MediaMetadata.METADATA_KEY_TITLE) : null;
    }

    String artist() {
        MediaMetadata m = controller != null ? controller.getMetadata() : null;
        return m != null ? m.getString(MediaMetadata.METADATA_KEY_ARTIST) : null;
    }

    /** true/false when known, null without notification access. */
    Boolean playing() {
        if (controller == null) return null;
        PlaybackState st = controller.getPlaybackState();
        return st != null && st.getState() == PlaybackState.STATE_PLAYING;
    }

    void playPause() {
        Boolean p = playing();
        if (p == null) {
            key(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE);
        } else if (p) {
            controller.getTransportControls().pause();
        } else {
            controller.getTransportControls().play();
        }
    }

    void next() {
        if (controller != null) controller.getTransportControls().skipToNext();
        else key(KeyEvent.KEYCODE_MEDIA_NEXT);
    }

    void previous() {
        if (controller != null) controller.getTransportControls().skipToPrevious();
        else key(KeyEvent.KEYCODE_MEDIA_PREVIOUS);
    }

    /** Same as a headphone button: goes to the player that played last. */
    private void key(int code) {
        AudioManager audio = ctx.getSystemService(AudioManager.class);
        long t = SystemClock.uptimeMillis();
        audio.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0));
        audio.dispatchMediaKeyEvent(new KeyEvent(t, t, KeyEvent.ACTION_UP, code, 0));
    }
}
