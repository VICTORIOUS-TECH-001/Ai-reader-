package com.example.core

import com.example.data.DictionaryResult
import com.example.data.SourceReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

object NetworkClients {
    private val json = Json { ignoreUnknownKeys = true }

    private fun httpGet(urlString: String, timeoutMs: Int = 8_000): String {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "FireCounselAndroid/1.0")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IllegalStateException("HTTP $code")
            }
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    suspend fun lookupDictionary(word: String): DictionaryResult = withContext(Dispatchers.IO) {
        val clean = word.trim { !it.isLetterOrDigit() }
        require(clean.isNotEmpty()) { "Enter a word first." }
        val encoded = URLEncoder.encode(clean, "UTF-8")
        val body = httpGet("https://api.dictionaryapi.dev/api/v2/entries/en/$encoded", 8_000)
        val array = json.parseToJsonElement(body).jsonArray
        val entry = array.firstOrNull()?.jsonObject ?: error("No definition found")
        val meanings = entry["meanings"]?.jsonArray.orEmpty()
        val defs = mutableListOf<String>()
        val examples = mutableListOf<String>()
        var partOfSpeech: String? = null
        meanings.forEach { m ->
            val mObj = m.jsonObject
            if (partOfSpeech == null) partOfSpeech = mObj["partOfSpeech"]?.jsonPrimitive?.content
            mObj["definitions"]?.jsonArray.orEmpty().forEach { d ->
                val dObj = d.jsonObject
                dObj["definition"]?.jsonPrimitive?.content?.let { defs.add(it) }
                dObj["example"]?.jsonPrimitive?.content?.let { examples.add(it) }
            }
        }
        if (defs.isEmpty()) error("No definition found")
        DictionaryResult(
            word = entry["word"]?.jsonPrimitive?.content ?: clean,
            phonetic = entry["phonetic"]?.jsonPrimitive?.content,
            partOfSpeech = partOfSpeech,
            definitions = defs.take(8),
            examples = examples.take(4),
            source = "dictionary"
        )
    }

    suspend fun searchScholarly(query: String): List<SourceReference> = withContext(Dispatchers.IO) {
        val encoded = URLEncoder.encode(query.trim(), "UTF-8")
        val results = mutableListOf<SourceReference>()
        runCatching {
            val body = httpGet("https://api.crossref.org/works?query.bibliographic=$encoded&rows=5", 10_000)
            val items = json.parseToJsonElement(body).jsonObject["message"]?.jsonObject?.get("items")?.jsonArray.orEmpty()
            items.forEach { el ->
                val obj = el.jsonObject
                val title = obj["title"]?.jsonArray?.firstOrNull()?.jsonPrimitive?.content ?: "Untitled Crossref work"
                val authors = obj["author"]?.jsonArray.orEmpty().mapNotNull { a ->
                    val ao = a.jsonObject
                    listOfNotNull(ao["given"]?.jsonPrimitive?.content, ao["family"]?.jsonPrimitive?.content)
                        .joinToString(" ").takeIf { it.isNotBlank() }
                }.joinToString(", ")
                val year = obj["published"]?.jsonObject?.get("date-parts")?.jsonArray?.firstOrNull()
                    ?.jsonArray?.firstOrNull()?.jsonPrimitive?.content.orEmpty()
                val doi = obj["DOI"]?.jsonPrimitive?.content
                val url = obj["URL"]?.jsonPrimitive?.content ?: doi?.let { "https://doi.org/$it" }.orEmpty()
                val rawAbs = obj["abstract"]?.jsonPrimitive?.content
                    ?: obj["container-title"]?.jsonArray?.firstOrNull()?.jsonPrimitive?.content
                    ?: "Crossref record ${doi.orEmpty()}"
                results.add(
                    SourceReference(
                        id = "src_${UUID.randomUUID()}",
                        title = title,
                        author = authors,
                        year = year,
                        url = url,
                        snippet = rawAbs.replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim().take(360),
                        confidence = 1.0
                    )
                )
            }
        }
        runCatching {
            val body = httpGet("https://api.openalex.org/works?search=$encoded&per-page=5", 10_000)
            val items = json.parseToJsonElement(body).jsonObject["results"]?.jsonArray.orEmpty()
            items.forEach { el ->
                val obj = el.jsonObject
                val title = obj["title"]?.jsonPrimitive?.content ?: "Untitled OpenAlex work"
                val authors = obj["authorships"]?.jsonArray.orEmpty().mapNotNull { a ->
                    a.jsonObject["author"]?.jsonObject?.get("display_name")?.jsonPrimitive?.content
                }.joinToString(", ")
                val year = obj["publication_year"]?.jsonPrimitive?.content.orEmpty()
                val url = obj["primary_location"]?.jsonObject?.get("landing_page_url")?.jsonPrimitive?.content
                    ?: obj["doi"]?.jsonPrimitive?.content
                    ?: obj["id"]?.jsonPrimitive?.content.orEmpty()
                results.add(
                    SourceReference(
                        id = "src_${UUID.randomUUID()}",
                        title = title,
                        author = authors,
                        year = year,
                        url = url,
                        snippet = title,
                        confidence = 0.8
                    )
                )
            }
        }
        results
    }

    suspend fun resolveDoi(doi: String): SourceReference = withContext(Dispatchers.IO) {
        val encoded = URLEncoder.encode(doi.trim(), "UTF-8")
        val body = httpGet("https://api.crossref.org/works/$encoded", 10_000)
        val obj = json.parseToJsonElement(body).jsonObject["message"]?.jsonObject ?: error("DOI not found")
        val title = obj["title"]?.jsonArray?.firstOrNull()?.jsonPrimitive?.content ?: "Untitled work"
        val authors = obj["author"]?.jsonArray.orEmpty().mapNotNull { a ->
            val ao = a.jsonObject
            listOfNotNull(ao["given"]?.jsonPrimitive?.content, ao["family"]?.jsonPrimitive?.content)
                .joinToString(" ").takeIf { it.isNotBlank() }
        }.joinToString(", ")
        val year = obj["published"]?.jsonObject?.get("date-parts")?.jsonArray?.firstOrNull()
            ?.jsonArray?.firstOrNull()?.jsonPrimitive?.content.orEmpty()
        SourceReference(
            id = "src_${UUID.randomUUID()}",
            title = title,
            author = authors,
            year = year,
            url = obj["URL"]?.jsonPrimitive?.content ?: "https://doi.org/${doi.trim()}",
            snippet = obj["abstract"]?.jsonPrimitive?.content?.replace(Regex("<[^>]+>"), "")?.take(360) ?: "Resolved DOI record",
            confidence = 1.0
        )
    }

    fun parseBibtex(input: String): SourceReference? {
        fun field(name: String): String? {
            val regex = Regex("""$name\s*=\s*[{"]([^}"]+)[}"]""", RegexOption.IGNORE_CASE)
            return regex.find(input)?.groupValues?.get(1)?.trim()
        }
        val title = field("title") ?: return null
        val author = field("author")?.split(Regex("\\s+and\\s+", RegexOption.IGNORE_CASE))?.joinToString(", ").orEmpty()
        val doi = field("doi")
        val url = field("url") ?: doi?.let { "https://doi.org/$it" }.orEmpty()
        return SourceReference(
            id = "src_${UUID.randomUUID()}",
            title = title,
            author = author,
            year = field("year").orEmpty(),
            url = url,
            snippet = "Imported BibTeX record: $title",
            confidence = 0.7
        )
    }
}
