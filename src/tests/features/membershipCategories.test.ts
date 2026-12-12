import { describe, it, expect, vi } from 'vitest'

vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn()
}))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn()
}))

import { MEMBERSHIP_CATEGORIES } from '../../renderer/src/features/troopLeaderSubmissions/config/membershipCategories'

// The 9 Troops & Membership self-registration categories are wired independently across
// firestore.rules, per-category store factories, and this config array — nothing enforces
// they stay in sync at compile time, so this is a cheap drift check. (Badgework Reports are
// reviewed on their own Council Programs page, not here.)
describe('MEMBERSHIP_CATEGORIES', () => {
  it('has exactly 9 categories', () => {
    expect(MEMBERSHIP_CATEGORIES).toHaveLength(9)
  })

  it('has a unique key per category', () => {
    const keys = MEMBERSHIP_CATEGORIES.map((c) => c.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('has a unique Firestore collection name per category, matching firestore.rules', () => {
    const collectionNames = MEMBERSHIP_CATEGORIES.map((c) => c.collectionName)
    expect(new Set(collectionNames).size).toBe(collectionNames.length)
    expect(collectionNames.sort()).toEqual(
      [
        'troopLeaderSubmissions',
        'barangayCommitteeSubmissions',
        'districtCommitteeSubmissions',
        'trefoilGuildSubmissions',
        'oavfSubmissions',
        'honoraryMemberSubmissions',
        'associateMemberSubmissions',
        'iccgSubmissions',
        'councilBoardSubmissions'
      ].sort()
    )
  })

  it('every category has at least one detail field and a roster flag', () => {
    for (const category of MEMBERSHIP_CATEGORIES) {
      expect(category.detailFields.length).toBeGreaterThan(0)
      expect(typeof category.hasRoster).toBe('boolean')
    }
  })
})

// gspis-website files the full paper forms; the review screen has to show those extra fields so
// staff see everything before approving.
describe('MEMBERSHIP_CATEGORIES review fields for website filings', () => {
  const byKey = (key: string) => {
    const category = MEMBERSHIP_CATEGORIES.find((c) => c.key === key)
    if (!category) throw new Error(`no category ${key}`)
    return category
  }
  const labels = (key: string) => byKey(key).detailFields.map((f) => f.label)

  it('troop detail fields include the paper-form header', () => {
    expect(labels('troop')).toEqual(
      expect.arrayContaining([
        'Age Level',
        'Troop Type',
        'Troop Status',
        'Mailing Address',
        'Troop Birthday',
        'District Committee',
        'Barangay Committee',
        'Date Applied',
        'Signed by',
        'Noted by'
      ])
    )
  })

  it('troop roster lists leaders first, then members with patrol and grade', () => {
    const cards = byKey('troop').getRosterCards({
      leaderName: 'Ana Cruz',
      level: 'Junior',
      leaders: [
        {
          position: 'Troop Leader',
          name: 'Ana Cruz',
          trained: true,
          rboStatus: 'old',
          birthdate: '1980-01-01',
          beneficiary: 'Juan Cruz'
        }
      ],
      members: [
        {
          fullName: 'Carla Diaz',
          birthdate: '2015-03-02',
          gradeYear: 'IV',
          beneficiary: 'Maria Diaz',
          patrol: 'Sampaguita',
          regStatus: 're-reg'
        }
      ]
    })

    expect(cards[0]).toEqual({
      title: 'Ana Cruz — Troop Leader',
      subtitle: 'Trained · Old · 1980-01-01 · Juan Cruz'
    })
    expect(cards[1].title).toBe('Carla Diaz')
    expect(cards[1].subtitle).toContain('Sampaguita')
    expect(cards[1].subtitle).toContain('IV')
    expect(cards[1].subtitle).toContain('Re-Reg')
  })

  it('committee, guild, CGS and council board show registration status / signatures', () => {
    for (const key of ['barangayCommittee', 'districtCommittee', 'trefoilGuild', 'councilBoard']) {
      expect(labels(key)).toContain('Registration Status')
    }
    for (const key of ['barangayCommittee', 'districtCommittee', 'trefoilGuild', 'iccg']) {
      expect(labels(key)).toContain('Signed by')
    }
    for (const key of ['districtCommittee', 'iccg']) {
      expect(labels(key)).toContain('Noted by')
    }
  })
})
