package com.example.core

import android.content.Context
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import com.example.data.DocumentChunkData
import com.example.data.TocItem
import com.example.data.db.DocumentEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID
import java.util.zip.InflaterInputStream
import java.util.zip.ZipInputStream

data class ImportedDocResult(
    val entity: DocumentEntity,
    val hash: String,
    val warnings: List<String>
)

object DocumentImporter {
    private const val MAX_ZIP_UNCOMPRESSED = 64L * 1024L * 1024L // 64 MB budget
    private const val MAX_ENTRY_BYTES = 16 * 1024 * 1024 // 16 MB per entry
    private val json = Json { ignoreUnknownKeys = true }

    fun docsDir(context: Context): File = File(context.filesDir, "documents").apply { mkdirs() }

    suspend fun sha256(bytes: ByteArray): String = withContext(Dispatchers.Default) {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        digest.joinToString("") { "%02x".format(it) }
    }

    suspend fun importFromUri(context: Context, uri: Uri): ImportedDocResult = withContext(Dispatchers.IO) {
        val cr = context.contentResolver
        var displayName = "Document"
        var sizeHint = 0L
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIdx >= 0 && !cursor.isNull(nameIdx)) displayName = cursor.getString(nameIdx)
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) sizeHint = cursor.getLong(sizeIdx)
            }
        }
        val bytes = cr.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IllegalStateException("Could not open selected file.")
        if (bytes.isEmpty()) throw IllegalStateException("Selected file is empty.")
        val mime = cr.getType(uri) ?: "application/octet-stream"
        val format = detectFormat(displayName, mime, bytes)
        importBytes(context, displayName, mime, format, bytes, sizeHint.takeIf { it > 0 } ?: bytes.size.toLong())
    }

    suspend fun importBytes(
        context: Context,
        sourceName: String,
        mimeType: String,
        format: String,
        bytes: ByteArray,
        sizeBytes: Long = bytes.size.toLong()
    ): ImportedDocResult = withContext(Dispatchers.IO) {
        val id = "doc_${UUID.randomUUID()}"
        val fileHash = sha256(bytes)
        val safeExt = format.lowercase(Locale.ROOT).filter { it.isLetterOrDigit() }.ifEmpty { "txt" }
        val localFile = File(docsDir(context), "$id.$safeExt")
        FileOutputStream(localFile).use { it.write(bytes) }

        val warnings = mutableListOf<String>()
        var title = sourceName.substringBeforeLast('.').replace('_', ' ').replace('-', ' ').trim().ifEmpty { "Untitled document" }
        var author = ""
        var pageText: List<String> = emptyList()
        var toc: List<TocItem> = emptyList()
        var pageCount = 1

        when (safeExt) {
            "pdf" -> {
                pageCount = countPdfPages(localFile)
                val extracted = extractPdfTextBestEffort(bytes, pageCount)
                pageText = extracted
                val hasText = extracted.any { it.trim().length > 20 }
                if (!hasText) {
                    warnings.add("No embedded text layer found. Scanned PDFs require OCR (not bundled), though all PDF pages remain viewable.")
                }
                if (pageText.isEmpty()) {
                    pageText = List(pageCount.coerceAtLeast(1)) { "" }
                }
            }
            "epub" -> {
                val parsed = parseEpub(bytes, warnings)
                if (parsed.title.isNotBlank()) title = parsed.title
                if (parsed.author.isNotBlank()) author = parsed.author
                pageText = parsed.chapters.ifEmpty { listOf("No readable chapters found in EPUB.") }
                toc = parsed.toc
                pageCount = pageText.size.coerceAtLeast(1)
            }
            "docx" -> {
                val text = parseDocx(bytes, warnings)
                pageText = paginateText(text, 2400)
                pageCount = pageText.size.coerceAtLeast(1)
            }
            else -> { // txt, md
                val text = bytes.toString(Charsets.UTF_8).replace("\r\n", "\n")
                if (safeExt == "md") {
                    val heading = text.lineSequence().firstOrNull { it.trimStart().startsWith("# ") }?.removePrefix("# ")?.trim()
                    if (!heading.isNullOrBlank()) title = heading
                    toc = extractMarkdownToc(text)
                }
                pageText = paginateText(text, 2400)
                pageCount = pageText.size.coerceAtLeast(1)
            }
        }

        val fullText = pageText.joinToString("\n\n").trim()
        val wordCount = TextTokenizer.splitWords(fullText).size
        val chunks = buildChunks(pageText, toc)
        val now = System.currentTimeMillis()

        val entity = DocumentEntity(
            id = id,
            title = title,
            format = safeExt,
            sizeBytes = sizeBytes,
            hash = fileHash,
            author = author,
            sourceName = sourceName,
            mimeType = mimeType,
            filePath = localFile.absolutePath,
            pageCount = pageCount.coerceAtLeast(1),
            wordCount = wordCount,
            progressPage = 1,
            progressPercentage = 0f,
            fullText = fullText,
            pageTextJson = json.encodeToString(pageText),
            tocJson = json.encodeToString(toc),
            chunksJson = json.encodeToString(chunks),
            createdAt = now,
            updatedAt = now,
            lastOpenedAt = now
        )
        ImportedDocResult(entity = entity, hash = fileHash, warnings = warnings)
    }

    private fun detectFormat(name: String, mime: String, bytes: ByteArray): String {
        val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
        if (ext in setOf("pdf", "epub", "docx", "txt", "md")) return ext
        if (bytes.size >= 4 && bytes[0] == '%'.code.toByte() && bytes[1] == 'P'.code.toByte() && bytes[2] == 'D'.code.toByte() && bytes[3] == 'F'.code.toByte()) return "pdf"
        return when {
            mime.contains("pdf") -> "pdf"
            mime.contains("epub") -> "epub"
            mime.contains("wordprocessingml") -> "docx"
            mime.contains("markdown") -> "md"
            else -> "txt"
        }
    }

    private fun countPdfPages(file: File): Int {
        return runCatching {
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                PdfRenderer(pfd).use { renderer -> renderer.pageCount.coerceAtLeast(1) }
            }
        }.getOrDefault(1)
    }

    private fun extractPdfTextBestEffort(bytes: ByteArray, pageCount: Int): List<String> {
        // Lightweight offline extractor reading uncompressed/FlateDecode content streams for search & local AI
        val raw = String(bytes, Charsets.ISO_8859_1)
        val extracted = mutableListOf<String>()
        val streamRegex = Regex("stream\\r?\\n([\\s\\S]*?)\\r?\\nendstream")
        for (match in streamRegex.findAll(raw)) {
            if (extracted.size > pageCount * 4) break
            val payload = match.groupValues[1].toByteArray(Charsets.ISO_8859_1)
            val decoded = runCatching {
                InflaterInputStream(ByteArrayInputStream(payload)).use { ins ->
                    val out = ByteArrayOutputStream()
                    val buf = ByteArray(4096)
                    var total = 0
                    while (true) {
                        val n = ins.read(buf)
                        if (n <= 0 || total > 512_000) break
                        out.write(buf, 0, n)
                        total += n
                    }
                    out.toString(Charsets.ISO_8859_1.name())
                }
            }.getOrElse { String(payload, Charsets.ISO_8859_1) }

            val pieces = mutableListOf<String>()
            val tjRegex = Regex("\\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\\)\\s*Tj")
            tjRegex.findAll(decoded).forEach { m ->
                pieces.add(unescapePdfString(m.groupValues[1]))
            }
            val arrayRegex = Regex("\\[([\\s\\S]*?)]\\s*TJ")
            arrayRegex.findAll(decoded).forEach { m ->
                val inner = m.groupValues[1]
                val sRegex = Regex("\\(([^()\\\\]*(?:\\\\.[^()\\\\]*)*)\\)")
                val line = sRegex.findAll(inner).joinToString("") { unescapePdfString(it.groupValues[1]) }
                if (line.isNotBlank()) pieces.add(line)
            }
            val text = pieces.joinToString(" ").replace(Regex("\\s+"), " ").trim()
            if (text.length > 25 && text.count { it.isLetterOrDigit() || it.isWhitespace() } > text.length * 0.7) {
                extracted.add(text)
            }
        }
        return when {
            extracted.isEmpty() -> emptyList()
            extracted.size <= pageCount -> extracted + List((pageCount - extracted.size).coerceAtLeast(0)) { "" }
            else -> paginateText(extracted.joinToString("\n\n"), (extracted.sumOf { it.length } / pageCount.coerceAtLeast(1)).coerceAtLeast(600)).take(pageCount)
        }
    }

    private fun unescapePdfString(s: String): String = s
        .replace("\\n", "\n")
        .replace("\\r", " ")
        .replace("\\t", " ")
        .replace("\\(", "(")
        .replace("\\)", ")")
        .replace("\\\\", "\\")

    private data class ParsedEpub(val title: String, val author: String, val chapters: List<String>, val toc: List<TocItem>)

    private fun parseEpub(bytes: ByteArray, warnings: MutableList<String>): ParsedEpub {
        val files = unzipSafe(bytes, warnings)
        val container = files["META-INF/container.xml"]?.toString(Charsets.UTF_8).orEmpty()
        val opfPath = Regex("full-path=\"([^\"]+)\"").find(container)?.groupValues?.get(1) ?: ""
        val opfBase = if ('/' in opfPath) opfPath.substringBeforeLast('/') + "/" else ""
        val opf = files[opfPath]?.toString(Charsets.UTF_8).orEmpty()
        val title = Regex("<dc:title[^>]*>(.*?)</dc:title>", RegexOption.DOT_MATCHES_ALL)
            .find(opf)?.groupValues?.get(1)?.let { stripHtml(it) }.orEmpty()
        val author = Regex("<dc:creator[^>]*>(.*?)</dc:creator>", RegexOption.DOT_MATCHES_ALL)
            .find(opf)?.groupValues?.get(1)?.let { stripHtml(it) }.orEmpty()

        val manifest = mutableMapOf<String, String>()
        Regex("<item\\s+([^>]+)/?>").findAll(opf).forEach { m ->
            val attrs = m.groupValues[1]
            val id = Regex("id=\"([^\"]+)\"").find(attrs)?.groupValues?.get(1)
            val href = Regex("href=\"([^\"]+)\"").find(attrs)?.groupValues?.get(1)
            if (id != null && href != null) manifest[id] = href
        }
        val spineIds = Regex("<itemref\\s+[^>]*idref=\"([^\"]+)\"").findAll(opf).map { it.groupValues[1] }.toList()

        val chapters = mutableListOf<String>()
        val toc = mutableListOf<TocItem>()
        spineIds.forEachIndexed { idx, id ->
            val href = manifest[id] ?: return@forEachIndexed
            val resolved = (opfBase + href).replace("\\", "/")
            val rawHtml = files[resolved]?.toString(Charsets.UTF_8) ?: return@forEachIndexed
            val heading = Regex("<h[1-3][^>]*>(.*?)</h[1-3]>", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
                .find(rawHtml)?.groupValues?.get(1)?.let { stripHtml(it) }?.take(80)
                ?.ifBlank { "Chapter ${idx + 1}" } ?: "Chapter ${idx + 1}"
            val cleanText = stripHtml(rawHtml)
            if (cleanText.isNotBlank()) {
                chapters.add(cleanText)
                toc.add(TocItem(id = "ch_$idx", title = heading, level = 0, page = chapters.size))
            }
        }
        if (chapters.isEmpty()) {
            files.filter { (k, _) -> k.endsWith(".xhtml", true) || k.endsWith(".html", true) }
                .entries.sortedBy { it.key }
                .forEachIndexed { idx, (_, content) ->
                    val text = stripHtml(content.toString(Charsets.UTF_8))
                    if (text.isNotBlank()) {
                        chapters.add(text)
                        toc.add(TocItem(id = "ch_$idx", title = "Section ${idx + 1}", level = 0, page = chapters.size))
                    }
                }
        }
        return ParsedEpub(title, author, chapters, toc)
    }

    private fun parseDocx(bytes: ByteArray, warnings: MutableList<String>): String {
        val files = unzipSafe(bytes, warnings)
        val xml = files["word/document.xml"]?.toString(Charsets.UTF_8)
            ?: return "No readable text found in DOCX file."
        val paragraphs = Regex("<w:p[\\s>][\\s\\S]*?</w:p>").findAll(xml).mapNotNull { match ->
            val text = Regex("<w:t[^>]*>([\\s\\S]*?)</w:t>").findAll(match.value)
                .joinToString("") { decodeXmlEntities(it.groupValues[1]) }
                .trim()
            text.takeIf { it.isNotEmpty() }
        }.toList()
        return paragraphs.joinToString("\n\n").ifBlank { "Document appears empty." }
    }

    private fun unzipSafe(bytes: ByteArray, warnings: MutableList<String>): Map<String, ByteArray> {
        val out = linkedMapOf<String, ByteArray>()
        var total = 0L
        ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                val name = entry.name.replace('\\', '/')
                if (name.contains("..") || name.startsWith("/")) {
                    warnings.add("Skipped unsafe ZIP path: $name")
                    zis.closeEntry()
                    continue
                }
                if (entry.isDirectory) {
                    zis.closeEntry()
                    continue
                }
                val baos = ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var entrySize = 0
                while (true) {
                    val n = zis.read(buf)
                    if (n <= 0) break
                    entrySize += n
                    total += n
                    if (entrySize > MAX_ENTRY_BYTES || total > MAX_ZIP_UNCOMPRESSED) {
                        warnings.add("ZIP size budget exceeded; truncated remaining entries.")
                        return out
                    }
                    baos.write(buf, 0, n)
                }
                out[name] = baos.toByteArray()
                zis.closeEntry()
            }
        }
        return out
    }

    private fun stripHtml(html: String): String {
        val withoutBlocks = html
            .replace(Regex("<script[\\s\\S]*?</script>", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("<style[\\s\\S]*?</style>", RegexOption.IGNORE_CASE), " ")
            .replace(Regex("</(p|div|h[1-6]|li|br|tr)>", RegexOption.IGNORE_CASE), "\n\n")
            .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("<[^>]+>"), " ")
        return decodeXmlEntities(withoutBlocks)
            .replace(Regex("[ \\t]+"), " ")
            .replace(Regex("\\n{3,}"), "\n\n")
            .trim()
    }

    private fun decodeXmlEntities(text: String): String = text
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")

    private fun extractMarkdownToc(text: String): List<TocItem> {
        val items = mutableListOf<TocItem>()
        var charOffset = 0
        text.lines().forEachIndexed { idx, line ->
            val trimmed = line.trimStart()
            val hashes = trimmed.takeWhile { it == '#' }.length
            if (hashes in 1..3 && trimmed.getOrNull(hashes) == ' ') {
                val heading = trimmed.substring(hashes + 1).trim()
                val page = (charOffset / 2400) + 1
                items.add(TocItem(id = "md_$idx", title = heading, level = hashes - 1, page = page))
            }
            charOffset += line.length + 1
        }
        return items
    }

    fun paginateText(text: String, approxCharsPerPage: Int = 2400): List<String> {
        val paragraphs = text.split(Regex("\\n{2,}")).map { it.trim() }.filter { it.isNotEmpty() }
        if (paragraphs.isEmpty()) return listOf(text.ifBlank { "" })
        val pages = mutableListOf<String>()
        val current = StringBuilder()
        for (p in paragraphs) {
            if (current.length + p.length + 2 > approxCharsPerPage && current.isNotEmpty()) {
                pages.add(current.toString().trim())
                current.clear()
            }
            if (current.isNotEmpty()) current.append("\n\n")
            current.append(p)
        }
        if (current.isNotEmpty()) pages.add(current.toString().trim())
        return pages
    }

    private fun buildChunks(pageText: List<String>, toc: List<TocItem>): List<DocumentChunkData> {
        val out = mutableListOf<DocumentChunkData>()
        pageText.forEachIndexed { idx, text ->
            val pageNum = idx + 1
            val chapter = toc.lastOrNull { (it.page ?: 1) <= pageNum }?.title
            val clean = text.trim()
            if (clean.isEmpty()) return@forEachIndexed
            val parts = paginateText(clean, 800)
            parts.forEachIndexed { pIdx, chunk ->
                out.add(DocumentChunkData(text = chunk, page = pageNum, chapter = chapter, paragraphIndex = pIdx))
            }
        }
        return out
    }
}
