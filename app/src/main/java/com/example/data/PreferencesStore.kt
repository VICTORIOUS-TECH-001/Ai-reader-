package com.example.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "fire_counsel_prefs")

class PreferencesStore(private val context: Context) {
    private object Keys {
        val THEME = stringPreferencesKey("theme")
        val READER_THEME = stringPreferencesKey("reader_theme")
        val READER_COLOR_MODE = stringPreferencesKey("reader_color_mode")
        val IS_RTL = booleanPreferencesKey("is_rtl")
        val TWO_PAGE_LANDSCAPE = booleanPreferencesKey("two_page_landscape")
        val SINGLE_COLUMN = booleanPreferencesKey("single_column")
        val PAGE_SCALING = stringPreferencesKey("page_scaling")
        val PAGE_SCALE_CUSTOM = floatPreferencesKey("page_scale_custom")
        val FONT_SIZE = intPreferencesKey("font_size")
        val LINE_HEIGHT = floatPreferencesKey("line_height")
        val FONT_FAMILY = stringPreferencesKey("font_family")
        val MARGINS = stringPreferencesKey("margins")
        val DEFAULT_WPM = intPreferencesKey("default_wpm")
        val TTS_SPEED = floatPreferencesKey("tts_speed")
        val TTS_VOICE = stringPreferencesKey("tts_voice")
        val STRICT_DOC_ONLY = booleanPreferencesKey("strict_doc_only")
        val REDUCE_MOTION = booleanPreferencesKey("reduce_motion")
        val DAILY_GOAL_MINUTES = intPreferencesKey("daily_goal_minutes")
    }

    val preferences: Flow<UserPreferences> = context.dataStore.data.map { prefs ->
        UserPreferences(
            theme = runCatching { ReaderTheme.valueOf(prefs[Keys.THEME] ?: "DARK") }.getOrDefault(ReaderTheme.DARK),
            readerTheme = runCatching { ReaderTheme.valueOf(prefs[Keys.READER_THEME] ?: "LIGHT") }.getOrDefault(ReaderTheme.LIGHT),
            readerColorMode = runCatching { ReaderColorMode.valueOf(prefs[Keys.READER_COLOR_MODE] ?: "DAY") }.getOrDefault(ReaderColorMode.DAY),
            isRtl = prefs[Keys.IS_RTL] ?: false,
            twoPageLandscape = prefs[Keys.TWO_PAGE_LANDSCAPE] ?: false,
            singleColumn = prefs[Keys.SINGLE_COLUMN] ?: true,
            pageScaling = runCatching { PageScaling.valueOf(prefs[Keys.PAGE_SCALING] ?: "FIT") }.getOrDefault(PageScaling.FIT),
            pageScaleCustom = prefs[Keys.PAGE_SCALE_CUSTOM] ?: 1.0f,
            fontSize = prefs[Keys.FONT_SIZE] ?: 17,
            lineHeight = prefs[Keys.LINE_HEIGHT] ?: 1.65f,
            fontFamily = runCatching { ReaderFontFamily.valueOf(prefs[Keys.FONT_FAMILY] ?: "SERIF") }.getOrDefault(ReaderFontFamily.SERIF),
            margins = runCatching { ReaderMargins.valueOf(prefs[Keys.MARGINS] ?: "NORMAL") }.getOrDefault(ReaderMargins.NORMAL),
            defaultWpm = prefs[Keys.DEFAULT_WPM] ?: 300,
            ttsSpeed = prefs[Keys.TTS_SPEED] ?: 1.0f,
            ttsVoice = prefs[Keys.TTS_VOICE] ?: "",
            strictDocumentOnly = prefs[Keys.STRICT_DOC_ONLY] ?: true,
            reduceMotion = prefs[Keys.REDUCE_MOTION] ?: false,
            dailyGoalMinutes = prefs[Keys.DAILY_GOAL_MINUTES] ?: 25
        )
    }

