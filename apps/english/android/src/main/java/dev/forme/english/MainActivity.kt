package dev.forme.english

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.forme.english.pack.Pack
import dev.forme.english.study.LearningRecords
import dev.forme.english.study.recoveryDay
import dev.forme.english.study.recordSummary
import dev.forme.english.study.todayPlan
import dev.forme.english.ui.EnglishIcons
import dev.forme.english.ui.EnglishTheme
import dev.forme.english.ui.ExportRecordsButton
import dev.forme.english.ui.HomeScreen
import dev.forme.english.ui.ReadingActions
import dev.forme.english.ui.ReadingScreen
import dev.forme.english.ui.RecordScreen
import dev.forme.english.ui.WordSessionActions
import dev.forme.english.ui.WordSessionScreen
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    private var homeRequest by mutableStateOf(0)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == OPEN_TODAY) homeRequest++
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        Reminders(applicationContext).restoreIfNeeded()
        setContent {
            EnglishTheme {
                AppRoot(homeRequest)
            }
        }
    }
}

private enum class Tab { Today, Record }

@Composable
private fun AppRoot(homeRequest: Int, viewModel: AppViewModel = viewModel()) {
    val packState by viewModel.pack.collectAsStateWithLifecycle()
    val records by viewModel.records.collectAsStateWithLifecycle()
    val active by viewModel.active.collectAsStateWithLifecycle()
    // 자정을 넘겨 앱으로 돌아오면 새 날의 할 일로 다시 계산한다. 날짜는 기기 시간대 기준이다.
    var today by remember { mutableStateOf(LocalDate.now()) }
    LifecycleResumeEffect(Unit) {
        today = LocalDate.now()
        viewModel.setForeground(true)
        onPauseOrDispose { viewModel.setForeground(false) }
    }

    androidx.compose.runtime.LaunchedEffect(active == null) {
        if (active == null) today = LocalDate.now()
    }
    val loaded = packState as? PackState.Loaded
    val currentRecords = records
    when {
        packState is PackState.Failed -> PackFailure((packState as PackState.Failed).message)
        // 묶음이나 기록을 읽는 동안은 바탕만 보인다(약 1초)
        loaded == null || currentRecords == null -> Box(Modifier.fillMaxSize().background(EnglishTheme.colors.surface))
        else -> when (val session = active) {
            is WordRun -> {
                val practice = if (session.state.finished) todayPlan(loaded.pack, currentRecords, today).practice else null
                WordSessionScreen(
                    session.state,
                    viewModel.speech,
                    recovery = if (session.state.finished) recoveryDay(currentRecords, today) else null,
                    actions = WordSessionActions(
                        onHint = viewModel::showHint,
                        onOpenChoices = viewModel::openChoices,
                        onAnswer = viewModel::answer,
                        onSubmitMeaning = viewModel::submitMeaning,
                        onNext = viewModel::nextWord,
                        onFinish = viewModel::finishWords,
                        practiceLabel = practice?.practiceLabel,
                        onPractice = practice?.let { task ->
                            {
                                viewModel.finishWords()
                                viewModel.start(task, loaded.pack)
                            }
                        },
                        onClose = viewModel::close,
                    ),
                )
            }
            is ReadRun -> ReadingScreen(
                run = session.run,
                short = session.short,
                added = session.added,
                wordbook = currentRecords.wordbook.toSet(),
                started = currentRecords.words.map { it.wordId }.toSet(),
                wordNames = loaded.pack.words.associate { it.id to it.word },
                speech = viewModel.speech,
                actions = ReadingActions(
                    onStartQuestions = viewModel::startQuestions,
                    onChoose = viewModel::choose,
                    onNext = viewModel::nextQuestion,
                    onFinish = viewModel::finishReading,
                    onClose = viewModel::close,
                    onSetInWordbook = viewModel::setInWordbook,
                ),
            )
            null -> MainTabs(loaded.pack, currentRecords, today, viewModel, homeRequest)
        }
    }
}

@Composable
private fun MainTabs(pack: Pack, records: LearningRecords, today: LocalDate, viewModel: AppViewModel, homeRequest: Int) {
    val colors = EnglishTheme.colors
    var tab by rememberSaveable(homeRequest) { mutableStateOf(Tab.Today) }
    val achievement by viewModel.achievement.collectAsStateWithLifecycle()
    BackHandler(enabled = tab == Tab.Record) { tab = Tab.Today }
    Column(Modifier.fillMaxSize().background(colors.surface).statusBarsPadding()) {
        Box(Modifier.weight(1f)) {
            when (tab) {
                Tab.Today -> HomeScreen(
                    plan = todayPlan(pack, records, today),
                    onStart = { task -> viewModel.start(task, pack) },
                    achievement = achievement,
                    onCelebrated = viewModel::dismissAchievement,
                    homeRequest = homeRequest,
                )
                Tab.Record -> RecordScreen(recordSummary(records, today), today) {
                    if (BuildConfig.DEBUG) ExportRecordsButton(viewModel)
                }
            }
        }
        HorizontalDivider(color = colors.line)
        Row(Modifier.fillMaxWidth().background(colors.surface).navigationBarsPadding()) {
            TabButton("오늘", EnglishIcons.Today, tab == Tab.Today, Modifier.weight(1f)) { tab = Tab.Today }
            TabButton("기록", EnglishIcons.Chart, tab == Tab.Record, Modifier.weight(1f)) {
                viewModel.dismissAchievement()
                tab = Tab.Record
            }
        }
    }
}

@Composable
private fun TabButton(label: String, icon: ImageVector, active: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val colors = EnglishTheme.colors
    val tint = if (active) colors.ink else colors.muted
    Column(
        modifier = modifier
            .height(64.dp)
            .semantics { selected = active }
            .clickable(role = Role.Tab, onClick = onClick),
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(24.dp))
        Text(label, style = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium, color = tint))
    }
}

/** 앱에 넣은 묶음은 JVM 테스트로 검사하므로 정상 빌드에서는 생기지 않는다. 생기면 다시 설치를 안내한다. */
@Composable
private fun PackFailure(message: String) {
    Box(
        Modifier
            .fillMaxSize()
            .background(EnglishTheme.colors.surface)
            .safeDrawingPadding()
            .padding(20.dp),
    ) {
        Text(
            "학습 자료를 읽지 못했어요. 앱을 다시 설치해 주세요.\n($message)",
            style = TextStyle(fontSize = 15.sp, lineHeight = 23.sp, color = EnglishTheme.colors.ink),
        )
    }
}
