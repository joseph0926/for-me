package dev.forme.english.data

import dev.forme.english.study.ArrangementAttempt
import dev.forme.english.study.ReviewAttempt
import android.content.Context
import androidx.room.AutoMigration
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable

// 학습 기록(learning.db). 묶음의 단어 id와 지문 id만 가리키고 묶음 내용은 복사하지 않는다(docs/research.md "묶음 읽기").
// 날짜는 그때 기기 시간대의 날짜를 epoch day로, 시각은 epoch 밀리초로 둔다(docs/research.md "오늘의 경계").
// 구조를 바꾸면 버전을 올리고 android/schemas의 기록으로 기존 기록을 옮기는 변환을 함께 검사한다.
// 이 파일 하나가 Google Drive 백업과 기기 간 이전 대상이다(res/xml/data_extraction_rules.xml).

/** 익히기를 시작한 단어 하나의 복습 상태. dueEpochDay가 null이면 졸업이다. */
@Entity(tableName = "word_progress")
@Serializable
data class WordProgressRow(
    @PrimaryKey val wordId: String,
    val stage: Int,
    val dueEpochDay: Long?,
    val introducedEpochDay: Long,
    @ColumnInfo(defaultValue = "0") val reservedRecallSentence: Boolean = false,
)

/**
 * 답 하나. 나중에 단어마다 간격을 계산하는 방식으로 옮길 수 있게 모든 답을 남긴다(위키 Spaced Repetition Scheduling).
 * scheduled가 거짓인 답(같은 날 다시 묻기, 새 단어 익히기, 사이 채우기)은 기억의 근거로 세지 않는다.
 */
@Entity(tableName = "answers", indices = [Index("wordId"), Index("sessionId")])
@Serializable
data class AnswerRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sessionId: Long,
    val wordId: String,
    // Grade.code: fail, hinted, pass, instant
    val grade: String,
    val scheduled: Boolean,
    val answeredAtMillis: Long,
    val answeredEpochDay: Long,
    // QuizFormat.code: choice, spell, arrange. 구조 버전 2(0.5.0)에서 더했고, 그 전의 답은 모두 뜻 고르기라 choice로 채운다.
    @ColumnInfo(defaultValue = "choice") val format: String = "choice",
    val sentenceIndex: Int? = null,
    val firstResponse: String? = null,
    @ColumnInfo(defaultValue = "0") val nextDayCheck: Boolean = false,
    val usedHint: Boolean? = null,
)

/**
 * 학습 한 번. 끝까지 마치면 finished 값이 채워지고, 중간에 그만두면 비어 있다. 어느 쪽이든 공부한 초는 남긴다.
 * epochDay는 시작한 날이며 하루 공부한 시간을 이 날짜로 센다. score는 지문 문제를 맞힌 수다(지문 난이도 조정의 근거).
 */
@Entity(tableName = "sessions", indices = [Index("epochDay")])
@Serializable
data class SessionRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    // SessionKind.code: review, learn, reading
    val kind: String,
    val startedAtMillis: Long,
    val epochDay: Long,
    val finishedAtMillis: Long? = null,
    val finishedEpochDay: Long? = null,
    val seconds: Int = 0,
    val passageId: String? = null,
    val score: Int? = null,
    @ColumnInfo(defaultValue = "0") val retryChangedDetail: Boolean = false,
)

data class DayCount(val epochDay: Long, val count: Int)

data class DayRecall(val epochDay: Long, val attempted: Int, val recalled: Int, val unrated: Int)

/** 지문에서 단어장에 넣었고 아직 익히기를 시작하지 않은 단어. 넣은 순서대로 새 단어로 내준다. */
@Entity(tableName = "wordbook")
@Serializable
data class WordbookRow(@PrimaryKey val wordId: String, val addedAtMillis: Long)

private const val PLANNING_SESSIONS = "SELECT * FROM sessions ORDER BY id"

@Dao
interface LearningDao {
    @Query("SELECT * FROM sessions ORDER BY id")
    suspend fun sessionsForExport(): List<SessionRow>

    @Query("SELECT * FROM answers ORDER BY id")
    suspend fun answersForExport(): List<AnswerRow>

    @Query("SELECT * FROM word_progress ORDER BY wordId")
    suspend fun progressForExport(): List<WordProgressRow>

    @Query("SELECT * FROM wordbook ORDER BY addedAtMillis, wordId")
    suspend fun wordbookForExport(): List<WordbookRow>

    @Query("SELECT * FROM word_progress")
    fun progress(): Flow<List<WordProgressRow>>

    @Query("SELECT * FROM wordbook ORDER BY addedAtMillis, wordId")
    fun wordbook(): Flow<List<WordbookRow>>

    @Query(PLANNING_SESSIONS)
    fun planningSessions(): Flow<List<SessionRow>>

