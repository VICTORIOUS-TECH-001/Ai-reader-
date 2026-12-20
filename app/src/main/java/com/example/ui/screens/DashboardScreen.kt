package com.example.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.TrackChanges
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.core.Formatters
import com.example.data.AppConstants
import com.example.data.AppView
import com.example.data.UserPreferences
import com.example.data.db.AudioJobEntity
import com.example.data.db.DocumentEntity
import com.example.data.db.FlashcardEntity
import com.example.data.db.ReadingSessionEntity
import com.example.data.db.StudyNoteEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.components.FcProgressBar
import com.example.ui.components.FcStatCard
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import java.util.Calendar
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DashboardScreen(
    allDocuments: List<DocumentEntity>,
    notes: List<StudyNoteEntity>,
    flashcards: List<FlashcardEntity>,
    audioJobs: List<AudioJobEntity>,
    readingSessions: List<ReadingSessionEntity>,
    preferences: UserPreferences,
    onImportClick: () -> Unit,
    onOpenDocument: (String) -> Unit,
    onNavigate: (AppView) -> Unit,
    modifier: Modifier = Modifier
) {
    val activeDocs = remember(allDocuments) {
        allDocuments.filter { it.deletedAt == null }.sortedByDescending { maxOf(it.lastOpenedAt, it.createdAt) }
    }
    val continueDoc = remember(activeDocs) {
        activeDocs.firstOrNull { it.progressPercentage > 0f && it.progressPercentage < 100f } ?: activeDocs.firstOrNull()
    }
    val startOfDay = remember {
        Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }
    val minutesToday = remember(readingSessions, startOfDay) {
        readingSessions.filter { it.startedAt >= startOfDay }.sumOf { it.durationMs } / 60_000.0
    }
    val goal = preferences.dailyGoalMinutes.coerceAtLeast(1)
    val now = System.currentTimeMillis()
    val dueCards = remember(flashcards, now) { flashcards.count { it.dueAt <= now } }
    val totalAudioMs = remember(audioJobs) { audioJobs.sumOf { it.totalDurationMs } }
    val workingCount = remember { AppConstants.FEATURE_STATUS.count { it.status == "working" } }
    val preparedCount = remember { AppConstants.FEATURE_STATUS.count { it.status == "prepared" } }
    val laterCount = remember { AppConstants.FEATURE_STATUS.count { it.status == "later" } }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Hero card
        item {
            FcCard(contentPadding = PaddingValues(20.dp)) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            FcBadge("Local-first · private by design", tone = "ember")
                            Spacer(Modifier.height(12.dp))
                            Text(
                                text = buildAnnotatedString {
                                    append("Read deeply.\n")
                                    withStyle(SpanStyle(color = EmberGlow)) { append("Remember longer.") }
                                },
                                style = MaterialTheme.typography.displaySmall,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(Modifier.height(8.dp))
                            Text(
                                "Read PDFs, EPUBs, and DOCX with crisp pages, offline read-aloud, RSVP speed reading, FSRS flashcards, and document-grounded notes.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(16.dp))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (continueDoc != null) {
                                    Button(
                                        onClick = { onOpenDocument(continueDoc.id) },
                                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                                        modifier = Modifier.testTag("dashboard_continue_button")
                                    ) {
                                        Icon(Icons.Filled.AutoStories, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Continue \"${continueDoc.title.take(18)}\"")
                                    }
                                } else {
                                    Button(
                                        onClick = onImportClick,
                                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                                        modifier = Modifier.testTag("dashboard_import_button")
                                    ) {
                                        Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Import first document")
                                    }
                                }
                                OutlinedButton(onClick = { onNavigate(AppView.SPEED) }, modifier = Modifier.testTag("dashboard_speed_button")) {
                                    Text("Speed Reader")
                                }
                                OutlinedButton(onClick = { onNavigate(AppView.STUDY) }, modifier = Modifier.testTag("dashboard_study_button")) {
                                    Text("Review today")
                                }
                            }
                        }
                        Image(
                            painter = painterResource(R.drawable.fire_counsel_flame),
                            contentDescription = null,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.size(86.dp).clip(RoundedCornerShape(14.dp))
                        )
                    }
                }
            }
        }

        // Stats grid (2x2 on phones)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FcStatCard(
                        icon = Icons.Filled.MenuBook,
                        label = "Documents",
                        value = activeDocs.size.toString(),
                        hint = "${notes.size} notes",
                        modifier = Modifier.weight(1f)
                    )
                    FcStatCard(
                        icon = Icons.Filled.TrackChanges,
                        label = "Daily goal",
                        value = "${minutesToday.roundToInt()} / $goal m",
                        hint = "${Formatters.percentage((minutesToday.toFloat() / goal) * 100f)} done",
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    FcStatCard(
                        icon = Icons.Filled.Psychology,
                        label = "Cards due",
                        value = dueCards.toString(),
                        hint = "${flashcards.size} total cards",
                        modifier = Modifier.weight(1f)
                    )
                    FcStatCard(
                        icon = Icons.Filled.Headphones,
                        label = "Listening",
                        value = audioJobs.size.toString(),
                        hint = "${Formatters.formatDuration(totalAudioMs)} queued",
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Recently opened
        item {
            FcCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Recently opened", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                    TextButton(onClick = { onNavigate(AppView.LIBRARY) }) {
                        Text("View library", color = EmberGlow)
                        Spacer(Modifier.width(4.dp))
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, modifier = Modifier.size(16.dp), tint = EmberGlow)
                    }
                }
                Spacer(Modifier.height(6.dp))
                if (activeDocs.isEmpty()) {
                    FcEmptyState(
                        icon = Icons.Filled.AutoStories,
                        title = "Nothing here yet",
                        hint = "Import a PDF, EPUB, DOCX, TXT, or Markdown file to start reading."
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        activeDocs.take(5).forEach { doc ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                                    .clickable { onOpenDocument(doc.id) }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(40.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(Brush.linearGradient(listOf(EmberPrimary.copy(alpha = 0.25f), EmberGlow.copy(alpha = 0.12f)))),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(Icons.Filled.AutoStories, contentDescription = null, tint = EmberGlow, modifier = Modifier.size(20.dp))
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(doc.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        "${doc.format.uppercase()} · p.${doc.progressPage}/${doc.pageCount} · ${Formatters.formatRelative(maxOf(doc.lastOpenedAt, doc.createdAt))}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Spacer(Modifier.height(6.dp))
                                    FcProgressBar(progressPercent = doc.progressPercentage)
                                }
                                Text(Formatters.percentage(doc.progressPercentage), style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                            }
                        }
                    }
                }
            }
        }

        // Today's focus & honesty card
        item {
            FcCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Filled.AutoAwesome, contentDescription = null, tint = EmberGlow, modifier = Modifier.size(20.dp))
                    Text("Today's focus", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                }
                Spacer(Modifier.height(10.dp))
                FocusRow("Review due flashcards", if (dueCards > 0) "$dueCards due" else "All caught up", if (dueCards > 0) "ember" else "good") {
                    onNavigate(AppView.STUDY)
                }
                Spacer(Modifier.height(8.dp))
                FocusRow("Ask a grounded question", "Local AI", "default") { onNavigate(AppView.AI) }
                Spacer(Modifier.height(8.dp))
                FocusRow("Open Listen Vault", "TTS", "default") { onNavigate(AppView.LISTEN) }
                Spacer(Modifier.height(8.dp))
                FocusRow("Open Fast Reader", "RSVP", "default") { onNavigate(AppView.SPEED) }
                Spacer(Modifier.height(14.dp))
                Text(
                    "FEATURE HONESTY",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    "$workingCount working · $preparedCount prepared · $laterCount later",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                TextButton(onClick = { onNavigate(AppView.SETTINGS) }, contentPadding = PaddingValues(0.dp)) {
                    Text("See full status table", color = EmberGlow)
                }
            }
        }
    }
}

@Composable
private fun FocusRow(title: String, badge: String, tone: String, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
        FcBadge(badge, tone = tone)
    }
}
