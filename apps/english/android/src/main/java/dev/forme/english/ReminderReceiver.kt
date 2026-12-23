package dev.forme.english

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.edit
import dev.forme.english.data.LearningDatabase
import dev.forme.english.study.isDue
import dev.forme.english.study.nextReminder
import dev.forme.english.study.readReminderDays
import dev.forme.english.study.registerReminder
import dev.forme.english.study.reminderText
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val CHANNEL = "daily_study"
private const val NOTICE_ID = 19
internal const val OPEN_TODAY = "dev.forme.english.OPEN_TODAY"
private const val DELIVER = "dev.forme.english.STUDY_REMINDER"

internal class Reminders(private val context: Context) {
    private val prefs = context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE)
    private val notices = context.getSystemService(NotificationManager::class.java)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    var asked: Boolean
        get() = prefs.getBoolean("asked", false)
        set(value) { prefs.edit { putBoolean("asked", value) } }
    val enabled get() = prefs.getBoolean("enabled", false)
    val time: LocalTime get() = LocalTime.ofSecondOfDay(prefs.getInt("time", 20 * 3600).toLong())
    val allowed get() = notices.areNotificationsEnabled() &&
        notices.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE

    fun save(time: LocalTime, enabled: Boolean) {
        prefs.edit {
            putInt("time", time.toSecondOfDay())
            putBoolean("enabled", enabled)
        }
        schedule()
    }

    // 강제 종료 뒤에는 이전 예약이 취소될 수 있다. 이미 발송을 기다리는 예약은 건드리지 않는다.
    fun restoreIfNeeded() {
        if (!enabled) return
        val intent = Intent(context, ReminderReceiver::class.java).setAction(DELIVER)
        if (PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE) == null) {
            schedule()
        }
    }

    fun schedule() {
        val intent = Intent(context, ReminderReceiver::class.java).setAction(DELIVER)
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        if (!enabled) {
            val operation = PendingIntent.getBroadcast(context, 0, intent, flags)
            alarms.cancel(operation)
            operation.cancel()
            notices.cancel(NOTICE_ID)
            return
        }
        val next = nextReminder(ZonedDateTime.now(), time)
        val at = next.toInstant().toEpochMilli()
        intent.putExtra("at", at)
        val registered = registerReminder {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, PendingIntent.getBroadcast(context, 0, intent, flags))
        }
        if (!registered) prefs.edit { putBoolean("enabled", false) }
    }

    fun completed(date: LocalDate) {
        prefs.edit { putLong("completed", date.toEpochDay()) }
        notices.cancel(NOTICE_ID)
    }

    fun deliver(at: Long, studied: Set<LocalDate>) {
        val now = ZonedDateTime.now()
        val date = now.toLocalDate()
        // 기록을 읽는 도중 공부를 마치거나 알림을 껐을 수 있다.
        if (!enabled || !allowed || !isDue(at, time, now) || prefs.getLong("completed", -1) == date.toEpochDay()) return
        val text = reminderText(date, studied, LocalDate.ofEpochDay(prefs.getLong("sent", -1))) ?: return
        val open = Intent(context, MainActivity::class.java).setAction(OPEN_TODAY)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val notification = Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_reminder)
            .setContentTitle("오늘의 영어")
            .setContentText(text)
            .setAutoCancel(true)
            .setTimeoutAfter(date.plusDays(1).atStartOfDay(now.zone).toInstant().toEpochMilli() - now.toInstant().toEpochMilli())
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .build()
        if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        notices.createNotificationChannel(NotificationChannel(CHANNEL, "매일 학습", NotificationManager.IMPORTANCE_DEFAULT))
        notices.notify(NOTICE_ID, notification)
        prefs.edit { putLong("sent", date.toEpochDay()) }
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val reminders = Reminders(context)
        if (!reminders.enabled) return
        reminders.schedule()
        if (intent.action != DELIVER || !reminders.allowed) return
        val at = intent.getLongExtra("at", -1)
        if (!isDue(at, reminders.time, ZonedDateTime.now())) return

        // 다음 예약은 이미 잡았다. 완료 여부를 읽지 못한 날에는 알림을 건너뛴다.
        val pending = goAsync()
        CoroutineScope(Dispatchers.Main).launch {
            try {
                val days = readReminderDays {
                    withContext(Dispatchers.IO) {
                        val db = LearningDatabase.open(context)
                        try {
                            db.dao().completedDays().mapTo(mutableSetOf<LocalDate>(), LocalDate::ofEpochDay)
                        } finally {
                            db.close()
                        }
                    }
                }
                if (days != null) reminders.deliver(at, days)
            } catch (_: android.database.sqlite.SQLiteException) {
                return@launch
            } catch (_: SecurityException) {
                return@launch
            } finally {
                pending.finish()
            }
        }
    }
}
