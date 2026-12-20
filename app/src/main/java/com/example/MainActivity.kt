package com.example

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Headphones
import androidx.compose.material.icons.filled.LibraryBooks
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.data.AppView
import com.example.ui.MainViewModel
import com.example.ui.components.FcBackdrop
import com.example.ui.components.FcLogo
import com.example.ui.components.FcMiniPlayer
import com.example.ui.components.FcToastHost
import com.example.ui.screens.AiScreen
import com.example.ui.screens.DashboardScreen
import com.example.ui.screens.DictionaryScreen
import com.example.ui.screens.LibraryScreen
import com.example.ui.screens.ListenScreen
import com.example.ui.screens.NotesScreen
import com.example.ui.screens.ReaderScreen
import com.example.ui.screens.ResearchScreen
import com.example.ui.screens.SettingsScreen
import com.example.ui.screens.SpeedScreen
import com.example.ui.screens.StudyScreen
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.FireCounselTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val vm: MainViewModel = viewModel()
            val prefs by vm.preferences.collectAsStateWithLifecycle()
            FireCounselTheme(theme = prefs.theme) {
                FireCounselShell(vm)
            }
        }
    }
}

private fun iconFor(view: AppView): ImageVector = when (view) {
    AppView.DASHBOARD -> Icons.Filled.Dashboard
    AppView.LIBRARY -> Icons.Filled.LibraryBooks
    AppView.READER -> Icons.Filled.AutoStories
    AppView.LISTEN -> Icons.Filled.Headphones
    AppView.SPEED -> Icons.Filled.Speed
    AppView.STUDY -> Icons.Filled.Psychology
    AppView.DICTIONARY -> Icons.Filled.Translate
    AppView.NOTES -> Icons.Filled.EditNote
    AppView.RESEARCH -> Icons.Filled.Public
    AppView.AI -> Icons.Filled.AutoAwesome
    AppView.SETTINGS -> Icons.Filled.Settings
}

