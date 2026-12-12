import { localIsoFromDate } from '@/shared/lib/utils'
import type { AttendanceRecord, BiometricEnrollment, Employee } from '../types/hr.types'
import type { HikvisionAttendanceEvent } from '../../../../../shared/hikvision-types'

/** Safety net for terminals that don't report explicit intent (see below): a scan can't count as a clock-out
 *  less than this long after clock-in — a same-day recognition that soon is almost always the person just
 *  walking past the camera again, not an intentional time out. */
export const MIN_MINUTES_BEFORE_AUTO_CLOCK_OUT = 5

/** Maps a terminal's explicit Check In/Check Out/Break Out/Break In/Overtime In/Overtime Out selection
 *  (only present when the terminal's local "Attendance Mode" is enabled) to our simple in/out model. */
function directionFromAttendanceStatus(attendanceStatus: string | undefined): 'in' | 'out' | null {
  if (!attendanceStatus) return null
  const s = attendanceStatus.toLowerCase()
  if (s.includes('out')) return 'out'
  if (s.includes('in')) return 'in'
  return null
}

/** Identifies one scan whether it came over the live stream or out of the terminal's event log — the two
 *  can write the same time differently (offset vs UTC), so compare the instant, not the text. */
export function scanKey(event: HikvisionAttendanceEvent): string {
  const ms = Date.parse(event.time)
  return `${event.employeeNo}|${Number.isNaN(ms) ? event.time : ms}`
}

export type ScanPlan =
  | { kind: 'clock'; employee: Employee; direction: 'in' | 'out'; dateKey: string }
  | { kind: 'unknown-employee' }
  | { kind: 'not-enrolled'; employee: Employee }
  /** This exact scan is already the day's stored time in or time out — a catch-up re-reading it. */
  | { kind: 'already-recorded'; employee: Employee }
  | { kind: 'day-complete'; employee: Employee; dateKey: string }
  | { kind: 'incidental'; employee: Employee; minutesSinceClockIn: number }

/**
 * Decides what one terminal scan means for attendance, without changing anything.
 *
 * When the terminal reports an explicit `attendanceStatus` (its local Attendance Mode prompts the person to
 * pick Check In/Check Out on-screen), that stated intent is trusted directly. Otherwise direction is guessed
 * from that day's existing attendance record — the device only reports "this person was recognized" — guarded
 * by a cooldown so an incidental second walk-past the camera doesn't silently clock someone out.
 */
export function planScan(
  event: HikvisionAttendanceEvent,
  state: {
    employees: Employee[]
    enrollments: BiometricEnrollment[]
    attendance: AttendanceRecord[]
  }
): ScanPlan {
  const employee = state.employees.find((e) => e.employeeNumber === event.employeeNo)
  if (!employee) return { kind: 'unknown-employee' }

  const enrollment = state.enrollments.find((e) => e.employeeId === employee.id && e.isActive)
  if (!enrollment) return { kind: 'not-enrolled', employee }

  // Use the scan's own time, not "now": a caught-up scan can be hours or days old and must be filed under
  // the day it actually happened on.
  const parsedEventTime = new Date(event.time)
  const eventDate = Number.isNaN(parsedEventTime.getTime()) ? new Date() : parsedEventTime
  const dateKey = localIsoFromDate(eventDate)
  const existing = state.attendance.find((a) => a.employeeId === employee.id && a.date === dateKey)

  const sameInstant = (iso: string | null | undefined): boolean =>
    !!iso && new Date(iso).getTime() === eventDate.getTime()
  if (sameInstant(existing?.clockIn) || sameInstant(existing?.clockOut)) {
    return { kind: 'already-recorded', employee }
  }

  const statedDirection = directionFromAttendanceStatus(event.attendanceStatus)
  const guessedDirection = !existing?.clockIn ? 'in' : !existing?.clockOut ? 'out' : null
  const direction = statedDirection ?? guessedDirection
  if (!direction) return { kind: 'day-complete', employee, dateKey }

  // Only the blind guess needs the cooldown — an explicit "checkOut" from the terminal is trusted as-is.
  // Measured against the scan's own time so a caught-up pair of scans gets the same protection a live pair would.
  if (!statedDirection && direction === 'out' && existing?.clockIn) {
    const minutesSinceClockIn = (eventDate.getTime() - new Date(existing.clockIn).getTime()) / 60000
    if (minutesSinceClockIn < MIN_MINUTES_BEFORE_AUTO_CLOCK_OUT) {
      return { kind: 'incidental', employee, minutesSinceClockIn }
    }
  }

  return { kind: 'clock', employee, direction, dateKey }
}
