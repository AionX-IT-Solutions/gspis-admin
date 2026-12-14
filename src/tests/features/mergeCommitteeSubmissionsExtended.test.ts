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
import { mergeBarangayCommitteeSubmission } from '@/features/barangayCommittee/lib/mergeBarangayCommitteeSubmission'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '@/features/barangayCommittee/store/barangayCommitteeRegistration.store'
import { mergeDistrictCommitteeSubmission } from '@/features/districtCommittee/lib/mergeDistrictCommitteeSubmission'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '@/features/districtCommittee/store/districtCommitteeRegistration.store'
import { mergeTrefoilGuildSubmission } from '@/features/trefoilGuild/lib/mergeTrefoilGuildSubmission'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '@/features/trefoilGuild/store/trefoilGuildRegistration.store'
import type { LeaderBarangayCommitteeSubmission } from '@/features/troopLeaderSubmissions/types/barangayCommitteeSubmission.types'
import type { LeaderDistrictCommitteeSubmission } from '@/features/troopLeaderSubmissions/types/districtCommitteeSubmission.types'
import type { LeaderTrefoilGuildSubmission } from '@/features/troopLeaderSubmissions/types/trefoilGuildSubmission.types'

// gspis-website files the full paper forms — registration status, per-row Re-Reg/New and
// beneficiary, and the signature names. Approval must copy them into the real records; an
// app-shaped submission keeps filing exactly as before.

const system = {
  id: 'sub-1',
  submittedByUid: 'uid-1',
  submittedByEmail: 'lina@example.com',
  submittedByName: 'Lina Account',
  status: 'pending' as const,
  createdAt: '2026-11-20T08:00:00.000Z',
  updatedAt: '2026-11-20T08:00:00.000Z'
}

beforeEach(() => {
  useOrgSettingsStore.setState({ membershipYearStartMonth: 6 })
  useBarangayCommitteeStore.setState({ committees: [], members: [] })
  useBarangayCommitteeRegistrationStore.setState({ registrations: [] })
  useDistrictCommitteeStore.setState({ committees: [], members: [] })
  useDistrictCommitteeRegistrationStore.setState({ registrations: [] })
  useTrefoilGuildStore.setState({ guilds: [], members: [] })
  useTrefoilGuildRegistrationStore.setState({ registrations: [] })
})

describe('mergeBarangayCommitteeSubmission with website fields', () => {
  function bcSubmission(): LeaderBarangayCommitteeSubmission {
    return {
      ...system,
      name: 'Brgy. Ayusan BC',
      schoolYear: '2026-2027',
      members: [
        { position: 'Chairman', fullName: 'Lina Cruz', birthdate: '1975-02-01' },
        { position: 'Member', fullName: 'Rosa Reyes', birthdate: '1980-05-05' }
      ]
    }
  }

  function onlyRegistration() {
    const { registrations } = useBarangayCommitteeRegistrationStore.getState()
    expect(registrations).toHaveLength(1)
    return registrations[0]
  }

  it('legacy submission unchanged', () => {
    mergeBarangayCommitteeSubmission(bcSubmission())

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('new')
    expect(registration.submittedByName).toBe('Lina Cruz')
    expect(registration.members.map((m) => m.beneficiary)).toEqual([undefined, undefined])
  })

  // The Group Fee is once a school year — a second filing that year (added members) was
  // already charged it on the first.
  it('leaves the Group Fee off a second filing in the same school year', () => {
    mergeBarangayCommitteeSubmission(bcSubmission())
    mergeBarangayCommitteeSubmission(bcSubmission())

    const fees = useBarangayCommitteeRegistrationStore
      .getState()
      .registrations.map((r) => r.bcGroupFee)
    expect(fees.sort()).toEqual([15, undefined])
  })

  it('keeps the Group Fee on the first filing of a new school year', () => {
    mergeBarangayCommitteeSubmission(bcSubmission())
    useBarangayCommitteeRegistrationStore.setState((s) => ({
      registrations: s.registrations.map((r) => ({ ...r, schoolYear: '2000-2001' }))
    }))
    mergeBarangayCommitteeSubmission(bcSubmission())

    const fees = useBarangayCommitteeRegistrationStore
      .getState()
      .registrations.map((r) => r.bcGroupFee)
    expect(fees).toEqual([15, 15])
  })

  it('carries status, row status, beneficiary and signature', () => {
    mergeBarangayCommitteeSubmission({
      ...bcSubmission(),
      registrationStatus: 're-registered',
      members: [
        {
          position: 'Chairman',
          fullName: 'Lina Cruz',
          birthdate: '1975-02-01',
          regStatus: 're-reg',
          beneficiary: 'Rosa Reyes'
        }
      ],
      signedByName: 'Lina M. Cruz',
      signedByDate: '2026-11-20'
    })

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('re-registered')
    expect(registration.members[0]).toMatchObject({
      regStatus: 're-reg',
      beneficiary: 'Rosa Reyes'
    })
    expect(registration.submittedByName).toBe('Lina M. Cruz')
    expect(registration.submittedByDate).toBe('2026-11-20')
    expect(useBarangayCommitteeStore.getState().members[0].beneficiary).toBe('Rosa Reyes')
    // Headcount (not status) drives the fee: one member at ₱36.35.
    expect(registration.remittance.memberFeeTotal).toBe(36.35)
  })

  it('roster match forces re-reg', () => {
    useBarangayCommitteeStore.setState({
      committees: [{ id: 'bc-1', name: 'Brgy. Ayusan BC', isActive: true }],
      members: [
        {
          id: 'm-1',
          barangayCommitteeId: 'bc-1',
          position: 'Chairman',
          fullName: 'Lina Cruz',
          birthdate: '1975-02-01',
          isActive: true
        }
      ]
    })

    mergeBarangayCommitteeSubmission({
      ...bcSubmission(),
      members: [
        { position: 'Chairman', fullName: 'Lina Cruz', birthdate: '1975-02-01', regStatus: 'new' }
      ]
    })

    expect(onlyRegistration().members[0].regStatus).toBe('re-reg')
  })
})

