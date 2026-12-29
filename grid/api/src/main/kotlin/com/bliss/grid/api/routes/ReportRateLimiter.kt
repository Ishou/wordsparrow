package com.bliss.grid.api.routes

/** At most [maxPerWindow] reports per address in a window, on this server; no address outlives the window (ADR-0132 §4). */
class ReportRateLimiter(
    private val maxPerWindow: Int = 10,
    private val windowMs: Long = 3_600_000,
    private val nowMs: () -> Long = System::currentTimeMillis,
) {
    private val counts = HashMap<String, Int>()
    private var windowStart = nowMs()

    @Synchronized
    fun allow(address: String): Boolean {
        val now = nowMs()
        if (now - windowStart >= windowMs) {
            counts.clear()
            windowStart = now
        }
        val count = counts.getOrDefault(address, 0)
        if (count >= maxPerWindow) return false
        counts[address] = count + 1
        return true
    }
}
