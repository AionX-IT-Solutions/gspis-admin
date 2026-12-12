import { useEffect } from 'react'
import { toast } from 'sonner'
import { useHRStore } from '@/features/hr/store/hr.store'
import { planScan, scanKey } from '@/features/hr/lib/biometricScan'
import type { HikvisionAttendanceEvent, HikvisionStatus } from '../../../../shared/hikvision-types'

/** While connected, the terminal's own event log is re-read this often, so scans the live stream missed
 *  (it dropped and reconnected, or a push was lost) still get recorded without restarting the app. */
const CATCH_UP_INTERVAL_MS = 5 * 60 * 1000

type ScanOutcome = 'recorded' | 'unmatched' | 'skipped'

/**
 * Records one terminal scan. A live scan reports every outcome with a toast, as it happens; a caught-up
 * scan stays quiet so a backlog doesn't bury the screen in toasts. The caller sums those up in one message.
 */
function applyScan(event: HikvisionAttendanceEvent, mode: 'live' | 'catch-up'): ScanOutcome {
  const live = mode === 'live'
  const { employees, enrollments, attendance, clockBiometric } = useHRStore.getState()
  const plan = planScan(event, { employees, enrollments, attendance })

  switch (plan.kind) {
    case 'unknown-employee':
      console.warn('[hikvision] Recognized on device but no matching employee record:', event)
      if (live) {
        toast.warning(
          `Device recognized "${event.name ?? event.employeeNo}" but no employee has Employee # "${event.employeeNo}" — check the Employee # on the terminal matches Employees exactly.`
        )
      }
      return 'unmatched'
    case 'not-enrolled':
      console.warn(
        '[hikvision] Recognized employee has no active enrollment:',
        event,
        plan.employee
      )
      if (live) {
        toast.warning(
          `${plan.employee.fullName} was recognized by the device but isn't enrolled for biometric attendance in this app — enroll them from Biometric Kiosk → Enrollment.`
        )
      }
      return 'unmatched'
    case 'already-recorded':
      return 'skipped'
    case 'day-complete':
      if (live) {
        toast.info(
          `${plan.employee.fullName} already has both a time in and time out recorded for ${plan.dateKey}.`
        )
      }
      return 'skipped'
    case 'incidental':
      if (live) {
        toast.info(
          `${plan.employee.fullName} was just recognized again ${plan.minutesSinceClockIn < 1 ? 'moments' : `${Math.round(plan.minutesSinceClockIn)} min`} after clocking in — treated as an incidental scan, not a time out.`
        )
      }
      return 'skipped'
    case 'clock': {
      const result = clockBiometric(plan.employee.id, 'face', plan.direction, event.time)
      if (live) {
        if (result.ok) toast.success(result.message)
        else toast.warning(result.message)
      }
      return result.ok ? 'recorded' : 'skipped'
    }
  }
}

/**
 * Turns the terminal's face-recognition scans into clock-ins and clock-outs: live ones pushed from the
 * main process, plus a catch-up from the terminal's own event log for scans made while the app was
 * closed, nobody was signed in, or the live stream was down.
 *
 * Nothing runs until the HR lists have loaded, because matching a scan before then would report every
 * scan as an unknown employee. Waiting loses nothing: the catch-up checkpoint only moves after a
 * catch-up has been handled here, so the first catch-up re-reads whatever arrived in the meantime.
 */
export function useHikvisionAttendanceBridge() {
  const hydrated = useHRStore((s) => s.hydrated)

  useEffect(() => {
    const hikvision = window.api?.hikvision
    if (!hydrated || !hikvision) return

    let disposed = false
    let deviceConnected = false
    let catchingUp = false
    let catchUpQueued = false
    let warnedCatchUpFailure = false
    // Scans are handled oldest first: a live scan that lands before a catch-up finishes is held back
    // until the older caught-up scans have been recorded, otherwise a missed 8:00 time in could be
    // read as a time out after a live 8:31 scan.
    let holdLive = true
    let heldLive: HikvisionAttendanceEvent[] = []
    const seen = new Set<string>()

    const firstSighting = (event: HikvisionAttendanceEvent): boolean => {
      const key = scanKey(event)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    }

    const handleLive = (event: HikvisionAttendanceEvent): void => {
      if (firstSighting(event)) applyScan(event, 'live')
    }

    const releaseHeldLive = (): void => {
      holdLive = false
      const held = heldLive
      heldLive = []
      held.forEach(handleLive)
    }

    const runCatchUp = async (): Promise<void> => {
      if (catchingUp) {
        catchUpQueued = true
        return
      }
      catchingUp = true
      holdLive = true
      try {
        const { events, syncedThrough } = await hikvision.catchUp()
        if (disposed) return

        let recorded = 0
        const unmatched = new Set<string>()
        for (const event of events) {
          if (!firstSighting(event)) continue
          const outcome = applyScan(event, 'catch-up')
          if (outcome === 'recorded') recorded += 1
          else if (outcome === 'unmatched')
            unmatched.add(event.name ?? `Employee # ${event.employeeNo}`)
        }
        await hikvision.commitSync(syncedThrough)

        if (recorded > 0) {
          toast.success(
            `Recorded ${recorded} biometric time in/out scan${recorded === 1 ? '' : 's'} from the terminal that the app had missed (e.g. while it was closed).`
          )
        }
        if (unmatched.size > 0) {
          toast.warning(
            `Terminal scans from ${[...unmatched].join(', ')} couldn't be recorded — no matching enrolled employee. Check the Employee # on the terminal and Biometric Kiosk → Enrollment.`
          )
        }
      } catch (err) {
        // The checkpoint wasn't moved, so the next attempt re-reads the same scans.
        console.warn('[hikvision] Catch-up from the terminal event log failed:', err)
        if (!warnedCatchUpFailure && !disposed) {
          warnedCatchUpFailure = true
          toast.warning(
            `Couldn't read missed scans from the biometric terminal: ${(err as Error).message}. Will keep retrying while connected.`
          )
        }
      } finally {
        catchingUp = false
        if (!disposed) {
          releaseHeldLive()
          if (catchUpQueued) {
            catchUpQueued = false
            void runCatchUp()
          }
        }
      }
    }

    const onStatus = (status: HikvisionStatus): void => {
      const wasConnected = deviceConnected
      deviceConnected = status.state === 'connected'
      if (deviceConnected && !wasConnected) void runCatchUp()
      else if (!deviceConnected && !catchingUp) releaseHeldLive()
    }

    const unsubscribeEvents = hikvision.onAttendanceEvent((event) => {
      if (holdLive) heldLive.push(event)
      else handleLive(event)
    })
    const unsubscribeStatus = hikvision.onStatus(onStatus)
    hikvision
      .getStatus()
      .then((status) => {
        if (!disposed) onStatus(status)
      })
      .catch(() => {
        if (!disposed) releaseHeldLive()
      })
    const interval = setInterval(() => {
      if (deviceConnected) void runCatchUp()
    }, CATCH_UP_INTERVAL_MS)

    return () => {
      disposed = true
      unsubscribeEvents?.()
      unsubscribeStatus?.()
      clearInterval(interval)
    }
  }, [hydrated])
}
