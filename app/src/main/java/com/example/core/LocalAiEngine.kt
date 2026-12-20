package com.example.core

import com.example.data.Citation
import com.example.data.DocumentChunkData
import com.example.data.QuizQuestion
import java.util.Locale
import java.util.UUID

data class LocalAskResult(
    val answer: String,
    val citations: List<Citation>
)

data class GeneratedCard(
    val front: String,
    val back: String,
    val sourceReference: String,
    val type: String
)

object LocalAiEngine {
    private val STOP_WORDS = setOf(
        "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
        "have", "has", "had", "not", "but", "what", "when", "where", "which", "who",
        "how", "why", "into", "about", "your", "their", "there", "been", "being", "will",
        "would", "could", "should", "can", "may", "might", "than", "then", "also"
    )

    private fun label(chunk: DocumentChunkData): String = when {
        chunk.page != null -> "p.${chunk.page}"
        !chunk.chapter.isNullOrBlank() -> chunk.chapter
        else -> "document"
    }

    private fun excerptSentences(chunks: List<DocumentChunkData>): List<Pair<String, DocumentChunkData>> {
        val out = mutableListOf<Pair<String, DocumentChunkData>>()
        for (chunk in chunks) {
            for (s in TextTokenizer.splitSentences(chunk.text)) {
                val clean = s.replace(Regex("\\s+"), " ").trim()
                if (clean.length in 35..420) out.add(clean to chunk)
            }
        }
        return out
    }

    private fun frequencyScore(sentence: String): Double {
        val words = TextTokenizer.splitWords(sentence.lowercase(Locale.ROOT)).filter { it.length > 3 && it !in STOP_WORDS }
        if (words.isEmpty()) return 0.0
        val counts = words.groupingBy { it }.eachCount()
        return words.sumOf { counts[it] ?: 0 }.toDouble() / words.size
    }

    fun answer(question: String, chunks: List<DocumentChunkData>, strict: Boolean = true, docTitle: String? = null, docId: String? = null): LocalAskResult {
        if (chunks.isEmpty()) {
            return LocalAskResult(
                answer = if (strict) {
                    "No matching passages were found in the active document. Strict document-only mode is active, so I will not speculate."
                } else {
                    "No passages available yet. Import or open a document to query grounded excerpts."
                },
                citations = emptyList()
            )
        }
        val queryWords = TextTokenizer.splitWords(question.lowercase(Locale.ROOT))
            .filter { it.length > 2 && it !in STOP_WORDS }
            .toSet()

        val ranked = chunks.map { chunk ->
            val words = TextTokenizer.splitWords(chunk.text.lowercase(Locale.ROOT))
            val hits = words.count { it in queryWords }
            val phraseBonus = if (question.length > 4 && chunk.text.contains(question.trim(), ignoreCase = true)) 6 else 0
            (hits + phraseBonus) to chunk
        }.sortedByDescending { it.first }

        val top = ranked.filter { it.first > 0 }.take(4).ifEmpty { ranked.take(3) }.map { it.second }
        val lines = top.mapIndexed { idx, chunk ->
            "[s${idx + 1}] ${label(chunk)} — ${chunk.text.take(400).replace(Regex("\\s+"), " ").trim()}"
        }
        val header = if (ranked.first().first == 0 && strict) {
            "No exact keyword matches were found, so here are the nearest document excerpts (no external model called):"
        } else {
            "Local grounded mode retrieved these exact passages:"
        }
        val answerText = buildString {
            appendLine(header)
            appendLine()
            lines.forEach { appendLine(it); appendLine() }
            append("_Every citation maps directly to local document text._")
        }.trim()

        val citations = top.map { chunk ->
            Citation(
                page = chunk.page,
                chapter = chunk.chapter,
                snippet = chunk.text.take(220).replace(Regex("\\s+"), " ").trim(),
                documentId = docId,
                title = docTitle
            )
        }
        return LocalAskResult(answer = answerText, citations = citations)
    }

