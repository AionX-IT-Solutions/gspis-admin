import { describe, expect, it } from 'vitest'
import {
  CATCH_UP_OVERLAP_MS,
  MAX_CATCH_UP_MS,
  computeCatchUpRange,
  toIsapiDateTime
} from '../../main/services/hikvision/isapiTime'
import { planScan, scanKey } from '@/features/hr/lib/biometricScan'
import type { AttendanceRecord, BiometricEnrollment, Employee } from '@/features/hr/types/hr.types'
import type { HikvisionAttendanceEvent } from '../../shared/hikvision-types'

describe('toIsapiDateTime', () => {
  it('drops milliseconds and the UTC "Z" the terminal rejected (HTTP 400, errorMsg "startTime")', () => {
    const formatted = toIsapiDateTime(new Date('2026-11-09T06:26:57.657Z'))
    expect(formatted).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/)
    expect(formatted).not.toContain('.')
    expect(formatted).not.toContain('Z')
  })

  it('still names the same instant, to the second', () => {
    const date = new Date('2026-11-09T06:26:57.657Z')
    expect(new Date(toIsapiDateTime(date)).getTime()).toBe(Date.parse('2026-11-09T06:26:57Z'))
  })

  it('can leave the offset off for firmware that wants bare local time', () => {
    const date = new Date(2026, 10, 9, 14, 5, 7)
    expect(toIsapiDateTime(date, false)).toBe('2026-11-09T14:05:07')
  })
})

describe('computeCatchUpRange', () => {
  const now = new Date('2026-12-12T09:00:00Z')

  it('re-reads a little before the checkpoint so a clock difference cannot drop a scan', () => {
    const { start, end } = computeCatchUpRange('2026-12-11T17:00:00.000Z', now)
    expect(start.getTime()).toBe(Date.parse('2026-12-11T17:00:00Z') - CATCH_UP_OVERLAP_MS)
    expect(end.getTime()).toBe(now.getTime())
  })

  it('never reaches further back than the cap', () => {
    const { start } = computeCatchUpRange('2026-10-01T00:00:00.000Z', now)
    expect(start.getTime()).toBe(now.getTime() - MAX_CATCH_UP_MS)
  })

  it('starts from the beginning of today on a first-ever connection', () => {
    const { start } = computeCatchUpRange(null, now)
    const expected = new Date(now)
    expected.setHours(0, 0, 0, 0)
    expect(start.getTime()).toBe(expected.getTime())
  })

  it('still looks back over the overlap when the checkpoint is in the future', () => {
    const { start } = computeCatchUpRange('2027-01-01T00:00:00.000Z', now)
    expect(start.getTime()).toBe(now.getTime() - CATCH_UP_OVERLAP_MS)
  })
})

const employee: Employee = {
  id: 'emp-1',
  employeeNumber: '1001',
  fullName: 'Ana Reyes'
} as Employee

const enrollment: BiometricEnrollment = {
  id: 'enr-1',
  employeeId: 'emp-1',
  method: 'face',
  mockTemplateId: 'x',
  isActive: true,
  enrolledAt: '2026-01-01T00:00:00.000Z'
}

function scan(
  time: string,
  extra: Partial<HikvisionAttendanceEvent> = {}
): HikvisionAttendanceEvent {
  return { employeeNo: '1001', time, ...extra }
}

function dayRecord(patch: Partial<AttendanceRecord>): AttendanceRecord {
  const clockIn = patch.clockIn ?? null
  return {
    id: 'att-1',
    employeeId: 'emp-1',
    date: clockIn ? localDateKey(clockIn) : '2026-12-12',
    clockIn,
    clockOut: null,
    hoursWorked: null,
    status: 'present',
    ...patch
  }
}

function localDateKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('planScan', () => {
  const base = { employees: [employee], enrollments: [enrollment], attendance: [] }

  it('clocks in a scan the app missed while it was closed', () => {
    const plan = planScan(scan('2026-12-12T08:01:00+08:00'), base)
    expect(plan).toMatchObject({ kind: 'clock', direction: 'in' })
  })

  it('skips a scan that is already the stored time in (seen in an earlier session)', () => {
    const attendance = [dayRecord({ clockIn: new Date('2026-12-12T08:01:00+08:00').toISOString() })]
    const plan = planScan(scan('2026-12-12T08:01:00+08:00'), { ...base, attendance })
    expect(plan.kind).toBe('already-recorded')
  })

  it('skips a scan that is already the stored time out', () => {
    const attendance = [
      dayRecord({
        clockIn: new Date('2026-12-12T08:01:00+08:00').toISOString(),
        clockOut: new Date('2026-12-12T17:02:00+08:00').toISOString()
      })
    ]
    const plan = planScan(scan('2026-12-12T17:02:00+08:00'), { ...base, attendance })
    expect(plan.kind).toBe('already-recorded')
  })

  it('treats a second scan minutes after time in as incidental, not a time out', () => {
    const attendance = [dayRecord({ clockIn: new Date('2026-12-12T08:01:00+08:00').toISOString() })]
    const plan = planScan(scan('2026-12-12T08:03:00+08:00'), { ...base, attendance })
    expect(plan.kind).toBe('incidental')
  })

  it('clocks out a later scan the same day', () => {
    const attendance = [dayRecord({ clockIn: new Date('2026-12-12T08:01:00+08:00').toISOString() })]
    const plan = planScan(scan('2026-12-12T17:02:00+08:00'), { ...base, attendance })
    expect(plan).toMatchObject({ kind: 'clock', direction: 'out' })
  })

  it("trusts the terminal's explicit check-out over the guess", () => {
    const attendance = [dayRecord({ clockIn: new Date('2026-12-12T08:01:00+08:00').toISOString() })]
    const plan = planScan(scan('2026-12-12T08:03:00+08:00', { attendanceStatus: 'checkOut' }), {
      ...base,
      attendance
    })
    expect(plan).toMatchObject({ kind: 'clock', direction: 'out' })
  })

  it('reports unknown and unenrolled employees', () => {
    expect(planScan(scan('2026-12-12T08:01:00+08:00', { employeeNo: '9999' }), base).kind).toBe(
      'unknown-employee'
    )
    expect(planScan(scan('2026-12-12T08:01:00+08:00'), { ...base, enrollments: [] }).kind).toBe(
      'not-enrolled'
    )
  })
})

describe('scanKey', () => {
  it('matches the same scan whatever way its time is written', () => {
    expect(scanKey(scan('2026-12-12T08:01:00+08:00'))).toBe(
      scanKey(scan('2026-12-12T00:01:00.000Z'))
    )
  })
})
