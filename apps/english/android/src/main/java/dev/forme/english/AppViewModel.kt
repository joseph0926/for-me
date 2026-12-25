package dev.forme.english

import dev.forme.english.study.DailyAchievement
import dev.forme.english.study.firstAchievement
import dev.forme.english.study.practiceWords
import android.app.Application
import android.database.sqlite.SQLiteException
import android.net.Uri
import android.os.SystemClock
import java.io.IOException
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.forme.english.data.LearningDatabase
import dev.forme.english.data.LearningStore
import dev.forme.english.pack.Pack
import dev.forme.english.pack.loadPack
import dev.forme.english.speech.Speech
import dev.forme.english.study.LearningRecords
import dev.forme.english.study.Grade
import dev.forme.english.study.Phase
import dev.forme.english.study.ReadingPhase
import dev.forme.english.study.ReadingRun
import dev.forme.english.study.SessionKind
import dev.forme.english.study.SessionMode
import dev.forme.english.study.TaskKind
import dev.forme.english.study.TodayTask
import dev.forme.english.study.WordSession
import dev.forme.english.study.dueWords
import dev.forme.english.study.todayPlan
import dev.forme.english.study.newWordQueue
import dev.forme.english.study.sessionRandom
import java.time.LocalDate
import kotlinx.coroutines.Job
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

enum class ExportStatus { Idle, Saving, Saved, Failed }

sealed interface PackState {
    data object Loading : PackState
    data class Loaded(val pack: Pack) : PackState
    data class Failed(val message: String) : PackState
}

/** 지금 열린 학습. sessionId는 기록에 학습 한 번을 만든 뒤의 번호다. */
sealed interface ActiveSession {
    val sessionId: Long
}

data class WordRun(
    override val sessionId: Long,
    val state: WordSession,
    // 선택지를 연 시각. 즉답(4초 안) 판정에 쓴다.
    val choicesOpenedAtMillis: Long = 0,
) : ActiveSession

/** added는 이번 지문에서 단어장에 넣은 단어 id다(결과 화면에 보여 줌). short가 참이면 오늘의 지문이 아니라 짧은 글이다. */
data class ReadRun(
    override val sessionId: Long,
    val run: ReadingRun,
    val added: List<String> = emptyList(),
    val short: Boolean = false,
) : ActiveSession

/** 새 단어 익히기에서 같은 단어 사이를 채울 때 쓰는, 이미 잘 익힌 단어의 단계(완성작 learnQueue의 stage >= 3). */
private const val FILLER_MIN_STAGE = 3

/**
 * 앱 전체 상태. 묶음, 학습 기록, 음성 읽기와 지금 열린 학습을 가진다. 화면 회전이나 어두운 화면 전환에도 학습이 이어진다.
 * 앱 프로세스가 끝나면 열린 학습 화면은 닫히지만, 이미 낸 답과 단어장 넣기는 저장돼 있다.
 */
class AppViewModel(application: Application) : AndroidViewModel(application) {
    private val packState = MutableStateFlow<PackState>(PackState.Loading)
    val pack: StateFlow<PackState> = packState.asStateFlow()

    private val database = LearningDatabase.open(application)
    private val store = LearningStore(database)
    private val achievementState = MutableStateFlow<DailyAchievement?>(null)
    val achievement = achievementState.asStateFlow()
    fun dismissAchievement() { achievementState.value = null }

    val records: StateFlow<LearningRecords?> = store.records.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    private val exportState = MutableStateFlow(ExportStatus.Idle)
    val exportStatus = exportState.asStateFlow()

    fun beginExportSelection() {
        if (exportState.value != ExportStatus.Saving) exportState.value = ExportStatus.Idle
    }

    fun exportRecords(destination: Uri) {
        if (!BuildConfig.DEBUG || exportState.value == ExportStatus.Saving) return
        exportState.value = ExportStatus.Saving
        viewModelScope.launch {
            exportState.value = try {
                withContext(Dispatchers.IO) {
                    val snapshot = store.exportSnapshot()
                    val resolver = getApplication<Application>().contentResolver
                    val stream = resolver.openOutputStream(destination, "wt") ?: throw IOException()
                    stream.use { snapshot.writeTo(it) }
                }
                ExportStatus.Saved
            } catch (_: IOException) {
                ExportStatus.Failed
            } catch (_: SecurityException) {
                ExportStatus.Failed
            } catch (_: SQLiteException) {
                ExportStatus.Failed
            } catch (_: IllegalArgumentException) {
                // 문서 제공자가 사라졌거나 선택한 위치를 더 이상 열 수 없다.
                ExportStatus.Failed
            }
        }
    }

    val speech = Speech(application)

    private val activeState = MutableStateFlow<ActiveSession?>(null)
    val active: StateFlow<ActiveSession?> = activeState.asStateFlow()

