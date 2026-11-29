package dev.forme.english.speech

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

// 기기 음성 읽기(2026-11-29 사용자 결정 "기기 음성 읽기"). 영어 음성이 없거나 엔진을 쓸 수 없으면 소리 단추를 끈다.
// 갤럭시의 기본 엔진과 영어 음성 유무는 실제 휴대폰 최소 실험에서 확인한다(docs/research.md "착수 전 최소 실험").

sealed interface SpeechState {
    data object Starting : SpeechState
    data object Ready : SpeechState
    /** 엔진을 쓸 수 없거나(초기화 실패) 영어 음성이 없다. */
    data object Unavailable : SpeechState
}

class Speech(context: Context) {
    private val state = MutableStateFlow<SpeechState>(SpeechState.Starting)
    val status: StateFlow<SpeechState> = state.asStateFlow()

    // 지금 읽고 있는 글. 소리 단추는 자기 글을 읽는 동안 멈춤 모양으로 바뀐다.
    private val current = MutableStateFlow<String?>(null)
    val speaking: StateFlow<String?> = current.asStateFlow()

    private var engine: TextToSpeech? = null

    init {
        engine = TextToSpeech(context.applicationContext) { result ->
            state.value = if (result == TextToSpeech.SUCCESS && hasEnglish()) SpeechState.Ready else SpeechState.Unavailable
        }
        engine?.setOnUtteranceProgressListener(
            object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String) = Unit

                override fun onDone(utteranceId: String) = clear(utteranceId)

                override fun onStop(utteranceId: String, interrupted: Boolean) = clear(utteranceId)

                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String) = clear(utteranceId)

                override fun onError(utteranceId: String, errorCode: Int) = clear(utteranceId)
            },
        )
    }

    private fun hasEnglish(): Boolean {
        val tts = engine ?: return false
        val available = tts.isLanguageAvailable(Locale.US) >= TextToSpeech.LANG_AVAILABLE
        if (available) tts.language = Locale.US
        return available
    }

    // 다른 글이 시작돼 앞 글이 멈춘 알림이면 지금 읽는 글을 지우지 않는다.
    private fun clear(utteranceId: String) {
        current.compareAndSet(utteranceId, null)
    }

    /** 다른 글을 읽고 있으면 멈추고 이 글을 읽는다. 같은 글을 다시 누르면 멈춘다. */
    fun toggle(text: String) {
        val tts = engine ?: return
        if (state.value != SpeechState.Ready) return
        if (current.value == text) {
            stop()
            return
        }
        current.value = text
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, text) != TextToSpeech.SUCCESS) current.value = null
    }

    fun stop() {
        engine?.stop()
        current.value = null
    }

    fun shutdown() {
        engine?.shutdown()
        engine = null
        current.value = null
    }
}
