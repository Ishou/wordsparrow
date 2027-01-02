package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.generation.DEFAULT_THEME_LIMITS
import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.Themes

// Mirrors openapi.yaml PuzzleWidth/PuzzleHeight defaults (28/20, max 28); the on-demand GET fallback (daily uses DAILY_* below).
const val PUZZLE_WIDTH: Int = 28
const val PUZZLE_HEIGHT: Int = 20
const val PUZZLE_MIN_WORD_LENGTH: Int = 2

// Low-density levers (ADR-0095): a few anchored long runs + per-axis run caps yield airier,
// more print-like grids (~28% -> ~23% black) without harming fillability.
const val PUZZLE_ANCHOR_COUNT: Int = 3
const val PUZZLE_LTARGET_HORIZONTAL: Int = 11
const val PUZZLE_LTARGET_VERTICAL: Int = 8

// On-demand best-of-N by long-word coverage (ADR-0095 amendment): N16 lifts mean long-word count ~8.8 -> ~11.8; env-overridable to fit a pod's real core count.
const val PUZZLE_BEST_OF_N: Int = 16

// Daily grid: re-scaled ADR-0095 knobs at 22×15 — see ADR-0095 Consequences.
const val DAILY_PUZZLE_WIDTH: Int = 22
const val DAILY_PUZZLE_HEIGHT: Int = 15
const val DAILY_PUZZLE_ANCHOR_COUNT: Int = 3
const val DAILY_PUZZLE_LTARGET_HORIZONTAL: Int = 9
const val DAILY_PUZZLE_LTARGET_VERTICAL: Int = 6
const val DAILY_PUZZLE_ANCHOR_LENGTH: Int = 10

fun defaultPuzzleConstraints(): GridConstraints =
    GridConstraints(
        width = PUZZLE_WIDTH,
        height = PUZZLE_HEIGHT,
        minWordLength = PUZZLE_MIN_WORD_LENGTH,
        anchorCount = PUZZLE_ANCHOR_COUNT,
        lTargetHorizontal = PUZZLE_LTARGET_HORIZONTAL,
        lTargetVertical = PUZZLE_LTARGET_VERTICAL,
    )

private val DAILY_THEME_LIMITS = DEFAULT_THEME_LIMITS + (Themes.OBSCURE to 0)

fun dailyPuzzleConstraints(): GridConstraints =
    GridConstraints(
        width = DAILY_PUZZLE_WIDTH,
        height = DAILY_PUZZLE_HEIGHT,
        minWordLength = PUZZLE_MIN_WORD_LENGTH,
        themeLimits = DAILY_THEME_LIMITS,
        anchorCount = DAILY_PUZZLE_ANCHOR_COUNT,
        anchorLength = DAILY_PUZZLE_ANCHOR_LENGTH,
        lTargetHorizontal = DAILY_PUZZLE_LTARGET_HORIZONTAL,
        lTargetVertical = DAILY_PUZZLE_LTARGET_VERTICAL,
    )

// Every distilled daily has the same size (ADR-0118).
const val DAILY_GRID_WIDTH: Int = 15
const val DAILY_GRID_HEIGHT: Int = 12

// Distillation supplies airiness via backoff, so the distilled base carries none of the ADR-0095 dense knobs.
fun distilledDailyBaseConstraints(): GridConstraints =
    GridConstraints(
        width = DAILY_GRID_WIDTH,
        height = DAILY_GRID_HEIGHT,
        minWordLength = PUZZLE_MIN_WORD_LENGTH,
        themeLimits = DAILY_THEME_LIMITS,
    )

// The small daily: a few minutes on a phone, without a hard word (ADR-0139).
const val SMALL_DAILY_WIDTH: Int = 6
const val SMALL_DAILY_HEIGHT: Int = 8

fun smallDailyConstraints(): GridConstraints =
    GridConstraints(
        width = SMALL_DAILY_WIDTH,
        height = SMALL_DAILY_HEIGHT,
        minWordLength = PUZZLE_MIN_WORD_LENGTH,
        // A surface the corpus does not call hard may still have a rare sense among its clues.
        themeLimits = DAILY_THEME_LIMITS + (Themes.RARE to 0),
        withoutHardWords = true,
    )
