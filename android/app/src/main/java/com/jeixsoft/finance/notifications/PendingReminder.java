package com.jeixsoft.finance.notifications;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.jeixsoft.finance.MainActivity;
import com.jeixsoft.finance.R;

/**
 * Recordatorio de "Por confirmar": mientras haya movimientos sin confirmar,
 * avisa cada 10 minutos. La app le dice cuántos hay al abrir y al confirmar
 * o descartar; el lector suma uno por cada notificación nueva del banco.
 * Con 0 pendientes (o sin sesión) se apaga y quita el aviso.
 */
public final class PendingReminder {

    private static final String TAG = "JxPendingReminder";
    private static final String PREFS = "jx_pending_reminder";
    private static final String KEY_COUNT = "count";
    private static final String CHANNEL_ID = "por_confirmar";
    private static final int NOTIFICATION_ID = 4210;
    private static final long INTERVAL_MS = 10 * 60 * 1000;

    // Ruta que abre la app al tocar el aviso
    static final String EXTRA_ROUTE = "jx_route";
    static final String ROUTE_INBOX = "/inbox";

    private PendingReminder() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static int getCount(Context context) {
        return prefs(context).getInt(KEY_COUNT, 0);
    }

    /** Cantidad real de pendientes (la manda la app). */
    public static void setCount(Context context, int count) {
        int previous = getCount(context);
        prefs(context).edit().putInt(KEY_COUNT, Math.max(0, count)).apply();
        if (count <= 0) {
            cancel(context);
        } else if (previous <= 0 || !isScheduled(context)) {
            schedule(context);
        }
    }

    /** Llegó un movimiento nuevo del banco: hay al menos uno más por confirmar. */
    public static void bump(Context context) {
        setCount(context, getCount(context) + 1);
    }

    /** Al encender el celular o actualizar la app: retoma el recordatorio si hay pendientes. */
    public static void restore(Context context) {
        if (getCount(context) > 0) schedule(context);
    }

    // Próximo aviso en 10 minutos. Exacto si el usuario permite "Alarmas y
    // recordatorios"; si no, aproximado (Android puede correrlo unos minutos)
    static void schedule(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        long at = SystemClock.elapsedRealtime() + INTERVAL_MS;
        PendingIntent pi = alarmIntent(context, 0);
        if (canBeExact(context)) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        }
    }

    public static boolean canBeExact(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return alarms != null && alarms.canScheduleExactAlarms();
    }

    private static boolean isScheduled(Context context) {
        return alarmIntent(context, PendingIntent.FLAG_NO_CREATE) != null;
    }

    public static void cancel(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = alarmIntent(context, PendingIntent.FLAG_NO_CREATE);
        if (alarms != null && pi != null) {
            alarms.cancel(pi);
            pi.cancel();
        }
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID);
    }

    private static PendingIntent alarmIntent(Context context, int extraFlags) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT | extraFlags);
    }

    /** Lo llama la alarma: muestra el aviso y programa el siguiente. */
    static void fire(Context context) {
        int count = getCount(context);
        if (count <= 0 || !PendingStore.get(context).hasSession()) {
            cancel(context);
            return;
        }
        show(context, count);
        schedule(context);
    }

    private static void show(Context context, int count) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            Log.w(TAG, "Sin permiso para mostrar notificaciones");
            return;
        }

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null && Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Por confirmar", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Te recuerda cada 10 minutos los movimientos del banco que faltan por confirmar");
            manager.createNotificationChannel(channel);
        }

        Intent open = new Intent(context, MainActivity.class);
        open.putExtra(EXTRA_ROUTE, ROUTE_INBOX);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        String title = count == 1 ? "Tienes 1 movimiento por confirmar" : "Tienes " + count + " movimientos por confirmar";
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_tuplata)
            .setColor(0xFF3C63F2)
            .setContentTitle(title)
            .setContentText("Entra a TuPlataAlDia y confírmalos para tener tus cuentas al día.")
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setCategory(NotificationCompat.CATEGORY_REMINDER);

        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException e) {
            Log.w(TAG, "No se pudo mostrar el aviso", e);
        }
    }
}
