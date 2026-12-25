package com.bliss.grid.worker

import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.generation.LayoutMiner
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.infrastructure.layouts.ResourceLayoutLibrary
import org.slf4j.LoggerFactory
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.random.Random

private val log = LoggerFactory.getLogger("com.bliss.grid.worker.MineLayouts")

/** Offline tool (ADR-0117): appends [count] attempts' worth of new layouts to [out], skipping shapes already in it. */
internal fun mineLayouts(
    repository: WordRepository,
    constraints: GridConstraints,
    count: Int,
    budgetMs: Long,
    seed: Long,
    threads: Int,
    out: Path,
): Int {
    val known = if (Files.exists(out)) Files.readAllLines(out).toMutableSet() else mutableSetOf()
    val miner = LayoutMiner(repository)
    val pool = Executors.newFixedThreadPool(threads)
    var added = 0
    try {
        val runs = (0 until count).map { i -> pool.submit(Callable<GridLayout?> { miner.mine(constraints, Random(seed + i), budgetMs) }) }
        runs.forEach { run ->
            val line = run.get()?.let(ResourceLayoutLibrary::encode)
            if (line != null && known.add(line)) {
                Files.write(out, listOf(line), StandardOpenOption.CREATE, StandardOpenOption.APPEND)
                added++
            }
        }
    } finally {
        pool.shutdownNow()
    }
    log.info(
        "event=layouts_mined width={} height={} attempts={} added={} total={}",
        constraints.width,
        constraints.height,
        count,
        added,
        known.size,
    )
    return added
}

/** Offline tool (ADR-0117): rewrites [file] with each layout replaced by a version with fewer touching blacks, when one is found. */
internal fun refineLayouts(
    repository: WordRepository,
    constraints: GridConstraints,
    budgetMs: Long,
    seed: Long,
    threads: Int,
    file: Path,
): Int {
    val layouts = Files.readAllLines(file).filter(String::isNotBlank)
    val miner = LayoutMiner(repository)
    val pool = Executors.newFixedThreadPool(threads)
    val refined =
        try {
            layouts
                .mapIndexed { i, line ->
                    pool.submit(
                        Callable {
                            miner
                                .refine(ResourceLayoutLibrary.decode(line), constraints, Random(seed + i), budgetMs)
                                ?.let(ResourceLayoutLibrary::encode) ?: line
                        },
                    )
                }.map { it.get() }
        } finally {
            pool.shutdownNow()
        }
    Files.write(file, refined.distinct())
    val changed = layouts.zip(refined).count { (before, after) -> before != after }
    log.info("event=layouts_refined total={} changed={}", layouts.size, changed)
    return changed
}
