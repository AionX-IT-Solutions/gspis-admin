import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } })
}))
vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T,>(d: T) => d
}))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

import { useRecordCombinedBulkPaymentModal } from '@/features/payments/hooks/useRecordCombinedBulkPaymentModal'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import type { FlatFeePayment, ScoutMember } from '@/features/troops/types/troop.types'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import {
  emptyRemittance,
  type TroopRegistration
} from '@/features/troopRegistration/types/troopRegistration.types'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '@/features/barangayCommittee/store/barangayCommitteeRegistration.store'
import { emptyRemittance as emptyBcRemittance } from '@/features/barangayCommittee/types/barangayCommitteeRegistration.types'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '@/features/districtCommittee/store/districtCommitteeRegistration.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '@/features/trefoilGuild/store/trefoilGuildRegistration.store'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useIccgRegistrationStore } from '@/features/iccgRegistration/store/iccgRegistration.store'
import { emptyFee } from '@/features/iccgRegistration/types/iccgRegistration.types'
import type { ReceiptKind } from '@/shared/types/receipt.types'

// The client's rule: a troop that adds members pays only those members' Membership Fee. The
// Troop Fee and Thinking Day are once a school year, and so is each member's own Membership,
// so recording a payment for the added members must not bill any of them a second time. The
// same goes for every other roster membership the Record Bulk Payment screen bills.

const DISTRICT = 'Sinait'
const PAID_ON = '2026-09-05'

function troopRegistration(overrides: Partial<TroopRegistration> = {}): TroopRegistration {
  return {
    id: 'reg-1',
    troopId: 't1',
    schoolYear: '2026-2027',
    dateApplied: '2026-09-01',
    troopStatus: 'new',
    ageLevel: 'Junior',
    leaders: [
      { position: 'Troop Leader', name: 'Lea Santos', trained: true, rboStatus: 'old' },
      { position: 'Co-Leader', name: 'Cora Lim', trained: false, rboStatus: 'old' }
    ],
    members: [],
    submittedByName: 'Lea Santos',
    remittance: emptyRemittance(),
    cardsIssued: {},
    troopFee: 7.5,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    ...overrides
  }
}

function scout(id: string, paid: boolean): ScoutMember {
  return {
    id,
    troopId: 't1',
    fullName: `Girl ${id}`,
    birthdate: '2015-01-01',
    membershipYear: '2026-2027',
    renewedAt: '2026-09-01',
    isActive: true,
    payments: paid
      ? [
          {
            id: `pay-${id}`,
            date: PAID_ON,
            amount: 50,
            category: 'membership',
            bulkPaymentId: 'ar-sept'
          }
        ]
      : []
  }
}

function flatFee(category: FlatFeePayment['category'], amount: number): FlatFeePayment {
  return { id: `flat-${category}`, date: PAID_ON, amount, category, bulkPaymentId: 'sept' }
}

// Troop 101 filed in September, paid Membership for its two girls and both leaders, and paid its
// Troop Fee and Thinking Day. Girl m3 joined afterward and hasn't paid anything.
function seedTroop({
  registrations = [troopRegistration()],
  flatFeePayments = [
    flatFee('troop_fee', 7.5),
    flatFee('thinking_day', 10),
    flatFee('leader_membership', 100)
  ]
}: { registrations?: TroopRegistration[]; flatFeePayments?: FlatFeePayment[] } = {}) {
  useTroopsStore.setState({
    troops: [
      {
        id: 't1',
        troopNumber: '101',
        level: 'Junior',
        leaderName: 'Lea Santos',
        district: DISTRICT,
        isActive: true,
        flatFeePayments
      }
    ],
    scoutMembers: [scout('m1', true), scout('m2', true), scout('m3', false)]
  })
  useTroopRegistrationStore.setState({ registrations })
}

function openRecordBulkPayment(kind: ReceiptKind) {
  const view = renderHook(() => useRecordCombinedBulkPaymentModal(true, vi.fn(), kind))
  act(() => view.result.current.setForm((f) => ({ ...f, district: DISTRICT })))
  return view
}

function candidateOfType(kind: ReceiptKind, type: string) {
  return openRecordBulkPayment(kind).result.current.candidates.find((c) => c.type === type)
}

