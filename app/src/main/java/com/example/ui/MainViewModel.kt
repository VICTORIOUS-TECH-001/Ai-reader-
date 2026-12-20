package com.example.ui

import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.FireCounselApp
import com.example.core.DocumentImporter
import com.example.core.FsrsScheduler
import com.example.core.ImportedDocResult
import com.example.core.LocalAiEngine
import com.example.core.NetworkClients
import com.example.core.TextTokenizer
import com.example.core.TtsEngine
import com.example.data.AIMessage
import com.example.data.AppView
import com.example.data.DictionaryResult
import com.example.data.DocumentChunkData
import com.example.data.FsrsCardState
import com.example.data.PlayerSnapshot
import com.example.data.QuizQuestion
import com.example.data.ReviewGrade
import com.example.data.SourceReference
import com.example.data.ToastMessage
import com.example.data.TocItem
import com.example.data.UserPreferences
import com.example.data.VoiceOption
import com.example.data.db.AnnotationEntity
import com.example.data.db.AudioChunkEntity
import com.example.data.db.AudioJobEntity
import com.example.data.db.BookmarkEntity
import com.example.data.db.CollectionEntity
import com.example.data.db.ConversationEntity
import com.example.data.db.DocumentEntity
import com.example.data.db.FlashcardEntity
import com.example.data.db.MetaEntity
import com.example.data.db.QuizAttemptEntity
import com.example.data.db.QuizEntity
import com.example.data.db.ReadingSessionEntity
import com.example.data.db.StudyNoteEntity
import com.example.data.db.VocabularyEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.util.Locale
import java.util.UUID

data class PendingDuplicate(
    val incoming: ImportedDocResult,
    val existing: DocumentEntity
)

@Serializable
data class BackupBundle(
    val format: String = "fc-reader-backup",
    val version: Int = 2,
    val exportedAt: Long = System.currentTimeMillis(),
    val documents: List<BackupDoc> = emptyList(),
    val notes: List<BackupNote> = emptyList(),
    val flashcards: List<BackupCard> = emptyList(),
    val vocabulary: List<BackupVocab> = emptyList(),
    val annotations: List<BackupAnnotation> = emptyList()
)

@Serializable
data class BackupDoc(
    val id: String, val title: String, val format: String, val sizeBytes: Long, val hash: String,
    val author: String = "", val sourceName: String, val mimeType: String, val pageCount: Int = 1,
    val wordCount: Int = 0, val progressPage: Int = 1, val progressPercentage: Float = 0f,
    val fullText: String = "", val pageTextJson: String = "[]", val tocJson: String = "[]",
    val chunksJson: String = "[]", val favorites: Boolean = false, val toRead: Boolean = false,
    val haveRead: Boolean = false, val series: String = "", val folder: String = "",
    val collectionIdsJson: String = "[]", val createdAt: Long = 0L, val updatedAt: Long = 0L, val lastOpenedAt: Long = 0L
)

@Serializable
data class BackupNote(
    val id: String, val documentId: String? = null, val title: String, val content: String,
    val sourceQuote: String? = null, val page: Int? = null, val type: String = "manual",
    val createdAt: Long = 0L, val updatedAt: Long = 0L
)

@Serializable
data class BackupCard(
    val id: String, val documentId: String? = null, val front: String, val back: String,
    val sourceReference: String? = null, val type: String = "basic", val cardJson: String = "{}",
    val dueAt: Long = 0L, val state: Int = 0, val reps: Int = 0, val lapses: Int = 0,
    val createdAt: Long = 0L, val updatedAt: Long = 0L
)

@Serializable
data class BackupVocab(
    val id: String, val word: String, val phonetic: String? = null, val partOfSpeech: String? = null,
    val definitionsJson: String = "[]", val examplesJson: String = "[]", val source: String = "dictionary",
    val context: String? = null, val documentId: String? = null, val page: Int? = null,
    val cardJson: String = "{}", val nextReviewAt: Long = 0L, val state: Int = 0, val reps: Int = 0,
    val lapses: Int = 0, val createdAt: Long = 0L
)

