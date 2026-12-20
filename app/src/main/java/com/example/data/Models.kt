package com.example.data

import kotlinx.serialization.Serializable

enum class AppView(val route: String, val label: String, val group: String) {
    DASHBOARD("dashboard", "Dashboard", "Workspace"),
    LIBRARY("library", "Library", "Workspace"),
    READER("reader", "Reader", "Workspace"),
    LISTEN("listen", "Listen Vault", "Workspace"),
    SPEED("speed", "Fast Reader", "Workspace"),
    STUDY("study", "Study & Reviews", "Learn"),
    DICTIONARY("dictionary", "Dictionary", "Learn"),
    NOTES("notes", "Smart Notes", "Learn"),
    RESEARCH("research", "Research Desk", "Learn"),
    AI("ai", "Grounded AI", "Learn"),
    SETTINGS("settings", "Settings", "System");
}

@Serializable
enum class ReaderTheme(val label: String) {
    DARK("Dark"),
    LIGHT("Light"),
    SEPIA("Sepia"),
    CONTRAST("Contrast")
}

@Serializable
enum class ReaderColorMode(val label: String) {
    DAY("Day"),
    NIGHT("Night"),
    SEPIA("Sepia"),
    TWILIGHT("Twilight"),
    CONSOLE("Console")
}

@Serializable
enum class ReaderFontFamily(val label: String) {
    SERIF("Serif"),
    SANS("Sans"),
    ACCESSIBLE("Accessible sans")
}

@Serializable
enum class ReaderMargins(val label: String) {
    NARROW("Narrow"),
    NORMAL("Normal"),
    WIDE("Wide")
}

@Serializable
enum class PageScaling(val label: String) {
    FIT("Fit"),
    ACTUAL("Actual"),
    CUSTOM("Custom")
}

enum class ReviewGrade(val label: String, val rating: Int) {
    AGAIN("Again", 1),
    HARD("Hard", 2),
    GOOD("Good", 3),
    EASY("Easy", 4)
}

@Serializable
data class DocumentChunkData(
    val text: String,
    val page: Int? = null,
    val chapter: String? = null,
    val paragraphIndex: Int? = null,
    val offset: Int? = null
)

@Serializable
data class TocItem(
    val id: String,
    val title: String,
    val level: Int = 0,
    val page: Int? = null
)

@Serializable
data class FsrsCardState(
    val dueAt: Long = 0L,
    val stability: Double = 0.0,
    val difficulty: Double = 0.0,
    val elapsedDays: Int = 0,
    val scheduledDays: Int = 0,
    val reps: Int = 0,
    val lapses: Int = 0,
    val state: Int = 0, // 0=New, 1=Learning, 2=Review, 3=Relearning
    val lastReviewAt: Long? = null
)

@Serializable
data class QuizQuestion(
    val id: String,
    val type: String = "mcq",
    val prompt: String,
    val options: List<String> = emptyList(),
    val correctAnswer: String,
    val explanation: String,
    val sourceReference: String,
    val sourceSnippet: String = ""
)

@Serializable
data class Citation(
    val page: Int? = null,
    val chapter: String? = null,
    val snippet: String,
    val documentId: String? = null,
    val title: String? = null
)

@Serializable
data class AIMessage(
    val id: String,
    val role: String, // "user" | "assistant" | "system"
    val content: String,
    val createdAt: Long,
    val citations: List<Citation> = emptyList()
)

@Serializable
data class SourceReference(
    val id: String,
    val documentId: String? = null,
    val title: String = "Untitled",
    val author: String = "",
    val year: String = "",
    val page: Int? = null,
    val url: String = "",
    val snippet: String = "",
    val confidence: Double = 1.0
)

@Serializable
data class DictionaryResult(
    val word: String,
    val phonetic: String? = null,
    val partOfSpeech: String? = null,
    val definitions: List<String> = emptyList(),
    val examples: List<String> = emptyList(),
    val source: String = "dictionary" // "dictionary" | "cache" | "local"
)

data class UserPreferences(
    val theme: ReaderTheme = ReaderTheme.DARK,
    val readerTheme: ReaderTheme = ReaderTheme.DARK,
    val readerColorMode: ReaderColorMode = ReaderColorMode.NIGHT,
    val isRtl: Boolean = false,
    val twoPageLandscape: Boolean = false,
    val singleColumn: Boolean = true,
    val pageScaling: PageScaling = PageScaling.FIT,
    val pageScaleCustom: Float = 1.0f,
    val fontSize: Int = 17,
    val lineHeight: Float = 1.65f,
    val fontFamily: ReaderFontFamily = ReaderFontFamily.SERIF,
    val margins: ReaderMargins = ReaderMargins.NORMAL,
    val defaultWpm: Int = 300,
    val ttsSpeed: Float = 1.0f,
    val ttsVoice: String = "",
    val strictDocumentOnly: Boolean = true,
    val reduceMotion: Boolean = false,
    val dailyGoalMinutes: Int = 25
)