describe('mergeDistrictCommitteeSubmission with website fields', () => {
  function dcSubmission(): LeaderDistrictCommitteeSubmission {
    return {
      ...system,
      name: 'Vigan I',
      schoolYear: '2026-2027',
      members: [
        { position: 'Dist. Commissioner', fullName: 'Nora Lim', birthdate: '1970-01-01' },
        { position: 'DFA', fullName: 'Ella Sy', birthdate: '1985-03-03' }
      ]
    }
  }

  function onlyRegistration() {
    const { registrations } = useDistrictCommitteeRegistrationStore.getState()
    expect(registrations).toHaveLength(1)
    return registrations[0]
  }

  it('carries status, beneficiary, submitted-by and noted-by', () => {
    mergeDistrictCommitteeSubmission({
      ...dcSubmission(),
      registrationStatus: 're-registered',
      members: [
        {
          position: 'DFA',
          fullName: 'Ella Sy',
          birthdate: '1985-03-03',
          beneficiary: 'Tom Sy'
        }
      ],
      signedByName: 'Ella R. Sy',
      signedByDate: '2026-11-20',
      notedByName: 'Nora T. Lim',
      notedByDate: '2026-11-21'
    })

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('re-registered')
    expect(registration.members[0].beneficiary).toBe('Tom Sy')
    expect(useDistrictCommitteeStore.getState().members[0].beneficiary).toBe('Tom Sy')
    expect(registration.submittedByName).toBe('Ella R. Sy')
    expect(registration.submittedByDate).toBe('2026-11-20')
    expect(registration.notedByName).toBe('Nora T. Lim')
    expect(registration.notedByDate).toBe('2026-11-21')
  })

  it('falls back to the DFA and Commissioner rows without signatures', () => {
    mergeDistrictCommitteeSubmission(dcSubmission())

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('new')
    expect(registration.submittedByName).toBe('Ella Sy')
    expect(registration.notedByName).toBe('Nora Lim')
  })

  it('leaves the Group Fee off a second filing in the same school year', () => {
    mergeDistrictCommitteeSubmission(dcSubmission())
    mergeDistrictCommitteeSubmission(dcSubmission())

    const fees = useDistrictCommitteeRegistrationStore
      .getState()
      .registrations.map((r) => r.dcGroupFee)
    expect(fees.sort()).toEqual([22.5, undefined])
  })

  it('keeps the Group Fee on the first filing of a new school year', () => {
    mergeDistrictCommitteeSubmission(dcSubmission())
    useDistrictCommitteeRegistrationStore.setState((s) => ({
      registrations: s.registrations.map((r) => ({ ...r, schoolYear: '2000-2001' }))
    }))
    mergeDistrictCommitteeSubmission(dcSubmission())

    const fees = useDistrictCommitteeRegistrationStore
      .getState()
      .registrations.map((r) => r.dcGroupFee)
    expect(fees).toEqual([22.5, 22.5])
  })
})

describe('mergeTrefoilGuildSubmission with website fields', () => {
  function tgSubmission(): LeaderTrefoilGuildSubmission {
    return {
      ...system,
      name: 'Vigan Trefoil Guild',
      schoolYear: '2026-2027',
      members: [{ position: 'Chairman', fullName: 'Ines Go', birthdate: '1960-06-06' }]
    }
  }

  function onlyRegistration() {
    const { registrations } = useTrefoilGuildRegistrationStore.getState()
    expect(registrations).toHaveLength(1)
    return registrations[0]
  }

  it('carries status, row status and signature', () => {
    mergeTrefoilGuildSubmission({
      ...tgSubmission(),
      registrationStatus: 're-registered',
      members: [
        { position: 'Chairman', fullName: 'Ines Go', birthdate: '1960-06-06', regStatus: 're-reg' }
      ],
      signedByName: 'Ines P. Go',
      signedByDate: '2026-11-20'
    })

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('re-registered')
    expect(registration.members[0].regStatus).toBe('re-reg')
    expect(registration.submittedByName).toBe('Ines P. Go')
    expect(registration.submittedByDate).toBe('2026-11-20')
  })

  it('legacy submission falls back to the Chairman row', () => {
    mergeTrefoilGuildSubmission(tgSubmission())

    const registration = onlyRegistration()
    expect(registration.registrationStatus).toBe('new')
    expect(registration.members[0].regStatus).toBe('new')
    expect(registration.submittedByName).toBe('Ines Go')
  })

  it('leaves the Group Fee off a second filing in the same school year', () => {
    mergeTrefoilGuildSubmission(tgSubmission())
    mergeTrefoilGuildSubmission(tgSubmission())

    const fees = useTrefoilGuildRegistrationStore.getState().registrations.map((r) => r.tgGroupFee)
    expect(fees.sort()).toEqual([200, undefined])
  })

  it('keeps the Group Fee on the first filing of a new school year', () => {
    mergeTrefoilGuildSubmission(tgSubmission())
    useTrefoilGuildRegistrationStore.setState((s) => ({
      registrations: s.registrations.map((r) => ({ ...r, schoolYear: '2000-2001' }))
    }))
    mergeTrefoilGuildSubmission(tgSubmission())

    const fees = useTrefoilGuildRegistrationStore.getState().registrations.map((r) => r.tgGroupFee)
    expect(fees).toEqual([200, 200])
  })
})
