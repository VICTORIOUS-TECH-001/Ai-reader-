package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.core.TextTokenizer
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.components.FcProgressBar
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.JetBrainsMonoFont
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

@Composable
fun SpeedScreen(
    activeDoc: DocumentEntity?,
    overrideText: String?,
    defaultWpm: Int,
    onClearOverride: () -> Unit,
    onWpmSave: (Int) -> Unit,
    onLogSession: (String?, String, Int, Int, Int, Long) -> Unit,
    onOpenLibrary: () -> Unit,
    onBackToReader: () -> Unit,
    modifier: Modifier = Modifier
) {
    val sourceText = remember(overrideText, activeDoc?.fullText) {
        overrideText?.takeIf { it.isNotBlank() } ?: activeDoc?.fullText.orEmpty()
    }
    val tokens = remember(sourceText) { TextTokenizer.tokenize(sourceText).filter { it.text.isNotBlank() } }

    var wpm by remember(defaultWpm) { mutableIntStateOf(defaultWpm.coerceIn(100, 1000)) }
    var index by remember(sourceText) { mutableIntStateOf(0) }
    var playing by remember(sourceText) { mutableStateOf(false) }
    var sessionStart by remember { mutableLongStateOf(0L) }
    var presented by remember { mutableIntStateOf(0) }

    LaunchedEffect(playing, index, wpm, tokens) {
        if (!playing || tokens.isEmpty()) return@LaunchedEffect
        if (index >= tokens.size) {
            playing = false
            onLogSession(activeDoc?.id, "rsvp", wpm, presented, tokens.size, System.currentTimeMillis() - sessionStart)
            return@LaunchedEffect
        }
        val token = tokens[index]
        val delayMs = ((60_000.0 / wpm) * token.pause * token.emphasis).toLong().coerceAtLeast(80L)
        delay(delayMs)
        presented += 1
        index += 1
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("FAST READER · RSVP", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                    Text("Read at your pace", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                }
                if (overrideText != null) {
                    OutlinedButton(onClick = onClearOverride) { Text("Full doc") }
                } else {
                    OutlinedButton(onClick = onBackToReader) { Text("Reader") }
                }
            }
        }

        if (tokens.isEmpty()) {
            item {
                FcCard {
                    FcEmptyState(
                        icon = Icons.Filled.Speed,
                        title = "No text to speed-read",
                        hint = "Open a document or tap a passage in the reader and choose RSVP.",
                        action = {
                            Button(
                                onClick = onOpenLibrary,
                                colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                            ) { Text("Open Library") }
                        }
                    )
                }
            }
        } else {
            val safeIdx = index.coerceIn(0, tokens.lastIndex)
            val current = tokens[safeIdx]
            val orp = TextTokenizer.formatORP(current.text)
            val before = tokens.subList((safeIdx - 5).coerceAtLeast(0), safeIdx).joinToString(" ") { it.text }
            val after = tokens.subList((safeIdx + 1).coerceAtMost(tokens.size), (safeIdx + 6).coerceAtMost(tokens.size)).joinToString(" ") { it.text }
            val progressPct = ((safeIdx + 1).toFloat() / tokens.size) * 100f

            item {
                FcCard {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FcBadge("$wpm WPM", tone = "ember")
                        Spacer(Modifier.width(10.dp))
                        Text("${safeIdx + 1} / ${tokens.size} words", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Spacer(Modifier.height(16.dp))
                    // ORP focus stage
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(150.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.background),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = buildAnnotatedString {
                                append(orp.before)
                                withStyle(SpanStyle(color = EmberGlow, fontWeight = FontWeight.Bold)) { append(orp.focus) }
                                append(orp.after)
                            },
                            fontFamily = JetBrainsMonoFont,
                            fontSize = 36.sp,
                            color = MaterialTheme.colorScheme.onBackground,
                            textAlign = TextAlign.Center,
                            maxLines = 1
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    Text(
                        text = buildAnnotatedString {
                            append(before)
                            append(" ")
                            withStyle(SpanStyle(background = EmberPrimary.copy(alpha = 0.28f), color = EmberGlow, fontWeight = FontWeight.SemiBold)) {
                                append(current.text)
                            }
                            append(" ")
                            append(after)
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(16.dp))
                    FcProgressBar(progressPct)
                    Slider(
                        value = safeIdx.toFloat(),
                        onValueChange = { index = it.roundToInt() },
                        valueRange = 0f..tokens.lastIndex.toFloat().coerceAtLeast(1f),
                        colors = SliderDefaults.colors(thumbColor = EmberPrimary, activeTrackColor = EmberPrimary)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = { index = (index - 10).coerceAtLeast(0) }) {
                            Icon(Icons.Filled.SkipPrevious, contentDescription = "Back 10 words")
                        }
                        Spacer(Modifier.width(8.dp))
                        Button(
                            onClick = {
                                if (!playing) {
                                    if (index >= tokens.size) index = 0
                                    sessionStart = System.currentTimeMillis()
                                    presented = 0
                                    playing = true
                                } else {
                                    playing = false
                                    onLogSession(activeDoc?.id, "rsvp", wpm, presented, index, System.currentTimeMillis() - sessionStart)
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                            modifier = Modifier.testTag("speed_play_pause")
                        ) {
                            Icon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(if (playing) "Pause" else if (index >= tokens.size) "Restart" else "Start")
                        }
                        Spacer(Modifier.width(8.dp))
                        IconButton(onClick = { index = (index + 10).coerceAtMost(tokens.lastIndex) }) {
                            Icon(Icons.Filled.SkipNext, contentDescription = "Forward 10 words")
                        }
                        IconButton(onClick = { playing = false; index = 0; presented = 0 }) {
                            Icon(Icons.Filled.Replay, contentDescription = "Reset")
                        }
                    }
                }
            }

            item {
                FcCard {
                    Text("Speed · $wpm WPM", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Slider(
                        value = wpm.toFloat(),
                        onValueChange = { wpm = (it / 25f).roundToInt() * 25 },
                        onValueChangeFinished = { onWpmSave(wpm) },
                        valueRange = 100f..1000f,
                        colors = SliderDefaults.colors(thumbColor = EmberPrimary, activeTrackColor = EmberPrimary)
                    )
                    Text(
                        "Start around 250–350 WPM. Punctuation, clauses, and long words automatically add brief natural pauses.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}
