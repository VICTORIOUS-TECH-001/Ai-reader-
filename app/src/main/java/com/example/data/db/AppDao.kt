package com.example.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface AppDao {
    // Documents
    @Query("SELECT * FROM documents ORDER BY lastOpenedAt DESC")
    fun observeAllDocuments(): Flow<List<DocumentEntity>>

    @Query("SELECT * FROM documents WHERE id = :id LIMIT 1")
    suspend fun getDocumentById(id: String): DocumentEntity?

    @Query("SELECT * FROM documents WHERE hash = :hash AND deletedAt IS NULL LIMIT 1")
    suspend fun getDocumentByHash(hash: String): DocumentEntity?

    @Query("SELECT * FROM documents")
    suspend fun getAllDocumentsOnce(): List<DocumentEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDocument(doc: DocumentEntity)

    @Query("UPDATE documents SET deletedAt = :timestamp, updatedAt = :timestamp WHERE id = :id")
    suspend fun softDeleteDocument(id: String, timestamp: Long)

    @Query("UPDATE documents SET deletedAt = NULL, updatedAt = :timestamp WHERE id = :id")
    suspend fun restoreDocument(id: String, timestamp: Long)

    @Query("DELETE FROM documents WHERE id = :id")
    suspend fun deleteDocumentPermanently(id: String)

    // Collections
    @Query("SELECT * FROM collections ORDER BY title ASC")
    fun observeCollections(): Flow<List<CollectionEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCollection(collection: CollectionEntity)

    @Query("DELETE FROM collections WHERE id = :id")
    suspend fun deleteCollection(id: String)

    // Annotations
    @Query("SELECT * FROM annotations WHERE documentId = :documentId ORDER BY createdAt DESC")
    fun observeAnnotations(documentId: String): Flow<List<AnnotationEntity>>

    @Query("SELECT * FROM annotations ORDER BY createdAt DESC")
    suspend fun getAllAnnotationsOnce(): List<AnnotationEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAnnotation(annotation: AnnotationEntity)

    @Query("DELETE FROM annotations WHERE documentId = :documentId")
    suspend fun deleteAnnotationsForDoc(documentId: String)

    @Query("DELETE FROM annotations WHERE id = :id")
    suspend fun deleteAnnotation(id: String)

    // Bookmarks
    @Query("SELECT * FROM bookmarks WHERE documentId = :documentId ORDER BY createdAt DESC")
    fun observeBookmarks(documentId: String): Flow<List<BookmarkEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertBookmark(bookmark: BookmarkEntity)

    @Query("DELETE FROM bookmarks WHERE id = :id")
    suspend fun deleteBookmark(id: String)

    @Query("DELETE FROM bookmarks WHERE documentId = :documentId")
    suspend fun deleteBookmarksForDoc(documentId: String)

    // Study Notes
    @Query("SELECT * FROM notes WHERE deletedAt IS NULL ORDER BY updatedAt DESC")
    fun observeNotes(): Flow<List<StudyNoteEntity>>

    @Query("SELECT * FROM notes WHERE deletedAt IS NULL")
    suspend fun getAllNotesOnce(): List<StudyNoteEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertNote(note: StudyNoteEntity)

    @Query("UPDATE notes SET deletedAt = :timestamp, updatedAt = :timestamp WHERE id = :id")
    suspend fun softDeleteNote(id: String, timestamp: Long)

    @Query("DELETE FROM notes WHERE documentId = :documentId")
    suspend fun deleteNotesForDoc(documentId: String)

    // Flashcards
    @Query("SELECT * FROM flashcards WHERE deletedAt IS NULL ORDER BY updatedAt DESC")
    fun observeFlashcards(): Flow<List<FlashcardEntity>>

    @Query("SELECT * FROM flashcards WHERE deletedAt IS NULL")
    suspend fun getAllFlashcardsOnce(): List<FlashcardEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFlashcard(card: FlashcardEntity)

    @Query("DELETE FROM flashcards WHERE id = :id")
    suspend fun deleteFlashcard(id: String)

    @Query("DELETE FROM flashcards WHERE documentId = :documentId")
    suspend fun deleteFlashcardsForDoc(documentId: String)

    // Quizzes
    @Query("SELECT * FROM quizzes ORDER BY createdAt DESC")
    fun observeQuizzes(): Flow<List<QuizEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertQuiz(quiz: QuizEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertQuizAttempt(attempt: QuizAttemptEntity)

    @Query("SELECT * FROM quiz_attempts ORDER BY completedAt DESC")
    fun observeQuizAttempts(): Flow<List<QuizAttemptEntity>>

    @Query("DELETE FROM quizzes WHERE documentId = :documentId")
    suspend fun deleteQuizzesForDoc(documentId: String)

    // Vocabulary
    @Query("SELECT * FROM vocabulary ORDER BY createdAt DESC")
    fun observeVocabulary(): Flow<List<VocabularyEntity>>

    @Query("SELECT * FROM vocabulary WHERE id = :id LIMIT 1")
    suspend fun getVocabularyById(id: String): VocabularyEntity?

    @Query("SELECT * FROM vocabulary")
    suspend fun getAllVocabularyOnce(): List<VocabularyEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertVocabulary(entry: VocabularyEntity)

    @Query("DELETE FROM vocabulary WHERE id = :id")
    suspend fun deleteVocabulary(id: String)

    // Conversations
    @Query("SELECT * FROM conversations ORDER BY updatedAt DESC")
    fun observeConversations(): Flow<List<ConversationEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertConversation(conversation: ConversationEntity)

    @Query("DELETE FROM conversations WHERE id = :id")
    suspend fun deleteConversation(id: String)

    // Audio jobs & chunks
    @Query("SELECT * FROM audio_jobs ORDER BY updatedAt DESC")
    fun observeAudioJobs(): Flow<List<AudioJobEntity>>

    @Query("SELECT * FROM audio_jobs WHERE id = :id LIMIT 1")
    suspend fun getAudioJob(id: String): AudioJobEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAudioJob(job: AudioJobEntity)

    @Query("DELETE FROM audio_jobs WHERE id = :id")
    suspend fun deleteAudioJob(id: String)

    @Query("DELETE FROM audio_jobs WHERE documentId = :documentId")
    suspend fun deleteAudioJobsForDoc(documentId: String)

    @Query("SELECT * FROM audio_chunks WHERE jobId = :jobId ORDER BY chunkIndex ASC")
    suspend fun getAudioChunks(jobId: String): List<AudioChunkEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAudioChunks(chunks: List<AudioChunkEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAudioChunk(chunk: AudioChunkEntity)

    @Query("DELETE FROM audio_chunks WHERE jobId = :jobId")
    suspend fun deleteAudioChunksForJob(jobId: String)

    // Reading sessions
    @Query("SELECT * FROM reading_sessions ORDER BY startedAt DESC")
    fun observeReadingSessions(): Flow<List<ReadingSessionEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertReadingSession(session: ReadingSessionEntity)

    // Meta key-value (dictionary cache, research sources)
    @Query("SELECT * FROM meta_entries WHERE `key` = :key LIMIT 1")
    fun observeMeta(key: String): Flow<MetaEntity?>

    @Query("SELECT * FROM meta_entries WHERE `key` = :key LIMIT 1")
    suspend fun getMeta(key: String): MetaEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMeta(entry: MetaEntity)

    // Clear all
    @Query("DELETE FROM documents") suspend fun clearDocuments()
    @Query("DELETE FROM collections") suspend fun clearCollections()
    @Query("DELETE FROM annotations") suspend fun clearAnnotations()
    @Query("DELETE FROM bookmarks") suspend fun clearBookmarks()
    @Query("DELETE FROM notes") suspend fun clearNotes()
    @Query("DELETE FROM flashcards") suspend fun clearFlashcards()
    @Query("DELETE FROM quizzes") suspend fun clearQuizzes()
    @Query("DELETE FROM quiz_attempts") suspend fun clearQuizAttempts()
    @Query("DELETE FROM vocabulary") suspend fun clearVocabulary()
    @Query("DELETE FROM conversations") suspend fun clearConversations()
    @Query("DELETE FROM audio_jobs") suspend fun clearAudioJobs()
    @Query("DELETE FROM audio_chunks") suspend fun clearAudioChunks()
    @Query("DELETE FROM reading_sessions") suspend fun clearReadingSessions()
    @Query("DELETE FROM meta_entries") suspend fun clearMeta()
}