    fun summarize(chunks: List<DocumentChunkData>, maxPoints: Int = 5): String {
        val candidates = excerptSentences(chunks)
            .mapIndexed { idx, pair -> Triple(pair.first, pair.second, frequencyScore(pair.first) to idx) }
            .sortedWith(compareByDescending<Triple<String, DocumentChunkData, Pair<Double, Int>>> { it.third.first }.thenBy { it.third.second })
        val seen = mutableSetOf<String>()
        val points = mutableListOf<String>()
        for ((sentence, chunk, _) in candidates) {
            val key = sentence.lowercase(Locale.ROOT).take(80)
            if (!seen.add(key)) continue
            points.add("• $sentence [${label(chunk)}]")
            if (points.size >= maxPoints) break
        }
        return if (points.isEmpty()) {
            "Not enough sentence-length text was extracted for an extractive summary."
        } else {
            buildString {
                appendLine("Local extractive summary")
                appendLine()
                points.forEach { appendLine(it) }
                appendLine()
                append("Source: exact sentences selected from the document.")
            }
        }
    }

    fun generateFlashcards(chunks: List<DocumentChunkData>, count: Int = 8): List<GeneratedCard> {
        val candidates = excerptSentences(chunks)
        val cards = mutableListOf<GeneratedCard>()
        val used = mutableSetOf<String>()
        for ((sentence, chunk) in candidates) {
            val words = TextTokenizer.splitWords(sentence)
            val contentWords = words.filter { it.length >= 4 && it[0].isLetter() && it.lowercase(Locale.ROOT) !in STOP_WORDS }
            if (contentWords.size < 4) continue
            val target = contentWords[minOf(2, contentWords.lastIndex)]
            val key = "${sentence.take(60)}:$target"
            if (!used.add(key)) continue
            val masked = sentence.replaceFirst(target, "______")
            cards.add(
                GeneratedCard(
                    front = "Complete (${label(chunk)}): \"$masked\"",
                    back = target,
                    sourceReference = "${label(chunk)} — ${sentence.take(180)}",
                    type = "cloze"
                )
            )
            if (cards.size >= count) break
        }
        return cards
    }

    fun generateQuiz(chunks: List<DocumentChunkData>, count: Int = 5): List<QuizQuestion> {
        val candidates = excerptSentences(chunks)
        val allContentWords = candidates.flatMap { (sentence, _) ->
            TextTokenizer.splitWords(sentence).filter { it.length >= 5 && it.all { c -> c.isLetter() || c == '-' || c == '\'' } && it.lowercase(Locale.ROOT) !in STOP_WORDS }
        }.distinctBy { it.lowercase(Locale.ROOT) }

        val questions = mutableListOf<QuizQuestion>()
        for (i in candidates.indices) {
            if (questions.size >= count) break
            val (sentence, chunk) = candidates[i]
            val targets = TextTokenizer.splitWords(sentence).filter { it.length >= 5 && it.all { c -> c.isLetter() } && it.lowercase(Locale.ROOT) !in STOP_WORDS }
            if (targets.size < 4) continue
            val answer = targets[minOf(2, targets.lastIndex)]
            val distractors = allContentWords
                .filter { !it.equals(answer, ignoreCase = true) }
                .shuffled()
                .take(3)
            if (distractors.size < 3) continue
            val options = (distractors + answer).sortedBy { it.lowercase(Locale.ROOT) }
            questions.add(
                QuizQuestion(
                    id = "q_${UUID.randomUUID().toString().take(8)}",
                    type = "mcq",
                    prompt = "Which word completes this passage? \"${sentence.replaceFirst(answer, "______")}\"",
                    options = options,
                    correctAnswer = answer,
                    explanation = "The exact source sentence contains \"$answer\".",
                    sourceReference = label(chunk),
                    sourceSnippet = sentence
                )
            )
        }
        return questions
    }

    fun generateSmartNotes(chunks: List<DocumentChunkData>): String {
        val selected = chunks.take(8)
        if (selected.isEmpty()) return "No document excerpts available for smart notes."
        return buildString {
            appendLine("Local study notes")
            appendLine()
            selected.forEachIndexed { idx, chunk ->
                val lead = TextTokenizer.splitSentences(chunk.text).firstOrNull() ?: chunk.text.take(140)
                appendLine("${idx + 1}. [${label(chunk)}] ${lead.replace(Regex("\\s+"), " ").trim()}")
                appendLine("   Excerpt: ${chunk.text.take(240).replace(Regex("\\s+"), " ").trim()}")
                appendLine()
            }
            append("Generated deterministically from exact local excerpts.")
        }.trim()
    }
}
