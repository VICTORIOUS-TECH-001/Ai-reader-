package com.example.core

import com.example.data.FsrsCardState
import com.example.data.ReviewGrade
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.random.Random

object FsrsScheduler {
    private const val DAY_MS = 86_400_000L

    fun schedule(current: FsrsCardState, grade: ReviewGrade, nowMs: Long = System.currentTimeMillis()): FsrsCardState {
        val elapsedDays = if (current.lastReviewAt != null && current.lastReviewAt > 0L) {
            ((nowMs - current.lastReviewAt) / DAY_MS).toInt().coerceAtLeast(0)
        } else 0

        val baseDifficulty = if (current.reps == 0) {
            when (grade) {
                ReviewGrade.AGAIN -> 7.2
                ReviewGrade.HARD -> 6.0
                ReviewGrade.GOOD -> 5.0
                ReviewGrade.EASY -> 3.6
            }
        } else {
            val delta = when (grade) {
                ReviewGrade.AGAIN -> 1.15
                ReviewGrade.HARD -> 0.55
                ReviewGrade.GOOD -> -0.05
                ReviewGrade.EASY -> -0.65
            }
            (current.difficulty + delta).coerceIn(1.0, 10.0)
        }

        val (newState, newStability, scheduledDays, lapsesDelta) = when (grade) {
            ReviewGrade.AGAIN -> {
                val s = if (current.stability <= 0.0) 0.4 else max(0.3, current.stability * 0.35)
                Quad(3, s, 0, if (current.reps > 0) 1 else 0)
            }
            ReviewGrade.HARD -> {
                val s = if (current.stability <= 0.0) 1.2 else max(1.0, current.stability * 1.2)
                val days = if (current.reps == 0) 1 else max(1, (current.scheduledDays * 1.2).roundToInt())
                Quad(if (current.reps == 0) 1 else 2, s, days, 0)
            }
            ReviewGrade.GOOD -> {
                val growth = (1.6 + (10.0 - baseDifficulty) * 0.14).coerceIn(1.3, 3.0)
                val s = if (current.stability <= 0.0) 3.0 else max(2.0, current.stability * growth)
                val days = when {
                    current.reps == 0 -> 1
                    current.reps == 1 -> 4
                    else -> max(current.scheduledDays + 1, (s * 0.9).roundToInt())
                }
                Quad(2, s, days, 0)
            }
            ReviewGrade.EASY -> {
                val growth = (2.1 + (10.0 - baseDifficulty) * 0.18).coerceIn(1.8, 3.8)
                val s = if (current.stability <= 0.0) 5.5 else max(4.0, current.stability * growth)
                val days = when {
                    current.reps == 0 -> 4
                    else -> max(current.scheduledDays + 2, (s * 1.15).roundToInt())
                }
                Quad(2, s, days, 0)
            }
        }

        val fuzzedDays = if (scheduledDays >= 3) {
            val spread = max(1, (scheduledDays * 0.08).roundToInt())
            (scheduledDays + Random.nextInt(-spread, spread + 1)).coerceAtLeast(1)
        } else scheduledDays

        val dueAt = if (fuzzedDays == 0) nowMs + 10 * 60_000L else nowMs + fuzzedDays * DAY_MS

        return FsrsCardState(
            dueAt = dueAt,
            stability = min(3650.0, newStability),
            difficulty = baseDifficulty,
            elapsedDays = elapsedDays,
            scheduledDays = fuzzedDays,
            reps = current.reps + 1,
            lapses = current.lapses + lapsesDelta,
            state = newState,
            lastReviewAt = nowMs
        )
    }

    fun stateLabel(state: Int): String = when (state) {
        1 -> "Learning"
        2 -> "Review"
        3 -> "Relearning"
        else -> "New"
    }

    private data class Quad(val state: Int, val stability: Double, val days: Int, val lapsesDelta: Int)
}