beforeEach(() => {
  useTroopsStore.setState({ troops: [], scoutMembers: [] })
  useTroopRegistrationStore.setState({ registrations: [] })
  useBarangayCommitteeStore.setState({ committees: [], members: [] })
  useBarangayCommitteeRegistrationStore.setState({ registrations: [] })
  useDistrictCommitteeStore.setState({ committees: [], members: [] })
  useDistrictCommitteeRegistrationStore.setState({ registrations: [] })
  useTrefoilGuildStore.setState({ guilds: [], members: [] })
  useTrefoilGuildRegistrationStore.setState({ registrations: [] })
  useIccgMemberStore.setState({ members: [] })
  useIccgRegistrationStore.setState({ registrations: [] })
})

describe('Record Bulk Payment after a troop adds members', () => {
  it('does not bill the Troop Fee and Thinking Day a second time in the same school year', () => {
    seedTroop()
    expect(candidateOfType('service_invoice', 'troops')).toBeUndefined()
  })

  it('bills Membership only for the member who has not paid', () => {
    seedTroop()
    expect(candidateOfType('acknowledgment_receipt', 'troops')).toMatchObject({
      activeMemberIds: ['m3'],
      memberCount: 1,
      leaderCount: 0,
      previewAmount: 50
    })
  })

  it('still counts the first filing’s payments when the troop files again for its new members', () => {
    // How a website filing for the added girls arrives: a second registration, same school year,
    // with no Troop Fee typed in and the form's default ₱10 Thinking Day.
    seedTroop({
      registrations: [
        troopRegistration(),
        troopRegistration({ id: 'reg-2', dateApplied: '2026-12-01', troopFee: undefined })
      ]
    })
    expect(candidateOfType('service_invoice', 'troops')).toBeUndefined()
    expect(candidateOfType('acknowledgment_receipt', 'troops')).toMatchObject({
      activeMemberIds: ['m3'],
      leaderCount: 0,
      previewAmount: 50
    })
  })

  it('still bills the first filing’s Troop Fee and Thinking Day when the re-filing leaves them blank', () => {
    // A filing for added members starts these at blank/₱0 — the troop still owes them from its
    // first filing if it never paid.
    const reFiling = troopRegistration({
      id: 'reg-2',
      dateApplied: '2026-12-01',
      troopFee: undefined
    })
    reFiling.remittance = { ...reFiling.remittance, thinkingDayFee: 0 }
    seedTroop({ registrations: [troopRegistration(), reFiling], flatFeePayments: [] })
    expect(candidateOfType('service_invoice', 'troops')).toMatchObject({
      troopFeeAmount: 7.5,
      thinkingDayFeeAmount: 10,
      previewAmount: 17.5
    })
  })

  it('bills a leader who joined after the first payment', () => {
    seedTroop({
      flatFeePayments: [
        flatFee('troop_fee', 7.5),
        flatFee('thinking_day', 10),
        flatFee('leader_membership', 50)
      ]
    })
    expect(candidateOfType('acknowledgment_receipt', 'troops')).toMatchObject({
      activeMemberIds: ['m3'],
      leaderCount: 1,
      previewAmount: 100
    })
  })

  it('bills only the fee still unpaid when the troop paid just one of them', () => {
    seedTroop({ flatFeePayments: [flatFee('thinking_day', 10)] })
    expect(candidateOfType('service_invoice', 'troops')).toMatchObject({
      troopFeeAmount: 7.5,
      thinkingDayFeeAmount: 0,
      previewAmount: 7.5
    })
  })

  it('bills everything again once the troop files for a new school year', () => {
    seedTroop({
      registrations: [
        troopRegistration(),
        troopRegistration({ id: 'reg-2', schoolYear: '2027-2028', dateApplied: '2027-07-01' })
      ]
    })
    expect(candidateOfType('service_invoice', 'troops')).toMatchObject({ previewAmount: 17.5 })
    expect(candidateOfType('acknowledgment_receipt', 'troops')).toMatchObject({
      activeMemberIds: ['m1', 'm2', 'm3'],
      leaderCount: 2,
      previewAmount: 250
    })
  })

  it('records the payment only for the member it billed', () => {
    seedTroop()
    const view = openRecordBulkPayment('acknowledgment_receipt')
    act(() => view.result.current.toggleKey('troops:t1'))
    act(() => view.result.current.handleSubmit())

    const payments = (id: string) =>
      useTroopsStore.getState().scoutMembers.find((m) => m.id === id)?.payments ?? []
    expect(payments('m1')).toHaveLength(1)
    expect(payments('m2')).toHaveLength(1)
    expect(payments('m3')).toEqual([
      expect.objectContaining({ amount: 50, category: 'membership' })
    ])
    const leaderPayments = (useTroopsStore.getState().troops[0].flatFeePayments ?? []).filter(
      (p) => p.category === 'leader_membership'
    )
    expect(leaderPayments).toHaveLength(1)
  })
})