    init {
        viewModelScope.launch {
            // 묶음은 약 1.4MB의 JSON이라 화면 스레드 밖에서 읽는다.
            packState.value = withContext(Dispatchers.IO) {
                try {
                    PackState.Loaded(loadPack(application.assets))
                } catch (error: Exception) {
                    PackState.Failed(error.message ?: error.javaClass.simpleName)
                }
            }
        }
    }

    private fun now() = System.currentTimeMillis()

    private var foreground = false
    private var elapsedMillis = 0L
    private var runningSince: Long? = null

    private fun pauseClock() {
        runningSince?.let { elapsedMillis += SystemClock.elapsedRealtime() - it }
        runningSince = null
    }

    fun setForeground(visible: Boolean) {
        foreground = visible
        val run = activeState.value ?: return
        val atSummary = when (run) {
            is ReadRun -> run.run.phase == ReadingPhase.Summary
            is WordRun -> run.state.finished
        }
        if (visible && !atSummary && runningSince == null) runningSince = SystemClock.elapsedRealtime()
        if (!visible) {
            pauseClock()
            val seconds = (elapsedMillis / 1000).toInt()
            viewModelScope.launch { store.closeSession(run.sessionId, seconds) }
        }
    }

    private var lastSessionWrite: Job? = null
    private var openingSession = false
    fun start(task: TodayTask, pack: Pack) {
        if (activeState.value != null || openingSession || !task.canStart) return
        dismissAchievement()
        openingSession = true
        viewModelScope.launch {
            try {
                lastSessionWrite?.join()
                if (activeState.value != null) return@launch
                val records = store.records.first()
                val today = LocalDate.now()
                val plan = todayPlan(pack, records, today)
                val current = if (task.kind == TaskKind.Retry) plan.practice else plan.tasks.firstOrNull { it.kind == task.kind }
                if (current == null || !current.canStart || current.passage?.id != task.passage?.id) return@launch
                activeState.value = startRound(current, pack, records, today)
                elapsedMillis = 0L
                runningSince = if (foreground && activeState.value != null) SystemClock.elapsedRealtime() else null
            } finally {
                openingSession = false
            }
        }
    }

    private suspend fun startRound(task: TodayTask, pack: Pack, records: LearningRecords, today: LocalDate): ActiveSession? {
        val words = pack.words.associateBy { it.id }
        val started = now()
        val familiar = listOf("bus", "bread", "phone", "book", "desk", "bag", "door", "chair", "train").mapNotNull(words::get)
        return when (task.kind) {
            TaskKind.Retry -> {
                val targets = practiceWords(pack, records, today)
                    .mapNotNull { result -> words[result.wordId]?.let { it to result } }.take(task.remaining)
                if (targets.isEmpty()) return null
                WordRun(store.startSession(SessionKind.Retry, started, today), WordSession.retry(targets, familiar.filter { word -> targets.none { it.first.id == word.id } }))
            }
            TaskKind.Review -> {
                val due = dueWords(pack, records, today).take(task.remaining)
                if (due.isEmpty()) return null
                val session = WordSession.review(
                    due.map { words.getValue(it.wordId) },
                    due.associate { it.wordId to it.stage },
                    sessionRandom(today),
                    records.words.filter { it.stage >= FILLER_MIN_STAGE && (it.due == null || it.due > today) }.mapNotNull { words[it.wordId] },
                )
                val prepared = store.selectArrangements(session)
                WordRun(store.startSession(SessionKind.Review, started, today), prepared.copy(spacingWords = (session.spacingWords + familiar).distinctBy { it.id }))
            }
            TaskKind.Learn -> {
                val ids = newWordQueue(pack, records).take(task.remaining)
                if (ids.isEmpty()) return null
                val known = records.words.filter { it.stage >= FILLER_MIN_STAGE }.mapNotNull { words[it.wordId] }
                val fillers = known.shuffled(sessionRandom(today)).take(ids.size + 4) + familiar
                val session = WordSession.learn(ids.map(words::getValue), fillers, sessionRandom(today))
                val prepared = store.selectArrangements(session)
                WordRun(store.startSession(SessionKind.Learn, started, today), prepared)
            }
            TaskKind.Short, TaskKind.Reading -> {
                val passage = task.passage ?: return null
                val id = store.startReadingSession(task, pack, started, today) ?: return null
                ReadRun(id, ReadingRun(passage), short = task.kind == TaskKind.Short)
            }
        }
    }

    private fun updateWord(transform: (WordRun) -> WordRun) {
        val current = activeState.value as? WordRun ?: return
        activeState.value = transform(current)
    }

    private fun updateReading(transform: (ReadRun) -> ReadRun) {
        val current = activeState.value as? ReadRun ?: return
        activeState.value = transform(current)
    }

    fun showHint() = updateWord { it.copy(state = it.state.showHint()) }

    fun openChoices() = updateWord { it.copy(state = it.state.openChoices(), choicesOpenedAtMillis = now()) }

    private var savingAnswer = false

