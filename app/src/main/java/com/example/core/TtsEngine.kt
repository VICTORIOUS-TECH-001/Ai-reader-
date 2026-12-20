package com.example.core

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.example.data.PlayerSnapshot
import com.example.data.VoiceOption
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale
import java.util.UUID

class TtsEngine(
    context: Context,
    private val onChunkProgress: (jobId: String, chunkIndex: Int, finished: Boolean) -> Unit
) {
    private var tts: TextToSpeech? = null
    private var ready = false
    private var chunks: List<String> = emptyList()
    private var currentJobId: String? = null
    private var currentDocId: String? = null
    private var currentTitle: String = ""
    private var currentIndex = 0
    private var currentRate = 1.0f
    private var currentVoiceId = ""

    private val _snapshot = MutableStateFlow(PlayerSnapshot())
    val snapshot: StateFlow<PlayerSnapshot> = _snapshot.asStateFlow()

    private val _voices = MutableStateFlow<List<VoiceOption>>(emptyList())
    val voices: StateFlow<List<VoiceOption>> = _voices.asStateFlow()

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (ready) {
                tts?.language = Locale.getDefault()
                val available = tts?.voices.orEmpty()
                    .filter { !it.isNetworkConnectionRequired }
                    .sortedBy { it.name }
                    .take(40)
                    .map { VoiceOption(id = it.name, name = "${it.locale.displayLanguage} (${it.name.takeLast(8)})", language = it.locale.toLanguageTag()) }
                _voices.value = available
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) = Unit
                    override fun onDone(utteranceId: String?) {
                        if (utteranceId == null || !utteranceId.startsWith("fc_chunk_")) return
                        val jobId = currentJobId ?: return
                        if (!_snapshot.value.isPlaying) return
                        val next = currentIndex + 1
                        if (next < chunks.size) {
                            currentIndex = next
                            onChunkProgress(jobId, next, false)
                            speakCurrentChunk()
                        } else {
                            _snapshot.value = _snapshot.value.copy(isPlaying = false, chunkIndex = chunks.size - 1)
                            onChunkProgress(jobId, chunks.size - 1, true)
                        }
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        _snapshot.value = _snapshot.value.copy(isPlaying = false, error = "Speech synthesis error")
                    }
                })
            }
        }
    }

    fun startJob(jobId: String, docId: String, title: String, chunkList: List<String>, startIndex: Int, rate: Float, voiceId: String) {
        if (chunkList.isEmpty()) return
        currentJobId = jobId
        currentDocId = docId
        currentTitle = title
        chunks = chunkList
        currentIndex = startIndex.coerceIn(0, chunkList.lastIndex)
        currentRate = rate.coerceIn(0.5f, 2.5f)
        currentVoiceId = voiceId
        speakCurrentChunk()
    }

    fun speakOnce(text: String, rate: Float = 1.0f, voiceId: String = "") {
        val clean = text.trim()
        if (clean.isEmpty()) return
        startJob(
            jobId = "quick_${UUID.randomUUID().toString().take(8)}",
            docId = "selection",
            title = "Selection",
            chunkList = TextTokenizer.chunkForNarration(clean).ifEmpty { listOf(clean) },
            startIndex = 0,
            rate = rate,
            voiceId = voiceId
        )
    }

    fun pause() {
        tts?.stop()
        _snapshot.value = _snapshot.value.copy(isPlaying = false)
    }

    fun resume() {
        if (chunks.isEmpty() || currentJobId == null) return
        speakCurrentChunk()
    }

    fun togglePlayPause() {
        if (_snapshot.value.isPlaying) pause() else resume()
    }

    fun skipNext() {
        if (chunks.isEmpty()) return
        currentIndex = (currentIndex + 1).coerceAtMost(chunks.lastIndex)
        currentJobId?.let { onChunkProgress(it, currentIndex, false) }
        if (_snapshot.value.isPlaying) speakCurrentChunk() else updateSnapshot(false)
    }

    fun skipPrevious() {
        if (chunks.isEmpty()) return
        currentIndex = (currentIndex - 1).coerceAtLeast(0)
        currentJobId?.let { onChunkProgress(it, currentIndex, false) }
        if (_snapshot.value.isPlaying) speakCurrentChunk() else updateSnapshot(false)
    }

    fun setRate(rate: Float) {
        currentRate = rate.coerceIn(0.5f, 2.5f)
        tts?.setSpeechRate(currentRate)
        _snapshot.value = _snapshot.value.copy(rate = currentRate)
    }

    fun setVoice(voiceId: String) {
        currentVoiceId = voiceId
        applyVoice(voiceId)
        _snapshot.value = _snapshot.value.copy(voiceId = voiceId)
    }

    fun stopAndClear() {
        tts?.stop()
        chunks = emptyList()
        currentJobId = null
        currentIndex = 0
        _snapshot.value = PlayerSnapshot()
    }

    fun shutdown() {
        runCatching { tts?.stop() }
        runCatching { tts?.shutdown() }
        tts = null
    }

    private fun applyVoice(voiceId: String) {
        if (voiceId.isBlank()) return
        val match = tts?.voices?.firstOrNull { it.name == voiceId }
        if (match != null) tts?.voice = match
    }

    private fun speakCurrentChunk() {
        if (!ready) {
            _snapshot.value = PlayerSnapshot(
                jobId = currentJobId,
                documentId = currentDocId,
                title = currentTitle,
                chunkIndex = currentIndex,
                totalChunks = chunks.size,
                currentText = chunks.getOrNull(currentIndex).orEmpty(),
                isPlaying = false,
                rate = currentRate,
                voiceId = currentVoiceId,
                error = "Android TTS engine is initializing…"
            )
            return
        }
        val text = chunks.getOrNull(currentIndex) ?: return
        tts?.setSpeechRate(currentRate)
        applyVoice(currentVoiceId)
        updateSnapshot(true)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "fc_chunk_${currentJobId}_$currentIndex")
    }

    private fun updateSnapshot(playing: Boolean) {
        _snapshot.value = PlayerSnapshot(
            jobId = currentJobId,
            documentId = currentDocId,
            title = currentTitle,
            chunkIndex = currentIndex,
            totalChunks = chunks.size,
            currentText = chunks.getOrNull(currentIndex).orEmpty(),
            isPlaying = playing,
            rate = currentRate,
            voiceId = currentVoiceId,
            error = null
        )
    }
}
