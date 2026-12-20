package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Sort
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.AppConstants
import com.example.data.db.CollectionEntity
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcConfirmDialog
import com.example.ui.components.FcEmptyState
import com.example.ui.components.FcProgressBar
import com.example.ui.theme.BadRed
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.GoodGreen

private enum class LibraryFilter(val label: String) {
    ALL("All"),
    TO_READ("To read"),
    READ("Read"),
    FAVORITES("Favorites")
}

private enum class LibrarySort(val label: String) {
    RECENT("Recently opened"),
    TITLE("Title"),
    AUTHOR("Author"),
    SIZE("Largest first"),
    PROGRESS("Progress")
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LibraryScreen(
    allDocuments: List<DocumentEntity>,
    collections: List<CollectionEntity>,
    searchQuery: String,
    onSearchChange: (String) -> Unit,
    onImportClick: () -> Unit,
    onOpenDocument: (String) -> Unit,
    onReadAloud: (DocumentEntity) -> Unit,
    onToggleFavorite: (DocumentEntity) -> Unit,
    onCycleStatus: (DocumentEntity) -> Unit,
    onSoftDelete: (DocumentEntity) -> Unit,
    onRestore: (String) -> Unit,
    onPermanentDelete: (String) -> Unit,
    onCreateCollection: (String, String, String) -> Unit,
    onToggleDocCollection: (DocumentEntity, String) -> Unit,
    onExportText: (DocumentEntity) -> Unit,
    onExportNotes: (DocumentEntity) -> Unit,
    decodeCollectionIds: (String) -> List<String>,
    modifier: Modifier = Modifier
) {
    var filter by remember { mutableStateOf(LibraryFilter.ALL) }
    var sort by remember { mutableStateOf(LibrarySort.RECENT) }
    var sortMenuOpen by remember { mutableStateOf(false) }
    var selectedCollectionId by remember { mutableStateOf<String?>(null) }
    var formatFilter by remember { mutableStateOf<String?>(null) }
    var newCollectionOpen by remember { mutableStateOf(false) }
    var collectionPickerDoc by remember { mutableStateOf<DocumentEntity?>(null) }
    var confirmPermanentDeleteId by remember { mutableStateOf<String?>(null) }

    val activeDocs = remember(allDocuments) { allDocuments.filter { it.deletedAt == null } }
    val trashedDocs = remember(allDocuments) { allDocuments.filter { it.deletedAt != null } }
    val formatsPresent = remember(activeDocs) { activeDocs.map { it.format.uppercase() }.distinct().sorted() }

    val visibleDocs = remember(activeDocs, searchQuery, filter, sort, selectedCollectionId, formatFilter) {
        val needle = searchQuery.trim().lowercase()
        activeDocs.filter { doc ->
            val matchesQuery = needle.isEmpty() ||
                doc.title.lowercase().contains(needle) ||
                doc.author.lowercase().contains(needle) ||
                doc.sourceName.lowercase().contains(needle) ||
                doc.format.lowercase().contains(needle) ||
                doc.series.lowercase().contains(needle) ||
                doc.folder.lowercase().contains(needle)
            val matchesFilter = when (filter) {
                LibraryFilter.ALL -> true
                LibraryFilter.TO_READ -> doc.toRead
                LibraryFilter.READ -> doc.haveRead
                LibraryFilter.FAVORITES -> doc.favorites
            }
            val matchesCol = selectedCollectionId == null ||
                decodeCollectionIds(doc.collectionIdsJson).contains(selectedCollectionId)
            val matchesFormat = formatFilter == null || doc.format.equals(formatFilter, ignoreCase = true)
            matchesQuery && matchesFilter && matchesCol && matchesFormat
        }.let { list ->
            when (sort) {
                LibrarySort.RECENT -> list.sortedByDescending { maxOf(it.lastOpenedAt, it.createdAt) }
                LibrarySort.TITLE -> list.sortedBy { it.title.lowercase() }
                LibrarySort.AUTHOR -> list.sortedBy { it.author.lowercase() }
                LibrarySort.SIZE -> list.sortedByDescending { it.sizeBytes }
                LibrarySort.PROGRESS -> list.sortedByDescending { it.progressPercentage }
            }
        }
    }

    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "LOCAL LIBRARY",
                        style = MaterialTheme.typography.labelMedium,
                        color = EmberGlow,
                        letterSpacing = 1.6.spOrDefault()
                    )
                    Text("Your documents", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onBackground)
                    Text(
                        "${activeDocs.size} documents · ${activeDocs.count { it.favorites }} favorites · ${activeDocs.count { it.haveRead }} read",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { newCollectionOpen = true },
                        modifier = Modifier.testTag("new_collection_button"),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Group")
                    }
                    Button(
                        onClick = onImportClick,
                        colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                        modifier = Modifier.testTag("library_import_button"),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Import")
                    }
                }
            }
        }

        // Search + Sort
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = onSearchChange,
                    placeholder = { Text("Search title, author, format…", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                    trailingIcon = {
                        if (searchQuery.isNotEmpty()) {
                            IconButton(onClick = { onSearchChange("") }) {
                                Icon(Icons.Filled.Close, contentDescription = "Clear search")
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).testTag("library_search_input")
                )
                Box {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f)),
                        modifier = Modifier
                            .clickable { sortMenuOpen = true }
                            .testTag("library_sort_button")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Sort, contentDescription = "Sort", modifier = Modifier.size(18.dp), tint = EmberGlow)
                            Text(sort.label.split(" ").first(), style = MaterialTheme.typography.labelLarge, maxLines = 1)
                        }
                    }
                    DropdownMenu(expanded = sortMenuOpen, onDismissRequest = { sortMenuOpen = false }) {
                        LibrarySort.entries.forEach { option ->
                            DropdownMenuItem(
                                text = { Text(option.label, fontWeight = if (sort == option) FontWeight.Bold else FontWeight.Normal) },
                                onClick = { sort = option; sortMenuOpen = false }
                            )
                        }
                    }
                }
            }
        }

        // Filter chips (Status + Format)
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                LibraryFilter.entries.forEach { f ->
                    FilterChip(
                        selected = filter == f,
                        onClick = { filter = f },
                        label = { Text(f.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = EmberPrimary.copy(alpha = 0.22f),
                            selectedLabelColor = EmberGlow
                        ),
                        modifier = Modifier.testTag("filter_${f.name.lowercase()}")
                    )
                }
                if (formatsPresent.size > 1) {
                    Spacer(Modifier.width(4.dp))
                    formatsPresent.forEach { fmt ->
                        FilterChip(
                            selected = formatFilter == fmt,
                            onClick = { formatFilter = if (formatFilter == fmt) null else fmt },
                            label = { Text(fmt) },
                            modifier = Modifier.testTag("format_$fmt")
                        )
                    }
                }
            }
        }

        // Collections row (replaces broken desktop-only fixed sidebar on mobile)
        if (collections.isNotEmpty()) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Filled.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    FilterChip(
                        selected = selectedCollectionId == null,
                        onClick = { selectedCollectionId = null },
                        label = { Text("All groups") }
                    )
                    collections.forEach { col ->
                        val count = activeDocs.count { decodeCollectionIds(it.collectionIdsJson).contains(col.id) }
                        FilterChip(
                            selected = selectedCollectionId == col.id,
                            onClick = { selectedCollectionId = if (selectedCollectionId == col.id) null else col.id },
                            leadingIcon = {
                                Box(
                                    modifier = Modifier
                                        .size(10.dp)
                                        .clip(CircleShape)
                                        .background(parseHexColor(col.color))
                                )
                            },
                            label = { Text("${col.title} ($count)") }
                        )
                    }
                }
            }
        }

        // Always render clickable document cards! (Fixes the original React blank-card bug!)
        if (visibleDocs.isEmpty()) {
            item {
                FcCard {
                    FcEmptyState(
                        icon = Icons.Filled.AutoStories,
                        title = if (searchQuery.isNotBlank() || filter != LibraryFilter.ALL || selectedCollectionId != null)
                            "No matching documents" else "Your library is empty",
                        hint = "Import PDF, EPUB, TXT, Markdown or DOCX files. Everything stays private on this device.",
                        action = {
                            Button(
                                onClick = onImportClick,
                                colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                                modifier = Modifier.testTag("empty_library_import")
                            ) {
                                Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("Choose documents")
                            }
                        }
                    )
                }
            }
        } else {
            items(visibleDocs, key = { it.id }) { doc ->
                LibraryDocCard(
                    doc = doc,
                    onOpen = { onOpenDocument(doc.id) },
                    onListen = { onReadAloud(doc) },
                    onToggleFavorite = { onToggleFavorite(doc) },
                    onCycleStatus = { onCycleStatus(doc) },
                    onManageCollections = { collectionPickerDoc = doc },
                    onExportText = { onExportText(doc) },
                    onExportNotes = { onExportNotes(doc) },
                    onTrash = { onSoftDelete(doc) }
                )
            }
        }

        // Trash section
        if (trashedDocs.isNotEmpty()) {
            item {
                Spacer(Modifier.height(8.dp))
                Text("Trash (${trashedDocs.size})", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Text("Deleted items remain local until permanently removed.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            items(trashedDocs, key = { "trash_${it.id}" }) { doc ->
                FcCard(contentPadding = PaddingValues(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(doc.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "Deleted ${Formatters.formatRelative(doc.deletedAt ?: doc.updatedAt)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        TextButton(onClick = { onRestore(doc.id) }) {
                            Icon(Icons.Filled.Restore, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Restore")
                        }
                        TextButton(
                            onClick = { confirmPermanentDeleteId = doc.id },
                            colors = ButtonDefaults.textButtonColors(contentColor = BadRed)
                        ) {
                            Text("Delete")
                        }
                    }
                }
            }
        }
    }

    if (newCollectionOpen) {
        NewCollectionDialog(
            defaultColor = AppConstants.COLLECTION_COLORS[collections.size % AppConstants.COLLECTION_COLORS.size],
            onDismiss = { newCollectionOpen = false },
            onCreate = { name, color, desc ->
                onCreateCollection(name, color, desc)
                newCollectionOpen = false
            }
        )
    }

    collectionPickerDoc?.let { doc ->
        val assigned = decodeCollectionIds(doc.collectionIdsJson).toSet()
        AlertDialog(
            onDismissRequest = { collectionPickerDoc = null },
            title = { Text("Collections for \"${doc.title.take(28)}\"") },
            text = {
                if (collections.isEmpty()) {
                    Text("No collections yet. Create one using the Group button.")
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        collections.forEach { col ->
                            val isMember = assigned.contains(col.id)
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (isMember) EmberPrimary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant,
                                border = if (isMember) BorderStroke(1.dp, EmberPrimary) else null,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        onToggleDocCollection(doc, col.id)
                                        collectionPickerDoc = null
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Box(Modifier.size(12.dp).clip(CircleShape).background(parseHexColor(col.color)))
                                    Text(col.title, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                                    if (isMember) Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = EmberGlow, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { collectionPickerDoc = null }) { Text("Done") }
            }
        )
    }

    confirmPermanentDeleteId?.let { id ->
        FcConfirmDialog(
            title = "Permanently delete?",
            message = "This removes the local file, annotations, notes, flashcards, and audio chunks for this document. This cannot be undone.",
            confirmLabel = "Delete forever",
            danger = true,
            onDismiss = { confirmPermanentDeleteId = null },
            onConfirm = {
                onPermanentDelete(id)
                confirmPermanentDeleteId = null
            }
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LibraryDocCard(
    doc: DocumentEntity,
    onOpen: () -> Unit,
    onListen: () -> Unit,
    onToggleFavorite: () -> Unit,
    onCycleStatus: () -> Unit,
    onManageCollections: () -> Unit,
    onExportText: () -> Unit,
    onExportNotes: () -> Unit,
    onTrash: () -> Unit
) {
    FcCard(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("doc_card_${doc.id}"),
        onClick = onOpen,
        contentPadding = PaddingValues(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top
        ) {
            // Crisp document format cover badge
            Box(
                modifier = Modifier
                    .width(48.dp)
                    .height(64.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(formatColor(doc.format).copy(alpha = 0.16f)),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        Icons.Filled.Description,
                        contentDescription = null,
                        tint = formatColor(doc.format),
                        modifier = Modifier.size(22.dp)
                    )
                    Text(
                        doc.format.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = formatColor(doc.format)
                    )
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        doc.title,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (doc.haveRead) {
                        FcBadge("Read", tone = "good")
                    } else if (doc.toRead) {
                        FcBadge("To read", tone = "ember")
                    }
                }
                Spacer(Modifier.height(2.dp))
                Text(
                    doc.author.ifBlank { doc.sourceName },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    "${Formatters.formatBytes(doc.sizeBytes)} · ${doc.pageCount} pages · ${Formatters.formatRelative(maxOf(doc.lastOpenedAt, doc.createdAt))}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1
                )
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    FcProgressBar(progressPercent = doc.progressPercentage, modifier = Modifier.weight(1f))
                    Text(
                        "${Formatters.percentage(doc.progressPercentage)} · p.${doc.progressPage}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
            verticalArrangement = Arrangement.Center
        ) {
            IconButton(onClick = onOpen, modifier = Modifier.testTag("doc_open_${doc.id}")) {
                Icon(Icons.Filled.AutoStories, contentDescription = "Open reader", tint = EmberGlow, modifier = Modifier.size(20.dp))
            }
            IconButton(onClick = onListen) {
                Icon(Icons.Filled.Headphones, contentDescription = "Listen aloud", modifier = Modifier.size(20.dp))
            }
            IconButton(onClick = onToggleFavorite) {
                Icon(
                    if (doc.favorites) Icons.Filled.Star else Icons.Filled.StarBorder,
                    contentDescription = if (doc.favorites) "Remove favorite" else "Favorite",
                    tint = if (doc.favorites) EmberGlow else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(20.dp)
                )
            }
            IconButton(onClick = onCycleStatus) {
                Icon(
                    when {
                        doc.haveRead -> Icons.Filled.CheckCircle
                        doc.toRead -> Icons.Filled.Bookmark
                        else -> Icons.Filled.BookmarkBorder
                    },
                    contentDescription = "Cycle reading status",
                    tint = if (doc.haveRead) GoodGreen else if (doc.toRead) EmberGlow else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(20.dp)
                )
            }
            IconButton(onClick = onManageCollections) {
                Icon(Icons.Filled.FolderOpen, contentDescription = "Collections", modifier = Modifier.size(20.dp))
            }
            IconButton(onClick = onExportText) {
                Icon(Icons.Filled.Download, contentDescription = "Export text", modifier = Modifier.size(19.dp))
            }
            IconButton(onClick = onExportNotes) {
                Icon(Icons.Filled.Description, contentDescription = "Export notes", modifier = Modifier.size(19.dp))
            }
            Spacer(Modifier.weight(1f))
            IconButton(onClick = onTrash) {
                Icon(Icons.Filled.Delete, contentDescription = "Move to trash", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(19.dp))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun NewCollectionDialog(
    defaultColor: String,
    onDismiss: () -> Unit,
    onCreate: (String, String, String) -> Unit
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var color by remember { mutableStateOf(defaultColor) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New collection") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Collection name") },
                    placeholder = { Text("e.g. Current reads") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("collection_name_input")
                )
                Text("Color", style = MaterialTheme.typography.labelMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppConstants.COLLECTION_COLORS.forEach { hex ->
                        Box(
                            modifier = Modifier
                                .size(32.dp)
                                .clip(CircleShape)
                                .background(parseHexColor(hex))
                                .clickable { color = hex }
                                .let { m ->
                                    if (color == hex) m.padding(3.dp).background(Color.White.copy(alpha = 0.25f), CircleShape)
                                    else m
                                }
                        )
                    }
                }
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description (optional)") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onCreate(title, color, description) },
                enabled = title.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                modifier = Modifier.testTag("create_collection_confirm")
            ) { Text("Create") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

private fun formatColor(format: String): Color = when (format.lowercase()) {
    "pdf" -> Color(0xFFFB5A17)
    "epub" -> Color(0xFF53D39B)
    "docx" -> Color(0xFF7AA7FF)
    "md" -> Color(0xFFD78BFF)
    else -> Color(0xFFFFD262)
}

private fun parseHexColor(hex: String): Color {
    return runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(EmberPrimary)
}

private fun androidx.compose.ui.unit.TextUnit.also(): androidx.compose.ui.unit.TextUnit = this
private fun Double.spOrDefault() = androidx.compose.ui.unit.TextUnit(this.toFloat(), androidx.compose.ui.unit.TextUnitType.Sp)
