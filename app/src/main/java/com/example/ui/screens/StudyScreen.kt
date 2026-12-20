package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import com.example.core.FsrsScheduler
import com.example.data.QuizQuestion
import com.example.data.ReviewGrade
import com.example.data.db.DocumentEntity
import com.example.data.db.FlashcardEntity
import com.example.data.db.QuizAttemptEntity
import com.example.data.db.QuizEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.BadRed
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.GoodGreen
import com.example.ui.theme.WarnAmber

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun StudyScreen(
    activeDoc: DocumentEntity?,
    flashcards: List<FlashcardEntity>,
    quizzes: List<QuizEntity>,
    quizAttempts: List<QuizAttemptEntity>,
    decodeQuestions: (QuizEntity) -> List<QuizQuestion>,
    onAddCard: (String, String, String?, String?) -> Unit,
    onGenerateCards: (DocumentEntity) -> Unit,
    onReviewCard: (FlashcardEntity, ReviewGrade) -> Unit,
    onDeleteCard: (String) -> Unit,
    onGenerateQuiz: (DocumentEntity) -> Unit,
    onSubmitQuiz: (String, Map<String, String>, List<QuizQuestion>) -> Unit,
    modifier: Modifier = Modifier
) {
    var tab by remember { mutableStateOf("review") } // review | cards | quizzes
    var revealed by remember { mutableStateOf(false) }
    var newCardDialog by remember { mutableStateOf(false) }
    var activeQuiz by remember { mutableStateOf<QuizEntity?>(null) }
    var quizAnswers by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var quizSubmitted by remember { mutableStateOf(false) }

    val now = System.currentTimeMillis()
    val dueCards = remember(flashcards, now) { flashcards.filter { it.dueAt <= now }.sortedBy { it.dueAt } }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column {
                Text("STUDY & REVIEWS", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("FSRS spaced repetition", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text("${dueCards.size} due · ${flashcards.size} total cards · ${quizzes.size} quizzes", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = tab == "review", onClick = { tab = "review" }, label = { Text("Review (${dueCards.size})") })
                FilterChip(selected = tab == "cards", onClick = { tab = "cards" }, label = { Text("All cards (${flashcards.size})") })
                FilterChip(selected = tab == "quizzes", onClick = { tab = "quizzes" }, label = { Text("Quizzes (${quizzes.size})") })
                OutlinedButton(onClick = { newCardDialog = true }, modifier = Modifier.testTag("study_add_card")) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Card")
                }
            }
        }

        if (activeDoc != null) {
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { onGenerateCards(activeDoc) },
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("study_gen_cards")
                    ) {
                        Icon(Icons.Filled.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Generate cards")
                    }
                    OutlinedButton(onClick = { onGenerateQuiz(activeDoc) }, modifier = Modifier.testTag("study_gen_quiz")) {
                        Icon(Icons.Filled.Quiz, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Generate quiz")
                    }
                }
            }
        }

        when (tab) {
            "review" -> {
                val card = dueCards.firstOrNull()
                if (card == null) {
                    item {
                        FcCard {
                            FcEmptyState(
                                icon = Icons.Filled.Psychology,
                                title = if (flashcards.isEmpty()) "No flashcards yet" else "All reviews complete!",
                                hint = if (flashcards.isEmpty()) "Add a card manually or generate cloze cards from your active document."
                                else "Come back later when your next FSRS interval arrives."
                            )
                        }
                    }
                } else {
                    item {
                        FcCard {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                FcBadge(FsrsScheduler.stateLabel(card.state), tone = "ember")
                                Text("${card.reps} reviews", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Spacer(Modifier.height(14.dp))
                            Text(card.front, style = MaterialTheme.typography.titleLarge)
                            card.sourceReference?.let {
                                Spacer(Modifier.height(6.dp))
                                Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Spacer(Modifier.height(18.dp))
                            if (!revealed) {
                                Button(
                                    onClick = { revealed = true },
                                    modifier = Modifier.fillMaxWidth().testTag("study_reveal_answer"),
                                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                                ) { Text("Show answer") }
                            } else {
                                Surface(
                                    color = MaterialTheme.colorScheme.surfaceVariant,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(card.back, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(14.dp))
                                }
                                Spacer(Modifier.height(14.dp))
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    GradeButton("Again", BadRed, Modifier.weight(1f)) { onReviewCard(card, ReviewGrade.AGAIN); revealed = false }
                                    GradeButton("Hard", WarnAmber, Modifier.weight(1f)) { onReviewCard(card, ReviewGrade.HARD); revealed = false }
                                    GradeButton("Good", GoodGreen, Modifier.weight(1f)) { onReviewCard(card, ReviewGrade.GOOD); revealed = false }
                                    GradeButton("Easy", EmberGlow, Modifier.weight(1f)) { onReviewCard(card, ReviewGrade.EASY); revealed = false }
                                }
                            }
                        }
                    }
                }
            }
            "cards" -> {
                items(flashcards, key = { it.id }) { card ->
                    FcCard(contentPadding = PaddingValues(14.dp)) {
                        Row(verticalAlignment = Alignment.Top) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(card.front, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(4.dp))
                                Text(card.back, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(4.dp))
                                FcBadge(FsrsScheduler.stateLabel(card.state))
                            }
                            IconButton(onClick = { onDeleteCard(card.id) }) {
                                Icon(Icons.Filled.Delete, contentDescription = "Delete card", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
            "quizzes" -> {
                val running = activeQuiz
                if (running != null) {
                    val questions = decodeQuestions(running)
                    item {
                        FcCard {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text(running.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                TextButton(onClick = { activeQuiz = null; quizAnswers = emptyMap(); quizSubmitted = false }) { Text("Exit") }
                            }
                            Spacer(Modifier.height(10.dp))
                            questions.forEachIndexed { idx, q ->
                                Column(modifier = Modifier.padding(bottom = 14.dp)) {
                                    Text("${idx + 1}. ${q.prompt}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                                    Spacer(Modifier.height(6.dp))
                                    q.options.forEach { opt ->
                                        val selected = quizAnswers[q.id] == opt
                                        val isCorrect = opt == q.correctAnswer
                                        val border = when {
                                            quizSubmitted && isCorrect -> GoodGreen
                                            quizSubmitted && selected && !isCorrect -> BadRed
                                            selected -> EmberPrimary
                                            else -> MaterialTheme.colorScheme.outline.copy(alpha = 0.4f)
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = if (selected) EmberPrimary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant,
                                            border = BorderStroke(1.dp, border),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 3.dp)
                                                .clickable(enabled = !quizSubmitted) {
                                                    quizAnswers = quizAnswers + (q.id to opt)
                                                }
                                        ) {
                                            Text(opt, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(12.dp))
                                        }
                                    }
                                    if (quizSubmitted) {
                                        Text("${q.explanation} [${q.sourceReference}]", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                            if (!quizSubmitted) {
                                Button(
                                    onClick = {
                                        quizSubmitted = true
                                        onSubmitQuiz(running.id, quizAnswers, questions)
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text("Submit answers") }
                            }
                        }
                    }
                } else {
                    if (quizzes.isEmpty()) {
                        item {
                            FcCard {
                                FcEmptyState(
                                    icon = Icons.Filled.Quiz,
                                    title = "No quizzes yet",
                                    hint = "Open a document and tap Generate quiz to create source-anchored MCQs."
                                )
                            }
                        }
                    } else {
                        items(quizzes, key = { it.id }) { quiz ->
                            val qCount = decodeQuestions(quiz).size
                            val best = quizAttempts.filter { it.quizId == quiz.id }.maxOfOrNull { it.score }
                            FcCard(
                                onClick = { activeQuiz = quiz; quizAnswers = emptyMap(); quizSubmitted = false },
                                contentPadding = PaddingValues(14.dp)
                            ) {
                                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(quiz.title, style = MaterialTheme.typography.titleSmall)
                                        Text("$qCount questions${best?.let { " · best ${it.toInt()}%" }.orEmpty()}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    FcBadge("Take", tone = "ember")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (newCardDialog) {
        var front by remember { mutableStateOf("") }
        var back by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { newCardDialog = false },
            title = { Text("New flashcard") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = front, onValueChange = { front = it }, label = { Text("Front / question") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = back, onValueChange = { back = it }, label = { Text("Back / answer") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    onClick = { onAddCard(front, back, activeDoc?.id, activeDoc?.title); newCardDialog = false },
                    enabled = front.isNotBlank() && back.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { newCardDialog = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun GradeButton(label: String, color: Color, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = color.copy(alpha = 0.16f),
        border = BorderStroke(1.dp, color.copy(alpha = 0.6f)),
        modifier = modifier.clickable(onClick = onClick)
    ) {
        Text(
            label,
            style = MaterialTheme.typography.labelLarge,
            color = color,
            modifier = Modifier.padding(vertical = 12.dp, horizontal = 4.dp),
            maxLines = 1,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center
        )
    }
}
