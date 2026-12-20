package com.example.core

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.LruCache
import com.example.data.ReaderColorMode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File

object PdfPageRenderer {
    private val mutex = Mutex()
    private val maxCacheKb = ((Runtime.getRuntime().maxMemory() / 1024L) / 6L).toInt().coerceIn(8 * 1024, 48 * 1024)
    private val bitmapCache = object : LruCache<String, Bitmap>(maxCacheKb) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount / 1024
    }

    private var openPath: String? = null
    private var openPfd: ParcelFileDescriptor? = null
    private var openRenderer: PdfRenderer? = null

    suspend fun getPageCount(filePath: String): Int = withContext(Dispatchers.IO) {
        mutex.withLock {
            ensureOpen(filePath)?.pageCount ?: 0
        }
    }

    suspend fun renderPage(
        filePath: String,
        pageIndex: Int,
        targetWidthPx: Int,
        colorMode: ReaderColorMode = ReaderColorMode.DAY
    ): Bitmap? = withContext(Dispatchers.IO) {
        val clampedWidth = targetWidthPx.coerceIn(320, 2200)
        val key = "$filePath:$pageIndex:$clampedWidth:${colorMode.name}"
        bitmapCache.get(key)?.let { if (!it.isRecycled) return@withContext it }

        mutex.withLock {
            bitmapCache.get(key)?.let { if (!it.isRecycled) return@withContext it }
            val renderer = ensureOpen(filePath) ?: return@withContext null
            if (pageIndex < 0 || pageIndex >= renderer.pageCount) return@withContext null

            try {
                renderer.openPage(pageIndex).use { page ->
                    val ratio = page.height.toFloat() / page.width.toFloat().coerceAtLeast(1f)
                    val bmpWidth = clampedWidth
                    val bmpHeight = (bmpWidth * ratio).toInt().coerceIn(200, 3600)

                    val baseBitmap = Bitmap.createBitmap(bmpWidth, bmpHeight, Bitmap.Config.ARGB_8888)
                    val canvas = Canvas(baseBitmap)
                    // Always fill pure white BEFORE rendering PDF content so pages are never transparent/black!
                    canvas.drawColor(Color.WHITE)
                    page.render(baseBitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

                    val finalBitmap = applyColorMode(baseBitmap, colorMode)
                    if (finalBitmap !== baseBitmap) {
                        baseBitmap.recycle()
                    }
                    bitmapCache.put(key, finalBitmap)
                    finalBitmap
                }
            } catch (_: Throwable) {
                null
            }
        }
    }

    private fun applyColorMode(src: Bitmap, mode: ReaderColorMode): Bitmap {
        val matrix = when (mode) {
            ReaderColorMode.DAY -> return src
            ReaderColorMode.SEPIA -> ColorMatrix(
                floatArrayOf(
                    0.96f, 0.0f, 0.0f, 0f, 0f,
                    0.0f, 0.89f, 0.0f, 0f, 0f,
                    0.0f, 0.0f, 0.72f, 0f, 0f,
                    0f, 0f, 0f, 1f, 0f
                )
            )
            ReaderColorMode.NIGHT -> ColorMatrix(
                floatArrayOf(
                    -0.88f, 0f, 0f, 0f, 232f,
                    0f, -0.88f, 0f, 0f, 224f,
                    0f, 0f, -0.88f, 0f, 220f,
                    0f, 0f, 0f, 1f, 0f
                )
            )
            ReaderColorMode.TWILIGHT -> ColorMatrix(
                floatArrayOf(
                    -0.82f, 0f, 0f, 0f, 222f,
                    0f, -0.80f, 0f, 0f, 210f,
                    0f, 0f, -0.76f, 0f, 200f,
                    0f, 0f, 0f, 1f, 0f
                )
            )
            ReaderColorMode.CONSOLE -> ColorMatrix(
                floatArrayOf(
                    -0.95f, 0f, 0f, 0f, 248f,
                    0f, -0.80f, 0f, 0f, 230f,
                    0f, 0f, -0.95f, 0f, 210f,
                    0f, 0f, 0f, 1f, 0f
                )
            )
        }
        val out = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
        val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = ColorMatrixColorFilter(matrix)
        }
        Canvas(out).drawBitmap(src, 0f, 0f, paint)
        return out
    }

    private fun ensureOpen(filePath: String): PdfRenderer? {
        if (openPath == filePath && openRenderer != null) return openRenderer
        closeInternal()
        val file = File(filePath)
        if (!file.exists() || !file.canRead()) return null
        return try {
            val pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            val renderer = PdfRenderer(pfd)
            openPath = filePath
            openPfd = pfd
            openRenderer = renderer
            renderer
        } catch (_: Throwable) {
            closeInternal()
            null
        }
    }

    private fun closeInternal() {
        runCatching { openRenderer?.close() }
        runCatching { openPfd?.close() }
        openRenderer = null
        openPfd = null
        openPath = null
    }
}
