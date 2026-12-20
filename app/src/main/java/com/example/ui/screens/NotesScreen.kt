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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.db.AnnotationEntity
import com.example.data.db.DocumentEntity
import com.example.data.db.StudyNoteEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NotesScreen(
    activeDoc: DocumentEntity?,
    notes: List<StudyNoteEntity>,
    annotations: List<AnnotationEntity>,
    onSaveNote: (String, String, String?, String?) -> Unit,
    onGenerateSmartNotes: (DocumentEntity) -> Unit,
    onDeleteNote: (String) -> Unit,
    onDeleteAnnotation: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var tab by remember { mutableStateOf("notes") }
    var editingNote by remember { mutableStateOf<StudyNoteEntity?>(null) }
    var newNoteOpen by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column {
                Text("SMART NOTES", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("Notes & highlights", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text("${notes.size} notes · ${annotations.size} annotations on active doc", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = tab == "notes", onClick = { tab = "notes" }, label = { Text("Notes (${notes.size})") })
                FilterChip(selected = tab == "annotations", onClick = { tab = "annotations" }, label = { Text("Highlights (${annotations.size})") })
                Button(
                    onClick = { newNoteOpen = true },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                    modifier = Modifier.testTag("notes_new_button")
                ) {
                    Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("New note")
                }
                if (activeDoc != null) {
                    OutlinedButton(onClick = { onGenerateSmartNotes(activeDoc) }) {
                        Icon(Icons.Filled.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Smart notes")
                    }
                }
            }
        }

        if (tab == "notes") {
            if (notes.isEmpty()) {
                item {
                    FcCard {
                        FcEmptyState(
                            icon = Icons.Filled.EditNote,
                            title = "No notes yet",
                            hint = "Create a manual note or generate source-anchored Smart Notes from your active document."
                        )
                    }
                }
            } else {
                items(notes, key = { it.id }) { note ->
                    FcCard(contentPadding = PaddingValues(14.dp)) {
                        Row(verticalAlignment = Alignment.Top) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(note.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                    FcBadge(note.type, tone = if (note.type == "smart") "ember" else "default")
                                }
                                Text(Formatters.formatRelative(note.updatedAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            IconButton(onClick = { editingNote = note }) {
                                Icon(Icons.Filled.Edit, contentDescription = "Edit note", modifier = Modifier.size(18.dp))
                            }
                            IconButton(onClick = { onDeleteNote(note.id) }) {
                                Icon(Icons.Filled.Delete, contentDescription = "Delete note", modifier = Modifier.size(18.dp))
                            }
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(note.content, style = MaterialTheme.typography.bodySmall, maxLines = 6, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        } else {
            if (annotations.isEmpty()) {
                item {
                    FcCard {
                        FcEmptyState(
                            icon = Icons.Filled.EditNote,
                            title = "No highlights yet",
                            hint = "Tap any paragraph in the Reader to highlight, underline, or attach a note."
                        )
                    }
                }
            } else {
                items(annotations, key = { it.id }) { ann ->
                    FcCard(contentPadding = PaddingValues(14.dp)) {
                        Row(verticalAlignment = Alignment.Top) {
                            Column(modifier = Modifier.weight(1f)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    FcBadge(ann.type.uppercase(), tone = "ember")
                                    ann.page?.let { Text("p.$it", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                                }
                                Spacer(Modifier.height(6.dp))
                                Text("\"${ann.quote}\"", style = MaterialTheme.typography.bodyMedium)
                                ann.note?.let {
                                    Spacer(Modifier.height(4.dp))
                                    Text("Note: $it", style = MaterialTheme.typography.bodySmall, color = EmberGlow)
                                }
                            }
                            IconButton(onClick = { onDeleteAnnotation(ann.id) }) {
                                Icon(Icons.Filled.Delete, contentDescription = "Delete annotation", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
        }
    }

    if (newNoteOpen || editingNote != null) {
        var title by remember(editingNote) { mutableStateOf(editingNote?.title.orEmpty()) }
        var body by remember(editingNote) { mutableStateOf(editingNote?.content.orEmpty()) }
        AlertDialog(
            onDismissRequest = { newNoteOpen = false; editingNote = null },
            title = { Text(if (editingNote == null) "New note" else "Edit note") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Title") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = body, onValueChange = { body = it }, label = { Text("Content") }, minLines = 5, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onSaveNote(title, body, activeDoc?.id, editingNote?.id)
                        newNoteOpen = false
                        editingNote = null
                    },
                    enabled = title.isNotBlank() || body.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { newNoteOpen = false; editingNote = null }) { Text("Cancel") } }
        )
    }
}