    @Query(PLANNING_SESSIONS)
    suspend fun currentPlanningSessions(): List<SessionRow>

    @Query("SELECT finishedEpochDay FROM sessions WHERE finishedEpochDay IS NOT NULL")
    suspend fun completedDays(): List<Long>

    @Query("SELECT answeredEpochDay AS epochDay, COUNT(*) AS count FROM answers WHERE scheduled = 1 GROUP BY answeredEpochDay")
    fun reviewedByDay(): Flow<List<DayCount>>

    @Query("""
        SELECT a.wordId, a.answeredEpochDay, a.format, a.grade, a.scheduled, a.sentenceIndex, a.id, s.kind = 'review' AS regularReview
        FROM answers a JOIN sessions s ON s.id = a.sessionId
        WHERE s.kind IN ('review', 'review_retry') AND a.answeredEpochDay >= :since
          AND a.format IN ('meaning', 'spell') ORDER BY a.id
    """)
    fun reviewAttempts(since: Long): Flow<List<ReviewAttempt>>

    @Query("""SELECT EXISTS(SELECT 1 FROM answers WHERE wordId = :wordId AND id < :answerId
        AND format IN ('meaning', 'word_meaning') AND grade = 'fail' AND TRIM(firstResponse) = :response)""")
    suspend fun repeatedMeaningError(wordId: String, answerId: Long, response: String): Boolean

    @Query("""
        SELECT wordId, sentenceIndex, grade FROM answers
        WHERE id IN (
            SELECT MAX(id) FROM answers
            WHERE wordId IN (:wordIds) AND format = 'arrange' AND sentenceIndex IS NOT NULL
            GROUP BY wordId
        )
    """)
    suspend fun lastArrangements(wordIds: List<String>): List<ArrangementAttempt>

    @Query("SELECT * FROM word_progress WHERE wordId = :wordId")
    suspend fun progressOf(wordId: String): WordProgressRow?

    @Insert
    suspend fun insertSession(row: SessionRow): Long

    @Query(
        "UPDATE sessions SET finishedAtMillis = :finishedAtMillis, finishedEpochDay = :epochDay, seconds = :seconds, score = :score, retryChangedDetail = :retryChangedDetail " +
            "WHERE id = :sessionId AND finishedAtMillis IS NULL",
    )
    suspend fun finishSession(sessionId: Long, finishedAtMillis: Long, epochDay: Long, seconds: Int, score: Int?, retryChangedDetail: Boolean = false)

    /** 마치지 않고 닫은 학습은 공부한 초만 남긴다. */
    @Query("UPDATE sessions SET seconds = MAX(seconds, :seconds) WHERE id = :sessionId AND finishedAtMillis IS NULL")
    suspend fun closeSession(sessionId: Long, seconds: Int)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun addToWordbook(row: WordbookRow)

    @Insert
    suspend fun insertAnswer(row: AnswerRow): Long

    @Query("SELECT EXISTS(SELECT 1 FROM answers WHERE wordId = :wordId AND nextDayCheck = 1)")
    suspend fun hasNextDayCheck(wordId: String): Boolean

    @Query("UPDATE answers SET grade = :grade, scheduled = :scheduled WHERE id = :id AND sessionId = :sessionId AND grade = 'unrated'")
    suspend fun rateMeaning(id: Long, sessionId: Long, grade: String, scheduled: Boolean): Int

    @Query("SELECT answeredEpochDay AS epochDay, COUNT(*) AS attempted, SUM(grade = 'pass') AS recalled, SUM(grade = 'unrated') AS unrated FROM answers WHERE nextDayCheck = 1 GROUP BY answeredEpochDay")
    fun nextDayChecks(): Flow<List<DayRecall>>

    @Upsert
    suspend fun upsertProgress(row: WordProgressRow)

    // 이미 익히기를 시작한 단어는 덮어쓰지 않는다(같은 단어를 다시 익혀 복습 단계가 처음으로 돌아가지 않게).
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertProgressIfAbsent(rows: List<WordProgressRow>)

    @Query("DELETE FROM wordbook WHERE wordId IN (:wordIds)")
    suspend fun removeFromWordbook(wordIds: List<String>)
}

@Database(
    entities = [WordProgressRow::class, AnswerRow::class, SessionRow::class, WordbookRow::class],
    version = 4,
    exportSchema = true,
    autoMigrations = [AutoMigration(from = 1, to = 2), AutoMigration(from = 2, to = 3), AutoMigration(from = 3, to = 4)],
)
abstract class LearningDatabase : RoomDatabase() {
    abstract fun dao(): LearningDao

    companion object {
        const val FILE_NAME = "learning.db"

        fun open(context: Context): LearningDatabase =
            Room.databaseBuilder(context.applicationContext, LearningDatabase::class.java, FILE_NAME).build()
    }
}