    suspend fun update(transform: (UserPreferences) -> UserPreferences) {
        context.dataStore.edit { prefs ->
            val current = UserPreferences(
                theme = runCatching { ReaderTheme.valueOf(prefs[Keys.THEME] ?: "DARK") }.getOrDefault(ReaderTheme.DARK),
                readerTheme = runCatching { ReaderTheme.valueOf(prefs[Keys.READER_THEME] ?: "LIGHT") }.getOrDefault(ReaderTheme.LIGHT),
                readerColorMode = runCatching { ReaderColorMode.valueOf(prefs[Keys.READER_COLOR_MODE] ?: "DAY") }.getOrDefault(ReaderColorMode.DAY),
                isRtl = prefs[Keys.IS_RTL] ?: false,
                twoPageLandscape = prefs[Keys.TWO_PAGE_LANDSCAPE] ?: false,
                singleColumn = prefs[Keys.SINGLE_COLUMN] ?: true,
                pageScaling = runCatching { PageScaling.valueOf(prefs[Keys.PAGE_SCALING] ?: "FIT") }.getOrDefault(PageScaling.FIT),
                pageScaleCustom = prefs[Keys.PAGE_SCALE_CUSTOM] ?: 1.0f,
                fontSize = prefs[Keys.FONT_SIZE] ?: 17,
                lineHeight = prefs[Keys.LINE_HEIGHT] ?: 1.65f,
                fontFamily = runCatching { ReaderFontFamily.valueOf(prefs[Keys.FONT_FAMILY] ?: "SERIF") }.getOrDefault(ReaderFontFamily.SERIF),
                margins = runCatching { ReaderMargins.valueOf(prefs[Keys.MARGINS] ?: "NORMAL") }.getOrDefault(ReaderMargins.NORMAL),
                defaultWpm = prefs[Keys.DEFAULT_WPM] ?: 300,
                ttsSpeed = prefs[Keys.TTS_SPEED] ?: 1.0f,
                ttsVoice = prefs[Keys.TTS_VOICE] ?: "",
                strictDocumentOnly = prefs[Keys.STRICT_DOC_ONLY] ?: true,
                reduceMotion = prefs[Keys.REDUCE_MOTION] ?: false,
                dailyGoalMinutes = prefs[Keys.DAILY_GOAL_MINUTES] ?: 25
            )
            val next = transform(current)
            prefs[Keys.THEME] = next.theme.name
            prefs[Keys.READER_THEME] = next.readerTheme.name
            prefs[Keys.READER_COLOR_MODE] = next.readerColorMode.name
            prefs[Keys.IS_RTL] = next.isRtl
            prefs[Keys.TWO_PAGE_LANDSCAPE] = next.twoPageLandscape
            prefs[Keys.SINGLE_COLUMN] = next.singleColumn
            prefs[Keys.PAGE_SCALING] = next.pageScaling.name
            prefs[Keys.PAGE_SCALE_CUSTOM] = next.pageScaleCustom
            prefs[Keys.FONT_SIZE] = next.fontSize.coerceIn(12, 30)
            prefs[Keys.LINE_HEIGHT] = next.lineHeight.coerceIn(1.2f, 2.3f)
            prefs[Keys.FONT_FAMILY] = next.fontFamily.name
            prefs[Keys.MARGINS] = next.margins.name
            prefs[Keys.DEFAULT_WPM] = next.defaultWpm.coerceIn(100, 1000)
            prefs[Keys.TTS_SPEED] = next.ttsSpeed.coerceIn(0.5f, 2.5f)
            prefs[Keys.TTS_VOICE] = next.ttsVoice
            prefs[Keys.STRICT_DOC_ONLY] = next.strictDocumentOnly
            prefs[Keys.REDUCE_MOTION] = next.reduceMotion
            prefs[Keys.DAILY_GOAL_MINUTES] = next.dailyGoalMinutes.coerceIn(5, 240)
        }
    }
}
