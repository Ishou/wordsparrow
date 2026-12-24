package com.bliss.grid.infrastructure.layouts

import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.generation.LayoutLibrary
import java.util.concurrent.ConcurrentHashMap

/** Reads `layouts/<W>x<H>.txt`: one layout per line, rows joined by `/`. */
class ResourceLayoutLibrary : LayoutLibrary {
    private val cache = ConcurrentHashMap<Pair<Int, Int>, List<GridLayout>>()

    override fun layouts(
        width: Int,
        height: Int,
    ): List<GridLayout> =
        cache.computeIfAbsent(width to height) {
            javaClass
                .getResourceAsStream("/layouts/${width}x$height.txt")
                ?.bufferedReader()
                ?.useLines { lines -> lines.filter(String::isNotBlank).map(::decode).toList() }
                .orEmpty()
        }

    companion object {
        private const val ROW_SEPARATOR = "/"

        fun encode(layout: GridLayout): String = layout.rows.joinToString(ROW_SEPARATOR)

        fun decode(line: String): GridLayout = GridLayout(line.trim().split(ROW_SEPARATOR))
    }
}
