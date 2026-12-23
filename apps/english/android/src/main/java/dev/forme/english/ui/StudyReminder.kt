package dev.forme.english.ui

import android.Manifest
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import android.text.format.DateFormat
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import dev.forme.english.R
import dev.forme.english.Reminders
import java.time.LocalTime

@Composable
internal fun ReminderButton(expanded: Boolean, onClick: () -> Unit) {
    val colors = EnglishTheme.colors
    Row(
        Modifier.background(if (expanded) colors.mark else colors.backdrop, RoundedCornerShape(6.dp))
            .pressable(true, Role.Button, onClick).heightIn(min = 44.dp).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(painterResource(R.drawable.ic_reminder), null, tint = colors.ink, modifier = Modifier.size(17.dp))
        Spacer(Modifier.width(5.dp))
        Text(if (expanded) "닫기" else "알림", fontSize = 15.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
internal fun StudyReminder(studied: Boolean) {
    val context = LocalContext.current
    val reminders = remember(context) { Reminders(context) }
    var allowed by remember { mutableStateOf(reminders.allowed) }
    var enabled by remember { mutableStateOf(reminders.enabled) }
    var time by remember { mutableStateOf(reminders.time) }
    var failed by rememberSaveable { mutableStateOf(false) }
    var picking by rememberSaveable { mutableStateOf(false) }
    val colors = EnglishTheme.colors

    fun save(value: LocalTime, turnOn: Boolean) {
        reminders.save(value, turnOn)
        time = reminders.time
        enabled = reminders.enabled
        failed = turnOn && !enabled
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        allowed = reminders.allowed
        if (it && allowed) save(time, true)
    }
    LifecycleResumeEffect(Unit) {
        allowed = reminders.allowed
        enabled = reminders.enabled
        onPauseOrDispose {}
    }
    if (picking) {
        DisposableEffect(context) {
            val dialog = TimePickerDialog(context, { _, hour, minute ->
                save(LocalTime.of(hour, minute), enabled)
            }, time.hour, time.minute, DateFormat.is24HourFormat(context))
            dialog.setOnDismissListener { picking = false }
            dialog.show()
            onDispose { dialog.dismiss() }
        }
    }
    var asked by remember { mutableStateOf(reminders.asked) }
    val active = enabled && allowed
    val blocked = !allowed && (asked || enabled ||
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
    Column(Modifier.fillMaxWidth().padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("매일 학습 알림  " + if (active) "켜짐" else "꺼짐", fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(
            when {
                blocked -> "기기 설정에서 Lineglow의 학습 알림을 허용해 주세요."
                failed -> "알림을 예약하지 못했어요. 다시 켜 주세요."
                studied && active -> "오늘은 이미 마쳤어요. 내일부터 한 번씩 알려드려요."
                else -> "아직 한 번도 마치지 않은 날에만 알려드려요. 기기 상태에 따라 조금 늦을 수 있어요."
            },
            color = colors.muted, fontSize = 15.sp, lineHeight = 22.sp,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SecondaryButton("매일 $time", { picking = true }, Modifier.weight(1f))
            PrimaryButton(when {
                blocked -> "설정 열기"
                active -> "끄기"
                else -> "켜기"
            }, {
                when {
                    blocked -> context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
                    active -> save(time, false)
                    allowed -> save(time, true)
                    else -> {
                        asked = true
                        reminders.asked = true
                        permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }
            }, Modifier.weight(1f))
        }
    }
}
