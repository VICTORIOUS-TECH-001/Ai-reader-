package com.example.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Upload
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.AppConstants
import com.example.data.ReaderColorMode
import com.example.data.ReaderTheme
import com.example.data.UserPreferences
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcConfirmDialog
import com.example.ui.theme.BadRed
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    preferences: UserPreferences,
    onUpdatePreferences: ((UserPreferences) -> UserPreferences) -> Unit,
    onExportBackup: () -> Unit,
    onImportBackup: () -> Unit,
    onClearAll: () -> Unit,
    modifier: Modifier = Modifier
) {
    var confirmClear by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column {
                Text("SETTINGS", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("Preferences & privacy", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text("All data, documents, notes, and reviews stay locally on this device.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        // Theme & Reader Color Mode
        item {
            FcCard {
                Text("App theme", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    ReaderTheme.entries.forEach { t ->
                        FilterChip(
                            selected = preferences.theme == t,
                            onClick = { onUpdatePreferences { it.copy(theme = t) } },
                            label = { Text(t.label) },
                            modifier = Modifier.testTag("theme_${t.name.lowercase()}")
                        )
                    }
                }
                Spacer(Modifier.height(14.dp))
                Text("Default reader color mode", style = MaterialTheme.typography.titleMedium)
                Text("Day mode renders PDFs on crisp white paper for maximum readability.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    ReaderColorMode.entries.forEach { m ->
                        FilterChip(
                            selected = preferences.readerColorMode == m,
                            onClick = { onUpdatePreferences { it.copy(readerColorMode = m) } },
                            label = { Text(m.label) }
                        )
                    }
                }
            }
        }

        // Goals & Defaults
        item {
            FcCard {
                Text("Daily reading goal · ${preferences.dailyGoalMinutes} min", style = MaterialTheme.typography.titleSmall)
                Slider(
                    value = preferences.dailyGoalMinutes.toFloat(),
                    onValueChange = { v -> onUpdatePreferences { it.copy(dailyGoalMinutes = (v / 5f).roundToInt() * 5) } },
                    valueRange = 5f..180f,
                    colors = SliderDefaults.colors(thumbColor = EmberPrimary, activeTrackColor = EmberPrimary)
                )
                Spacer(Modifier.height(8.dp))
                Text("Default RSVP speed · ${preferences.defaultWpm} WPM", style = MaterialTheme.typography.titleSmall)
                Slider(
                    value = preferences.defaultWpm.toFloat(),
                    onValueChange = { v -> onUpdatePreferences { it.copy(defaultWpm = (v / 25f).roundToInt() * 25) } },
                    valueRange = 150f..900f,
                    colors = SliderDefaults.colors(thumbColor = EmberPrimary, activeTrackColor = EmberPrimary)
                )
                Spacer(Modifier.height(8.dp))
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Strict document-only AI", modifier = Modifier.weight(1f))
                    Switch(checked = preferences.strictDocumentOnly, onCheckedChange = { v -> onUpdatePreferences { it.copy(strictDocumentOnly = v) } })
                }
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Reduce motion", modifier = Modifier.weight(1f))
                    Switch(checked = preferences.reduceMotion, onCheckedChange = { v -> onUpdatePreferences { it.copy(reduceMotion = v) } })
                }
            }
        }

        // Backup & Restore
        item {
            FcCard {
                Text("Backup & local storage", style = MaterialTheme.typography.titleMedium)
                Text("Export or restore metadata, notes, flashcards, vocabulary, and annotations as JSON.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(10.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onExportBackup,
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("settings_export_backup")
                    ) {
                        Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Export JSON")
                    }
                    OutlinedButton(onClick = onImportBackup, modifier = Modifier.testTag("settings_import_backup")) {
                        Icon(Icons.Filled.Upload, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Restore JSON")
                    }
                    OutlinedButton(
                        onClick = { confirmClear = true },
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = BadRed),
                        modifier = Modifier.testTag("settings_clear_data")
                    ) {
                        Icon(Icons.Filled.DeleteForever, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Clear data")
                    }
                }
            }
        }

        // Feature honesty status table
        item {
            Text("Feature status (honesty table)", style = MaterialTheme.typography.titleMedium)
        }
        items(AppConstants.FEATURE_STATUS) { item ->
            val tone = when (item.status) {
                "working" -> "good"
                "prepared" -> "ember"
                else -> "default"
            }
            FcCard(contentPadding = PaddingValues(12.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(item.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(2.dp))
                        Text(item.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    FcBadge(item.status.replaceFirstChar { it.uppercase() }, tone = tone)
                }
            }
        }
    }

    if (confirmClear) {
        FcConfirmDialog(
            title = "Clear all local data?",
            message = "This permanently removes every imported document, note, flashcard, highlight, vocabulary word, and narration job on this device.",
            confirmLabel = "Clear everything",
            danger = true,
            onDismiss = { confirmClear = false },
            onConfirm = {
                onClearAll()
                confirmClear = false
            }
        )
    }
}
