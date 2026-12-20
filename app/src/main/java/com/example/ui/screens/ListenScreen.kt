package com.example.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RecordVoiceOver
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.PlayerSnapshot
import com.example.data.VoiceOption
import com.example.data.db.AudioJobEntity
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.components.FcProgressBar
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import java.util.Locale

@Composable
fun ListenScreen(
    player: PlayerSnapshot,
    voices: List<VoiceOption>,
    ttsSpeed: Float,
    ttsVoiceId: String,
    activeDoc: DocumentEntity?,
    audioJobs: List<AudioJobEntity>,
    onStartDocNarration: (DocumentEntity) -> Unit,
    onResumeJob: (AudioJobEntity) -> Unit,
    onDeleteJob: (String) -> Unit,
    onTogglePlay: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onRateChange: (Float) -> Unit,
    onVoiceChange: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var voiceMenuOpen by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column {
                Text("LISTEN VAULT", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("Offline narration", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text(
                    "Resumable chunk narration powered by Android Text-to-Speech. Queue positions persist locally.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        // Now playing card
        item {
            FcCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Filled.Headphones, contentDescription = null, tint = EmberGlow)
                    Text(
                        if (player.jobId != null) player.title else "Ready to listen",
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (player.isPlaying) FcBadge("Playing", tone = "good")
                }
                Spacer(Modifier.height(8.dp))
                if (player.jobId != null) {
                    val pct = if (player.totalChunks > 0) ((player.chunkIndex + 1).toFloat() / player.totalChunks) * 100f else 0f
                    FcProgressBar(pct)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Chunk ${player.chunkIndex + 1} of ${player.totalChunks.coerceAtLeast(1)} (${Formatters.percentage(pct)})",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (player.currentText.isNotBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            player.currentText,
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 4,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    player.error?.let {
                        Spacer(Modifier.height(4.dp))
                        Text(it, style = MaterialTheme.typography.bodySmall, color = EmberGlow)
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = onPrev) { Icon(Icons.Filled.SkipPrevious, contentDescription = "Previous chunk") }
                        Spacer(Modifier.width(8.dp))
                        Button(
                            onClick = onTogglePlay,
                            colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                            modifier = Modifier.testTag("listen_play_pause")
                        ) {
                            Icon(if (player.isPlaying) Icons.Filled.Pause else Icons.Filled.PlayArrow, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(if (player.isPlaying) "Pause" else "Resume")
                        }
                        Spacer(Modifier.width(8.dp))
                        IconButton(onClick = onNext) { Icon(Icons.Filled.SkipNext, contentDescription = "Next chunk") }
                    }
                } else if (activeDoc != null) {
                    Text(
                        "Start reading aloud from \"${activeDoc.title}\".",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = { onStartDocNarration(activeDoc) },
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("listen_start_active")
                    ) {
                        Icon(Icons.Filled.PlayArrow, contentDescription = null)
                        Spacer(Modifier.width(6.dp))
                        Text("Read \"${activeDoc.title.take(24)}\"")
                    }
                } else {
                    Text(
                        "Import or open a document from Library to create a narration job.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Voice & Speed controls
        item {
            FcCard {
                Text("Speed · ${String.format(Locale.US, "%.2gx", ttsSpeed)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Slider(
                    value = ttsSpeed,
                    onValueChange = onRateChange,
                    valueRange = 0.5f..2.25f,
                    colors = SliderDefaults.colors(thumbColor = EmberPrimary, activeTrackColor = EmberPrimary)
                )
                Spacer(Modifier.height(6.dp))
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Voice", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            voices.firstOrNull { it.id == ttsVoiceId }?.name ?: "System default offline voice",
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    OutlinedButton(onClick = { voiceMenuOpen = true }, enabled = voices.isNotEmpty()) {
                        Icon(Icons.Filled.RecordVoiceOver, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Choose")
                    }
                    DropdownMenu(expanded = voiceMenuOpen, onDismissRequest = { voiceMenuOpen = false }) {
                        DropdownMenuItem(text = { Text("System default") }, onClick = { onVoiceChange(""); voiceMenuOpen = false })
                        voices.forEach { v ->
                            DropdownMenuItem(
                                text = { Text("${v.name} · ${v.language}", fontWeight = if (v.id == ttsVoiceId) FontWeight.Bold else FontWeight.Normal) },
                                onClick = { onVoiceChange(v.id); voiceMenuOpen = false }
                            )
                        }
                    }
                }
            }
        }

        // Saved jobs
        item {
            Text("Narration jobs (${audioJobs.size})", style = MaterialTheme.typography.titleMedium)
        }
        if (audioJobs.isEmpty()) {
            item {
                FcCard {
                    FcEmptyState(
                        icon = Icons.Filled.Headphones,
                        title = "No saved narration jobs",
                        hint = "Tap Listen on any document card or Read Aloud in the reader to create a resumable chunk job."
                    )
                }
            }
        } else {
            items(audioJobs, key = { it.id }) { job ->
                val pct = if (job.totalChunks > 0) ((job.currentChunkIndex + 1).toFloat() / job.totalChunks) * 100f else 0f
                FcCard(contentPadding = PaddingValues(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(job.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "${job.currentChunkIndex + 1}/${job.totalChunks} chunks · ${Formatters.formatDuration(job.totalDurationMs)} · ${job.status}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        IconButton(onClick = { onResumeJob(job) }) {
                            Icon(Icons.Filled.PlayArrow, contentDescription = "Resume job", tint = EmberGlow)
                        }
                        IconButton(onClick = { onDeleteJob(job.id) }) {
                            Icon(Icons.Filled.Delete, contentDescription = "Delete job", modifier = Modifier.size(18.dp))
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    FcProgressBar(pct)
                }
            }
        }
    }
}
