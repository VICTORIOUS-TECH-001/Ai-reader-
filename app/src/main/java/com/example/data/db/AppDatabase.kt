package com.example.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        DocumentEntity::class,
        CollectionEntity::class,
        AnnotationEntity::class,
        BookmarkEntity::class,
        StudyNoteEntity::class,
        FlashcardEntity::class,
        QuizEntity::class,
        QuizAttemptEntity::class,
        VocabularyEntity::class,
        ConversationEntity::class,
        AudioJobEntity::class,
        AudioChunkEntity::class,
        ReadingSessionEntity::class,
        MetaEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun appDao(): AppDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "fire_counsel.db"
                )
                    .fallbackToDestructiveMigration(true)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