    /** 저장한 뒤에만 답 또는 채점 결과를 보여 준다. 빠른 두 번 누르기도 한 번만 받는다. */
    private fun saveWordAnswer(run: WordRun, save: suspend () -> WordSession) {
        if (savingAnswer) return
        savingAnswer = true
        viewModelScope.launch {
            try {
                val next = save()
                if (activeState.value === run) activeState.value = run.copy(state = next.copy(saveFailed = false))
            } catch (_: SQLiteException) {
                if (activeState.value === run) activeState.value = run.copy(state = run.state.copy(saveFailed = true))
            } finally {
                savingAnswer = false
            }
        }
    }

    fun submitMeaning(response: String) {
        val run = activeState.value as? WordRun ?: return
        val state = run.state
        if (state.phase != Phase.Recall || !state.item.format.asksForMeaning) return
        saveWordAnswer(run) {
            val scheduled = state.mode == SessionMode.Review && state.item.counted
            val answerId = store.submitMeaning(run.sessionId, state.item, scheduled, response, now(), LocalDate.now())
            val checked = state.checkMeaning(response, answerId)
            if (response.isBlank()) checked.answer(Grade.Fail.code, 0).first else checked
        }
    }

    fun answer(choice: String) {
        val run = activeState.value as? WordRun ?: return
        val answeredAt = now()
        val (state, answered) = run.state.answer(choice, answeredAt - run.choicesOpenedAtMillis)
        if (answered == null) return
        saveWordAnswer(run) {
            store.recordAnswer(
                run.sessionId, answered, answeredAt, LocalDate.now(), run.state.item.sentenceIndex,
                choice, run.state.hintShown, run.state.meaningAnswerId,
            )
            val answerId = state.meaningAnswerId
            val repeatedError = state.mode != SessionMode.Learn && answered.grade == Grade.Fail &&
                answerId != null && store.repeatedMeaningError(answered.wordId, answerId, state.meaningAttempt.orEmpty())
            if (repeatedError) state.revisitRepeatedError() else state
        }
    }

    fun nextWord() = updateWord {
        val next = it.state.next()
        if (next.finished) pauseClock()
        it.copy(state = next)
    }

    private fun finish(run: ActiveSession, save: suspend (LocalDate, Int) -> Unit) {
        activeState.value = null
        pauseClock()
        val seconds = (elapsedMillis / 1000).toInt()
        lastSessionWrite = viewModelScope.launch {
            val today = LocalDate.now()
            try {
                save(today, seconds)
            } catch (_: SQLiteException) {
                activeState.value = run
                android.widget.Toast.makeText(getApplication(), "완료를 저장하지 못했어요. 다시 확인해 주세요.", android.widget.Toast.LENGTH_LONG).show()
                return@launch
            }
            Reminders(getApplication()).completed(today)
            // 결과에서 곧바로 재연습을 골랐을 때는 문제 위에 축하를 띄우지 않는다.
            val days = try {
                database.dao().completedDays().map(LocalDate::ofEpochDay)
            } catch (_: SQLiteException) {
                return@launch
            }
            if (!openingSession) achievementState.value = firstAchievement(today, days)
        }
    }

    /** 결과 화면의 확인. 복습은 마침만, 새 단어 익히기는 익힌 단어를 첫 간격에 넣고 마친다. */
    fun finishWords() {
        val run = activeState.value as? WordRun ?: return
        if (!run.state.finished) return
        finish(run) { today, seconds ->
            if (run.state.mode == SessionMode.Learn) {
                store.finishLearning(run.sessionId, run.state.words.map { it.id }, run.state.recalledWordIds, now(), today, seconds)
            } else {
                store.finishSession(run.sessionId, now(), today, seconds)
            }
        }
    }

    fun startQuestions() = updateReading { it.copy(run = it.run.startQuestions()) }

    fun choose(choice: Int) = updateReading { it.copy(run = it.run.choose(choice)) }

    fun nextQuestion() = updateReading {
        val next = it.run.next()
        if (next.phase == ReadingPhase.Summary) pauseClock()
        it.copy(run = next)
    }

    fun finishReading() {
        val read = activeState.value as? ReadRun ?: return
        if (read.run.phase != ReadingPhase.Summary) return
        finish(read) { today, seconds ->
            store.finishSession(read.sessionId, now(), today, seconds, read.run.score, read.run.retryChangedDetail)
        }
    }

    fun setInWordbook(wordId: String, add: Boolean) {
        updateReading { read -> read.copy(added = if (add) (read.added + wordId).distinct() else read.added - wordId) }
        viewModelScope.launch {
            if (add) store.addToWordbook(wordId, now()) else store.removeFromWordbook(wordId)
        }
    }

    /** 마치지 않고 닫는다. 낸 답과 단어장 넣기는 이미 저장돼 있고, 공부한 시간만 남긴다. */
    fun close() {
        val run = activeState.value ?: return
        activeState.value = null
        speech.stop()
        pauseClock()
        val seconds = (elapsedMillis / 1000).toInt()
        lastSessionWrite = viewModelScope.launch { store.closeSession(run.sessionId, seconds) }
    }

    override fun onCleared() {
        speech.shutdown()
    }
}