@Serializable
data class BackupAnnotation(
    val id: String, val documentId: String, val page: Int? = null, val quote: String,
    val type: String, val colour: String, val note: String? = null, val createdAt: Long = 0L, val updatedAt: Long = 0L
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    private val app = application as FireCounselApp
    private val dao = app.database.appDao()
    private val prefsStore = app.preferencesStore
    val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val ttsEngine = TtsEngine(application) { jobId, chunkIndex, finished ->
        viewModelScope.launch(Dispatchers.IO) {
            val job = dao.getAudioJob(jobId) ?: return@launch
            dao.upsertAudioJob(
                job.copy(
                    currentChunkIndex = chunkIndex,
                    completedChunks = (chunkIndex + if (finished) 1 else 0).coerceAtMost(job.totalChunks),
                    status = if (finished) "complete" else "playing",
                    updatedAt = System.currentTimeMillis()
                )
            )
        }
    }

    val playerSnapshot: StateFlow<PlayerSnapshot> = ttsEngine.snapshot
    val voices: StateFlow<List<VoiceOption>> = ttsEngine.voices

    val preferences: StateFlow<UserPreferences> = prefsStore.preferences
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), UserPreferences())

    val allDocuments: StateFlow<List<DocumentEntity>> = dao.observeAllDocuments()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val collections: StateFlow<List<CollectionEntity>> = dao.observeCollections()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val notes: StateFlow<List<StudyNoteEntity>> = dao.observeNotes()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val flashcards: StateFlow<List<FlashcardEntity>> = dao.observeFlashcards()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val quizzes: StateFlow<List<QuizEntity>> = dao.observeQuizzes()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val quizAttempts: StateFlow<List<QuizAttemptEntity>> = dao.observeQuizAttempts()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val vocabulary: StateFlow<List<VocabularyEntity>> = dao.observeVocabulary()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val conversations: StateFlow<List<ConversationEntity>> = dao.observeConversations()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val audioJobs: StateFlow<List<AudioJobEntity>> = dao.observeAudioJobs()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val readingSessions: StateFlow<List<ReadingSessionEntity>> = dao.observeReadingSessions()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val researchSources: StateFlow<List<SourceReference>> = dao.observeMeta("research:sources")
        .map { meta ->
            meta?.valueJson?.let { runCatching { json.decodeFromString<List<SourceReference>>(it) }.getOrDefault(emptyList()) }
                ?: emptyList()
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _currentView = MutableStateFlow(AppView.DASHBOARD)
    val currentView: StateFlow<AppView> = _currentView.asStateFlow()

    private val _previousView = MutableStateFlow(AppView.LIBRARY)

    private val _activeDocumentId = MutableStateFlow<String?>(null)
    val activeDocument: StateFlow<DocumentEntity?> = combine(allDocuments, _activeDocumentId) { docs, id ->
        if (id != null) docs.firstOrNull { it.id == id && it.deletedAt == null }
        else docs.firstOrNull { it.deletedAt == null }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val activeAnnotations: StateFlow<List<AnnotationEntity>> = dao.observeAnnotations("")
        .let { _ ->
            _activeDocumentId.map { it }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)
        }.let { MutableStateFlow(emptyList<AnnotationEntity>()) }

    private val _annotations = MutableStateFlow<List<AnnotationEntity>>(emptyList())
    val annotations: StateFlow<List<AnnotationEntity>> = _annotations.asStateFlow()

    private val _bookmarks = MutableStateFlow<List<BookmarkEntity>>(emptyList())
    val bookmarks: StateFlow<List<BookmarkEntity>> = _bookmarks.asStateFlow()

    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _speedText = MutableStateFlow<String?>(null)
    val speedText: StateFlow<String?> = _speedText.asStateFlow()

    private val _aiSeed = MutableStateFlow<String?>(null)
    val aiSeed: StateFlow<String?> = _aiSeed.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _toasts = MutableStateFlow<List<ToastMessage>>(emptyList())
    val toasts: StateFlow<List<ToastMessage>> = _toasts.asStateFlow()

    private val _pendingDuplicate = MutableStateFlow<PendingDuplicate?>(null)
    val pendingDuplicate: StateFlow<PendingDuplicate?> = _pendingDuplicate.asStateFlow()

    private val _activeConversationId = MutableStateFlow<String?>(null)
    val activeConversationId: StateFlow<String?> = _activeConversationId.asStateFlow()

    // Dictionary transient state
    private val _dictResult = MutableStateFlow<DictionaryResult?>(null)
    val dictResult: StateFlow<DictionaryResult?> = _dictResult.asStateFlow()
    private val _dictLoading = MutableStateFlow(false)
    val dictLoading: StateFlow<Boolean> = _dictLoading.asStateFlow()
    private val _dictError = MutableStateFlow<String?>(null)
    val dictError: StateFlow<String?> = _dictError.asStateFlow()

    // Research transient state
    private val _researchResults = MutableStateFlow<List<SourceReference>>(emptyList())
    val researchResults: StateFlow<List<SourceReference>> = _researchResults.asStateFlow()
    private val _researchLoading = MutableStateFlow(false)
    val researchLoading: StateFlow<Boolean> = _researchLoading.asStateFlow()
    private val _researchError = MutableStateFlow<String?>(null)
    val researchError: StateFlow<String?> = _researchError.asStateFlow()

    private var toastCounter = 0L

    init {
        viewModelScope.launch {
            activeDocument.collect { doc ->
                if (doc != null) {
                    launch {
                        dao.observeAnnotations(doc.id).collect { _annotations.value = it }
                    }
                    launch {
                        dao.observeBookmarks(doc.id).collect { _bookmarks.value = it }
                    }
                } else {
                    _annotations.value = emptyList()
                    _bookmarks.value = emptyList()
                }
            }
        }
    }

    override fun onCleared() {
        ttsEngine.shutdown()
        super.onCleared()
    }

    fun navigate(view: AppView) {
        if (view != _currentView.value) {
            _previousView.value = _currentView.value
            _currentView.value = view
        }
    }

    fun navigateBack(): Boolean {
        if (_currentView.value == AppView.DASHBOARD) return false
        _currentView.value = if (_previousView.value != _currentView.value) _previousView.value else AppView.DASHBOARD
        return true
    }

    fun setSearchQuery(q: String) {
        _searchQuery.value = q
    }

    fun setSpeedText(text: String?) {
        _speedText.value = text
    }

    fun setAiSeed(text: String?) {
        _aiSeed.value = text
    }

    fun setActiveConversationId(id: String?) {
        _activeConversationId.value = id
    }

    fun notify(message: String, tone: String = "info", actionLabel: String? = null, onAction: (() -> Unit)? = null) {
        val id = ++toastCounter
        val toast = ToastMessage(id = id, message = message, tone = tone, actionLabel = actionLabel, onAction = onAction)
        _toasts.value = (_toasts.value + toast).takeLast(3)
        viewModelScope.launch {
            delay(4000)
            dismissToast(id)
        }
    }

    fun dismissToast(id: Long) {
        _toasts.value = _toasts.value.filterNot { it.id == id }
    }

    fun updatePreferences(transform: (UserPreferences) -> UserPreferences) {
        viewModelScope.launch {
            prefsStore.update(transform)
        }
    }

    // ---- Document Import & Management ----

    fun importDocument(context: Context, uri: Uri, openAfter: Boolean = false) {
        viewModelScope.launch {
            _busy.value = true
            try {
                val imported = DocumentImporter.importFromUri(context, uri)
                val existing = dao.getDocumentByHash(imported.hash)
                if (existing != null) {
                    _pendingDuplicate.value = PendingDuplicate(imported, existing)
                } else {
                    dao.upsertDocument(imported.entity)
                    _activeDocumentId.value = imported.entity.id
                    if (imported.warnings.isNotEmpty()) {
                        notify("Imported \"${imported.entity.title}\" with note: ${imported.warnings.first()}", "info")
                    } else {
                        notify("Imported \"${imported.entity.title}\"", "success")
                    }
                    if (openAfter) navigate(AppView.READER)
                }
            } catch (e: Throwable) {
                notify(e.message ?: "Failed to import document", "error")
            } finally {
                _busy.value = false
            }
        }
    }

    fun resolveDuplicate(action: String) {
        val pending = _pendingDuplicate.value ?: return
        _pendingDuplicate.value = null
        viewModelScope.launch {
            when (action) {
                "replace" -> {
                    val replaced = pending.incoming.entity.copy(
                        id = pending.existing.id,
                        progressPage = pending.existing.progressPage,
                        progressPercentage = pending.existing.progressPercentage,
                        favorites = pending.existing.favorites,
                        toRead = pending.existing.toRead,
                        haveRead = pending.existing.haveRead,
                        collectionIdsJson = pending.existing.collectionIdsJson,
                        createdAt = pending.existing.createdAt,
                        lastOpenedAt = System.currentTimeMillis()
                    )
                    dao.upsertDocument(replaced)
                    _activeDocumentId.value = replaced.id
                    notify("Replaced \"${replaced.title}\" (progress preserved)", "success")
                }
                "keep" -> {
                    dao.upsertDocument(pending.incoming.entity)
                    _activeDocumentId.value = pending.incoming.entity.id
                    notify("Kept both copies of \"${pending.incoming.entity.title}\"", "success")
                }
                else -> {
                    pending.incoming.entity.filePath?.let { runCatching { File(it).delete() } }
                    notify("Skipped duplicate import", "info")
                }
            }
        }
    }

    fun openDocument(docId: String) {
        viewModelScope.launch {
            val doc = dao.getDocumentById(docId) ?: return@launch
            val now = System.currentTimeMillis()
            dao.upsertDocument(doc.copy(lastOpenedAt = now, updatedAt = now))
            _activeDocumentId.value = doc.id
            navigate(AppView.READER)
        }
    }

    fun updateReadingProgress(docId: String, page: Int, percentage: Float) {
        viewModelScope.launch(Dispatchers.IO) {
            val doc = dao.getDocumentById(docId) ?: return@launch
            val clampedPct = percentage.coerceIn(0f, 100f)
            val clampedPage = page.coerceIn(1, doc.pageCount.coerceAtLeast(1))
            if (doc.progressPage == clampedPage && kotlin.math.abs(doc.progressPercentage - clampedPct) < 0.5f) return@launch
            dao.upsertDocument(
                doc.copy(
                    progressPage = clampedPage,
                    progressPercentage = maxOf(clampedPct, if (clampedPage >= doc.pageCount) 100f else clampedPct),
                    haveRead = doc.haveRead || clampedPct >= 99f,
                    updatedAt = System.currentTimeMillis()
                )
            )
        }
    }

    fun toggleFavorite(doc: DocumentEntity) {
        viewModelScope.launch {
            dao.upsertDocument(doc.copy(favorites = !doc.favorites, updatedAt = System.currentTimeMillis()))
        }
    }

    fun cycleReadStatus(doc: DocumentEntity) {
        viewModelScope.launch {
            val updated = when {
                !doc.toRead && !doc.haveRead -> doc.copy(toRead = true, haveRead = false)
                doc.toRead && !doc.haveRead -> doc.copy(toRead = false, haveRead = true, progressPercentage = 100f)
                else -> doc.copy(toRead = false, haveRead = false)
            }
            dao.upsertDocument(updated.copy(updatedAt = System.currentTimeMillis()))
        }
    }

    fun softDeleteDocument(doc: DocumentEntity) {
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            dao.softDeleteDocument(doc.id, now)
            notify("\"${doc.title}\" moved to trash", "info", "Undo") {
                viewModelScope.launch { dao.restoreDocument(doc.id, System.currentTimeMillis()) }
            }
        }
    }

    fun restoreDocument(docId: String) {
        viewModelScope.launch {
            dao.restoreDocument(docId, System.currentTimeMillis())
            notify("Document restored", "success")
        }
    }

    fun permanentlyDeleteDocument(docId: String) {
        viewModelScope.launch(Dispatchers.IO) {
            val doc = dao.getDocumentById(docId)
            doc?.filePath?.let { runCatching { File(it).delete() } }
            dao.deleteAnnotationsForDoc(docId)
            dao.deleteBookmarksForDoc(docId)
            dao.deleteNotesForDoc(docId)
            dao.deleteFlashcardsForDoc(docId)
            dao.deleteQuizzesForDoc(docId)
            dao.deleteAudioJobsForDoc(docId)
            dao.deleteDocumentPermanently(docId)
            if (_activeDocumentId.value == docId) _activeDocumentId.value = null
            notify("Document permanently deleted", "info")
        }
    }

    fun createCollection(title: String, color: String, description: String) {
        val clean = title.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            dao.upsertCollection(
                CollectionEntity(
                    id = "col_${UUID.randomUUID()}",
                    title = clean,
                    color = color,
                    description = description.trim(),
                    createdAt = now,
                    updatedAt = now
                )
            )
            notify("Collection \"$clean\" created", "success")
        }
    }

    fun toggleDocCollection(doc: DocumentEntity, collectionId: String) {
        viewModelScope.launch {
            val current = decodeStringList(doc.collectionIdsJson).toMutableSet()
            val added = if (current.contains(collectionId)) {
                current.remove(collectionId); false
            } else {
                current.add(collectionId); true
            }
            dao.upsertDocument(
                doc.copy(
                    collectionIdsJson = json.encodeToString(current.toList()),
                    updatedAt = System.currentTimeMillis()
                )
            )
            notify(if (added) "Added to collection" else "Removed from collection", "success")
        }
    }

    fun deleteCollection(collectionId: String) {
        viewModelScope.launch {
            dao.deleteCollection(collectionId)
            notify("Collection removed", "info")
        }
    }

    // ---- Annotations & Bookmarks ----

    fun addAnnotation(docId: String, page: Int?, quote: String, type: String, colour: String, note: String? = null) {
        val clean = quote.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            dao.upsertAnnotation(
                AnnotationEntity(
                    id = "ann_${UUID.randomUUID()}",
                    documentId = docId,
                    page = page,
                    quote = clean,
                    type = type,
                    colour = colour,
                    note = note?.trim()?.takeIf { it.isNotEmpty() },
                    createdAt = now,
                    updatedAt = now
                )
            )
            notify(if (type == "note") "Note saved" else "${type.replaceFirstChar { it.uppercase() }} saved", "success")
        }
    }

    fun deleteAnnotation(id: String) {
        viewModelScope.launch { dao.deleteAnnotation(id) }
    }

    fun addBookmark(docId: String, page: Int, percentage: Float, title: String? = null, selectedText: String? = null) {
        viewModelScope.launch {
            dao.upsertBookmark(
                BookmarkEntity(
                    id = "bm_${UUID.randomUUID()}",
                    documentId = docId,
                    page = page,
                    percentage = percentage,
                    selectedText = selectedText?.take(200),
                    title = title?.takeIf { it.isNotBlank() } ?: "Page $page bookmark",
                    createdAt = System.currentTimeMillis()
                )
            )
            notify("Bookmarked page $page", "success")
        }
    }

    fun deleteBookmark(id: String) {
        viewModelScope.launch { dao.deleteBookmark(id) }
    }

    // ---- Notes ----

    fun saveNote(title: String, content: String, docId: String? = null, page: Int? = null, type: String = "manual", sourceQuote: String? = null, existingId: String? = null) {
        if (title.isBlank() && content.isBlank()) return
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            dao.upsertNote(
                StudyNoteEntity(
                    id = existingId ?: "note_${UUID.randomUUID()}",
                    documentId = docId,
                    title = title.trim().ifEmpty { "Untitled note" },
                    content = content.trim(),
                    sourceQuote = sourceQuote,
                    page = page,
                    type = type,
                    createdAt = now,
                    updatedAt = now
                )
            )
            notify("Note saved", "success")
        }
    }

    fun deleteNote(id: String) {
        viewModelScope.launch { dao.softDeleteNote(id, System.currentTimeMillis()) }
    }

    fun generateSmartNotesForDoc(doc: DocumentEntity) {
        viewModelScope.launch {
            val chunks = decodeChunks(doc)
            val content = LocalAiEngine.generateSmartNotes(chunks)
            saveNote(
                title = "Smart notes · ${doc.title}",
                content = content,
                docId = doc.id,
                type = "smart"
            )
        }
    }

    // ---- Flashcards & Quizzes (FSRS) ----

    fun addFlashcard(front: String, back: String, docId: String? = null, sourceRef: String? = null, type: String = "basic") {
        if (front.isBlank() || back.isBlank()) return
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            dao.upsertFlashcard(
                FlashcardEntity(
                    id = "fc_${UUID.randomUUID()}",
                    documentId = docId,
                    front = front.trim(),
                    back = back.trim(),
                    sourceReference = sourceRef,
                    type = type,
                    cardJson = json.encodeToString(FsrsCardState(dueAt = now)),
                    dueAt = now,
                    createdAt = now,
                    updatedAt = now
                )
            )
            notify("Flashcard added", "success")
        }
    }

    fun generateFlashcardsForDoc(doc: DocumentEntity, count: Int = 8) {
        viewModelScope.launch {
            val generated = LocalAiEngine.generateFlashcards(decodeChunks(doc), count)
            if (generated.isEmpty()) {
                notify("Not enough extracted text to generate flashcards.", "info")
                return@launch
            }
            val now = System.currentTimeMillis()
            generated.forEach { card ->
                dao.upsertFlashcard(
                    FlashcardEntity(
                        id = "fc_${UUID.randomUUID()}",
                        documentId = doc.id,
                        front = card.front,
                        back = card.back,
                        sourceReference = card.sourceReference,
                        type = card.type,
                        cardJson = json.encodeToString(FsrsCardState(dueAt = now)),
                        dueAt = now,
                        createdAt = now,
                        updatedAt = now
                    )
                )
            }
            notify("Generated ${generated.size} grounded flashcards", "success")
        }
    }

    fun reviewFlashcard(entity: FlashcardEntity, grade: ReviewGrade) {
        viewModelScope.launch {
            val currentState = runCatching { json.decodeFromString<FsrsCardState>(entity.cardJson) }.getOrDefault(FsrsCardState())
            val next = FsrsScheduler.schedule(currentState, grade)
            dao.upsertFlashcard(
                entity.copy(
                    cardJson = json.encodeToString(next),
                    dueAt = next.dueAt,
                    state = next.state,
                    reps = next.reps,
                    lapses = next.lapses,
                    updatedAt = System.currentTimeMillis()
                )
            )
        }
    }

    fun deleteFlashcard(id: String) {
        viewModelScope.launch { dao.deleteFlashcard(id) }
    }

    fun generateQuizForDoc(doc: DocumentEntity, count: Int = 5) {
        viewModelScope.launch {
            val questions = LocalAiEngine.generateQuiz(decodeChunks(doc), count)
            if (questions.isEmpty()) {
                notify("Not enough extracted text to generate a quiz.", "info")
                return@launch
            }
            val quiz = QuizEntity(
                id = "quiz_${UUID.randomUUID()}",
                documentId = doc.id,
                title = "${doc.title} — Quiz",
                questionsJson = json.encodeToString(questions),
                createdAt = System.currentTimeMillis()
            )
            dao.upsertQuiz(quiz)
            notify("Created quiz with ${questions.size} questions", "success")
        }
    }

    fun submitQuizAttempt(quizId: String, answers: Map<String, String>, questions: List<QuizQuestion>) {
        viewModelScope.launch {
            val correct = questions.count { q -> answers[q.id]?.equals(q.correctAnswer, ignoreCase = true) == true }
            val score = if (questions.isEmpty()) 0f else (correct.toFloat() / questions.size) * 100f
            dao.upsertQuizAttempt(
                QuizAttemptEntity(
                    id = "qa_${UUID.randomUUID()}",
                    quizId = quizId,
                    answersJson = json.encodeToString(answers),
                    score = score,
                    completedAt = System.currentTimeMillis()
                )
            )
            notify("Quiz scored ${score.toInt()}% ($correct/${questions.size})", "success")
        }
    }

    // ---- Dictionary & Vocabulary ----

    fun lookupWord(word: String) {
        val clean = word.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            _dictLoading.value = true
            _dictError.value = null
            val cacheKey = "dict:en:${clean.lowercase(Locale.ROOT)}"
            val cached = dao.getMeta(cacheKey)
            if (cached != null) {
                val res = runCatching { json.decodeFromString<DictionaryResult>(cached.valueJson) }.getOrNull()
                if (res != null) {
                    _dictResult.value = res.copy(source = "cache")
                    _dictLoading.value = false
                    return@launch
                }
            }
            try {
                val res = NetworkClients.lookupDictionary(clean)
                _dictResult.value = res
                dao.upsertMeta(MetaEntity(cacheKey, json.encodeToString(res), System.currentTimeMillis()))
            } catch (e: Throwable) {
                _dictResult.value = null
                _dictError.value = "Dictionary unavailable: ${e.message}. You can still save \"$clean\" manually below."
            } finally {
                _dictLoading.value = false
            }
        }
    }

    fun clearDictLookup() {
        _dictResult.value = null
        _dictError.value = null
        _dictLoading.value = false
    }

    fun saveVocabulary(word: String, result: DictionaryResult? = null, manualDef: String = "", context: String? = null, docId: String? = null, page: Int? = null) {
        val clean = (result?.word ?: word).trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            val defs = result?.definitions?.ifEmpty { null }
                ?: listOfNotNull(manualDef.trim().takeIf { it.isNotEmpty() })
            val id = "voc_${clean.lowercase(Locale.ROOT).hashCode()}"
            dao.upsertVocabulary(
                VocabularyEntity(
                    id = id,
                    word = clean,
                    phonetic = result?.phonetic,
                    partOfSpeech = result?.partOfSpeech,
                    definitionsJson = json.encodeToString(defs),
                    examplesJson = json.encodeToString(result?.examples.orEmpty()),
                    source = if (result != null) "dictionary" else "manual",
                    context = context,
                    documentId = docId,
                    page = page,
                    cardJson = json.encodeToString(FsrsCardState(dueAt = now)),
                    nextReviewAt = now,
                    createdAt = now
                )
            )
            notify("Saved \"$clean\" to vocabulary", "success")
        }
    }

    fun reviewVocabulary(entry: VocabularyEntity, grade: ReviewGrade) {
        viewModelScope.launch {
            val state = runCatching { json.decodeFromString<FsrsCardState>(entry.cardJson) }.getOrDefault(FsrsCardState())
            val next = FsrsScheduler.schedule(state, grade)
            dao.upsertVocabulary(
                entry.copy(
                    cardJson = json.encodeToString(next),
                    nextReviewAt = next.dueAt,
                    state = next.state,
                    reps = next.reps,
                    lapses = next.lapses,
                    lastReviewedAt = System.currentTimeMillis()
                )
            )
        }
    }

    fun deleteVocabulary(id: String) {
        viewModelScope.launch { dao.deleteVocabulary(id) }
    }

    // ---- Research Desk ----

    fun searchResearch(query: String) {
        if (query.isBlank()) return
        viewModelScope.launch {
            _researchLoading.value = true
            _researchError.value = null
            val found = NetworkClients.searchScholarly(query)
            _researchResults.value = found
            if (found.isEmpty()) _researchError.value = "No external records found or scholarly services were offline."
            _researchLoading.value = false
        }
    }

    fun importCitation(raw: String) {
        val text = raw.trim()
        if (text.isEmpty()) return
        viewModelScope.launch {
            _researchLoading.value = true
            _researchError.value = null
            try {
                val doiMatch = Regex("""10\.\d{4,9}/[-._;()/:A-Z0-9]+""", RegexOption.IGNORE_CASE).find(text)?.value
                val ref = when {
                    doiMatch != null -> NetworkClients.resolveDoi(doiMatch)
                    else -> NetworkClients.parseBibtex(text)
                        ?: if (text.startsWith("http://") || text.startsWith("https://")) {
                            SourceReference(id = "src_${UUID.randomUUID()}", title = text, url = text, snippet = "Imported URL", confidence = 0.5)
                        } else {
                            error("Enter a valid DOI, URL, or BibTeX record with a title.")
                        }
                }
                addResearchSource(ref)
            } catch (e: Throwable) {
                _researchError.value = e.message ?: "Failed to import citation"
            } finally {
                _researchLoading.value = false
            }
        }
    }

    fun addResearchSource(source: SourceReference) {
        viewModelScope.launch {
            val current = researchSources.value.toMutableList()
            current.add(0, source)
            dao.upsertMeta(MetaEntity("research:sources", json.encodeToString(current), System.currentTimeMillis()))
            notify("Added \"${source.title}\"", "success")
        }
    }

    fun removeResearchSource(id: String) {
        viewModelScope.launch {
            val next = researchSources.value.filterNot { it.id == id }
            dao.upsertMeta(MetaEntity("research:sources", json.encodeToString(next), System.currentTimeMillis()))
        }
    }

    // ---- Grounded AI ----

    fun askGroundedAi(question: String, doc: DocumentEntity?) {
        val clean = question.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val prefs = preferences.value
            val chunks = if (doc != null) decodeChunks(doc) else emptyList()
            val result = LocalAiEngine.answer(clean, chunks, prefs.strictDocumentOnly, doc?.title, doc?.id)
            val now = System.currentTimeMillis()
            val userMsg = AIMessage(id = "m_${UUID.randomUUID()}", role = "user", content = clean, createdAt = now)
            val aiMsg = AIMessage(
                id = "m_${UUID.randomUUID()}",
                role = "assistant",
                content = result.answer,
                createdAt = now + 1,
                citations = result.citations
            )

            val existing = _activeConversationId.value?.let { id -> conversations.value.firstOrNull { it.id == id } }
            val msgs = existing?.let {
                runCatching { json.decodeFromString<List<AIMessage>>(it.messagesJson) }.getOrDefault(emptyList())
            }.orEmpty() + listOf(userMsg, aiMsg)

            val convId = existing?.id ?: "conv_${UUID.randomUUID()}"
            dao.upsertConversation(
                ConversationEntity(
                    id = convId,
                    documentId = doc?.id,
                    title = existing?.title ?: clean.take(48),
                    messagesJson = json.encodeToString(msgs),
                    createdAt = existing?.createdAt ?: now,
                    updatedAt = now
                )
            )
            _activeConversationId.value = convId
        }
    }

    fun deleteConversation(id: String) {
        viewModelScope.launch {
            dao.deleteConversation(id)
            if (_activeConversationId.value == id) _activeConversationId.value = null
        }
    }

    // ---- Listen Vault / TTS ----

    fun readAloudDocument(doc: DocumentEntity, fromPage: Int? = null) {
        viewModelScope.launch {
            val pages = decodePageText(doc)
            val startText = if (fromPage != null && fromPage in 1..pages.size) {
                pages.drop(fromPage - 1).joinToString("\n\n")
            } else {
                doc.fullText
            }
            val chunkTexts = TextTokenizer.chunkForNarration(startText).ifEmpty {
                listOf("No extracted text is available for narration in this document.")
            }
            val prefs = preferences.value
            val jobId = "job_${UUID.randomUUID().toString().take(8)}"
            val now = System.currentTimeMillis()
            val estDurationMs = chunkTexts.sumOf { (TextTokenizer.splitWords(it).size * 400L / prefs.ttsSpeed).toLong() }

            dao.upsertAudioJob(
                AudioJobEntity(
                    id = jobId,
                    documentId = doc.id,
                    title = doc.title,
                    voiceId = prefs.ttsVoice,
                    speed = prefs.ttsSpeed,
                    status = "playing",
                    currentChunkIndex = 0,
                    totalChunks = chunkTexts.size,
                    completedChunks = 0,
                    totalDurationMs = estDurationMs,
                    createdAt = now,
                    updatedAt = now
                )
            )
            val entities = chunkTexts.mapIndexed { idx, txt ->
                AudioChunkEntity(
                    id = "${jobId}_$idx",
                    jobId = jobId,
                    chunkIndex = idx,
                    textHash = txt.hashCode().toString(),
                    text = txt,
                    durationMs = (TextTokenizer.splitWords(txt).size * 400L)
                )
            }
            dao.upsertAudioChunks(entities)
            ttsEngine.startJob(jobId, doc.id, doc.title, chunkTexts, 0, prefs.ttsSpeed, prefs.ttsVoice)
            notify("Started reading \"${doc.title}\"", "info")
        }
    }

    fun resumeAudioJob(job: AudioJobEntity) {
        viewModelScope.launch {
            val chunkEntities = dao.getAudioChunks(job.id)
            if (chunkEntities.isEmpty()) {
                val doc = dao.getDocumentById(job.documentId)
                if (doc != null) readAloudDocument(doc) else notify("Audio chunks missing for this job.", "error")
                return@launch
            }
            val startIdx = job.currentChunkIndex.coerceIn(0, chunkEntities.lastIndex)
            ttsEngine.startJob(job.id, job.documentId, job.title, chunkEntities.map { it.text }, startIdx, job.speed, job.voiceId)
        }
    }

    fun speakSelection(text: String) {
        val prefs = preferences.value
        ttsEngine.speakOnce(text, prefs.ttsSpeed, prefs.ttsVoice)
    }

    fun togglePlayPause() = ttsEngine.togglePlayPause()
    fun skipNextChunk() = ttsEngine.skipNext()
    fun skipPrevChunk() = ttsEngine.skipPrevious()
    fun setTtsRate(rate: Float) {
        ttsEngine.setRate(rate)
        updatePreferences { it.copy(ttsSpeed = rate) }
    }
    fun setTtsVoice(voiceId: String) {
        ttsEngine.setVoice(voiceId)
        updatePreferences { it.copy(ttsVoice = voiceId) }
    }
    fun stopPlayer() = ttsEngine.stopAndClear()

    fun deleteAudioJob(id: String) {
        viewModelScope.launch {
            if (playerSnapshot.value.jobId == id) ttsEngine.stopAndClear()
            dao.deleteAudioChunksForJob(id)
            dao.deleteAudioJob(id)
        }
    }

    // ---- Reading Sessions ----

    fun logReadingSession(docId: String?, mode: String, wpm: Int?, wordsPresented: Int, wordsCompleted: Int, durationMs: Long) {
        if (durationMs < 500L) return
        viewModelScope.launch {
            dao.upsertReadingSession(
                ReadingSessionEntity(
                    id = "rs_${UUID.randomUUID()}",
                    documentId = docId,
                    mode = mode,
                    wpm = wpm,
                    wordsPresented = wordsPresented,
                    wordsCompleted = wordsCompleted,
                    durationMs = durationMs,
                    startedAt = System.currentTimeMillis() - durationMs
                )
            )
        }
    }

    // ---- Backup & Restore ----

    suspend fun exportBackupJson(): String = withContext(Dispatchers.IO) {
        val docs = dao.getAllDocumentsOnce().map {
            BackupDoc(
                it.id, it.title, it.format, it.sizeBytes, it.hash, it.author, it.sourceName, it.mimeType,
                it.pageCount, it.wordCount, it.progressPage, it.progressPercentage, it.fullText,
                it.pageTextJson, it.tocJson, it.chunksJson, it.favorites, it.toRead, it.haveRead,
                it.series, it.folder, it.collectionIdsJson, it.createdAt, it.updatedAt, it.lastOpenedAt
            )
        }
        val notes = dao.getAllNotesOnce().map {
            BackupNote(it.id, it.documentId, it.title, it.content, it.sourceQuote, it.page, it.type, it.createdAt, it.updatedAt)
        }
        val cards = dao.getAllFlashcardsOnce().map {
            BackupCard(it.id, it.documentId, it.front, it.back, it.sourceReference, it.type, it.cardJson, it.dueAt, it.state, it.reps, it.lapses, it.createdAt, it.updatedAt)
        }
        val vocab = dao.getAllVocabularyOnce().map {
            BackupVocab(it.id, it.word, it.phonetic, it.partOfSpeech, it.definitionsJson, it.examplesJson, it.source, it.context, it.documentId, it.page, it.cardJson, it.nextReviewAt, it.state, it.reps, it.lapses, it.createdAt)
        }
        val anns = dao.getAllAnnotationsOnce().map {
            BackupAnnotation(it.id, it.documentId, it.page, it.quote, it.type, it.colour, it.note, it.createdAt, it.updatedAt)
        }
        json.encodeToString(BackupBundle(documents = docs, notes = notes, flashcards = cards, vocabulary = vocab, annotations = anns))
    }

    fun restoreBackupJson(raw: String) {
        viewModelScope.launch {
            try {
                val bundle = json.decodeFromString<BackupBundle>(raw)
                bundle.documents.forEach { d ->
                    dao.upsertDocument(
                        DocumentEntity(
                            d.id, d.title, d.format, d.sizeBytes, d.hash, d.author, "en", d.sourceName,
                            d.mimeType, null, d.pageCount, d.wordCount, d.progressPage, d.progressPercentage,
                            d.fullText, d.pageTextJson, d.tocJson, d.chunksJson, d.favorites, d.toRead,
                            d.haveRead, d.series, d.folder, d.collectionIdsJson, "[]", d.createdAt, d.updatedAt, d.lastOpenedAt
                        )
                    )
                }
                bundle.notes.forEach { n ->
                    dao.upsertNote(StudyNoteEntity(n.id, n.documentId, n.title, n.content, n.sourceQuote, n.page, n.type, "[]", n.createdAt, n.updatedAt))
                }
                bundle.flashcards.forEach { c ->
                    dao.upsertFlashcard(FlashcardEntity(c.id, c.documentId, c.front, c.back, c.sourceReference, c.type, c.cardJson, c.dueAt, c.state, c.reps, c.lapses, c.createdAt, c.updatedAt))
                }
                bundle.vocabulary.forEach { v ->
                    dao.upsertVocabulary(VocabularyEntity(v.id, v.word, v.phonetic, v.partOfSpeech, v.definitionsJson, v.examplesJson, v.source, v.context, v.documentId, v.page, v.cardJson, v.nextReviewAt, v.state, v.reps, v.lapses, v.createdAt))
                }
                bundle.annotations.forEach { a ->
                    dao.upsertAnnotation(AnnotationEntity(a.id, a.documentId, a.page, a.quote, a.type, a.colour, a.note, a.createdAt, a.updatedAt))
                }
                notify("Restored ${bundle.documents.size} documents & ${bundle.notes.size} notes", "success")
            } catch (e: Throwable) {
                notify("Invalid backup file: ${e.message}", "error")
            }
        }
    }

    fun clearAllLocalData() {
        viewModelScope.launch(Dispatchers.IO) {
            ttsEngine.stopAndClear()
            dao.clearDocuments()
            dao.clearCollections()
            dao.clearAnnotations()
            dao.clearBookmarks()
            dao.clearNotes()
            dao.clearFlashcards()
            dao.clearQuizzes()
            dao.clearQuizAttempts()
            dao.clearVocabulary()
            dao.clearConversations()
            dao.clearAudioJobs()
            dao.clearAudioChunks()
            dao.clearReadingSessions()
            dao.clearMeta()
            DocumentImporter.docsDir(app).deleteRecursively()
            _activeDocumentId.value = null
            notify("All local data cleared", "info")
        }
    }

    // ---- JSON Decode Helpers ----

    fun decodePageText(doc: DocumentEntity): List<String> =
        runCatching { json.decodeFromString<List<String>>(doc.pageTextJson) }.getOrDefault(emptyList())
            .ifEmpty { if (doc.fullText.isNotBlank()) listOf(doc.fullText) else emptyList() }

    fun decodeToc(doc: DocumentEntity): List<TocItem> =
        runCatching { json.decodeFromString<List<TocItem>>(doc.tocJson) }.getOrDefault(emptyList())

    fun decodeChunks(doc: DocumentEntity): List<DocumentChunkData> =
        runCatching { json.decodeFromString<List<DocumentChunkData>>(doc.chunksJson) }.getOrDefault(emptyList())
            .ifEmpty {
                decodePageText(doc).mapIndexed { i, t -> DocumentChunkData(text = t, page = i + 1) }
            }

    fun decodeStringList(raw: String): List<String> =
        runCatching { json.decodeFromString<List<String>>(raw) }.getOrDefault(emptyList())

    fun decodeMessages(conv: ConversationEntity): List<AIMessage> =
        runCatching { json.decodeFromString<List<AIMessage>>(conv.messagesJson) }.getOrDefault(emptyList())

    fun decodeQuestions(quiz: QuizEntity): List<QuizQuestion> =
        runCatching { json.decodeFromString<List<QuizQuestion>>(quiz.questionsJson) }.getOrDefault(emptyList())

    fun exportDocumentText(doc: DocumentEntity): String = buildString {
        appendLine("# ${doc.title}")
        if (doc.author.isNotBlank()) appendLine("By ${doc.author}")
        appendLine()
        append(doc.fullText.ifBlank { decodePageText(doc).joinToString("\n\n") })
    }

    suspend fun exportAnnotationsMarkdown(doc: DocumentEntity): String = withContext(Dispatchers.IO) {
        val anns = dao.getAllAnnotationsOnce().filter { it.documentId == doc.id }
        buildString {
            appendLine("# Annotations — ${doc.title}")
            appendLine()
            if (anns.isEmpty()) append("No annotations yet.")
            anns.forEach { a ->
                appendLine("- **${a.type.uppercase()}**${a.page?.let { " (p.$it)" }.orEmpty()}: \"${a.quote}\"")
                a.note?.let { appendLine("  - Note: $it") }
            }
        }
    }

    fun exportBibliographyMarkdown(): String = buildString {
        appendLine("# Fire Counsel Bibliography")
        appendLine()
        researchSources.value.forEachIndexed { idx, s ->
            val meta = listOfNotNull(s.author.takeIf { it.isNotBlank() }, s.year.takeIf { it.isNotBlank() }, s.page?.let { "p.$it" }).joinToString(" · ")
            appendLine("${idx + 1}. **${s.title}**${if (meta.isNotBlank()) " — $meta" else ""}${if (s.url.isNotBlank()) " — ${s.url}" else ""}")
            if (s.snippet.isNotBlank()) appendLine("   > ${s.snippet}")
        }
    }
}