describe('Record Bulk Payment after another roster membership adds members', () => {
  function seedBarangayCommittee() {
    const member = (id: string, paid: boolean) => ({
      id,
      barangayCommitteeId: 'bc1',
      position: 'Member',
      fullName: `Member ${id}`,
      isActive: true,
      payments: paid
        ? [{ id: `pay-${id}`, date: PAID_ON, amount: 50, category: 'membership' as const }]
        : []
    })
    useBarangayCommitteeStore.setState({
      committees: [
        {
          id: 'bc1',
          name: 'BC Poblacion',
          district: DISTRICT,
          isActive: true,
          flatFeePayments: [
            { id: 'bc-fee', date: PAID_ON, amount: 15, category: 'bc_group_fee' as const }
          ]
        }
      ],
      members: [member('b1', true), member('b2', true), member('b3', false)]
    })
    useBarangayCommitteeRegistrationStore.setState({
      registrations: [
        {
          id: 'bc-reg-1',
          barangayCommitteeId: 'bc1',
          schoolYear: '2026-2027',
          dateApplied: '2026-09-01',
          registrationStatus: 'new',
          members: ['b1', 'b2', 'b3'].map((memberId) => ({
            memberId,
            position: 'Member',
            fullName: `Member ${memberId}`,
            regStatus: 'new' as const
          })),
          submittedByName: 'Chair',
          remittance: emptyBcRemittance(),
          bcGroupFee: 15,
          cardsIssued: {},
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z'
        }
      ]
    })
  }

  it('does not bill a committee’s Group Fee a second time in the same school year', () => {
    seedBarangayCommittee()
    expect(candidateOfType('service_invoice', 'barangayCommittee')).toBeUndefined()
  })

  it('still bills the first filing’s Group Fee when the re-filing leaves it blank', () => {
    seedBarangayCommittee()
    const [first] = useBarangayCommitteeRegistrationStore.getState().registrations
    useBarangayCommitteeStore.setState((s) => ({
      committees: s.committees.map((c) => ({ ...c, flatFeePayments: [] }))
    }))
    useBarangayCommitteeRegistrationStore.setState({
      registrations: [
        first,
        { ...first, id: 'bc-reg-2', dateApplied: '2026-12-01', bcGroupFee: undefined }
      ]
    })
    expect(candidateOfType('service_invoice', 'barangayCommittee')).toMatchObject({
      groupFeeAmount: 15,
      previewAmount: 15
    })
  })

  it('bills a committee’s Membership only for the member who has not paid', () => {
    seedBarangayCommittee()
    expect(candidateOfType('acknowledgment_receipt', 'barangayCommittee')).toMatchObject({
      activeMemberIds: ['b3'],
      previewAmount: 50
    })
  })

  it('bills CGS fees only for the girls and adults who have not paid', () => {
    useTroopsStore.setState({
      troops: [
        {
          id: 't1',
          troopNumber: '101',
          level: 'Junior',
          leaderName: 'Lea Santos',
          district: DISTRICT,
          isActive: true
        }
      ],
      scoutMembers: []
    })
    const cgsMember = (id: string, role: 'girl' | 'adult', paid: boolean) => ({
      id,
      troopId: 't1',
      role,
      fullName: `CGS ${id}`,
      isActive: true,
      payments: paid
        ? [
            {
              id: `pay-${id}`,
              date: PAID_ON,
              amount: 20,
              councilShareAmount: 5,
              category: role === 'girl' ? ('girls_fee' as const) : ('adults_fee' as const)
            }
          ]
        : []
    })
    useIccgMemberStore.setState({
      members: [
        cgsMember('g1', 'girl', true),
        cgsMember('g2', 'girl', false),
        cgsMember('a1', 'adult', true),
        cgsMember('a2', 'adult', false)
      ]
    })
    useIccgRegistrationStore.setState({
      registrations: [
        {
          id: 'cgs-reg-1',
          troopId: 't1',
          school: 'Sinait CS',
          schoolYear: '2026-2027',
          dateApplied: '2026-09-01',
          girls: [],
          adults: [],
          submittedByName: 'Adult Leader',
          fee: emptyFee(),
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z'
        }
      ]
    })
    expect(candidateOfType('acknowledgment_receipt', 'iccgRegistration')).toMatchObject({
      girlMemberIds: ['g2'],
      adultMemberIds: ['a2'],
      previewAmount: 40
    })
  })
})
