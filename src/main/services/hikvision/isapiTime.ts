// Pure date helpers for the terminal's event-log catch-up — no Electron imports, so they can be unit tested.

/** Each catch-up re-reads this much before the saved checkpoint. The checkpoint is this PC's clock but the
 *  terminal stamps scans with its own, so without some overlap a terminal running a few minutes behind would
 *  have scans fall just before the checkpoint and never be read. Scans read twice are skipped by the renderer. */
export const CATCH_UP_OVERLAP_MS = 15 * 60 * 1000

/** A terminal that's been offline for weeks shouldn't dump an enormous, mostly irrelevant backlog. */
export const MAX_CATCH_UP_MS = 7 * 24 * 60 * 60 * 1000

function pad2(n: number): string {
  return String(Math.trunc(Math.abs(n))).padStart(2, '0')
}

/**
 * Formats a time the way ISAPI's AcsEvent search wants it: local time to the second plus a numeric offset,
 * e.g. `2026-11-09T14:26:57+08:00`. The terminal rejects `toISOString()`'s `2026-11-09T06:26:57.657Z`
 * outright (HTTP 400, `badJsonContent`, errorMsg `startTime`), which made every catch-up fail.
 * `withOffset: false` gives bare local time, for firmware that won't take an offset either.
 */
export function toIsapiDateTime(date: Date, withOffset = true): string {
  const local =
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  if (!withOffset) return local
  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  return `${local}${sign}${pad2(offsetMinutes / 60)}:${pad2(offsetMinutes % 60)}`
}

/** The window of the terminal's event log a catch-up should read, given the saved checkpoint. */
export function computeCatchUpRange(
  lastSyncIso: string | null,
  now: Date
): { start: Date; end: Date } {
  const nowMs = now.getTime()
  const lastSyncMs = lastSyncIso ? Date.parse(lastSyncIso) : NaN

  let fromMs: number
  if (Number.isFinite(lastSyncMs)) {
    // min() so a checkpoint in the future (this PC's clock was once set ahead) can't stop catch-ups.
    fromMs = Math.min(lastSyncMs, nowMs) - CATCH_UP_OVERLAP_MS
  } else {
    // First connection ever: catch up on today, rather than nothing or the terminal's whole history.
    const startOfToday = new Date(now)
    startOfToday.setHours(0, 0, 0, 0)
    fromMs = startOfToday.getTime()
  }

  return { start: new Date(Math.max(fromMs, nowMs - MAX_CATCH_UP_MS)), end: now }
}
