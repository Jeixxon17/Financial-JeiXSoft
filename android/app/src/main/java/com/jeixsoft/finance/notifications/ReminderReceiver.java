package com.jeixsoft.finance.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarma del recordatorio de "Por confirmar" (cada 10 minutos mientras haya pendientes). */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        PendingReminder.fire(context);
    }
}