private val PRIMARY_NAV = listOf(
    AppView.DASHBOARD,
    AppView.LIBRARY,
    AppView.READER,
    AppView.LISTEN,
    AppView.STUDY
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FireCounselShell(vm: MainViewModel) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val currentView by vm.currentView.collectAsStateWithLifecycle()
    val prefs by vm.preferences.collectAsStateWithLifecycle()
    val allDocs by vm.allDocuments.collectAsStateWithLifecycle()
    val activeDoc by vm.activeDocument.collectAsStateWithLifecycle()
    val collections by vm.collections.collectAsStateWithLifecycle()
    val annotations by vm.annotations.collectAsStateWithLifecycle()
    val bookmarks by vm.bookmarks.collectAsStateWithLifecycle()
    val notes by vm.notes.collectAsStateWithLifecycle()
    val flashcards by vm.flashcards.collectAsStateWithLifecycle()
    val quizzes by vm.quizzes.collectAsStateWithLifecycle()
    val quizAttempts by vm.quizAttempts.collectAsStateWithLifecycle()
    val vocabulary by vm.vocabulary.collectAsStateWithLifecycle()
    val conversations by vm.conversations.collectAsStateWithLifecycle()
    val activeConvId by vm.activeConversationId.collectAsStateWithLifecycle()
    val audioJobs by vm.audioJobs.collectAsStateWithLifecycle()
    val readingSessions by vm.readingSessions.collectAsStateWithLifecycle()
    val researchSources by vm.researchSources.collectAsStateWithLifecycle()
    val researchResults by vm.researchResults.collectAsStateWithLifecycle()
    val researchLoading by vm.researchLoading.collectAsStateWithLifecycle()
    val researchError by vm.researchError.collectAsStateWithLifecycle()
    val dictResult by vm.dictResult.collectAsStateWithLifecycle()
    val dictLoading by vm.dictLoading.collectAsStateWithLifecycle()
    val dictError by vm.dictError.collectAsStateWithLifecycle()
    val searchQuery by vm.searchQuery.collectAsStateWithLifecycle()
    val speedText by vm.speedText.collectAsStateWithLifecycle()
    val aiSeed by vm.aiSeed.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val toasts by vm.toasts.collectAsStateWithLifecycle()
    val pendingDup by vm.pendingDuplicate.collectAsStateWithLifecycle()
    val player by vm.playerSnapshot.collectAsStateWithLifecycle()
    val voices by vm.voices.collectAsStateWithLifecycle()

    var moreOpen by remember { mutableStateOf(false) }
    var pendingExportText by remember { mutableStateOf<Pair<String, String>?>(null) }

    // Zero-permission Storage Access Framework launchers
    val importDocLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            vm.importDocument(context, uri, openAfter = currentView == AppView.READER)
        }
    }

    val exportFileLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("text/plain")
    ) { uri: Uri? ->
        val content = pendingExportText?.second
        pendingExportText = null
        if (uri != null && content != null) {
            scope.launch {
                runCatching {
                    context.contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(content.toByteArray(Charsets.UTF_8))
                    }
                    vm.notify("File exported", "success")
                }.onFailure { vm.notify("Export failed: ${it.message}", "error") }
            }
        }
    }

    val restoreBackupLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                runCatching {
                    val raw = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                    if (!raw.isNullOrBlank()) vm.restoreBackupJson(raw)
                }.onFailure { vm.notify("Could not read backup file", "error") }
            }
        }
    }

    fun triggerImport() {
        importDocLauncher.launch(arrayOf("*/*"))
    }

    fun triggerExport(filename: String, content: String) {
        pendingExportText = filename to content
        exportFileLauncher.launch(filename)
    }

    BackHandler(enabled = currentView != AppView.DASHBOARD) {
        vm.navigateBack()
    }

    val isFullScreenReader = currentView == AppView.READER

    FcBackdrop {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val isExpanded = maxWidth >= 840.dp

            Row(modifier = Modifier.fillMaxSize()) {
                // Navigation Rail on tablets/expanded displays
                if (isExpanded && !isFullScreenReader) {
                    NavigationRail(
                        containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.94f),
                        header = {
                            Spacer(Modifier.height(8.dp))
                            FcLogo(compact = true)
                            Spacer(Modifier.height(8.dp))
                        },
                        modifier = Modifier.fillMaxHeight()
                    ) {
                        AppView.entries.forEach { v ->
                            NavigationRailItem(
                                selected = currentView == v,
                                onClick = { vm.navigate(v) },
                                icon = { Icon(iconFor(v), contentDescription = v.label, modifier = Modifier.size(20.dp)) },
                                label = { Text(v.label.split(" ").first(), maxLines = 1) }
                            )
                        }
                    }
                }

                Column(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    // Compact Top Bar (hidden inside Reader because Reader has its own ReadEra-style chrome!)
                    if (!isFullScreenReader) {
                        Surface(
                            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f),
                            shadowElevation = 2.dp,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .windowInsetsPadding(WindowInsets.statusBars)
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                FcLogo(compact = true)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        currentView.label,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    activeDoc?.let {
                                        Text(
                                            it.title,
                                            style = MaterialTheme.typography.labelSmall,
                                            color = EmberGlow,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.clickable { vm.navigate(AppView.READER) }
                                        )
                                    }
                                }
                                if (busy) {
                                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = EmberPrimary, strokeWidth = 2.dp)
                                }
                                IconButton(onClick = { triggerImport() }, modifier = Modifier.testTag("topbar_import")) {
                                    Icon(Icons.Filled.UploadFile, contentDescription = "Import document", tint = EmberGlow)
                                }
                            }
                        }
                    }

                    // Screen Content
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        when (currentView) {
                            AppView.DASHBOARD -> DashboardScreen(
                                allDocuments = allDocs,
                                notes = notes,
                                flashcards = flashcards,
                                audioJobs = audioJobs,
                                readingSessions = readingSessions,
                                preferences = prefs,
                                onImportClick = { triggerImport() },
                                onOpenDocument = { vm.openDocument(it) },
                                onNavigate = { vm.navigate(it) }
                            )
                            AppView.LIBRARY -> LibraryScreen(
                                allDocuments = allDocs,
                                collections = collections,
                                searchQuery = searchQuery,
                                onSearchChange = { vm.setSearchQuery(it) },
                                onImportClick = { triggerImport() },
                                onOpenDocument = { vm.openDocument(it) },
                                onReadAloud = { vm.readAloudDocument(it) },
                                onToggleFavorite = { vm.toggleFavorite(it) },
                                onCycleStatus = { vm.cycleReadStatus(it) },
                                onSoftDelete = { vm.softDeleteDocument(it) },
                                onRestore = { vm.restoreDocument(it) },
                                onPermanentDelete = { vm.permanentlyDeleteDocument(it) },
                                onCreateCollection = { name, color, desc -> vm.createCollection(name, color, desc) },
                                onToggleDocCollection = { doc, cid -> vm.toggleDocCollection(doc, cid) },
                                onExportText = { doc ->
                                    triggerExport("${doc.title.take(40).replace(' ', '_')}.txt", vm.exportDocumentText(doc))
                                },
                                onExportNotes = { doc ->
                                    scope.launch {
                                        triggerExport("${doc.title.take(40).replace(' ', '_')}_notes.md", vm.exportAnnotationsMarkdown(doc))
                                    }
                                },
                                decodeCollectionIds = { vm.decodeStringList(it) }
                            )
                            AppView.READER -> ReaderScreen(
                                doc = activeDoc,
                                recentDocs = allDocs.filter { it.deletedAt == null }.sortedByDescending { it.lastOpenedAt },
                                preferences = prefs,
                                annotations = annotations,
                                bookmarks = bookmarks,
                                decodePageText = { vm.decodePageText(it) },
                                decodeToc = { vm.decodeToc(it) },
                                onBack = { vm.navigate(AppView.LIBRARY) },
                                onImportClick = { triggerImport() },
                                onOpenDocument = { vm.openDocument(it) },
                                onProgressChange = { id, page, pct -> vm.updateReadingProgress(id, page, pct) },
                                onUpdatePreferences = { vm.updatePreferences(it) },
                                onReadAloud = { doc, pg -> vm.readAloudDocument(doc, pg) },
                                onSpeakText = { vm.speakSelection(it) },
                                onSendToSpeed = { vm.setSpeedText(it); vm.navigate(AppView.SPEED) },
                                onAskAi = { vm.setAiSeed(it); vm.navigate(AppView.AI) },
                                onAddAnnotation = { dId, pg, q, t, c, n -> vm.addAnnotation(dId, pg, q, t, c, n) },
                                onAddBookmark = { dId, pg, pct, title, sel -> vm.addBookmark(dId, pg, pct, title, sel) },
                                onDeleteBookmark = { vm.deleteBookmark(it) },
                                onAddFlashcard = { f, b, dId, ref -> vm.addFlashcard(f, b, dId, ref) },
                                onDefineWord = { w -> vm.lookupWord(w); vm.navigate(AppView.DICTIONARY) },
                                onNotify = { vm.notify(it, "info") }
                            )
                            AppView.LISTEN -> ListenScreen(
                                player = player,
                                voices = voices,
                                ttsSpeed = prefs.ttsSpeed,
                                ttsVoiceId = prefs.ttsVoice,
                                activeDoc = activeDoc,
                                audioJobs = audioJobs,
                                onStartDocNarration = { vm.readAloudDocument(it) },
                                onResumeJob = { vm.resumeAudioJob(it) },
                                onDeleteJob = { vm.deleteAudioJob(it) },
                                onTogglePlay = { vm.togglePlayPause() },
                                onPrev = { vm.skipPrevChunk() },
                                onNext = { vm.skipNextChunk() },
                                onRateChange = { vm.setTtsRate(it) },
                                onVoiceChange = { vm.setTtsVoice(it) }
                            )
                            AppView.SPEED -> SpeedScreen(
                                activeDoc = activeDoc,
                                overrideText = speedText,
                                defaultWpm = prefs.defaultWpm,
                                onClearOverride = { vm.setSpeedText(null) },
                                onWpmSave = { w -> vm.updatePreferences { it.copy(defaultWpm = w) } },
                                onLogSession = { dId, mode, wpm, pres, comp, dur -> vm.logReadingSession(dId, mode, wpm, pres, comp, dur) },
                                onOpenLibrary = { vm.navigate(AppView.LIBRARY) },
                                onBackToReader = { vm.navigate(AppView.READER) }
                            )
                            AppView.STUDY -> StudyScreen(
                                activeDoc = activeDoc,
                                flashcards = flashcards,
                                quizzes = quizzes,
                                quizAttempts = quizAttempts,
                                decodeQuestions = { vm.decodeQuestions(it) },
                                onAddCard = { f, b, dId, ref -> vm.addFlashcard(f, b, dId, ref) },
                                onGenerateCards = { vm.generateFlashcardsForDoc(it) },
                                onReviewCard = { card, grade -> vm.reviewFlashcard(card, grade) },
                                onDeleteCard = { vm.deleteFlashcard(it) },
                                onGenerateQuiz = { vm.generateQuizForDoc(it) },
                                onSubmitQuiz = { qId, ans, qs -> vm.submitQuizAttempt(qId, ans, qs) }
                            )
                            AppView.DICTIONARY -> DictionaryScreen(
                                result = dictResult,
                                loading = dictLoading,
                                error = dictError,
                                vocabulary = vocabulary,
                                decodeStringList = { vm.decodeStringList(it) },
                                onLookup = { vm.lookupWord(it) },
                                onSaveWord = { w, r, m -> vm.saveVocabulary(w, r, m, docId = activeDoc?.id) },
                                onReviewVocab = { v, g -> vm.reviewVocabulary(v, g) },
                                onDeleteVocab = { vm.deleteVocabulary(it) }
                            )
                            AppView.NOTES -> NotesScreen(
                                activeDoc = activeDoc,
                                notes = notes,
                                annotations = annotations,
                                onSaveNote = { t, b, dId, exId -> vm.saveNote(t, b, dId, existingId = exId) },
                                onGenerateSmartNotes = { vm.generateSmartNotesForDoc(it) },
                                onDeleteNote = { vm.deleteNote(it) },
                                onDeleteAnnotation = { vm.deleteAnnotation(it) }
                            )
                            AppView.RESEARCH -> ResearchScreen(
                                activeDoc = activeDoc,
                                sources = researchSources,
                                results = researchResults,
                                loading = researchLoading,
                                error = researchError,
                                decodePageText = { vm.decodePageText(it) },
                                onSearchExternal = { vm.searchResearch(it) },
                                onImportCitation = { vm.importCitation(it) },
                                onAddSource = { vm.addResearchSource(it) },
                                onRemoveSource = { vm.removeResearchSource(it) },
                                onExportBibliography = { triggerExport("fire-counsel-bibliography.md", vm.exportBibliographyMarkdown()) }
                            )
                            AppView.AI -> AiScreen(
                                activeDoc = activeDoc,
                                preferences = prefs,
                                conversations = conversations,
                                activeConversationId = activeConvId,
                                seedPrompt = aiSeed,
                                decodeMessages = { vm.decodeMessages(it) },
                                onConsumeSeed = { vm.setAiSeed(null) },
                                onSelectConversation = { vm.setActiveConversationId(it) },
                                onAsk = { q, d -> vm.askGroundedAi(q, d) },
                                onDeleteConversation = { vm.deleteConversation(it) },
                                onToggleStrict = { strict -> vm.updatePreferences { it.copy(strictDocumentOnly = strict) } }
                            )
                            AppView.SETTINGS -> SettingsScreen(
                                preferences = prefs,
                                onUpdatePreferences = { vm.updatePreferences(it) },
                                onExportBackup = {
                                    scope.launch {
                                        triggerExport("fire-counsel-backup.json", vm.exportBackupJson())
                                    }
                                },
                                onImportBackup = { restoreBackupLauncher.launch(arrayOf("application/json", "*/*")) },
                                onClearAll = { vm.clearAllLocalData() }
                            )
                        }

                        // Toast host floating above bottom bars
                        FcToastHost(
                            toasts = toasts,
                            onDismiss = { vm.dismissToast(it) },
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = 12.dp)
                        )
                    }

                    // Persistent mini-player (shown outside Reader when playing)
                    if (!isFullScreenReader && player.jobId != null) {
                        FcMiniPlayer(
                            player = player,
                            onOpen = { vm.navigate(AppView.LISTEN) },
                            onTogglePlay = { vm.togglePlayPause() },
                            onPrev = { vm.skipPrevChunk() },
                            onNext = { vm.skipNextChunk() },
                            onClose = { vm.stopPlayer() }
                        )
                    }

                    // Bottom navigation bar on phones (hidden in full-screen Reader for maximum page height)
                    if (!isExpanded && !isFullScreenReader) {
                        NavigationBar(
                            containerColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                            windowInsets = WindowInsets.navigationBars
                        ) {
                            PRIMARY_NAV.forEach { v ->
                                NavigationBarItem(
                                    selected = currentView == v,
                                    onClick = { vm.navigate(v) },
                                    icon = { Icon(iconFor(v), contentDescription = v.label, modifier = Modifier.size(21.dp)) },
                                    label = { Text(v.label.split(" ").first(), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = EmberGlow,
                                        selectedTextColor = EmberGlow,
                                        indicatorColor = EmberPrimary.copy(alpha = 0.18f)
                                    ),
                                    modifier = Modifier.testTag("nav_${v.route}")
                                )
                            }
                            NavigationBarItem(
                                selected = currentView !in PRIMARY_NAV,
                                onClick = { moreOpen = true },
                                icon = { Icon(Icons.Filled.MoreHoriz, contentDescription = "More sections", modifier = Modifier.size(21.dp)) },
                                label = { Text("More", maxLines = 1) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = EmberGlow,
                                    selectedTextColor = EmberGlow,
                                    indicatorColor = EmberPrimary.copy(alpha = 0.18f)
                                ),
                                modifier = Modifier.testTag("nav_more")
                            )
                        }
                    }
                }
            }
        }
    }

    // All sections modal ("More")
    if (moreOpen) {
        AlertDialog(
            onDismissRequest = { moreOpen = false },
            title = { Text("All sections") },
            text = {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppView.entries.forEach { v ->
                        val selected = currentView == v
                        OutlinedButton(
                            onClick = { vm.navigate(v); moreOpen = false },
                            colors = if (selected) ButtonDefaults.outlinedButtonColors(contentColor = EmberGlow) else ButtonDefaults.outlinedButtonColors(),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.testTag("more_${v.route}")
                        ) {
                            Icon(iconFor(v), contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(v.label)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { moreOpen = false }) { Text("Close") } }
        )
    }

    // Duplicate Document Dialog
    pendingDup?.let { dup ->
        AlertDialog(
            onDismissRequest = { vm.resolveDuplicate("skip") },
            title = { Text("Duplicate document detected") },
            text = {
                Text("\"${dup.incoming.entity.title}\" matches an existing document (\"${dup.existing.title}\") by SHA-256 hash. How would you like to proceed?")
            },
            confirmButton = {
                Button(
                    onClick = { vm.resolveDuplicate("replace") },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                ) { Text("Replace (keep progress)") }
            },
            dismissButton = {
                Row {
                    TextButton(onClick = { vm.resolveDuplicate("keep") }) { Text("Keep both") }
                    TextButton(onClick = { vm.resolveDuplicate("skip") }) { Text("Skip") }
                }
            }
        )
    }
}
