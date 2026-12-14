package io.github.gteofilo.meutreino;

import android.service.notification.NotificationListenerService;

/**
 * Exists only so the user can grant "Acesso a notificações": Android lets apps with that access
 * see the music player's session (song name, artist, play/pause state) for the workout card.
 * The app never reads other notifications.
 */
public class MediaListener extends NotificationListenerService {}
