package dev.forme.english.ui

import android.content.ActivityNotFoundException
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.forme.english.AppViewModel
import dev.forme.english.ExportStatus
import java.time.LocalDate

@Composable
fun ExportRecordsButton(viewModel: AppViewModel) {
    val status by viewModel.exportStatus.collectAsStateWithLifecycle()
    var pickerUnavailable by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(CreateDocument("application/json")) { uri ->
        if (uri != null) viewModel.exportRecords(uri)
    }
    SecondaryButton(
        text = "학습 기록 내보내기",
        modifier = Modifier.padding(top = 24.dp),
        enabled = status != ExportStatus.Saving,
        onClick = {
            viewModel.beginExportSelection()
            pickerUnavailable = false
            try {
                picker.launch("lineglow-${LocalDate.now()}.json")
            } catch (_: ActivityNotFoundException) {
                pickerUnavailable = true
            }
        },
    )
    val message = if (pickerUnavailable) "파일 저장 화면을 열 수 없어요." else when (status) {
        ExportStatus.Idle -> null
        ExportStatus.Saving -> "학습 기록을 저장하고 있어요."
        ExportStatus.Saved -> "학습 기록을 저장했어요."
        ExportStatus.Failed -> "파일을 저장하지 못했어요. 저장 위치와 남은 공간을 확인하고 다시 시도해 주세요."
    }
    if (message != null) Text(message, modifier = Modifier.padding(top = 8.dp))
}
