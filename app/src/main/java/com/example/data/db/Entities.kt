package com.example.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "documents")
data class DocumentEntity(
    @PrimaryKey val id: String,
    val title: String,
    val format: String, // pdf, epub, txt, md, docx
    val sizeBytes: Long,
    val hash: String,
    val author: String = "",
    val language: String = "en",
    val sourceName: String,
    val mimeType: String,
    val filePath: String? = null,
    val pageCount: Int = 1,
    val wordCount: Int = 0,
    val progressPage: Int = 1,
    val progressPercentage: Float = 0f,
    val fullText: String = "",
    val pageTextJson: String = "[]",
    val tocJson: String = "[]",
    val chunksJson: String = "[]",
    val favorites: Boolean = false,
    val toRead: Boolean = false,
    val haveRead: Boolean = false,
    val series: String = "",
    val folder: String = "",
    val collectionIdsJson: String = "[]",
    val warningsJson: String = "[]",
    val createdAt: Long,
    val updatedAt: Long,
    val lastOpenedAt: Long,
    val deletedAt: Long? = null
)

@Entity(tableName = "collections")
data class CollectionEntity(
    @PrimaryKey val id: String,
    val title: String,
    val color: String,
    val description: String = "",
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "annotations")
data class AnnotationEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val page: Int? = null,
    val quote: String,
    val type: String, // highlight, underline, note
    val colour: String,
    val note: String? = null,
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "bookmarks")
data class BookmarkEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val page: Int? = null,
    val percentage: Float = 0f,
    val selectedText: String? = null,
    val title: String,
    val colour: String = "#FB5A17",
    val createdAt: Long
)

@Entity(tableName = "notes")
data class StudyNoteEntity(
    @PrimaryKey val id: String,
    val documentId: String? = null,
    val title: String,
    val content: String,
    val sourceQuote: String? = null,
    val page: Int? = null,
    val type: String = "manual", // manual, ai, summary, smart
    val tagsJson: String = "[]",
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null
)

@Entity(tableName = "flashcards")
data class FlashcardEntity(
    @PrimaryKey val id: String,
    val documentId: String? = null,
    val front: String,
    val back: String,
    val sourceReference: String? = null,
    val type: String = "basic", // basic, cloze
    val cardJson: String = "{}",
    val dueAt: Long = 0L,
    val state: Int = 0,
    val reps: Int = 0,
    val lapses: Int = 0,
    val createdAt: Long,
    val updatedAt: Long,
    val deletedAt: Long? = null
)

@Entity(tableName = "quizzes")
data class QuizEntity(
    @PrimaryKey val id: String,
    val documentId: String? = null,
    val title: String,
    val questionsJson: String = "[]",
    val createdAt: Long
)

@Entity(tableName = "quiz_attempts")
data class QuizAttemptEntity(
    @PrimaryKey val id: String,
    val quizId: String,
    val answersJson: String = "{}",
    val score: Float = 0f,
    val completedAt: Long
)

@Entity(tableName = "vocabulary")
data class VocabularyEntity(
    @PrimaryKey val id: String,
    val word: String,
    val phonetic: String? = null,
    val partOfSpeech: String? = null,
    val definitionsJson: String = "[]",
    val examplesJson: String = "[]",
    val source: String = "dictionary",
    val context: String? = null,
    val documentId: String? = null,
    val page: Int? = null,
    val cardJson: String = "{}",
    val nextReviewAt: Long = 0L,
    val state: Int = 0,
    val reps: Int = 0,
    val lapses: Int = 0,
    val createdAt: Long,
    val lastReviewedAt: Long? = null
)

@Entity(tableName = "conversations")
data class ConversationEntity(
    @PrimaryKey val id: String,
    val documentId: String? = null,
    val title: String,
    val messagesJson: String = "[]",
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "audio_jobs")
data class AudioJobEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val title: String,
    val voiceId: String,
    val speed: Float = 1.0f,
    val status: String = "ready", // ready, playing, paused, complete, error
    val currentChunkIndex: Int = 0,
    val totalChunks: Int = 0,
    val completedChunks: Int = 0,
    val totalDurationMs: Long = 0L,
    val error: String? = null,
    val createdAt: Long,
    val updatedAt: Long
)

@Entity(tableName = "audio_chunks")
data class AudioChunkEntity(
    @PrimaryKey val id: String,
    val jobId: String,
    val chunkIndex: Int,
    val textHash: String,
    val text: String,
    val page: Int? = null,
    val durationMs: Long = 0L,
    val status: String = "pending" // pending, complete, error
)

@Entity(tableName = "reading_sessions")
data class ReadingSessionEntity(
    @PrimaryKey val id: String,
    val documentId: String? = null,
    val mode: String, // normal, rsvp, audio
    val wpm: Int? = null,
    val wordsPresented: Int = 0,
    val wordsCompleted: Int = 0,
    val durationMs: Long,
    val startedAt: Long
)

@Entity(tableName = "meta_entries")
data class MetaEntity(
    @PrimaryKey val key: String,
    val valueJson: String,
    val updatedAt: Long
)