data class FeatureStatusItem(
    val name: String,
    val status: String, // "working" | "partial" | "prepared" | "later"
    val detail: String
)

data class ToastMessage(
    val id: Long,
    val message: String,
    val tone: String = "info", // "info" | "success" | "error"
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null
)

data class PlayerSnapshot(
    val jobId: String? = null,
    val documentId: String? = null,
    val title: String = "",
    val chunkIndex: Int = 0,
    val totalChunks: Int = 0,
    val currentText: String = "",
    val isPlaying: Boolean = false,
    val rate: Float = 1.0f,
    val voiceId: String = "",
    val error: String? = null
)

data class VoiceOption(
    val id: String,
    val name: String,
    val language: String
)

object AppConstants {
    val HIGHLIGHT_COLORS = listOf(
        "#FB5A17",
        "#FFD262",
        "#53D39B",
        "#7AA7FF",
        "#D78BFF"
    )

    val COLLECTION_COLORS = listOf(
        "#FB5A17",
        "#FF9E2F",
        "#FFD262",
        "#53D39B",
        "#7AA7FF",
        "#D78BFF",
        "#5FD39A",
        "#FFB347"
    )

    val FEATURE_STATUS = listOf(
        FeatureStatusItem(
            "Library, search, sort, collections, duplicate handling & trash",
            "working",
            "Import PDF, EPUB, TXT, MD and DOCX via Android Storage Access Framework; SHA-256 duplicate dialog."
        ),
        FeatureStatusItem(
            "Native PDF viewer & reflowable text reader",
            "working",
            "Native PdfRenderer page display with zoom/page controls plus themed reflowable reader for EPUB, DOCX, TXT & MD."
        ),
        FeatureStatusItem(
            "EPUB spine chapters, DOCX paragraphs, TXT/MD parser",
            "working",
            "ZIP path validation and uncompressed size budgets enforced during import."
        ),
        FeatureStatusItem(
            "Themes, typography, RTL, responsive shell",
            "working",
            "Dark, Light, Sepia, Contrast themes; 5 reader colour modes; phone/tablet adaptive navigation."
        ),
        FeatureStatusItem(
            "Read Aloud (Android Text-to-Speech)",
            "working",
            "On-device narration with persistent mini-player, voice picker, and playback rate control."
        ),
        FeatureStatusItem(
            "Resumable chunk narration jobs",
            "working",
            "Clause-aware chunks, hashes, cursor position and progress persisted locally in Room."
        ),
        FeatureStatusItem(
            "RSVP Fast Reader with ORP",
            "working",
            "Optimal recognition point highlighting, punctuation pauses, WPM slider and reading session logs."
        ),
        FeatureStatusItem(
            "Document-grounded local AI & citations",
            "working",
            "Offline extractive Q&A, summaries, smart notes, cloze flashcards and quizzes with [sN] citations."
        ),
        FeatureStatusItem(
            "Cloud RAG & Admin Studio",
            "prepared",
            "Backend server sync/RAG endpoints are optional and not bundled with API keys in the Android client."
        ),
        FeatureStatusItem(
            "Smart Notes, flashcards, quizzes & FSRS reviews",
            "working",
            "Local spaced repetition scheduler with Again/Hard/Good/Easy grading and fuzzing."
        ),
        FeatureStatusItem(
            "Dictionary + vocabulary SRS",
            "working",
            "Live dictionaryapi.dev lookup with 8s timeout, persistent Room cache and manual fallback."
        ),
        FeatureStatusItem(
            "Research Desk (Crossref, OpenAlex, DOI, BibTeX)",
            "working",
            "External scholarly records clearly separated from local document passages; Markdown export."
        ),
        FeatureStatusItem(
            "JSON backup & restore",
            "working",
            "Export/import local records via Android Storage Access Framework without storage permissions."
        ),
        FeatureStatusItem(
            "OCR for scanned PDFs",
            "later",
            "Import notes when a PDF has no embedded text layer; no OCR engine is bundled."
        ),
        FeatureStatusItem(
            "Self-hosted Kokoro WAV audio export",
            "prepared",
            "Android TTS works offline; WAV export requires a user-hosted PCM synthesis endpoint."
        )
    )
}
