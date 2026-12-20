package com.example.ui.screens

import android.graphics.Bitmap
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.FormatListBulleted
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Brightness6
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.FormatUnderlined
import androidx.compose.material.icons.filled.Highlight
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.NoteAdd
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Style
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.UploadFile
import androidx.compose.material.icons.filled.ViewStream
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.core.PdfPageRenderer
import com.example.data.AppConstants
import com.example.data.ReaderColorMode
import com.example.data.ReaderFontFamily
import com.example.data.ReaderMargins
import com.example.data.TocItem
import com.example.data.UserPreferences
import com.example.data.db.AnnotationEntity
import com.example.data.db.BookmarkEntity
import com.example.data.db.DocumentEntity
import com.example.ui.components.FcBadge
import com.example.ui.components.FcCard
import com.example.ui.components.FcEmptyState
import com.example.ui.theme.EmberGlow
import com.example.ui.theme.EmberPrimary
import com.example.ui.theme.InterFont
import com.example.ui.theme.MerriweatherFont
import com.example.ui.theme.readerPalette
import kotlinx.coroutines.launch
import java.io.File
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReaderScreen(
    doc: DocumentEntity?,
    recentDocs: List<DocumentEntity>,
    preferences: UserPreferences,
    annotations: List<AnnotationEntity>,
    bookmarks: List<BookmarkEntity>,
    decodePageText: (DocumentEntity) -> List<String>,
    decodeToc: (DocumentEntity) -> List<TocItem>,
    onBack: () -> Unit,
    onImportClick: () -> Unit,
    onOpenDocument: (String) -> Unit,
    onProgressChange: (String, Int, Float) -> Unit,
    onUpdatePreferences: ((UserPreferences) -> UserPreferences) -> Unit,
    onReadAloud: (DocumentEntity, Int) -> Unit,
    onSpeakText: (String) -> Unit,
    onSendToSpeed: (String) -> Unit,
    onAskAi: (String) -> Unit,
    onAddAnnotation: (String, Int?, String, String, String, String?) -> Unit,
    onAddBookmark: (String, Int, Float, String?, String?) -> Unit,
    onDeleteBookmark: (String) -> Unit,
    onAddFlashcard: (String, String, String?, String?) -> Unit,
    onDefineWord: (String) -> Unit,
    onNotify: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    // Graceful empty state instead of blank/black crash when no document is active
    if (doc == null) {
        Box(
            modifier = modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .windowInsetsPadding(WindowInsets.statusBars)
                .padding(16.dp),
            contentAlignment = Alignment.Center
        ) {
            FcCard(modifier = Modifier.widthIn(max = 520.dp)) {
                FcEmptyState(
                    icon = Icons.Filled.AutoStories,
                    title = "No document open",
                    hint = "Import a PDF, EPUB, DOCX, TXT, or Markdown file to start reading in high-contrast Day, Sepia, or Night mode.",
                    action = {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = onImportClick,
                                colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black),
                                modifier = Modifier.testTag("reader_empty_import")
                            ) {
                                Icon(Icons.Filled.UploadFile, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("Import document")
                            }
                            if (recentDocs.isNotEmpty()) {
                                OutlinedButton(onClick = { onOpenDocument(recentDocs.first().id) }) {
                                    Text("Open \"${recentDocs.first().title.take(22)}\"")
                                }
                            }
                        }
                    }
                )
            }
        }
        return
    }

    val palette = readerPalette(preferences.readerColorMode)
    val pageTexts = remember(doc.id, doc.pageTextJson, doc.fullText) { decodePageText(doc) }
    val toc = remember(doc.id, doc.tocJson) { decodeToc(doc) }
    val isPdfFile = remember(doc.id, doc.format, doc.filePath) {
        doc.format.equals("pdf", ignoreCase = true) && !doc.filePath.isNullOrBlank() && File(doc.filePath).exists()
    }
    val totalPages = remember(doc.id, doc.pageCount, pageTexts.size) {
        maxOf(1, if (isPdfFile) doc.pageCount else pageTexts.size)
    }

    val listState = rememberLazyListState(
        initialFirstVisibleItemIndex = (doc.progressPage - 1).coerceIn(0, (totalPages - 1).coerceAtLeast(0))
    )
    val coroutineScope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current

    var currentPage by remember(doc.id) { mutableIntStateOf(doc.progressPage.coerceIn(1, totalPages)) }
    var searchOpen by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var settingsOpen by remember { mutableStateOf(false) }
    var tocOpen by remember { mutableStateOf(false) }
    var bookmarksOpen by remember { mutableStateOf(false) }
    var moreMenuOpen by remember { mutableStateOf(false) }
    var brightnessBarVisible by remember { mutableStateOf(true) }
    var brightness by remember { mutableFloatStateOf(1f) }
    var singlePageMode by remember { mutableStateOf(false) }
    var horizontalLocked by remember { mutableStateOf(true) }
    var zoomScale by remember { mutableFloatStateOf(1f) }
    var chromeVisible by remember { mutableStateOf(true) }
    var passageActionText by remember { mutableStateOf<String?>(null) }
    var noteDraftForText by remember { mutableStateOf<String?>(null) }
    var selectedColorHex by remember { mutableStateOf(AppConstants.HIGHLIGHT_COLORS.first()) }

    val visiblePage by remember {
        derivedStateOf {
            if (singlePageMode) currentPage
            else (listState.firstVisibleItemIndex + 1).coerceIn(1, totalPages)
        }
    }

    LaunchedEffect(visiblePage, doc.id) {
        currentPage = visiblePage
        val pct = (visiblePage.toFloat() / totalPages.coerceAtLeast(1)) * 100f
        onProgressChange(doc.id, visiblePage, pct)
    }

    val searchHits = remember(searchQuery, pageTexts) {
        val needle = searchQuery.trim().lowercase()
        if (needle.length < 2) emptyList()
        else pageTexts.mapIndexedNotNull { idx, text ->
            val pos = text.lowercase().indexOf(needle)
            if (pos >= 0) {
                val start = (pos - 45).coerceAtLeast(0)
                val end = (pos + needle.length + 75).coerceAtMost(text.length)
                (idx + 1) to text.substring(start, end).replace(Regex("\\s+"), " ").trim()
            } else null
        }.take(25)
    }

    val isBookmarkedCurrent = bookmarks.any { it.page == currentPage }

    fun jumpToPage(target: Int) {
        val clamped = target.coerceIn(1, totalPages)
        currentPage = clamped
        if (!singlePageMode) {
            coroutineScope.launch { listState.scrollToItem(clamped - 1) }
        }
    }

    fun cycleColorMode() {
        val order = ReaderColorMode.entries
        val next = order[(order.indexOf(preferences.readerColorMode) + 1) % order.size]
        onUpdatePreferences { it.copy(readerColorMode = next) }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(palette.backdrop)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // --- Crisp ReadEra-inspired Top Toolbar ---
            AnimatedVisibility(visible = chromeVisible) {
                Surface(
                    color = palette.chrome,
                    shadowElevation = 4.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.windowInsetsPadding(WindowInsets.statusBars)) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 4.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            IconButton(onClick = onBack, modifier = Modifier.testTag("reader_back")) {
                                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = palette.chromeContent)
                            }
                            Spacer(Modifier.weight(1f))
                            IconButton(onClick = { onReadAloud(doc, currentPage) }, modifier = Modifier.testTag("reader_speak")) {
                                Icon(Icons.AutoMirrored.Filled.VolumeUp, contentDescription = "Read aloud", tint = palette.chromeContent)
                            }
                            IconButton(onClick = { searchOpen = !searchOpen }, modifier = Modifier.testTag("reader_search_toggle")) {
                                Icon(Icons.Filled.Search, contentDescription = "Search in document", tint = palette.chromeContent)
                            }
                            IconButton(onClick = { tocOpen = true }, modifier = Modifier.testTag("reader_toc")) {
                                Icon(Icons.AutoMirrored.Filled.FormatListBulleted, contentDescription = "Contents", tint = palette.chromeContent)
                            }
                            IconButton(onClick = { settingsOpen = true }, modifier = Modifier.testTag("reader_settings")) {
                                Icon(Icons.Filled.Settings, contentDescription = "Reader settings", tint = palette.chromeContent)
                            }
                            Box {
                                IconButton(onClick = { moreMenuOpen = true }, modifier = Modifier.testTag("reader_more")) {
                                    Icon(Icons.Filled.MoreVert, contentDescription = "More actions", tint = palette.chromeContent)
                                }
                                DropdownMenu(expanded = moreMenuOpen, onDismissRequest = { moreMenuOpen = false }) {
                                    DropdownMenuItem(
                                        text = { Text("Bookmarks (${bookmarks.size})") },
                                        leadingIcon = { Icon(Icons.Filled.Bookmark, contentDescription = null) },
                                        onClick = { moreMenuOpen = false; bookmarksOpen = true }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Fast Reader (RSVP)") },
                                        leadingIcon = { Icon(Icons.Filled.Speed, contentDescription = null) },
                                        onClick = { moreMenuOpen = false; onSendToSpeed(pageTexts.getOrElse(currentPage - 1) { doc.fullText }) }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Ask Grounded AI") },
                                        leadingIcon = { Icon(Icons.Filled.AutoAwesome, contentDescription = null) },
                                        onClick = { moreMenuOpen = false; onAskAi("Summarize page $currentPage of ${doc.title}") }
                                    )
                                    DropdownMenuItem(
                                        text = { Text(if (brightnessBarVisible) "Hide brightness bar" else "Show brightness bar") },
                                        leadingIcon = { Icon(Icons.Filled.Brightness6, contentDescription = null) },
                                        onClick = { moreMenuOpen = false; brightnessBarVisible = !brightnessBarVisible }
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Annotations (${annotations.size})") },
                                        leadingIcon = { Icon(Icons.Filled.Highlight, contentDescription = null) },
                                        onClick = {
                                            moreMenuOpen = false
                                            val firstQuote = pageTexts.getOrElse(currentPage - 1) { doc.title }.take(180)
                                            passageActionText = firstQuote
                                        }
                                    )
                                }
                            }
                        }
                        Text(
                            text = doc.title,
                            style = MaterialTheme.typography.titleMedium,
                            color = palette.chromeContent,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 10.dp)
                        )
                    }
                }
            }

            // --- Brightness Strip (matches screenshot) ---
            AnimatedVisibility(visible = chromeVisible && brightnessBarVisible) {
                Surface(
                    color = palette.pageBackground,
                    shadowElevation = 1.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = { cycleColorMode() }) {
                            Icon(Icons.Filled.Brightness6, contentDescription = "Cycle color mode", tint = palette.muted, modifier = Modifier.size(20.dp))
                        }
                        Slider(
                            value = brightness,
                            onValueChange = { brightness = it },
                            valueRange = 0.35f..1.0f,
                            colors = SliderDefaults.colors(
                                thumbColor = palette.muted,
                                activeTrackColor = palette.muted,
                                inactiveTrackColor = palette.divider
                            ),
                            modifier = Modifier.weight(1f).testTag("reader_brightness_slider")
                        )
                        IconButton(onClick = { brightnessBarVisible = false }) {
                            Icon(Icons.Filled.ExpandLess, contentDescription = "Collapse brightness bar", tint = palette.muted)
                        }
                    }
                }
            }

            // --- In-document search bar ---
            AnimatedVisibility(visible = searchOpen) {
                Surface(
                    color = MaterialTheme.colorScheme.surface,
                    shadowElevation = 2.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text("Find in document…") },
                                singleLine = true,
                                modifier = Modifier.weight(1f).testTag("reader_search_input"),
                                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                                trailingIcon = {
                                    IconButton(onClick = { searchQuery = ""; searchOpen = false }) {
                                        Icon(Icons.Filled.Close, contentDescription = "Close search")
                                    }
                                }
                            )
                        }
                        if (searchQuery.trim().length >= 2) {
                            Spacer(Modifier.height(6.dp))
                            if (searchHits.isEmpty()) {
                                Text(
                                    "No matches in extracted text. Scanned PDFs need OCR.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            } else {
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    searchHits.forEach { (pg, snippet) ->
                                        Surface(
                                            shape = RoundedCornerShape(8.dp),
                                            color = MaterialTheme.colorScheme.surfaceVariant,
                                            modifier = Modifier.clickable { jumpToPage(pg) }
                                        ) {
                                            Text(
                                                "p.$pg: ${snippet.take(42)}…",
                                                style = MaterialTheme.typography.labelSmall,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // --- Main Document Surface (NEVER blank/black!) ---
            BoxWithConstraints(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(palette.backdrop)
                    .pointerInput(horizontalLocked) {
                        detectTransformGestures { _, _, zoom, _ ->
                            if (!horizontalLocked || zoom != 1f) {
                                zoomScale = (zoomScale * zoom).coerceIn(1f, 3f)
                            }
                        }
                    }
            ) {
                val density = LocalDensity.current
                val containerWidthPx = with(density) { maxWidth.toPx().roundToInt() }.coerceAtLeast(360)
                val renderWidthPx = (containerWidthPx * zoomScale).roundToInt().coerceIn(480, 2000)

                if (isPdfFile && !doc.filePath.isNullOrBlank()) {
                    if (singlePageMode) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .clickable { chromeVisible = !chromeVisible }
                                .padding(vertical = 8.dp),
                            contentAlignment = Alignment.TopCenter
                        ) {
                            PdfPageCard(
                                filePath = doc.filePath,
                                pageIndex = currentPage - 1,
                                pageNumber = currentPage,
                                totalPages = totalPages,
                                targetWidthPx = renderWidthPx,
                                colorMode = preferences.readerColorMode,
                                fallbackText = pageTexts.getOrElse(currentPage - 1) { "" },
                                pageBackground = palette.pageBackground,
                                textColor = palette.text,
                                mutedColor = palette.muted,
                                horizontalLocked = horizontalLocked,
                                zoomScale = zoomScale,
                                onPassageTap = { txt -> passageActionText = txt }
                            )
                        }
                    } else {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier
                                .fillMaxSize()
                                .clickable { chromeVisible = !chromeVisible },
                            contentPadding = PaddingValues(vertical = 6.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            itemsIndexed((0 until totalPages).toList(), key = { _, idx -> "${doc.id}_p_$idx" }) { _, pageIdx ->
                                PdfPageCard(
                                    filePath = doc.filePath,
                                    pageIndex = pageIdx,
                                    pageNumber = pageIdx + 1,
                                    totalPages = totalPages,
                                    targetWidthPx = renderWidthPx,
                                    colorMode = preferences.readerColorMode,
                                    fallbackText = pageTexts.getOrElse(pageIdx) { "" },
                                    pageBackground = palette.pageBackground,
                                    textColor = palette.text,
                                    mutedColor = palette.muted,
                                    horizontalLocked = horizontalLocked,
                                    zoomScale = zoomScale,
                                    onPassageTap = { txt -> passageActionText = txt }
                                )
                            }
                        }
                    }
                } else {
                    // Reflowable Text Reader (EPUB / DOCX / TXT / MD / PDF fallback)
                    val direction = if (preferences.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr
                    val fontFam = when (preferences.fontFamily) {
                        ReaderFontFamily.SERIF -> MerriweatherFont
                        ReaderFontFamily.SANS -> InterFont
                        ReaderFontFamily.ACCESSIBLE -> InterFont
                    }
                    val horizontalMargin = when (preferences.margins) {
                        ReaderMargins.NARROW -> 14.dp
                        ReaderMargins.NORMAL -> 24.dp
                        ReaderMargins.WIDE -> 40.dp
                    }
                    val displayPages = if (pageTexts.isNotEmpty()) pageTexts else listOf("No readable text extracted from this document.")

                    CompositionLocalProvider(LocalLayoutDirection provides direction) {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(vertical = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            itemsIndexed(displayPages, key = { idx, _ -> "${doc.id}_txt_$idx" }) { idx, text ->
                                Surface(
                                    color = palette.pageBackground,
                                    shadowElevation = 2.dp,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 4.dp)
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .widthIn(max = 680.dp)
                                            .padding(horizontal = horizontalMargin, vertical = 24.dp)
                                    ) {
                                        if (idx == 0) {
                                            Text(
                                                doc.title,
                                                fontFamily = fontFam,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = (preferences.fontSize + 7).sp,
                                                lineHeight = (preferences.fontSize + 13).sp,
                                                color = palette.text
                                            )
                                            if (doc.author.isNotBlank()) {
                                                Spacer(Modifier.height(6.dp))
                                                Text(doc.author, style = MaterialTheme.typography.bodySmall, color = palette.muted)
                                            }
                                            Spacer(Modifier.height(18.dp))
                                        }
                                        val paragraphs = text.split(Regex("\\n{2,}")).map { it.trim() }.filter { it.isNotEmpty() }
                                        paragraphs.forEach { para ->
                                            Text(
                                                text = highlightQuery(para, searchQuery, EmberPrimary),
                                                fontFamily = fontFam,
                                                fontSize = preferences.fontSize.sp,
                                                lineHeight = (preferences.fontSize * preferences.lineHeight).sp,
                                                color = palette.text,
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { passageActionText = para }
                                                    .padding(bottom = 14.dp)
                                            )
                                        }
                                        Text(
                                            "Page ${idx + 1} of ${displayPages.size}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = palette.muted,
                                            modifier = Modifier.align(Alignment.End).padding(top = 6.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // Brightness dimming veil (never completely black — capped softly)
                if (brightness < 0.99f) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = (1f - brightness).coerceIn(0f, 0.65f)))
                    )
                }

                // Floating horizontal Lock pill (mirrors the user's screenshot!)
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = Color.White.copy(alpha = 0.94f),
                    shadowElevation = 6.dp,
                    border = BorderStroke(0.5.dp, Color(0xFFD0D5DD)),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 14.dp, bottom = 18.dp)
                        .clickable {
                            horizontalLocked = !horizontalLocked
                            if (horizontalLocked) zoomScale = 1f
                            onNotify(if (horizontalLocked) "Horizontal scroll locked" else "Zoom & pan unlocked")
                        }
                        .testTag("reader_lock_toggle")
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            if (horizontalLocked) Icons.Filled.SwapHoriz else Icons.Filled.LockOpen,
                            contentDescription = "Toggle horizontal lock",
                            tint = if (horizontalLocked) Color(0xFF1F2937) else EmberPrimary,
                            modifier = Modifier.size(22.dp)
                        )
                        Text(
                            if (horizontalLocked) "Lock" else "Free",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color(0xFF374151)
                        )
                    }
                }
            }

            // --- Crisp Bottom Scrubber Bar (mirrors screenshot: view mode, X of N, slider, theme/pin) ---
            AnimatedVisibility(visible = chromeVisible) {
                Surface(
                    color = palette.chrome,
                    shadowElevation = 8.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .windowInsetsPadding(WindowInsets.navigationBars)
                            .padding(horizontal = 8.dp, vertical = 8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = Color.Black.copy(alpha = 0.68f),
                                modifier = Modifier
                                    .clickable { singlePageMode = !singlePageMode }
                                    .testTag("reader_mode_toggle")
                            ) {
                                Box(modifier = Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                                    Icon(
                                        if (singlePageMode) Icons.Filled.MenuBook else Icons.Filled.ViewStream,
                                        contentDescription = "Toggle single/continuous page",
                                        tint = Color.White,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                            Text(
                                "$currentPage of $totalPages",
                                style = MaterialTheme.typography.titleMedium,
                                color = palette.chromeContent,
                                modifier = Modifier.weight(1f).padding(horizontal = 12.dp),
                                maxLines = 1
                            )
                            IconButton(onClick = { cycleColorMode() }, modifier = Modifier.testTag("reader_quick_theme")) {
                                Icon(
                                    Icons.Filled.Brightness6,
                                    contentDescription = "Switch reader color mode",
                                    tint = palette.chromeContent.copy(alpha = 0.9f)
                                )
                            }
                            IconButton(
                                onClick = {
                                    val pct = (currentPage.toFloat() / totalPages) * 100f
                                    onAddBookmark(doc.id, currentPage, pct, "Page $currentPage bookmark", pageTexts.getOrElse(currentPage - 1) { "" }.take(120))
                                },
                                modifier = Modifier.testTag("reader_pin_bookmark")
                            ) {
                                Icon(
                                    if (isBookmarkedCurrent) Icons.Filled.Bookmark else Icons.Filled.PushPin,
                                    contentDescription = "Bookmark page",
                                    tint = if (isBookmarkedCurrent) EmberGlow else palette.chromeContent.copy(alpha = 0.9f)
                                )
                            }
                        }
                        if (totalPages > 1) {
                            Slider(
                                value = currentPage.toFloat(),
                                onValueChange = { jumpToPage(it.roundToInt()) },
                                valueRange = 1f..totalPages.toFloat(),
                                colors = SliderDefaults.colors(
                                    thumbColor = Color(0xFF39D2E6),
                                    activeTrackColor = Color(0xFF39D2E6),
                                    inactiveTrackColor = palette.chromeContent.copy(alpha = 0.25f)
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp)
                                    .testTag("reader_page_slider")
                            )
                        }
                    }
                }
            }
        }
    }

    // --- Passage Actions Dialog (tap any paragraph/page text) ---
    passageActionText?.let { text ->
        AlertDialog(
            onDismissRequest = { passageActionText = null },
            title = { Text("Passage actions · p.$currentPage") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(
                            "\"${text.take(220)}${if (text.length > 220) "…" else ""}\"",
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(10.dp)
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Color", style = MaterialTheme.typography.labelSmall)
                        AppConstants.HIGHLIGHT_COLORS.forEach { hex ->
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(CircleShape)
                                    .background(Color(android.graphics.Color.parseColor(hex)))
                                    .clickable { selectedColorHex = hex }
                            )
                        }
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        PassageChip("Highlight", Icons.Filled.Highlight) {
                            onAddAnnotation(doc.id, currentPage, text, "highlight", selectedColorHex, null)
                            passageActionText = null
                        }
                        PassageChip("Underline", Icons.Filled.FormatUnderlined) {
                            onAddAnnotation(doc.id, currentPage, text, "underline", selectedColorHex, null)
                            passageActionText = null
                        }
                        PassageChip("Note", Icons.Filled.NoteAdd) {
                            noteDraftForText = text
                            passageActionText = null
                        }
                        PassageChip("Card", Icons.Filled.Style) {
                            onAddFlashcard("Explain or recall (p.$currentPage)", text.take(280), doc.id, "p.$currentPage")
                            passageActionText = null
                        }
                        PassageChip("Define", Icons.Filled.AutoStories) {
                            val firstWord = text.split(Regex("\\s+")).firstOrNull { it.length > 2 } ?: text
                            onDefineWord(firstWord)
                            passageActionText = null
                        }
                        PassageChip("Speak", Icons.AutoMirrored.Filled.VolumeUp) {
                            onSpeakText(text)
                            passageActionText = null
                        }
                        PassageChip("RSVP", Icons.Filled.Speed) {
                            onSendToSpeed(text)
                            passageActionText = null
                        }
                        PassageChip("Ask AI", Icons.Filled.AutoAwesome) {
                            onAskAi("Explain this passage from ${doc.title}: \"${text.take(260)}\"")
                            passageActionText = null
                        }
                        PassageChip("Copy", Icons.Filled.ContentCopy) {
                            clipboard.setText(AnnotatedString(text))
                            onNotify("Copied passage")
                            passageActionText = null
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { passageActionText = null }) { Text("Close") } }
        )
    }

    // --- Annotation Note Dialog ---
    noteDraftForText?.let { quote ->
        var noteBody by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { noteDraftForText = null },
            title = { Text("Add annotation note") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("\"${quote.take(120)}\"", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedTextField(
                        value = noteBody,
                        onValueChange = { noteBody = it },
                        placeholder = { Text("Write your note…") },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onAddAnnotation(doc.id, currentPage, quote, "note", selectedColorHex, noteBody)
                        noteDraftForText = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                ) { Text("Save note") }
            },
            dismissButton = { TextButton(onClick = { noteDraftForText = null }) { Text("Cancel") } }
        )
    }

    // --- Reader Settings Dialog ---
    if (settingsOpen) {
        AlertDialog(
            onDismissRequest = { settingsOpen = false },
            title = { Text("Reader settings") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Colour mode", style = MaterialTheme.typography.labelMedium)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        ReaderColorMode.entries.forEach { mode ->
                            FilterChip(
                                selected = preferences.readerColorMode == mode,
                                onClick = { onUpdatePreferences { it.copy(readerColorMode = mode) } },
                                label = { Text(mode.label) }
                            )
                        }
                    }
                    Text("Font family", style = MaterialTheme.typography.labelMedium)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ReaderFontFamily.entries.forEach { fam ->
                            FilterChip(
                                selected = preferences.fontFamily == fam,
                                onClick = { onUpdatePreferences { it.copy(fontFamily = fam) } },
                                label = { Text(fam.label) }
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Text size: ${preferences.fontSize}sp", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        IconButton(onClick = { onUpdatePreferences { it.copy(fontSize = (it.fontSize - 1).coerceAtLeast(12)) } }) {
                            Icon(Icons.Filled.Remove, contentDescription = "Smaller text")
                        }
                        IconButton(onClick = { onUpdatePreferences { it.copy(fontSize = (it.fontSize + 1).coerceAtMost(30)) } }) {
                            Icon(Icons.Filled.Add, contentDescription = "Larger text")
                        }
                    }
                    Text("Margins", style = MaterialTheme.typography.labelMedium)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        ReaderMargins.entries.forEach { m ->
                            FilterChip(
                                selected = preferences.margins == m,
                                onClick = { onUpdatePreferences { it.copy(margins = m) } },
                                label = { Text(m.label) }
                            )
                        }
                    }
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("Right-to-left (RTL)", modifier = Modifier.weight(1f))
                        Switch(checked = preferences.isRtl, onCheckedChange = { v -> onUpdatePreferences { it.copy(isRtl = v) } })
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = { settingsOpen = false },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberPrimary, contentColor = Color.Black)
                ) { Text("Done") }
            }
        )
    }

    // --- Table of Contents Dialog ---
    if (tocOpen) {
        AlertDialog(
            onDismissRequest = { tocOpen = false },
            title = { Text("Contents") },
            text = {
                if (toc.isEmpty()) {
                    Text("This document has no embedded table of contents. Use the bottom scrubber to jump to any page.")
                } else {
                    LazyColumn(modifier = Modifier.height(280.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        itemsIndexed(toc) { _, item ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        item.page?.let { jumpToPage(it) }
                                        tocOpen = false
                                    }
                                    .padding(start = (item.level * 14).dp, top = 8.dp, bottom = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(item.title, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                                item.page?.let { Text("p.$it", style = MaterialTheme.typography.labelSmall, color = EmberGlow) }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { tocOpen = false }) { Text("Close") } }
        )
    }

    // --- Bookmarks Dialog ---
    if (bookmarksOpen) {
        AlertDialog(
            onDismissRequest = { bookmarksOpen = false },
            title = { Text("Bookmarks (${bookmarks.size})") },
            text = {
                if (bookmarks.isEmpty()) {
                    Text("No bookmarks yet. Tap the pin icon in the bottom bar to save a page.")
                } else {
                    LazyColumn(modifier = Modifier.height(260.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        itemsIndexed(bookmarks, key = { _, b -> b.id }) { _, bm ->
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth().clickable {
                                    bm.page?.let { jumpToPage(it) }
                                    bookmarksOpen = false
                                }
                            ) {
                                Row(
                                    modifier = Modifier.padding(10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(bm.title, style = MaterialTheme.typography.titleSmall)
                                        bm.selectedText?.let {
                                            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    IconButton(onClick = { onDeleteBookmark(bm.id) }) {
                                        Icon(Icons.Filled.Delete, contentDescription = "Delete bookmark", modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { bookmarksOpen = false }) { Text("Close") } }
        )
    }
}

@Composable
private fun PdfPageCard(
    filePath: String,
    pageIndex: Int,
    pageNumber: Int,
    totalPages: Int,
    targetWidthPx: Int,
    colorMode: ReaderColorMode,
    fallbackText: String,
    pageBackground: Color,
    textColor: Color,
    mutedColor: Color,
    horizontalLocked: Boolean,
    zoomScale: Float,
    onPassageTap: (String) -> Unit
) {
    val bitmap by produceState<Bitmap?>(initialValue = null, filePath, pageIndex, targetWidthPx, colorMode) {
        value = PdfPageRenderer.renderPage(filePath, pageIndex, targetWidthPx, colorMode)
    }

    val scrollModifier = if (!horizontalLocked && zoomScale > 1.05f) {
        Modifier.horizontalScroll(rememberScrollState())
    } else Modifier

    Surface(
        color = pageBackground,
        shadowElevation = 2.dp,
        modifier = Modifier
            .fillMaxWidth()
            .then(scrollModifier)
    ) {
        when {
            bitmap != null -> {
                Image(
                    bitmap = bitmap!!.asImageBitmap(),
                    contentDescription = "Page $pageNumber of $totalPages",
                    contentScale = ContentScale.FillWidth,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            if (fallbackText.isNotBlank()) onPassageTap(fallbackText.take(400))
                        }
                )
            }
            fallbackText.isNotBlank() -> {
                Column(modifier = Modifier.fillMaxWidth().padding(20.dp)) {
                    Text(fallbackText, color = textColor, style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(12.dp))
                    Text("Page $pageNumber of $totalPages", color = mutedColor, style = MaterialTheme.typography.labelSmall)
                }
            }
            else -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(420.dp)
                        .background(pageBackground),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(color = EmberPrimary, modifier = Modifier.size(28.dp))
                        Text("Rendering page $pageNumber of $totalPages…", color = mutedColor, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun PassageChip(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    onClick: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        modifier = Modifier.clickable(onClick = onClick)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(15.dp), tint = EmberGlow)
            Text(label, style = MaterialTheme.typography.labelMedium)
        }
    }
}

private fun highlightQuery(text: String, query: String, highlight: Color): AnnotatedString {
    val needle = query.trim()
    if (needle.length < 2) return AnnotatedString(text)
    return buildAnnotatedString {
        append(text)
        val lower = text.lowercase()
        val lowerNeedle = needle.lowercase()
        var idx = 0
        while (true) {
            val found = lower.indexOf(lowerNeedle, idx)
            if (found < 0) break
            addStyle(SpanStyle(background = highlight.copy(alpha = 0.38f), fontWeight = FontWeight.Bold), found, found + needle.length)
            idx = found + needle.length
        }
    }
}
