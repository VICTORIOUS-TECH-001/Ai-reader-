package com.example.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Search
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.SourceReference
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.BadRed
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import java.util.UUID

@Composable
fun ResearchScreen(
    activeDoc: DocumentEntity?,
    sources: List<SourceReference>,
    results: List<SourceReference>,
    loading: Boolean,
    error: String?,
    decodePageText: (DocumentEntity) -> List<String>,
    onSearchExternal: (String) -> Unit,
    onImportCitation: (String) -> Unit,
    onAddSource: (SourceReference) -> Unit,
    onRemoveSource: (String) -> Unit,
    onExportBibliography: () -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    var query by remember { mutableStateOf("") }
    var manual by remember { mutableStateOf("") }
    var passageQuery by remember { mutableStateOf("") }

    val passageMatches = remember(activeDoc, passageQuery) {
        val needle = passageQuery.trim().lowercase()
        if (activeDoc == null || needle.length < 2) emptyList()
        else decodePageText(activeDoc).mapIndexedNotNull { idx, text ->
            val pos = text.lowercase().indexOf(needle)
            if (pos >= 0) {
                val start = (pos - 60).coerceAtLeast(0)
                val end = (pos + needle.length + 120).coerceAtMost(text.length)
                (idx + 1) to text.substring(start, end).replace(Regex("\\s+"), " ").trim()
            } else null
        }.take(10)
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column {
                Text("RESEARCH DESK", style = MaterialTheme.typography.labelMedium, color = EmberGlow)
                Text("Evidence, not invention", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                Text("External Crossref/OpenAlex records are clearly separated from local document passages.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        // External scholarly search
        item {
            FcCard {
                Text("External lookup (Crossref & OpenAlex)", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { query = it },
                        placeholder = { Text("Title, topic, or author…") },
                        singleLine = true,
                        modifier = Modifier.weight(1f).testTag("research_query_input")
                    )
                    Button(
                        onClick = { onSearchExternal(query) },
                        enabled = query.isNotBlank() && !loading,
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("research_search_button")
                    ) {
                        Icon(Icons.Filled.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                    }
                }
                if (loading) {
                    Spacer(Modifier.height(10.dp))
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = EmberPrimary, strokeWidth = 2.dp)
                }
                error?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = BadRed)
                }
                if (results.isNotEmpty()) {
                    Spacer(Modifier.height(10.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        results.forEach { r ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                                    .padding(10.dp)
                            ) {
                                Row(verticalAlignment = Alignment.Top) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(r.title, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                        Text("${r.author} ${r.year}".trim(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    OutlinedButton(onClick = { onAddSource(r) }, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)) {
                                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Add")
                                    }
                                }
                                if (r.url.isNotBlank()) {
                                    IconButton(onClick = {
                                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(r.url))) }
                                    }) {
                                        Icon(Icons.Filled.OpenInNew, contentDescription = "Open source URL", modifier = Modifier.size(16.dp), tint = EmberGlow)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // DOI / URL / BibTeX import
        item {
            FcCard {
                Text("Import DOI, URL, or BibTeX", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = manual,
                    onValueChange = { manual = it },
                    placeholder = { Text("10.1000/example, https://…, or @article{title={…}}") },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { onImportCitation(manual); manual = "" },
                    enabled = manual.isNotBlank() && !loading
                ) {
                    Icon(Icons.Filled.Link, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Import citation")
                }
            }
        }

        // Local passage finder
        item {
            FcCard {
                Text("Find document passages", style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = passageQuery,
                    onValueChange = { passageQuery = it },
                    placeholder = { Text(activeDoc?.let { "Search ${it.title}" } ?: "Open a document first") },
                    enabled = activeDoc != null,
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                if (passageMatches.isNotEmpty() && activeDoc != null) {
                    Spacer(Modifier.height(8.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        passageMatches.forEach { (pg, snippet) ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                    .padding(10.dp)
                            ) {
                                FcBadge("p.$pg", tone = "ember")
                                Spacer(Modifier.height(4.dp))
                                Text("\"$snippet\"", style = MaterialTheme.typography.bodySmall)
                                Spacer(Modifier.height(4.dp))
                                OutlinedButton(
                                    onClick = {
                                        onAddSource(
                                            SourceReference(
                                                id = "src_${UUID.randomUUID()}",
                                                documentId = activeDoc.id,
                                                title = "${activeDoc.title} · p.$pg",
                                                page = pg,
                                                snippet = snippet,
                                                confidence = 1.0
                                            )
                                        )
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                ) { Text("Save source card") }
                            }
                        }
                    }
                }
            }
        }

        // Saved source cards
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Source cards (${sources.size})", style = MaterialTheme.typography.titleMedium)
                OutlinedButton(onClick = onExportBibliography, enabled = sources.isNotEmpty()) {
                    Icon(Icons.Filled.Download, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Export .md")
                }
            }
        }
        if (sources.isEmpty()) {
            item {
                FcCard {
                    FcEmptyState(icon = Icons.Filled.Public, title = "No sources saved", hint = "Search Crossref/OpenAlex, import a DOI, or save a local document passage.")
                }
            }
        } else {
            items(sources, key = { it.id }) { s ->
                FcCard(contentPadding = PaddingValues(14.dp)) {
                    Row(verticalAlignment = Alignment.Top) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                FcBadge(if (s.documentId != null) "Document" else "External", tone = if (s.documentId != null) "good" else "ember")
                                s.page?.let { Text("p.$it", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(s.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                            if (s.author.isNotBlank() || s.year.isNotBlank()) {
                                Text("${s.author} ${s.year}".trim(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (s.snippet.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(s.snippet, style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        IconButton(onClick = { onRemoveSource(s.id) }) {
                            Icon(Icons.Filled.Delete, contentDescription = "Remove source", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
    }
}
