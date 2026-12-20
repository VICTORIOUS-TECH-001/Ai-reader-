package com.example.core

import java.util.Locale

data class Token(
    val text: String,
    val index: Int,
    val isWord: Boolean,
    val pause: Double,
    val emphasis: Double,
    val orp: Int
)

data class OrpParts(
    val before: String,
    val focus: String,
    val after: String
)

object TextTokenizer {
    private val ABBREVIATIONS = setOf(
        "dr", "mr", "mrs", "ms", "prof", "sr", "jr", "st", "mt", "vs", "etc", "e.g", "i.e",
        "fig", "no", "vol", "pp", "para", "art", "sec", "inc", "ltd", "co", "u.s", "u.k",
        "hon", "rev", "gen", "col", "capt", "sgt", "esq", "approx", "cf", "ibid", "id"
    )

    private val CLAUSE_WORDS = setOf(
        "however", "therefore", "moreover", "nevertheless", "furthermore", "although"
    )

    private val WORD_REGEX = Regex("[\\p{L}\\p{N}]+(?:['’\\-][\\p{L}\\p{N}]+)*|[^\\s]")
    private val TOKEN_REGEX = Regex("[\\p{L}\\p{N}]+(?:['’\\-][\\p{L}\\p{N}]+)*(?:[.,!?;:…](?:[\"'\\)\\]]+)?)*|https?://\\S+|[^\\s]")

    fun repairLineWraps(text: String): String {
        return text
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .replace("\u00AD", "")
            .replace(Regex("([A-Za-z])-\\n([A-Za-z])"), "$1$2")
            .replace(Regex("([\\p{L}\\p{N}])\\n([\\p{L}\\p{N}])")) { m ->
                val a = m.groupValues[1]
                val b = m.groupValues[2]
                if (a in ".!?:;") "$a\n$b" else "$a $b"
            }
            .replace(Regex("[ \\t]+"), " ")
    }

    fun splitWords(text: String): List<String> = WORD_REGEX.findAll(text).map { it.value }.toList()

    fun splitSentences(text: String): List<String> {
        val normalized = repairLineWraps(text)
        val out = mutableListOf<String>()
        val splitRegex = Regex("(?<=[.!?][\"')\\]]?)\\s+|\\n{2,}")
        val rawParts = normalized.split(splitRegex)
        var buffer = StringBuilder()
        for (i in rawParts.indices) {
            val part = rawParts[i].trim()
            if (part.isEmpty()) continue
            if (buffer.isNotEmpty()) buffer.append(" ")
            buffer.append(part)
            val current = buffer.toString()
            val lastWord = current.substringAfterLast(' ')
                .trimEnd('.', '!', '?', '"', '\'', ')', ']')
                .lowercase(Locale.ROOT)
            val next = rawParts.getOrNull(i + 1)?.trim().orEmpty()
            val startsLower = next.firstOrNull()?.isLowerCase() == true
            val isAbbrev = lastWord in ABBREVIATIONS || (lastWord.length == 1 && lastWord[0].isLetter())
            if ((isAbbrev || startsLower) && i < rawParts.lastIndex) continue
            if (current.length > 1) out.add(current)
            buffer = StringBuilder()
        }
        val leftover = buffer.toString().trim()
        if (leftover.length > 1) out.add(leftover)
        return out
    }

    fun tokenize(text: String): List<Token> {
        val tokens = mutableListOf<Token>()
        var idx = 0
        TOKEN_REGEX.findAll(text).forEach { match ->
            val word = match.value
            val isWord = word.firstOrNull()?.let { it.isLetterOrDigit() } == true
            val cleanLen = if (isWord) word.count { it.isLetterOrDigit() } else 1
            val punctuationPause = when {
                word.endsWith('.') || word.endsWith('!') || word.endsWith('?') -> 1.9
                word.endsWith(',') || word.endsWith(';') || word.endsWith(':') -> 1.4
                word.endsWith('—') || word.endsWith('–') -> 1.3
                else -> 1.0
            }
            val bare = word.trimEnd('.', ',', '!', '?', ';', ':', '—', '–').lowercase(Locale.ROOT)
            val clausePause = if (bare in CLAUSE_WORDS) 1.2 else 1.0
            val lengthPause = if (cleanLen > 12) 1.25 else 1.0
            val emphasis = if (word.length >= 2 && word.all { it.isUpperCase() }) 1.1 else 1.0
            tokens.add(
                Token(
                    text = word,
                    index = idx++,
                    isWord = isWord,
                    pause = punctuationPause * clausePause * lengthPause,
                    emphasis = emphasis,
                    orp = (cleanLen / 2).coerceAtMost(4)
                )
            )
        }
        return tokens
    }

    fun formatORP(word: String): OrpParts {
        if (word.isEmpty()) return OrpParts("", "", "")
        val pivot = ((word.length - 1) / 3).coerceIn(0, word.length - 1)
        return OrpParts(
            before = word.substring(0, pivot),
            focus = word[pivot].toString(),
            after = word.substring(pivot + 1)
        )
    }

    fun chunkForNarration(text: String, maxChars: Int = 340): List<String> {
        val sentences = splitSentences(text)
        if (sentences.isEmpty()) return emptyList()
        val chunks = mutableListOf<String>()
        val current = StringBuilder()
        for (sentence in sentences) {
            if (sentence.length > maxChars) {
                if (current.isNotEmpty()) {
                    chunks.add(current.toString().trim())
                    current.clear()
                }
                val words = sentence.split(Regex("\\s+"))
                var part = StringBuilder()
                for (w in words) {
                    if (part.length + w.length + 1 > maxChars && part.isNotEmpty()) {
                        chunks.add(part.toString().trim())
                        part = StringBuilder()
                    }
                    if (part.isNotEmpty()) part.append(" ")
                    part.append(w)
                }
                if (part.isNotEmpty()) chunks.add(part.toString().trim())
            } else {
                if (current.length + sentence.length + 1 > maxChars && current.isNotEmpty()) {
                    chunks.add(current.toString().trim())
                    current.clear()
                }
                if (current.isNotEmpty()) current.append(" ")
                current.append(sentence)
            }
        }
        if (current.isNotEmpty()) chunks.add(current.toString().trim())
        return chunks
    }
}
