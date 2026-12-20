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
import androidx.compose.material.icons.filled.BookmarkAdd
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import com.example.core.FsrsScheduler
import com.example.data.DictionaryResult
import com.example.data.ReviewGrade
import com.example.data.db.VocabularyEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.BadRed
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.GoodGreen

@Composable
fun DictionaryScreen(
    result: DictionaryResult?,
    loading: Boolean,
    error: String?,
    vocabulary: List<VocabularyEntity>,
    decodeStringList: (String) -> List<String>,
    onLookup: (String) -> Unit,
    onSaveWord: (String, DictionaryResult?, String) -> Unit,
    onReviewVocab: (VocabularyEntity, ReviewGrade) -> Unit,
    onDeleteVocab: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var query by remember { mutableStateOf("") }
    var manualDef by remember { mutableStateOf("") }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column {
                Text("DICTIONARY & VOCABULARY", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("Look up & remember", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text("Live dictionaryapi.dev lookup with offline cache and FSRS vocabulary review.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item {
            FcCard {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        placeholder = { Text("Enter a word…") },
                        singleLine = true,
                        modifier = Modifier.weight(1f).testTag("dict_query_input")
                    )
                    Button(
                        onClick = { onLookup(query) },
                        enabled = query.isNotBlank() && !loading,
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("dict_lookup_button")
                    ) {
                        Icon(Icons.Filled.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                    }
                }
                if (loading) {
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), color = EmberPrimary, strokeWidth = 2.dp)
                        Text("Looking up definition…", style = MaterialTheme.typography.bodySmall)
                    }
                }
                error?.let {
                    Spacer(Modifier.height(10.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = BadRed)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = manualDef,
                        onValueChange = { manualDef = it },
                        label = { Text("Optional manual definition") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(onClick = { onSaveWord(query, null, manualDef); manualDef = "" }, enabled = query.isNotBlank()) {
                        Icon(Icons.Filled.BookmarkAdd, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Save manually")
                    }
                }
                result?.let { r ->
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(r.word, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        r.phonetic?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        r.partOfSpeech?.let { FcBadge(it, tone = "ember") }
                        if (r.source == "cache") FcBadge("Cached", tone = "good")
                    }
                    Spacer(Modifier.height(8.dp))
                    r.definitions.forEachIndexed { idx, def ->
                        Text("${idx + 1}. $def", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 4.dp))
                    }
                    r.examples.firstOrNull()?.let { ex ->
                        Spacer(Modifier.height(4.dp))
                        Text("Example: \"$ex\"", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = { onSaveWord(r.word, r, "") },
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                    ) {
                        Icon(Icons.Filled.BookmarkAdd, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Save to vocabulary")
                    }
                }
            }
        }

        item {
            Text("Saved vocabulary (${vocabulary.size})", style = MaterialTheme.typography.titleMedium)
        }
        if (vocabulary.isEmpty()) {
            item {
                FcCard {
                    FcEmptyState(
                        icon = Icons.Filled.Translate,
                        title = "No saved words yet",
                        hint = "Look up words here or tap Define on any passage in the Reader."
                    )
                }
            }
        } else {
            items(vocabulary, key = { it.id }) { entry ->
                val defs = decodeStringList(entry.definitionsJson)
                FcCard(contentPadding = PaddingValues(14.dp)) {
                    Row(verticalAlignment = Alignment.Top) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(entry.word, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                entry.partOfSpeech?.let { FcBadge(it) }
                                FcBadge(FsrsScheduler.stateLabel(entry.state), tone = "ember")
                            }
                            if (defs.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text(defs.first(), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        IconButton(onClick = { onDeleteVocab(entry.id) }) {
                            Icon(Icons.Filled.Delete, contentDescription = "Delete word", modifier = Modifier.size(18.dp))
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedButton(onClick = { onReviewVocab(entry, ReviewGrade.AGAIN) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                            Text("Again", color = BadRed)
                        }
                        OutlinedButton(onClick = { onReviewVocab(entry, ReviewGrade.GOOD) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                            Text("Good", color = GoodGreen)
                        }
                        OutlinedButton(onClick = { onReviewVocab(entry, ReviewGrade.EASY) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                            Text("Easy", color = EmberGlow)
                        }
                    }
                }
            }
        }
    }
}
