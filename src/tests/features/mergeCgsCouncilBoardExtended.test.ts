import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T>(d: T) => d
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))

import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { mergeIccgSubmission } from '@/features/iccgRegistration/lib/mergeIccgSubmission'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useIccgRegistrationStore } from '@/features/iccgRegistration/store/iccgRegistration.store'
import { mergeCouncilBoardSubmission } from '@/features/councilBoardRegistration/lib/mergeCouncilBoardSubmission'
import { useCouncilBoardRegistrationStore } from '@/features/councilBoardRegistration/store/councilBoardRegistration.store'
import { useCouncilBoardStore } from '@/features/councilBoard/store/councilBoard.store'
import type { LeaderIccgSubmission } from '@/features/troopLeaderSubmissions/types/iccgSubmission.types'
import type { LeaderCouncilBoardSubmission } from '@/features/troopLeaderSubmissions/types/councilBoardSubmission.types'

// gspis-website sends the paper forms' signature names (CGS) and the registration status plus
// per-row Re-reg/New and beneficiary (Council Board); approval must keep them. App-shaped
// submissions keep filing exactly as before.

const system = {
  id: 'sub-1',
  submittedByUid: 'uid-1',
  submittedByEmail: 'leah@example.com',
  submittedByName: 'Leah Account',
  status: 'pending' as const,
  createdAt: '2026-11-20T08:00:00.000Z',
  updatedAt: '2026-11-20T08:00:00.000Z'
}

beforeEach(() => {
  useOrgSettingsStore.setState({ membershipYearStartMonth: 6 })
  useTroopsStore.setState({
    troops: [
      { id: 't1', troopNumber: '7', level: 'Cadet', leaderName: 'Troop Lead', isActive: true }
    ],
    scoutMembers: []
  })
  useIccgMemberStore.setState({ members: [] })
  useIccgRegistrationStore.setState({ registrations: [] })
  useCouncilBoardRegistrationStore.setState({ registrations: [] })
})

describe('mergeIccgSubmission with website fields', () => {
  function cgsSubmission(): LeaderIccgSubmission {
    return {
      ...system,
      school: 'Ilocos Sur National High School',
      schoolYear: '2026-2027',
      girls: [{ fullName: 'Mia Tan', gradeYear: 'XI' }],
      adults: [{ fullName: 'Leah Gomez' }]
    }
  }

  function onlyRegistration() {
    const { registrations } = useIccgRegistrationStore.getState()
    expect(registrations).toHaveLength(1)
    return registrations[0]
  }

  it('uses the signed names when given', () => {
    mergeIccgSubmission(
      {
        ...cgsSubmission(),
        signedByName: 'Leah Gomez',
        signedByDate: '2026-11-20',
        notedByName: 'Principal Ramos',
        notedByDate: '2026-11-21'
      },
      't1'
    )

    const registration = onlyRegistration()
    expect(registration.submittedByName).toBe('Leah Gomez')
    expect(registration.submittedByDate).toBe('2026-11-20')
    expect(registration.notedByName).toBe('Principal Ramos')
    expect(registration.notedByDate).toBe('2026-11-21')
  })

  it('legacy submission unchanged', () => {
    mergeIccgSubmission(cgsSubmission(), 't1')

    const registration = onlyRegistration()
    expect(registration.submittedByName).toBe('Leah Account')
    expect(registration.notedByName).toBeUndefined()
  })
})

describe('mergeCouncilBoardSubmission with website fields', () => {
  function cbSubmission(): LeaderCouncilBoardSubmission {
    return {
      ...system,
      councilName: 'Ilocos Sur Girl Scout Council',
      schoolYear: '2026-2027',
      board: [{ name: 'Mark Lee', position: 'Council Board' }],
      staff: [{ name: 'Joy Uy', position: 'Council Staff' }]
    }
  }

  function onlyRegistration() {
    const { registrations } = useCouncilBoardRegistrationStore.getState()
    expect(registrations).toHaveLength(1)
    return registrations[0]
  }

  beforeEach(() => {
    useCouncilBoardStore.setState({ members: [] })
  })

  it('carries registration status and row status/beneficiary', () => {
    mergeCouncilBoardSubmission({
      ...cbSubmission(),
      registrationStatus: 're-registered',
      board: [
        { name: 'Mark Lee', position: 'Council Board', regStatus: 're-reg', beneficiary: 'Ann Lee' }
      ],
      staff: [{ name: 'Joy Uy', position: 'Council Staff', regStatus: 'new', beneficiary: 'Bo Uy' }]
    })

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('re-registered')
    expect(registration.board[0]).toMatchObject({ regStatus: 're-reg', beneficiary: 'Ann Lee' })
    expect(registration.staff[0]).toMatchObject({ regStatus: 'new', beneficiary: 'Bo Uy' })
  })

  it('legacy submission files as new with no row status', () => {
    mergeCouncilBoardSubmission(cbSubmission())

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('new')
    expect(registration.board[0].regStatus).toBeUndefined()
    expect(registration.staff[0].regStatus).toBeUndefined()
  })
})
